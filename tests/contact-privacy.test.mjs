import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { personType, volunteerScheduleEntries } from '../src/lib/sabbath.js';
import { canNavigateTo } from '../src/routes/routeConfig.js';
const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../planner.js', import.meta.url), 'utf8'), context);
context.GatherPlanner = context.window.GatherPlanner;
vm.runInContext(readFileSync(new URL('../access.js', import.meta.url), 'utf8'), context);
const model = context.window.GatherPlanner;
const client = context.window.GatherAccess;
const plain = (value) => JSON.parse(JSON.stringify(value));
const planner = () => ({
  services: [],
  songs: [],
  team: [
    {
      id: 'volunteer',
      name: 'Volunteer',
      contact: '+1 202 555 0101',
      availability: 'Mon',
      serving_roles: 'Band',
    },
    {
      id: 'participant',
      name: 'Participant',
      person_type: 'participant',
      serving_roles: 'Speaker, Prayer leader',
      contact: '+1 202 555 0102',
    },
  ],
});

test('both directories share original person IDs and participants use custom program roles', () => {
  const data = planner();
  model.validate(data);
  assert.equal(personType(data.team[0]), 'volunteer');
  assert.equal(personType(data.team[1]), 'participant');
  data.services.push({
    id: 'service',
    title: 'Worship',
    date: '2026-12-05',
    time: '10:30',
    program: [],
    assignments: [{ id: 'slot', role: 'Speaker', member_id: 'participant' }],
  });
  assert.equal(volunteerScheduleEntries(data)[0].volunteer_name, 'Participant');
  data.team[1].person_type = 'volunteer';
  assert.equal(volunteerScheduleEntries(data)[0].assignment_id, 'slot');
  assert.equal(canNavigateTo('participants', { privateReady: false }), false);
  assert.equal(canNavigateTo('participants', { privateReady: true }), true);
});

test('retired weekday restrictions and role catalog remain in backups without blocking Sabbath assignments', () => {
  const data = planner();
  const backup = JSON.stringify(data);
  assert.equal(model.availabilityStatus(data.team[0], '2026-12-05').available, true);
  assert.equal(JSON.stringify(data), backup);
  data.team[0].blackout_dates = '2026-12-05';
  assert.equal(model.availabilityStatus(data.team[0], '2026-12-05').available, false);
});

test('viewer exports strip contact aliases recursively, while full backups preserve every value', () => {
  const data = planner();
  data.legacy = {
    Phone_Number: 'PHONE_CANARY',
    nested: [{ mobile: 'MOBILE_CANARY', keep: 'safe' }],
  };
  const before = JSON.stringify(data);
  assert.deepEqual(plain(model.backup(data, true)), data);
  const viewer = plain(model.backup(data, false));
  assert.equal(viewer.contacts_redacted, true);
  assert.ok(!JSON.stringify(viewer).includes('202 555'));
  assert.ok(!JSON.stringify(viewer).includes('CANARY'));
  assert.equal(viewer.legacy.nested[0].keep, 'safe');
  assert.equal(viewer.team[1].serving_roles, 'Speaker, Prayer leader');
  assert.equal(JSON.stringify(data), before);
  assert.equal(model.backup(viewer, true).contacts_redacted, true);
});

test('redacted exports cannot overwrite full records and viewers never fall back to raw data', async () => {
  const data = model.backup(planner(), false);
  await assert.rejects(
    client.save(
      {
        from() {
          assert.fail('No redacted backup write');
        },
      },
      'church',
      data,
      1,
    ),
    /viewer export/,
  );
  const calls = [];
  const rpcClient = {
    rpc: async (name, args) => {
      calls.push([name, args]);
      return { data: { data, version: 2 } };
    },
    from() {
      assert.fail('Must not read raw planner');
    },
  };
  assert.equal((await client.readPlanner(rpcClient, 'church')).data.contacts_redacted, true);
  assert.equal(calls[0][0], 'gather_read_planner');
  rpcClient.auth = {
    getUser: async () => ({ data: { user: { id: 'viewer', email_confirmed_at: '2026-01-01' } } }),
  };
  rpcClient.rpc = async (name) =>
    name === 'gather_read_planner'
      ? { error: { code: 'PGRST202', message: 'Privacy migration missing' } }
      : { data: { user_id: 'viewer', church_id: 'church', role: 'viewer', status: 'approved' } };
  await assert.rejects(
    client.readPlanner(rpcClient, 'church'),
    (error) => error.code === 'GATHER_PRIVACY_UPGRADE_REQUIRED',
  );
});
