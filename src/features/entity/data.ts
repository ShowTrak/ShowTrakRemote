// Loading what an entity's tabs show.
//
// Each tab declares what it reads, and only that is fetched: the Status tab of
// a client needs nine history readers, its Info tab needs one record, and
// fetching all of it for every tab over venue Wi-Fi is a visibly slower screen.
//
// Reads are re-run when the screen comes into focus, when the entity's pushed
// state changes (a push is the server saying something moved), and on a timer
// while the entity is up — the desktop's modal polls too. Demo mode has none of
// these readers; a loader that finds its reader missing answers `unavailable`
// rather than throwing, and the tab says so.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { RpcResult } from '@showtrak/server-sdk';

import type { Controller } from '../../lib/demo';
import { Session } from '../../state/session';

export interface Loaded<T> {
  data: T | null;
  loading: boolean;
  /** No reader for this on the current session (demo mode), or the read was refused. */
  unavailable: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/** The value of an rpc read, or null when it failed. */
export function Value<T>(result: RpcResult<T> | undefined): T | null {
  return result && result.ok ? (result.result ?? null) : null;
}

/** Thrown inside a loader when the session has no reader for what it needs. */
export class Unavailable extends Error {}

/** Call a reader that may not exist on this session. */
export function Need<T>(reader: T | undefined): T {
  if (!reader) throw new Unavailable('Not available');
  return reader;
}

const REFRESH_MS = 15_000;

/**
 * Load something for a tab.
 *
 * `load` receives the controller and returns the tab's data. `key` re-runs it
 * when it changes (the entity, the tab, a pushed revision); `live` keeps it
 * polling while true.
 */
export function useEntityLoad<T>(
  load: (controller: Controller) => Promise<T>,
  key: string,
  live: boolean
): Loaded<T> {
  const [Data, SetData] = useState<T | null>(null);
  const [Loading, SetLoading] = useState(true);
  const [Unavail, SetUnavail] = useState(false);
  const [Error_, SetError] = useState<string | null>(null);
  const LoadRef = useRef(load);
  LoadRef.current = load;
  // A slow read must not overwrite a newer one that finished first.
  const Generation = useRef(0);

  const Refresh = useCallback(async () => {
    const Controller = Session.getController();
    const Mine = ++Generation.current;
    if (!Controller) {
      SetUnavail(true);
      SetLoading(false);
      return;
    }
    try {
      const Result = await LoadRef.current(Controller);
      if (Mine !== Generation.current) return;
      SetData(Result);
      SetUnavail(false);
      SetError(null);
    } catch (Caught) {
      if (Mine !== Generation.current) return;
      if (Caught instanceof Unavailable) SetUnavail(true);
      else SetError(String((Caught as Error)?.message || Caught));
    } finally {
      if (Mine === Generation.current) SetLoading(false);
    }
  }, []);

  // A different entity or tab starts from nothing rather than flashing the
  // previous one's data.
  useEffect(() => {
    SetData(null);
    SetLoading(true);
    SetUnavail(false);
    SetError(null);
  }, [key.split('#')[0]]);

  useFocusEffect(
    useCallback(() => {
      void Refresh();
    }, [Refresh, key])
  );

  useEffect(() => {
    if (!live) return;
    const Timer = setInterval(() => void Refresh(), REFRESH_MS);
    return () => clearInterval(Timer);
  }, [live, Refresh]);

  return { data: Data, loading: Loading, unavailable: Unavail, error: Error_, refresh: Refresh };
}
