import { useState } from 'react';
import {
  ThisSabbath,
  AssignmentRow,
  TemplateLibrary,
  LessonPanel,
  Bulletin,
} from './SabbathViews.jsx';
import {
  staffingSummary,
  churchDate,
  timezone,
  personType,
  programOrder,
  thisSabbath,
  nextService,
} from '../lib/sabbath.js';
import { followWorkspaceLink } from '../routes/routeConfig.js';
import {
  GatherPlanner,
  formatDate,
  monthLabel,
  scheduleOrder,
  serviceLists,
  churchLifecycle,
} from '../lib/gather.js';

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Standard page heading with an optional right-side action. */
export function ViewHeading({ title, subtitle, children }) {
  return (
    <div className="heading">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

/** Show the public landing page or the approved church calendar and workspace summary. */
export function OverviewView({
  planner,
  privateReady,
  canEdit,
  now,
  month,
  onChangeMonth,
  onAddService,
  onOpenService,
  onNavigate,
  onPlanSabbath,
  onOpenAssignment,
  onSettings,
  onCopy,
  getHref,
}) {
  const current = serviceLists(planner, now).current;
  const next = nextService(planner, now);
  const weekly = thisSabbath(planner, now);
  const progress = weekly.programs.map((service) => ({
    service,
    summary: staffingSummary(service, planner),
  }));
  const nextStep =
    progress.find(({ summary }) => summary.needs.length) ||
    progress.find(({ summary }) => summary.conflicts.length) ||
    progress.find(({ summary }) => summary.awaiting.length) ||
    progress[0];
  const resume = nextStep?.service;
  const resumeSummary = nextStep?.summary;
  const resumeSection =
    canEdit &&
    resumeSummary &&
    (resumeSummary.needs.length || resumeSummary.awaiting.length || resumeSummary.conflicts.length)
      ? 'staffing'
      : 'program';

  if (!privateReady) {
    return (
      <>
        <ViewHeading
          title="Gather for worship."
          subtitle="Explore worship schedules and service programs."
        />
        {next ? (
          <section className="hero">
            <div>
              <span className="eyebrow">COMING TOGETHER NEXT</span>
              <h2>{next.title}</h2>
              <p>
                {formatDate(next.date)} · {next.time} · {serviceLocation(next)}
              </p>
              <button className="secondary" type="button" onClick={() => onOpenService(next.id)}>
                Open service program
              </button>
            </div>
          </section>
        ) : (
          <section className="hero">Check back for the next public worship schedule.</section>
        )}
        <div className="stats public-stats">
          <div className="stat">
            <span>PUBLIC SERVICES</span>
            <b>{current.length}</b>
            <small>Current plans</small>
          </div>
        </div>
        <section className="panel">
          <div className="panelhead">
            <h2>Worship schedules</h2>
            <button className="textbutton" type="button" onClick={() => onNavigate('services')}>
              View all
            </button>
          </div>
          {current.slice(0, 4).map((service) => (
            <ServiceRow key={service.id} service={service} onOpen={onOpenService} />
          ))}
          {!current.length && (
            <p>No current public schedules. Browse past programs in Worship schedules.</p>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      <ViewHeading
        title="This Sabbath"
        subtitle={`${formatDate(weekly.date)} · ${timezone(planner)}`}
      >
        {resume && (
          <a
            className="primary"
            href={getHref({ view: 'program', serviceId: resume.id, section: resumeSection })}
            onClick={(event) =>
              followWorkspaceLink(event, () => onOpenService(resume.id, resumeSection))
            }
          >
            {canEdit ? 'Continue planning' : 'View this Sabbath'}
          </a>
        )}
      </ViewHeading>
      <ThisSabbath
        planner={planner}
        now={now}
        canEdit={canEdit}
        onPlan={onPlanSabbath}
        onOpen={onOpenService}
        onAssign={onOpenAssignment}
        onSettings={onSettings}
        onCopy={onCopy}
        getHref={getHref}
      />
      <PlanCalendar
        planner={planner}
        month={month}
        now={now}
        onChangeMonth={onChangeMonth}
        onOpenService={onOpenService}
      />
    </>
  );
}

/** List current and archived services with search, open, edit, and delete actions. */
export function ServicesView({
  planner,
  privateReady,
  canEdit,
  now,
  range,
  onRange,
  onAdd,
  onEdit,
  onDelete,
  onOpen,
  onCopy,
  onSaveTemplate,
  saving,
}) {
  const lists = serviceLists(planner, now);
  const records = lists[range];
  const message =
    range === 'past'
      ? 'No past programs yet. Services appear here one calendar month after their date.'
      : 'No current plans. Check Past programs for older services.';

  return (
    <>
      <ViewHeading
        title="Service planner"
        subtitle="Make space for worship, fellowship, and prayer."
      >
        {canEdit && (
          <button className="primary" type="button" onClick={onAdd}>
            + Plan a service
          </button>
        )}
      </ViewHeading>
      {privateReady && (
        <TemplateLibrary
          planner={planner}
          canEdit={canEdit}
          onSave={onSaveTemplate}
          saving={saving}
        />
      )}
      <ServiceRange range={range} counts={lists} onChange={onRange} label="Service planner views" />
      <p className="service-list-help">
        {range === 'past'
          ? 'Services move here one calendar month after their date. Open any program to revisit it.'
          : 'Upcoming services and recently finished programs. Older services are kept in Past programs.'}
      </p>
      <SearchableGrid records={records} emptyMessage={message} placeholder="Search service plans">
        {(service) => (
          <ServiceCard
            key={service.id}
            service={service}
            planner={planner}
            now={now}
            privateReady={privateReady}
            canEdit={canEdit}
            onOpen={onOpen}
            onEdit={onEdit}
            onDelete={onDelete}
            onCopy={onCopy}
          />
        )}
      </SearchableGrid>
    </>
  );
}

/** Show the private volunteer directory and individual scheduling preferences. */
export function VolunteerView({
  planner,
  canEdit,
  onAdd,
  onEdit,
  onDelete,
  onSchedule,
  onMove,
  onDirectory,
  getHref,
  directory = 'volunteer',
}) {
  const participant = directory === 'participant';
  const plural = participant ? 'Participants' : 'Volunteers';
  const records = planner.team.filter((person) => personType(person) === directory);
  return (
    <>
      <ViewHeading
        title="People"
        subtitle={
          participant
            ? 'Plan who will take each part of the Sabbath program.'
            : 'Organize the people who support your Sabbath services.'
        }
      >
        {canEdit && (
          <button className="primary" type="button" onClick={onAdd}>
            + Add {directory}
          </button>
        )}
      </ViewHeading>
      <nav className="people-tabs service-sections" aria-label="People directories">
        {[
          ['team', 'Volunteers', 'volunteer'],
          ['participants', 'Participants', 'participant'],
        ].map(([route, label, type]) => (
          <a
            key={route}
            href={getHref({ view: route })}
            aria-current={directory === type ? 'page' : undefined}
            onClick={(event) => followWorkspaceLink(event, () => onDirectory(route))}
          >
            {label}
            <span className="section-count">
              {planner.team.filter((person) => personType(person) === type).length}
            </span>
          </a>
        ))}
      </nav>
      <SearchableGrid
        records={records}
        emptyMessage={`No ${plural.toLowerCase()} yet. Add a ${directory} to get started.`}
        placeholder={`Search ${plural.toLowerCase()}`}
      >
        {(person) => (
          <VolunteerCard
            key={person.id}
            person={person}
            planner={planner}
            canEdit={canEdit}
            onEdit={onEdit}
            onDelete={onDelete}
            onSchedule={onSchedule}
            onMove={onMove}
          />
        )}
      </SearchableGrid>
    </>
  );
}

/** Summarize role coverage and availability conflicts across service plans. */
export function StaffingView({
  planner,
  canEdit,
  now,
  range,
  onRange,
  onOpen,
  onAddService,
  onOpenAssignment,
}) {
  const lists = serviceLists(planner, now);
  const records = lists[range];

  return (
    <>
      <ViewHeading
        title="Service staffing"
        subtitle="See open roles, invitations awaiting reply, confirmations, and replacements."
      >
        {canEdit && (
          <button className="primary" type="button" onClick={onAddService}>
            + Plan a service
          </button>
        )}
      </ViewHeading>
      <ServiceRange
        range={range}
        counts={lists}
        onChange={onRange}
        label="Service staffing views"
      />
      <p className="service-list-help">
        Open a service to assign volunteers, review availability conflicts, and leave team comments.
      </p>
      <SearchableGrid
        records={records}
        emptyMessage={
          range === 'past' ? 'No past service schedules yet.' : 'No current service schedules yet.'
        }
        placeholder="Search service staffing"
      >
        {(service) => (
          <StaffingCard
            key={service.id}
            service={service}
            planner={planner}
            onOpen={onOpen}
            onOpenAssignment={onOpenAssignment}
            canEdit={canEdit}
          />
        )}
      </SearchableGrid>
    </>
  );
}

/** Show a service order, private notes, volunteer assignments, and its member comments. */
export function ProgramView({
  service,
  planner,
  canEdit,
  privateReady,
  now,
  range,
  section: selectedSection,
  onSection,
  onSwitch,
  getHref,
  comments,
  commentsStatus,
  commentsError,
  commentSending,
  commentDraft,
  onDraft,
  onBack,
  onEditService,
  onAddItem,
  onEditItem,
  onRemoveItem,
  onMoveItem,
  onAddAssignment,
  onEditAssignment,
  onRemoveAssignment,
  onRefreshComments,
  onPostComment,
  onCopy,
  onSaveAsTemplate,
  onLesson,
  onAddQuarter,
  onEditQuarter,
  onAddClass,
  onOpenAssignment,
}) {
  const totalMinutes = service.program.reduce((total, item) => total + Number(item.minutes), 0);
  const order = programOrder(service, planner);
  const summary = staffingSummary(service, planner);
  const section = selectedSection === 'staffing' && !privateReady ? 'program' : selectedSection;
  const siblings = planner.services
    .filter((entry) => entry.date === service.date)
    .sort(scheduleOrder);

  return (
    <>
      <div className="program-workspace">
        <ViewHeading
          title={service.title}
          subtitle={`${formatDate(service.date)} · ${service.time} · ${serviceLocation(service)}`}
        />
        {siblings.length > 1 && (
          <label className="service-switcher">
            Another program on this day
            <select value={service.id} onChange={(event) => onSwitch(event.target.value)}>
              {siblings.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.time} — {entry.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <FinishedBanner service={service} planner={planner} now={now} />
        <nav className="service-sections" aria-label="Service sections">
          <a
            href={getHref({ section: 'program' })}
            aria-current={section === 'program' ? 'page' : undefined}
            onClick={(event) => followWorkspaceLink(event, () => onSection('program'))}
          >
            Program
          </a>
          {privateReady && (
            <a
              href={getHref({ section: 'staffing' })}
              aria-current={section === 'staffing' ? 'page' : undefined}
              onClick={(event) => followWorkspaceLink(event, () => onSection('staffing'))}
            >
              Staffing
              {!!summary.needs.length && (
                <span className="section-count">{summary.needs.length} needed</span>
              )}
            </a>
          )}
          <a
            href={getHref({ section: 'bulletin' })}
            aria-current={section === 'bulletin' ? 'page' : undefined}
            onClick={(event) => followWorkspaceLink(event, () => onSection('bulletin'))}
          >
            Preview Bulletin
          </a>
        </nav>
        {section === 'program' && (
          <section className="panel" aria-label="Service program">
            <div className="panelhead">
              <div>
                <h2 className="theme-title">{service.theme || 'Program order'}</h2>
              </div>
              <span className="tag">{totalMinutes} minutes</span>
            </div>
            {order.map((item, index) => (
              <div className="programrow" key={item.id || `${item.title}-${index}`}>
                {privateReady ? (
                  <time dateTime={`${service.date}T${item.time}`}>{item.time}</time>
                ) : (
                  <small>{String(index + 1).padStart(2, '0')}</small>
                )}
                <div>
                  <b>{item.title}</b>
                  <p>
                    {privateReady && item.person ? `${item.person} · ` : ''}
                    {Number(item.minutes)} min
                  </p>
                  {(item.hymn_number || item.hymn_title) && (
                    <p>
                      Hymn {item.hymn_number} {item.hymn_title}
                    </p>
                  )}
                  {item.scripture && <p>{item.scripture}</p>}
                  {privateReady && item.cue && <p className="platform-cue">Cue: {item.cue}</p>}
                </div>
                {canEdit && (
                  <div>
                    <button className="textbutton" type="button" onClick={() => onEditItem(index)}>
                      Edit
                    </button>
                    <button
                      className="textbutton"
                      type="button"
                      onClick={() => onMoveItem(index)}
                      disabled={index === 0}
                      aria-label="Move program item up"
                    >
                      ↑
                    </button>
                    <button
                      className="textbutton"
                      type="button"
                      onClick={() => onRemoveItem(index)}
                      aria-label="Remove program item"
                    >
                      ×
                    </button>
                  </div>
                )}
              </div>
            ))}
            {!service.program.length && <p>The service program will be added here.</p>}
            {canEdit && (
              <div className="actions">
                <button className="secondary" type="button" onClick={onAddItem}>
                  + Add program item
                </button>
                <button className="secondary" type="button" onClick={onEditService}>
                  Edit service
                </button>
                <button className="secondary" type="button" onClick={onCopy}>
                  Copy to another date
                </button>
                <button className="secondary" type="button" onClick={onSaveAsTemplate}>
                  Save as template
                </button>
              </div>
            )}

            {privateReady && (
              <>
                <LessonPanel
                  service={service}
                  planner={planner}
                  canEdit={canEdit}
                  onLesson={onLesson}
                  onAddQuarter={onAddQuarter}
                  onEditQuarter={onEditQuarter}
                  onAddClass={onAddClass}
                  onAssignment={onOpenAssignment}
                />
                <section className="service-notes">
                  <h3>Preparation notes</h3>
                  <p>{service.notes || 'No preparation notes.'}</p>
                  <h3>Tech crew notes</h3>
                  <p>{service.tech_notes || 'No tech crew notes.'}</p>
                </section>
              </>
            )}
          </section>
        )}
        {section === 'staffing' && privateReady && (
          <section className="panel" aria-label="Service staffing">
            <p className="schedule-coverage">{summary.text}</p>
            <AssignmentsPanel
              service={service}
              planner={planner}
              canEdit={canEdit}
              onAdd={onAddAssignment}
              onEdit={onEditAssignment}
              onRemove={onRemoveAssignment}
            />
          </section>
        )}
        {section === 'bulletin' && (
          <section className="panel bulletin-preview" aria-label="Bulletin preview">
            <div className="panelhead">
              <div>
                <h2>Congregation bulletin</h2>
                <p>Program order, hymns, and Scripture readings.</p>
              </div>
              <button className="primary" type="button" onClick={() => window.print()}>
                Print / Save as PDF
              </button>
            </div>
            <Bulletin service={service} planner={planner} />
          </section>
        )}
        {privateReady && section !== 'bulletin' && (
          <CommentsPanel
            comments={comments}
            status={commentsStatus}
            error={commentsError}
            sending={commentSending}
            onRefresh={onRefreshComments}
            onSubmit={onPostComment}
            draft={commentDraft}
            onDraft={onDraft}
          />
        )}
        <a
          className="secondary back"
          href={getHref({ view: range === 'past' ? 'services' : 'overview' })}
          onClick={(event) => followWorkspaceLink(event, onBack)}
        >
          {range === 'past' ? 'Back to service plans' : 'Back to This Sabbath'}
        </a>
      </div>
      <div className="print-bulletin">
        <Bulletin service={service} planner={planner} />
      </div>
    </>
  );
}

/** Build the overview calendar from the selected month's service plans. */
function PlanCalendar({ planner, month, now, onChangeMonth, onOpenService }) {
  const services = planner.services
    .filter((service) => service.date.startsWith(`${month}-`))
    .sort(scheduleOrder);
  return (
    <section className="panel planner-calendar" aria-label="All worship plans">
      <div className="panelhead calendar-panelhead">
        <div>
          <span className="calendar-context">Service calendar</span>
          <h2>{monthLabel(month)}</h2>
        </div>
        <MonthControls onChangeMonth={onChangeMonth} />
      </div>
      <p className="calendar-help">
        {services.length
          ? `${services.length} ${services.length === 1 ? 'plan' : 'plans'} this month. Select a plan to open its program.`
          : 'No plans this month.'}
      </p>
      <CalendarTable
        month={month}
        today={churchDate(now, timezone(planner))}
        records={services}
        getDate={(record) => record.date}
        getTitle={(record) => record.title}
        getTime={(record) => record.time}
        onOpen={onOpenService}
        label="Worship plans"
      />
    </section>
  );
}

/** Group date-based records into an accessible seven-column month grid. */
export function CalendarTable({
  month,
  today,
  records,
  getDate,
  getTitle,
  getTime,
  onOpen,
  label,
}) {
  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = new Date(`${month}-01T00:00:00Z`).getUTCDay();
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    monthNumber - 1
  ];
  const eventsByDate = new Map();

  records.forEach((record) => {
    const date = getDate(record);
    if (!eventsByDate.has(date)) eventsByDate.set(date, []);
    eventsByDate.get(date).push(record);
  });

  const cells = Array.from({ length: firstWeekday }, (_, index) => (
    <td className="calendar-day is-empty" key={`empty-${index}`} aria-hidden="true" />
  ));
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = `${month}-${String(day).padStart(2, '0')}`;
    const recordsForDay = eventsByDate.get(date) || [];
    cells.push(
      <td
        className={`calendar-day${date === today ? ' is-today' : ''}`}
        key={date}
        aria-current={date === today ? 'date' : undefined}
      >
        <time dateTime={date}>{day}</time>
        {recordsForDay.map((record) => (
          <CalendarEntry
            key={record.id}
            date={getDate(record)}
            title={getTitle(record)}
            time={getTime(record)}
            onOpen={onOpen ? () => onOpen(record.id) : undefined}
          />
        ))}
      </td>,
    );
  }
  while (cells.length % 7)
    cells.push(
      <td className="calendar-day is-empty" key={`trailing-${cells.length}`} aria-hidden="true" />,
    );

  const rows = [];
  for (let index = 0; index < cells.length; index += 7) rows.push(cells.slice(index, index + 7));

  return (
    <>
      <p className="calendar-swipe-hint">Scroll sideways to see all days.</p>
      <div className="calendar-scroll" tabIndex={0} role="region" aria-label={`${label} calendar`}>
        <table className="plan-calendar" aria-label={`${label} for ${monthLabel(month)}`}>
          <thead>
            <tr>
              {weekdays.map((day) => (
                <th scope="col" key={day}>
                  {day}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>{row}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Render a calendar item as a service link or a read-only team event. */
function CalendarEntry({ date, title, time, onOpen }) {
  const content = (
    <>
      <time dateTime={`${date}T${time}`}>{time}</time>
      <strong>{title}</strong>
    </>
  );
  return onOpen ? (
    <button
      className="calendar-event"
      type="button"
      aria-label={`Open ${title}, ${formatDate(date)} at ${time}`}
      onClick={onOpen}
    >
      {content}
    </button>
  ) : (
    <div className="calendar-event team-calendar-event">{content}</div>
  );
}

/** Provide previous, current, and next month controls to both calendars. */
export function MonthControls({ onChangeMonth }) {
  return (
    <div className="calendar-controls" aria-label="Calendar navigation">
      <button
        className="secondary"
        type="button"
        onClick={() => onChangeMonth(-1)}
        aria-label="Previous month"
      >
        ‹
      </button>
      <button className="secondary" type="button" onClick={() => onChangeMonth('today')}>
        Today
      </button>
      <button
        className="secondary"
        type="button"
        onClick={() => onChangeMonth(1)}
        aria-label="Next month"
      >
        ›
      </button>
    </div>
  );
}

/** Switch between current service plans and archived programs. */
function ServiceRange({ range, counts, onChange, label }) {
  return (
    <div className="service-filters" role="group" aria-label={label}>
      <button
        className="service-filter"
        type="button"
        aria-pressed={range === 'current'}
        onClick={() => onChange('current')}
      >
        Current plans <span>{counts.current.length}</span>
      </button>
      <button
        className="service-filter"
        type="button"
        aria-pressed={range === 'past'}
        onClick={() => onChange('past')}
      >
        Past programs <span>{counts.past.length}</span>
      </button>
    </div>
  );
}

/** Apply a local search query before rendering a collection of cards. */
function SearchableGrid({ records, emptyMessage, placeholder, children }) {
  const [search, setSearch] = useState('');
  const visibleRecords = records.filter((record) =>
    searchableText(record).includes(search.toLowerCase()),
  );

  return (
    <>
      <input
        className="search"
        type="search"
        placeholder={placeholder}
        aria-label={placeholder}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="grid">
        {records.length ? (
          visibleRecords.map(children)
        ) : (
          <div className="empty">{emptyMessage}</div>
        )}
      </div>
      {records.length > 0 && !visibleRecords.length && (
        <p className="empty">No matching entries.</p>
      )}
    </>
  );
}

/** Render one service summary and its permitted actions. */
function ServiceCard({
  service,
  planner,
  now,
  privateReady,
  canEdit,
  onOpen,
  onEdit,
  onDelete,
  onCopy,
}) {
  const assignments = service.assignments || [];
  return (
    <article className="card schedule-card">
      <FinishedBanner service={service} planner={planner} now={now} />
      <span className="tag">{formatDate(service.date)}</span>
      <h2>{service.title}</h2>
      {privateReady && (
        <span className="tag">
          {service.is_public === true ? 'Published for visitors' : 'Church members'}
        </span>
      )}
      <p>{service.theme}</p>
      <p>
        {service.time} · {serviceLocation(service)}
      </p>
      {canEdit && (
        <div className="actions">
          <button className="primary" type="button" onClick={() => onOpen(service.id)}>
            Open program
          </button>
          <button className="secondary" type="button" onClick={() => onEdit(service)}>
            Edit
          </button>
          <button className="secondary" type="button" onClick={() => onCopy(service)}>
            Copy
          </button>
          <button
            className="textbutton"
            type="button"
            onClick={() => onDelete('services', service.id)}
          >
            Delete
          </button>
        </div>
      )}
      {!canEdit && (
        <button className="primary" type="button" onClick={() => onOpen(service.id)}>
          Open program
        </button>
      )}
      {privateReady && (
        <small className="field-help">
          {assignments.length} volunteer {assignments.length === 1 ? 'assignment' : 'assignments'}
        </small>
      )}
    </article>
  );
}

/** Render one volunteer with availability and a direct schedule shortcut. */
function VolunteerCard({ person, canEdit, onEdit, onDelete, onSchedule, onMove }) {
  const participant = personType(person) === 'participant';
  return (
    <article className="card">
      <span className="tag">{participant ? 'Participant' : person.ministry || 'Volunteer'}</span>
      <h2>{person.name}</h2>
      <p>{person.role}</p>
      {canEdit && (
        <p>
          <strong>Contact number:</strong>{' '}
          {person.contact ||
            person.phone ||
            person.phone_number ||
            person.contact_number ||
            'Not entered yet'}
        </p>
      )}
      <p>
        {person.email
          ? `Replies: ${person.email}`
          : 'Add a Google sign-in email to enable replies.'}
      </p>
      <div className="team-availability">
        {participant && (
          <p>
            <strong>Can serve as:</strong>{' '}
            {person.serving_roles || person.role || 'Not entered yet'}
          </p>
        )}
        <p>
          <strong>Blackout dates:</strong> {person.blackout_dates || 'None listed'}
        </p>
      </div>
      <button className="secondary" onClick={() => onSchedule(person.id)}>
        View schedule
      </button>
      {canEdit && (
        <div className="actions">
          <button className="secondary" type="button" onClick={() => onEdit(person)}>
            Edit
          </button>
          <button
            className="textbutton"
            type="button"
            onClick={() => onDelete(participant ? 'participants' : 'team', person.id)}
          >
            Delete
          </button>
          <button
            className="textbutton"
            type="button"
            onClick={() => onMove(person.id, participant ? 'volunteer' : 'participant')}
          >
            Move to {participant ? 'Volunteers' : 'Participants'}
          </button>
        </div>
      )}
    </article>
  );
}

/** Show a service's assigned roles and any volunteer availability conflicts. */
function StaffingCard({ service, planner, onOpen, onOpenAssignment, canEdit }) {
  const summary = staffingSummary(service, planner);
  return (
    <article className="card schedule-card">
      <span className="tag">
        {formatDate(service.date)} · {service.time}
      </span>
      <h2>{service.title}</h2>
      <p className="schedule-coverage">{summary.text}</p>
      <div className="assignment-rows">
        {(service.assignments || []).map((assignment) => (
          <AssignmentRow
            key={assignment.id}
            assignment={assignment}
            service={service}
            planner={planner}
            onEdit={canEdit ? () => onOpenAssignment(service.id, assignment.id) : undefined}
          />
        ))}
      </div>
      <button className="secondary" onClick={() => onOpen(service.id, 'staffing')}>
        Open service staffing
      </button>
    </article>
  );
}

/** Every planned role is one saved assignment, including open slots and classes. */
function AssignmentsPanel({ service, planner, canEdit, onAdd, onEdit, onRemove }) {
  return (
    <section className="panel-subsection assignments-panel">
      <div className="panelhead">
        <div>
          <h2>Service assignments</h2>
        </div>
        {canEdit && (
          <button className="primary" onClick={onAdd}>
            Add required role
          </button>
        )}
      </div>
      <p className="field-help">
        Invitations appear in My assignments after the volunteer signs in with the email on their
        record. New assignments await a reply.
      </p>
      <div className="assignment-rows">
        {(service.assignments || []).map((assignment, index) => {
          const person = planner.team.find((p) => p.id === assignment.member_id);
          const conflict = person && availabilityConflict(person, service, assignment.role);
          return (
            <AssignmentRow
              key={assignment.id}
              assignment={assignment}
              service={service}
              planner={planner}
              conflict={conflict}
              onEdit={canEdit ? () => onEdit(index) : undefined}
              onRemove={canEdit ? () => onRemove(index) : undefined}
            />
          );
        })}
      </div>
      {!service.assignments?.length && (
        <p>No required roles planned. Add the roles this program needs.</p>
      )}
    </section>
  );
}

/** Display a service's private team discussion and comment form. */
function CommentsPanel({ comments, status, error, sending, onRefresh, onSubmit, draft, onDraft }) {
  return (
    <details className="panel comments-panel">
      <summary>Service Comments{comments.length ? ` (${comments.length})` : ''}</summary>
      <div className="panelhead">
        <div>
          <h2>Discussion</h2>
        </div>
        <button
          className="secondary"
          type="button"
          onClick={onRefresh}
          disabled={status === 'loading' || sending}
        >
          Refresh comments
        </button>
      </div>
      {status === 'loading' && <p role="status">Loading comments…</p>}
      {status === 'error' && (
        <p className="notice" role="status">
          {error}
        </p>
      )}
      <div className="service-comments">
        {comments.map((comment) => (
          <article className="service-comment" key={comment.id}>
            <div className="comment-meta">
              <strong>{comment.author_name}</strong>
              <time dateTime={comment.created_at}>
                {new Date(comment.created_at).toLocaleString()}
              </time>
            </div>
            <p>{comment.message}</p>
          </article>
        ))}
        {status === 'ready' && !comments.length && (
          <p className="assignment-empty">
            No comments yet. Start the conversation for this service.
          </p>
        )}
      </div>
      <form className="service-comment-form" onSubmit={onSubmit}>
        <label htmlFor="service-comment-message">Message the team</label>
        <textarea
          id="service-comment-message"
          name="message"
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          maxLength={2000}
          required
          placeholder="Share an update or question about this service."
        />
        <div className="actions">
          <button className="primary" type="submit" disabled={sending}>
            {sending ? 'Posting…' : 'Post comment'}
          </button>
          <small>Visible to approved church members.</small>
        </div>
      </form>
    </details>
  );
}

/** Compact service summary used in overview panels. */
function ServiceRow({ service, onOpen }) {
  const day = new Date(`${service.date}T12:00:00`);
  return (
    <div className="row">
      <div className="date">
        {day.toLocaleDateString('en-US', { month: 'short' }).toUpperCase()}
        <b>{day.getDate()}</b>
      </div>
      <div className="rowinfo">
        <b>{service.title}</b>
        <p>
          {service.time} · {serviceLocation(service)}
        </p>
      </div>
      <button className="textbutton" type="button" onClick={() => onOpen(service.id)}>
        View →
      </button>
    </div>
  );
}

/** Mark a service whose calendar date has passed. */
function FinishedBanner({ service, planner, now }) {
  if (!churchLifecycle(service, planner, now).finished) return null;
  return (
    <div className="program-finished">
      <span aria-hidden="true">✓</span>
      <strong>Program finished</strong>
      <span>This service date has passed.</span>
    </div>
  );
}

/** Explain an availability, blackout-date, or serving-role conflict for an assignment. */
function availabilityConflict(person, service, role = '') {
  const availability = GatherPlanner.availabilityStatus(person, service.date);
  const roles = String(person.serving_roles || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!availability.available) return availability.reason;
  if (personType(person) === 'participant' && role && roles.length && !roles.includes(role))
    return 'Role not listed for this participant';
  return '';
}

/** Choose the member location first, then the public attendance location. */
function serviceLocation(service) {
  return service.location || service.public_location || 'Location to be announced';
}

/** Create lowercase searchable text from a record's string fields. */
function searchableText(record) {
  return Object.values(record)
    .filter((value) => typeof value === 'string')
    .join(' ')
    .toLowerCase();
}
