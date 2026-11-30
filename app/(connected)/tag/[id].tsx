// One tag: its look and its members - the desk's Tag Manager editor.
//
// Unlike a group, a tag is edited as a DRAFT and saved with one button, as on
// the desk: its members are a scope picked across a whole screen of ticks, and
// those should land together or not at all rather than one push per tick.
//
// The save order is the desk's: the slug first, and if it is refused (empty,
// malformed, or another tag already has it in any letter case) nothing else is
// sent, so a tag never ends up half-renamed with its new colour. The rest are
// independent; if some fail, the ones that did not are kept and the failures
// are listed.
//
// Tags are a CLIENT-category setting on the server, so editing needs the client
// permission, not the group one.

import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DeriveClientStatus, ScriptColourHex, type TagView } from '@showtrak/server-sdk';

import {
  SlugProblem,
  TAG_DISPLAY_OPTIONS,
  TagDisplayOf,
  type TagDisplay,
} from '../../../src/lib/organisation';
import { NormalizeScope, ScopesEqual, type Scope } from '../../../src/lib/scope-model';
import { useClients, useTags } from '../../../src/state/hooks';
import { Change, Session } from '../../../src/state/session';
import {
  Button,
  Card,
  EmptyState,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import { ColourPicker, EditGate, Field, SelectField, useEditing } from '../../../src/ui/form';
import { ScopeField } from '../../../src/ui/scope-picker';
import { EntityLabel, StatusDot, StatusLabel } from '../../../src/ui/status';
import { NormalizeTagIcon, TAG_ICON_CHOICES, TagIconGlyph } from '../../../src/ui/tag-icons';
import { FontSize, Radius, Spacing, Tint, useTheme } from '../../../src/ui/theme';

/** A TagView as the server sends it: Display is on the wire, not in the SDK type. */
type WireTag = TagView & { Display?: string };

interface Draft {
  Slug: string;
  Colour: number;
  Icon: string;
  Display: TagDisplay;
  Scope: Scope;
}

function DraftOf(Tag: WireTag): Draft {
  return {
    Slug: Tag.Slug || '',
    Colour: Tag.Colour ?? 6,
    Icon: NormalizeTagIcon(Tag.Icon) || 'tag',
    Display: TagDisplayOf(Tag.Display),
    Scope: NormalizeScope(Tag.Scope),
  };
}

export default function TagScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const TagID = Number(id);
  const Tags = useTags() as WireTag[];
  const Tag = Tags.find((Entry) => Entry.TagID === TagID);
  const Editing = useEditing('clientManagement');

  if (!Tag) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: 'Tag' }} />
        <EmptyState
          icon="tag-off-outline"
          title="Tag not found"
          body="It may have been deleted at the desk."
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen>
      <Stack.Screen options={{ title: Tag.Slug || 'Tag' }} />
      <TagMembers tag={Tag} />
      <SectionTitle>Settings</SectionTitle>
      <EditGate {...Editing} what="tags">
        <TagEditor tag={Tag} />
      </EditGate>
    </ScrollScreen>
  );
}

/** Who carries the tag right now, with its rolled-up status. Read-only. */
function TagMembers({ tag }: { tag: WireTag }) {
  // Re-read on every push: membership follows groups and entities.
  useClients();
  const Controller = Session.getController();
  const Slug = tag.Slug || String(tag.TagID);
  const Members = Controller?.getTagMembers(Slug) ?? [];
  const Status = Controller?.getTagStatus(Slug) ?? 'OFFLINE';
  return (
    <>
      <SectionTitle>{Members.length ? `Members · ${StatusLabel[Status]}` : 'Members'}</SectionTitle>
      {Members.length ? (
        <ListCard>
          {Members.map((Member, Index) => (
            <ListRow
              key={Member.UUID}
              title={EntityLabel(Member)}
              left={<StatusDot status={DeriveClientStatus(Member)} />}
              onPress={() =>
                router.push(`/client/${encodeURIComponent(Member.Slug || Member.UUID)}`)
              }
              last={Index === Members.length - 1}
            />
          ))}
        </ListCard>
      ) : (
        <Card>
          <Muted>Nothing carries this tag yet.</Muted>
        </Card>
      )}
    </>
  );
}

