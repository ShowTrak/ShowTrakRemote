// Alert rules: the desk's Alert Manager list.
//
// Every rule with its on/off switch and the desk's one-line summary ("When FOH
// is offline, play an alert sound."). Tapping a rule opens its editor
// (alert-rule/[id]); New rule opens a blank one (alert-rule/new).
//
// The list is live: the server pushes the full rule list on every change, from
// any surface, so nothing here re-reads after a save. The switch is the one
// edit made in place, through SetAlertRuleEnabled, so flipping a rule never
// touches its triggers, actions or config.
//
// Reading is open to every session; switching and editing need Edit mode and
// the alert-management permission, handled the app's usual way (EditGate: a
// mode block offers the switch, a permission block says who can grant it).
//
// Rules carry no severity of their own: what an alert says and how loud it is
// comes from the trigger that fired and the actions the rule runs.

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { IsAudioActionMissing, RuleSentence, TriggerNames } from '../../src/lib/alert-rules';
import { NormalizeScope, SummarizeScope } from '../../src/lib/scope-model';
import { useAlertCatalog } from '../../src/state/alert-catalog';
import { useAlertRules, useAlertsEnabled } from '../../src/state/hooks';
import { Change } from '../../src/state/session';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconDisc,
  ListCard,
  ListRow,
  Muted,
  RunReported,
  ScrollScreen,
  SectionTitle,
  Toggle,
} from '../../src/ui/components';
import { EditGate, useEditing } from '../../src/ui/form';
import { useScopeModel } from '../../src/ui/scope-picker';
import { Spacing, useTheme } from '../../src/ui/theme';

export default function AlertRulesScreen() {
  const T = useTheme();
  const Rules = useAlertRules();
  const Catalog = useAlertCatalog();
  const Editing = useEditing('alertManagement');
  const AlertsEnabled = useAlertsEnabled();
  // Checks too, so a rule watching one check is summarised by its name.
  const Model = useScopeModel({ allowChecks: true });

  const SetEnabled = (RuleID: number, On: boolean) =>
    void RunReported(() => Change((C) => C.rpc?.('SetAlertRuleEnabled', [RuleID, On])));

  return (
    <ScrollScreen>
      {!AlertsEnabled ? (
        <Card>
          <Muted>
            Alert actions are switched off on the Show tab, so no rule’s actions fire until they are
            back on.
          </Muted>
        </Card>
      ) : null}

      <SectionTitle>{`Rules · ${Rules.length}`}</SectionTitle>
      {Rules.length ? (
        <ListCard>
          {Rules.map((Rule, Index) => {
            const Scope = NormalizeScope(Rule.Scope);
            const Subject = Scope.Workspace
              ? 'anything'
              : SummarizeScope(Scope, Model, 'nothing (no targets chosen)');
            const Missing = (Rule.Actions || []).some((Action) =>
              IsAudioActionMissing(
                { Type: Action.Type, Settings: Action.Settings || {} },
                Catalog.Assets
              )
            );
            return (
              <ListRow
                key={Rule.RuleID}
                title={Rule.Title || `Rule ${Rule.RuleID}`}
                subtitle={
                  Catalog.Loaded
                    ? RuleSentence(Rule, Subject, Catalog.Triggers, Catalog.ActionTypes)
                    : TriggerNames(Rule.TriggerTypes || [], Catalog.Triggers)
                }
                left={
                  <IconDisc
                    name={Rule.Enabled ? 'bell-ring-outline' : 'bell-off-outline'}
                    colour={Rule.Enabled ? T.Accent : T.TextFaint}
                  />
                }
                right={
                  <View style={Styles.Right}>
                    {Missing && Catalog.Loaded ? (
                      <Badge color={T.Warning}>Audio missing</Badge>
                    ) : null}
                    <Toggle
                      value={!!Rule.Enabled}
                      onValueChange={(On) => SetEnabled(Rule.RuleID, On)}
                      disabled={!Editing.allowed}
                      trackColor={{ true: T.Accent, false: T.Track }}
                      accessibilityLabel={`${Rule.Title || 'Rule'} enabled`}
                    />
                  </View>
                }
                onPress={() => router.push(`/alert-rule/${Rule.RuleID}`)}
                // The switch is inside the row, which a screen reader reads as
                // one control: say the state, and offer the flip as an action.
                accessibilityLabel={`${Rule.Title || `Rule ${Rule.RuleID}`}, ${
                  Rule.Enabled ? 'on' : 'off'
                }`}
                accessibilityActions={
                  Editing.allowed
                    ? [
                        {
                          label: Rule.Enabled ? 'Switch off' : 'Switch on',
                          onAction: () => SetEnabled(Rule.RuleID, !Rule.Enabled),
                        },
                      ]
                    : undefined
                }
                last={Index === Rules.length - 1}
              />
            );
          })}
        </ListCard>
      ) : (
        <EmptyState
          icon="bell-plus-outline"
          title="No alert rules yet"
          body="A rule watches some machines for something to happen, then notifies people: a sound, a ShowTrak alert, a webhook or an OSC message."
        />
      )}

      <EditGate {...Editing} what="alert rules">
        <Button
          label="New rule"
          tone="primary"
          icon="plus"
          onPress={() => router.push('/alert-rule/new')}
        />
      </EditGate>
    </ScrollScreen>
  );
}

const Styles = StyleSheet.create({
  Right: { flexDirection: 'row', alignItems: 'center', gap: Spacing.Small },
});
