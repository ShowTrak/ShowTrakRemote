// The entity tabs' wording and state rules. Each is the desk's rule, so these
// pin the desk's strings: a value that reads differently on the phone is a
// value the operator has to translate.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AlarmedClientTabs,
  AuditChangeText,
  BuildActionPanels,
  CollectorStateOf,
  DescribeActionResult,
  DescribeExpected,
  DescribeUsbLocation,
  FormatDuration,
  FormatInterval,
  FormatMetricValue,
  FormatMonitorStatus,
  FormatStorageBytes,
  IsVersionAtLeast,
  KioskSectionMonitored,
  LiveStatusText,
  MergeAuditEntries,
  NetworkHomeFamily,
  ResourceAlarmText,
  TargetLiveStatus,
  UsbBadge,
} from '../../dist-test/entity-format.js';
import {
  BuildMetricBuckets,
  BuildStatusBlocks,
  ExpandMetricSamples,
  MergeBlocks,
} from '../../dist-test/timeline.js';

const NOW = 1_800_000_000_000;

test('monitor status words: DNS and TLS faults are not a dead box', () => {
  assert.equal(FormatMonitorStatus(null), 'Offline');
  assert.equal(FormatMonitorStatus('connect ECONNREFUSED 10.0.0.1:80'), 'Offline');
  assert.equal(FormatMonitorStatus('getaddrinfo ENOTFOUND host'), 'DNS Error');
  assert.equal(FormatMonitorStatus('self signed certificate'), 'TLS Error');
  assert.equal(FormatMonitorStatus('Unexpected HTTP 503 response'), 'HTTP 503');
  assert.equal(FormatMonitorStatus('Wrong password'), 'Wrong password');
});

test('live status text carries latency or the reason', () => {
  assert.equal(LiveStatusText('ONLINE', 12.4), 'Online · 12ms');
  assert.equal(LiveStatusText('ONLINE', 0.3), 'Online · <1ms');
  assert.equal(LiveStatusText('ONLINE', null), 'Online');
  assert.equal(LiveStatusText('DEGRADED', null, 'Slow'), 'Degraded · Slow');
  assert.equal(LiveStatusText('UNAVAILABLE'), 'No checks configured');
  assert.equal(LiveStatusText('IDLE'), 'Idle');
});

test('a target awaiting its first check reads Checking', () => {
  const Target = { CheckCount: 1, LastChecked: null, Online: false, Checks: [{}] };
  assert.deepEqual(TargetLiveStatus(Target), { state: 'IDLE', text: 'Checking' });
  assert.equal(
    TargetLiveStatus({ CheckCount: 0, Online: false, Checks: [] }).text,
    'No checks configured'
  );
});

test('durations, intervals and sizes', () => {
  assert.equal(FormatInterval(30_000), '30s');
  assert.equal(FormatInterval(120_000), '2m');
  assert.equal(FormatInterval(150_000), '2m 30s');
  assert.equal(FormatDuration(3 * 86_400 + 4 * 3600), '3d 4h');
  assert.equal(FormatDuration(65), '1m 5s');
  // Rounded DOWN: 9.96 GB free is not "10 GB".
  assert.equal(FormatStorageBytes(9.96 * 1024 ** 3), '9.9 GB');
  assert.equal(FormatStorageBytes(184.7 * 1024 ** 3), '184 GB');
});

test('a degraded client marks Status and the tab its warning belongs to', () => {
  const Tabs = AlarmedClientTabs({
    Degraded: true,
    DegradedWarnings: ['Low Disk Space', 'Something New'],
  });
  assert.deepEqual([...Tabs].sort(), ['status', 'storage']);
  assert.equal(
    AlarmedClientTabs({ Degraded: false, DegradedWarnings: ['Low Disk Space'] }).size,
    0
  );
});

test('USB location and badge', () => {
  assert.equal(DescribeUsbLocation('1-1.2'), 'Bus 1 · Port 1.2');
  assert.equal(DescribeUsbLocation('garbage'), null);
  assert.equal(UsbBadge({ IsCritical: false }).label, 'Not monitored');
  assert.equal(UsbBadge({ IsCritical: true, IsConnected: false, Missing: true }).label, 'Missing');
  assert.equal(
    UsbBadge({ IsCritical: true, Issues: [{ Kind: 'missing', Message: '' }] }).label,
    'Short'
  );
  assert.equal(UsbBadge({ IsCritical: true, Issues: [] }).label, 'Monitored');
});

