import { useEffect, useMemo, useRef, useState } from 'react';
import { GatherPlanner } from '../lib/gather.js';
import { programTemplates, sabbathDate, timezone, assignmentConflicts } from '../lib/sabbath.js';

/** Field definitions drive the shared add/edit form for every planner record type. */
export const fieldsByKind = {
  services: [
    ['title', 'Service name', 'text'],
    ['date', 'Date', 'date'],
    ['time', 'Start time', 'time'],
    ['arrival_time', 'Default arrival time (optional)', 'time'],
    ['theme', 'Theme', 'text'],
    ['location', 'Church member location', 'text'],
    ['notes', 'Preparation notes', 'textarea'],
    ['tech_notes', 'Tech crew notes', 'textarea'],
    ['is_public', 'Publish this schedule, theme, and program for visitors', 'checkbox'],
    ['public_location', 'Public attendance location (optional)', 'text'],
  ],
  team: [
    ['name', 'Full name', 'text'],
    ['role', 'Primary role', 'text'],
    ['ministry', 'Serving area (optional)', 'text'],
    ['contact', 'Contact number (admins and editors only)', 'tel'],
    ['email', 'Google sign-in email (for assignment replies)', 'email'],
    ['blackout_dates', 'Blackout dates', 'textarea'],
  ],
  participants: [
    ['name', 'Full name', 'text'],
    ['serving_roles', 'Can serve as', 'text'],
    ['contact', 'Contact number (admins and editors only)', 'tel'],
    ['email', 'Google sign-in email (for assignment replies)', 'email'],
    ['blackout_dates', 'Blackout dates', 'textarea'],
  ],
  assignment: [
    ['role', 'Service role', 'text'],
    ['member_id', 'Volunteer / participant', 'team-member'],
    ['arrival_time', 'Arrival time (optional)', 'time'],
    ['status', 'Reply status', 'assignment-status'],
    ['optional', 'Optional role', 'checkbox'],
  ],
  copy: [
    ['date', 'New service date', 'date'],
    ['copy_volunteers', 'Copy volunteers and ask for fresh confirmations', 'checkbox'],
  ],
  settings: [
    ['congregation_name', 'Congregation name', 'text'],
    ['timezone', 'Congregation timezone (IANA)', 'text'],
  ],
  lesson_quarters: [
    ['title', 'Quarter / resource name', 'text'],
    ['resource', 'Lesson resource (title or URL)', 'text'],
  ],
  school_class: [
    ['name', 'Class name', 'text'],
    ['teacher', 'Teacher', 'team-member'],
    ['substitute', 'Substitute (optional)', 'team-member'],
  ],
  lesson: [
    ['lesson_quarter_id', 'Quarter’s lesson resource', 'lesson-quarter'],
    ['lesson_topic', 'This week’s topic', 'text'],
  ],
  item: [
    ['title', 'Program item', 'text'],
    ['minutes', 'Duration in minutes', 'number'],
    ['person', 'Assigned participant / volunteer', 'text'],
    ['assignment_id', 'Use a service assignment (optional)', 'assignment-slot'],
    ['hymn_number', 'Hymn number', 'text'],
    ['hymn_title', 'Hymn title', 'text'],
    ['scripture', 'Scripture reference', 'text'],
    ['cue', 'Platform cue (leaders only)', 'textarea'],
    [
      'public_assignment',
      'Show this assignment in the public program when its service is published',
      'checkbox',
    ],
  ],
};

const titles = {
  services: 'service',
  team: 'volunteer',
  participants: 'participant',
  assignment: 'service assignment',
  item: 'program item',
  copy: 'copy of service',
  settings: 'congregation settings',
  lesson_quarters: 'lesson resource',
  school_class: 'Sabbath School class',
  lesson: 'weekly lesson',
};

