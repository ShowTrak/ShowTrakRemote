// One client, in full — the desktop's Client Info modal.
//
// Same sections, in the same order, built from the same shapes (see ../../..
// /src/ui/detail and /src/ui/timeline, which carry the CSS selectors each value
// came from):
//
//   Status over the past hour   the client's own timeline, then one per
//                               critical application, USB device and display
//   Details                     every field the server holds about the machine
//   Usage                       CPU and RAM meters
//   Connected USB Devices
//   Displays
//   Network Interfaces          IPv4/IPv6, switchable
//   Running Applications
//
// A screen rather than a sheet: there is more here than a sheet can hold, and
// the operator who has navigated to it has usually already decided something is
// wrong and wants to read. The back button returns them to the grid.
//
// All of it comes from `rpc` READS, which are allowed for any authenticated
// session — no EDIT mode, no permission. So this works fully on a device that
// may not change a single thing, which is the common case during a show.
//
// The desktop panel is read-only and this one is nearly so. The three verbs it
// carries are the ones that only make sense with the machine in front of you,
// which is the situation a phone is in and a desk is not: identify it, wake it,
// or run a script on it without walking back to the grid to select it first.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, Stack } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  DeriveClientStatus,
  type ClientDetail,
  type HistorySample,
  type NamedHistorySeries,
  type NetworkInterfaceView,
  type RunningApplicationView,
  type UsbDeviceView,
} from '@showtrak/server-sdk';

import { VisibleExecutions } from '../../../src/lib/executions';
import { BuildScriptActions, type Action } from '../../../src/lib/selection';
import { BuildStatusBlocks, LiveState, type BlockState } from '../../../src/lib/timeline';
import {
  useCapabilities,
  useClient,
  useScriptExecutions,
  useScripts,
} from '../../../src/state/hooks';
import { Act, Session } from '../../../src/state/session';
import { ActionSheet } from '../../../src/ui/action-sheet';
import { ExecutionPanel } from '../../../src/ui/executions';
import { EmptyState } from '../../../src/ui/components';
import { Field, GhostCard, GhostRow, Meter, PanelHeading } from '../../../src/ui/detail';
import { TimelineLegend, TimelineSection } from '../../../src/ui/timeline';
import { StatusLabel, TypeLabel } from '../../../src/ui/status';
import { Colours, FontSize, MinTouchTarget, Radius, Spacing } from '../../../src/ui/theme';

/** Everything the panel reads, fetched together so the screen fills at once. */
interface Detail {
  record: ClientDetail | null;
  history: HistorySample[];
  applications: NamedHistorySeries[];
  usb: NamedHistorySeries[];
  displays: NamedHistorySeries[];
}

const EMPTY: Detail = { record: null, history: [], applications: [], usb: [], displays: [] };

/** How often to re-read while the client is up. The desktop's modal uses 4s. */
const REFRESH_MS = 15_000;

