// Shared scheduling projections. No separate calendar or staffing copies are stored.
export const DEFAULT_TIMEZONE = 'Asia/Manila';
export const timezone = (planner) => planner.settings?.timezone || DEFAULT_TIMEZONE;
export const personType = (person) =>
  person.person_type === 'participant' ? 'participant' : 'volunteer';
export const scheduleOrder = (a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time);
export const normalizePlanner = (planner) => ({
  ministry_teams: [],
  team_events: [],
  program_templates: [],
  lesson_quarters: [],
  ...planner,
});

export function churchDate(now = new Date(), zone = DEFAULT_TIMEZONE) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => parts.find((p) => p.type === type).value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/** Service dates and times are church-local civil values, never browser-local instants. */
export function nextService(planner, now = new Date()) {
  const zone = timezone(planner);
  const today = churchDate(now, zone);
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return [...planner.services]
    .sort(scheduleOrder)
    .find((service) => service.date > today || (service.date === today && service.time >= time));
}

export function addDays(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function sabbathDate(now = new Date(), zone = DEFAULT_TIMEZONE) {
  const today = churchDate(now, zone);
  return addDays(today, (6 - new Date(`${today}T12:00:00Z`).getUTCDay() + 7) % 7);
}

export function assignmentState(assignment, planner) {
  if (!assignment.member_id || !planner.team.some((p) => p.id === assignment.member_id))
    return 'open';
  return assignment.status === 'open' ? 'awaiting' : assignment.status || 'awaiting';
}
export const stateLabel = {
  open: 'Open',
  awaiting: 'Awaiting reply',
  confirmed: 'Confirmed',
  declined: 'Declined — replacement needed',
};
export const roleLabel = (assignment) =>
  assignment.class_name ? `${assignment.class_name} · ${assignment.role}` : assignment.role;

export function staffingSummary(service, planner) {
  const required = (service.assignments || []).filter((a) => !a.optional || a.member_id);
  const needs = required.filter((a) => ['open', 'declined'].includes(assignmentState(a, planner)));
  const awaiting = required.filter((a) => assignmentState(a, planner) === 'awaiting');
  const conflicts = required.filter((a) => assignmentConflicts(planner, service, a).length);
  return {
    required,
    needs,
    awaiting,
    conflicts,
    text: needs.length
      ? needs.map((a) => `${roleLabel(a)} needed`).join('; ')
      : awaiting.length
        ? `${awaiting.length} ${awaiting.length === 1 ? 'role awaiting reply' : 'roles awaiting reply'}`
        : required.length
          ? 'All roles confirmed'
          : 'No required roles planned',
  };
}

export function thisSabbath(planner, now = new Date()) {
  const date = sabbathDate(now, timezone(planner));
  return { date, programs: planner.services.filter((s) => s.date === date).sort(scheduleOrder) };
}

export function assignVolunteer(assignment, memberId) {
  if (assignment.member_id !== memberId) {
    assignment.member_id = memberId;
    assignment.status = memberId ? 'awaiting' : 'open';
    delete assignment.responded_at;
  }
  return assignment;
}

const item = (title, minutes, extras = {}) => ({ title, minutes, person: '', ...extras });
const template = (id, title, time, roles, program) => ({
  id,
  title,
  time,
  program,
  assignments: roles.map((role, i) => ({
    id: `${id}-role-${i}`,
    role,
    member_id: '',
    status: 'open',
  })),
});
export const starterTemplates = [
  template(
    'sabbath-school',
    'Sabbath School',
    '09:00',
    ['Sabbath School leader', 'Teacher'],
    [
      item('Opening hymn', 5),
      item('Welcome and prayer', 5),
      item('Mission story', 10),
      item('Lesson study', 45),
      item('Closing prayer', 5),
    ],
  ),
  template(
    'divine-worship',
    'Divine Worship',
    '10:30',
    ['Worship leader', 'Elder', 'Scripture reader', 'Sound', 'Pianist'],
    [
      item('Prelude', 5),
      item('Call to worship', 3),
      item('Opening hymn', 5),
      item('Invocation', 3),
      item('Tithes and offerings', 5),
      item('Children’s story', 7),
      item('Scripture reading', 3),
      item('Sermon', 30),
      item('Closing hymn', 5),
      item('Benediction', 3),
    ],
  ),
  template(
    'friday-vespers',
    'Friday Vespers',
    '18:00',
    ['Worship leader', 'Speaker'],
    [item('Song service', 15), item('Prayer', 5), item('Devotional', 20), item('Closing hymn', 5)],
  ),
  template(
    'adventist-youth',
    'Adventist Youth',
    '16:00',
    ['Youth leader', 'Speaker'],
    [
      item('Welcome and song', 10),
      item('Prayer', 5),
      item('Youth program', 40),
      item('Closing prayer', 5),
    ],
  ),
  template(
    'communion',
    'Communion',
    '10:30',
    ['Elder', 'Deacon', 'Worship leader'],
    [
      item('Opening hymn and prayer', 10),
      item('Scripture and message', 20),
      item('Ordinance of humility', 25),
      item('Lord’s Supper', 20),
      item('Closing hymn', 5),
    ],
  ),
];

export function programTemplates(planner) {
  const custom = planner.program_templates || [];
  return [
    ...starterTemplates.map((t) => custom.find((c) => c.id === t.id) || t),
    ...custom.filter((c) => !starterTemplates.some((t) => t.id === c.id)),
  ];
}

// A copy is a new invitation: IDs and responses never cross service boundaries.
export function copyService(source, date, copyVolunteers = false, id = () => crypto.randomUUID()) {
  const copied = structuredClone(source);
  copied.id = id();
  copied.date = date;
  copied.is_public = false;
  const assignmentIds = new Map();
  const classIds = new Map();
  copied.assignments = (source.assignments || []).map((a) => {
    const next = {
      ...a,
      id: id(),
      member_id: copyVolunteers ? a.member_id : '',
      status: copyVolunteers && a.member_id ? 'awaiting' : 'open',
    };
    assignmentIds.set(a.id, next.id);
    if (a.class_id) {
      if (!classIds.has(a.class_id)) classIds.set(a.class_id, id());
      next.class_id = classIds.get(a.class_id);
    }
    delete next.responded_at;
    return next;
  });
  copied.program = source.program.map((p) => ({
    ...p,
    ...(p.id ? { id: id() } : {}),
    person: copyVolunteers ? p.person : '',
    assignment_id: assignmentIds.get(p.assignment_id) || '',
  }));
  return copied;
}

export function saveTemplate(service, title = service.title, id = () => crypto.randomUUID()) {
  const copy = copyService(service, '2000-01-01', false, id);
  return { id: id(), title, time: copy.time, program: copy.program, assignments: copy.assignments };
}

export function addSchoolClass(
  service,
  name,
  teacher = '',
  substitute = '',
  id = () => crypto.randomUUID(),
) {
  const classId = id();
  service.assignments ||= [];
  service.assignments.push(
    {
      id: id(),
      role: 'Teacher',
      class_id: classId,
      class_name: name,
      member_id: teacher,
      status: teacher ? 'awaiting' : 'open',
    },
    {
      id: id(),
      role: 'Substitute',
      class_id: classId,
      class_name: name,
      optional: true,
      member_id: substitute,
      status: substitute ? 'awaiting' : 'open',
    },
  );
  // Replace the starter's generic teacher slot as soon as classes give it a real scope.
  service.assignments = service.assignments.filter(
    (a) => a.role !== 'Teacher' || a.class_id || a.member_id,
  );
}

const minute = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
const clock = (value) =>
  `${String(Math.floor(value / 60) % 24).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
function interval(service, assignment) {
  const start = new Date(`${service.date}T00:00:00Z`).getTime() / 60000;
  return [
    start + minute(assignment.arrival_time || service.arrival_time || service.time),
    start +
      minute(service.time) +
      Math.max(
        1,
        service.program.reduce((sum, p) => sum + Number(p.minutes), 0),
      ),
  ];
}

export function assignmentConflicts(planner, service, assignment) {
  if (!assignment.member_id || assignmentState(assignment, planner) === 'declined') return [];
  const [start, end] = interval(service, assignment);
  const conflicts = [];
  for (const other of planner.services) {
    for (const candidate of other.assignments || []) {
      if (
        candidate.member_id !== assignment.member_id ||
        (other.id === service.id && candidate.id === assignment.id) ||
        assignmentState(candidate, planner) === 'declined'
      )
        continue;
      const [otherStart, otherEnd] = interval(other, candidate);
      if (start < otherEnd && otherStart < end)
        conflicts.push(`${other.title}: ${roleLabel(candidate)} (${other.time})`);
    }
  }
  return conflicts;
}

/** A read-only projection of saved assignments; no second schedule is stored. */
export function volunteerScheduleEntries(planner, { month, volunteerId = '', status = '' } = {}) {
  const people = new Map(planner.team.map((p) => [p.id, p]));
  return planner.services
    .filter((service) => !month || service.date.startsWith(`${month}-`))
    .sort(scheduleOrder)
    .flatMap((service) =>
      (service.assignments || []).map((assignment) => {
        const person = people.get(assignment.member_id);
        return {
          id: `${service.id}:${assignment.id}`,
          service_id: service.id,
          assignment_id: assignment.id,
          volunteer_id: person?.id || '',
          volunteer_name: person?.name || 'Volunteer needed',
          date: service.date,
          time: service.time,
          arrival_time: assignment.arrival_time || service.arrival_time || service.time,
          service_title: service.title,
          role: roleLabel(assignment),
          status: assignmentState(assignment, planner),
          optional: assignment.optional === true,
          conflicts: assignmentConflicts(planner, service, assignment),
        };
      }),
    )
    .filter(
      (entry) =>
        (!volunteerId || entry.volunteer_id === volunteerId) &&
        (!status || entry.status === status),
    );
}

// Internal program details stay in the authorized Program view, never in print data.
export function programOrder(service, planner) {
  let elapsed = minute(service.time);
  return service.program.map((p) => {
    const assignment = service.assignments?.find((a) => a.id === p.assignment_id);
    const result = {
      ...p,
      person: assignment
        ? planner.team.find((t) => t.id === assignment.member_id)?.name || 'Unassigned'
        : p.person || '',
      time: clock(elapsed),
      minutes: Number(p.minutes),
    };
    elapsed += result.minutes;
    return result;
  });
}

// Explicit public projection: extra item fields cannot leak into the bulletin.
export function bulletin(service, planner) {
  return {
    congregation: planner.settings?.congregation_name || 'Gather',
    title: service.title,
    date: service.date,
    time: service.time,
    theme: service.theme || '',
    items: service.program.map((p) => ({
      title: p.title,
      hymn_number: p.hymn_number || '',
      hymn_title: p.hymn_title || '',
      scripture: p.scripture || '',
    })),
  };
}
