// One entity, in full - the desktop's view modal, tab for tab.
//
// The tabs are the ones the desk shows on a remote surface for this kind of
// entity (src/lib/entity-tabs): a client's Status, Info, Variables, Wake on
// LAN and every hardware inventory; a monitor's Status, Actions, Checks and
// Settings; a dummy's Status and Settings; a FreeKiosk terminal's readings,
// Controls and Settings; and Logs for all of them. A tab carrying an active
// alarm is marked, as on the desk, so the operator goes straight to the reason.
//
// Above the tabs sit the entity's name and state and, for a real client, the
// three verbs that only make sense with the machine in front of you: identify
// it, wake it, or run a script on it without walking back to the list.
//
// Everything a tab shows comes from reads any paired device may make, so the
// screen works in full on a phone that may not change anything - the common
// case during a show.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import {
  DeriveClientStatus,
  EntityAddress,
  type ClientVariableView,
  type ClientView,
  type ClientVitalsHistory,
  type FreeKioskCommandDef,
  type HistorySample,
} from '@showtrak/server-sdk';

import { AlarmedClientTabs } from '../../../src/lib/entity-format';
import { EntityKindOf, ResolveTab, TabsFor, type EntityTabKey } from '../../../src/lib/entity-tabs';
import { VisibleExecutions } from '../../../src/lib/executions';
import { BuildScriptActions, type Action } from '../../../src/lib/selection';
import {
  useCapabilities,
  useClient,
  useGroups,
  useScriptExecutions,
  useScripts,
  useTags,
} from '../../../src/state/hooks';
import { Act } from '../../../src/state/session';
import { ActionSheet } from '../../../src/ui/action-sheet';
import { Button, Card, EmptyState, ScrollScreen } from '../../../src/ui/components';
import { ExecutionPanel } from '../../../src/ui/executions';
import { StatusBadge, TypeLabel } from '../../../src/ui/status';
import { FontSize, Radius, Spacing, useTheme } from '../../../src/ui/theme';
import {
  AppsTab,
  AudioTab,
  InfoTab,
  NetworkTab,
  PowerTab,
  StorageTab,
  UsageTab,
  UsbTab,
  VariablesTab,
  VideoTab,
  WolTab,
} from '../../../src/features/entity/client-tabs';
import { Need, Value, useEntityLoad, type Loaded } from '../../../src/features/entity/data';
import { useLiveLevelsStream } from '../../../src/features/entity/live-meters';
import { LogsTab } from '../../../src/features/entity/logs-tab';
import {
  DummySettingsTab,
  KioskControlsTab,
  KioskReadingsTab,
  KioskSettingsTab,
  TargetActionsTab,
  TargetChecksTab,
  TargetSettingsTab,
} from '../../../src/features/entity/other-tabs';
import { LoadGate } from '../../../src/features/entity/parts';
import {
  ClientStatusTab,
  DummyStatusTab,
  KioskStatusTab,
  TargetStatusTab,
  type ClientHistories,
  type KioskData,
  type TargetData,
} from '../../../src/features/entity/status-tabs';

