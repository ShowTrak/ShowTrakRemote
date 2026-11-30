// One execution's console - the desktop panel's console view, as a sheet.
//
// While it is open it asks the server for the entries after the last one it
// has, every half second, until the execution settles; nothing is pushed for
// executions nobody is looking at, so closing the sheet is what stops the
// polling. Output is shown as plain text: it is whatever a script printed.

import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ExecutionOutputView, ScriptExecutionView } from '@showtrak/server-sdk';

import {
  AppendConsole,
  CONSOLE_POLL_MS,
  ConsoleNotes,
  ConsoleStatusLabel,
  EMPTY_CONSOLE,
  type ConsoleBuffer,
  type ConsoleStyle,
} from '../lib/execution-console';
import { ExecutionClientLabel } from '../lib/executions';
import { Change } from '../state/session';
import { Button } from './components';
import { FontSize, Radius, Spacing, useTheme, type Palette } from './theme';

const MONO = Platform.select({ ios: 'Menlo', default: 'monospace' });

type Meta = Pick<ExecutionOutputView, 'Status' | 'Trimmed' | 'HasStreamOutput' | 'ClientTruncated'>;

function StyleColour(style: ConsoleStyle, t: Palette): string {
  switch (style) {
    case 'stderr':
    case 'error':
      return t.Danger;
    case 'ok':
      return t.Success;
    case 'stage':
    case 'tail':
      return t.TextMuted;
    default:
      return t.Text;
  }
}

export function ExecutionConsoleSheet({
  execution,
  onClose,
}: {
  /** The execution to show, or null when the sheet is closed. */
  execution: ScriptExecutionView | null;
  onClose: () => void;
}) {
  const T = useTheme();
  const Insets = useSafeAreaInsets();
  const RequestId = execution?.RequestID ?? null;
  const [Buffer, SetBuffer] = useState<ConsoleBuffer>(EMPTY_CONSOLE);
  const [View_, SetView] = useState<Meta | null>(null);
  const [Failure, SetFailure] = useState<string | null>(null);
  const Scroll = useRef<ScrollView>(null);
  const FollowTail = useRef(true);

  useEffect(() => {
    SetBuffer(EMPTY_CONSOLE);
    SetView(null);
    SetFailure(null);
    FollowTail.current = true;
    if (!RequestId) return;

    let Cancelled = false;
    let Timer: ReturnType<typeof setTimeout> | null = null;
    let After = 0;

    const Poll = async () => {
      const Result = await Change<ExecutionOutputView>((Controller) =>
        Controller.getExecutionOutput?.(RequestId, After)
      );
      if (Cancelled) return;
      if (!Result.ok || !Result.data) {
        // "No longer available" (the desk cleared it) or a refusal: nothing
        // more will come, so say why and stop asking.
        SetFailure(Result.detail || 'This execution is no longer available.');
        return;
      }
      const Output = Result.data;
      const Fresh = (Output.Entries || []).filter((Entry) => Entry.Seq > After);
      After = Math.max(After, Output.LastSeq || 0);
      if (Fresh.length) SetBuffer((Current) => AppendConsole(Current, Fresh));
      SetView({
        Status: Output.Status,
        Trimmed: Output.Trimmed,
        HasStreamOutput: Output.HasStreamOutput,
        ClientTruncated: Output.ClientTruncated,
      });
      if (Output.Status === 'Pending') Timer = setTimeout(Poll, CONSOLE_POLL_MS);
    };
    void Poll();

    return () => {
      Cancelled = true;
      if (Timer) clearTimeout(Timer);
    };
  }, [RequestId]);

  const Notes = View_
    ? ConsoleNotes(View_, {
        internal: !!execution?.Internal,
        sawTail: Buffer.SawTail,
        clipped: Buffer.Clipped,
      })
    : [];
  const Status = View_?.Status ?? null;
  const StatusTone =
    Status === 'Failed' ? T.Status.OFFLINE : Status === 'Completed' ? T.Status.ONLINE : T.Accent;

  return (
    <Modal
      visible={!!execution}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={[
          Styles.Sheet,
          { backgroundColor: T.Background, paddingBottom: Spacing.Large + Insets.bottom },
        ]}
      >
        <View style={Styles.Header}>
          <View style={Styles.HeaderText}>
            <Text style={[Styles.Title, { color: T.Text }]} numberOfLines={1}>
              {execution?.Script?.Name || execution?.Script?.ID || 'Script'}
            </Text>
            <Text style={[Styles.Subtitle, { color: T.TextMuted }]} numberOfLines={1}>
              {execution ? ExecutionClientLabel(execution) : ''}
            </Text>
          </View>
          <Text
            style={[Styles.Status, { color: StatusTone, borderColor: StatusTone }]}
            accessibilityLabel={`Status: ${ConsoleStatusLabel(Status)}`}
          >
            {ConsoleStatusLabel(Status)}
          </Text>
          <Button label="Done" tone="ghost" small onPress={onClose} />
        </View>

        {Notes.map((Note) => (
          <Text key={Note} style={[Styles.Note, { color: T.TextMuted }]}>
            {Note}
          </Text>
        ))}

        <ScrollView
          ref={Scroll}
          style={[Styles.Console, { backgroundColor: T.Surface, borderColor: T.Border }]}
          contentContainerStyle={Styles.ConsoleContent}
          // Follow new output only while the reader is at the bottom; scrolling
          // up to read something must not be yanked back down every half second.
          onScroll={(Event) => {
            const { contentOffset, contentSize, layoutMeasurement } = Event.nativeEvent;
            FollowTail.current =
              contentSize.height - contentOffset.y - layoutMeasurement.height < 24;
          }}
          scrollEventThrottle={100}
          onContentSizeChange={() => {
            if (FollowTail.current) Scroll.current?.scrollToEnd({ animated: false });
          }}
        >
          {Buffer.Runs.length ? (
            <Text selectable style={[Styles.Output, { color: T.Text }]}>
              {Buffer.Runs.map((Run, Index) => (
                <Text key={Index} style={{ color: StyleColour(Run.Style, T) }}>
                  {Run.Text}
                </Text>
              ))}
            </Text>
          ) : (
            <Text style={[Styles.Empty, { color: T.TextFaint }]}>
              {Failure ? '' : View_ ? 'No output yet.' : 'Loading…'}
            </Text>
          )}
          {Failure ? (
            <Text style={[Styles.Empty, { color: T.Status.OFFLINE }]}>{Failure}</Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

const Styles = StyleSheet.create({
  Sheet: {
    flex: 1,
    padding: Spacing.Large,
    gap: Spacing.Medium,
  },
  Header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  HeaderText: {
    flex: 1,
  },
  Title: {
    fontSize: FontSize.Body,
    fontWeight: '700',
  },
  Subtitle: {
    fontSize: FontSize.Small,
  },
  Status: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Small,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  Note: {
    fontSize: FontSize.Small,
  },
  Console: {
    flex: 1,
    borderRadius: Radius.Medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  ConsoleContent: {
    padding: Spacing.Medium,
  },
  Output: {
    fontFamily: MONO,
    fontSize: FontSize.Caption,
    lineHeight: FontSize.Caption * 1.45,
  },
  Empty: {
    fontSize: FontSize.Small,
  },
});
