// The scope picker: choosing WHICH machines something applies to — a tag's
// members now, an alert rule's targets and a script's whitelist next.
//
// The phone version of the desk's scope-picker.ts, on top of the same pure
// model (src/lib/scope-model.ts). Two of the desk's rules carry over because
// they are what make it trustworthy:
//
//   1. Every tick writes straight through to the caller (`onChange`). There is
//      no cancel inside the picker: a picker that silently discards a hundred
//      ticks when it is swiped away is the failure the desk designed out. The
//      CALLER decides when the scope is saved to the server (an editor's Save
//      button), which is where a cancel belongs.
//
//   2. Tags are a category alongside groups and machines. A selected tag means
//      "whatever carries this tag, now and later", so the machines it covers
//      are shown ticked but LOCKED, "by <tag>": unticking one would mean
//      rewriting the tag for every other scope that uses it.
//
// Usage (an editor holding a draft):
//
//   const [Draft, SetDraft] = useState<Scope>(NormalizeScope(Rule.Targets));
//   <ScopeField label="Targets" value={Draft} onChange={SetDraft} allowChecks />
//
// `ScopeField` is a form field (summary + a full-screen picker). `ScopePickerList`
// is the picker body on its own, for a screen that wants it inline, and
// `useScopeModel` is the model both render, for a caller that wants a summary or
// coverage without the UI.

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ScriptColourHex } from '@showtrak/server-sdk';

import {
  BuildScopeModel,
  EntitiesFromClientViews,
  GroupSelectionState,
  MatchesScopeSearch,
  NormalizeScope,
  RemoveScopeGroup,
  ResolveDirectSelection,
  ResolveTagCoverage,
  SummarizeScope,
  ToggleScopeEntity,
  ToggleScopeGroup,
  ToggleScopeTag,
  ToggleScopeWorkspace,
  UnknownScopeParts,
  WorkspaceSelectionState,
  type MonitorWithChecks,
  type Scope,
  type ScopeEntity,
  type ScopeEntityKind,
  type ScopeInput,
  type ScopeModel,
} from '../lib/scope-model';
import { useClients, useGroups, useTags } from '../state/hooks';
import { Session } from '../state/session';
import { Button, IconButton, TextField, type IconName } from './components';
import { Field } from './form';
import { TagIconGlyph } from './tag-icons';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme } from './theme';

/** What the picker offers. Shared by every component and hook in this file. */
export interface ScopeSourceOptions {
  /**
   * Offer individual monitor checks (`check:<id>`), nested under their monitor.
   * Only alert rules can target a check. Checks are read with
   * GetAllMonitoringTargets when the picker mounts.
   */
  allowChecks?: boolean;
  /**
   * Entity kinds to offer. Defaults to clients, monitors, dummies and kiosks
   * (plus checks with `allowChecks`). Pass a narrower list for a scope whose
   * owner cannot reach some kinds.
   */
  kinds?: readonly ScopeEntityKind[];
  /** Hide this tag from the Tags section: the tag being edited. */
  excludeTagId?: number | null;
  /** Show the Tags section (default true). */
  showTags?: boolean;
}

export interface ScopePickerProps extends ScopeSourceOptions {
  /** The current scope (any scope-shaped value; it is normalised). */
  value: ScopeInput;
  /** Called with the next scope on every tick. */
  onChange: (next: Scope) => void;
  /** Disable every control (no edit permission). */
  disabled?: boolean;
}

const KIND_ICON: Record<ScopeEntityKind, IconName> = {
  client: 'desktop-classic',
  monitor: 'lan',
  check: 'check-network-outline',
  dummy: 'chip',
  freekiosk: 'tablet',
};

const KIND_LABEL: Record<ScopeEntityKind, string> = {
  client: 'Client',
  monitor: 'Monitor',
  check: 'Check',
  dummy: 'Dummy',
  freekiosk: 'FreeKiosk',
};

