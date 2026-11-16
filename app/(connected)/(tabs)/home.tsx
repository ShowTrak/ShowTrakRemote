// Home: the state of the room at a glance, as the ShowTrak Portal app's show
// home gathers a show's reports, notices and tasks onto one page.
//
// It answers, top to bottom, the questions an operator picks the phone up to
// ask: is the server live or open for editing, will anybody be told about a
// fault, how many machines are up, which ones are not and why, what is running,
// and how each part of the rig is doing. Everything leads somewhere: a counter
// opens Clients filtered to what it counts, a row opens its client.

import { useMemo, type ReactNode } from 'react';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { DeriveClientStatus, type ClientStatus, type ClientView } from '@showtrak/server-sdk';

import { VisibleExecutions } from '../../../src/lib/executions';
import { BuildSections } from '../../../src/lib/sections';
import {
  useAlertsEnabled,
  useClients,
  useGroups,
  useMode,
  useScriptExecutions,
  useSession,
} from '../../../src/state/hooks';
import { Act, Session } from '../../../src/state/session';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ListCard,
  ListRow,
  Muted,
  ScrollScreen,
  SectionLink,
  SectionTitle,
  StatTile,
} from '../../../src/ui/components';
import { ExecutionPanel } from '../../../src/ui/executions';
import { ClientRow, StatusDot, StatusLabel } from '../../../src/ui/status';
import { FontSize, Radius, Spacing, useTheme } from '../../../src/ui/theme';

/** How many problem clients Home lists before handing over to Clients. */
const ATTENTION_LIMIT = 5;

/** Worst first: an offline machine outranks a degraded one. */
const SEVERITY: Record<ClientStatus, number> = { OFFLINE: 0, DEGRADED: 1, IDLE: 2, ONLINE: 3 };

function OpenClients(status?: string) {
  router.navigate(status ? { pathname: '/clients', params: { status } } : '/clients');
}

