import { useState } from 'react';
import { formatDate } from '../lib/gather.js';
import { followWorkspaceLink } from '../routes/routeConfig.js';
import {
  thisSabbath,
  staffingSummary,
  assignmentState,
  stateLabel,
  roleLabel,
  timezone,
  programTemplates,
  churchDate,
  assignmentConflicts,
  bulletin,
  addDays,
} from '../lib/sabbath.js';

export function ThisSabbath({
  planner,
  now,
  canEdit,
  onPlan,
  onOpen,
  onAssign,
  onSettings,
  onCopy,
  getHref,
}) {
  const { date, programs } = thisSabbath(planner, now);
  const previous = planner.services.filter((s) => s.date === addDays(date, -7));
  return (
    <section className="panel sabbath-panel" aria-labelledby="this-sabbath-heading">
      <div className="panelhead">
        <div>
          <h2 id="this-sabbath-heading">Planned programs</h2>
          <p>
            {programs.length
              ? `${programs.length} ${programs.length === 1 ? 'program' : 'programs'} for your congregation`
              : 'Your Sabbath starts here'}
          </p>
        </div>
        {canEdit && (
          <button className="textbutton" type="button" onClick={onSettings}>
            Congregation settings
          </button>
        )}
      </div>
      {programs.map((service) => {
        const summary = staffingSummary(service, planner);
        return (
          <article
            className="sabbath-program"
            key={service.id}
            data-service-id={service.id}
            aria-label={service.title}
          >
            <time dateTime={`${service.date}T${service.time}`}>{service.time}</time>
            <div className="rowinfo">
              <a
                className="textbutton program-name"
                href={getHref({ view: 'program', serviceId: service.id, section: 'program' })}
                onClick={(event) => followWorkspaceLink(event, () => onOpen(service.id))}
              >
                {service.title}
              </a>
              {(!summary.awaiting.length || summary.needs.length > 0) && (
                <p className="sabbath-coverage">
                  {summary.needs.length
                    ? `${summary.needs.length} ${summary.needs.length === 1 ? 'role needs' : 'roles need'} attention`
                    : summary.text}
                </p>
              )}
              <div className="sabbath-attention">
                {[...summary.needs]
                  .sort(
                    (a, b) =>
                      Number(assignmentState(b, planner) === 'declined') -
                      Number(assignmentState(a, planner) === 'declined'),
                  )
                  .slice(0, 3)
                  .map((a) => (
                    <button
                      className="secondary"
                      key={a.id}
                      onClick={() => onAssign(service.id, a.id)}
                    >
                      {roleLabel(a)} needed
                      {assignmentState(a, planner) === 'declined' && (
                        <small>Declined · find a replacement</small>
                      )}
                    </button>
                  ))}
                {summary.needs.length > 3 && (
                  <button className="textbutton" onClick={() => onOpen(service.id, 'staffing')}>
                    View all {summary.needs.length} open roles
                  </button>
                )}
                {!!summary.awaiting.length && (
                  <details className="awaiting-replies">
                    <summary>
                      {summary.awaiting.length} {summary.awaiting.length === 1 ? 'role' : 'roles'}{' '}
                      awaiting reply
                    </summary>
                    {summary.awaiting.map((a) => (
                      <button
                        className="textbutton"
                        key={a.id}
                        onClick={() => onAssign(service.id, a.id)}
                      >
                        {roleLabel(a)} awaiting reply
                      </button>
                    ))}
                  </details>
                )}
                {summary.conflicts.map((a) => (
                  <button
                    className="textbutton schedule-conflict"
                    key={`conflict-${a.id}`}
                    onClick={() => onAssign(service.id, a.id)}
                  >
                    {roleLabel(a)} scheduling conflict
                  </button>
                ))}
              </div>
            </div>
          </article>
        );
      })}
      {!programs.length && (
        <div className="sabbath-empty">
          <p>No programs planned for this Sabbath yet.</p>
          {canEdit && (
            <button className="primary" onClick={() => onPlan(date)}>
              Plan this Sabbath
            </button>
          )}
        </div>
      )}
      {canEdit && !!previous.length && (
        <details className="sabbath-copy">
          <summary>Copy last Sabbath’s plan</summary>
          <div className="actions">
            {previous.map((service) => (
              <button className="secondary" key={service.id} onClick={() => onCopy(service)}>
                Copy {service.title}
              </button>
            ))}
          </div>
        </details>
      )}
    </section>
  );
}

