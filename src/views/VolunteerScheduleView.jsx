import { CalendarTable, MonthControls, ViewHeading } from './PlannerViews.jsx';
import { formatDate, monthLabel } from '../lib/gather.js';
import { churchDate, timezone, stateLabel, volunteerScheduleEntries } from '../lib/sabbath.js';

export default function VolunteerScheduleView({
  planner,
  canEdit,
  now,
  month,
  volunteerId,
  status,
  onStatus,
  onVolunteer,
  onChangeMonth,
  onOpenAssignment,
  onAddService,
  onAddVolunteer,
}) {
  const people = [...planner.team].sort((a, b) => a.name.localeCompare(b.name));
  const person = people.find((p) => p.id === volunteerId);
  const entries = volunteerScheduleEntries(planner, {
    month,
    volunteerId: person?.id || '',
    status,
  });
  const openEntry = (entry) => onOpenAssignment(entry.service_id, entry.assignment_id);

  return (
    <>
      <ViewHeading
        title="Volunteer schedule"
        subtitle="See volunteer and participant assignments, arrival times, and replies."
      >
        {canEdit && (
          <button className="primary" onClick={onAddService}>
            + Plan a service
          </button>
        )}
      </ViewHeading>
      <section className="panel volunteer-schedule-panel">
        <div className="volunteer-schedule-toolbar">
          <label htmlFor="schedule-volunteer">
            Volunteer
            <select
              id="schedule-volunteer"
              value={person?.id || ''}
              onChange={(e) => onVolunteer(e.target.value)}
            >
              <option value="">All volunteers and participants</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label htmlFor="schedule-status">
            Reply status
            <select id="schedule-status" value={status} onChange={(e) => onStatus(e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(stateLabel).map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="panelhead calendar-panelhead">
          <div>
            <span className="calendar-context">
              {person ? `${person.name}’s schedule` : 'All volunteer assignments'}
            </span>
            <h2>{monthLabel(month)}</h2>
          </div>
          <MonthControls onChangeMonth={onChangeMonth} />
        </div>
        <p className="calendar-help" role="status">
          {entries.length} {entries.length === 1 ? 'assignment' : 'assignments'} this month ·{' '}
          {timezone(planner)}
        </p>
        <CalendarTable
          month={month}
          today={churchDate(now, timezone(planner))}
          records={entries}
          getDate={(entry) => entry.date}
          getTitle={(entry) =>
            `${entry.volunteer_name} · ${entry.role} · ${stateLabel[entry.status]}`
          }
          getTime={(entry) => entry.time}
          onOpen={(id) => {
            const entry = entries.find((e) => e.id === id);
            if (entry) openEntry(entry);
          }}
          label="Volunteer assignments"
        />
      </section>
      <section className="panel volunteer-schedule-list" aria-label="Volunteer assignment details">
        <div className="panelhead">
          <h2>{person ? `${person.name}’s assignments` : 'Assignments this month'}</h2>
        </div>
        {entries.map((entry) => (
          <article className="volunteer-schedule-row" key={entry.id}>
            <div className="volunteer-schedule-info">
              <span className="tag">
                {formatDate(entry.date)} · {entry.time}
              </span>
              <h3>{entry.volunteer_name}</h3>
              <p>
                {entry.service_title} · {entry.role}
                {entry.optional ? ' (optional)' : ''}
              </p>
              {entry.volunteer_id && <p>Arrive at {entry.arrival_time}</p>}
              <span className={`reply-status reply-${entry.status}`}>
                {stateLabel[entry.status]}
              </span>
              {entry.conflicts.map((conflict) => (
                <p className="schedule-conflict" key={conflict}>
                  Overlaps {conflict}
                </p>
              ))}
            </div>
            <button className="secondary" onClick={() => openEntry(entry)}>
              {canEdit ? 'Assign / update' : 'Open service'}
            </button>
          </article>
        ))}
        {!entries.length && (
          <div className="schedule-empty">
            <p>
              {person || status
                ? 'No assignments match these filters this month.'
                : 'No volunteer assignments planned this month. Open a service and add the roles and volunteers it needs.'}
            </p>
            {(person || status) && (
              <button
                className="secondary"
                onClick={() => {
                  onVolunteer('');
                  onStatus('');
                }}
              >
                Clear filters
              </button>
            )}
            {!planner.team.length && canEdit && (
              <button className="secondary" onClick={onAddVolunteer}>
                Add a volunteer
              </button>
            )}
          </div>
        )}
      </section>
    </>
  );
}
