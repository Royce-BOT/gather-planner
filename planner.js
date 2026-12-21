/* Shared model validation for loaded data, edits, imports, and public responses. */
(() => {
  'use strict';
  const recordId = /^[a-zA-Z0-9_-]+$/;
  const reserved = new Set(['__proto__', 'prototype', 'constructor']);
  const serviceRoles = [
    'Worship leader',
    'Vocals',
    'Band',
    'Sound',
    'Slides',
    'Ushers',
    'Greeters',
    'Teacher',
    'Substitute',
    'Elder',
    'Deacon',
    'Scripture reader',
    'Pianist',
  ];
  const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  /** Create an empty document with all currently supported planner collections. */
  const empty = () => ({ services: [], team: [], songs: [], ministry_teams: [], team_events: [] });
  /** Identify plain records without accepting arrays or null values. */
  const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

  /** Return the number of calendar days in a month, including leap years. */
  function daysInMonth(year, month) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  }

  /** Confirm that a YYYY-MM-DD string represents a real Gregorian calendar day. */
  function validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    return day <= daysInMonth(year, month);
  }

  /** Read a Date's local calendar parts without trusting non-Date input. */
  function calendarParts(now) {
    try {
      if (!Number.isFinite(Date.prototype.getTime.call(now))) return null;
      return [
        Date.prototype.getFullYear.call(now),
        Date.prototype.getMonth.call(now) + 1,
        Date.prototype.getDate.call(now),
      ];
    } catch {
      return null;
    }
  }

  /** Format numeric local calendar parts as a stable YYYY-MM-DD key. */
  const calendarString = ([year, month, day]) =>
    `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

  /** Return the local date key used by calendars, or null for an invalid Date. */
  function localDate(now = new Date()) {
    const parts = calendarParts(now);
    return parts && parts[0] >= 1 && parts[0] <= 9999 ? calendarString(parts) : null;
  }

  /** Calculate finished/archive status using local calendar dates without mutating a service. */
  function serviceLifecycle(service, now = new Date()) {
    const unavailable = { finished: false, archived: false, archiveDate: null };
    if (!validDate(service?.date)) return unavailable;
    const current = calendarParts(now);
    if (!current) return unavailable;
    const today = current[0] * 10000 + current[1] * 100 + current[2];
    const [year, month, day] = service.date.split('-').map(Number);
    const archiveYear = month === 12 ? year + 1 : year;
    const archiveMonth = month === 12 ? 1 : month + 1;
    // Clamp month-end services rather than letting Date roll into another month.
    const archiveDay = Math.min(day, daysInMonth(archiveYear, archiveMonth));
    const archiveDate = calendarString([archiveYear, archiveMonth, archiveDay]);
    // Numeric calendar comparisons avoid UTC, daylight-saving, and years 1–99 conversions.
    return {
      finished: year * 10000 + month * 100 + day < today,
      archived: archiveYear * 10000 + archiveMonth * 100 + archiveDay <= today,
      archiveDate,
    };
  }

  /** Accept only 24-hour HH:MM time values. */
  function validTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  /** Honor dated blackouts; legacy weekday availability is retained only for backups. */
  function availabilityStatus(person, date) {
    const blackouts = String(person?.blackout_dates || '')
      .split(',')
      .map((day) => day.trim())
      .filter(Boolean);
    if (blackouts.includes(date)) return { available: false, reason: 'Blackout date' };
    return { available: true, reason: '' };
  }

  /** Validate a program length and return its integer number of minutes. */
  function duration(value) {
    if (!['number', 'string'].includes(typeof value))
      throw new Error('Program duration must be a whole number from 1 to 300.');
    if (typeof value === 'string' && !/^\d+(?:\.0+)?$/.test(value.trim()))
      throw new Error('Program duration must be a whole number from 1 to 300.');
    const minutes = Number(value);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 300)
      throw new Error('Program duration must be a whole number from 1 to 300.');
    return minutes;
  }

  /** Reject unsafe object keys, cycles, and excessively nested imported data. */
  function checkKeys(value) {
    const pending = [{ value, depth: 0 }],
      seen = new WeakSet();
    while (pending.length) {
      const next = pending.pop();
      if (next.value === null || typeof next.value !== 'object') continue;
      if (next.depth > 20 || seen.has(next.value))
        throw new Error('Planner data is too deeply nested or contains a circular reference.');
      seen.add(next.value);
      for (const [key, entry] of Object.entries(next.value)) {
        if (reserved.has(key)) throw new Error('Planner data contains an unsafe property name.');
        if (entry !== null && typeof entry === 'object')
          pending.push({ value: entry, depth: next.depth + 1 });
      }
    }
  }

  /** Validate the full private planner document before loading, saving, or importing it. */
  function validate(planner) {
    if (
      !object(planner) ||
      !['services', 'team', 'songs'].every((key) => Array.isArray(planner[key]))
    )
      throw new Error('Invalid planner data: services, team, and songs must be lists.');
    checkKeys(planner);
    for (const kind of ['ministry_teams', 'team_events', 'program_templates', 'lesson_quarters']) {
      if (Object.hasOwn(planner, kind) && !Array.isArray(planner[kind]))
        throw new Error('Invalid planner data: optional collections must be lists.');
    }
    if (Object.hasOwn(planner, 'settings')) {
      if (
        !object(planner.settings) ||
        Object.values(planner.settings).some((v) => typeof v !== 'string')
      )
        throw new Error('Invalid congregation settings.');
      if (planner.settings.timezone) {
        try {
          new Intl.DateTimeFormat('en', { timeZone: planner.settings.timezone });
        } catch {
          throw new Error('Choose a valid IANA timezone, such as Asia/Manila.');
        }
      }
    }
    for (const kind of [
      'services',
      'team',
      'songs',
      'ministry_teams',
      'team_events',
      'program_templates',
      'lesson_quarters',
    ]) {
      const ids = new Set();
      for (const record of planner[kind] || []) {
        if (
          !object(record) ||
          typeof record.id !== 'string' ||
          !recordId.test(record.id) ||
          ids.has(record.id)
        )
          throw new Error('Invalid or duplicate record ID.');
        ids.add(record.id);
        for (const [key, value] of Object.entries(record)) {
          if (key === 'is_public') {
            if (typeof value !== 'boolean')
              throw new Error('Publication visibility must be a boolean.');
          } else if (
            ['services', 'program_templates'].includes(kind) &&
            ['program', 'assignments'].includes(key)
          ) {
            if (!Array.isArray(value)) throw new Error('Service program must be a list.');
          } else if (kind === 'team' && key === 'ministry_team_ids') {
            if (
              !Array.isArray(value) ||
              value.some((teamId) => typeof teamId !== 'string' || !recordId.test(teamId)) ||
              new Set(value).size !== value.length
            )
              throw new Error('Choose valid, non-duplicate ministry teams.');
          } else if (typeof value !== 'string') throw new Error('Invalid record field.');
        }
        const name = ['team', 'ministry_teams'].includes(kind) ? record.name : record.title;
        if (typeof name !== 'string' || !name.trim())
          throw new Error('Please enter a record name.');
        if (kind === 'team') {
          if (record.person_type && !['volunteer', 'participant'].includes(record.person_type))
            throw new Error('Choose volunteer or participant.');
          const availability = (record.availability || '')
            .split(',')
            .map((day) => day.trim())
            .filter(Boolean);
          if (
            availability.some((day) => !weekdays.includes(day)) ||
            new Set(availability).size !== availability.length
          )
            throw new Error('Choose valid, non-duplicate availability days.');
          const roles = (record.serving_roles || '')
            .split(',')
            .map((role) => role.trim())
            .filter(Boolean);
          if (roles.some((role) => role.length > 120) || new Set(roles).size !== roles.length)
            throw new Error('Choose valid, non-duplicate volunteer roles.');
          const blackouts = (record.blackout_dates || '')
            .split(',')
            .map((day) => day.trim())
            .filter(Boolean);
          if (
            blackouts.length > 100 ||
            blackouts.some((day) => !validDate(day)) ||
            new Set(blackouts).size !== blackouts.length
          )
            throw new Error('Enter up to 100 unique blackout dates in YYYY-MM-DD format.');
          if (record.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email))
            throw new Error('Enter the volunteer’s Google sign-in email.');
        }
        if (kind === 'team_events') {
          if (typeof record.team_id !== 'string' || !recordId.test(record.team_id))
            throw new Error('Choose a ministry team for this event.');
          if (!validDate(record.date))
            throw new Error('Choose a valid calendar date for the team event.');
          if (!validTime(record.time))
            throw new Error('Choose a valid event time from 00:00 to 23:59.');
        }
        if (!['services', 'program_templates'].includes(kind)) continue;
        if (kind === 'services' && !validDate(record.date))
          throw new Error('Choose a valid calendar date for the service.');
        if (!validTime(record.time))
          throw new Error('Choose a valid service time from 00:00 to 23:59.');
        if (!Array.isArray(record.program)) throw new Error('Service program must be a list.');
        if (record.arrival_time && !validTime(record.arrival_time))
          throw new Error('Choose a valid arrival time.');
        if (Object.hasOwn(record, 'assignments') && !Array.isArray(record.assignments))
          throw new Error('Service assignments must be a list.');
        for (const item of record.program) {
          if (
            !object(item) ||
            typeof item.title !== 'string' ||
            !item.title.trim() ||
            typeof item.person !== 'string'
          )
            throw new Error('Invalid program item.');
          duration(item.minutes);
          for (const key of ['hymn_number', 'hymn_title', 'scripture', 'cue', 'assignment_id']) {
            if (Object.hasOwn(item, key) && typeof item[key] !== 'string')
              throw new Error('Invalid program detail.');
          }
          if (
            Object.hasOwn(item, 'public_assignment') &&
            typeof item.public_assignment !== 'boolean'
          )
            throw new Error('Assignment visibility must be a boolean.');
        }
        const assignmentIds = new Set(),
          assignmentSlots = new Set();
        for (const assignment of record.assignments || []) {
          if (
            !object(assignment) ||
            typeof assignment.id !== 'string' ||
            !recordId.test(assignment.id) ||
            assignmentIds.has(assignment.id) ||
            typeof assignment.role !== 'string' ||
            !assignment.role.trim() ||
            assignment.role.length > 120 ||
            typeof assignment.member_id !== 'string' ||
            (assignment.member_id !== '' && !recordId.test(assignment.member_id))
          )
            throw new Error('Invalid service team assignment.');
          const slot = `${assignment.role}:${assignment.member_id}:${assignment.class_id || ''}`;
          if (assignment.member_id && assignmentSlots.has(slot))
            throw new Error('A volunteer can only be assigned once to the same role in a service.');
          assignmentIds.add(assignment.id);
          assignmentSlots.add(slot);
          if (
            Object.hasOwn(assignment, 'status') &&
            !['open', 'awaiting', 'confirmed', 'declined'].includes(assignment.status)
          )
            throw new Error('Invalid assignment status.');
          if (assignment.arrival_time && !validTime(assignment.arrival_time))
            throw new Error('Choose a valid arrival time.');
          for (const key of ['class_id', 'class_name', 'arrival_time', 'responded_at']) {
            if (Object.hasOwn(assignment, key) && typeof assignment[key] !== 'string')
              throw new Error('Invalid assignment detail.');
          }
          if (Object.hasOwn(assignment, 'optional') && typeof assignment.optional !== 'boolean')
            throw new Error('Invalid optional role.');
        }
      }
    }
    const ministryTeamIds = new Set((planner.ministry_teams || []).map((record) => record.id));
    for (const person of planner.team) {
      if ((person.ministry_team_ids || []).some((teamId) => !ministryTeamIds.has(teamId)))
        throw new Error('A volunteer is assigned to a ministry team that no longer exists.');
    }
    if ((planner.team_events || []).some((event) => !ministryTeamIds.has(event.team_id)))
      throw new Error('A team schedule event belongs to a ministry team that no longer exists.');
    const emails = planner.team.map((person) => person.email?.trim().toLowerCase()).filter(Boolean);
    if (new Set(emails).size !== emails.length)
      throw new Error('Each volunteer needs a unique sign-in email.');
    return planner;
  }

  /** Enforce exact response keys at each level of the public data contract. */
  function exactFields(value, required, optional = []) {
    if (
      !object(value) ||
      required.some((key) => !Object.hasOwn(value, key)) ||
      Object.keys(value).some((key) => !required.includes(key) && !optional.includes(key))
    ) {
      throw new Error(
        'The public schedule response is invalid. Ask an administrator to check the public-view migration.',
      );
    }
  }

  /** Validate the public schedule allowlist returned by the database RPC. */
  function validatePublic(planner) {
    exactFields(planner, ['services']);
    if (!Array.isArray(planner.services)) throw new Error('Invalid public schedule lists.');
    const ids = new Set();
    for (const record of planner.services) {
      exactFields(record, ['id', 'title', 'date', 'time', 'theme', 'location', 'program']);
      if (
        typeof record.id !== 'string' ||
        !recordId.test(record.id) ||
        ids.has(record.id) ||
        typeof record.title !== 'string' ||
        !record.title.trim()
      )
        throw new Error('Invalid public record.');
      ids.add(record.id);
      if (
        !validDate(record.date) ||
        !validTime(record.time) ||
        typeof record.theme !== 'string' ||
        typeof record.location !== 'string' ||
        !Array.isArray(record.program)
      )
        throw new Error('Invalid public service.');
      for (const item of record.program) {
        exactFields(
          item,
          ['title', 'minutes'],
          ['person', 'hymn_number', 'hymn_title', 'scripture'],
        );
        if (
          typeof item.title !== 'string' ||
          !item.title.trim() ||
          typeof item.minutes !== 'number' ||
          (Object.hasOwn(item, 'person') && typeof item.person !== 'string')
        )
          throw new Error('Invalid public program item.');
        duration(item.minutes);
        for (const key of ['hymn_number', 'hymn_title', 'scripture']) {
          if (Object.hasOwn(item, key) && typeof item[key] !== 'string')
            throw new Error('Invalid public program detail.');
        }
      }
    }
    return planner;
  }

  /** Format a valid date for display without accepting impossible dates. */
  const date = (value) =>
    validDate(value)
      ? new Date(`${value}T12:00:00`).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : 'Date unavailable';
  /** Return a readable error message or a safe fallback string. */
  const message = (error, fallback = 'Something went wrong. Please try again.') =>
    typeof error?.message === 'string' ? error.message : fallback;

  const contactKeys = new Set([
    'contact',
    'phone',
    'phone_number',
    'contact_number',
    'mobile',
    'telephone',
  ]);
  function redactContacts(value) {
    if (Array.isArray(value)) return value.map(redactContacts);
    if (object(value))
      return Object.fromEntries(
        Object.entries(value)
          .filter(([key]) => !contactKeys.has(key.toLowerCase()))
          .map(([key, entry]) => [key, redactContacts(entry)]),
      );
    return value;
  }
  function backup(planner, includeContacts) {
    validate(planner);
    return includeContacts && !planner.contacts_redacted
      ? JSON.parse(JSON.stringify(planner))
      : { ...redactContacts(planner), contacts_redacted: true };
  }
  window.GatherPlanner = Object.freeze({
    empty,
    localDate,
    serviceLifecycle,
    duration,
    validate,
    validatePublic,
    date,
    message,
    serviceRoles,
    weekdays,
    availabilityStatus,
    redactContacts,
    backup,
  });
})();
