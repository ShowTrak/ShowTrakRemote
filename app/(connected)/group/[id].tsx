// One group: who is in it, and how it is set up.
//
// The desk's group editor, as a screen. Members first, because "what is in FOH"
// is what the phone is usually asked; then the settings, behind the GROUP
// permission. Each setting saves on its own as it is changed (colour, width,
// key bind) or with its own button (name, slug): a group has no draft worth
// holding, and saving piecemeal means one refused change - a key bind another
// group already has - never takes the others down with it.
//
// Membership is a property of the MEMBER, not the group, so moving a machine in
// or out goes through that machine's own update handler (UpdateClient,
// UpdateMonitoringTarget, UpdateDummyClient, UpdateFreeKioskTerminal) with only
// its GroupID, and needs that kind's permission: clients are CLIENT, the rest
// MONITORING.

import { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DeriveClientStatus, type ClientView, type GroupView } from '@showtrak/server-sdk';

import {
  GROUP_WIDTH_OPTIONS,
  GroupTitleProblem,
  GroupWidthCall,
  GroupWidthOf,
  KEY_BINDS,
  KeyBindHolder,
  KeyBindLabel,
  MoveToGroupCall,
  SlugProblem,
} from '../../../src/lib/organisation';
import { useCapabilities, useClients, useGroups } from '../../../src/state/hooks';
import { Act, Change, Session } from '../../../src/state/session';
import {
  Button,
  Card,
  Confirm,
  EmptyState,
  IconButton,
  ListCard,
  ListRow,
  Muted,
  RunReported,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import { ColourPicker, EditGate, Field, SelectField, useEditing } from '../../../src/ui/form';
import { EntityLabel, StatusDot, StatusLabel, TypeLabel } from '../../../src/ui/status';
import { FontSize, Spacing, useTheme } from '../../../src/ui/theme';

type WireGroup = GroupView & { KeyBind?: string | null };

const NO_KEY = 'none';

const WeightOf = (View: ClientView) => (View as ClientView & { Weight?: number }).Weight ?? 0;

export default function GroupScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const GroupID = Number(id);
  const T = useTheme();
  const Groups = useGroups() as WireGroup[];
  const Clients = useClients();
  const Capabilities = useCapabilities();
  const Editing = useEditing('groupManagement');
  const Group = Groups.find((Entry) => Entry.GroupID === GroupID);
  const [Adding, SetAdding] = useState(false);

  const Members = useMemo(
    () =>
      // Weight is on the wire (the desk's order within the group) but not in
      // the SDK's ClientView type.
      Clients.filter((Client) => Client.GroupID === GroupID).sort(
        (A, B) => WeightOf(A) - WeightOf(B)
      ),
    [Clients, GroupID]
  );

  if (!Group) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: 'Group' }} />
        <EmptyState
          icon="folder-remove-outline"
          title="Group not found"
          body="It may have been deleted at the desk."
        />
      </ScrollScreen>
    );
  }

  const Name = Group.Title || Group.Slug || `Group ${Group.GroupID}`;
  const Slug = Group.Slug || String(Group.GroupID);
  const Status = Session.getController()?.getGroupStatus(Slug) ?? 'OFFLINE';
  // Moving members needs EDIT mode; the kind's own permission is checked by
  // the server, and a refusal is reported like any other.
  const CanMove = Capabilities.editMode;

  return (
    <ScrollScreen>
      <Stack.Screen options={{ title: Name }} />

      <Card>
        <View style={Styles.Headline}>
          <StatusDot status={Members.length ? Status : 'IDLE'} size={12} />
          <Text style={[Styles.Status, { color: T.Text }]}>
            {Members.length
              ? `${StatusLabel[Status]} · ${Members.length} ${Members.length === 1 ? 'member' : 'members'}`
              : 'No members'}
          </Text>
        </View>
        {Capabilities.wol && Members.length ? (
          <Button
            label="Wake group"
            icon="power"
            confirm={{
              title: `Wake ${Name}?`,
              message: `Sends a wake packet to all ${Members.length} members.`,
              confirmLabel: 'Wake',
            }}
            onPress={() => Act((C) => C.wolGroup(Slug))}
          />
        ) : null}
      </Card>

      <SectionTitle
        right={
          CanMove ? (
            <Button small tone="ghost" icon="plus" label="Add" onPress={() => SetAdding(true)} />
          ) : null
        }
      >
        Members
      </SectionTitle>
      {Members.length ? (
        <ListCard>
          {Members.map((Member, Index) => (
            <MemberRow
              key={Member.UUID}
              member={Member}
              groupName={Name}
              canMove={CanMove}
              last={Index === Members.length - 1}
            />
          ))}
        </ListCard>
      ) : (
        <Card>
          <Muted>Nothing is in this group yet.</Muted>
        </Card>
      )}

      <SectionTitle>Settings</SectionTitle>
      <EditGate {...Editing} what="groups">
        <GroupSettings group={Group} groups={Groups} />
      </EditGate>

      <AddMembersSheet
        visible={Adding}
        groupId={GroupID}
        groupName={Name}
        onClose={() => SetAdding(false)}
      />
    </ScrollScreen>
  );
}