/** Open the correct native dialog and populate fields for the selected record. */
export default function PlannerDialog({
  editing,
  planner,
  selectedService,
  saving,
  error,
  onClose,
  onSubmit,
}) {
  const dialogRef = useRef(null);
  const errorRef = useRef(null);
  const [templateId, setTemplateId] = useState('sabbath-school');
  const [chosenMember, setChosenMember] = useState('');
  const [draftDate, setDraftDate] = useState('');
  const fields = editing ? fieldsByKind[editing.kind] : [];
  const templates = programTemplates(planner);
  const value = useMemo(
    () =>
      editing?.kind === 'services' && !editing.id
        ? {
            ...templates.find((t) => t.id === templateId),
            date: sabbathDate(new Date(), timezone(planner)),
            ...editing.seed,
            ...(draftDate ? { date: draftDate } : {}),
          }
        : getValue(editing, planner, selectedService),
    [editing, planner, selectedService, templateId, draftDate],
  );
  useEffect(() => {
    setChosenMember('');
    setDraftDate('');
    setTemplateId('sabbath-school');
  }, [editing]);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (editing && !dialog.open) dialog.showModal();
    if (!editing && dialog.open) dialog.close();
  }, [editing]);

  if (!editing) {
    return <dialog ref={dialogRef} />;
  }

  const heading =
    { copy: 'Copy service', settings: 'Congregation settings', lesson: 'Weekly lesson' }[
      editing.kind
    ] || `${editing.id || editing.index !== null ? 'Edit' : 'Add'} ${titles[editing.kind]}`;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="planner-dialog-title"
      aria-describedby={error ? 'planner-dialog-error' : undefined}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
    >
      <form
        key={`${editing.kind}-${editing.id || editing.index || 'new'}-${templateId}`}
        onSubmit={onSubmit}
      >
        <div className="modalhead">
          <h2 id="planner-dialog-title">{heading}</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="form-fields">
          {error && (
            <p
              id="planner-dialog-error"
              className="notice"
              role="alert"
              tabIndex={-1}
              ref={errorRef}
            >
              {error}
            </p>
          )}
          {editing.kind === 'services' && !editing.id && (
            <label>
              Start from a program
              <select
                name="template_id"
                value={templateId}
                onChange={(e) => {
                  setDraftDate(e.target.form.elements.namedItem('date').value);
                  setTemplateId(e.target.value);
                }}
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
                <option value="">Blank service</option>
              </select>
            </label>
          )}
          {fields.map(([key, label, type], index) => (
            <Field
              key={key}
              field={fields[index]}
              value={
                key === 'status'
                  ? value[key] || (value.member_id ? 'awaiting' : 'open')
                  : value[key]
              }
              planner={planner}
              serviceDate={editing.kind === 'assignment' ? selectedService?.date : ''}
              selectedService={selectedService}
              onMemberChange={setChosenMember}
              required={isRequired(key, editing.kind)}
            />
          ))}
          {editing.kind === 'assignment' &&
            chosenMember &&
            assignmentConflicts(planner, selectedService, {
              ...value,
              id: value.id || 'new',
              member_id: chosenMember,
              status: 'awaiting',
            }).map((conflict) => (
              <p className="notice" role="status" key={conflict}>
                Overlapping assignment: {conflict}
              </p>
            ))}
          {editing.kind === 'services' && (
            <p className="field-help">
              Visitors see only the public attendance location above. Preparation notes, tech notes,
              and team assignments stay within your church.
            </p>
          )}
          {['team', 'participants'].includes(editing.kind) && (
            <p className="field-help">
              Add the person’s Google sign-in email to enable assignment replies. Contact numbers
              are visible only to admins and editors. Blackout dates apply to specific dates.
            </p>
          )}
          <datalist id="volunteer-names">
            {planner.team.map((person) => (
              <option key={person.id} value={person.name}>
                {person.role}
              </option>
            ))}
          </datalist>
        </div>
        <button className="primary" type="submit" disabled={saving}>
          Save changes
        </button>
      </form>
    </dialog>
  );
}

