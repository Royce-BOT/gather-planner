import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import {
  sabbathDate,
  thisSabbath,
  churchDate,
  programTemplates,
  copyService,
  saveTemplate,
  staffingSummary,
  assignmentState,
  assignVolunteer,
  addSchoolClass,
  assignmentConflicts,
  volunteerScheduleEntries,
  bulletin,
  programOrder,
  nextService,
  normalizePlanner,
} from '../src/lib/sabbath.js';

const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../planner.js', import.meta.url), 'utf8'), context);
const model = context.window.GatherPlanner;
context.GatherPlanner = model;
vm.runInContext(readFileSync(new URL('../access.js', import.meta.url), 'utf8'), context);
let counter = 0;
const id = () => `new-${++counter}`;
const document = () =>
  normalizePlanner({
    services: [],
    songs: [{ id: 'legacy-song', title: 'Preserved song', notes: 'Private song notes' }],
    settings: { timezone: 'Asia/Manila', congregation_name: 'Test congregation' },
    team: [
      {
        id: 'teacher',
        name: 'First teacher',
        email: 'first@example.invalid',
        ministry_team_ids: ['school'],
      },
      {
        id: 'replacement',
        name: 'Replacement teacher',
        email: 'replacement@example.invalid',
        ministry_team_ids: ['school'],
        contact: 'Private telephone',
      },
    ],
    ministry_teams: [{ id: 'school', name: 'Sabbath School' }],
  });
const now = new Date('2026-12-04T18:00:00Z'); // Already Saturday in Manila.

test('Sabbath follows the congregation’s Saturday, including all of Saturday and month/year boundaries', () => {
  for (const [instant, zone, expected] of [
    ['2026-12-04T15:59:59Z', 'Asia/Manila', '2026-12-05'],
    ['2026-12-04T16:00:00Z', 'Asia/Manila', '2026-12-05'],
    ['2026-12-05T15:59:59Z', 'Asia/Manila', '2026-12-05'],
    ['2026-12-05T16:00:00Z', 'Asia/Manila', '2026-12-12'],
    ['2026-12-06T02:00:00Z', 'America/Los_Angeles', '2026-12-05'],
    ['2026-12-31T18:00:00Z', 'Asia/Manila', '2027-01-02'],
    ['2028-02-29T00:00:00Z', 'Pacific/Auckland', '2028-03-04'],
    ['2026-11-01T08:30:00Z', 'America/Los_Angeles', '2026-11-07'],
  ])
    assert.equal(sabbathDate(new Date(instant), zone), expected);
  assert.equal(churchDate(now, 'Asia/Manila'), '2026-12-05');
  assert.equal(thisSabbath(document(), now).programs.length, 0);
});

test('next service follows congregation time for Vespers across UTC midnight, not the viewer’s clock', () => {
  const planner = document();
  planner.settings.timezone = 'America/Los_Angeles';
  const vespers = copyService(programTemplates(planner)[2], '2026-12-04', false, id);
  const school = copyService(programTemplates(planner)[0], '2026-12-05', false, id);
  planner.services.push(school, vespers);
  const before = JSON.stringify(planner);
  assert.equal(nextService(planner, new Date('2026-12-05T01:00:00Z')).id, vespers.id);
  assert.equal(nextService(planner, new Date('2026-12-05T02:01:00Z')).id, school.id);
  assert.equal(nextService(planner, new Date('2026-12-06T10:00:00Z')), undefined);
  planner.settings.timezone = 'Asia/Manila';
  assert.equal(nextService(planner, new Date('2026-12-04T09:59:00Z')).id, vespers.id);
  assert.equal(nextService(planner, new Date('2026-12-04T10:01:00Z')).id, school.id);
  planner.settings.timezone = 'America/Los_Angeles';
  assert.equal(JSON.stringify(planner), before);
});