function MemberRow({
  member,
  groupName,
  canMove,
  last,
}: {
  member: ClientView;
  groupName: string;
  canMove: boolean;
  last: boolean;
}) {
  const T = useTheme();
  const Label = EntityLabel(member);
  const Remove = () =>
    Confirm(
      {
        title: `Remove ${Label}?`,
        message: `It leaves ${groupName} and becomes ungrouped.`,
        confirmLabel: 'Remove',
      },
      () => void RunReported(() => MoveToGroup(member, null))
    );
  return (
    <ListRow
      accessibilityActions={
        canMove ? [{ label: `Remove from ${groupName}`, onAction: Remove }] : undefined
      }
      title={Label}
      subtitle={TypeLabel[member.Type] || member.Type}
      left={<StatusDot status={DeriveClientStatus(member)} />}
      onPress={() => router.push(`/client/${encodeURIComponent(member.Slug || member.UUID)}`)}
      last={last}
      right={
        canMove ? (
          <IconButton
            icon="folder-remove-outline"
            label={`Remove ${Label} from ${groupName}`}
            color={T.TextMuted}
            onPress={Remove}
          />
        ) : null
      }
    />
  );
}

/** Move a pushed entity into a group, or out of every group with null. */
function MoveToGroup(Member: ClientView, GroupID: number | null) {
  const [Channel, Args] = MoveToGroupCall(Member, GroupID);
  return Change((C) => C.rpc?.(Channel, Args));
}

function GroupSettings({ group, groups }: { group: WireGroup; groups: WireGroup[] }) {
  const T = useTheme();
  const [Title, SetTitle] = useState(group.Title || '');
  const [Slug, SetSlug] = useState(group.Slug || '');
  // Follow a change made elsewhere (the desk, or our own save) when the field
  // is not being edited away from it.
  useEffect(() => SetTitle(group.Title || ''), [group.Title]);
  useEffect(() => SetSlug(group.Slug || ''), [group.Slug]);

  const TitleProblem = GroupTitleProblem(Title, groups, group.GroupID);
  const SlugIssue = SlugProblem(Slug);
  const Id = group.GroupID;

  const KeyOptions = [
    { value: NO_KEY, label: 'None' },
    ...KEY_BINDS.map((Key) => {
      const Holder = KeyBindHolder(Key, groups, Id);
      return {
        value: Key,
        label: KeyBindLabel(Key) || Key,
        detail: Holder ? `Used by ${Holder.Title || Holder.Slug}` : undefined,
      };
    }),
  ];

  return (
    <Card>
      <Field label="Name">
        <TextField
          value={Title}
          onChangeText={SetTitle}
          maxLength={32}
          accessibilityLabel="Group name"
          error={Title !== (group.Title || '') ? TitleProblem : null}
        />
      </Field>
      <Button
        small
        label="Rename"
        disabled={Title.trim() === (group.Title || '') || !!TitleProblem}
        onPress={() => Change((C) => C.rpc?.('RenameGroup', [Id, Title.trim()]))}
      />

      <Field label="Slug" hint="Used by OSC and the API. Letters, numbers, - and _.">
        <TextField
          value={Slug}
          onChangeText={SetSlug}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={64}
          accessibilityLabel="Group slug"
          error={Slug !== (group.Slug || '') ? SlugIssue : null}
        />
      </Field>
      <Button
        small
        label="Save slug"
        disabled={Slug.trim() === (group.Slug || '') || !!SlugIssue}
        onPress={() => Change((C) => C.rpc?.('Groups:SetSlug', [Id, Slug.trim()]))}
      />

      <SelectField
        label="Width on the desk"
        value={GroupWidthOf(group)}
        options={GROUP_WIDTH_OPTIONS}
        onChange={(Next) => {
          const [Channel, Args] = GroupWidthCall(Id, Next);
          void RunReported(() => Change((C) => C.rpc?.(Channel, Args)));
        }}
      />

      <ColourPicker
        label="Colour"
        value={group.Colour ?? null}
        onChange={(Next) =>
          void RunReported(() => Change((C) => C.rpc?.('Groups:SetColour', [Id, Next])))
        }
      />

      <SelectField
        label="Key bind"
        hint="A number key on the desk that selects this group."
        value={group.KeyBind || NO_KEY}
        options={KeyOptions}
        onChange={(Next) =>
          void RunReported(() =>
            Change((C) => C.rpc?.('Groups:SetKeyBind', [Id, Next === NO_KEY ? null : Next]))
          )
        }
      />

      <Text style={[Styles.Danger, { color: T.TextMuted }]}>
        Deleting a group leaves its members ungrouped. They are not deleted.
      </Text>
      <Button
        label="Delete group"
        tone="danger"
        icon="trash-can-outline"
        confirm={{
          title: `Delete ${group.Title || 'this group'}?`,
          message: 'Members are moved out of the group. This cannot be undone.',
          confirmLabel: 'Delete',
        }}
        onPress={async () => {
          const Result = await Change((C) => C.rpc?.('DeleteGroup', [Id]));
          if (Result.ok && router.canGoBack()) router.back();
          return Result;
        }}
      />
    </Card>
  );
}

