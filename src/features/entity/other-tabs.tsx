// The tabs of the entities that are not real clients: a monitoring target's
// Actions, Checks and Settings; a dummy client's Settings; a FreeKiosk
// terminal's readings, Controls and Settings.
//
// Two things here act rather than show, and each follows what the server lets
// a paired phone do. A monitor's actions — the controls its check types
// declare, like GO on a QLab check — run in Show mode as well as Edit, because
// running a show is what they are for. A terminal's controls count as managing
// it, so they need Edit mode and the monitoring permission; in Show mode the
// tab shows them and says how to enable them.

import { useEffect, useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  Capabilities,
  ClientView,
  DummyClientView,
  FreeKioskCapture,
  FreeKioskCommandDef,
  FreeKioskMetricCatalog,
  FreeKioskTerminalView,
  GroupView,
  MonitoringActionDef,
  MonitoringMethodView,
  MonitoringTargetView,
  TagView,
} from '@showtrak/server-sdk';

import {
  ActionParamOptions,
  BuildActionPanels,
  DescribeActionResult,
  DescribeExpected,
  FormatInterval,
  FormatMetricValue,
  KIOSK_MODE_LABEL,
  KIOSK_TAB_SECTIONS,
  KioskAlarmArmed,
  KioskMetricApplies,
  KioskMode,
  KioskSectionMonitored,
  type ActionPanel,
} from '../../lib/entity-format';
import { BuildMetricBuckets } from '../../lib/timeline';
import { IsFavourite } from '../../lib/entity-editors';
import { useCapabilities, useMonitoringFavourites } from '../../state/hooks';
import { Change, Session } from '../../state/session';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  ListCard,
  ListRow,
  Muted,
  RunReported,
  Segmented,
  TextField,
} from '../../ui/components';
import { InfoRow } from '../../ui/detail';
import { useEditing } from '../../ui/form';
import { FontSize, Radius, Spacing, Tint, useTheme } from '../../ui/theme';
import { Value } from './data';
import { ItemCard, Message, MetricBars, SectionTitle, TagChips } from './parts';
import { RpcRead } from '../editors/fields';
import { KioskSectionEditor } from './kiosk-conditions-editor';
import { KioskSamples } from './status-tabs';

// --- Monitoring target: Actions ---------------------------------------------

export function TargetActionsTab({
  target,
  methods,
  capabilities,
}: {
  target: MonitoringTargetView;
  methods: MonitoringMethodView[];
  capabilities: Capabilities;
}) {
  const Panels = BuildActionPanels(target, methods);
  if (!Panels.length) {
    const Offered = methods.filter((Method) => Method.Actions?.length).map((Method) => Method.Name);
    return (
      <EmptyState
        icon="gesture-tap-button"
        title="No actions"
        body={`No actions are available for this target. None of its checks are a type that can control a device.${
          Offered.length ? ` Actions are available for ${Offered.join(', ')} checks.` : ''
        }`}
      />
    );
  }
  if (!capabilities.monitoringActions) {
    return (
      <Message
        title="Monitoring actions are switched off"
        body="Running monitoring actions is switched off for ShowTrak Remote on this server. It can be enabled under ShowTrak Remote Permissions in its Settings."
      />
    );
  }
  return (
    <>
      {Panels.map((Panel) => (
        <ActionPanelCard key={Panel.method} panel={Panel} target={target} />
      ))}
    </>
  );
}

function ActionPanelCard({ panel, target }: { panel: ActionPanel; target: MonitoringTargetView }) {
  const T = useTheme();
  return (
    <Card>
      <Text style={[Styles.PanelTitle, { color: T.Text }]}>{panel.name}</Text>
      <Muted>{panel.scope}</Muted>
      {panel.note ? (
        <Text
          style={[Styles.Note, { color: panel.blocked ? T.Status.OFFLINE : T.Status.DEGRADED }]}
        >
          {panel.note}
        </Text>
      ) : null}
      {panel.groups.map((Group) => (
        <View key={Group.group} style={Styles.Group}>
          <Text style={[Styles.GroupTitle, { color: T.TextMuted }]}>{Group.group}</Text>
          {Group.actions.map((Action) => (
            <ActionControl
              key={Action.ID}
              action={Action}
              panel={panel}
              target={target}
              disabled={!!panel.blocked && !Action.AllowedWhileOffline}
            />
          ))}
        </View>
      ))}
    </Card>
  );
}