function TagEditor({ tag }: { tag: WireTag }) {
  const T = useTheme();
  const [Value, SetValue] = useState<Draft>(() => DraftOf(tag));
  const [Issues, SetIssues] = useState<string[]>([]);
  const Saved = useMemo(() => DraftOf(tag), [tag]);
  // A different tag (navigating between tags reuses the screen) starts afresh.
  useEffect(() => {
    SetValue(DraftOf(tag));
    SetIssues([]);
    // Only the identity of the tag resets the draft; pushes for the same tag
    // must not wipe an edit in progress.
  }, [tag.TagID]);

  const Dirty =
    Value.Slug.trim() !== Saved.Slug ||
    Value.Colour !== Saved.Colour ||
    Value.Icon !== Saved.Icon ||
    Value.Display !== Saved.Display ||
    !ScopesEqual(Value.Scope, Saved.Scope);
  const SlugIssue = SlugProblem(Value.Slug);
  const Patch = (Changes: Partial<Draft>) => SetValue((Prev) => ({ ...Prev, ...Changes }));
  const Id = tag.TagID;

  const Save = async () => {
    SetIssues([]);
    // Slug first; stop if it fails.
    const SlugResult = await Change((C) => C.rpc?.('Tags:SetSlug', [Id, Value.Slug.trim()]));
    if (!SlugResult.ok) {
      SetIssues([SlugResult.detail]);
      return SlugResult;
    }
    const Results = [
      await Change((C) => C.rpc?.('Tags:SetColour', [Id, Value.Colour])),
      await Change((C) => C.rpc?.('Tags:SetIcon', [Id, NormalizeTagIcon(Value.Icon) || 'tag'])),
      await Change((C) => C.rpc?.('Tags:SetDisplay', [Id, Value.Display])),
      await Change((C) => C.rpc?.('Tags:SetScope', [Id, Value.Scope])),
    ];
    const Failed = Results.filter((Result) => !Result.ok).map((Result) => Result.detail);
    if (Failed.length) {
      SetIssues(Failed);
      return { ok: false, detail: `Partly saved. ${Failed.join(' ')}` };
    }
    return { ok: true, detail: 'Saved' };
  };

  const Colour = ScriptColourHex(Value.Colour);

  return (
    <Card>
      <View style={Styles.Preview}>
        <IconDisc name={TagIconGlyph(Value.Icon)} colour={Colour} size={40} />
        <Text style={[Styles.PreviewName, { color: T.Text }]} numberOfLines={1}>
          {Value.Slug || 'Untitled'}
        </Text>
      </View>

      <Field label="Name" hint="Also the tag’s slug: letters, numbers, - and _.">
        <TextField
          value={Value.Slug}
          onChangeText={(Slug) => Patch({ Slug })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={64}
          accessibilityLabel="Tag name"
          error={Value.Slug !== Saved.Slug ? SlugIssue : null}
        />
      </Field>

      <ColourPicker
        label="Colour"
        value={Value.Colour}
        allowNone={false}
        onChange={(Next) => Patch({ Colour: Next ?? 6 })}
      />

      <Field label="Icon" hint="Any Bootstrap Icons name works; the desk draws it.">
        <View style={Styles.Icons}>
          {TAG_ICON_CHOICES.map((Choice) => {
            const On = Choice.bi === Value.Icon;
            return (
              <Pressable
                key={Choice.bi}
                accessibilityRole="button"
                accessibilityLabel={Choice.label}
                accessibilityState={{ selected: On }}
                onPress={() => Patch({ Icon: Choice.bi })}
                style={[
                  Styles.Icon,
                  {
                    backgroundColor: On ? Tint(Colour, 0.2) : T.Input,
                    borderColor: On ? Colour : T.Border,
                  },
                ]}
              >
                <MaterialCommunityIcons
                  name={Choice.glyph}
                  size={20}
                  color={On ? Colour : T.TextMuted}
                />
              </Pressable>
            );
          })}
        </View>
        <TextField
          value={Value.Icon}
          onChangeText={(Icon) => Patch({ Icon })}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={64}
          placeholder="tag"
          accessibilityLabel="Icon name"
        />
      </Field>

      <SelectField
        label="On tiles"
        value={Value.Display}
        options={TAG_DISPLAY_OPTIONS}
        onChange={(Display) => Patch({ Display })}
      />

      <ScopeField
        label="Members"
        title={`Members of ${Value.Slug || 'tag'}`}
        hint="Groups follow their members; a tag here makes this one a superset of it."
        placeholder="No members"
        value={Value.Scope}
        onChange={(Scope) => Patch({ Scope })}
        excludeTagId={Id}
      />

      {Issues.length ? (
        <View style={[Styles.Issues, { borderColor: T.Danger }]}>
          {Issues.map((Issue) => (
            <Text key={Issue} style={[Styles.Issue, { color: T.Danger }]}>
              {Issue}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={Styles.Actions}>
        <Button
          label="Revert"
          disabled={!Dirty}
          onPress={() => {
            SetValue(Saved);
            SetIssues([]);
          }}
          style={Styles.Action}
        />
        <Button
          label="Save"
          tone="primary"
          disabled={!Dirty || !!SlugIssue}
          onPress={Save}
          style={Styles.Action}
        />
      </View>

      <Button
        label="Delete tag"
        tone="danger"
        icon="trash-can-outline"
        confirm={{
          title: `Delete ${tag.Slug || 'this tag'}?`,
          message:
            'Only the tag goes; its members are untouched. Alert rules and tags that name it stop matching through it.',
          confirmLabel: 'Delete',
        }}
        onPress={async () => {
          const Result = await Change((C) => C.rpc?.('Tags:Delete', [Id]));
          if (Result.ok && router.canGoBack()) router.back();
          return Result;
        }}
      />
    </Card>
  );
}

const Styles = StyleSheet.create({
  Preview: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Medium },
  PreviewName: { flex: 1, fontSize: FontSize.Heading, fontWeight: '700' },
  Icons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Icon: {
    width: 40,
    height: 40,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  Issues: {
    borderWidth: 1,
    borderRadius: Radius.Medium,
    padding: Spacing.Medium,
    gap: Spacing.Tight,
  },
  Issue: { fontSize: FontSize.Small },
  Actions: { flexDirection: 'row', gap: Spacing.Small },
  Action: { flex: 1 },
});
