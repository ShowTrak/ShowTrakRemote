// Which tabs an entity's screen has.
//
// The same set, in the same order, as the ShowTrak desktop's view modal shows on
// a remote surface (ShowTrakServer's src/UI/js/app/lib/client-info-tabs.ts,
// `ClientInfoTabsFor(kind, 'web')`), so an operator who knows where something is
// on the desk finds it in the same place here. A client's Actions tab is
// desktop-only there (its update and FOG actions are not exposed remotely), so
// it is absent here too.
//
// Pure and free of React, so the whole matrix can be tested directly.

import type { ClientView } from '@showtrak/server-sdk';

export type EntityTabKey =
  | 'status'
  | 'info'
  | 'variables'
  | 'wol'
  | 'usb'
  | 'storage'
  | 'video'
  | 'audio'
  | 'network'
  | 'apps'
  | 'usage'
  | 'power'
  | 'actions'
  | 'checks'
  | 'controls'
  | 'content'
  | 'screen'
  | 'battery'
  | 'misc'
  | 'settings'
  | 'logs';

export type EntityKind = 'client' | 'integrated' | 'target' | 'dummy' | 'freekiosk';

export interface EntityTab {
  key: EntityTabKey;
  title: string;
}

const STATUS: EntityTab = { key: 'status', title: 'Status' };
const INFO: EntityTab = { key: 'info', title: 'Info' };
const WOL: EntityTab = { key: 'wol', title: 'Wake on LAN' };
const SETTINGS: EntityTab = { key: 'settings', title: 'Settings' };
const LOGS: EntityTab = { key: 'logs', title: 'Logs' };

const TABS: Readonly<Record<EntityKind, readonly EntityTab[]>> = {
  client: [
    STATUS,
    INFO,
    { key: 'variables', title: 'Variables' },
    WOL,
    { key: 'usb', title: 'USB Devices' },
    { key: 'storage', title: 'Storage Devices' },
    { key: 'video', title: 'Video' },
    { key: 'audio', title: 'Audio' },
    { key: 'network', title: 'Network' },
    { key: 'apps', title: 'Applications' },
    { key: 'usage', title: 'Usage' },
    { key: 'power', title: 'Power & Thermal' },
    LOGS,
  ],
  integrated: [STATUS, INFO, WOL, LOGS],
  target: [
    STATUS,
    { key: 'actions', title: 'Actions' },
    { key: 'checks', title: 'Checks' },
    SETTINGS,
    LOGS,
  ],
  dummy: [STATUS, SETTINGS, LOGS],
  freekiosk: [
    STATUS,
    { key: 'controls', title: 'Controls' },
    { key: 'content', title: 'Content' },
    { key: 'screen', title: 'Screen' },
    { key: 'battery', title: 'Battery' },
    { key: 'network', title: 'Network' },
    { key: 'misc', title: 'Misc' },
    SETTINGS,
    LOGS,
  ],
};

/** What kind of entity this is, as the desktop's view modal decides it. */
export function EntityKindOf(entity: Pick<ClientView, 'Type' | 'Integrated'>): EntityKind {
  switch (String(entity.Type)) {
    case 'monitor':
      return 'target';
    case 'dummy':
      return 'dummy';
    case 'freekiosk':
      return 'freekiosk';
    default:
      // Integrated (SDK) clients report none of the hardware or OS inventories.
      return entity.Integrated ? 'integrated' : 'client';
  }
}

export function TabsFor(kind: EntityKind): readonly EntityTab[] {
  return TABS[kind];
}

/**
 * The tab to show: the one asked for when this kind has it, otherwise Status.
 * A tab that stops being available while selected (an entity's kind cannot
 * change, but a stale deep link can name anything) falls back rather than
 * leaving an empty screen.
 */
export function ResolveTab(kind: EntityKind, wanted: string | null | undefined): EntityTabKey {
  const Tabs = TABS[kind];
  return Tabs.find((Tab) => Tab.key === wanted)?.key ?? 'status';
}
