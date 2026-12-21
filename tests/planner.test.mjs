import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../planner.js', import.meta.url), 'utf8'), context);
const planner = context.window.GatherPlanner;
const service = (date = '2026-10-18', time = '09:00') => ({
  id: 'service-1',
  title: 'Worship',
  date,
  time,
  program: [],
});
const document = () => ({ services: [service()], team: [], songs: [] });

test('loaded data, imports and public responses reject impossible calendar dates and times', () => {
  for (const date of [
    '2026-02-29',
    '2026-02-30',
    '2026-04-31',
    '0000-10-18',
    '2026-13-01',
    '1900-02-29',
  ]) {
    const data = document();
    data.services[0].date = date;
    assert.throws(() => planner.validate(data), /valid calendar date/);
    assert.throws(() =>
      planner.validatePublic({
        services: [{ ...service(date), theme: '', location: '' }],
        songs: [],
      }),
    );
  }
  for (const date of ['2024-02-29', '2000-02-29', '2026-04-30', '0001-01-01']) {
    const data = document();
    data.services[0].date = date;
    assert.equal(planner.validate(data), data);
  }
  for (const time of ['24:00', '23:60', '99:99']) {
    const data = document();
    data.services[0].time = time;
    assert.throws(() => planner.validate(data), /valid service time/);
  }
});

test('malicious backups cannot introduce reserved properties at any nested level', () => {
  for (const key of ['__proto__', 'constructor', 'prototype']) {
    const data = document();
    data.services[0].program = [
      JSON.parse(`{"title":"Reading","person":"Reader","minutes":5,"${key}":{"polluted":true}}`),
    ];
    assert.throws(() => planner.validate(data), /unsafe property/);
  }
  const circular = document();
  circular.metadata = circular;
  assert.throws(() => planner.validate(circular), /circular/);
  const deep = document();
  let nested = deep;
  for (let i = 0; i < 30; i++) nested = nested.child = {};
  assert.throws(() => planner.validate(deep), /deeply nested/);
  assert.equal({}.polluted, undefined);
});

test('legacy whole-number durations and optional string fields remain intact', () => {
  const data = document();
  data.services[0].legacy_label = 'Preserve this value';
  data.services[0].program = [
    { title: 'Reading', person: 'Reader', minutes: '5.0', public_assignment: false },
  ];
  const before = JSON.stringify(data);
  planner.validate(data);
  assert.equal(JSON.stringify(data), before);
  for (const value of [0, 301, 3.5, 'NaN', {}, null]) assert.throws(() => planner.duration(value));
});
