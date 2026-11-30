// Which tags one entity carries, with a switch per tag - the phone version of
// the desk's per-entity tag picker (tag-picker.ts).
//
// A tag's membership is a scope, so "give this machine the tag" means adding
// the machine's ScopedID to that tag's Scope.Clients (Tags:SetScope). Only that
// DIRECT membership can be switched here. A machine that has a tag because its
// group, every client, or another tag is in the scope shows the tag on and
// locked, with the reason: switching it off would mean rewriting the tag for
// every other machine it covers, which is never what someone editing one
// machine means. That is done in the tag's own editor.
//
// Drop it into any entity editor:
//
//   <TagMembership scopedId={ScopedIDForClientView(Client)} groupId={Client.GroupID} />
//
// Tags arrive by push (SetTagList), so the switches follow every change,
// including ones made at the desk.

import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { ScriptColourHex } from '@showtrak/server-sdk';

import { ScopeMembershipKindFor, SetScopeClient } from '../lib/scope-model';
import { useTags } from '../state/hooks';
import { Change } from '../state/session';
import { IconDisc, ListCard, ListRow, Muted, RunReported, Toggle } from './components';
import { useEditing } from './form';
import { TagIconGlyph } from './tag-icons';
import { FontSize, Spacing, useTheme } from './theme';

const REASON: Record<string, string> = {
  group: 'Via its group',
  workspace: 'Every client has it',
  tag: 'Via another tag',
};

export function TagMembership({
  scopedId,
  groupId,
  showEmpty = true,
}: {
  /**
   * The entity's ScopedID: a client's UUID, a dummy's or kiosk's BARE UUID, or
   * `monitor:<TargetID>`. From a pushed ClientView use ScopedIDForClientView.
   */
  scopedId: string;
  /** The entity's group, so group-based membership is recognised. */
  groupId?: number | null;
  /** Say so when the workspace has no tags (default), rather than render nothing. */
  showEmpty?: boolean;
}) {
  const T = useTheme();
  const Tags = useTags();
  // Tags are a CLIENT-category setting on the server.
  const Editing = useEditing('clientManagement');
  const Entity = { ScopedID: scopedId, GroupID: groupId ?? null };

  if (!Tags.length) {
    return showEmpty ? <Muted>No tags are set up on this server.</Muted> : null;
  }

  return (
    <View style={Styles.Wrap}>
      <ListCard>
        {Tags.map((Tag, Index) => {
          const Kind = ScopeMembershipKindFor(Tag.Scope, Entity, Tags);
          const Locked = Kind !== null && Kind !== 'direct';
          const Colour = ScriptColourHex(Tag.Colour);
          const Name = Tag.Slug || `Tag ${Tag.TagID}`;
          const CanToggle = Editing.allowed && !Locked;
          const SetMember = (On: boolean) =>
            void RunReported(() =>
              Change((Controller) =>
                Controller.rpc?.('Tags:SetScope', [
                  Tag.TagID,
                  SetScopeClient(Tag.Scope, scopedId, On),
                ])
              )
            );
          return (
            <ListRow
              key={Tag.TagID}
              title={Name}
              subtitle={Locked ? REASON[Kind] : null}
              left={<IconDisc name={TagIconGlyph(Tag.Icon)} colour={Colour} size={30} />}
              // Long-press opens the tag itself, where a locked membership can
              // actually be changed.
              onLongPress={() => router.push(`/tag/${Tag.TagID}`)}
              // The whole row toggles, as a settings row does, so the target is
              // not just the switch; and so a screen reader, which reads the
              // row as one control, can change it at all.
              onPress={CanToggle ? () => SetMember(Kind === null) : undefined}
              accessibilityRole="checkbox"
              accessibilityLabel={`Tag ${Name}`}
              accessibilityState={{ checked: Kind !== null, disabled: !CanToggle }}
              chevron={false}
              last={Index === Tags.length - 1}
              right={
                <Toggle
                  value={Kind !== null}
                  disabled={!Editing.allowed || Locked}
                  trackColor={{ true: Colour, false: T.Track }}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  onValueChange={SetMember}
                />
              }
            />
          );
        })}
      </ListCard>
      {!Editing.allowed ? (
        <Text style={[Styles.Hint, { color: T.TextMuted }]}>
          {Editing.editMode
            ? 'Changing tags is switched off for ShowTrak Remote on this server.'
            : 'Switch the server to Edit mode to change tags.'}
        </Text>
      ) : null}
    </View>
  );
}

const Styles = StyleSheet.create({
  Wrap: { gap: Spacing.Small },
  Hint: { fontSize: FontSize.Caption, lineHeight: 16 },
});