test('copy, teacher assignment, decline, replacement, confirmation and bulletin share the same records', async () => {
  const planner = document();
  const previous = copyService(programTemplates(planner)[0], '2026-11-28', false, id);
  previous.notes = 'Private preparation';
  previous.tech_notes = 'Private technical notes';
  previous.program[0] = {
    ...previous.program[0],
    hymn_number: '10',
    hymn_title: 'Come, Christians, Join to Sing',
    scripture: 'Psalm 100',
    cue: 'Open platform microphones',
  };
  planner.services.push(previous);
  const service = copyService(previous, '2026-12-05', false, id);
  planner.services.push(service);
  addSchoolClass(service, 'Adult class', '', '', id);
  const teacher = service.assignments.find((a) => a.role === 'Teacher');
  const leader = service.assignments.find((a) => a.role === 'Sabbath School leader');
  assignVolunteer(leader, 'replacement');
  leader.status = 'confirmed';
  assert.match(
    staffingSummary(thisSabbath(planner, now).programs[0], planner).text,
    /Teacher needed/,
  );
  assignVolunteer(teacher, 'teacher');
  assert.equal(assignmentState(teacher, planner), 'awaiting');
  assert.match(staffingSummary(service, planner).text, /awaiting reply/);
  teacher.status = 'declined';
  teacher.responded_at = '2026-12-04T00:00:00Z';
  assert.match(
    staffingSummary(thisSabbath(planner, now).programs[0], planner).text,
    /Adult class · Teacher needed/,
  );
  assignVolunteer(teacher, 'replacement');
  assert.equal(teacher.status, 'awaiting');
  assert.equal(teacher.responded_at, undefined);
  teacher.status = 'confirmed';
  assert.equal(
    staffingSummary(thisSabbath(planner, now).programs[0], planner).text,
    'All roles confirmed',
  );
  const scheduled = volunteerScheduleEntries(planner, {
    month: '2026-12',
    volunteerId: 'replacement',
  });
  assert.ok(
    scheduled.some(
      (entry) =>
        entry.service_id === service.id &&
        entry.role === 'Adult class · Teacher' &&
        entry.status === 'confirmed',
    ),
  );
  service.program[0].assignment_id = teacher.id;
  const congregation = bulletin(service, planner);
  const order = programOrder(service, planner);
  assert.equal(congregation.items[0].hymn_number, '10');
  assert.equal(congregation.items[0].scripture, 'Psalm 100');
  assert.equal(order[0].person, 'Replacement teacher');
  assert.equal(order[0].time, '09:00');
  assert.equal(order[1].time, '09:05');
  assert.equal(order[0].cue, 'Open platform microphones');
  for (const privateText of [
    'Private preparation',
    'Private technical notes',
    'Private telephone',
    'replacement@example.invalid',
    'Open platform microphones',
    'Replacement teacher',
  ])
    assert.ok(!JSON.stringify(congregation).includes(privateText));
  // An obsolete caller passing the former leader flag still receives public data.
  assert.deepEqual(bulletin(service, planner, true), congregation);
  const imported = JSON.parse(JSON.stringify(planner));
  model.validate(imported);
  assert.deepEqual(imported, planner);
  assert.equal(imported.songs[0].notes, 'Private song notes');
});

test('local Friday Vespers stays Friday when its instant is Saturday UTC; Sabbath includes all Saturday services', () => {
  const planner = document();
  planner.settings.timezone = 'America/Los_Angeles';
  const instant = new Date('2026-12-05T02:00:00Z'); // Local Friday, 18:00.
  assert.equal(churchDate(instant, planner.settings.timezone), '2026-12-04');
  const friday = copyService(programTemplates(planner)[2], '2026-12-04', false, id);
  const school = copyService(programTemplates(planner)[0], '2026-12-05', false, id);
  const worship = copyService(programTemplates(planner)[1], '2026-12-05', false, id);
  planner.services.push(worship, friday, school);
  assert.deepEqual(
    thisSabbath(planner, instant).programs.map((s) => s.id),
    [school.id, worship.id],
  );
  assert.equal(
    volunteerScheduleEntries(planner, { month: '2026-12' }).find((a) => a.service_id === friday.id)
      .date,
    '2026-12-04',
  );
  model.validate(JSON.parse(JSON.stringify(planner)));
});

test('a class decline and overlap shortcut target only their saved assignment', () => {
  const planner = document();
  const school = copyService(programTemplates(planner)[0], '2026-12-05', false, id);
  school.assignments = [];
  addSchoolClass(school, 'Junior', 'teacher', '', id);
  addSchoolClass(school, 'Adult', 'replacement', '', id);
  planner.services.push(school);
  const junior = school.assignments.find((a) => a.class_name === 'Junior' && a.role === 'Teacher');
  const adult = school.assignments.find((a) => a.class_name === 'Adult' && a.role === 'Teacher');
  adult.status = 'confirmed';
  junior.status = 'declined';
  assert.deepEqual(
    staffingSummary(school, planner).needs.map((a) => a.id),
    [junior.id],
  );
  assert.equal(assignmentState(adult, planner), 'confirmed');
  assignVolunteer(junior, 'replacement');
  const summary = staffingSummary(school, planner);
  assert.deepEqual(
    summary.awaiting.map((a) => a.id),
    [junior.id],
  );
  assert.ok(summary.conflicts.some((a) => a.id === junior.id));
  assert.equal(assignmentState(adult, planner), 'confirmed');
});

test('copying volunteers is optional, always resets replies, remaps class/item references and keeps source intact', () => {
  const planner = document();
  const original = copyService(programTemplates(planner)[0], '2026-11-28', false, id);
  addSchoolClass(original, 'Youth', 'teacher', 'replacement', id);
  original.assignments.forEach((a) => {
    a.status = 'confirmed';
    a.responded_at = 'yesterday';
  });
  original.program[0].assignment_id = original.assignments[1].id;
  original.program[0].person = 'Free text participant';
  original.is_public = true;
  const before = JSON.stringify(original);
  for (const include of [false, true]) {
    const copy = copyService(original, '2026-12-05', include, id);
    assert.equal(copy.is_public, false);
    assert.notEqual(copy.id, original.id);
    assert.equal(copy.program[0].assignment_id, copy.assignments[1].id);
    assert.notEqual(copy.assignments[1].class_id, original.assignments[1].class_id);
    assert.equal(copy.assignments[1].class_id, copy.assignments[2].class_id);
    for (const a of copy.assignments) {
      assert.equal(a.status, include && a.member_id ? 'awaiting' : 'open');
      assert.equal(a.responded_at, undefined);
    }
    assert.equal(copy.program[0].person, include ? 'Free text participant' : '');
  }
  assert.equal(JSON.stringify(original), before);
  assert.equal(saveTemplate(original, 'Custom school', id).title, 'Custom school');
});