export default function ClientScreen() {
  const { slug: RawSlug } = useLocalSearchParams<{ slug: string }>();
  const Slug = decodeURIComponent(String(RawSlug || ''));
  // The live cache drives status and the action buttons, so those stay current
  // from server pushes without this screen polling for them.
  const Client = useClient(Slug);
  const Capabilities = useCapabilities();

  const Scripts = useScripts();
  const Executions = useScriptExecutions();

  const [Loaded, SetLoaded] = useState<Detail>(EMPTY);
  const [Loading, SetLoading] = useState(true);
  const [Family, SetFamily] = useState<'IPv4' | 'IPv6'>('IPv4');
  const [SheetOpen, SetSheetOpen] = useState(false);

  const Uuid = Client?.UUID;

  const Load = useCallback(async () => {
    const Controller = Session.getController();
    // Demo mode has no detail reader, and neither does a dropped session. Both
    // land here rather than throwing at a caller mid-render.
    if (!Controller?.getClientHistory || !Uuid) {
      SetLoaded(EMPTY);
      SetLoading(false);
      return;
    }
    SetLoading(true);
    // Together rather than in sequence: five round trips one after another over
    // venue Wi-Fi is a visibly staggered screen.
    const [Record, History, Applications, Usb, Displays] = await Promise.all([
      Controller.getClientDetail?.(Uuid),
      Controller.getClientHistory?.(Uuid),
      Controller.getClientApplicationHistory?.(Uuid),
      Controller.getClientUsbHistory?.(Uuid),
      Controller.getClientDisplayHistory?.(Uuid),
    ]);
    SetLoaded({
      record: Record?.ok ? (Record.result ?? null) : null,
      history: History?.ok ? (History.result ?? []) : [],
      applications: Applications?.ok ? (Applications.result ?? []) : [],
      usb: Usb?.ok ? (Usb.result ?? []) : [],
      displays: Displays?.ok ? (Displays.result ?? []) : [],
    });
    SetLoading(false);
  }, [Uuid]);

  // Re-read on focus rather than only on mount: coming back from running a
  // script should show what it did, not what was true before it ran.
  useFocusEffect(
    useCallback(() => {
      void Load();
    }, [Load])
  );

  // History only grows while the client is up, so the timer only runs then. A
  // screen left open on an offline machine costs nothing.
  useEffect(() => {
    if (!Client?.Online) return;
    const Timer = setInterval(() => void Load(), REFRESH_MS);
    return () => clearInterval(Timer);
  }, [Client?.Online, Load]);

  const Blocks = useMemo(() => BuildStatusBlocks(Loaded.history), [Loaded.history]);

  // Built from the same helper the workspace uses, against a one-client
  // "selection". Empty for a monitor or dummy, which have nothing to run a
  // script on, and empty when the permission is off — so the control simply is
  // not there rather than being there and failing.
  const ScriptActions = useMemo(
    () =>
      BuildScriptActions({
        clients: Client && String(Client.Type) === 'client' ? [Client] : [],
        scripts: Scripts,
        capabilities: Capabilities,
      }),
    [Client, Scripts, Capabilities]
  );

  // Only this machine's work. Matched on UUID rather than slug because that is
  // what an execution carries, and a client can be re-slugged mid-run.
  const LiveExecutions = useMemo(
    () => VisibleExecutions(Executions, { clientUuid: Uuid }),
    [Executions, Uuid]
  );

  const RunScript = useCallback(
    (action: Action): Promise<{ ok: boolean; detail: string }> => {
      if (action.kind.type !== 'script')
        return Promise.resolve({ ok: false, detail: 'Not a script' });
      const ScriptId = action.kind.scriptId;
      return Act((Controller) => Controller.runScriptOnClient(Slug, ScriptId));
    },
    [Slug]
  );

  if (!Client) {
    return (
      <ScrollView contentContainerStyle={Styles.Content} contentInsetAdjustmentBehavior="automatic">
        <EmptyState
          title="Not found"
          body={`No entity with the slug “${Slug}” is in this workspace any more.`}
        />
      </ScrollView>
    );
  }

  const Status = DeriveClientStatus(Client);
  const Label = (Client.Nickname || '').trim() || (Client.Hostname || '').trim() || Slug;
  // Only real ShowTrak clients run an agent, so only they carry an inventory,
  // can draw an identify overlay, or have a NIC to wake. A monitor or dummy gets
  // the timeline and its identity, which is all the desktop shows for one too.
  const IsRealClient = String(Client.Type) === 'client';
  const Record = Loaded.record;
  const Ram = Client.Vitals?.Ram;
  const RamPercent = Number(Ram?.UsagePercentage ?? 0);

  return (
    <>
      {/* Outside the scroll view: options declared inside a scrolling content
          container do not reach the navigator, which is why this screen briefly
          shipped with a nameless header. */}
      <Stack.Screen options={{ title: Label }} />

      <ScrollView
        contentContainerStyle={Styles.Content}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustsScrollIndicatorInsets
      >
        {/* --- Status over the past hour ---------------------------------------
          The desktop leads with this, and so does this: a status colour says
          what is true now, the timeline says whether it has been true all
          evening — which is the question a flapping machine raises. */}
        <View style={Styles.HistoryHeader}>
          <Text style={Styles.WindowLabel}>Status over the past hour</Text>
          <TimelineLegend />
        </View>

        {Loading && !Loaded.history.length ? (
          <ActivityIndicator color={Colours.Accent} />
        ) : (
          <View style={Styles.Timelines}>
            <TimelineSection
              state={LiveState(Client)}
              name={Label}
              sub={Client.IP || TypeLabel[String(Client.Type)] || ''}
              statusText={StatusLabel[Status]}
              blocks={Blocks}
            />

            {/* One per critical application, USB device and display — the same
              rows the desktop stacks under the client's own strip. Named
              series only exist for things somebody marked critical, so an
              empty list means nothing is being watched, not that nothing is
              connected. */}
            <SeriesTimelines series={Loaded.applications} sub="Critical Application" />
            <SeriesTimelines series={Loaded.usb} sub="Critical USB Device" />
            <SeriesTimelines series={Loaded.displays} sub="Critical Display" />
          </View>
        )}

        {/* --- Actions ---------------------------------------------------------
          Not on the desktop's panel, and deliberately: identifying a machine
          only helps if you are standing where you can see it flash, waking one
          you are looking at is the other thing a phone is for, and having
          walked to a rack you should not have to walk back to the grid to run
          a script on the machine in front of you.
          Each is hidden entirely when its permission is absent, because the
          operator cannot grant it themselves and a dead control is noise. */}
        {IsRealClient && (Capabilities.identify || Capabilities.wol || ScriptActions.length) ? (
          <View style={Styles.Actions}>
            {Capabilities.identify ? (
              <ActionChip
                icon={Client.Identifying ? 'close-circle-outline' : 'radio-outline'}
                label={Client.Identifying ? 'Stop identifying' : 'Identify'}
                active={!!Client.Identifying}
                onPress={() =>
                  Act((Controller) =>
                    Client.Identifying ? Controller.stopIdentify(Slug) : Controller.identify(Slug)
                  )
                }
              />
            ) : null}
            {Capabilities.wol ? (
              <ActionChip
                icon="power-outline"
                label="Wake on LAN"
                disabled={Status === 'ONLINE'}
                onPress={() => Act((Controller) => Controller.wolClient(Slug))}
              />
            ) : null}
            {/* A sheet rather than a stack of buttons: a workspace can carry
                twenty scripts, and twenty buttons would push the machine's
                actual details off the screen this panel exists to show. It is
                the SAME sheet the workspace uses, so a script confirms and
                reports identically wherever it is run from. */}
            {ScriptActions.length ? (
              <ActionChip
                icon="terminal-outline"
                label="Run script"
                onPress={() => SetSheetOpen(true)}
              />
            ) : null}
          </View>
        ) : null}

        {/* In the flow rather than floating: a script fired from the button
            above should report back where the button was, not from the bottom
            of a screen the operator has since scrolled away from. */}
        <ExecutionPanel executions={LiveExecutions} inline />

        {/* --- Details --------------------------------------------------------- */}
        <PanelHeading>Details</PanelHeading>
        <GhostCard>
          <Field label="Nickname" value={Client.Nickname || Client.Hostname} />
          <Field label="Hostname" value={Client.Hostname} />
          <Field label="Operating System" value={Client.OperatingSystem} />
          <Field label="IP" value={Client.IP} />
          <Field label={MacLabel(Record)} value={MacList(Record)} />
          <Field label="Client ID" value={Client.UUID} />
          <Field label="Slug" value={Client.Slug} />
          <Field label="Client Version" value={Client.VersionLabel} />
          <Field label="Status" value={StatusLabel[Status]} />
          <Field label="Last Seen" value={When(Client.LastSeen)} />
        </GhostCard>

        {Client.Degraded && (Client.DegradedWarnings || []).length ? (
          <GhostCard>
            {(Client.DegradedWarnings || []).map((Warning) => (
              <Text key={Warning} style={Styles.Warning}>
                {Warning}
              </Text>
            ))}
          </GhostCard>
        ) : null}

        {/* --- Usage ----------------------------------------------------------- */}
        {Client.Vitals ? (
          <>
            <PanelHeading>Usage</PanelHeading>
            <GhostCard>
              <Meter
                label="CPU"
                value={`${Math.round(Client.Vitals.CPU?.UsagePercentage ?? 0)}%`}
                percent={Client.Vitals.CPU?.UsagePercentage ?? 0}
              />
              <Meter
                label="RAM"
                // The desktop's composed label: used over total, percentage in
                // brackets. A bare percentage does not tell you whether 80% is
                // 3GB of headroom or 300MB.
                value={
                  Ram?.Used != null && Ram?.Total != null
                    ? `${Bytes(Ram.Used)} / ${Bytes(Ram.Total)} (${RamPercent.toFixed(0)}%)`
                    : `${RamPercent.toFixed(0)}%`
                }
                percent={RamPercent}
              />
              <Field label="Uptime" value={Client.Vitals.Uptime?.Formatted} />
            </GhostCard>
          </>
        ) : null}

        {/* --- Inventory -------------------------------------------------------
          Only real clients report any of it. The desktop hides these four
          sections outright for integrated entities rather than showing four
          empty boxes, and so does this. */}
        {IsRealClient ? (
          <>
            <PanelHeading>Connected USB Devices</PanelHeading>
            <UsbSection devices={Record?.USBDeviceList} />

            <PanelHeading>Displays</PanelHeading>
            <DisplaySection displays={Record?.DisplayList} />

            <PanelHeading>Network Interfaces</PanelHeading>
            <FamilyToggle family={Family} onChange={SetFamily} />
            <NetworkSection interfaces={Record?.NetworkInterfaces} family={Family} />

            <PanelHeading>Running Applications</PanelHeading>
            <ApplicationsSection detail={Record} />
          </>
        ) : null}
      </ScrollView>

      <ActionSheet
        visible={SheetOpen}
        title={Label}
        actions={ScriptActions}
        onClose={() => SetSheetOpen(false)}
        onRun={RunScript}
      />
    </>
  );
}

