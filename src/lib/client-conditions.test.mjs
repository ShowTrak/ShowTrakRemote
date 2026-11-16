// Watching a client's hardware must send what the desk sends, so a card edited
// on the phone and one edited at the desk leave the server in the same state.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AppConditionCall,
  AppFields,
  AppMonitorCall,
  AudioBoundDefault,
  AudioConditionCall,
  AudioFields,
  CanControlAudio,
  ClampLevel,
  DefaultMinFreeGB,
  DisplayConditionCall,
  DisplayFields,
  IsTicked,
  NetworkConditionCall,
  NetworkDefaults,
  NetworkFields,
  NetworkMonitorCall,
  ParseIP,
  StorageConditionCall,
  StorageFields,
  SubnetHostRange,
  SystemConditionCall,
  SystemFields,
  SystemMonitorCall,
  ToggleField,
  UsbConditionCall,
  UsbFields,
  UsbMonitorCall,
} from '../../dist-test/client-conditions.js';

test('toggling: booleans flip, limits take their default and clear to empty', () => {
  const Fields = { A: false, B: '', C: '42' };
  assert.equal(ToggleField(Fields, 'A').A, true);
  assert.equal(ToggleField(Fields, 'B', '90').B, '90');
  assert.equal(ToggleField(Fields, 'C', '90').C, '');
  assert.equal(IsTicked({ X: ' ' }, 'X'), false);
  assert.equal(IsTicked({ X: '5' }, 'X'), true);
});

test('USB: guarded by serial when it has one, by name otherwise', () => {
  const Serial = { SerialNumber: ' abc ', ManufacturerName: 'Acme', ProductName: 'Pad' };
  assert.deepEqual(UsbMonitorCall(Serial, true), {
    channel: 'MarkClientUSBDeviceCritical',
    args: [{ SerialNumber: 'abc' }],
  });
  assert.deepEqual(UsbMonitorCall(Serial, false), {
    channel: 'RemoveClientUSBDeviceCritical',
    args: ['abc'],
  });
  const Named = { SerialNumber: '', ManufacturerName: null, ProductName: 'Hub' };
  assert.deepEqual(UsbMonitorCall(Named, false), {
    channel: 'RemoveClientUSBNameCritical',
    args: [{ ManufacturerName: null, ProductName: 'Hub' }],
  });
});

test('USB: the device-error tick only travels where the client can read it', () => {
  const Device = {
    SerialNumber: 'S1',
    Critical: { Location: 'Bus 1', FirmwareVersion: null, RequireNoError: true },
  };
  assert.deepEqual(UsbFields(Device, false), { CheckLocation: true, CheckFirmware: false });
  const Fields = UsbFields(Device, true);
  assert.equal(Fields.RequireNoError, true);
  assert.deepEqual(UsbConditionCall(Device, ToggleField(Fields, 'CheckFirmware')).args[0], {
    SerialNumber: 'S1',
    CheckLocation: true,
    CheckFirmware: true,
    RequireNoError: true,
  });
  assert.deepEqual(UsbConditionCall(Device, UsbFields(Device, false)).args[0], {
    SerialNumber: 'S1',
    CheckLocation: true,
    CheckFirmware: false,
  });
});

test('displays: every tick travels', () => {
  const Display = {
    DisplayID: 'd1',
    Critical: { Width: 1920, RefreshRate: null, RequirePrimary: true },
  };
  const Fields = DisplayFields(Display);
  assert.equal(Fields.CheckResolution, true);
  assert.equal(Fields.CheckRefreshRate, false);
  assert.deepEqual(DisplayConditionCall(Display, ToggleField(Fields, 'CheckRotation')), {
    channel: 'MarkClientDisplayCritical',
    args: [
      {
        DisplayID: 'd1',
        CheckResolution: true,
        CheckRefreshRate: false,
        CheckScale: false,
        CheckRotation: true,
        RequirePrimary: true,
        CheckPosition: false,
      },
    ],
  });
});

