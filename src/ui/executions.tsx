// The live execution panel - the desktop's execution toast, on a phone.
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
//   Five seconds after the last one settles cleanly, it goes - unless new work
//   starts inside that window, in which case the countdown is cancelled rather
//   than the panel flickering out and back.
//   A batch with a failure stays until the operator closes it, with Retry on
//   each failure the server can retry and "Retry N failed" in the header.
//   Each row opens its console, and the panel never closes under an open one.
//
// Closing the panel here is local to the phone. The desk clears finished rows
// on its own schedule; a phone wiping them would take them off the desk's
// panel while its operator may be reading them.
//
// Rows are the server's order, which is the order each client works its queue.

import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ScriptExecutionView } from '@showtrak/server-sdk';

import {
  AllSettled,
  DescribeExecution,
  ExecutionClientLabel,
  IsQueued,
  IsRetryableExecution,
  IsSettled,
  RetryableRequestIds,
  SETTLED_DISMISS_MS,
  ShouldAutoDismiss,
  SummariseExecutions,
} from '../lib/executions';
import { useCapabilities } from '../state/hooks';
import { Change, Session } from '../state/session';
import { Button, IconButton } from './components';
import { ExecutionConsoleSheet } from './execution-console';
import { FontSize, MinTouchTarget, Radius, Spacing, useTheme, type Palette } from './theme';

function ToneFor(execution: ScriptExecutionView, t: Palette): string {
  if (execution.Status === 'Failed') return t.Status.OFFLINE;
  if (execution.Status === 'Completed') return t.Status.ONLINE;
  return IsQueued(execution) ? t.Status.IDLE : t.Accent;
}

/**
 * Decide whether the panel is up, given the current list.
 *
 * The dismissal is a timer rather than a derived value because it is about the
 * passage of time, not about the data: the list does not change when the five
 * seconds are up.
 *
 * What is REMEMBERED is which batch was dismissed, not a boolean. That is what
 * makes a new script fired during the countdown re-open the panel for free - the
 * batch key changes, so the stored key no longer matches and it is visible
 * again, with no second piece of state to keep in step.
 *
 * (An earlier version adjusted a boolean during render as well as in the effect.
 * Two things setting the same state on the same key is how you get "Maximum
 * update depth exceeded", which is exactly what it did.)
 */
function useVisibleWhileWorking(
  executions: ScriptExecutionView[],
  /** Something on screen depends on the panel (an open console): no countdown. */
  hold: boolean
): { visible: boolean; dismiss: () => void } {
  // Size plus how many have settled and failed: "another script started", "one
  // finished" and "a retry replaced a failure" are all changes the countdown,
  // and a closed panel, have to react to.
  const Key = `${executions.length}:${executions.filter(IsSettled).length}:${
    executions.filter((Execution) => Execution.Status === 'Failed').length
  }`;
  const [DismissedKey, SetDismissedKey] = useState<string | null>(null);

  useEffect(() => {
    if (hold || !ShouldAutoDismiss(executions)) return;
    const Timer = setTimeout(() => SetDismissedKey(Key), SETTLED_DISMISS_MS);
    return () => clearTimeout(Timer);
  }, [Key, executions, hold]);

  return {
    visible: executions.length > 0 && DismissedKey !== Key,
    dismiss: () => SetDismissedKey(Key),
  };
}

