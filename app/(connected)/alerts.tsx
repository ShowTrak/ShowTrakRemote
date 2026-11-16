// The alert tray: every ShowTrak alert raised since this device connected, the
// newest first, until dismissed. Local to this device, as the desk's drawer is
// local to the desk.

import { useLayoutEffect } from 'react';
import { useNavigation } from 'expo-router';
import { Text, View } from 'react-native';

import { Alerts, useAlertTray } from '../../src/state/alerts';
import { SeverityColour, SeverityIcon } from '../../src/ui/alerts';
import {
  Button,
  EmptyState,
  IconButton,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  ScrollScreen,
} from '../../src/ui/components';
import { FontSize, Spacing, useTheme } from '../../src/ui/theme';

function Ago(ms: number, now: number): string {
  const Seconds = Math.max(0, Math.round((now - ms) / 1000));
  if (Seconds < 60) return 'just now';
  const Minutes = Math.round(Seconds / 60);
  if (Minutes < 60) return `${Minutes} min ago`;
  const Hours = Math.floor(Minutes / 60);
  return `${Hours} h ${Minutes % 60} min ago`;
}

export default function AlertsScreen() {
  const T = useTheme();
  const Tray = useAlertTray();
  const Navigation = useNavigation();
  const Now = Date.now();

  useLayoutEffect(() => {
    Navigation.setOptions({
      headerRight: Tray.length
        ? () => <Button label="Clear all" tone="ghost" small onPress={() => Alerts.dismissAll()} />
        : undefined,
    });
  }, [Navigation, Tray.length]);

  if (!Tray.length) {
    return (
      <ScrollScreen>
        <EmptyState
          icon="bell-check-outline"
          title="No alerts"
          body="Alerts raised by the server's alert rules appear here while this device is connected."
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen>
      <Muted style={{ marginBottom: Spacing.Small }}>
        Dismissing here clears this device only.
      </Muted>
      <ListCard>
        {Tray.map((Alert, Index) => {
          const Colour = SeverityColour(T, Alert.Severity);
          return (
            <ListRow
              key={Alert.Key}
              title={Alert.Title}
              titleLines={2}
              subtitle={[Alert.Message, Ago(Alert.ReceivedAt, Now)].filter(Boolean).join(' · ')}
              left={<IconDisc name={SeverityIcon(Alert.Severity)} colour={Colour} />}
              right={
                <IconButton
                  icon="close"
                  size={18}
                  label={`Dismiss ${Alert.Title}`}
                  onPress={() => Alerts.dismiss(Alert.Key)}
                />
              }
              chevron={false}
              last={Index === Tray.length - 1}
            />
          );
        })}
      </ListCard>
      <View style={{ height: Spacing.Large }} />
      <Text style={{ color: T.TextFaint, fontSize: FontSize.Caption, textAlign: 'center' }}>
        Alerts older than 12 hours are dropped.
      </Text>
    </ScrollScreen>
  );
}
