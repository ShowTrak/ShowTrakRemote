// Scripts, and who to run them on.
//
// Every script here is arbitrary code the operator wrote, fired at machines they
// cannot see from where they are standing. So the scope is chosen explicitly and
// the confirmation names both the script and the target — "Run reboot?" with no
// mention of scope is how a whole venue gets rebooted during a show.
//
// The palette comes from the SDK, which mirrors the desktop's, so a script that
// is red on the desk is red here. Colour is often the only thing the operator
// checks before tapping.

import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ScriptColourHex } from '@showtrak/server-sdk';

import { useCapabilities, useGroups, useScripts } from '../../src/state/hooks';
import { Act } from '../../src/state/session';
import { Button, EmptyState, Muted, ScrollScreen, SectionTitle } from '../../src/ui/components';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from '../../src/ui/theme';

type Scope = { kind: 'all' } | { kind: 'group'; slug: string; title: string };

export default function ScriptsScreen() {
  const Scripts = useScripts();
  const Groups = useGroups();
  const Capabilities = useCapabilities();
  const [Selected, SetSelected] = useState<Scope>({ kind: 'all' });

  if (!Capabilities.scripts) {
    return (
      <ScrollScreen>
        <EmptyState
          title="Scripts are switched off"
          body="Script execution is disabled for ShowTrak Remote on this server. It can be enabled under ShowTrak Remote Permissions in its Settings."
        />
      </ScrollScreen>
    );
  }

  if (!Scripts.length) {
    return (
      <ScrollScreen>
        <EmptyState
          title="No scripts"
          body="This workspace has no scripts yet. They are written and managed on the ShowTrak desktop."
        />
      </ScrollScreen>
    );
  }

  const ScopeLabel = Selected.kind === 'all' ? 'every client' : Selected.title;

  const Run = (scriptId: string) =>
    Act((Controller) =>
      Selected.kind === 'all'
        ? Controller.runScriptOnAll(scriptId)
        : Controller.runScriptOnGroup(Selected.slug, scriptId)
    );

  return (
    <ScrollScreen>
      <SectionTitle>Run on</SectionTitle>
      <View style={Styles.Scopes}>
        <ScopeChip
          label="Everything"
          active={Selected.kind === 'all'}
          onPress={() => SetSelected({ kind: 'all' })}
        />
        {Groups.map((Group) => {
          const Slug = Group.Slug || String(Group.GroupID);
          const Title = Group.Title || Slug;
          return (
            <ScopeChip
              key={Group.GroupID}
              label={Title}
              active={Selected.kind === 'group' && Selected.slug === Slug}
              onPress={() => SetSelected({ kind: 'group', slug: Slug, title: Title })}
            />
          );
        })}
      </View>

      <SectionTitle>Scripts</SectionTitle>
      {Scripts.map((Script) => {
        const Name = Script.Name || Script.ID;
        return (
          <View key={Script.ID} style={Styles.ScriptRow}>
            <View
              style={[
                Styles.ColourBar,
                {
                  backgroundColor: ScriptColourHex(
                    (Script as { ColourIndex?: number }).ColourIndex
                  ),
                },
              ]}
            />
            <Button
              label={Name}
              style={Styles.ScriptButton}
              confirm={{
                title: `Run “${Name}”?`,
                // Naming the scope in the confirmation is the whole point: this
                // is the last chance to notice that "Everything" is selected.
                message: `This runs on ${ScopeLabel}.`,
                confirmLabel: 'Run',
              }}
              onPress={() => Run(Script.ID)}
            />
          </View>
        );
      })}

      <Muted>Scripts run on the machines themselves. Their output appears on the desktop.</Muted>
    </ScrollScreen>
  );
}

function ScopeChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => [
        Styles.Chip,
        active && Styles.ChipActive,
        pressed && Styles.ChipPressed,
      ]}
    >
      <Text style={[Styles.ChipLabel, active && Styles.ChipLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Scopes: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Small,
  },
  Chip: {
    minHeight: MinTouchTarget - 8,
    justifyContent: 'center',
    paddingHorizontal: Spacing.Medium,
    borderRadius: Radius.Large,
    backgroundColor: Colours.Surface,
    borderWidth: 1,
    borderColor: Colours.Border,
  },
  ChipActive: {
    backgroundColor: Colours.Accent,
    borderColor: Colours.Accent,
  },
  ChipPressed: {
    opacity: 0.7,
  },
  ChipLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  ChipLabelActive: {
    color: Colours.AccentText,
  },
  ScriptRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: Spacing.Small,
  },
  ColourBar: {
    width: 6,
    borderRadius: 3,
  },
  ScriptButton: {
    flex: 1,
  },
});
