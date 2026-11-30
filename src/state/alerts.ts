// ShowTrak alerts raised while this device is connected.
//
// The desk shows each alert as a toast and keeps it in a tray until dismissed;
// the app does the same. The tray is local to this device - dismissing here
// clears nothing at the desk, as dismissing in one browser clears nothing in
// another. Alerts older than twelve hours are dropped, as the desk drops them.

import { useSyncExternalStore } from 'react';
import type { ShowTrakAlert } from '@showtrak/server-sdk';

export interface TrayAlert extends ShowTrakAlert {
  /** Local identity, for dismissing one. */
  Key: number;
  /** When this device received it, in ms. */
  ReceivedAt: number;
}

const MAX_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_ALERTS = 200;
/** How long the newest alert shows as a toast. */
export const TOAST_MS = 6_000;

let NextKey = 1;
let Tray: TrayAlert[] = [];
/** The alert showing as a toast, if any. */
let Toast: TrayAlert | null = null;
let ToastTimer: ReturnType<typeof setTimeout> | null = null;

const Listeners = new Set<() => void>();
function Emit(): void {
  for (const Listener of Listeners) {
    try {
      Listener();
    } catch {
      /* intentional: one bad subscriber must not stop the rest */
    }
  }
}

function Prune(now: number): void {
  const Kept = Tray.filter((Alert) => now - Alert.ReceivedAt < MAX_AGE_MS).slice(0, MAX_ALERTS);
  if (Kept.length !== Tray.length) Tray = Kept;
}

export const Alerts = {
  subscribe(listener: () => void): () => void {
    Listeners.add(listener);
    return () => Listeners.delete(listener);
  },
  getTray(): TrayAlert[] {
    return Tray;
  },
  getToast(): TrayAlert | null {
    return Toast;
  },

  push(alert: ShowTrakAlert, now: number = Date.now()): TrayAlert {
    const Entry: TrayAlert = {
      Title: String(alert.Title ?? 'Alert'),
      Message: String(alert.Message ?? ''),
      Severity: alert.Severity ?? 'info',
      TriggerType: alert.TriggerType,
      UUID: alert.UUID ?? null,
      Key: NextKey++,
      ReceivedAt: now,
    };
    Tray = [Entry, ...Tray];
    Prune(now);
    Toast = Entry;
    if (ToastTimer) clearTimeout(ToastTimer);
    ToastTimer = setTimeout(() => {
      ToastTimer = null;
      Toast = null;
      Emit();
    }, TOAST_MS);
    Emit();
    return Entry;
  },

  dismiss(key: number): void {
    Tray = Tray.filter((Alert) => Alert.Key !== key);
    if (Toast?.Key === key) Alerts.hideToast();
    Emit();
  },

  dismissAll(): void {
    Tray = [];
    Alerts.hideToast();
    Emit();
  },

  hideToast(): void {
    if (ToastTimer) clearTimeout(ToastTimer);
    ToastTimer = null;
    if (Toast) {
      Toast = null;
      Emit();
    }
  },

  /** Drop everything; a new server's alerts are not this one's. */
  reset(): void {
    Tray = [];
    Alerts.hideToast();
    Emit();
  },
};

export function useAlertTray(): TrayAlert[] {
  return useSyncExternalStore(Alerts.subscribe, Alerts.getTray, Alerts.getTray);
}

export function useAlertToast(): TrayAlert | null {
  return useSyncExternalStore(Alerts.subscribe, Alerts.getToast, Alerts.getToast);
}