/** Render a field using the input control declared in `fieldsByKind`. */
function Field({
  field: [key, label, type],
  value,
  planner,
  serviceDate,
  selectedService,
  onMemberChange,
  required,
}) {
  if (['assignment-status', 'assignment-slot', 'lesson-quarter'].includes(type)) {
    const options =
      type === 'assignment-status'
        ? [
            ['open', 'Open'],
            ['awaiting', 'Awaiting reply'],
            ['confirmed', 'Confirmed'],
            ['declined', 'Declined — replacement needed'],
          ]
        : type === 'assignment-slot'
          ? (selectedService?.assignments || []).map((a) => [
              a.id,
              `${a.class_name ? `${a.class_name} · ` : ''}${a.role}`,
            ])
          : (planner.lesson_quarters || []).map((q) => [q.id, q.title]);
    return (
      <label>
        {label}
        <select name={key} defaultValue={value || (type === 'assignment-status' ? 'open' : '')}>
          {type !== 'assignment-status' && <option value="">None</option>}
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (type === 'checkbox') {
    return (
      <label className="visibility-field">
        <input name={key} type="checkbox" value="on" defaultChecked={value === true} />
        <span>{label}</span>
      </label>
    );
  }

  if (type === 'team-member') {
    return (
      <label>
        {label}
        <select
          name={key}
          defaultValue={value || ''}
          onChange={(event) => onMemberChange?.(event.target.value)}
        >
          <option value="">Unassigned</option>
          {planner.team.map((person) => {
            const status = GatherPlanner.availabilityStatus(person, serviceDate);
            const roleNote =
              person.person_type === 'participant' && person.serving_roles
                ? ` (${person.serving_roles})`
                : '';
            const availabilityNote = status.available ? '' : ` (${status.reason})`;
            return (
              <option key={person.id} value={person.id}>
                {person.name}
                {person.person_type === 'participant' ? ' — Participant' : ' — Volunteer'}
                {roleNote}
                {availabilityNote}
              </option>
            );
          })}
        </select>
        <span className="field-help">
          Unavailable dates are shown as a reminder. Confirm assignments with the volunteer.
        </span>
      </label>
    );
  }

  if (type === 'textarea') {
    return (
      <label>
        {label}
        <textarea
          name={key}
          defaultValue={value || ''}
          placeholder={key === 'blackout_dates' ? 'YYYY-MM-DD, YYYY-MM-DD' : undefined}
          maxLength={key === 'tech_notes' || key === 'notes' ? 4000 : undefined}
          required={required}
        />
        {key === 'blackout_dates' && (
          <span className="field-help">Use comma-separated YYYY-MM-DD dates.</span>
        )}
      </label>
    );
  }

  return (
    <label>
      {label}
      <input
        name={key}
        type={type}
        defaultValue={value ?? ''}
        required={required}
        min={type === 'number' ? 1 : undefined}
        max={type === 'number' ? 300 : undefined}
        list={key === 'person' ? 'volunteer-names' : undefined}
        inputMode={type === 'tel' ? 'tel' : undefined}
        autoComplete={
          type === 'tel' ? 'tel' : key === 'email' ? 'email' : key === 'name' ? 'name' : 'off'
        }
        spellCheck={key === 'email' ? false : undefined}
        placeholder={
          key === 'serving_roles'
            ? 'Speaker, Teacher, Prayer leader, Scripture reader, Song leader, Special music'
            : undefined
        }
      />
      {key === 'serving_roles' && (
        <span className="field-help">
          Enter this participant’s program roles, separated by commas. Use the names your
          congregation prefers.
        </span>
      )}
    </label>
  );
}

/** Keep native form validation aligned with each record's required fields. */
function isRequired(key, kind) {
  if (kind === 'services') return ['title', 'date', 'time'].includes(key);
  if (kind === 'team') return ['name', 'contact'].includes(key);
  if (kind === 'participants') return ['name', 'contact', 'serving_roles'].includes(key);
  if (kind === 'assignment') return key === 'role';
  if (kind === 'copy') return key === 'date';
  if (kind === 'settings') return ['congregation_name', 'timezone'].includes(key);
  if (kind === 'school_class') return key === 'name';
  if (kind === 'lesson_quarters') return ['title', 'resource'].includes(key);
  if (kind === 'item') return ['title', 'minutes'].includes(key);
  return false;
}

/** Find the existing value for edit mode; new records start with empty values. */
function getValue(editing, planner, selectedService) {
  if (!editing) return {};
  if (editing.kind === 'settings') return planner.settings || { timezone: timezone(planner) };
  if (editing.kind === 'copy') return editing.seed || {};
  if (editing.kind === 'school_class') return {};
  if (editing.kind === 'lesson') return selectedService || {};
  if (editing.kind === 'item') return selectedService?.program[editing.index] || {};
  if (editing.kind === 'assignment')
    return (selectedService?.assignments || [])[editing.index] || {};
  return (
    (planner[editing.kind === 'participants' ? 'team' : editing.kind] || []).find(
      (record) => record.id === editing.id,
    ) ||
    editing.seed ||
    {}
  );
}
