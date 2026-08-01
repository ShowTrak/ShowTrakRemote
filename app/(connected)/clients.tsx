// The status grid — the screen this app exists for.
//
// Every entity the server projects as a client appears here: real clients,
// monitoring targets, dummy clients and FreeKiosk terminals. They share one slug
// namespace and one status model, so treating them uniformly is not a
// simplification — it is what the server actually does, and splitting them into
// separate lists would invent a distinction the operator does not have.
//
// A summary sits above the grid because the first question is never "how is
// stage-left" — it is "is anything wrong". If the answer is no, the operator
// should be able to stop reading.

import { useMemo } from 'react';
import { router } from 'expo-router';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { DeriveClientStatus, type ClientStatus } from '@showtrak/server-sdk';

import { useClients, useSession } from '../../src/state/hooks';
import { Card, EmptyState, SectionTitle } from '../../src/ui/components';
import { StatusTile, StatusLabel } from '../../src/ui/status';
import { Colours, FontSize, Spacing } from '../../src/ui/theme';
import { Read } from '../../src/state/session';

export default function ClientsScreen() {
  const Clients = useClients();
  const { stale } = useSession();

  const Counts = useMemo(() => {
    const Tally: Record<ClientStatus, number> = { ONLINE: 0, DEGRADED: 0, OFFLINE: 0, IDLE: 0 };
    for (const Client of Clients) Tally[DeriveClientStatus(Client)] += 1;
    return Tally;
  }, [Clients]);

  if (!Clients.length) {
    return (
      <ScrollView style={Styles.Screen} contentContainerStyle={Styles.Content}>
        <EmptyState
          title={stale ? 'Not connected' : 'No clients yet'}
          body={
            stale
              ? 'The connection dropped before any state arrived.'
              : 'This workspace has no clients, monitoring targets or terminals set up yet.'
          }
        />
      </ScrollView>
    );
  }

  return (
    <ScrollView style={Styles.Screen} contentContainerStyle={Styles.Content}>
      <Card>
        <View style={Styles.Summary}>
          {(['ONLINE', 'DEGRADED', 'OFFLINE', 'IDLE'] as ClientStatus[])
            .filter((Status) => Counts[Status] > 0)
            .map((Status) => (
              <View key={Status} style={Styles.SummaryItem}>
                <Text style={Styles.SummaryCount}>{Counts[Status]}</Text>
                <Text style={Styles.SummaryLabel}>{StatusLabel[Status]}</Text>
              </View>
            ))}
        </View>
      </Card>

      <SectionTitle>{Clients.length} entities</SectionTitle>

      <View style={Styles.Grid}>
        {Clients.map((Client) => {
          const Slug = Client.Slug || Client.UUID;
          return (
            <StatusTile
              key={Client.UUID}
              client={Client}
              status={DeriveClientStatus(Client)}
              label={Read.client(Slug) ? LabelFor(Slug) : Slug}
              onPress={() => router.push(`/(connected)/client/${encodeURIComponent(Slug)}`)}
            />
          );
        })}
      </View>
    </ScrollView>
  );
}

function LabelFor(slug: string): string {
  const Client = Read.client(slug);
  if (!Client) return slug;
  return (Client.Nickname || '').trim() || (Client.Hostname || '').trim() || slug;
}

const Styles = StyleSheet.create({
  Screen: {
    flex: 1,
    backgroundColor: Colours.Background,
  },
  Content: {
    padding: Spacing.Large,
    gap: Spacing.Medium,
    paddingBottom: Spacing.XLarge * 2,
  },
  Summary: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  SummaryItem: {
    alignItems: 'center',
    gap: 2,
  },
  SummaryCount: {
    color: Colours.Text,
    fontSize: FontSize.Display,
    fontWeight: '800',
  },
  SummaryLabel: {
    color: Colours.TextMuted,
    fontSize: FontSize.Caption,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  Grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.Medium,
    // Without this, a wrapping row stretches its items to the full cross-axis
    // height of the line. On a phone the line is only as tall as a tile so it
    // goes unnoticed; on a tablet it produced 600pt-tall tiles.
    alignItems: 'flex-start',
  },
});