/** Everything not already in this group, searchable; tapping one moves it in. */
function AddMembersSheet({
  visible,
  groupId,
  groupName,
  onClose,
}: {
  visible: boolean;
  groupId: number;
  groupName: string;
  onClose: () => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const Clients = useClients();
  const Groups = useGroups();
  const [Search, SetSearch] = useState('');
  const Needle = Search.trim().toLowerCase();
  const GroupName = (ID: number | null | undefined) =>
    ID == null ? 'Ungrouped' : Groups.find((Group) => Group.GroupID === ID)?.Title || 'Group';
  const Candidates = Clients.filter(
    (Client) =>
      Client.GroupID !== groupId && (!Needle || EntityLabel(Client).toLowerCase().includes(Needle))
  ).sort((A, B) => EntityLabel(A).localeCompare(EntityLabel(B)));

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[Styles.Sheet, { backgroundColor: T.Background }]}>
        <View style={Styles.SheetHeader}>
          <Text style={[Styles.SheetTitle, { color: T.Text }]} numberOfLines={1}>
            {`Add to ${groupName}`}
          </Text>
          <Button label="Done" tone="ghost" small onPress={onClose} />
        </View>
        <ScrollView
          contentContainerStyle={[
            Styles.SheetContent,
            { paddingBottom: Insets.bottom + Spacing.Large },
          ]}
          keyboardShouldPersistTaps="handled"
        >
          <TextField
            value={Search}
            onChangeText={SetSearch}
            placeholder="Search"
            accessibilityLabel="Search"
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
          />
          {Candidates.length ? (
            <ListCard>
              {Candidates.map((Client, Index) => (
                <ListRow
                  key={Client.UUID}
                  title={EntityLabel(Client)}
                  subtitle={`${TypeLabel[Client.Type] || Client.Type} · ${GroupName(Client.GroupID)}`}
                  left={<StatusDot status={DeriveClientStatus(Client)} />}
                  chevron={false}
                  last={Index === Candidates.length - 1}
                  onPress={() => void RunReported(() => MoveToGroup(Client, groupId))}
                  accessibilityLabel={`Add ${EntityLabel(Client)} to ${groupName}`}
                  right={<MaterialCommunityIcons name="plus" size={22} color={T.Accent} />}
                />
              ))}
            </ListCard>
          ) : (
            <Muted>{Needle ? 'Nothing matches.' : 'Everything is already in this group.'}</Muted>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const Styles = StyleSheet.create({
  Headline: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  Status: { fontSize: FontSize.Body, fontWeight: '600' },
  Danger: { fontSize: FontSize.Small, marginTop: Spacing.Medium },
  Sheet: { flex: 1 },
  SheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.Large,
    paddingTop: Spacing.Large,
    paddingBottom: Spacing.Small,
    gap: Spacing.Medium,
  },
  SheetTitle: { flex: 1, fontSize: FontSize.Heading, fontWeight: '700' },
  SheetContent: { padding: Spacing.Large, gap: Spacing.Medium },
});
