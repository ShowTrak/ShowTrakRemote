// One alert rule: the desk's alert-rule editor. `new` creates one.
//
// Edited as a DRAFT and saved with one button, like a tag: a rule is a title,
// a scope, triggers, their config and a list of actions, and they belong
// together - a half-saved rule (new triggers, old actions) can fire on the
// wrong thing. The desk autosaves on Back instead; here leaving without Save
// discards, and Revert is there to start again.
//
// A save sends EVERY field as the draft holds it (UpdateAlertRule replaces the
// keys it is given). That is the point of the draft: the desk always sends
// Enabled:true and TriggerConfig:{}, so saving a disabled rule there turns it
// back on and drops its filters. Here a disabled rule stays disabled, and a
// config key this app has no control for is sent back unchanged.
//
// The form is drawn from the server's catalogs (GetAlertTriggers,
// GetAlertActionTypes), so a new trigger or action type needs no app change;
// see src/ui/alert-rule-fields.tsx and src/lib/alert-rules.ts.

import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import type { AlertRuleView } from '@showtrak/server-sdk';

import {
  ActionTypeByID,
  DraftOfRule,
  DraftProblems,
  DraftsEqual,
  NewAction,
  NewRuleDraft,
  RulePayload,
  RuleSentence,
  TITLE_MAX,
  type AlertRuleDraft,
} from '../../../src/lib/alert-rules';
import { IsScopeEmpty, SummarizeScope } from '../../../src/lib/scope-model';
import { useAlertCatalog, type AlertCatalog } from '../../../src/state/alert-catalog';
import { useAlertRules } from '../../../src/state/hooks';
import { Change } from '../../../src/state/session';
import {
  Button,
  Card,
  Confirm,
  EmptyState,
  Muted,
  ScrollScreen,
  SectionTitle,
  TextField,
} from '../../../src/ui/components';
import {
  ActionFields,
  TriggerConfigFields,
  TriggerPickerField,
} from '../../../src/ui/alert-rule-fields';
import { EditGate, Field, SwitchRow, useEditing } from '../../../src/ui/form';
import { ScopeField, useScopeModel } from '../../../src/ui/scope-picker';
import { FontSize, Radius, Spacing, useTheme } from '../../../src/ui/theme';

export default function AlertRuleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const IsNew = id === 'new';
  const Rules = useAlertRules();
  const Rule = IsNew ? undefined : Rules.find((Entry) => Entry.RuleID === Number(id));
  const Catalog = useAlertCatalog();
  const Editing = useEditing('alertManagement');
  const Model = useScopeModel({ allowChecks: true });
  const Title = IsNew ? 'New alert rule' : Rule?.Title || 'Alert rule';

  if (!IsNew && !Rule) {
    return (
      <ScrollScreen>
        <Stack.Screen options={{ title: 'Alert rule' }} />
        <EmptyState
          icon="bell-off-outline"
          title="Rule not found"
          body="It may have been deleted at the desk."
        />
      </ScrollScreen>
    );
  }

  return (
    <ScrollScreen>
      <Stack.Screen options={{ title: Title }} />
      {Rule && Catalog.Loaded ? (
        <Card>
          <Muted>
            {RuleSentence(
              Rule,
              Rule.Scope?.Workspace
                ? 'anything'
                : SummarizeScope(Rule.Scope, Model, 'nothing (no targets chosen)'),
              Catalog.Triggers,
              Catalog.ActionTypes
            )}
          </Muted>
          {!Rule.Enabled ? <Muted>Switched off: it is kept, but never fires.</Muted> : null}
        </Card>
      ) : null}
      <EditGate {...Editing} what="alert rules">
        {!Catalog.Loaded ? (
          <Card>
            <Muted>Reading the server’s triggers and actions…</Muted>
          </Card>
        ) : Catalog.Problem ? (
          <Card>
            <Muted>{Catalog.Problem}</Muted>
            <Button label="Try again" icon="refresh" onPress={Catalog.Reload} />
          </Card>
        ) : (
          // Keyed by rule so moving to another rule (or from `new` to the
          // created one) starts a fresh draft.
          <RuleEditor key={id} rule={Rule} catalog={Catalog} />
        )}
      </EditGate>
    </ScrollScreen>
  );
}