test('audio: level bounds start from the current level, and min ≤ max', () => {
  const Endpoint = {
    EndpointID: 'e1',
    Direction: 'output',
    IsConnected: true,
    IsDefault: true,
    Volume: 40,
    Critical: { MinVolume: null, MaxVolume: 80, Channels: 2 },
  };
  const Fields = AudioFields(Endpoint);
  assert.equal(Fields.MaxVolume, '80');
  assert.equal(Fields.CheckChannels, true);
  assert.equal(AudioBoundDefault(Endpoint, 'MinVolume'), '40');
  assert.equal(AudioBoundDefault({ ...Endpoint, Volume: null }, 'MaxVolume'), '100');
  const Ticked = ToggleField(Fields, 'MinVolume', AudioBoundDefault(Endpoint, 'MinVolume'));
  const Result = AudioConditionCall(Endpoint, Ticked);
  assert.deepEqual(Result.call.args[0], {
    EndpointID: 'e1',
    RequireDefault: false,
    RequireUnmuted: false,
    CheckChannels: true,
    CheckSampleRate: false,
    MinVolume: 40,
    MaxVolume: 80,
  });
  assert.ok('error' in AudioConditionCall(Endpoint, { ...Fields, MinVolume: '90' }));
  assert.ok('error' in AudioConditionCall(Endpoint, { ...Fields, MinVolume: '101' }));
});

test('audio: control follows the platform scope (the desk rule)', () => {
  const Caps = { OutputVolume: 'default', OutputMute: 'device', InputVolume: 'none' };
  const Out = { EndpointID: 'o', Direction: 'output', IsConnected: true, IsDefault: false };
  assert.equal(CanControlAudio(Out, Caps, 'Volume'), false);
  assert.equal(CanControlAudio({ ...Out, IsDefault: true }, Caps, 'Volume'), true);
  assert.equal(CanControlAudio(Out, Caps, 'Mute'), true);
  assert.equal(CanControlAudio({ ...Out, IsConnected: false }, Caps, 'Mute'), false);
  assert.equal(CanControlAudio({ ...Out, Direction: 'input' }, Caps, 'Volume'), false);
  assert.equal(CanControlAudio(Out, null, 'Mute'), false);
  assert.equal(ClampLevel(104.6), 100);
  assert.equal(ClampLevel('x'), null);
});

test('network: addresses parse, ranges come from the subnet', () => {
  assert.equal(ParseIP('10.0.0.256'), null);
  assert.equal(ParseIP('10.0.0.5').family, 4);
  assert.equal(ParseIP('fe80::1').family, 6);
  assert.equal(ParseIP('::1').family, 6);
  assert.equal(ParseIP('1:2:3:4:5:6:7:8').family, 6);
  assert.equal(ParseIP('1:2:3'), null);
  assert.deepEqual(SubnetHostRange('10.0.0.5', '255.255.255.0'), ['10.0.0.1', '10.0.0.254']);
  assert.deepEqual(SubnetHostRange('10.0.0.5', '255.255.255.254'), ['10.0.0.5', '10.0.0.5']);
  assert.deepEqual(SubnetHostRange('fd00::5', 'ffff::'), ['fd00::5', 'fd00::5']);
  assert.deepEqual(
    NetworkDefaults({ address: '10.0.10.120', netmask: '255.255.255.0' }, '10.0.10.1'),
    {
      Address: '10.0.10.120',
      Range: ['10.0.10.1', '10.0.10.254'],
      Netmask: '255.255.255.0',
      Gateway: '10.0.10.1',
    }
  );
});