// --- Sections ----------------------------------------------------------------

function SeriesTimelines({ series, sub }: { series: NamedHistorySeries[]; sub: string }) {
  return (
    <>
      {series.map((Series) => {
        const Latest = Series.samples[Series.samples.length - 1];
        const Present = !!Latest?.online;
        return (
          <TimelineSection
            key={`${sub}:${Series.Key}`}
            state={(Present ? 'ONLINE' : 'OFFLINE') as BlockState}
            name={Series.Name || Series.Key}
            sub={sub}
            statusText={Present ? 'Connected' : 'Missing'}
            blocks={BuildStatusBlocks(Series.samples)}
          />
        );
      })}
    </>
  );
}

function UsbSection({ devices }: { devices?: UsbDeviceView[] }) {
  if (!devices?.length) {
    return (
      <GhostRow
        title="No USB Devices Connected"
        subtitle="Devices that do not comply with WebUSB 1.3 cannot be displayed."
      />
    );
  }

  return (
    <>
      {devices.map((Device, Index) => {
        const Name =
          [Device.ManufacturerName, Device.ProductName].filter(Boolean).join(' ') ||
          'Generic USB Device';
        const HasSerial = !!Device.SerialNumber?.trim();
        const Connected = Device.IsConnected !== false;
        // A serial-less device is guarded by name and quantity instead, so its
        // subtitle is the count. Saying "No serial number" for one that is being
        // counted would hide the only number that matters for it.
        const Subtitle = HasSerial
          ? Device.SerialNumber
          : Device.IsCriticalByName && Device.Quantity != null
            ? `${Device.ConnectedCount ?? 0} of ${Device.Quantity} connected`
            : 'No serial number';

        return (
          <GhostRow
            key={`${Device.SerialNumber || Device.NameKey || Name}:${Index}`}
            title={Name}
            subtitle={Subtitle}
            state={
              !Device.IsCritical && !Device.IsCriticalByName
                ? null
                : !Connected
                  ? 'Disconnected'
                  : Device.Shortfall
                    ? 'Short'
                    : 'Critical'
            }
            tone={!Connected || Device.Shortfall ? 'bad' : 'ok'}
          />
        );
      })}
    </>
  );
}