export function AssignmentStatus({ assignment, service, planner }) {
  const person = planner.team.find((p) => p.id === assignment.member_id);
  const state = assignmentState(assignment, planner);
  const conflicts = assignmentConflicts(planner, service, assignment);
  return (
    <div className="assignment-detail">
      <strong>{person?.name || 'Unassigned'}</strong>
      <span className={`reply-status reply-${state}`}>{stateLabel[state]}</span>
      {person && (
        <small>Arrive {assignment.arrival_time || service.arrival_time || service.time}</small>
      )}
      {conflicts.map((c) => (
        <small className="schedule-conflict" key={c}>
          Overlaps {c}
        </small>
      ))}
    </div>
  );
}

/** One compact assignment row reused by service staffing and Sabbath School classes. */
export function AssignmentRow({ assignment, service, planner, conflict, onEdit, onRemove }) {
  const label = roleLabel(assignment);
  const assigned = planner.team.some((p) => p.id === assignment.member_id);
  return (
    <section className="assignment-row" id={`assignment-${assignment.id}`} aria-label={label}>
      <div className="assignment-role-name">
        <strong>{label}</strong>
        {assignment.optional && <small>Optional</small>}
        {conflict && <small className="schedule-conflict">{conflict}</small>}
      </div>
      <AssignmentStatus assignment={assignment} service={service} planner={planner} />
      {onEdit && (
        <div className="assignment-actions">
          <button
            className="secondary"
            type="button"
            onClick={onEdit}
            aria-label={`${assigned ? 'Change' : 'Assign'} ${label}`}
          >
            {assigned ? 'Change' : 'Assign'}
          </button>
          {onRemove && (
            <details className="role-overflow">
              <summary aria-label={`More actions for ${label}`}>More</summary>
              <div className="role-menu">
                <button className="textbutton" type="button" onClick={onRemove}>
                  Remove role
                </button>
              </div>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

export function MyAssignmentsView({ planner, user, now, onRespond, saving }) {
  const [error, setError] = useState('');
  const today = churchDate(now, timezone(planner));
  const people = planner.team.filter(
    (p) => p.email && p.email.trim().toLowerCase() === user?.email?.trim().toLowerCase(),
  );
  const records = planner.services
    .filter((s) => s.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
    .flatMap((service) =>
      (service.assignments || [])
        .filter((a) => people.some((p) => p.id === a.member_id))
        .map((assignment) => ({ service, assignment })),
    );
  const reply = async (service, assignment, response) => {
    setError('');
    try {
      await onRespond(service, assignment, response);
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <>
      <div className="heading">
        <div>
          <h1>My assignments</h1>
          <p>Your upcoming invitations · {timezone(planner)}</p>
        </div>
      </div>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {!people.length && (
        <div className="panel">
          <h2>Connect your volunteer record</h2>
          <p>
            Ask a coordinator to add your Google sign-in email, {user?.email}, to your volunteer
            record.
          </p>
        </div>
      )}
      {!!people.length && !records.length && (
        <div className="empty">You have no upcoming assignments.</div>
      )}
      <div className="grid my-assignments">
        {records.map(({ service, assignment }) => (
          <article className="card" key={`${service.id}-${assignment.id}`}>
            <span className="eyebrow">{formatDate(service.date)}</span>
            <h2>{roleLabel(assignment)}</h2>
            <p>
              {service.title} · Starts {service.time}
            </p>
            <p className="arrival-time">
              Please arrive at {assignment.arrival_time || service.arrival_time || service.time}
            </p>
            <AssignmentStatus assignment={assignment} service={service} planner={planner} />
            <div className="actions reply-actions">
              <button
                className="primary"
                disabled={saving || assignmentState(assignment, planner) === 'confirmed'}
                onClick={() => reply(service, assignment, 'confirmed')}
              >
                Accept
              </button>
              <button
                className="secondary"
                disabled={saving || assignmentState(assignment, planner) === 'declined'}
                onClick={() => reply(service, assignment, 'declined')}
              >
                Decline
              </button>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

export function LessonPanel({
  service,
  planner,
  canEdit,
  onLesson,
  onAddQuarter,
  onEditQuarter,
  onAddClass,
  onAssignment,
}) {
  const quarter = (planner.lesson_quarters || []).find((q) => q.id === service.lesson_quarter_id);
  const classes = (service.assignments || []).filter((a) => a.class_id && a.role === 'Teacher');
  return (
    <section className="panel-subsection school-panel">
      <div className="panelhead">
        <div>
          <h2>Classes &amp; lesson</h2>
        </div>
        {canEdit && (
          <div className="actions">
            <button className="secondary" onClick={onLesson}>
              Weekly lesson
            </button>
            <button className="secondary" onClick={onAddQuarter}>
              Add quarter resource
            </button>
            <button className="primary" onClick={onAddClass}>
              Add class
            </button>
          </div>
        )}
      </div>
      <p>
        <strong>Quarter:</strong> {quarter?.title || 'Choose a lesson resource'}{' '}
        {quarter && canEdit && (
          <button className="textbutton" onClick={() => onEditQuarter(quarter)}>
            Edit resource
          </button>
        )}
      </p>
      {quarter && <p className="lesson-resource">{quarter.resource}</p>}
      <p>
        <strong>Weekly topic:</strong> {service.lesson_topic || 'Not entered yet'}
      </p>
      <div className="class-list">
        {classes.map((teacher) => {
          const substitute = service.assignments.find(
            (a) => a.class_id === teacher.class_id && a.role === 'Substitute',
          );
          return (
            <article className="class-group" key={teacher.class_id}>
              <h3>{teacher.class_name}</h3>
              {[teacher, substitute].filter(Boolean).map((a) => (
                <AssignmentRow
                  key={a.id}
                  assignment={a}
                  service={service}
                  planner={planner}
                  onEdit={canEdit ? () => onAssignment(a.id) : undefined}
                />
              ))}
            </article>
          );
        })}
      </div>
      {!classes.length && (
        <p className="field-help">
          Add each class once, then copy the program for the next Sabbath. Teachers and substitutes
          receive the same invitations as other volunteers.
        </p>
      )}
    </section>
  );
}

export function TemplateLibrary({ planner, canEdit, onSave, saving }) {
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const templates = programTemplates(planner);
  if (!canEdit) return null;
  const update = (key, value) => setEditing({ ...editing, [key]: value });
  const updateItem = (index, key, value) =>
    update(
      'program',
      editing.program.map((p, i) => (i === index ? { ...p, [key]: value } : p)),
    );
  const submit = async (event) => {
    event.preventDefault();
    setError('');
    try {
      if (await onSave(editing)) setEditing(null);
    } catch (e) {
      setError(e.message);
    }
  };
  return (
    <details className="panel template-library">
      <summary>Program templates</summary>
      <div className="panelhead">
        <div>
          <h2>Customize your program orders</h2>
        </div>
      </div>
      <p>
        Choose a template when planning a service. Customize it here, or save a service as a new
        template.
      </p>
      <div className="template-options">
        {templates.map((t) => (
          <button
            className="secondary"
            key={t.id}
            onClick={() => {
              setEditing(structuredClone(t));
              setError('');
            }}
          >
            {t.title} · {t.time}
            <span>Customize</span>
          </button>
        ))}
      </div>
      {editing && (
        <form className="template-editor" onSubmit={submit}>
          <h3>Customize {editing.title}</h3>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          <div className="form-grid">
            <label>
              Program name
              <input
                required
                value={editing.title}
                onChange={(e) => update('title', e.target.value)}
              />
            </label>
            <label>
              Start time
              <input
                type="time"
                required
                value={editing.time}
                onChange={(e) => update('time', e.target.value)}
              />
            </label>
          </div>
          <h4>Required roles</h4>
          {editing.assignments.map((a, index) => (
            <div className="template-role" key={a.id}>
              <input
                aria-label={`Role ${index + 1}`}
                required
                maxLength={120}
                value={a.role}
                onChange={(e) =>
                  update(
                    'assignments',
                    editing.assignments.map((r, i) =>
                      i === index ? { ...r, role: e.target.value } : r,
                    ),
                  )
                }
              />
              <button
                type="button"
                className="textbutton"
                onClick={() =>
                  update(
                    'assignments',
                    editing.assignments.filter((_, i) => i !== index),
                  )
                }
              >
                Remove role
              </button>
            </div>
          ))}
          <button
            className="secondary"
            type="button"
            onClick={() =>
              update('assignments', [
                ...editing.assignments,
                { id: crypto.randomUUID(), role: '', member_id: '', status: 'open' },
              ])
            }
          >
            Add role
          </button>
          <h4>Program order</h4>
          {editing.program.map((p, index) => (
            <fieldset className="template-item" key={index}>
              <legend>Item {index + 1}</legend>
              <div className="form-grid">
                <label>
                  Title
                  <input
                    required
                    value={p.title}
                    onChange={(e) => updateItem(index, 'title', e.target.value)}
                  />
                </label>
                <label>
                  Minutes
                  <input
                    type="number"
                    min="1"
                    max="300"
                    required
                    value={p.minutes}
                    onChange={(e) => updateItem(index, 'minutes', Number(e.target.value))}
                  />
                </label>
                {[
                  ['hymn_number', 'Hymn number'],
                  ['hymn_title', 'Hymn title'],
                  ['scripture', 'Scripture reference'],
                  ['cue', 'Platform cue'],
                ].map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      value={p[key] || ''}
                      onChange={(e) => updateItem(index, key, e.target.value)}
                    />
                  </label>
                ))}
              </div>
              <div className="actions">
                <button
                  type="button"
                  className="textbutton"
                  disabled={index === 0}
                  onClick={() => {
                    const items = [...editing.program];
                    [items[index - 1], items[index]] = [items[index], items[index - 1]];
                    update('program', items);
                  }}
                >
                  Move up
                </button>
                <button
                  type="button"
                  className="textbutton"
                  onClick={() =>
                    update(
                      'program',
                      editing.program.filter((_, i) => i !== index),
                    )
                  }
                >
                  Remove item
                </button>
              </div>
            </fieldset>
          ))}
          <div className="actions">
            <button
              className="secondary"
              type="button"
              onClick={() =>
                update('program', [...editing.program, { title: '', minutes: 5, person: '' }])
              }
            >
              Add item
            </button>
            <button className="primary" disabled={saving}>
              Save template
            </button>
            <button type="button" className="secondary" onClick={() => setEditing(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </details>
  );
}

export function Bulletin({ service, planner }) {
  const copy = bulletin(service, planner);
  return (
    <article className="bulletin congregation-copy" aria-label="Congregation bulletin">
      <div className="bulletin-heading">
        <p className="eyebrow">{copy.congregation}</p>
        <h1>{copy.title}</h1>
        <p>
          {formatDate(copy.date)} · {copy.time}
        </p>
        <h2>{copy.theme}</h2>
        <p>Congregation bulletin</p>
      </div>
      <ol>
        {copy.items.map((p, index) => (
          <li key={index}>
            <div>
              <h3>{p.title}</h3>
              {(p.hymn_number || p.hymn_title) && (
                <p>
                  Hymn {p.hymn_number}
                  {p.hymn_number && p.hymn_title ? ' · ' : ''}
                  {p.hymn_title}
                </p>
              )}
              {p.scripture && <p>{p.scripture}</p>}
            </div>
          </li>
        ))}
      </ol>
    </article>
  );
}