/**
 * Each monitor's checks, read once per mount while `enabled`. Null until loaded
 * (or when the read fails: the picker then offers no checks, and any check the
 * scope already names is kept and listed as "not found" rather than dropped).
 */
export function useMonitorChecks(enabled: boolean): MonitorWithChecks[] | null {
  const [Monitors, SetMonitors] = useState<MonitorWithChecks[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let Live = true;
    void Session.getController()
      ?.rpc?.('GetAllMonitoringTargets', [])
      .then((Result) => {
        if (Live && Result.ok && Array.isArray(Result.result)) {
          SetMonitors(Result.result as MonitorWithChecks[]);
        }
      });
    return () => {
      Live = false;
    };
  }, [enabled]);
  return Monitors;
}

/** The scope model for the live session, rebuilt as entities, groups and tags change. */
export function useScopeModel(Options: ScopeSourceOptions = {}): ScopeModel {
  const Clients = useClients();
  const Groups = useGroups();
  const Tags = useTags();
  const Monitors = useMonitorChecks(!!Options.allowChecks);
  const KindsKey = (Options.kinds || []).join(',');
  return useMemo(() => {
    // `allowChecks` adds checks to whichever kinds are offered.
    const Base: ScopeEntityKind[] = Options.kinds
      ? Options.kinds.filter((Kind) => Kind !== 'check')
      : ['client', 'monitor', 'dummy', 'freekiosk'];
    const Kinds = Options.allowChecks ? [...Base, 'check' as const] : Base;
    return BuildScopeModel({
      Entities: EntitiesFromClientViews(Clients, { Kinds, Monitors: Monitors || [] }),
      Groups,
      Tags: Options.showTags === false ? [] : Tags,
      ExcludeTagID: Options.excludeTagId,
    });
    // Options.kinds is compared by content (KindsKey), not identity.
  }, [
    Clients,
    Groups,
    Tags,
    Monitors,
    KindsKey,
    Options.allowChecks,
    Options.excludeTagId,
    Options.showTags,
  ]);
}

/**
 * A form field showing the scope's summary; tapping it opens the full-screen
 * picker. Every tick inside goes straight to `onChange`.
 */
