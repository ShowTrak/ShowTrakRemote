// Groups and tags, with their rolled-up status, and the managers for both.
//
// A group reads ONLINE only when every member is up. That is not an average - a
// group with one dead projector is not "mostly fine", it is a group with a
// problem, and the colour has to say so at a glance. The SDK owns that
// precedence so the phone and the desk agree.
//
// Each row opens its group or tag, where it is edited (src: group/[id],
// tag/[id]). Creating and reordering live here. Editing appears only when the
// server is in EDIT mode AND the permission is granted - and the two are
// treated differently: a mode block is shown with a one-tap fix, because the
// operator can resolve it; a permission block is explained, because they
// cannot. Groups are the GROUP permission; tags are a CLIENT setting.
//
// Reordering is a mode rather than always-on arrows: during a show this list is
// read far more than it is rearranged, and a row bristling with arrows is a row
// that is easy to mis-tap.

import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ScriptColourHex, type GroupView, type TagView } from '@showtrak/server-sdk';

import { GroupTitleProblem, KeyBindLabel, MoveInOrder } from '../../src/lib/organisation';
import { useCapabilities, useClients, useGroups, useTags } from '../../src/state/hooks';
import { Act, Change, Session } from '../../src/state/session';
import {
  Badge,
  Button,
  Card,
  Confirm,
  EmptyState,
  IconButton,
  IconDisc,
  ListCard,
  ListRow,
  RunReported,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../src/ui/components';
import { EditGate, useEditing } from '../../src/ui/form';
import { StatusDot, StatusLabel } from '../../src/ui/status';
import { TagIconGlyph } from '../../src/ui/tag-icons';
import { Spacing, useTheme } from '../../src/ui/theme';

/** A GroupView as the server sends it: KeyBind is on the wire, not in the SDK type. */
type WireGroup = GroupView & { KeyBind?: string | null };

export default function GroupsScreen() {
  const Groups = useGroups() as WireGroup[];
  const Tags = useTags();
  const Clients = useClients();
  const Capabilities = useCapabilities();
  const GroupEditing = useEditing('groupManagement');
  const TagEditing = useEditing('clientManagement');
  const Controller = Session.getController();
  const [NewGroupTitle, SetNewGroupTitle] = useState('');
  const [NewTagName, SetNewTagName] = useState('');
  const [ReorderingGroups, SetReorderingGroups] = useState(false);
  const [ReorderingTags, SetReorderingTags] = useState(false);

  const MemberCounts = useMemo(() => {
    const Counts = new Map<number, number>();
    for (const Client of Clients) {
      if (typeof Client.GroupID !== 'number') continue;
      Counts.set(Client.GroupID, (Counts.get(Client.GroupID) || 0) + 1);
    }
    return Counts;
  }, [Clients]);

  const Ordered = useMemo(
    () => [...Groups].sort((A, B) => (A.Weight ?? 0) - (B.Weight ?? 0)),
    [Groups]
  );

  const TitleProblem = NewGroupTitle.trim() ? GroupTitleProblem(NewGroupTitle, Groups) : null;

  // Reorders send the whole list, as the desk's drag does.
  const MoveGroup = (GroupID: number, Delta: -1 | 1) => {
    const Order = Ordered.map((Group) => Group.GroupID);
    const Next = MoveInOrder(Order, GroupID, Delta);
    void RunReported(() => Change((C) => C.rpc?.('Groups:SetOrder', [Next])));
  };
  const MoveTag = (TagID: number, Delta: -1 | 1) => {
    const Next = MoveInOrder(
      Tags.map((Tag) => Tag.TagID),
      TagID,
      Delta
    );
    void RunReported(() => Change((C) => C.rpc?.('Tags:SetOrder', [Next])));
  };

  const CreateGroup = async () => {
    const Result = await Change((C) => C.rpc?.('CreateGroup', [NewGroupTitle.trim()]));
    if (Result.ok) SetNewGroupTitle('');
    return Result;
  };

  const CreateTag = async () => {
    // The server derives a unique slug from the name (or a default), and
    // answers with the new tag so it can be opened straight away.
    const Result = await Change<TagView>((C) =>
      C.rpc?.('Tags:Create', NewTagName.trim() ? [NewTagName.trim()] : [])
    );
    if (Result.ok) {
      SetNewTagName('');
      if (Result.data?.TagID) router.push(`/tag/${Result.data.TagID}`);
    }
    return Result;
  };

  return (
    <ScrollScreen>
      {!Groups.length && !Tags.length ? (
        <EmptyState
          icon="layers-outline"
          title="No groups yet"
          body="This workspace has no groups or tags set up."
        />
      ) : null}

      {Ordered.length ? (
        <>
          <SectionTitle
            right={
              GroupEditing.allowed && Ordered.length > 1 ? (
                <Button
                  small
                  tone="ghost"
                  label={ReorderingGroups ? 'Done' : 'Reorder'}
                  onPress={() => SetReorderingGroups((Was) => !Was)}
                />
              ) : null
            }
          >
            Groups
          </SectionTitle>
          <ListCard>
            {Ordered.map((Group, Index) => (
              <GroupRow
                key={Group.GroupID}
                group={Group}
                members={MemberCounts.get(Group.GroupID) || 0}
                last={Index === Ordered.length - 1}
                wol={Capabilities.wol}
                reordering={ReorderingGroups && GroupEditing.allowed}
                first={Index === 0}
                onMove={(Delta) => MoveGroup(Group.GroupID, Delta)}
                status={
                  Controller?.getGroupStatus(Group.Slug || String(Group.GroupID)) ?? 'OFFLINE'
                }
              />
            ))}
          </ListCard>
        </>
      ) : null}

      <SectionTitle>New group</SectionTitle>
      <EditGate {...GroupEditing} what="groups">
        <Card>
          <TextField
            value={NewGroupTitle}
            onChangeText={SetNewGroupTitle}
            placeholder="Group name"
            accessibilityLabel="New group name"
            // The keyboard covers the button below on a phone, so its own key
            // creates the group.
            returnKeyType="done"
            onSubmitEditing={() => {
              if (NewGroupTitle.trim() && !TitleProblem) void RunReported(CreateGroup);
            }}
            maxLength={32}
            error={TitleProblem}
          />
          <Button
            label="Create group"
            tone="primary"
            icon="plus"
            disabled={!NewGroupTitle.trim() || !!TitleProblem}
            onPress={CreateGroup}
          />
        </Card>
      </EditGate>

      {Tags.length ? (
        <>
          <SectionTitle
            right={
              TagEditing.allowed && Tags.length > 1 ? (
                <Button
                  small
                  tone="ghost"
                  label={ReorderingTags ? 'Done' : 'Reorder'}
                  onPress={() => SetReorderingTags((Was) => !Was)}
                />
              ) : null
            }
          >
            Tags
          </SectionTitle>
          <ListCard>
            {Tags.map((Tag, Index) => (
              <TagRow
                key={Tag.TagID}
                tag={Tag}
                first={Index === 0}
                last={Index === Tags.length - 1}
                reordering={ReorderingTags && TagEditing.allowed}
                onMove={(Delta) => MoveTag(Tag.TagID, Delta)}
              />
            ))}
          </ListCard>
        </>
      ) : null}

      <SectionTitle>New tag</SectionTitle>
      <EditGate {...TagEditing} what="tags">
        <Card>
          <TextField
            value={NewTagName}
            onChangeText={SetNewTagName}
            placeholder="Tag name (optional)"
            accessibilityLabel="New tag name"
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="done"
            onSubmitEditing={() => void RunReported(CreateTag)}
            maxLength={64}
          />
          <Button label="Create tag" tone="primary" icon="tag-plus-outline" onPress={CreateTag} />
        </Card>
      </EditGate>
    </ScrollScreen>
  );
}

function ReorderButtons({
  name,
  first,
  last,
  onMove,
}: {
  name: string;
  first: boolean;
  last: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  const T = useTheme();
  return (
    <View style={Styles.RowActions}>
      <IconButton
        icon="arrow-up"
        label={`Move ${name} up`}
        color={first ? T.TextFaint : T.Text}
        onPress={() => (first ? undefined : onMove(-1))}
      />
      <IconButton
        icon="arrow-down"
        label={`Move ${name} down`}
        color={last ? T.TextFaint : T.Text}
        onPress={() => (last ? undefined : onMove(1))}
      />
    </View>
  );
}

function GroupRow({
  group,
  members,
  status,
  first,
  last,
  wol,
  reordering,
  onMove,
}: {
  group: WireGroup;
  members: number;
  status: Parameters<typeof StatusDot>[0]['status'];
  first: boolean;
  last: boolean;
  wol: boolean;
  reordering: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  const T = useTheme();
  const Slug = group.Slug || String(group.GroupID);
  const Name = group.Title || Slug;
  const Key = KeyBindLabel(group.KeyBind);
  return (
    <ListRow
      title={Name}
      // An empty group has no status: its roll-up reads OFFLINE, which would
      // send an operator looking for a machine that does not exist.
      subtitle={
        members
          ? `${members} ${members === 1 ? 'member' : 'members'} · ${StatusLabel[status]}`
          : 'No members'
      }
      left={
        <View style={Styles.Lead}>
          {group.Colour != null ? (
            <View style={[Styles.Bar, { backgroundColor: ScriptColourHex(group.Colour) }]} />
          ) : null}
          <StatusDot status={members ? status : 'IDLE'} />
        </View>
      }
      onPress={reordering ? undefined : () => router.push(`/group/${group.GroupID}`)}
      last={last}
      right={
        reordering ? (
          <ReorderButtons name={Name} first={first} last={last} onMove={onMove} />
        ) : (
          <View style={Styles.RowActions}>
            {Key ? <Badge color={T.TextMuted}>{Key}</Badge> : null}
            {wol && members ? (
              <IconButton
                icon="power"
                label={`Wake ${Name}`}
                color={T.Status.ONLINE}
                onPress={() =>
                  Confirm(
                    {
                      title: `Wake ${Name}?`,
                      message: `Sends a wake packet to all ${members} members.`,
                      confirmLabel: 'Wake',
                    },
                    () => void RunReported(() => Act((C) => C.wolGroup(Slug)))
                  )
                }
              />
            ) : null}
          </View>
        )
      }
    />
  );
}

function TagRow({
  tag,
  first,
  last,
  reordering,
  onMove,
}: {
  tag: TagView;
  first: boolean;
  last: boolean;
  reordering: boolean;
  onMove: (delta: -1 | 1) => void;
}) {
  const Controller = Session.getController();
  const Slug = tag.Slug || String(tag.TagID);
  const Status = Controller?.getTagStatus(Slug) ?? 'OFFLINE';
  const Members = Controller?.getTagMembers(Slug).length ?? 0;
  return (
    <ListRow
      title={Slug}
      subtitle={
        Members
          ? `${Members} ${Members === 1 ? 'member' : 'members'} · ${StatusLabel[Status]}`
          : 'No members'
      }
      left={<IconDisc name={TagIconGlyph(tag.Icon)} colour={ScriptColourHex(tag.Colour)} />}
      onPress={reordering ? undefined : () => router.push(`/tag/${tag.TagID}`)}
      last={last}
      right={
        reordering ? (
          <ReorderButtons name={Slug} first={first} last={last} onMove={onMove} />
        ) : (
          <StatusDot status={Members ? Status : 'IDLE'} />
        )
      }
    />
  );
}

const Styles = StyleSheet.create({
  RowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Tight,
  },
  Lead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  Bar: { width: 4, height: 28, borderRadius: 2 },
});
