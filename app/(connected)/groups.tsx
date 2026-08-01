// Groups, with their rolled-up status.
//
// A group reads ONLINE only when every member is up. That is not an average — a
// group with one dead projector is not "mostly fine", it is a group with a
// problem, and the colour has to say so at a glance or the roll-up is worse than
// no roll-up at all. The SDK owns that precedence so the phone and the desk
// agree.
//
// Group management (create, rename, delete) appears only when the server is in
// EDIT mode AND the permission is granted — and the two are treated differently:
// a mode block is shown with a one-tap fix, because the operator can resolve it;
// a permission block is absent, because they cannot.

import { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import { useCapabilities, useClients, useGroups, useTags } from '../../src/state/hooks';
import { Act, Manage, Session } from '../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  Muted,
  Row,
  ScrollScreen,
  SectionTitle,
} from '../../src/ui/components';
import { StatusDot, StatusLabel } from '../../src/ui/status';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from '../../src/ui/theme';

export default function GroupsScreen() {
  const Groups = useGroups();
  const Tags = useTags();
  const Clients = useClients();
  const Capabilities = useCapabilities();
  const Controller = Session.getController();
  const [NewGroupTitle, SetNewGroupTitle] = useState('');

  const MemberCounts = useMemo(() => {
    const Counts = new Map<number, number>();
    for (const Client of Clients) {
      if (typeof Client.GroupID !== 'number') continue;
      Counts.set(Client.GroupID, (Counts.get(Client.GroupID) || 0) + 1);
    }
    return Counts;
  }, [Clients]);

  if (!Groups.length && !Tags.length) {
    return (
      <ScrollScreen>
        <EmptyState
          title="No groups yet"
          body="This workspace has no groups or tags set up. They are created on the ShowTrak desktop."
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen>
      <SectionTitle>Groups</SectionTitle>
      {Groups.map((Group) => {
        const Slug = Group.Slug || String(Group.GroupID);
        const Status = Controller?.getGroupStatus(Slug) ?? 'OFFLINE';
        const Members = MemberCounts.get(Group.GroupID) || 0;
        return (
          <Card key={Group.GroupID}>
            <Row
              title={Group.Title || Slug}
              subtitle={`${Members} ${Members === 1 ? 'member' : 'members'} · ${StatusLabel[Status]}`}
              leading={<StatusDot status={Status} />}
            />
            <View style={Styles.Actions}>
              {Capabilities.wol ? (
                <Button
                  label="Wake group"
                  style={Styles.Action}
                  confirm={{
                    title: `Wake ${Group.Title || Slug}?`,
                    message: `Sends a wake packet to all ${Members} members.`,
                    confirmLabel: 'Wake',
                  }}
                  onPress={() => Act((Controller) => Controller.wolGroup(Slug))}
                />
              ) : null}
              {Capabilities.groupManagement ? (
                <Button
                  label="Delete"
                  tone="danger"
                  style={Styles.Action}
                  confirm={{
                    title: `Delete ${Group.Title || Slug}?`,
                    message: 'Members are moved out of the group. This cannot be undone.',
                    confirmLabel: 'Delete',
                  }}
                  onPress={() => Manage((Controller) => Controller.deleteGroup(Group.GroupID))}
                />
              ) : null}
            </View>
          </Card>
        );
      })}

      {Tags.length ? (
        <>
          <SectionTitle>Tags</SectionTitle>
          {Tags.map((Tag) => {
            const Slug = Tag.Slug || String(Tag.TagID);
            const Status = Controller?.getTagStatus(Slug) ?? 'OFFLINE';
            return (
              <Card key={Tag.TagID}>
                <Row
                  title={Slug}
                  subtitle={StatusLabel[Status]}
                  leading={<StatusDot status={Status} />}
                />
              </Card>
            );
          })}
        </>
      ) : null}

      <SectionTitle>Manage</SectionTitle>
      {Capabilities.groupManagement ? (
        <Card>
          <TextInput
            style={Styles.Input}
            value={NewGroupTitle}
            onChangeText={SetNewGroupTitle}
            placeholder="New group name"
            placeholderTextColor={Colours.TextFaint}
            accessibilityLabel="New group name"
          />
          <Button
            label="Create group"
            tone="primary"
            disabled={!NewGroupTitle.trim()}
            onPress={async () => {
              const Result = await Manage((Controller) =>
                Controller.createGroup(NewGroupTitle.trim())
              );
              if (Result.ok) SetNewGroupTitle('');
              return Result;
            }}
          />
        </Card>
      ) : Capabilities.editMode ? (
        // In EDIT mode but still not allowed: the operator cannot fix this from
        // here, so say who can rather than showing a control that will fail.
        <Muted>
          Group management is switched off for ShowTrak Remote on this server. It can be enabled
          under ShowTrak Remote Permissions in its Settings.
        </Muted>
      ) : (
        // Mode-blocked: they CAN fix this, so offer the fix rather than hiding it.
        <Card>
          <Text style={Styles.Blocked}>The server is in Show mode, so nothing can be edited.</Text>
          <Button
            label="Switch to Edit mode"
            confirm={{
              title: 'Switch to Edit mode?',
              message: 'This changes the mode for everyone, including the desk.',
              confirmLabel: 'Switch',
            }}
            onPress={() => Act((Controller) => Controller.enterEditMode())}
          />
        </Card>
      )}
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  Actions: {
    flexDirection: 'row',
    gap: Spacing.Small,
  },
  Action: {
    flex: 1,
  },
  Input: {
    minHeight: MinTouchTarget,
    backgroundColor: Colours.SurfaceRaised,
    borderRadius: Radius.Small,
    borderWidth: 1,
    borderColor: Colours.Border,
    paddingHorizontal: Spacing.Medium,
    color: Colours.Text,
    fontSize: FontSize.Body,
  },
  Blocked: {
    color: Colours.TextMuted,
    fontSize: FontSize.Body,
    lineHeight: 21,
  },
});