/** Ask the server to retry these failures; it replaces each row with the new run. */
function Retry(requestIds: string[]) {
  return Change((Controller) => Controller.retryExecutions?.(requestIds));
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
  /** Distance from the bottom of the screen, so the floating panel clears what is below it. */
  bottomInset?: number;
}) {
  const T = useTheme();
  const Capabilities = useCapabilities();
  const [ConsoleFor, SetConsoleFor] = useState<ScriptExecutionView | null>(null);
  const { visible: Visible, dismiss: Dismiss } = useVisibleWhileWorking(executions, !!ConsoleFor);
  const [Collapsed, SetCollapsed] = useState(false);

  // Retry and the console sit behind the server's remote script permission (off
  // by default), and need a server that has them (3.32+). The demo has neither.
  const Controller = Session.getController();
  const CanRetry = Capabilities.remoteScripts && !!Controller?.retryExecutions;
  const CanReadConsole = Capabilities.remoteScripts && !!Controller?.getExecutionOutput;

  const Sheet = (
    <ExecutionConsoleSheet execution={ConsoleFor} onClose={() => SetConsoleFor(null)} />
  );
  if (!Visible) return Sheet;

  const Summary = SummariseExecutions(executions);
  const Working = Summary.running > 0;
  const HeadTone = Summary.failed > 0 ? T.Status.OFFLINE : Working ? T.Accent : T.Status.ONLINE;
  const RetryIds = CanRetry ? RetryableRequestIds(executions) : [];
  // Only a finished batch can be closed: one still running is what the panel is for.
  const Closable = AllSettled(executions);

  return (
    <>
      <View
        style={[
          Styles.Panel,
          // Opaque when floating, so the list it covers does not show through it.
          { backgroundColor: inline ? T.Surface : T.Sheet, borderColor: T.Border },
          inline ? null : Styles.Floating,
          !inline && { bottom: bottomInset + Spacing.Small },
        ]}
      >
        <View style={Styles.Header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Script executions, ${Summary.label}`}
            accessibilityState={{ expanded: !Collapsed }}
            onPress={() => SetCollapsed((Value) => !Value)}
            style={({ pressed }) => [Styles.HeaderToggle, pressed && { opacity: 0.7 }]}
          >
            <MaterialCommunityIcons
              name={Working ? 'sync' : Summary.failed > 0 ? 'alert-circle' : 'check-circle'}
              size={20}
              color={HeadTone}
            />
            <Text style={[Styles.HeaderTitle, { color: T.Text }]} numberOfLines={1}>
              {Working ? 'Running scripts' : 'Scripts finished'}
            </Text>
            <Text style={[Styles.HeaderCount, { color: T.TextMuted }]} numberOfLines={1}>
              {Summary.label}
            </Text>
            <MaterialCommunityIcons
              name={Collapsed ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={T.TextFaint}
            />
          </Pressable>
          {RetryIds.length ? (
            <Button
              small
              icon="refresh"
              label={RetryIds.length === 1 ? 'Retry' : `Retry ${RetryIds.length}`}
              onPress={() => Retry(RetryIds)}
            />
          ) : null}
          {Closable ? (
            <IconButton icon="close" label="Close script executions" size={20} onPress={Dismiss} />
          ) : null}
        </View>

        {Collapsed ? null : (
          <ScrollView
            style={Styles.List}
            contentContainerStyle={Styles.ListContent}
            showsVerticalScrollIndicator={false}
          >
            {executions.map((Execution) => (
              <ExecutionRow
                key={Execution.RequestID}
                execution={Execution}
                canRetry={CanRetry}
                onOpenConsole={CanReadConsole ? () => SetConsoleFor(Execution) : undefined}
              />
            ))}
          </ScrollView>
        )}
      </View>
      {Sheet}
    </>
  );
}

function ExecutionRow({
  execution,
  canRetry,
  onOpenConsole,
}: {
  execution: ScriptExecutionView;
  canRetry: boolean;
  onOpenConsole?: () => void;
}) {
  const T = useTheme();
  const Tone = ToneFor(execution, T);
  const Pending = execution.Status === 'Pending';
  const Retryable = canRetry && IsRetryableExecution(execution);
  const ScriptName = execution.Script?.Name || execution.Script?.ID || 'Script';
  // A settled execution fills its bar regardless of the last progress figure it
  // reported - a script that failed at 40% should not leave a bar that looks
  // like it is still going.
  const Percent = Pending ? Math.max(0, Math.min(100, execution.Progress || 0)) : 100;

  return (
    <View style={Styles.Row}>
      <View style={Styles.RowHeader}>
        <View style={[Styles.Dot, { backgroundColor: Tone }]} />
        <Text style={[Styles.RowClient, { color: T.Text }]} numberOfLines={1}>
          {ExecutionClientLabel(execution)}
        </Text>
        <Text style={[Styles.RowScript, { color: T.TextMuted }]} numberOfLines={1}>
          {ScriptName}
        </Text>
        {onOpenConsole ? (
          <IconButton
            icon="console"
            size={18}
            color={T.TextMuted}
            label={`Console for ${ScriptName} on ${ExecutionClientLabel(execution)}`}
            onPress={onOpenConsole}
            style={Styles.RowIcon}
          />
        ) : null}
      </View>

      <View style={[Styles.Track, { backgroundColor: T.Track }]}>
        <View style={[Styles.Fill, { width: `${Percent}%`, backgroundColor: Tone }]} />
      </View>

      <Text
        style={[
          Styles.RowState,
          { color: execution.Status === 'Failed' ? T.Status.OFFLINE : T.TextMuted },
          execution.Status === 'Failed' && Styles.RowStateFailed,
        ]}
        numberOfLines={2}
      >
        {DescribeExecution(execution)}
      </Text>

      {Retryable ? (
        <Button
          small
          icon="refresh"
          label="Retry"
          style={Styles.RowRetry}
          onPress={() => Retry([execution.RequestID])}
        />
      ) : null}
    </View>
  );
}

const Styles = StyleSheet.create({
  Panel: {
    borderRadius: Radius.Large,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  Floating: {
    position: 'absolute',
    left: Spacing.Large,
    right: Spacing.Large,
    zIndex: 10,
    shadowColor: '#000000',
    shadowOpacity: 0.3,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  Header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget + 4,
    paddingLeft: Spacing.Large,
    paddingRight: Spacing.Small,
  },
  HeaderToggle: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget,
    paddingRight: Spacing.Small,
  },
  HeaderTitle: {
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
  HeaderCount: {
    flex: 1,
    textAlign: 'right',
    fontSize: FontSize.Small,
  },
  List: {
    // Four rows or so, then it scrolls. A twenty-machine run must not cover the
    // list it is reporting on.
    maxHeight: 220,
  },
  ListContent: {
    paddingHorizontal: Spacing.Large,
    paddingBottom: Spacing.Large,
    gap: Spacing.Medium,
  },
  Row: {
    gap: Spacing.Tight + 2,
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
    fontSize: FontSize.Small,
    fontWeight: '700',
  },
  RowScript: {
    flex: 1,
    textAlign: 'right',
    fontSize: FontSize.Small,
  },
  Track: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
  },
  Fill: {
    height: '100%',
    borderRadius: 3,
  },
  RowState: {
    fontSize: FontSize.Caption,
  },
  RowStateFailed: {
    fontWeight: '600',
  },
  RowIcon: {
    // Small in the row; the hit slop keeps it a full-size target.
    width: 28,
    height: 28,
  },
  RowRetry: {
    alignSelf: 'flex-start',
  },
});