test('overlap warnings cover same-program duties, arrival time, cross-midnight and allow consecutive programs', () => {
  const planner = document();
  const service = {
    id: 'one',
    title: 'School',
    date: '2026-12-05',
    time: '09:00',
    program: [{ title: 'Study', person: '', minutes: 60 }],
    assignments: [{ id: 'a', role: 'Teacher', member_id: 'teacher' }],
  };
  const other = {
    ...structuredClone(service),
    id: 'two',
    title: 'Worship',
    time: '10:00',
    assignments: [{ id: 'b', role: 'Reader', member_id: 'teacher' }],
  };
  planner.services.push(service, other);
  assert.equal(assignmentConflicts(planner, service, service.assignments[0]).length, 0);
  other.assignments[0].arrival_time = '09:45';
  assert.equal(assignmentConflicts(planner, service, service.assignments[0]).length, 1);
  other.assignments[0].status = 'declined';
  assert.equal(assignmentConflicts(planner, service, service.assignments[0]).length, 0);
  service.assignments.push({ id: 'c', role: 'Leader', member_id: 'teacher' });
  assert.equal(assignmentConflicts(planner, service, service.assignments[0]).length, 1);
  service.time = '23:30';
  service.assignments.pop();
  other.date = '2026-12-06';
  other.time = '00:00';
  delete other.assignments[0].arrival_time;
  other.assignments[0].status = 'awaiting';
  assert.equal(assignmentConflicts(planner, service, service.assignments[0]).length, 1);
});

test('custom templates, quarterly resources and old documents validate without destructive normalization', () => {
  const planner = document();
  planner.program_templates = [programTemplates(planner)[0]];
  planner.lesson_quarters.push({
    id: 'q1',
    title: '2026 Q4',
    resource: 'Quarterly lesson resource',
  });
  model.validate(planner);
  const legacy = {
    services: [
      {
        id: 'old',
        title: 'Old',
        date: '2026-01-01',
        time: '10:00',
        program: [],
        assignments: [{ id: 'old-slot', role: 'Sound', member_id: 'deleted-person' }],
      },
    ],
    team: [],
    songs: [],
  };
  const before = JSON.stringify(legacy);
  model.validate(legacy);
  assert.equal(JSON.stringify(legacy), before);
  assert.equal(staffingSummary(legacy.services[0], legacy).needs.length, 1);
  const invalid = structuredClone(planner);
  invalid.settings.timezone = 'invalid/timezone';
  assert.throws(() => model.validate(invalid), /timezone/);
  invalid.settings.timezone = 'Asia/Manila';
  invalid.team[1].email = invalid.team[0].email.toUpperCase();
  assert.throws(() => model.validate(invalid), /unique sign-in email/);
});

test('an invited optional substitute’s decline also creates a replacement need', () => {
  const planner = document();
  const service = {
    id: 'school',
    date: '2026-12-05',
    time: '09:00',
    program: [],
    assignments: [
      { id: 'sub', role: 'Substitute', class_name: 'Youth', member_id: '', optional: true },
    ],
  };
  assert.equal(staffingSummary(service, planner).needs.length, 0);
  assignVolunteer(service.assignments[0], 'teacher');
  assert.match(staffingSummary(service, planner).text, /awaiting reply/);
  service.assignments[0].status = 'declined';
  assert.match(staffingSummary(service, planner).text, /Substitute needed/);
});

test('volunteer replies call the scoped RPC and surface denials and malformed success', async () => {
  const a = { id: 'a', member_id: 'teacher' };
  let request;
  const client = {
    rpc: async (name, args) => {
      request = { name, args };
      return { data: { version: 8, status: 'declined' } };
    },
  };
  assert.equal(
    (
      await context.window.GatherAccess.respondAssignment(
        client,
        'church',
        'service',
        a,
        'declined',
      )
    ).status,
    'declined',
  );
  assert.equal(request.name, 'gather_respond_assignment');
  assert.equal(request.args.p_assignment_id, 'a');
  await assert.rejects(
    context.window.GatherAccess.respondAssignment(client, 'church', 'service', a, 'open'),
    /Accept or Decline/,
  );
  client.rpc = async () => ({ error: { message: 'Not your assignment', code: '42501' } });
  await assert.rejects(
    context.window.GatherAccess.respondAssignment(client, 'church', 'service', a, 'confirmed'),
    (e) => e.code === '42501',
  );
  client.rpc = async () => ({ data: { version: 9, status: 'declined' } });
  await assert.rejects(
    context.window.GatherAccess.respondAssignment(client, 'church', 'service', a, 'confirmed'),
    /could not be confirmed/,
  );
});