test('collector state: old clients are told to update, offline ones to wait', () => {
  assert.equal(IsVersionAtLeast('v3.28.2', [3, 28, 0]), true);
  assert.equal(IsVersionAtLeast('3.21.9', [3, 22, 0]), false);
  assert.equal(IsVersionAtLeast('', [1, 0, 0]), false);
  const Snap = { SampledAt: 1, Status: { State: 'ok' } };
  assert.equal(CollectorStateOf({ Version: '3.1.0', Online: true }, Snap, [3, 22, 0]), 'outdated');
  assert.equal(CollectorStateOf({ Version: '3.30.0', Online: false }, Snap, [3, 22, 0]), 'offline');
  assert.equal(CollectorStateOf({ Version: '3.30.0', Online: true }, null, [3, 22, 0]), 'waiting');
  assert.equal(CollectorStateOf({ Version: '3.30.0', Online: true }, Snap, [3, 22, 0]), 'ok');
});

test('a network interface sits under its guarded family, else the one it has', () => {
  assert.equal(NetworkHomeFamily({ Critical: { Family: 'IPv6' }, Addresses: [] }), 'IPv6');
  assert.equal(NetworkHomeFamily({ Critical: { Address: '10.0.0.5' }, Addresses: [] }), 'IPv4');
  assert.equal(
    NetworkHomeFamily({ Critical: null, Addresses: [{ family: 6, address: 'fe80::1' }] }),
    'IPv6'
  );
});

test('resource alarms are worded as the desk words them', () => {
  assert.equal(
    ResourceAlarmText({ Key: 'cpu', Value: 97, Threshold: 90, Since: NOW - 250_000 }, NOW),
    'High CPU usage - 97% (limit 90%) for 4m 10s'
  );
  assert.equal(
    ResourceAlarmText({ Key: 'power', Value: null, Threshold: null, Since: 0 }, NOW),
    'Running on battery'
  );
});

test('monitor actions block when every check of the type is offline', () => {
  const Methods = [
    {
      ID: 'qlab5',
      Name: 'QLab 5',
      Actions: [
        { ID: 'go', Label: 'GO', Icon: 'play', Group: 'Playback' },
        { ID: 'wake', Label: 'Wake', Icon: 'power', Group: 'Power', AllowedWhileOffline: true },
      ],
    },
    { ID: 'ping', Name: 'Ping', Actions: [] },
  ];
  const Check = (id, method, online) => ({
    CheckID: id,
    Method: method,
    LastChecked: 1,
    Online: online,
  });
  const Panels = BuildActionPanels(
    { Checks: [Check(1, 'qlab5', false), Check(2, 'ping', true)] },
    Methods
  );
  assert.equal(Panels.length, 1);
  assert.equal(Panels[0].blocked, 'This check is offline; ShowTrak cannot reach the device');
  assert.match(Panels[0].note, /Wake can still be sent\.$/);
  assert.deepEqual(
    Panels[0].groups.map((Group) => Group.group),
    ['Playback', 'Power']
  );

  const Some = BuildActionPanels(
    { Checks: [Check(1, 'qlab5', false), Check(3, 'qlab5', true)] },
    Methods
  );
  assert.equal(Some[0].blocked, null);
  assert.equal(Some[0].note, '1 of 2 QLab 5 checks is offline and will not respond.');
});

test('action results read as the desk toasts them', () => {
  const Ok = { Total: 1, Succeeded: 1, Failed: 0, Results: [{ Error: null, Detail: 'Started' }] };
  assert.deepEqual(DescribeActionResult('GO', null, Ok), { ok: true, detail: 'Started' });
  const Mixed = { Total: 2, Succeeded: 1, Failed: 1, Results: [{ Error: 'Busy', Detail: null }] };
  assert.deepEqual(DescribeActionResult('GO', null, Mixed), {
    ok: false,
    detail: 'GO: 1/2 - Busy',
  });
  assert.equal(DescribeActionResult('GO', 'Not allowed', null).detail, 'Not allowed');
});

