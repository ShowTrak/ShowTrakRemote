// A FreeKiosk terminal's alarm conditions, as its reading tabs edit them: the
// keys and value types must be exactly what the server's alarm engine reads.

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ConditionDraftOf,
  ConditionShapeOf,
  GroupSettings,
  MergeSettings,
  RowSettings,
} from '../../dist-test/kiosk-conditions.js';

const BRIGHTNESS = {
  Key: 'screen_brightness',
  Label: 'Brightness',
  Type: 'number',
  Section: 'Screen',
  Chart: 'line',
  Unit: '%',
  Operators: ['below', 'above', 'outside', 'inside', 'changes'],
  DefaultOperator: 'below',
};
const DISPLAYING = {
  Key: 'content_displaying',
  Label: 'Displaying',
  Type: 'boolean',
  Section: 'Content',
  Chart: 'blocks',
  Operators: ['isNot'],
};
const CATALOG = {
  Metrics: [BRIGHTNESS, DISPLAYING],
  Sections: ['Content', 'Screen'],
  Groups: [
    { Key: 'Content', Label: 'Content', DefaultOn: true, Fixed: true },
    { Key: 'Screen', Label: 'Screen', DefaultOn: true },
  ],
  AlarmFields: [
    { Key: 'A_screen_brightness_On', Type: 'boolean', Default: false },
    {
      Key: 'A_screen_brightness_Op',
      Type: 'select',
      Default: 'below',
      Options: [
        { value: 'below', label: 'At least' },
        { value: 'above', label: 'At most' },
        { value: 'outside', label: 'Between' },
        { value: 'inside', label: 'Not between' },
        { value: 'changes', label: 'Stays the same' },
      ],
    },
    { Key: 'A_screen_brightness_V', Type: 'number', Default: 10, Min: 0, Max: 100 },
    { Key: 'A_screen_brightness_V2', Type: 'number', Default: 0, Min: 0, Max: 100 },
    { Key: 'A_content_displaying_On', Type: 'boolean', Default: true },
    {
      Key: 'A_content_displaying_V',
      Type: 'select',
      Default: true,
      Options: [
        { value: 'true', label: 'Yes' },
        { value: 'false', label: 'No' },
      ],
    },
  ],
};

test('a row reads its stored condition, or the defaults', () => {
  const Draft = ConditionDraftOf(
    CATALOG,
    { A_screen_brightness_On: true, A_screen_brightness_Op: 'outside', A_screen_brightness_V: 20 },
    BRIGHTNESS
  );
  assert.deepEqual(Draft, { on: true, op: 'outside', v: '20', v2: '0' });
  const Fresh = ConditionDraftOf(CATALOG, {}, DISPLAYING);
  assert.deepEqual(Fresh, { on: false, op: 'isNot', v: 'true', v2: '' });
});

test('the shape follows the operator: edges hide the value, ranges add a second', () => {
  const Range = ConditionShapeOf(CATALOG, BRIGHTNESS, { on: true, op: 'outside', v: '1', v2: '2' });
  assert.equal(Range.operators.length, 5);
  assert.equal(Range.showInput, true);
  assert.equal(Range.showInput2, true);
  assert.equal(Range.unit, '%');
  const Edge = ConditionShapeOf(CATALOG, BRIGHTNESS, { on: true, op: 'changes', v: '', v2: '' });
  assert.equal(Edge.showInput, false);
  const Lone = ConditionShapeOf(CATALOG, DISPLAYING, { on: true, op: 'isNot', v: 'true', v2: '' });
  assert.equal(Lone.operators.length, 0);
  assert.equal(Lone.operatorText, 'Expected');
  assert.equal(Lone.input.kind, 'select');
});

test('a row saves typed values: numbers clamped or defaulted, selects as strings', () => {
  assert.deepEqual(RowSettings(CATALOG, BRIGHTNESS, { on: true, op: 'above', v: '150', v2: '' }), {
    A_screen_brightness_On: true,
    A_screen_brightness_Op: 'above',
    A_screen_brightness_V: 100,
    A_screen_brightness_V2: 0,
  });
  assert.deepEqual(
    RowSettings(CATALOG, DISPLAYING, { on: false, op: 'isNot', v: 'false', v2: '' }),
    {
      A_content_displaying_On: false,
      A_content_displaying_V: 'false',
    }
  );
});

test('section switches, and merging over the stored settings', () => {
  assert.deepEqual(GroupSettings(CATALOG, 'Screen', false), { G_Screen_On: false });
  assert.deepEqual(
    GroupSettings(CATALOG, 'Content', false),
    {},
    'a fixed section cannot be switched off'
  );
  assert.deepEqual(MergeSettings({ a: 1, b: 2 }, { b: 3 }), { a: 1, b: 3 });
});