export default function HomeScreen() {
  const T = useTheme();
  const Clients = useClients();
  const Groups = useGroups();
  const Mode = useMode();
  const AlertsEnabled = useAlertsEnabled();
  const Executions = useScriptExecutions();
  const { stale, demo } = useSession();

  const Counts = useMemo(() => {
    const Totals: Record<ClientStatus, number> = { ONLINE: 0, DEGRADED: 0, OFFLINE: 0, IDLE: 0 };
    for (const Client of Clients) Totals[DeriveClientStatus(Client)] += 1;
    return Totals;
  }, [Clients]);

  const Attention = useMemo(
    () =>
      Clients.filter((Client) => {
        const Status = DeriveClientStatus(Client);
        return Status === 'OFFLINE' || Status === 'DEGRADED';
      }).sort((A, B) => SEVERITY[DeriveClientStatus(A)] - SEVERITY[DeriveClientStatus(B)]),
    [Clients]
  );

  const Sections = useMemo(() => BuildSections(Clients, Groups), [Clients, Groups]);
  const LiveExecutions = useMemo(() => VisibleExecutions(Executions), [Executions]);
  const Controller = Session.getController();

  const Open = (client: ClientView) =>
    router.push(`/client/${encodeURIComponent(client.Slug || client.UUID)}`);

  if (!Clients.length) {
    return (
      <ScrollScreen underTabHeader>
        <ModeCard mode={Mode} demo={demo} />
        <EmptyState
          icon="monitor-off"
          title={stale ? 'Not connected' : 'No clients yet'}
          body={
            stale
              ? 'The connection dropped before any state arrived.'
              : 'This workspace has no clients, monitoring targets or terminals set up yet.'
          }
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen underTabHeader>
      <ModeCard mode={Mode} demo={demo} />

      {!AlertsEnabled ? (
        <AccentCard colour={T.Status.DEGRADED}>
          <View style={Styles.CardHeading}>
            <MaterialCommunityIcons name="bell-off-outline" size={20} color={T.Status.DEGRADED} />
            <Text style={[Styles.CardTitle, { color: T.Text }]}>Alert actions are off</Text>
          </View>
          <Muted>
            Alert rules still evaluate, but their sounds, emails and OSC messages do not fire.
          </Muted>
          <Button
            label="Turn alert actions on"
            small
            icon="bell-ring-outline"
            style={Styles.CardButton}
            onPress={() => Act((Controller_) => Controller_.alertsOn())}
          />
        </AccentCard>
      ) : null}

      {/* --- Counters ----------------------------------------------------------- */}
      <SectionTitle right={<SectionLink label="All clients" onPress={() => OpenClients()} />}>
        Status
      </SectionTitle>
      <View style={Styles.Stats}>
        <StatTile
          value={Counts.ONLINE}
          label="Online"
          color={T.Status.ONLINE}
          onPress={() => OpenClients('ONLINE')}
        />
        <StatTile
          value={Counts.DEGRADED}
          label="Degraded"
          color={Counts.DEGRADED ? T.Status.DEGRADED : T.TextMuted}
          onPress={() => OpenClients('DEGRADED')}
        />
        <StatTile
          value={Counts.OFFLINE}
          label="Offline"
          color={Counts.OFFLINE ? T.Status.OFFLINE : T.TextMuted}
          onPress={() => OpenClients('OFFLINE')}
        />
      </View>
      {Counts.IDLE ? (
        <Muted style={Styles.Centred}>
          {Counts.IDLE} unassigned {Counts.IDLE === 1 ? 'slot' : 'slots'}
        </Muted>
      ) : null}

      {/* --- Needs attention ---------------------------------------------------- */}
      <SectionTitle
        right={
          Attention.length > ATTENTION_LIMIT ? (
            <SectionLink
              label={`View all ${Attention.length}`}
              onPress={() => OpenClients('attention')}
            />
          ) : undefined
        }
      >
        Needs attention
      </SectionTitle>
      {Attention.length ? (
        <ListCard>
          {Attention.slice(0, ATTENTION_LIMIT).map((Client, Index, Shown) => (
            <ClientRow
              key={Client.UUID}
              client={Client}
              status={DeriveClientStatus(Client)}
              onPress={() => Open(Client)}
              last={Index === Shown.length - 1}
            />
          ))}
        </ListCard>
      ) : (
        <Card style={Styles.AllClear}>
          <MaterialCommunityIcons name="check-circle" size={22} color={T.Status.ONLINE} />
          <Text style={[Styles.AllClearText, { color: T.Text }]}>
            {Counts.ONLINE === Clients.length - Counts.IDLE
              ? 'Everything is online.'
              : 'Nothing is offline or degraded.'}
          </Text>
        </Card>
      )}

      {/* --- Running scripts ---------------------------------------------------- */}
      {LiveExecutions.length ? (
        <>
          <SectionTitle>Scripts</SectionTitle>
          <ExecutionPanel executions={LiveExecutions} inline />
        </>
      ) : null}

      {/* --- Groups ------------------------------------------------------------- */}
      {Sections.length > 1 || Sections[0]?.slug ? (
        <>
          <SectionTitle
            right={<SectionLink label="Manage" onPress={() => router.push('/groups')} />}
          >
            Groups
          </SectionTitle>
          <ListCard>
            {Sections.map((Section_, Index) => {
              const Rolled: ClientStatus = Section_.slug
                ? (Controller?.getGroupStatus(Section_.slug) ?? 'OFFLINE')
                : WorstOf(Section_.members);
              const Up = Section_.members.filter(
                (Member) => DeriveClientStatus(Member) === 'ONLINE'
              ).length;
              return (
                <ListRow
                  key={Section_.key}
                  title={Section_.title}
                  subtitle={`${Up} of ${Section_.members.length} online`}
                  left={<StatusDot status={Rolled} />}
                  right={
                    <Text style={[Styles.GroupState, { color: T.Status[Rolled] }]}>
                      {StatusLabel[Rolled]}
                    </Text>
                  }
                  chevron={false}
                  last={Index === Sections.length - 1}
                />
              );
            })}
          </ListCard>
        </>
      ) : null}
    </ScrollScreen>
  );
}

/** The state of the ungrouped catch-all, which has no server roll-up of its own. */
function WorstOf(members: ClientView[]): ClientStatus {
  const Statuses = members.map(DeriveClientStatus);
  if (Statuses.includes('OFFLINE') || Statuses.includes('DEGRADED')) {
    return Statuses.every((Status) => Status === 'OFFLINE') ? 'OFFLINE' : 'DEGRADED';
  }
  return Statuses.every((Status) => Status === 'IDLE') ? 'IDLE' : 'ONLINE';
}

/** A card with the Portal's coloured accent bar down its left edge. */
function AccentCard({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <View style={Styles.AccentWrap}>
      <View style={[Styles.AccentBar, { backgroundColor: colour }]} />
      <Card style={Styles.AccentCard}>{children}</Card>
    </View>
  );
}

/**
 * What mode the server is in, and what that means right now. In EDIT it offers
 * the way back to SHOW, because that is the switch that must not be forgotten
 * before the house opens.
 */
function ModeCard({ mode, demo }: { mode: 'SHOW' | 'EDIT'; demo: boolean }) {
  const T = useTheme();
  const Live = mode === 'SHOW';
  return (
    <AccentCard colour={T.Mode[mode]}>
      <View style={Styles.CardHeading}>
        <MaterialCommunityIcons
          name={Live ? 'play-circle-outline' : 'pencil-circle-outline'}
          size={20}
          color={T.Mode[mode]}
        />
        <Text style={[Styles.CardTitle, { color: T.Text }]}>
          {Live ? 'Show mode' : 'Edit mode'}
        </Text>
        {/* Demo mode is said here rather than in the header, where it would
            crowd the server's name. */}
        {demo ? <Badge color={T.TextMuted}>DEMO</Badge> : null}
      </View>
      <Muted>
        {Live
          ? 'The workspace is live. Nothing can be edited until it is switched to Edit mode.'
          : 'The workspace can be edited. Switch back to Show mode before the performance.'}
      </Muted>
      {Live ? null : (
        <Button
          label="Switch to Show mode"
          small
          icon="play"
          style={Styles.CardButton}
          confirm={{
            title: 'Switch to Show mode?',
            message: 'This changes the mode for everyone, including the desk.',
            confirmLabel: 'Switch',
          }}
          onPress={() => Act((Controller_) => Controller_.enterShowMode())}
        />
      )}
    </AccentCard>
  );
}

const Styles = StyleSheet.create({
  AccentWrap: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  AccentBar: {
    width: 4,
    borderRadius: Radius.Pill,
    marginVertical: Spacing.Small,
    marginRight: -2,
    zIndex: 1,
  },
  AccentCard: {
    flex: 1,
  },
  CardHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Small,
  },
  CardTitle: {
    fontSize: FontSize.Title,
    fontWeight: '700',
  },
  CardButton: {
    alignSelf: 'flex-start',
    marginTop: Spacing.Tight,
  },
  Stats: {
    flexDirection: 'row',
    gap: Spacing.Medium,
  },
  Centred: {
    textAlign: 'center',
  },
  AllClear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.Medium,
  },
  AllClearText: {
    flex: 1,
    fontSize: FontSize.Body,
    fontWeight: '600',
  },
  GroupState: {
    fontSize: FontSize.Small,
    fontWeight: '600',
  },
});