function ActionControl({
  action,
  panel,
  target,
  disabled,
}: {
  action: MonitoringActionDef;
  panel: ActionPanel;
  target: MonitoringTargetView;
  disabled: boolean;
}) {
  const T = useTheme();
  const Params = action.Params || [];
  const Favourites = useMonitoringFavourites();
  const { monitoringManagement: CanStar } = useCapabilities();
  const [Values, SetValues] = useState<Record<string, string>>(() => {
    const Initial: Record<string, string> = {};
    for (const Param of Params) {
      const Options = ActionParamOptions(Param, panel.checks);
      Initial[Param.Key] =
        Options[0]?.value ?? (Param.Default != null ? String(Param.Default) : '');
    }
    return Initial;
  });

  const ArgsNow = () => {
    const Args: Record<string, unknown> = {};
    for (const Param of Params) {
      const Raw = Values[Param.Key] ?? '';
      Args[Param.Key] = Param.Type === 'number' && Raw !== '' ? Number(Raw) : Raw;
    }
    return Args;
  };
  // A favourite is this action with these parameter values; it puts it in the
  // desk's right-click menu for selected monitors.
  const Starred = IsFavourite(
    Favourites,
    panel.method,
    action.ID,
    Params.map((Param) => Param.Key),
    ArgsNow()
  );
  const ToggleStar = () =>
    void RunReported(async () => {
      const Result = await Change((C) =>
        C.rpc?.('SetMonitoringActionFavourite', [panel.method, action.ID, ArgsNow(), !Starred])
      );
      // Success is the star changing (the list is pushed back); only a refusal speaks.
      return Result.ok ? undefined : Result;
    });

  const Run = async () => {
    const Controller = Session.getController();
    if (!Controller?.runMonitoringAction)
      return { ok: false, detail: 'Not available in this session.' };
    const Args = ArgsNow();
    const Result = await Controller.runMonitoringAction(
      [target.TargetID],
      panel.method,
      action.ID,
      Args,
      null
    );
    const Tuple = Value(Result);
    if (!Result.ok)
      return {
        ok: false,
        detail:
          Result.code === 'forbidden'
            ? 'Not permitted on this server.'
            : 'The server refused the action.',
      };
    return DescribeActionResult(action.Label, Tuple?.[0] ?? null, Tuple?.[1] ?? null);
  };

  const Who =
    panel.checks.length === 1
      ? `"${target.Nickname || panel.checks[0]?.Address}"`
      : `all ${panel.checks.length} ${panel.name} checks on "${target.Nickname}"`;

  return (
    <View style={Styles.Action}>
      {Params.map((Param) => {
        const Options = ActionParamOptions(Param, panel.checks);
        return (
          <View key={Param.Key} style={Styles.Param}>
            <Text style={[Styles.ParamLabel, { color: T.TextMuted }]}>{Param.Label}</Text>
            {Options.length ? (
              <View style={Styles.Options}>
                {Options.map((Option) => {
                  const On = Values[Param.Key] === Option.value;
                  return (
                    <Pressable
                      key={Option.value}
                      accessibilityRole="button"
                      accessibilityState={{ selected: On }}
                      onPress={() =>
                        SetValues((Current) => ({ ...Current, [Param.Key]: Option.value }))
                      }
                      style={[
                        Styles.Option,
                        {
                          borderColor: On ? T.Accent : T.Border,
                          backgroundColor: On ? T.AccentSoft : T.Input,
                        },
                      ]}
                    >
                      <Text style={[Styles.OptionText, { color: On ? T.Text : T.TextMuted }]}>
                        {Option.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <TextField
                value={Values[Param.Key] ?? ''}
                onChangeText={(Text_) =>
                  SetValues((Current) => ({ ...Current, [Param.Key]: Text_ }))
                }
                keyboardType={Param.Type === 'number' ? 'numeric' : 'default'}
                accessibilityLabel={Param.Label}
              />
            )}
          </View>
        );
      })}
      <View style={Styles.ActionRow}>
        <Button
          label={action.Label}
          icon="play"
          tone={action.Destructive ? 'danger' : 'default'}
          disabled={disabled}
          small
          style={Styles.ActionButton}
          confirm={
            action.Destructive
              ? { title: `${action.Label} on ${Who}?`, message: '', confirmLabel: action.Label }
              : undefined
          }
          onPress={Run}
        />
        {CanStar ? (
          <IconButton
            icon={Starred ? 'star' : 'star-outline'}
            color={Starred ? T.Warning : T.TextMuted}
            label={Starred ? `Unfavourite ${action.Label}` : `Favourite ${action.Label}`}
            onPress={ToggleStar}
          />
        ) : Starred ? (
          <IconButton
            icon="star"
            color={T.Warning}
            label={`${action.Label} is a favourite. Favourites can be changed in Edit mode.`}
            onPress={() => undefined}
          />
        ) : null}
      </View>
      {action.Note ? <Muted>{action.Note}</Muted> : null}
    </View>
  );
}

// --- Monitoring target: Checks ----------------------------------------------

export function TargetChecksTab({
  target,
  methods,
}: {
  target: MonitoringTargetView;
  methods: MonitoringMethodView[];
}) {
  const T = useTheme();
  const Editing = useEditing('monitoringManagement');
  const OpenCheck = (Check: number | 'new') =>
    router.push({
      pathname: '/monitor/check',
      params: { target: String(target.TargetID), check: String(Check) },
    });
  const AddCheck = Editing.allowed ? (
    <Button label="Add check" icon="plus" onPress={() => OpenCheck('new')} />
  ) : null;
  if (!target.Checks.length) {
    return (
      <>
        <EmptyState icon="playlist-remove" title="This monitor has no checks yet." />
        {AddCheck}
      </>
    );
  }
  const ById = new Map(methods.map((Method) => [Method.ID, Method]));
  return (
    <>
      <ListCard>
        {target.Checks.map((Check, Index) => {
          const Colour =
            Check.LastChecked == null
              ? T.TextMuted
              : !Check.Online
                ? T.Status.OFFLINE
                : Check.Degraded
                  ? T.Status.DEGRADED
                  : T.Status.ONLINE;
          const Word =
            Check.LastChecked == null
              ? 'Not checked yet'
              : !Check.Online
                ? 'Offline'
                : Check.Degraded
                  ? 'Degraded'
                  : 'Online';
          return (
            <ListRow
              key={Check.CheckID}
              title={
                Check.Name ||
                ById.get(Check.Method)?.Name ||
                Check.Method.toUpperCase() ||
                'Unnamed check'
              }
              subtitle={[Check.Address, Word].filter(Boolean).join(' · ')}
              chevron={Editing.allowed}
              onPress={Editing.allowed ? () => OpenCheck(Check.CheckID) : undefined}
              last={Index === target.Checks.length - 1}
              right={
                <Text
                  style={[
                    Styles.MethodBadge,
                    {
                      color: Colour,
                      backgroundColor: Tint(Colour, 0.16),
                      borderColor: Tint(Colour, 0.4),
                    },
                  ]}
                >
                  {Check.Method.toUpperCase()}
                </Text>
              }
            />
          );
        })}
      </ListCard>
      {AddCheck}
      {Editing.allowed ? (
        <Button
          label="Run all checks now"
          icon="play-circle-outline"
          onPress={async () => {
            const Result = await Change((C) =>
              C.rpc?.('RunAllMonitoringChecksNow', [target.TargetID])
            );
            // Answers the monitor when it ran, and nothing when it could not.
            return Result.ok && !Result.data
              ? { ok: false, detail: 'The checks could not be run.' }
              : Result;
          }}
        />
      ) : null}
    </>
  );
}

// --- Settings ---------------------------------------------------------------
// Read here; changed on the editor screens these open, with explicit saves.

function FailuresLabel(count: number): string {
  return count <= 1 ? 'First failure' : `${count} failures in a row`;
}

export function TargetSettingsTab({
  target,
  entity,
  tags,
}: {
  target: MonitoringTargetView;
  entity: ClientView;
  tags: TagView[];
}) {
  // The server default is a setting a phone cannot read; when nothing on the
  // target overrides it, any check's effective threshold IS that default.
  const Inherited =
    target.Checks.every((Check) => Check.FailureThreshold == null) && target.Checks[0]
      ? target.Checks[0].EffectiveFailureThreshold
      : null;
  return (
    <>
      <ListCard>
        <InfoRow label="Slug (API / OSC address)" value={target.Slug} />
        <InfoRow label="Name" value={target.Nickname} />
        <InfoRow
          label="Check Interval"
          value={FormatInterval(target.Interval > 0 ? target.Interval : 30_000)}
        />
        <InfoRow
          label="Failures Before Offline"
          value={
            target.FailureThreshold == null
              ? Inherited != null
                ? `Default (${FailuresLabel(Inherited)})`
                : 'Default'
              : FailuresLabel(target.FailureThreshold)
          }
          last
        />
      </ListCard>
      <TagChips entity={entity} tags={tags} />
      <EditButton
        label="Edit monitor"
        what="monitors"
        onPress={() =>
          router.push({ pathname: '/monitor/edit', params: { id: String(target.TargetID) } })
        }
      />
    </>
  );
}

/**
 * The way into an entity's editor from its Settings tab, with any other
 * management verbs beside it. Shown only when editing is possible right now;
 * in Show mode a line says why it is not there rather than leaving a dead
 * button.
 */
function EditButton({
  label,
  what,
  onPress,
  children,
}: {
  label: string;
  what: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const Editing = useEditing('monitoringManagement');
  if (!Editing.allowed) {
    return (
      <Muted>
        {Editing.editMode
          ? `Changing ${what} is switched off for ShowTrak Remote on this server.`
          : `Switch the server to Edit mode to change ${what}.`}
      </Muted>
    );
  }
  return (
    <View style={Styles.EditButtons}>
      <Button label={label} icon="pencil-outline" tone="primary" onPress={onPress} />
      {children}
    </View>
  );
}

export function DummySettingsTab({
  dummy,
  entity,
  groups,
  tags,
}: {
  dummy: DummyClientView;
  entity: ClientView;
  groups: GroupView[];
  tags: TagView[];
}) {
  return (
    <>
      <ListCard>
        <InfoRow label="Slug / ID (API / OSC address)" value={dummy.DummyID} />
        <InfoRow label="Title" value={dummy.Nickname} />
        <InfoRow
          label="Group"
          value={groups.find((Group) => Group.GroupID === dummy.GroupID)?.Title || 'No Group'}
        />
        <InfoRow label="Heartbeat Interval" value={FormatInterval(dummy.Interval || 30_000)} last />
      </ListCard>
      <TagChips entity={entity} tags={tags} />
      <EditButton
        label="Edit dummy client"
        what="dummy clients"
        onPress={() => router.push({ pathname: '/dummy/edit', params: { uuid: dummy.UUID } })}
      >
        <Button
          label="Reset to idle"
          icon="restore"
          confirm={{
            title: `Reset "${dummy.Nickname || dummy.DummyID}" to idle?`,
            message: 'It reads idle, not offline, until its next heartbeat arrives.',
            confirmLabel: 'Reset',
          }}
          onPress={() => Change((C) => C.rpc?.('ResetDummyClientToIdle', [dummy.UUID]))}
        />
      </EditButton>
    </>
  );
}

export function KioskSettingsTab({
  terminal,
  entity,
  groups,
  tags,
}: {
  terminal: FreeKioskTerminalView;
  entity: ClientView;
  groups: GroupView[];
  tags: TagView[];
}) {
  return (
    <>
      <ListCard>
        <InfoRow label="Title" value={terminal.Nickname} />
        <InfoRow label="IP address or hostname" value={terminal.Address} />
        <InfoRow label="Port" value={String(terminal.Port || 8080)} />
        <InfoRow label="API key" value={terminal.HasApiKey ? 'Set' : 'Not set'} />
        <InfoRow label="Slug (API / OSC address)" value={terminal.Slug} />
        <InfoRow
          label="Group"
          value={groups.find((Group) => Group.GroupID === terminal.GroupID)?.Title || 'No Group'}
        />
        <InfoRow label="Poll Interval" value={FormatInterval(terminal.Interval || 30_000)} />
        <InfoRow label="Request Timeout" value={FormatInterval(terminal.TimeoutMs || 5000)} />
        <InfoRow label="Display mode" value={KIOSK_MODE_LABEL[KioskMode(terminal)]} last />
      </ListCard>
      <TagChips entity={entity} tags={tags} />
      <EditButton
        label="Edit terminal"
        what="FreeKiosk terminals"
        onPress={() => router.push({ pathname: '/kiosk/edit', params: { uuid: terminal.UUID } })}
      >
        <Button
          label="Poll now"
          icon="refresh"
          onPress={async () => {
            const Result = await Change<{
              Succeeded: number;
              Results: Array<{ Success: boolean; Error: string | null }>;
            }>((C) => C.rpc?.('FreeKiosk:RunNow', [[terminal.UUID]]));
            if (!Result.ok || Result.data?.Succeeded) return Result;
            const Reason = Result.data?.Results.find((Entry) => !Entry.Success)?.Error;
            return { ok: false, detail: Reason || 'No response from the device.' };
          }}
        />
      </EditButton>
    </>
  );
}

// --- FreeKiosk: Content / Screen / Battery / Network / Misc -----------------

const OPERATOR_LABEL: Record<string, string> = {
  below: 'At least',
  above: 'At most',
  outside: 'Between',
  inside: 'Not between',
  is: 'Is not',
  isNot: 'Is',
  contains: 'Does not contain',
  notContains: 'Contains',
  changes: 'Stays the same',
  decreases: 'Never goes backwards',
};

export function KioskReadingsTab({
  tab,
  terminal,
  catalog,
  history,
  onChanged,
}: {
  tab: keyof typeof KIOSK_TAB_SECTIONS;
  terminal: FreeKioskTerminalView;
  catalog: FreeKioskMetricCatalog | null;
  history: Parameters<typeof KioskSamples>[0];
  /** Re-read the terminal after its conditions were saved. */
  onChanged?: () => void;
}) {
  const T = useTheme();
  // In Edit mode each section becomes its conditions editor, as on the desk.
  const Editing = useEditing('monitoringManagement');
  if (!catalog) return <Message title="Failed to load the metric list." />;
  const Mode = KioskMode(terminal);
  const Sections = KIOSK_TAB_SECTIONS[tab].filter((Section) =>
    catalog.Metrics.some((Metric) => Metric.Section === Section)
  );
  return (
    <>
      {Sections.map((Section) => {
        const Group = catalog.Groups.find((Entry) => Entry.Key === Section);
        const All = catalog.Metrics.filter((Metric) => Metric.Section === Section);
        const Metrics = All.filter((Metric) => KioskMetricApplies(Metric, Mode));
        const Hidden = All.length - Metrics.length;
        const Monitored = KioskSectionMonitored(terminal, catalog, Section);
        const Alarmable = Metrics.filter((Metric) => Metric.Operators.length);
        const Ticked = Alarmable.filter((Metric) => KioskAlarmArmed(terminal, Metric.Key));
        const Breaching = Metrics.some((Metric) =>
          terminal.Alarms.some((Alarm) => Alarm.Key === Metric.Key)
        );
        const Summary = !Monitored
          ? 'Not monitored'
          : !Alarmable.length
            ? 'Readings only'
            : Ticked.length
              ? `${Ticked.length} of ${Alarmable.length} conditions monitored`
              : 'No conditions ticked';
        return (
          <ItemCard
            key={Section}
            title={Group?.Label || Section}
            subtitle={Summary}
            badge={
              !Monitored
                ? { label: 'Not monitored', tone: 'plain', icon: 'check-circle-outline' }
                : Breaching
                  ? { label: 'Alarm', tone: 'bad', icon: 'alert-outline' }
                  : { label: 'Monitored', tone: 'monitored', icon: 'check-circle-outline' }
            }
            issues={
              Hidden > 0
                ? [
                    `Set to ${KIOSK_MODE_LABEL[Mode]} mode. FreeKiosk cannot report which app is in front, and keeps its last WebView readings forever, so ${
                      Hidden === 1 ? 'that reading is' : 'those readings are'
                    } hidden rather than shown stale.`,
                  ]
                : []
            }
          >
            {Group?.Note ? <Muted>{Group.Note}</Muted> : null}
            {Editing.allowed ? (
              <KioskSectionEditor
                terminal={terminal}
                catalog={catalog}
                section={Section}
                metrics={Metrics}
                onSaved={onChanged}
              />
            ) : (
              Metrics.map((Metric) => {
                const Alarm =
                  Monitored && terminal.Alarms.find((Entry) => Entry.Key === Metric.Key);
                const Armed = Monitored && KioskAlarmArmed(terminal, Metric.Key);
                const Value_ = FormatMetricValue(Metric, terminal.Metrics[Metric.Key]);
                const Operator = Metric.Operators.length
                  ? String(
                      terminal.Settings?.[`A_${Metric.Key}_Op`] ||
                        Metric.DefaultOperator ||
                        Metric.Operators[0]
                    )
                  : null;
                const Samples = Armed ? KioskSamples(history, Metric.Key) : [];
                return (
                  <View key={Metric.Key} style={[Styles.Reading, { borderTopColor: T.Border }]}>
                    <View style={Styles.ReadingRow}>
                      <Text
                        style={[
                          Styles.ReadingLabel,
                          {
                            color: Alarm
                              ? T.Status.DEGRADED
                              : Monitored && Metric.Operators.length && !Armed
                                ? T.TextMuted
                                : T.Text,
                          },
                        ]}
                      >
                        {Metric.Label}
                      </Text>
                      <Text
                        style={[Styles.ReadingValue, { color: Alarm ? T.Status.DEGRADED : T.Text }]}
                        selectable
                      >
                        {Value_}
                      </Text>
                    </View>
                    {Alarm ? (
                      <Text style={[Styles.Small, { color: T.Status.DEGRADED }]}>
                        {DescribeExpected(terminal, Metric)}
                      </Text>
                    ) : null}
                    {Monitored && Operator ? (
                      <Text style={[Styles.Small, { color: T.TextMuted }]}>
                        {Armed ? 'Monitored' : 'Not monitored'} · Expected{' '}
                        {(OPERATOR_LABEL[Operator] || Operator).toLowerCase()}
                        {['changes', 'decreases'].includes(Operator)
                          ? ''
                          : ` ${FormatMetricValue(Metric, terminal.Settings?.[`A_${Metric.Key}_V`] as never)}`}
                        {['outside', 'inside'].includes(Operator)
                          ? ` to ${FormatMetricValue(Metric, terminal.Settings?.[`A_${Metric.Key}_V2`] as never)}`
                          : ''}
                      </Text>
                    ) : null}
                    {Armed && Metric.Chart === 'line' ? (
                      <MetricBars
                        buckets={BuildMetricBuckets(Samples)}
                        min={Metric.Min ?? Math.min(0, ...Samples.map((Sample) => Sample.n ?? 0))}
                        max={Metric.Max ?? Math.max(1, ...Samples.map((Sample) => Sample.n ?? 0))}
                        unit={Metric.Unit || ''}
                      />
                    ) : null}
                  </View>
                );
              })
            )}
          </ItemCard>
        );
      })}
    </>
  );
}

// --- FreeKiosk: Controls ------------------------------------------------------

export function KioskControlsTab({
  terminal,
  commands,
  capabilities,
}: {
  terminal: FreeKioskTerminalView;
  commands: FreeKioskCommandDef[];
  capabilities: Capabilities;
}) {
  const T = useTheme();
  const [Capture, SetCapture] = useState<FreeKioskCapture | null>(null);
  const [Cameras, SetCameras] = useState<Array<{ id: string; facing: string }>>([]);
  const [Facing, SetFacing] = useState('back');
  const Mode = KioskMode(terminal);
  const Shown = commands.filter(
    (Command) => !Command.Modes?.length || Command.Modes.includes(Mode)
  );
  const Hidden = commands.filter((Command) => !Shown.includes(Command));
  const Allowed = capabilities.monitoringManagement;
  const Reachable = terminal.Online && terminal.ControlEnabled !== false;
  const Disabled = !Allowed || !Reachable;
  const Name = terminal.Nickname || terminal.Address;

  // The cameras the tablet has, asked once per terminal while it can be
  // controlled. A picker is drawn only when there is more than one.
  useEffect(() => {
    if (Disabled) return;
    let Active = true;
    void RpcRead<Array<{ id: string; facing: string }>>('FreeKiosk:GetCameraList', [
      terminal.UUID,
    ]).then((List) => {
      if (!Active || !Array.isArray(List)) return;
      SetCameras(List);
      const First = List.find((Camera) => Camera.facing === 'back') || List[0];
      if (First?.facing === 'front' || First?.facing === 'back') SetFacing(First.facing);
    });
    return () => {
      Active = false;
    };
  }, [terminal.UUID, Disabled]);

  const Send = async (Command: FreeKioskCommandDef, Args?: Record<string, unknown>) => {
    const Controller = Session.getController();
    if (!Controller?.freeKioskCommand)
      return { ok: false, detail: 'Not available in this session.' };
    const Result = await Controller.freeKioskCommand([terminal.UUID], Command.ID, Args);
    if (!Result.ok) {
      return {
        ok: false,
        detail:
          Result.code === 'edit_mode_required'
            ? 'Switch the server to Edit mode to control terminals.'
            : 'The server refused the command.',
      };
    }
    const [Err, Summary] = Result.result || [null, null];
    void Controller.freeKioskRunNow?.([terminal.UUID]);
    if (Err) return { ok: false, detail: Err };
    const Failure = Summary?.Results.find((Entry) => !Entry.Success);
    if (Failure)
      return { ok: false, detail: `${Command.Label} failed: ${Failure.Error || 'unknown error'}` };
    return { ok: true, detail: `${Command.Label} sent.` };
  };

  const Groups: Array<{ group: string; commands: FreeKioskCommandDef[] }> = [];
  for (const Command of Shown) {
    const Group = Groups.find((Entry) => Entry.group === Command.Group);
    if (Group) Group.commands.push(Command);
    else Groups.push({ group: Command.Group, commands: [Command] });
  }

  return (
    <>
      {!Allowed ? (
        <Message
          title="View only"
          body={
            capabilities.editMode
              ? 'Controlling FreeKiosk terminals is switched off for ShowTrak Remote on this server. It can be enabled under ShowTrak Remote Permissions in its Settings.'
              : 'ShowTrak Remote can control terminals while the server is in Edit mode.'
          }
        />
      ) : null}
      {terminal.ControlEnabled === false ? (
        <Message title="Remote control is disabled in this device's FreeKiosk settings." />
      ) : !terminal.Online ? (
        <Message
          title="Terminal offline"
          body="Controls are available while the terminal is online."
        />
      ) : null}
      {Hidden.length ? (
        <Muted>
          {`This terminal is set to ${KIOSK_MODE_LABEL[Mode]} mode, so ${Hidden.map((Command) => Command.Label).join(', ')} ${
            Hidden.length === 1 ? 'is hidden: it acts' : 'are hidden: they act'
          } on the WebView.`}
        </Muted>
      ) : null}

      {Groups.map((Group) => (
        <View key={Group.group} style={Styles.ControlGroup}>
          <SectionTitle>{Group.group}</SectionTitle>
          <View style={Styles.Buttons}>
            {Group.commands.map((Command) =>
              Command.Metric ? (
                <LevelControl
                  key={Command.ID}
                  command={Command}
                  current={terminal.Metrics[Command.Metric]}
                  disabled={Disabled}
                  onSet={(Level) => Send(Command, { value: Level })}
                />
              ) : (
                <Button
                  key={Command.ID}
                  label={Command.Label}
                  small
                  tone={Command.Destructive ? 'danger' : 'default'}
                  disabled={Disabled}
                  style={Styles.ControlButton}
                  confirm={
                    Command.Destructive
                      ? {
                          title: `${Command.Label} on "${Name}"?`,
                          message: '',
                          confirmLabel: Command.Label,
                        }
                      : undefined
                  }
                  onPress={() => Send(Command)}
                />
              )
            )}
          </View>
        </View>
      ))}

      <SectionTitle>Capture</SectionTitle>
      <Button
        label="Take Screenshot"
        icon="monitor-screenshot"
        disabled={Disabled}
        onPress={async () => {
          const Controller = Session.getController();
          if (!Controller?.freeKioskCaptureScreenshot) {
            return { ok: false, detail: 'Not available in this session.' };
          }
          const Result = await Controller.freeKioskCaptureScreenshot(terminal.UUID);
          const Tuple = Value(Result);
          if (!Tuple || Tuple[0] || !Tuple[1]) {
            return { ok: false, detail: Tuple?.[0] || 'The capture failed.' };
          }
          SetCapture(Tuple[1]);
          return { ok: true };
        }}
      />
      {Cameras.length > 1 ? (
        <Segmented
          options={[
            { value: 'back', label: 'Back camera' },
            { value: 'front', label: 'Front camera' },
          ]}
          value={Facing === 'front' ? 'front' : 'back'}
          onChange={SetFacing}
        />
      ) : null}
      <Button
        label="Take Photo"
        icon="camera-outline"
        disabled={Disabled}
        onPress={async () => {
          const Result = await Change<FreeKioskCapture>((C) =>
            C.rpc?.('FreeKiosk:CaptureCamera', [terminal.UUID, { Camera: Facing, Quality: 80 }])
          );
          if (!Result.ok) return Result;
          if (!Result.data?.DataUrl) return { ok: false, detail: 'The capture failed.' };
          SetCapture(Result.data);
          return { ok: true };
        }}
      />
      {Capture ? (
        <Card style={Styles.CaptureCard}>
          <Image source={{ uri: Capture.DataUrl }} style={Styles.Capture} resizeMode="contain" />
          <Text style={[Styles.Small, { color: T.TextMuted }]}>
            Captured {new Date(Capture.CapturedAt).toLocaleTimeString()} ·{' '}
            {Math.round(Capture.Bytes / 1024)} KB
          </Text>
        </Card>
      ) : null}
    </>
  );
}

/** A level command (brightness, volume) as steps rather than a slider. */
function LevelControl({
  command,
  current,
  disabled,
  onSet,
}: {
  command: FreeKioskCommandDef;
  /** The terminal's last reading of the level, or nothing when it has not reported one. */
  current: string | number | boolean | null | undefined;
  disabled: boolean;
  onSet: (level: number) => Promise<{ ok: boolean; detail: string }>;
}) {
  const T = useTheme();
  const Now =
    current == null || current === '' || !Number.isFinite(Number(current))
      ? null
      : Math.round(Number(current));
  return (
    <Card style={Styles.Level}>
      <Text style={[Styles.LevelLabel, { color: T.Text }]}>{command.Label}</Text>
      <Text style={[Styles.LevelValue, { color: T.TextMuted }]}>
        {Now == null ? '-' : `${Now}%`}
      </Text>
      <View style={Styles.LevelSteps}>
        {[0, 25, 50, 75, 100].map((Level) => (
          <Button
            key={Level}
            label={`${Level}%`}
            small
            disabled={disabled}
            style={Styles.Step}
            onPress={() => onSet(Level)}
          />
        ))}
      </View>
    </Card>
  );
}

const Styles = StyleSheet.create({
  PanelTitle: { fontSize: FontSize.Title, fontWeight: '700' },
  Note: { fontSize: FontSize.Small, fontWeight: '600' },
  Group: { gap: Spacing.Small, marginTop: Spacing.Small },
  GroupTitle: {
    fontSize: FontSize.Caption,
    fontWeight: '700',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  Action: { gap: Spacing.Small },
  EditButtons: { gap: Spacing.Small },
  ActionRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  ActionButton: { flex: 1 },
  Param: { gap: 4 },
  ParamLabel: { fontSize: FontSize.Caption, fontWeight: '600' },
  Options: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Option: {
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: Spacing.Medium,
    paddingVertical: 6,
  },
  OptionText: { fontSize: FontSize.Small, fontWeight: '600' },
  MethodBadge: {
    fontSize: 10,
    fontWeight: '700',
    borderWidth: 1,
    borderRadius: Radius.Pill,
    paddingHorizontal: 7,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  Reading: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: Spacing.Small, gap: 3 },
  ReadingRow: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.Medium },
  ReadingLabel: { flex: 1, fontSize: FontSize.Small, fontWeight: '600' },
  ReadingValue: { flexShrink: 1, fontSize: FontSize.Small, fontWeight: '600', textAlign: 'right' },
  Small: { fontSize: FontSize.Caption },
  ControlGroup: { gap: Spacing.Small },
  Buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  ControlButton: { flexGrow: 1, flexBasis: 140 },
  Level: { width: '100%', gap: Spacing.Small },
  LevelLabel: { fontSize: FontSize.Body, fontWeight: '600' },
  LevelValue: { fontSize: FontSize.Small },
  LevelSteps: { flexDirection: 'row', gap: 6 },
  Step: { flex: 1, paddingHorizontal: 0 },
  CaptureCard: { gap: Spacing.Small },
  Capture: { width: '100%', aspectRatio: 16 / 10, borderRadius: Radius.Medium },
});