function DisplaySection({ displays }: { displays?: ClientDetail['DisplayList'] }) {
  if (!displays?.length) {
    return <GhostRow title="No Displays Detected" />;
  }

  return (
    <>
      {displays.map((Display, Index) => {
        const Connected = Display.IsConnected !== false;
        return (
          <GhostRow
            key={`${Display.DisplayID || Index}`}
            title={Display.Label?.trim() || `Display ${Index + 1}`}
            subtitle={Display.CurrentSignature || Display.DisplayID}
            state={
              !Display.IsCritical
                ? null
                : !Connected
                  ? 'Missing'
                  : Display.Mismatch
                    ? 'Changed'
                    : 'Critical'
            }
            tone={!Connected ? 'bad' : Display.Mismatch ? 'warn' : 'ok'}
          />
        );
      })}
    </>
  );
}

/**
 * The IPv4/IPv6 switch, as the desktop's button group.
 *
 * Worth keeping rather than showing both: a machine with a dozen interfaces has
 * three or four times as many IPv6 addresses as IPv4 ones, and mixing them turns
 * the one address anybody is looking for into a needle.
 */
function FamilyToggle({
  family,
  onChange,
}: {
  family: 'IPv4' | 'IPv6';
  onChange: (next: 'IPv4' | 'IPv6') => void;
}) {
  return (
    <View style={Styles.Segmented}>
      {(['IPv4', 'IPv6'] as const).map((Option) => (
        <Pressable
          key={Option}
          accessibilityRole="button"
          accessibilityState={{ selected: family === Option }}
          onPress={() => onChange(Option)}
          style={({ pressed }) => [
            Styles.Segment,
            family === Option && Styles.SegmentOn,
            pressed && Styles.Pressed,
          ]}
        >
          <Text style={[Styles.SegmentLabel, family === Option && Styles.SegmentLabelOn]}>
            {Option}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

function NetworkSection({
  interfaces,
  family,
}: {
  interfaces?: NetworkInterfaceView[];
  family: 'IPv4' | 'IPv6';
}) {
  // `family` is a string on older Node and the number 4/6 on newer, so both
  // forms are accepted rather than only the one this machine happens to send.
  const Wanted = family === 'IPv4' ? ['IPv4', '4', 4] : ['IPv6', '6', 6];
  const Rows = (interfaces || [])
    .map((Interface) => ({
      name: Interface.name,
      addresses: (Interface.addresses || []).filter((Address) =>
        Wanted.includes(Address.family as never)
      ),
    }))
    .filter((Interface) => Interface.addresses.length > 0);

  if (!Rows.length) {
    return <GhostRow title={`No ${family} Addresses`} />;
  }

  return (
    <>
      {Rows.map((Interface) => (
        <GhostRow
          key={Interface.name}
          title={Interface.name}
          subtitle={Interface.addresses.map((Address) => Address.address).join('\n')}
          state={Interface.addresses.some((Address) => Address.internal) ? 'Internal' : null}
        />
      ))}
    </>
  );
}

function ApplicationsSection({ detail }: { detail: ClientDetail | null }) {
  const Applications = detail?.RunningApplications;
  const State = Applications?.Status?.State;

  // A client that cannot enumerate processes reports an EMPTY list, which is
  // indistinguishable from "nothing is running" unless the collector's state is
  // read too. Saying so is the difference between a panel that is wrong and one
  // that admits it does not know.
  if (State && State !== 'ok') {
    return (
      <GhostRow
        title={State === 'permission_denied' ? 'Permission Denied' : 'Not Available'}
        subtitle={
          Applications?.Status?.Message ||
          'The ShowTrak client could not enumerate running applications on this machine.'
        }
        state="Unavailable"
        tone="warn"
      />
    );
  }

  const Items: RunningApplicationView[] = Applications?.Items || [];
  if (!Items.length) {
    return <GhostRow title="No Applications Reported" />;
  }

  // Critical first: they are the ones with an alert rule behind them, and on a
  // machine running two hundred processes they are the only rows anybody scrolls
  // this far to find.
  const Sorted = [...Items].sort((A, B) => {
    if (!!A.IsCritical !== !!B.IsCritical) return A.IsCritical ? -1 : 1;
    return (A.Name || '').localeCompare(B.Name || '');
  });

  return (
    <>
      {Sorted.map((Item, Index) => (
        <GhostRow
          key={`${Item.Key || Item.Name}:${Index}`}
          title={Item.Name}
          subtitle={Item.Count > 1 ? `${Item.Count} processes` : null}
          state={!Item.IsCritical ? null : Item.IsRunning === false ? 'Not Running' : 'Critical'}
          tone={Item.IsRunning === false ? 'bad' : 'ok'}
        />
      ))}
      {Applications?.Truncated ? (
        <Text style={Styles.Note}>
          Showing {Items.length} of {Applications.TotalCount} processes.
        </Text>
      ) : null}
    </>
  );
}

/** A compact action button. Chip-shaped so two sit on one line on a phone. */
function ActionChip({
  icon,
  label,
  active = false,
  disabled = false,
  onPress,
}: {
  icon: string;
  label: string;
  active?: boolean;
  disabled?: boolean;
  /** A command to await, or a plain handler for anything local. */
  onPress: () => void | Promise<{ ok: boolean; detail: string }>;
}) {
  const [Busy, SetBusy] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || Busy, busy: Busy }}
      disabled={disabled || Busy}
      onPress={() => {
        const Result = onPress();
        // Only a command has anything to wait for; opening a sheet does not,
        // and spinning on it would flash the button for no reason.
        if (!Result) return;
        SetBusy(true);
        void Result.finally(() => SetBusy(false));
      }}
      style={({ pressed }) => [
        Styles.Chip,
        active && Styles.ChipActive,
        (disabled || Busy) && Styles.ChipDisabled,
        pressed && Styles.Pressed,
      ]}
    >
      {Busy ? (
        <ActivityIndicator color={Colours.Text} size="small" />
      ) : (
        <Ionicons name={icon as never} size={18} color={Colours.Text} />
      )}
      <Text style={Styles.ChipLabel}>{label}</Text>
    </Pressable>
  );
}

// --- Formatting --------------------------------------------------------------

/**
 * Every MAC on record, not just the active one.
 *
 * This panel is read-only, so seeing the full Wake-on-LAN target set is the
 * point — a machine that will not wake is usually one whose second NIC is the
 * one on the switch.
 */
function MacList(detail: ClientDetail | null): string | null {
  const List = (detail?.MacAddresses || [])
    .map((Entry) => String(Entry?.MacAddress || '').toUpperCase())
    .filter(Boolean);
  if (!List.length && detail?.MacAddress) List.push(String(detail.MacAddress).toUpperCase());
  return List.length ? List.join('\n') : null;
}

function MacLabel(detail: ClientDetail | null): string {
  const Count = (detail?.MacAddresses || []).length;
  return Count > 1 ? `MAC Addresses (${Count})` : 'MAC Address';
}

function When(at?: number | null): string | null {
  if (!at) return null;
  try {
    return new Date(at).toLocaleString();
  } catch {
    return null;
  }
}

/** The desktop's FormatBytes, to the same precision. */
function Bytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return 'unknown';
  const Units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let Value = bytes;
  let Unit = 0;
  while (Value >= 1024 && Unit < Units.length - 1) {
    Value /= 1024;
    Unit += 1;
  }
  return `${Value.toFixed(Unit === 0 ? 0 : 1)} ${Units[Unit]}`;
}

const Styles = StyleSheet.create({
  Content: {
    padding: Spacing.Medium,
    gap: Spacing.Small,
    paddingBottom: Spacing.XLarge * 2,
  },
  // --- .monitor-history-header ----------------------------------------------
  HistoryHeader: {
    gap: Spacing.Small,
    paddingBottom: Spacing.Tight,
  },
  WindowLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.6)',
  },
  Timelines: {
    gap: Spacing.Large, // .monitor-history-timelines gap: 1rem
  },
  Warning: {
    color: 'rgba(255, 149, 0, 0.98)',
    fontSize: FontSize.Caption,
    fontWeight: '600',
  },
  Note: {
    color: Colours.TextFaint,
    fontSize: FontSize.Caption,
  },
  Actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Small,
    paddingVertical: Spacing.Tight,
  },
  Chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
    minHeight: MinTouchTarget - 8,
    paddingHorizontal: Spacing.Large,
    borderRadius: Radius.Large,
    backgroundColor: Colours.SurfaceRaised,
    borderWidth: 1,
    borderColor: Colours.Border,
  },
  ChipActive: {
    borderColor: Colours.Accent,
  },
  ChipDisabled: {
    opacity: 0.4,
  },
  ChipLabel: {
    color: Colours.Text,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  Pressed: {
    opacity: 0.65,
  },
  // --- .btn-group ------------------------------------------------------------
  Segmented: {
    flexDirection: 'row',
    borderRadius: Radius.Medium,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colours.Border,
  },
  Segment: {
    flex: 1,
    minHeight: MinTouchTarget - 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  SegmentOn: {
    backgroundColor: Colours.SurfaceRaised,
  },
  SegmentLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    fontWeight: '700',
  },
  SegmentLabelOn: {
    color: Colours.Text,
  },
});