export function ScopeField({
  label,
  hint,
  placeholder = 'Nothing selected',
  title,
  value,
  onChange,
  disabled = false,
  ...Source
}: ScopePickerProps & {
  label: string;
  hint?: string | null;
  /** Summary when the scope is empty. */
  placeholder?: string;
  /** The picker's title; defaults to the label. */
  title?: string;
}) {
  const T = useTheme();
  const [Open, SetOpen] = useState(false);
  const Model = useScopeModel(Source);
  const Summary = SummarizeScope(value, Model, placeholder);
  return (
    <Field label={label} hint={hint}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${Summary}`}
        onPress={() => SetOpen(true)}
        style={({ pressed }) => [
          Styles.FieldButton,
          { backgroundColor: T.Input, borderColor: T.Border },
          pressed && { backgroundColor: T.SurfacePressed },
        ]}
      >
        <Text style={[Styles.FieldText, { color: T.Text }]} numberOfLines={1}>
          {Summary}
        </Text>
        <MaterialCommunityIcons name="chevron-right" size={20} color={T.TextMuted} />
      </Pressable>
      <ScopePickerModal
        visible={Open}
        title={title || label}
        onClose={() => SetOpen(false)}
        value={value}
        onChange={onChange}
        disabled={disabled}
        {...Source}
      />
    </Field>
  );
}

/** The picker as a full-screen sheet. Closing keeps every tick (see the header). */
export function ScopePickerModal({
  visible,
  title,
  onClose,
  ...Props
}: ScopePickerProps & { visible: boolean; title: string; onClose: () => void }) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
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
            {title}
          </Text>
          <Button label="Done" tone="ghost" small onPress={onClose} />
        </View>
        <ScopePickerList {...Props} bottomInset={Insets.bottom} />
      </View>
    </Modal>
  );
}

/**
 * The picker body: search, then Everything, Tags, and Groups & Clients (plus
 * anything the scope names that no longer exists). Scrolls by itself.
 */
export function ScopePickerList({
  value,
  onChange,
  disabled = false,
  bottomInset = 0,
  ...Source
}: ScopePickerProps & { bottomInset?: number }) {
  const T = useTheme();
  const Tags = useTags();
  const Model = useScopeModel(Source);
  const [Search, SetSearch] = useState('');
  const [Collapsed, SetCollapsed] = useState<Set<number>>(new Set());
  const Needle = Search.trim().toLowerCase();

  const Current = NormalizeScope(value);
  const Selected = ResolveDirectSelection(Current, Model);
  const Coverage = ResolveTagCoverage(Current, Model, Tags);
  const Unknown = UnknownScopeParts(Current, Model);
  const Set_ = (Next: Scope) => {
    if (!disabled) onChange(Next);
  };

  const EntityRows = (Entities: ScopeEntity[], GroupMatches: boolean) => {
    // Checks nest under their monitor when it is in the same run.
    const Present = new Set(Entities.map((Entity) => Entity.ScopedID));
    const Top = Entities.filter(
      (Entity) => !(Entity.ParentScopedID && Present.has(Entity.ParentScopedID))
    );
    const Out: ReactNode[] = [];
    for (const Entity of Top) {
      const Checks = Entities.filter((Check) => Check.ParentScopedID === Entity.ScopedID);
      const SelfMatches = GroupMatches || MatchesScopeSearch(Entity.Label, Needle);
      const ShownChecks = SelfMatches
        ? Checks
        : Checks.filter((Check) => MatchesScopeSearch(Check.Label, Needle));
      if (!SelfMatches && !ShownChecks.length) continue;
      Out.push(
        <EntityRow
          key={Entity.ScopedID}
          entity={Entity}
          checked={Selected.has(Entity.ScopedID)}
          via={Coverage.get(Entity.ScopedID)}
          disabled={disabled}
          onToggle={(On) => Set_(ToggleScopeEntity(Current, Model, Entity.ScopedID, On))}
        />
      );
      for (const Check of ShownChecks) {
        Out.push(
          <EntityRow
            key={Check.ScopedID}
            entity={Check}
            label={Check.Label.split(' · ').slice(1).join(' · ') || Check.Label}
            depth={2}
            checked={Selected.has(Check.ScopedID)}
            via={Coverage.get(Check.ScopedID)}
            disabled={disabled}
            onToggle={(On) => Set_(ToggleScopeEntity(Current, Model, Check.ScopedID, On))}
          />
        );
      }
    }
    return Out;
  };

  const TagRows = Model.Tags.filter((Tag) => MatchesScopeSearch(Tag.Label, Needle));
  const GroupBlocks = Model.Groups.map((Group) => {
    const GroupMatches = MatchesScopeSearch(Group.Label, Needle) && !!Needle;
    const Rows = EntityRows(Group.Children, GroupMatches);
    if (Needle && !GroupMatches && !Rows.length) return null;
    const State = GroupSelectionState(Current, Model, Group.GroupID);
    const Folded = !Needle && Collapsed.has(Group.GroupID);
    return (
      <View key={Group.GroupID}>
        <CheckRow
          label={Group.Label}
          detail={`${Group.Children.length} ${Group.Children.length === 1 ? 'member' : 'members'}`}
          state={State}
          icon="folder-outline"
          bold
          disabled={disabled}
          onToggle={(On) => Set_(ToggleScopeGroup(Current, Model, Group.GroupID, On))}
          trailing={
            Group.Children.length ? (
              <IconButton
                icon={Folded ? 'chevron-down' : 'chevron-up'}
                label={Folded ? `Show ${Group.Label}` : `Hide ${Group.Label}`}
                size={20}
                color={T.TextMuted}
                onPress={() =>
                  SetCollapsed((Prev) => {
                    const Next = new Set(Prev);
                    if (Next.has(Group.GroupID)) Next.delete(Group.GroupID);
                    else Next.add(Group.GroupID);
                    return Next;
                  })
                }
              />
            ) : null
          }
        />
        {Folded ? null : Rows}
      </View>
    );
  }).filter(Boolean);
  const UngroupedRows = EntityRows(Model.Ungrouped, false);
  const NothingMatches =
    !!Needle && !TagRows.length && !GroupBlocks.length && !UngroupedRows.length;

  return (
    <ScrollView
      style={Styles.List}
      contentContainerStyle={[Styles.ListContent, { paddingBottom: bottomInset + Spacing.Large }]}
      keyboardShouldPersistTaps="handled"
    >
      <TextField
        value={Search}
        onChangeText={SetSearch}
        placeholder="Search tags, groups and clients"
        accessibilityLabel="Search"
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      {/* "All clients" is a control, not a search result, so it stays put
          while filtering: it is the one row that clears a bad selection. */}
      <Section title="Everything">
        <CheckRow
          label="All clients"
          detail="Every client, now and in future"
          icon="earth"
          bold
          state={WorkspaceSelectionState(Current, Model)}
          disabled={disabled}
          onToggle={(On) => Set_(ToggleScopeWorkspace(On))}
        />
      </Section>

      {TagRows.length ? (
        <Section title="Tags">
          {TagRows.map((Tag) => (
            <CheckRow
              key={Tag.TagID}
              label={Tag.Label}
              detail="Whatever carries this tag"
              icon={TagIconGlyph(Tag.Icon)}
              iconColour={ScriptColourHex(Tag.Colour)}
              state={Current.Tags.includes(Tag.TagID) ? 'all' : 'none'}
              disabled={disabled}
              onToggle={(On) => Set_(ToggleScopeTag(Current, Tag.TagID, On))}
            />
          ))}
        </Section>
      ) : null}

      {GroupBlocks.length || UngroupedRows.length ? (
        <Section title="Groups & clients">
          {GroupBlocks}
          {UngroupedRows.length && GroupBlocks.length ? (
            <Text style={[Styles.Subhead, { color: T.TextMuted }]}>Ungrouped</Text>
          ) : null}
          {UngroupedRows}
        </Section>
      ) : null}

      {Unknown.Clients.length || Unknown.Groups.length ? (
        <Section title="Not found">
          <Text style={[Styles.Note, { color: T.TextMuted }]}>
            Named by this scope but not on the server now (deleted, or not loaded). Kept until you
            remove them.
          </Text>
          {Unknown.Groups.map((GroupID) => (
            <CheckRow
              key={`g${GroupID}`}
              label={`Group ${GroupID}`}
              icon="folder-question-outline"
              state="all"
              disabled={disabled}
              onToggle={() => Set_(RemoveScopeGroup(Current, GroupID))}
            />
          ))}
          {Unknown.Clients.map((ID) => (
            <CheckRow
              key={ID}
              label={ID}
              icon="help-circle-outline"
              state="all"
              disabled={disabled}
              onToggle={() => Set_(ToggleScopeEntity(Current, Model, ID, false))}
            />
          ))}
        </Section>
      ) : null}

      {NothingMatches ? (
        <Text style={[Styles.Note, { color: T.TextMuted, textAlign: 'center' }]}>
          {`Nothing matches “${Search.trim()}”.`}
        </Text>
      ) : null}
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const T = useTheme();
  return (
    <View style={Styles.Section}>
      <Text style={[Styles.SectionTitle, { color: T.TextMuted }]}>{title}</Text>
      <View style={[Styles.Card, { backgroundColor: T.Surface, borderColor: T.Border }]}>
        {children}
      </View>
    </View>
  );
}

function EntityRow({
  entity,
  label,
  depth = 1,
  checked,
  via,
  disabled,
  onToggle,
}: {
  entity: ScopeEntity;
  label?: string;
  depth?: number;
  checked: boolean;
  via?: string[];
  disabled: boolean;
  onToggle: (on: boolean) => void;
}) {
  // Covered by a selected tag but not named directly: shown, and locked.
  const Implied = !checked && !!via && via.length > 0;
  const Detail = [
    KIND_LABEL[entity.Kind],
    entity.Detail,
    via && via.length ? `by ${via.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <CheckRow
      label={label || entity.Label}
      detail={Detail}
      icon={KIND_ICON[entity.Kind]}
      depth={depth}
      state={checked ? 'all' : Implied ? 'locked' : 'none'}
      disabled={disabled || Implied}
      onToggle={onToggle}
    />
  );
}

/** One tickable row. `locked` reads as covered but cannot be changed here. */
function CheckRow({
  label,
  detail,
  icon,
  iconColour,
  state,
  depth = 0,
  bold = false,
  disabled,
  onToggle,
  trailing,
}: {
  label: string;
  detail?: string | null;
  icon: IconName;
  iconColour?: string;
  state: 'all' | 'some' | 'none' | 'locked';
  depth?: number;
  bold?: boolean;
  disabled: boolean;
  onToggle: (on: boolean) => void;
  trailing?: ReactNode;
}) {
  const T = useTheme();
  const Box: IconName =
    state === 'all'
      ? 'checkbox-marked'
      : state === 'some'
        ? 'minus-box'
        : state === 'locked'
          ? 'checkbox-marked-outline'
          : 'checkbox-blank-outline';
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={detail || undefined}
      accessibilityState={{
        checked: state === 'all' || state === 'locked' ? true : state === 'some' ? 'mixed' : false,
        disabled,
      }}
      disabled={disabled}
      // A partly-selected row completes on tap, as on the desk.
      onPress={() => onToggle(state !== 'all')}
      style={({ pressed }) => [
        Styles.Row,
        { paddingLeft: Spacing.Medium + depth * Spacing.Large, borderBottomColor: T.Border },
        pressed && { backgroundColor: T.SurfacePressed },
      ]}
    >
      <MaterialCommunityIcons
        name={Box}
        size={22}
        color={state === 'none' ? T.TextMuted : state === 'locked' ? T.TextFaint : T.Accent}
      />
      <MaterialCommunityIcons name={icon} size={18} color={iconColour || T.TextMuted} />
      <View style={Styles.RowText}>
        <Text
          style={[
            Styles.RowLabel,
            { color: state === 'locked' ? T.TextMuted : T.Text },
            bold && { fontWeight: '700' },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        {detail ? (
          <Text style={[Styles.RowDetail, { color: T.TextMuted }]} numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {state === 'locked' ? (
        <MaterialCommunityIcons name="lock-outline" size={16} color={T.TextFaint} />
      ) : null}
      {trailing}
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  FieldButton: {
    minHeight: MinTouchTarget,
    borderRadius: Radius.Medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.Medium,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  FieldText: { flex: 1, fontSize: FontSize.Body },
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
  List: { flex: 1 },
  ListContent: { padding: Spacing.Large, gap: Spacing.Large },
  Section: { gap: Spacing.Small },
  SectionTitle: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  Subhead: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    paddingHorizontal: Spacing.Medium,
    paddingTop: Spacing.Medium,
    paddingBottom: Spacing.Tight,
  },
  Card: {
    borderRadius: Radius.Large,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  Row: {
    minHeight: MinTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    paddingRight: Spacing.Medium,
    paddingVertical: Spacing.Tight,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  RowText: { flex: 1, gap: 1 },
  RowLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  RowDetail: { fontSize: FontSize.Caption },
  Note: { fontSize: FontSize.Small, padding: Spacing.Medium },
});