export default function EntityScreen() {
  const T = useTheme();
  const { slug: RawSlug, tab: RawTab } = useLocalSearchParams<{ slug: string; tab?: string }>();
  const Slug = decodeURIComponent(String(RawSlug || ''));
  const Entity = useClient(Slug);
  const Capabilities = useCapabilities();
  const Scripts = useScripts();
  const Tags = useTags();
  const Executions = useScriptExecutions();
  const [Chosen, SetChosen] = useState<string | undefined>(RawTab);
  const [SheetOpen, SetSheetOpen] = useState(false);

  const Kind = Entity ? EntityKindOf(Entity) : 'client';
  const Tabs = TabsFor(Kind);
  const Tab = ResolveTab(Kind, Chosen);
  const IsRealClient = Kind === 'client';

  const Alarmed = useMemo(() => {
    if (!Entity) return new Set<EntityTabKey>();
    if (Kind === 'client' || Kind === 'integrated') return AlarmedClientTabs(Entity);
    return Entity.Degraded ? new Set<EntityTabKey>(['status']) : new Set<EntityTabKey>();
  }, [Entity, Kind]);

  // Built from the same helper the Clients tab uses, against a one-client
  // "selection", so a script confirms and reports the same wherever it is run.
  const ScriptActions = useMemo(
    () =>
      BuildScriptActions({
        clients: Entity && IsRealClient ? [Entity] : [],
        scripts: Scripts,
        tags: Tags,
        capabilities: Capabilities,
      }),
    [Entity, IsRealClient, Scripts, Tags, Capabilities]
  );

  const LiveExecutions = useMemo(
    () => VisibleExecutions(Executions, { clientUuid: Entity?.UUID }),
    [Executions, Entity?.UUID]
  );

  if (!Entity) {
    return (
      <ScrollScreen>
        <EmptyState
          icon="help-circle-outline"
          title="Not found"
          body={`No entity with the slug “${Slug}” is in this workspace any more.`}
        />
      </ScrollScreen>
    );
  }

  const Status = DeriveClientStatus(Entity);
  const Label = (Entity.Nickname || '').trim() || (Entity.Hostname || '').trim() || Slug;
  const Warnings = Entity.Degraded ? Entity.DegradedWarnings || [] : [];
  const Description =
    Kind === 'client' || Kind === 'integrated'
      ? [Entity.Hostname, Entity.VersionLabel].filter(Boolean).join(' · ')
      : TypeLabel[String(Entity.Type)] || String(Entity.Type);

  const RunScript = (action: Action): Promise<{ ok: boolean; detail: string }> => {
    if (action.kind.type !== 'script')
      return Promise.resolve({ ok: false, detail: 'Not a script' });
    const ScriptId = action.kind.scriptId;
    return Act((Controller) => Controller.runScriptOnClient(Slug, ScriptId));
  };

  return (
    <>
      <Stack.Screen options={{ title: Label }} />

      <ScrollScreen>
        {/* --- Summary ------------------------------------------------------- */}
        <Card>
          <View style={Styles.SummaryRow}>
            <View style={Styles.SummaryText}>
              <Text style={[Styles.Name, { color: T.Text }]} numberOfLines={2}>
                {Label}
              </Text>
              {Description ? (
                <Text style={[Styles.Kind, { color: T.TextMuted }]} numberOfLines={1}>
                  {Description}
                </Text>
              ) : null}
            </View>
            <StatusBadge status={Status} />
          </View>
          {Entity.Identifying ? (
            <View style={Styles.Line}>
              <MaterialCommunityIcons name="access-point" size={16} color={T.Accent} />
              <Text style={[Styles.LineText, { color: T.Accent }]}>
                Identifying: its screen is flashing now
              </Text>
            </View>
          ) : null}
          {Warnings.map((Warning) => (
            <View key={Warning} style={Styles.Line}>
              <MaterialCommunityIcons
                name="alert-circle-outline"
                size={16}
                color={T.Status.DEGRADED}
              />
              <Text style={[Styles.LineText, { color: T.Status.DEGRADED }]}>{Warning}</Text>
            </View>
          ))}
        </Card>

        {/* --- The verbs a phone is for --------------------------------------
          Each is hidden entirely when its permission is absent, because the
          operator cannot grant it themselves and a dead control is noise. */}
        {IsRealClient && (Capabilities.identify || Capabilities.wol || ScriptActions.length) ? (
          <View style={Styles.Actions}>
            {ScriptActions.length ? (
              <Button
                label="Run script"
                icon="console"
                tone="primary"
                style={Styles.Action}
                onPress={() => SetSheetOpen(true)}
              />
            ) : null}
            {Capabilities.identify ? (
              <Button
                label={Entity.Identifying ? 'Stop' : 'Identify'}
                icon={Entity.Identifying ? 'close-circle-outline' : 'access-point'}
                style={Styles.Action}
                onPress={() =>
                  Act((Controller) =>
                    Entity.Identifying ? Controller.stopIdentify(Slug) : Controller.identify(Slug)
                  )
                }
              />
            ) : null}
            {Capabilities.wol ? (
              <Button
                label="Wake"
                icon="power"
                style={Styles.Action}
                disabled={Status === 'ONLINE'}
                onPress={() => Act((Controller) => Controller.wolClient(Slug))}
              />
            ) : null}
          </View>
        ) : null}

        <ExecutionPanel executions={LiveExecutions} inline />

        <TabStrip tabs={Tabs} selected={Tab} alarmed={Alarmed} onSelect={SetChosen} />

        {Tab === 'logs' ? (
          <LogsTab uuid={Entity.UUID} />
        ) : Kind === 'client' || Kind === 'integrated' ? (
          <ClientBody client={Entity} tab={Tab} />
        ) : Kind === 'target' ? (
          <TargetBody entity={Entity} tab={Tab} />
        ) : Kind === 'dummy' ? (
          <DummyBody entity={Entity} tab={Tab} />
        ) : (
          <KioskBody entity={Entity} tab={Tab} />
        )}
      </ScrollScreen>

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

// --- Bodies, one per kind -----------------------------------------------------
// Each loads only what its current tab shows. Hardware tabs read the live
// client object and load nothing at all.

const CLIENT_LOADING_TABS: EntityTabKey[] = ['status', 'info', 'variables', 'usage'];

function ClientBody({ client, tab }: { client: ClientView; tab: EntityTabKey }) {
  const Groups = useGroups();
  const Scripts = useScripts();
  const Tags = useTags();
  const Uuid = client.UUID;

  const Loaded = useEntityLoad<unknown>(
    async (Controller) => {
      if (tab === 'status') {
        const [History, Apps, Usb, Displays, Audio, Network, Storage, Checks, Vitals] =
          await Promise.all([
            Need(Controller.getClientHistory)(Uuid),
            Need(Controller.getClientApplicationHistory)(Uuid),
            Need(Controller.getClientUsbHistory)(Uuid),
            Need(Controller.getClientDisplayHistory)(Uuid),
            Need(Controller.getClientAudioHistory)(Uuid),
            Need(Controller.getClientNetworkHistory)(Uuid),
            Need(Controller.getClientStorageHistory)(Uuid),
            Need(Controller.getClientSystemCheckHistory)(Uuid),
            Need(Controller.getClientVitalsHistory)(Uuid),
          ]);
        const Histories: ClientHistories = {
          history: Value(History) || [],
          applications: (Value(Apps) || []) as ClientHistories['applications'],
          usb: (Value(Usb) || []) as ClientHistories['usb'],
          displays: (Value(Displays) || []) as ClientHistories['displays'],
          audio: Value(Audio) || [],
          network: Value(Network) || [],
          storage: Value(Storage) || [],
          systemChecks: Value(Checks) || [],
          vitals: Value(Vitals),
        };
        return Histories;
      }
      if (tab === 'info') return Value(await Need(Controller.getClientDetail)(Uuid)) ?? {};
      if (tab === 'variables') return Value(await Need(Controller.getClientVariables)(Uuid)) ?? [];
      if (tab === 'usage') {
        return Value(await Need(Controller.getClientVitalsHistory)(Uuid)) ?? { Cpu: [], Ram: [] };
      }
      return true;
    },
    `${Uuid}:${tab}`,
    !!client.Online && CLIENT_LOADING_TABS.includes(tab)
  );

  switch (tab) {
    case 'status':
      return (
        <LoadGate loaded={Loaded as Loaded<ClientHistories>} what="history">
          {(Data) => <ClientStatusTab client={client} data={Data} />}
        </LoadGate>
      );
    case 'info':
      return (
        <InfoTab
          client={client}
          detail={(Loaded.data as never) || null}
          groups={Groups}
          scripts={Scripts}
          tags={Tags}
          onChanged={() => void Loaded.refresh()}
        />
      );
    case 'variables':
      return <VariablesTab uuid={Uuid} loaded={Loaded as Loaded<ClientVariableView[]>} />;
    case 'wol':
      return <WolTab client={client} />;
    case 'usb':
      return <UsbTab client={client} />;
    case 'storage':
      return <StorageTab client={client} />;
    case 'video':
      return <VideoTab client={client} />;
    case 'audio':
      return <AudioTab client={client} />;
    case 'network':
      return <NetworkTab client={client} />;
    case 'apps':
      return <AppsTab client={client} />;
    case 'usage':
      return <UsageTab client={client} vitals={Loaded as Loaded<ClientVitalsHistory>} />;
    case 'power':
      return <PowerTab client={client} />;
    default:
      return null;
  }
}

function TargetBody({ entity, tab }: { entity: ClientView; tab: EntityTabKey }) {
  const Capabilities = useCapabilities();
  const Tags = useTags();
  const TargetId = Number(EntityAddress(entity.UUID).id);
  // A push is the server saying the target moved, so its state is in the key.
  const Revision = `${entity.Online}:${entity.Degraded}`;
  // Live audio meters stream only while the Status tab, which shows them, is open.
  useLiveLevelsStream(TargetId, tab === 'status');

  const Loaded = useEntityLoad<TargetData>(
    async (Controller) => {
      const [Target, Methods] = await Promise.all([
        Need(Controller.getMonitoringTarget)(TargetId),
        Need(Controller.getMonitoringMethods)(),
      ]);
      const View_ = Value(Target);
      if (!View_) throw new Error('The server did not return this monitor.');
      const Histories: Record<number, HistorySample[]> = {};
      if (tab === 'status') {
        const Reads = await Promise.all(
          View_.Checks.map((Check) => Need(Controller.getMonitoringCheckHistory)(Check.CheckID))
        );
        View_.Checks.forEach((Check, Index) => {
          Histories[Check.CheckID] = Value(Reads[Index]) || [];
        });
      }
      return { target: View_, methods: Value(Methods) || [], histories: Histories };
    },
    `${entity.UUID}:${tab === 'status'}#${Revision}`,
    true
  );

  return (
    <LoadGate loaded={Loaded} what="monitor">
      {(Data) =>
        tab === 'actions' ? (
          <TargetActionsTab
            target={Data.target}
            methods={Data.methods}
            capabilities={Capabilities}
          />
        ) : tab === 'checks' ? (
          <TargetChecksTab target={Data.target} methods={Data.methods} />
        ) : tab === 'settings' ? (
          <TargetSettingsTab target={Data.target} entity={entity} tags={Tags} />
        ) : (
          <TargetStatusTab data={Data} />
        )
      }
    </LoadGate>
  );
}

function DummyBody({ entity, tab }: { entity: ClientView; tab: EntityTabKey }) {
  const Groups = useGroups();
  const Tags = useTags();
  const Uuid = EntityAddress(entity.UUID).id;
  const Loaded = useEntityLoad(
    async (Controller) => {
      const [Dummy, History] = await Promise.all([
        Need(Controller.getDummyClient)(Uuid),
        Need(Controller.getDummyClientHistory)(Uuid),
      ]);
      const View_ = Value(Dummy);
      if (!View_) throw new Error('The server did not return this dummy client.');
      return { dummy: View_, history: Value(History) || [] };
    },
    `${entity.UUID}:dummy#${entity.Online}:${entity.Degraded}`,
    true
  );
  return (
    <LoadGate loaded={Loaded} what="dummy client">
      {(Data) =>
        tab === 'settings' ? (
          <DummySettingsTab dummy={Data.dummy} entity={entity} groups={Groups} tags={Tags} />
        ) : (
          <DummyStatusTab dummy={Data.dummy} history={Data.history} />
        )
      }
    </LoadGate>
  );
}

function KioskBody({ entity, tab }: { entity: ClientView; tab: EntityTabKey }) {
  const Groups = useGroups();
  const Tags = useTags();
  const Capabilities = useCapabilities();
  const Uuid = EntityAddress(entity.UUID).id;
  const Loaded = useEntityLoad<KioskData & { commands: FreeKioskCommandDef[] }>(
    async (Controller) => {
      const [Terminal, Catalog, Commands, History] = await Promise.all([
        Need(Controller.getFreeKioskTerminal)(Uuid),
        Need(Controller.getFreeKioskMetrics)(),
        Need(Controller.getFreeKioskCommands)(),
        Need(Controller.getFreeKioskHistory)(Uuid),
      ]);
      const View_ = Value(Terminal);
      if (!View_) throw new Error('The server did not return this terminal.');
      return {
        terminal: View_,
        catalog: Value(Catalog),
        history: Value(History) || [],
        commands: Value(Commands) || [],
      };
    },
    `${entity.UUID}:kiosk#${entity.Online}:${entity.Degraded}`,
    true
  );
  return (
    <LoadGate loaded={Loaded} what="terminal">
      {(Data) =>
        tab === 'controls' ? (
          <KioskControlsTab
            terminal={Data.terminal}
            commands={Data.commands}
            capabilities={Capabilities}
          />
        ) : tab === 'settings' ? (
          <KioskSettingsTab terminal={Data.terminal} entity={entity} groups={Groups} tags={Tags} />
        ) : tab === 'status' ? (
          <KioskStatusTab data={Data} />
        ) : (
          <KioskReadingsTab
            tab={tab as 'content' | 'screen' | 'battery' | 'network' | 'misc'}
            terminal={Data.terminal}
            catalog={Data.catalog}
            history={Data.history}
            onChanged={() => void Loaded.refresh()}
          />
        )
      }
    </LoadGate>
  );
}

/**
 * The entity's tabs, one row that scrolls sideways, as a segmented strip in an
 * iOS app does. It runs to the screen edges so a cut-off tab says there is
 * more, and keeps the selected tab in view when it changes.
 *
 * A tab carrying an alarm marks itself with a warning glyph wherever it sits,
 * and Status shows the same alarm, so one scrolled out of view is not lost.
 */
function TabStrip({
  tabs,
  selected,
  alarmed,
  onSelect,
}: {
  tabs: readonly { key: string; title: string }[];
  selected: string;
  alarmed: ReadonlySet<string>;
  onSelect: (key: string) => void;
}) {
  const T = useTheme();
  const Strip = useRef<ScrollView>(null);
  const Offsets = useRef(new Map<string, { x: number; width: number }>());
  const [Width, SetWidth] = useState(0);

  useEffect(() => {
    const At = Offsets.current.get(selected);
    if (!At || !Width) return;
    // Centre it where possible, so its neighbours show on both sides.
    Strip.current?.scrollTo({ x: Math.max(0, At.x + At.width / 2 - Width / 2), animated: true });
  }, [selected, Width]);

  return (
    <ScrollView
      ref={Strip}
      horizontal
      showsHorizontalScrollIndicator={false}
      // Sideways inside a screen that scrolls down; a diagonal drag must not
      // fight the parent.
      directionalLockEnabled
      style={Styles.TabStrip}
      contentContainerStyle={Styles.Tabs}
      onLayout={(Event) => SetWidth(Event.nativeEvent.layout.width)}
      accessibilityRole="tablist"
    >
      {tabs.map((Entry) => {
        const On = Entry.key === selected;
        const Alarm = alarmed.has(Entry.key);
        return (
          <Pressable
            key={Entry.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: On }}
            accessibilityLabel={Alarm ? `${Entry.title}, alarm active` : Entry.title}
            onPress={() => onSelect(Entry.key)}
            onLayout={(Event) => {
              const { x, width } = Event.nativeEvent.layout;
              Offsets.current.set(Entry.key, { x, width });
            }}
            style={({ pressed }) => [
              Styles.Tab,
              {
                backgroundColor: On ? T.Accent : T.Surface,
                borderColor: On ? T.Accent : T.Border,
              },
              pressed && !On && { backgroundColor: T.SurfacePressed },
            ]}
          >
            {Alarm ? (
              <MaterialCommunityIcons
                name="alert"
                size={14}
                color={On ? T.AccentText : T.Status.DEGRADED}
              />
            ) : null}
            <Text style={[Styles.TabText, { color: On ? T.AccentText : T.TextMuted }]}>
              {Entry.title}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const Styles = StyleSheet.create({
  SummaryRow: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.Medium },
  SummaryText: { flex: 1, gap: 2 },
  Name: { fontSize: FontSize.Heading, fontWeight: '700' },
  Kind: { fontSize: FontSize.Small },
  Line: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
  LineText: { flex: 1, fontSize: FontSize.Small, fontWeight: '600' },
  Actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.Small },
  Action: { flexGrow: 1, flexBasis: 96 },
  // Bleeds past the screen's side padding, then pads its content back in.
  TabStrip: { marginHorizontal: -Spacing.Large, flexGrow: 0 },
  Tabs: { flexDirection: 'row', gap: 6, paddingHorizontal: Spacing.Large },
  Tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 34,
    paddingHorizontal: Spacing.Medium - 2,
    borderRadius: Radius.Pill,
    borderWidth: 1,
  },
  TabText: { fontSize: FontSize.Caption + 1, fontWeight: '700' },
});