function RuleEditor({ rule, catalog }: { rule: AlertRuleView | undefined; catalog: AlertCatalog }) {
  const T = useTheme();
  const Saved = useMemo(
    () => (rule ? DraftOfRule(rule, catalog.Triggers) : NewRuleDraft(catalog.Triggers)),
    [rule, catalog.Triggers]
  );
  const [Value, SetValue] = useState<AlertRuleDraft>(Saved);
  const [Issue, SetIssue] = useState<string | null>(null);
  // Pushes for the same rule must not wipe an edit in progress: the draft only
  // follows a newly stored version while it has nothing unsaved against the old.
  const Previous = useRef(Saved);
  useEffect(() => {
    const Before = Previous.current;
    Previous.current = Saved;
    SetValue((Current) => (DraftsEqual(Current, Before) ? Saved : Current));
  }, [Saved]);

  const Dirty = !rule || !DraftsEqual(Value, Saved);
  const Problems = DraftProblems(Value);
  const Patch = (Changes: Partial<AlertRuleDraft>) => SetValue((Prev) => ({ ...Prev, ...Changes }));
  const SetAction = (Index: number, Next: AlertRuleDraft['Actions'][number]) =>
    SetValue((Prev) => ({
      ...Prev,
      Actions: Prev.Actions.map((Action, At) => (At === Index ? Next : Action)),
    }));

  const Save = async () => {
    SetIssue(null);
    const Payload = RulePayload(Value);
    if (!rule) {
      const Result = await Change<{ RuleID?: number }>((C) =>
        C.rpc?.('CreateAlertRule', [Payload])
      );
      if (!Result.ok) {
        SetIssue(Result.detail);
        return Result;
      }
      const Created = Result.data?.RuleID;
      if (Created) router.replace(`/alert-rule/${Created}`);
      else if (router.canGoBack()) router.back();
      return { ok: true, detail: 'Created' };
    }
    const Result = await Change((C) => C.rpc?.('UpdateAlertRule', [rule.RuleID, Payload]));
    if (!Result.ok) SetIssue(Result.detail);
    return Result;
  };

  return (
    <>
      <Card>
        <Field label="Name">
          <TextField
            value={Value.Title}
            onChangeText={(Title) => Patch({ Title })}
            maxLength={TITLE_MAX}
            placeholder="FOH machines down"
            accessibilityLabel="Rule name"
          />
        </Field>
        <SwitchRow
          label="Enabled"
          hint={Value.Enabled ? null : 'Off: the rule is kept but never fires.'}
          value={Value.Enabled}
          onChange={(Enabled) => Patch({ Enabled })}
        />
        <ScopeField
          label="Watches"
          title="What the rule watches"
          hint={
            IsScopeEmpty(Value.Scope)
              ? 'Nothing chosen: the rule never fires.'
              : 'Tags and groups follow their members as they change.'
          }
          placeholder="Nothing chosen"
          value={Value.Scope}
          onChange={(Scope) => Patch({ Scope })}
          allowChecks
        />
        <TriggerPickerField
          value={Value.TriggerTypes}
          catalog={catalog.Triggers}
          onChange={(TriggerTypes) => Patch({ TriggerTypes })}
        />
        <TriggerConfigFields
          triggers={Value.TriggerTypes}
          config={Value.TriggerConfig}
          metrics={catalog.Metrics}
          onChange={(TriggerConfig) => Patch({ TriggerConfig })}
        />
      </Card>

      <SectionTitle>{`Actions · ${Value.Actions.length}`}</SectionTitle>
      <Card>
        {Value.Actions.length ? null : <Muted>No actions yet: the rule would do nothing.</Muted>}
        {Value.Actions.map((Action, Index) => (
          <ActionFields
            // Index plus type: removing one re-keys the rest, resetting typed numbers.
            key={`${Index}:${Action.Type}:${Value.Actions.length}`}
            index={Index}
            action={Action}
            types={catalog.ActionTypes}
            assets={catalog.Assets}
            onChange={(Next) => SetAction(Index, Next)}
            onRemove={() =>
              Confirm(
                {
                  title: 'Remove this action?',
                  message: 'It goes when you save the rule.',
                  confirmLabel: 'Remove',
                },
                () =>
                  SetValue((Prev) => ({
                    ...Prev,
                    Actions: Prev.Actions.filter((_, At) => At !== Index),
                  })),
                true
              )
            }
          />
        ))}
        <Button
          label="Add action"
          icon="plus"
          onPress={() =>
            Patch({
              Actions: [
                ...Value.Actions,
                NewAction(
                  ActionTypeByID(catalog.ActionTypes, 'showtrak-alert') || catalog.ActionTypes[0]
                ),
              ],
            })
          }
        />
      </Card>

      {Dirty && (Problems.length || Issue) ? (
        <View style={[Styles.Issues, { borderColor: Issue ? T.Danger : T.Warning }]}>
          {Issue ? <Text style={[Styles.Issue, { color: T.Danger }]}>{Issue}</Text> : null}
          {Problems.map((Problem) => (
            <Text key={Problem} style={[Styles.Issue, { color: T.Warning }]}>
              {Problem}
            </Text>
          ))}
        </View>
      ) : null}

      <View style={Styles.Actions}>
        <Button
          label="Revert"
          disabled={!rule || !Dirty}
          onPress={() => {
            SetValue(Saved);
            SetIssue(null);
          }}
          style={Styles.Action}
        />
        <Button
          label={rule ? 'Save' : 'Create rule'}
          tone="primary"
          disabled={!Dirty || Problems.length > 0}
          onPress={Save}
          style={Styles.Action}
        />
      </View>

      {rule ? (
        <Button
          label="Delete rule"
          tone="danger"
          icon="trash-can-outline"
          confirm={{
            title: `Delete ${rule.Title || 'this rule'}?`,
            message: 'It stops firing for everyone, including the desk. This cannot be undone.',
            confirmLabel: 'Delete',
          }}
          onPress={async () => {
            const Result = await Change((C) => C.rpc?.('DeleteAlertRule', [rule.RuleID]));
            if (Result.ok && router.canGoBack()) router.back();
            return Result;
          }}
        />
      ) : null}
    </>
  );
}

const Styles = StyleSheet.create({
  Issues: {
    borderWidth: 1,
    borderRadius: Radius.Medium,
    padding: Spacing.Medium,
    gap: Spacing.Tight,
  },
  Issue: { fontSize: FontSize.Small },
  Actions: { flexDirection: 'row', gap: Spacing.Small },
  Action: { flex: 1 },
});
