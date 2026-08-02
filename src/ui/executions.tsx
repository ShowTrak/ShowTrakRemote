// The live execution panel — the desktop's execution toast, on a phone.
//
// A script you fired from a phone is the one thing in this app where the
// operator has genuinely handed over control and has to be told what happened.
// Without this, "Sent to 5" is the last thing they ever hear, and the difference
// between a script that ran and one that failed on three machines is invisible.
//
// Behaviour is the desktop's, so watching the same run on both agrees:
//
//   Deployment executions are suppressed. Everything else shows.
//   The panel stays up while ANY execution is unfinished.
//   Five seconds after the last one settles, it goes — unless new work starts
//   inside that window, in which case the countdown is cancelled rather than
//   the panel flickering out and back.
//
// Rows are the server's order, which is the order each client works its queue.

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ScriptExecutionView } from '@showtrak/server-sdk';

import {
  AllSettled,
  DescribeExecution,
  ExecutionClientLabel,
  IsQueued,
  IsSettled,
  SETTLED_DISMISS_MS,
  SummariseExecutions,
} from '../lib/executions';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from './theme';

/** Status colours, from the SDK's palette so a row matches its tile. */
const TONE = {
  Running: Colours.Accent,
  Queued: 'rgba(120, 126, 134, 0.9)',
  Completed: 'rgba(38, 214, 44, 0.98)',
  Failed: 'rgba(224, 36, 36, 0.98)',
} as const;

function ToneFor(execution: ScriptExecutionView): string {
  if (execution.Status === 'Failed') return TONE.Failed;
  if (execution.Status === 'Completed') return TONE.Completed;
  return IsQueued(execution) ? TONE.Queued : TONE.Running;
}

/**
 * Decide whether the panel is up, given the current list.
 *
 * The dismissal is a timer rather than a derived value because it is about the
 * passage of time, not about the data: the list does not change when the five
 * seconds are up.
 *
 * What is REMEMBERED is which batch was dismissed, not a boolean. That is what
 * makes a new script fired during the countdown re-open the panel for free — the
 * batch key changes, so the stored key no longer matches and it is visible
 * again, with no second piece of state to keep in step.
 *
 * (An earlier version adjusted a boolean during render as well as in the effect.
 * Two things setting the same state on the same key is how you get "Maximum
 * update depth exceeded", which is exactly what it did.)
 */
function useVisibleWhileWorking(executions: ScriptExecutionView[]): boolean {
  // Size plus how many have settled: "another script started" and "one finished"
  // are both changes the countdown has to react to.
  const Key = `${executions.length}:${executions.filter(IsSettled).length}`;
  const [DismissedKey, SetDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!AllSettled(executions)) return;
    const Timer = setTimeout(() => SetDismissedKey(Key), SETTLED_DISMISS_MS);
    return () => clearTimeout(Timer);
  }, [Key, executions]);

  return executions.length > 0 && DismissedKey !== Key;
}

/**
 * The floating panel. Renders nothing when there is nothing to report.
 *
 * `inline` drops the absolute positioning for the client screen, where it sits
 * in the flow under the action chips rather than floating over a grid.
 */