test('network: monitor carries the family; conditions carry every value', () => {
  const Iface = {
    Name: 'en0',
    Critical: { Address: '10.0.0.5', RangeStart: null, RangeEnd: null },
  };
  assert.deepEqual(NetworkMonitorCall(Iface, 'IPv4', true).args[0], {
    Name: 'en0',
    Family: 'IPv4',
  });
  assert.deepEqual(NetworkMonitorCall(Iface, 'IPv4', false).args, ['en0']);
  const Fields = NetworkFields(Iface);
  assert.deepEqual(
    NetworkConditionCall(Iface, { ...Fields, Netmask: '255.255.255.0' }).call.args[0],
    {
      Name: 'en0',
      Address: '10.0.0.5',
      RangeStart: null,
      RangeEnd: null,
      Netmask: '255.255.255.0',
      Gateway: null,
    }
  );
  assert.ok('error' in NetworkConditionCall(Iface, { ...Fields, Address: 'nope' }));
  assert.ok('error' in NetworkConditionCall(Iface, { ...Fields, RangeStart: '10.0.0.1' }));
  assert.ok(
    'error' in
      NetworkConditionCall(Iface, { ...Fields, RangeStart: '10.0.0.9', RangeEnd: '10.0.0.1' })
  );
  assert.ok(
    'error' in
      NetworkConditionCall(Iface, { ...Fields, RangeStart: '10.0.0.1', RangeEnd: 'fd00::1' })
  );
});

test('storage: limits in range, unsupported yes/no conditions left out', () => {
  const Volume = {
    MountPoint: '/',
    TotalBytes: 500 * 1024 ** 3,
    Critical: {
      MinFreePercent: 10,
      MinFreeGB: null,
      RequireWritable: false,
      RequireHealthy: false,
    },
  };
  assert.equal(DefaultMinFreeGB(Volume), '50');
  assert.equal(DefaultMinFreeGB({ MountPoint: '/x', TotalBytes: 16 * 1024 ** 3 }), '1');
  const Fields = StorageFields(Volume, { writable: true, healthy: false });
  assert.deepEqual(Fields, { MinFreePercent: '10', MinFreeGB: '', RequireWritable: false });
  assert.deepEqual(StorageConditionCall(Volume, Fields).call.args[0], {
    MountPoint: '/',
    MinFreePercent: 10,
    MinFreeGB: null,
    RequireWritable: false,
  });
  assert.ok('error' in StorageConditionCall(Volume, { ...Fields, MinFreePercent: '100' }));
  assert.ok('error' in StorageConditionCall(Volume, { ...Fields, MinFreeGB: '1.5' }));
});

test('applications: undetectable conditions are never sent', () => {
  const App = { Name: 'QLab', RequireResponding: undefined, RequireForeground: false };
  assert.deepEqual(AppMonitorCall(App, false), {
    channel: 'RemoveClientApplicationCritical',
    args: ['QLab'],
  });
  assert.deepEqual(AppFields(App, { Responding: true }), { RequireResponding: true });
  assert.deepEqual(AppConditionCall(App, { RequireResponding: false }).args[0], {
    Name: 'QLab',
    RequireResponding: false,
  });
});

test('system checks: per-key fields, sustain time never cleared', () => {
  assert.deepEqual(SystemMonitorCall('cpu', true).args[0], { Key: 'cpu' });
  assert.deepEqual(SystemMonitorCall('cpu', false).args, ['cpu']);
  const Cpu = SystemFields('cpu', { MaxPercent: 90, SustainSeconds: 60 });
  assert.deepEqual(Cpu, { MaxPercent: '90', SustainSeconds: '60' });
  assert.deepEqual(
    SystemConditionCall('cpu', { MaxPercent: '', SustainSeconds: '' }).call.args[0],
    {
      Key: 'cpu',
      MaxPercent: null,
    }
  );
  assert.ok('error' in SystemConditionCall('cpu', { MaxPercent: '101', SustainSeconds: '60' }));
  const Power = SystemFields(
    'power',
    { RequireMains: false, MinBatteryPercent: null, ChargingBelowPercent: null },
    ['MinBatteryPercent']
  );
  assert.deepEqual(Power, { RequireMains: false, ChargingBelowPercent: '' });
  assert.deepEqual(SystemConditionCall('power', ToggleField(Power, 'RequireMains')).call.args[0], {
    Key: 'power',
    RequireMains: true,
    ChargingBelowPercent: null,
  });
  assert.deepEqual(
    SystemConditionCall('thermal', { MaxCelsius: '85', MaxThermalState: 'fair' }).call.args[0],
    {
      Key: 'thermal',
      MaxCelsius: 85,
      MaxThermalState: 'fair',
    }
  );
  assert.ok('error' in SystemConditionCall('thermal', { MaxThermalState: 'hot' }));
});
