// What the alert-rule screens need from the server besides the rules: the
// trigger and action-type catalogs, the custom audio assets, and FreeKiosk's
// metric list (for the metric-alarm filter).
//
// Read on mount rather than kept in the session: they change only when the
// server is upgraded or an asset is imported, and only these screens use them.
// The rules themselves are live (useAlertRules); this is the vocabulary.

import { useCallback, useEffect, useState } from 'react';

import {
  ParseActionTypes,
  ParseAudioAssets,
  ParseTriggers,
  type AlertActionType,
  type AlertTrigger,
  type AudioAsset,
} from '../lib/alert-rules';
import { Session } from './session';

/** A FreeKiosk reading a metric alarm can fire on. */
export interface AlarmMetric {
  Key: string;
  Label: string;
  Section: string;
}

export interface AlertCatalog {
  Triggers: AlertTrigger[];
  ActionTypes: AlertActionType[];
  Assets: AudioAsset[];
  Metrics: AlarmMetric[];
  /** False until the catalogs have answered (or failed). */
  Loaded: boolean;
  /** Set when the trigger or action catalog could not be read. */
  Problem: string | null;
  Reload: () => void;
}

async function Read(Channel: string): Promise<unknown> {
  const Pending = Session.getController()?.rpc?.(Channel, []);
  if (!Pending) return undefined;
  const Result = await Pending;
  return Result.ok ? Result.result : undefined;
}

function ParseMetrics(Raw: unknown): AlarmMetric[] {
  const List =
    Raw && typeof Raw === 'object' && Array.isArray((Raw as { Metrics?: unknown }).Metrics)
      ? ((Raw as { Metrics: unknown[] }).Metrics as Record<string, unknown>[])
      : [];
  return List.filter(
    (Metric) =>
      Metric &&
      typeof Metric.Key === 'string' &&
      Array.isArray(Metric.Operators) &&
      Metric.Operators.length
  ).map((Metric) => ({
    Key: String(Metric.Key),
    Label: String(Metric.Label ?? Metric.Key),
    Section: String(Metric.Section ?? ''),
  }));
}

export function useAlertCatalog(): AlertCatalog {
  const [Triggers, SetTriggers] = useState<AlertTrigger[]>([]);
  const [ActionTypes, SetActionTypes] = useState<AlertActionType[]>([]);
  const [Assets, SetAssets] = useState<AudioAsset[]>([]);
  const [Metrics, SetMetrics] = useState<AlarmMetric[]>([]);
  const [Loaded, SetLoaded] = useState(false);
  const [Problem, SetProblem] = useState<string | null>(null);
  const [Revision, SetRevision] = useState(0);

  useEffect(() => {
    let Live = true;
    void Promise.all([
      Read('GetAlertTriggers'),
      Read('GetAlertActionTypes'),
      Read('Audio:GetAll'),
      Read('FreeKiosk:GetMetrics'),
    ]).then(([RawTriggers, RawTypes, RawAssets, RawMetrics]) => {
      if (!Live) return;
      const NextTriggers = ParseTriggers(RawTriggers);
      const NextTypes = ParseActionTypes(RawTypes);
      SetTriggers(NextTriggers);
      SetActionTypes(NextTypes);
      SetAssets(ParseAudioAssets(RawAssets));
      SetMetrics(ParseMetrics(RawMetrics));
      SetProblem(
        NextTriggers.length && NextTypes.length
          ? null
          : 'Could not read the server’s triggers and actions.'
      );
      SetLoaded(true);
    });
    return () => {
      Live = false;
    };
  }, [Revision]);

  const Reload = useCallback(() => SetRevision((N) => N + 1), []);
  return { Triggers, ActionTypes, Assets, Metrics, Loaded, Problem, Reload };
}