export function ExecutionPanel({
  executions,
  inline = false,
  bottomInset = 0,
}: {
  executions: ScriptExecutionView[];
  inline?: boolean;
  /** Safe-area padding, so the floating panel clears the home indicator. */
  bottomInset?: number;
}) {
  const Visible = useVisibleWhileWorking(executions);
  const [Collapsed, SetCollapsed] = useState(false);

  if (!Visible) return null;

  const Summary = SummariseExecutions(executions);
  const Working = Summary.running > 0;

  return (
    <View
      style={[
        Styles.Panel,
        inline ? Styles.Inline : Styles.Floating,
        !inline && { bottom: bottomInset + Spacing.Small },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Script executions, ${Summary.label}`}
        accessibilityState={{ expanded: !Collapsed }}
        onPress={() => SetCollapsed((Value) => !Value)}
        style={({ pressed }) => [Styles.Header, pressed && Styles.Pressed]}
      >
        <Ionicons
          name={Working ? 'sync' : Summary.failed > 0 ? 'alert-circle' : 'checkmark-circle'}
          size={18}
          color={Summary.failed > 0 ? TONE.Failed : Working ? Colours.Accent : TONE.Completed}
        />
        <Text style={Styles.HeaderTitle} numberOfLines={1}>
          {Working ? 'Running scripts' : 'Scripts finished'}
        </Text>
        <Text style={Styles.HeaderCount}>{Summary.label}</Text>
        <Ionicons
          name={Collapsed ? 'chevron-up' : 'chevron-down'}
          size={16}
          color={Colours.TextFaint}
        />
      </Pressable>

      {Collapsed ? null : (
        <ScrollView
          style={Styles.List}
          contentContainerStyle={Styles.ListContent}
          showsVerticalScrollIndicator={false}
        >
          {executions.map((Execution) => (
            <ExecutionRow key={Execution.RequestID} execution={Execution} />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

function ExecutionRow({ execution }: { execution: ScriptExecutionView }) {
  const Tone = ToneFor(execution);
  const Pending = execution.Status === 'Pending';
  // A settled execution fills its bar regardless of the last progress figure it
  // reported — a script that failed at 40% should not leave a bar that looks
  // like it is still going.
  const Percent = Pending ? Math.max(0, Math.min(100, execution.Progress || 0)) : 100;

  return (
    <View style={Styles.Row}>
      <View style={Styles.RowHeader}>
        <View style={[Styles.Dot, { backgroundColor: Tone }]} />
        <Text style={Styles.RowClient} numberOfLines={1}>
          {ExecutionClientLabel(execution)}
        </Text>
        <Text style={Styles.RowScript} numberOfLines={1}>
          {execution.Script?.Name || execution.Script?.ID || 'Script'}
        </Text>
      </View>

      <View style={Styles.Track}>
        <View style={[Styles.Fill, { width: `${Percent}%`, backgroundColor: Tone }]} />
      </View>

      <Text
        style={[Styles.RowState, execution.Status === 'Failed' && Styles.RowStateFailed]}
        numberOfLines={2}
      >
        {DescribeExecution(execution)}
      </Text>
    </View>
  );
}

const Styles = StyleSheet.create({
  Panel: {
    borderRadius: Radius.Medium,
    borderWidth: 1,
    borderColor: Colours.Border,
    backgroundColor: 'rgba(17, 14, 41, 0.97)',
    overflow: 'hidden',
  },
  Floating: {
    position: 'absolute',
    left: Spacing.Medium,
    right: Spacing.Medium,
    // Above the selection bar, which is the only other thing down here.
    zIndex: 10,
  },
  Inline: {
    marginTop: Spacing.Small,
  },
  Header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget,
    paddingHorizontal: Spacing.Medium,
  },
  Pressed: {
    opacity: 0.7,
  },
  HeaderTitle: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
  HeaderCount: {
    flex: 1,
    textAlign: 'right',
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
  },
  List: {
    // Four rows or so, then it scrolls. A twenty-machine run must not cover the
    // grid it is reporting on.
    maxHeight: 210,
  },
  ListContent: {
    paddingHorizontal: Spacing.Medium,
    paddingBottom: Spacing.Medium,
    gap: Spacing.Medium,
  },
  Row: {
    gap: Spacing.Tight,
  },
  RowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  Dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  RowClient: {
    flexShrink: 1,
    color: Colours.Text,
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  RowScript: {
    flex: 1,
    textAlign: 'right',
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
  },
  Track: {
    height: 3,
    borderRadius: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    overflow: 'hidden',
  },
  Fill: {
    height: '100%',
    borderRadius: 5,
  },
  RowState: {
    color: Colours.TextMuted,
    fontSize: 10,
  },
  RowStateFailed: {
    color: TONE.Failed,
    fontWeight: '600',
  },
});
