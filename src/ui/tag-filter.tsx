// The tag filter strip.
//
// Pinned to the top of the workspace because it answers the question a phone is
// usually held to answer: not "how is everything", but "how are the projectors".
// Tags are the operator's own cross-cutting collections — the one grouping that
// does not follow the group tree — so filtering by them is the fastest route
// from a hundred machines to the four that matter right now.
//
// Colours come from the SDK's shared palette, the same eight the desktop paints
// tags with, so a tag that is red on the desk is red here.

import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ScriptColourHex, type TagView } from '@showtrak/server-sdk';

import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from './theme';

/** No tag selected — the whole workspace. */
export const ALL_TAGS = null;

export function TagFilter({
  tags,
  selected,
  counts,
  onSelect,
}: {
  tags: TagView[];
  /** Slug of the selected tag, or null for everything. */
  selected: string | null;
  /** Member count per tag slug, so a tag that matches nothing can say so. */
  counts: Map<string, number>;
  onSelect: (slug: string | null) => void;
}) {
  // Nothing to filter by. Rendering an "All" chip on its own would be a control
  // that cannot change anything.
  if (!tags.length) return null;

  return (
    <View style={Styles.Bar}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={Styles.Strip}
        // The strip is the first thing under the header and scrolls sideways
        // inside a vertically-scrolling screen; without this a diagonal drag
        // fights the parent.
        directionalLockEnabled
      >
        <Chip label="All" active={selected === ALL_TAGS} onPress={() => onSelect(ALL_TAGS)} />
        {tags.map((Tag) => {
          const Slug = Tag.Slug || String(Tag.TagID);
          const Count = counts.get(Slug) ?? 0;
          return (
            <Chip
              key={Tag.TagID}
              label={Slug}
              count={Count}
              colour={ScriptColourHex((Tag as { Colour?: number }).Colour)}
              active={selected === Slug}
              // A tag covering nothing is shown but not selectable: hiding it
              // would make the strip's contents change as machines come and go,
              // and a strip that reorders under a thumb is worse than a dim chip.
              disabled={Count === 0}
              onPress={() => onSelect(Slug)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

function Chip({
  label,
  count,
  colour,
  active,
  disabled = false,
  onPress,
}: {
  label: string;
  count?: number;
  colour?: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      accessibilityLabel={count === undefined ? label : `${label}, ${count} clients`}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        Styles.Chip,
        active && Styles.ChipActive,
        active && colour ? { backgroundColor: colour, borderColor: colour } : null,
        disabled && Styles.ChipDisabled,
        pressed && Styles.ChipPressed,
      ]}
    >
      {colour && !active ? <View style={[Styles.Swatch, { backgroundColor: colour }]} /> : null}
      <Text style={[Styles.ChipLabel, active && Styles.ChipLabelActive]} numberOfLines={1}>
        {label}
      </Text>
      {count !== undefined ? (
        <Text style={[Styles.ChipCount, active && Styles.ChipLabelActive]}>{count}</Text>
      ) : null}
    </Pressable>
  );
}

const Styles = StyleSheet.create({
  Bar: {
    borderBottomWidth: 1,
    borderBottomColor: Colours.Border,
  },
  Strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: Spacing.Small,
  },
  Chip: {
    minHeight: MinTouchTarget - 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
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
  ChipDisabled: {
    opacity: 0.4,
  },
  ChipPressed: {
    opacity: 0.7,
  },
  Swatch: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  ChipLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  ChipLabelActive: {
    color: Colours.AccentText,
  },
  ChipCount: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
    fontVariant: ['tabular-nums'],
  },
});