test('kiosk readings and their expected wording', () => {
  assert.equal(FormatMetricValue({ Type: 'number', Unit: '%' }, 50), '50%');
  assert.equal(FormatMetricValue({ Type: 'number', Unit: 'dBm' }, -60), '-60 dBm');
  assert.equal(FormatMetricValue({ Type: 'number', Unit: '°C', Decimals: 1 }, 24.46), '24.5 °C');
  assert.equal(FormatMetricValue({ Type: 'number', Format: 'megabytes' }, 2048), '2.0 GB');
  assert.equal(FormatMetricValue({ Type: 'boolean' }, 'yes'), 'Yes');
  assert.equal(FormatMetricValue({ Type: 'string' }, null), '-');

  const Metric = { Key: 'battery_level', Type: 'number', Unit: '%', Operators: ['below'] };
  const Terminal = { Settings: { A_battery_level_Op: 'below', A_battery_level_V: 20 } };
  assert.equal(DescribeExpected(Terminal, Metric), 'expected at least 20%');

  const Uptime = {
    Key: 'device_uptime',
    Type: 'number',
    Format: 'duration',
    ThresholdUnit: 'days',
    Operators: ['above'],
  };
  assert.equal(
    DescribeExpected({ Settings: { A_device_uptime_V: 1 } }, Uptime),
    'expected at most 1 day'
  );
});

test('a kiosk section follows its switch, its default, and Fixed', () => {
  const Catalog = {
    Groups: [
      { Key: 'Device', DefaultOn: false },
      { Key: 'Poll', DefaultOn: false, Fixed: true },
    ],
  };
  assert.equal(KioskSectionMonitored({ Settings: {} }, Catalog, 'Device'), false);
  assert.equal(
    KioskSectionMonitored({ Settings: { G_Device_On: 'true' } }, Catalog, 'Device'),
    true
  );
  assert.equal(KioskSectionMonitored({ Settings: { G_Poll_On: false } }, Catalog, 'Poll'), true);
});

test('audit entries merge by ID, newest first', () => {
  const Merged = MergeAuditEntries([{ ID: 3 }, { ID: 1 }], [{ ID: 2 }, { ID: 3 }]);
  assert.deepEqual(
    Merged.map((Entry) => Entry.ID),
    [3, 2, 1]
  );
  assert.equal(AuditChangeText({ Field: 'API key', From: null, To: 'Changed' }), 'API key Changed');
  assert.equal(AuditChangeText({ Field: 'Name', From: 'A', To: null }), 'Name A → None');
});

test('a target overall timeline merges its checks minute by minute', () => {
  const At = (minute) => NOW - 3_600_000 + minute * 60_000 + 1000;
  const Up = BuildStatusBlocks([{ ts: At(0), online: true, degraded: false }], NOW);
  const Down = BuildStatusBlocks([{ ts: At(0), online: false, degraded: false }], NOW);
  assert.equal(MergeBlocks([Up, Down], NOW)[0].state, 'DEGRADED');
  assert.equal(MergeBlocks([Down, Down], NOW)[0].state, 'OFFLINE');
  assert.equal(MergeBlocks([Up, Up], NOW)[0].state, 'ONLINE');
  assert.equal(MergeBlocks([Up], NOW)[1].state, 'IDLE');
});

test('a flat reading fills its empty minutes rather than reading as a gap', () => {
  const Start = NOW - 3_600_000;
  const Samples = [{ ts: Start + 1000, ok: true, n: 5, s: null, breach: false }];
  const Expanded = ExpandMetricSamples(Samples, NOW);
  assert.equal(Expanded.length, 60);
  const Buckets = BuildMetricBuckets(Expanded, NOW);
  assert.ok(Buckets.every((Bucket) => Bucket.avg === 5));
});

test('reading buckets average and flag breaches', () => {
  const Start = NOW - 3_600_000;
  const Buckets = BuildMetricBuckets(
    [
      { ts: Start + 1000, ok: true, n: 10, breach: false },
      { ts: Start + 2000, ok: true, n: 30, breach: true },
      { ts: Start + 3000, ok: false, n: null, breach: false },
    ],
    NOW
  );
  assert.equal(Buckets[0].avg, 20);
  assert.equal(Buckets[0].min, 10);
  assert.equal(Buckets[0].max, 30);
  assert.equal(Buckets[0].breach, true);
  assert.equal(Buckets[1].avg, null);
});
