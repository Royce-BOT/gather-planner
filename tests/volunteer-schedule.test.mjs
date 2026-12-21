import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { volunteerScheduleEntries, assignVolunteer } from '../src/lib/sabbath.js';
import {
  getNavigation,
  canNavigateTo,
  readWorkspaceRoute,
  workspaceHref,
} from '../src/routes/routeConfig.js';

const context = vm.createContext({ window: {} });
vm.runInContext(readFileSync(new URL('../planner.js', import.meta.url), 'utf8'), context);
const planner = () => ({
  services: [
    {
      id: 'school',
      title: 'Sabbath School',
      date: '2026-12-05',
      time: '09:00',
      arrival_time: '08:45',
      program: [{ title: 'Study', person: '', minutes: 60 }],
      assignments: [
        {
          id: 'teacher',
          role: 'Teacher',
          class_name: 'Adults',
          member_id: 'ana',
          status: 'awaiting',
          arrival_time: '08:30',
        },
        { id: 'reader', role: 'Reader', member_id: 'ben', status: 'confirmed' },
        { id: 'elder', role: 'Elder', member_id: '', status: 'open' },
      ],
    },
    {
      id: 'old',
      title: 'Previous Sabbath',
      date: '2026-11-28',
      time: '09:00',
      program: [],
      assignments: [{ id: 'teacher', role: 'Teacher', member_id: 'ana', status: 'confirmed' }],
    },
  ],
  team: [
    { id: 'ana', name: 'Ana' },
    { id: 'ben', name: 'Ben' },
  ],
  songs: [],
});

test('navigation replaces both team pages with one protected volunteer schedule', () => {
  const approved = { privateReady: true, member: { role: 'editor' } };
  const routes = getNavigation(approved).map((entry) => entry.id);
  assert.ok(routes.includes('volunteer-schedule'));
  assert.ok(!routes.includes('teams'));
  assert.ok(!routes.includes('team-schedule'));
  assert.equal(getNavigation(approved).find((entry) => entry.id === 'team').label, 'People');
  assert.ok(!routes.includes('participants'));
  assert.ok(!routes.includes('staffing'));
  assert.equal(canNavigateTo('participants', approved), true);
  assert.equal(canNavigateTo('staffing', approved), true);
  assert.equal(canNavigateTo('participants', { privateReady: false }), false);
  assert.equal(canNavigateTo('volunteer-schedule', { privateReady: false }), false);
  assert.equal(canNavigateTo('volunteer-schedule', approved), true);
  assert.equal(canNavigateTo('teams', approved), false);
  assert.equal(canNavigateTo('team-schedule', approved), false);
});

test('service sections and schedule filters round-trip through URLs without widening access', () => {
  const route = readWorkspaceRoute(
    '?view=program&service=school&section=staffing&range=past',
    '2026-12',
  );
  assert.equal(route.serviceId, 'school');
  assert.equal(route.section, 'staffing');
  assert.equal(route.range, 'past');
  assert.equal(
    workspaceHref(route, '?qa=weekly&view=overview&code=oauth-code'),
    '?qa=weekly&code=oauth-code&view=program&service=school&section=staffing&range=past',
  );
  const schedule = readWorkspaceRoute(
    '?view=volunteer-schedule&month=2027-01&person=ana&status=declined',
    '2026-12',
  );
  assert.equal(schedule.scheduleMonth, '2027-01');
  assert.equal(schedule.volunteerId, 'ana');
  assert.equal(schedule.status, 'declined');
  assert.deepEqual(readWorkspaceRoute(workspaceHref(schedule), '2026-12'), schedule);
  const protectedRoute = readWorkspaceRoute('?view=admin', '2026-12');
  assert.equal(canNavigateTo(protectedRoute.view, { privateReady: false }), false);
  assert.equal(
    canNavigateTo(protectedRoute.view, { privateReady: true, member: { role: 'viewer' } }),
    false,
  );
});

test('untrusted URL values cannot introduce unknown routes, invalid dates, or unsafe record IDs', () => {
  const route = readWorkspaceRoute(
    '?view=__proto__&month=2026-13&service=%3Cscript%3E&section=private&status=admin&person=%3Cimg%3E',
    '2026-12',
  );
  assert.equal(route.view, 'overview');
  assert.equal(route.serviceId, null);
  assert.equal(route.overviewMonth, '2026-12');
  assert.equal(route.section, 'program');
  assert.equal(route.volunteerId, '');
  assert.equal(route.status, '');
});

test('the schedule works without teams, filters by month/person/status, and distinguishes repeated assignment IDs', () => {
  const data = planner();
  const before = JSON.stringify(data);
  const entries = volunteerScheduleEntries(data, { month: '2026-12' });
  assert.equal(entries.length, 3);
  assert.equal(entries[0].arrival_time, '08:30');
  assert.equal(entries[1].arrival_time, '08:45');
  assert.equal(entries[2].volunteer_name, 'Volunteer needed');
  assert.equal(volunteerScheduleEntries(data, { month: '2026-12', volunteerId: 'ana' }).length, 1);
  assert.equal(
    volunteerScheduleEntries(data, { month: '2026-12', status: 'confirmed' })[0].volunteer_name,
    'Ben',
  );
  assert.equal(volunteerScheduleEntries(data, { month: '2026-12', status: 'declined' }).length, 0);
  assert.equal(volunteerScheduleEntries(data, { month: '2027-01' }).length, 0);
  assert.equal(new Set(volunteerScheduleEntries(data).map((e) => e.id)).size, 4);
  assert.equal(JSON.stringify(data), before);
});

test('declines, replacements and reschedules appear directly from saved assignments', () => {
  const data = planner();
  const slot = data.services[0].assignments[0];
  slot.status = 'declined';
  assert.equal(volunteerScheduleEntries(data, { status: 'declined' })[0].assignment_id, slot.id);
  assignVolunteer(slot, 'ben');
  assert.equal(volunteerScheduleEntries(data, { month: '2026-12', volunteerId: 'ana' }).length, 0);
  assert.equal(
    volunteerScheduleEntries(data, { month: '2026-12', status: 'awaiting' })[0].volunteer_name,
    'Ben',
  );
  data.services[0].date = '2027-01-02';
  assert.equal(volunteerScheduleEntries(data, { month: '2026-12' }).length, 0);
  assert.equal(volunteerScheduleEntries(data, { month: '2027-01' }).length, 3);
});

test('legacy team data, events and memberships survive validation and backup round trips', () => {
  const data = planner();
  data.ministry_teams = [{ id: 'legacy', name: 'Preserved team' }];
  data.team_events = [
    { id: 'event', team_id: 'legacy', title: 'Preserved event', date: '2026-12-05', time: '08:00' },
  ];
  data.team[0].ministry_team_ids = ['legacy'];
  const backup = JSON.stringify(data);
  const restored = JSON.parse(backup);
  context.window.GatherPlanner.validate(restored);
  volunteerScheduleEntries(restored);
  assert.equal(JSON.stringify(restored), backup);
});
