import { useEffect, useMemo, useState } from 'react';
import { loadRequests, loadWorkspace, saveWorkspace, submitRequest, updateRequest as updateCloudRequest } from './lib/coordinatorCloud.js';
import { cloudEnabled, supabase } from './lib/supabase.js';

const STORAGE_KEY = 'gather-coordinator-local-v2';
const REQUESTS_KEY = 'gather-coordinator-requests-v1';
const STATUS = {
  open: { label: 'Needs a person', color: 'red' },
  not_contacted: { label: 'Not contacted', color: 'blue' },
  awaiting: { label: 'Awaiting reply', color: 'gold' },
  confirmed: { label: 'Confirmed', color: 'green' },
  declined: { label: 'Declined', color: 'red' },
};
const NAV = [
  { id: 'home', text: 'Overview', icon: '⌂' },
  { id: 'planner', text: 'Worship planner', icon: '▤' },
  { id: 'requests', text: 'Requests inbox', icon: '✉' },
  { id: 'calendar', text: 'Calendar', icon: '▦' },
  { id: 'people', text: 'People', icon: '♧' },
  { id: 'followups', text: 'Follow-ups', icon: '✓' },
];

function localKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function nextSabbath() {
  const date = new Date();
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() + ((6 - date.getDay() + 7) % 7));
  return localKey(date);
}

function datePlus(value, days) {
  const date = new Date(`${value}T12:00:00`);
  date.setDate(date.getDate() + days);
  return localKey(date);
}

function showDate(value, options = { weekday: 'short', month: 'short', day: 'numeric' }) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en', options).format(new Date(`${value}T12:00:00`));
}

function minuteOfDay(value = '') {
  const match = value.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  if (!match) {
    const twentyFourHour = value.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    return twentyFourHour ? Number(twentyFourHour[1]) * 60 + Number(twentyFourHour[2]) : 0;
  }
  let hour = Number(match[1]) % 12;
  if (match[3].toUpperCase() === 'PM') hour += 12;
  return hour * 60 + Number(match[2] || 0);
}

function displayTime(value = '') {
  const match = value.match(/^(\d{2}):(\d{2})(?::\d{2})?$/);
  if (!match) return value;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function parseDateList(value = '') {
  return [...new Set(value.split(',').map((date) => date.trim()).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)))];
}

function programsOverlap(first, second) {
  if (!first || !second || first.id === second.id || first.date !== second.date) return false;
  const firstStart = minuteOfDay(first.time);
  const secondStart = minuteOfDay(second.time);
  const firstDuration = Number(first.duration_minutes) || 120;
  const secondDuration = Number(second.duration_minutes) || 120;
  return firstStart < secondStart + secondDuration && secondStart < firstStart + firstDuration;
}

function makeTask(role, index) {
  return { id: `role-${Date.now()}-${index}`, role, personId: '', status: 'open' };
}

function initialData() {
  const date = nextSabbath();
  return {
    people: [
      { id: 'p1', name: 'Maria Santos', roles: ['Special music', 'Song leader'], phone: '0917 555 0142' },
      { id: 'p2', name: 'John Cruz', roles: ['Prayer', 'Scripture reader'], phone: '0917 555 0188' },
      { id: 'p3', name: 'Anna Reyes', roles: ['Teacher', 'Host'], phone: '0917 555 0106' },
      { id: 'p4', name: 'Mark Garcia', roles: ['Sound', 'Projector'], phone: '0917 555 0133' },
      { id: 'p5', name: 'Grace Flores', roles: ['Prayer', 'Song leader'], phone: '' },
    ],
    programs: [
      { id: 's1', title: 'Sabbath School', date, time: '9:15 AM', arrival: '8:50 AM', duration_minutes: 60, theme: 'Faith in daily life', tasks: [
        { id: 'a1', role: 'Teacher', personId: 'p3', status: 'awaiting' },
        { id: 'a2', role: 'Song leader', personId: 'p5', status: 'confirmed' },
        { id: 'a3', role: 'Opening prayer', personId: 'p2', status: 'not_contacted' },
      ] },
      { id: 's2', title: 'Divine Worship', date, time: '10:30 AM', arrival: '10:00 AM', duration_minutes: 90, theme: 'A heart prepared to serve', tasks: [
        { id: 'a4', role: 'Opening prayer', personId: 'p2', status: 'confirmed' },
        { id: 'a5', role: 'Scripture reading', personId: 'p3', status: 'awaiting' },
        { id: 'a6', role: 'Special music', personId: 'p1', status: 'not_contacted' },
        { id: 'a7', role: 'Song leader', personId: 'p5', status: 'confirmed' },
        { id: 'a8', role: 'Closing prayer', personId: '', status: 'open' },
      ] },
      { id: 's3', title: 'Adventist Youth', date: datePlus(date, 7), time: '4:00 PM', arrival: '3:30 PM', duration_minutes: 90, theme: 'Together in hope', tasks: [
        { id: 'a9', role: 'Host', personId: 'p3', status: 'confirmed' },
        { id: 'a10', role: 'Special music', personId: '', status: 'open' },
      ] },
    ],
    templates: [
      { id: 'tpl-school', name: 'Sabbath School', roles: ['Welcome', 'Song leader', 'Opening prayer', 'Teacher', 'Closing prayer'] },
      { id: 'tpl-worship', name: 'Divine Worship', roles: ['Welcome', 'Song leader', 'Opening prayer', 'Scripture reading', 'Special music', 'Message', 'Closing prayer'] },
      { id: 'tpl-youth', name: 'Adventist Youth', roles: ['Host', 'Opening prayer', 'Song leader', 'Special music', 'Closing prayer'] },
    ],
    delegated: [
      { id: 't1', title: 'Prepare the mission story', owner: 'Anna Reyes', status: 'In progress', due: date },
      { id: 't2', title: 'Check microphones and slides', owner: 'Mark Garcia', status: 'Not started', due: date },
    ],
  };
}

function readData() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...initialData(), ...JSON.parse(stored) } : initialData();
  } catch {
    return initialData();
  }
}

function initialRequests() {
  const date = nextSabbath();
  return [
    { id: 'r1', title: 'Family and Community Day', program_type: 'Special program', ministry: 'Community Services', requester_name: 'Ruth Villanueva', requester_contact: '0917 555 0165', preferred_date: datePlus(date, 14), preferred_time: '14:00', duration_minutes: 120, venue: 'Fellowship hall', purpose: 'A Sabbath afternoon program to welcome families and neighbors.', equipment_needs: 'Projector and two wireless microphones', status: 'new', secretary_notes: '', created_at: new Date().toISOString(), scheduled_program_id: null },
    { id: 'r2', title: 'Youth Praise Evening', program_type: 'Youth program', ministry: 'Adventist Youth', requester_name: 'Jane Mendoza', requester_contact: 'Messenger', preferred_date: datePlus(date, 21), preferred_time: '16:00', duration_minutes: 90, venue: '', purpose: 'Youth-led worship and music program.', equipment_needs: '', status: 'needs_information', secretary_notes: 'Please confirm the room and estimated attendance.', created_at: new Date(Date.now() - 86400000).toISOString(), scheduled_program_id: null },
  ];
}

function readRequests() {
  try {
    const stored = localStorage.getItem(REQUESTS_KEY);
    return stored ? JSON.parse(stored) : initialRequests();
  } catch {
    return initialRequests();
  }
}

function initials(name = '') {
  return name.split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

function personName(people, id) {
  return people.find((person) => person.id === id)?.name || 'Unassigned';
}

function Status({ value }) {
  const status = STATUS[value] || STATUS.open;
  return <span className={`status ${status.color}`}><i />{status.label}</span>;
}

export default function App() {
  const [data, setData] = useState(readData);
  const [requests, setRequests] = useState(readRequests);
  const [page, setPage] = useState('home');
  const [selectedProgramId, setSelectedProgramId] = useState('s2');
  const [dialog, setDialog] = useState(null);
  const [toast, setToast] = useState('');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(!cloudEnabled);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const isPublicForm = window.location.pathname.replace(/\/+$/, '') === '/request';

  useEffect(() => {
    if (!cloudEnabled || !supabase || isPublicForm) return undefined;
    let active = true;
    supabase.auth.getSession().then(({ data: sessionData }) => {
      if (!active) return;
      setUser(sessionData.session?.user || null);
      setAuthReady(true);
    }).catch((error) => {
      if (!active) return;
      setCloudError(error.message || 'Unable to check your sign-in.');
      setAuthReady(true);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUser(session?.user || null);
    });
    return () => { active = false; listener.subscription.unsubscribe(); };
  }, [isPublicForm]);

  useEffect(() => {
    if (!cloudEnabled || !user || isPublicForm) return undefined;
    let active = true;
    setWorkspaceLoading(true);
    setCloudError('');
    Promise.all([loadWorkspace(user.id), loadRequests()]).then(([workspace, cloudRequests]) => {
      if (!active) return;
      const defaults = initialData();
      setData({ people: workspace.data.people || [], programs: workspace.data.programs || [], templates: workspace.data.templates?.length ? workspace.data.templates : defaults.templates, delegated: workspace.data.delegated || [] });
      setRequests(cloudRequests);
    }).catch((error) => {
      if (!active) return;
      setCloudError(error.message || 'Unable to load the Coordinator workspace.');
    }).finally(() => { if (active) setWorkspaceLoading(false); });
    return () => { active = false; };
  }, [user, isPublicForm]);

  const save = async (next) => {
    setData(next);
    if (cloudEnabled && user) {
      try {
        await saveWorkspace(user.id, next);
      } catch (error) {
        setData(data);
        notify(`Save failed: ${error.message}`);
        return false;
      }
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
    return true;
  };
  const notify = (message) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 2400);
  };
  const selectedProgram = data.programs.find((program) => program.id === selectedProgramId) || data.programs[0];
  const assignments = useMemo(() => data.programs.flatMap((program) => program.tasks.map((task) => ({ ...task, program }))), [data.programs]);
  const needingAttention = assignments.filter((item) => ['open', 'declined', 'not_contacted', 'awaiting'].includes(item.status));
  const openCount = assignments.filter((item) => ['open', 'declined'].includes(item.status)).length;
  const waitingCount = assignments.filter((item) => ['awaiting', 'not_contacted'].includes(item.status)).length;
  const confirmedCount = assignments.filter((item) => item.status === 'confirmed').length;
  const upcoming = [...data.programs].filter((program) => program.date >= localKey()).sort((a, b) => a.date.localeCompare(b.date) || minuteOfDay(a.time) - minuteOfDay(b.time));
  const thisSabbathDate = upcoming[0]?.date || nextSabbath();
  const thisSabbathPrograms = upcoming.filter((program) => program.date === thisSabbathDate);

  const goToProgram = (id) => { setSelectedProgramId(id); setPage('planner'); };
  const updateAssignment = (programId, taskId, changes) => {
    save({ ...data, programs: data.programs.map((program) => program.id !== programId ? program : {
      ...program,
      tasks: changes.__replaceTasks || program.tasks.map((task) => task.id === taskId ? { ...task, ...changes } : task),
    }) });
  };
  const createProgram = (form) => {
    const template = data.templates.find((item) => item.id === form.templateId);
    const program = {
      id: `s${Date.now()}`, title: form.title.trim() || template?.name || 'New program', date: form.date,
      time: form.time || '10:30 AM', arrival: form.arrival || '30 minutes before', theme: form.theme.trim(),
      duration_minutes: Number(form.duration_minutes) || 120,
      tasks: template ? template.roles.map(makeTask) : [],
    };
    save({ ...data, programs: [...data.programs, program] });
    setSelectedProgramId(program.id);
    setPage('planner');
    setDialog(null);
    notify('Program created from your plan');
  };
  const copyProgram = (source, form) => {
    const copy = {
      ...source, request_id: null, id: `s${Date.now()}`, title: form.title.trim() || source.title, date: form.date,
      time: form.time || source.time, arrival: form.arrival || source.arrival, duration_minutes: Number(form.duration_minutes) || source.duration_minutes || 120,
      tasks: source.tasks.map((task, index) => ({ ...task, id: `a${Date.now()}-${index}`, personId: '', status: 'open' })),
    };
    save({ ...data, programs: [...data.programs, copy] });
    setSelectedProgramId(copy.id);
    setDialog(null);
    notify('Program copied. Roles need fresh assignments.');
  };
  const createPerson = (form) => {
    const person = { id: `p${Date.now()}`, name: form.name.trim(), phone: form.phone.trim(), roles: form.roles.split(',').map((role) => role.trim()).filter(Boolean), blackoutDates: parseDateList(form.blackoutDates) };
    save({ ...data, people: [...data.people, person] });
    setDialog(null);
    notify(`${person.name} added`);
  };
  const updatePerson = (personId, form) => {
    save({ ...data, people: data.people.map((person) => person.id === personId ? { ...person, name: form.name.trim(), phone: form.phone.trim(), roles: form.roles.split(',').map((role) => role.trim()).filter(Boolean), blackoutDates: parseDateList(form.blackoutDates) } : person) });
    setDialog(null);
    notify('Helper details updated');
  };
  const createDelegatedTask = (form) => {
    save({ ...data, delegated: [...data.delegated, { id: `t${Date.now()}`, title: form.title.trim(), owner: form.owner, due: form.due, status: 'Not started' }] });
    setDialog(null);
    notify('Preparation task added');
  };
  const deletePerson = (person) => {
    save({ ...data, people: data.people.filter((item) => item.id !== person.id), programs: data.programs.map((program) => ({
      ...program, tasks: program.tasks.map((task) => task.personId === person.id ? { ...task, personId: '', status: 'open' } : task),
    })) });
    setDialog(null);
    notify(`${person.name} removed. Their roles are open.`);
  };
  const copyInvite = async (program, task) => {
    const name = personName(data.people, task.personId);
    const message = `Good day, ${name}!\n\nWould you be available to help with ${program.title}?\n\nDate: ${showDate(program.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}\nAssignment: ${task.role}\nProgram time: ${program.time}\nPlease arrive: ${program.arrival}\n\nPlease let me know if you are available. Thank you and God bless!`;
    try {
      await navigator.clipboard.writeText(message);
      notify('Invitation copied. Paste it into your messages.');
    } catch {
      setDialog({ type: 'message', title: 'Copy this invitation', message });
    }
  };
  const openAssignmentDialog = (program, task = null) => setDialog({ type: 'assignment', programId: program.id, task: task || makeTask('', program.tasks.length) });
  const openPrintView = () => window.print();
  const saveTemplate = (program) => {
    const template = { id: `tpl${Date.now()}`, name: program.title, roles: program.tasks.map((task) => task.role).filter(Boolean) };
    save({ ...data, templates: [...data.templates, template] });
    notify('Program saved as a reusable template');
  };

  const persistRequests = async (next) => {
    setRequests(next);
    if (!cloudEnabled) localStorage.setItem(REQUESTS_KEY, JSON.stringify(next));
  };
  const addIncomingRequest = async (request) => {
    if (cloudEnabled) {
      await submitRequest(request);
      if (user) setRequests(await loadRequests());
      return;
    }
    await persistRequests([{ ...request, id: `r${Date.now()}`, status: 'new', secretary_notes: '', created_at: new Date().toISOString(), scheduled_program_id: null }, ...requests]);
  };
  const createManualRequest = async (form) => {
    try {
      await addIncomingRequest(form);
      setDialog(null);
      notify('Request added to the inbox');
    } catch (error) {
      notify(`Request could not be saved: ${error.message}`);
    }
  };
  const setRequestStatus = async (request, status, extra = {}) => {
    const changes = { status, ...extra, updated_at: new Date().toISOString() };
    if (cloudEnabled) {
      try {
        await updateCloudRequest(request.id, changes);
      } catch (error) {
        notify(`Request update failed: ${error.message}`);
        return false;
      }
    }
    await persistRequests(requests.map((item) => item.id === request.id ? { ...item, ...changes } : item));
    notify(`Request moved to ${status.replaceAll('_', ' ')}`);
    return true;
  };
  const scheduleIncomingRequest = async (request, form) => {
    const template = data.templates.find((item) => item.id === form.templateId);
    const existing = data.programs.find((program) => program.request_id === request.id);
    const program = existing || {
      id: globalThis.crypto?.randomUUID?.() || `s${Date.now()}`,
      request_id: request.id,
      title: form.title.trim() || request.title,
      date: form.date,
      time: form.time || request.preferred_time || '10:30 AM',
      arrival: form.arrival || '30 minutes before',
      theme: form.theme.trim() || request.purpose,
      duration_minutes: Number(form.duration_minutes) || Number(request.duration_minutes) || 120,
      venue: form.venue.trim() || request.venue || '',
      tasks: template ? template.roles.map(makeTask) : [],
    };
    const start = minuteOfDay(program.time);
    const duration = Number(form.duration_minutes) || Number(request.duration_minutes) || 120;
    const conflicts = data.programs.filter((item) => {
      if (item.id === program.id || item.date !== program.date) return false;
      const itemStart = minuteOfDay(item.time);
      const itemDuration = Number(item.duration_minutes) || 120;
      const overlaps = start < itemStart + itemDuration && itemStart < start + duration;
      const sameVenue = !program.venue || !item.venue || program.venue.trim().toLowerCase() === item.venue.trim().toLowerCase();
      return overlaps && sameVenue;
    });
    if (conflicts.length) {
      const names = conflicts.map((item) => `${item.title} (${item.time}${item.venue ? `, ${item.venue}` : ''})`).join(', ');
      const proceed = window.confirm(`This time may overlap with ${names}. Schedule it anyway?`);
      if (!proceed) return;
    }
    if (!existing) {
      const saved = await save({ ...data, programs: [...data.programs, program] });
      if (!saved) return;
    }
    const updated = await setRequestStatus(request, 'scheduled', { scheduled_program_id: program.id });
    if (!updated) return;
    setSelectedProgramId(program.id);
    setPage('planner');
    setDialog(null);
    notify(existing ? 'Linked program schedule refreshed' : 'Request scheduled and added to calendar');
  };
  const signIn = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (error) setCloudError(error.message);
  };
  const signOut = async () => { if (supabase) await supabase.auth.signOut(); };

  if (isPublicForm) return <RequestIntake cloudEnabled={cloudEnabled} onSubmit={addIncomingRequest} />;
  if (cloudEnabled && !authReady) return <CenteredMessage title="Checking your sign-in…" />;
  if (cloudEnabled && !user) return <SignIn onSignIn={signIn} error={cloudError} />;
  if (cloudEnabled && workspaceLoading) return <CenteredMessage title="Loading your Coordinator workspace…" />;
  if (cloudEnabled && cloudError) return <CenteredMessage title="Workspace needs setup" detail={`${cloudError} Confirm that this Google account is listed as the workspace owner in the Coordinator setup.`} action="Sign out" onAction={signOut} />;

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
      <div className="brand"><span className="brand-mark">G</span><div><strong>gather</strong><small>COORDINATOR</small></div><button className="mobile-close" onClick={() => setMobileMenu(false)}>×</button></div>
      <div className="sidebar-label">WORKSPACE</div>
      <nav>{NAV.map((item) => <button key={item.id} className={`nav-link ${page === item.id ? 'active' : ''}`} onClick={() => { setPage(item.id); setMobileMenu(false); }}><span>{item.icon}</span>{item.text}{item.id === 'followups' && needingAttention.length > 0 && <b>{needingAttention.length}</b>}</button>)}</nav>
      <div className="sidebar-bottom"><div className="privacy-card"><strong>{cloudEnabled ? 'Private secretary workspace' : 'Saved on this device'}</strong><p>{cloudEnabled ? 'Plans and request details are available to the signed-in workspace owner.' : 'Your prototype data stays in this browser. Use sample data while exploring.'}</p></div>{!cloudEnabled && <button className="nav-link demo-link" onClick={() => setDialog({ type: 'reset' })}><span aria-hidden="true">&#8635;</span>Restore sample data</button>}<div className="account"><span className="account-avatar">{cloudEnabled ? initials(user?.user_metadata?.full_name || user?.email || 'C') : 'C'}</span><div><strong>{cloudEnabled ? (user?.user_metadata?.full_name || user?.email) : 'Coordinator'}</strong><small>{cloudEnabled ? 'Workspace secretary' : 'Workspace owner'}</small></div></div></div>
    </aside>
    {mobileMenu && <button className="scrim" aria-label="Close navigation" onClick={() => setMobileMenu(false)} />}
    <main className="main">
      <header className="topbar"><button className="hamburger" onClick={() => setMobileMenu(true)}>☰</button><div className="crumb">Workspace <span>›</span> {NAV.find((item) => item.id === page)?.text}</div><div className="top-date">Today · {showDate(localKey(), { month: 'short', day: 'numeric', year: 'numeric' })}</div></header>
      <div className="content">
        {cloudEnabled && <div className="cloud-account-bar"><span>Signed in as {user.email}</span><button onClick={signOut}>Sign out</button></div>}
        {page === 'home' && <Dashboard data={data} programs={thisSabbathPrograms} date={thisSabbathDate} assignments={assignments} attention={needingAttention} open={openCount} waiting={waitingCount} confirmed={confirmedCount} onProgram={goToProgram} onAssignment={(program, task) => openAssignmentDialog(program, task)} onPage={setPage} onAddProgram={() => setDialog({ type: 'program' })} onAddTask={() => setDialog({ type: 'delegated' })} onTaskStatus={(id, status) => save({ ...data, delegated: data.delegated.map((task) => task.id === id ? { ...task, status } : task) })} />}
        {page === 'home' && <RequestOverview requests={requests} onOpen={() => setPage('requests')} />}
    {page === 'requests' && <RequestsInbox requests={requests} programs={data.programs} onAdd={() => setDialog({ type: 'incoming-request' })} onStatus={setRequestStatus} onSchedule={(request) => setDialog({ type: 'schedule-request', request })} onProgram={goToProgram} />}
        {page === 'planner' && <Planner data={data} selected={selectedProgram} onSelect={setSelectedProgramId} onAdd={() => setDialog({ type: 'program' })} onCopy={() => setDialog({ type: 'copy', program: selectedProgram })} onPrint={openPrintView} onSaveTemplate={() => saveTemplate(selectedProgram)} onAssign={(task) => openAssignmentDialog(selectedProgram, task)} onAddRole={() => openAssignmentDialog(selectedProgram)} onInvite={copyInvite} />}
        {page === 'calendar' && <CalendarPage data={data} month={month} setMonth={setMonth} onAdd={(date) => setDialog({ type: 'program', date })} onProgram={goToProgram} />}
        {page === 'people' && <People data={data} onAdd={() => setDialog({ type: 'person' })} onEdit={(person) => setDialog({ type: 'edit-person', person })} onDelete={(person) => setDialog({ type: 'delete-person', person })} />}
        {page === 'followups' && <Followups assignments={assignments} people={data.people} onAssign={(program, task) => openAssignmentDialog(program, task)} onInvite={copyInvite} onProgram={goToProgram} />}
      </div>
    </main>
    {toast && <div className="toast">✓ &nbsp;{toast}</div>}
    {dialog && <Modal dialog={dialog} data={data} onClose={() => setDialog(null)} onCreateProgram={createProgram} onCopyProgram={copyProgram} onCreatePerson={createPerson} onUpdatePerson={updatePerson} onCreateTask={createDelegatedTask} onCreateRequest={createManualRequest} onDeletePerson={deletePerson} onScheduleRequest={scheduleIncomingRequest} onUpdateAssignment={(programId, taskId, changes) => { updateAssignment(programId, taskId, changes); setDialog(null); notify('Assignment saved'); }} onReset={() => { save(initialData()); if (!cloudEnabled) persistRequests(initialRequests()); setDialog(null); notify('Sample data restored'); }} />}
  </div>;
}

function Dashboard({ data, programs, date, assignments, attention, open, waiting, confirmed, onProgram, onAssignment, onPage, onAddProgram, onAddTask, onTaskStatus }) {
  return <>
    <div className="welcome"><div><span className="eyebrow">YOUR WEEK AT A GLANCE</span><h1>Welcome back, Coordinator <span>✳</span></h1><p>See what is ready and what could use a little follow-up.</p></div><button className="button primary" onClick={onAddProgram}>＋ Plan a program</button></div>
    <section className="hero"><div className="hero-copy"><span>COMING UP THIS SABBATH</span><h2>{showDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</h2><p>{programs.length} programs planned. Your helpers are making it happen.</p></div><div className="hero-art"><div className="hero-sun"/><div className="hero-hill one"/><div className="hero-hill two"/><span className="hero-cross">†</span></div><div className="hero-day"><small>{showDate(date, { month: 'short' }).toUpperCase()}</small><strong>{new Date(`${date}T12:00:00`).getDate()}</strong><small>{showDate(date, { weekday: 'long' }).toUpperCase()}</small></div></section>
    <div className="stat-grid"><Stat label="Open roles" value={open} note="Need an assignment" icon="○" tone="rose" onClick={() => onPage('followups')}/><Stat label="Invites and replies" value={waiting} note="Follow up when ready" icon="↗" tone="blue" onClick={() => onPage('followups')}/><Stat label="Confirmed helpers" value={confirmed} note="Ready to serve" icon="✓" tone="green" onClick={() => onPage('followups')}/><Stat label="People" value={data.people.length} note="In your helper list" icon="♧" tone="gold" onClick={() => onPage('people')}/></div>
    <div className="dashboard-columns"><section className="card"><div className="card-heading"><div><h2>This Sabbath</h2><p>{showDate(date, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div><button className="link-button" onClick={() => onPage('planner')}>Open planner →</button></div>{programs.length ? programs.map((program) => { const ready = program.tasks.filter((task) => task.status === 'confirmed').length; return <button className="program-summary" key={program.id} onClick={() => onProgram(program.id)}><span className="service-icon">♫</span><span className="program-summary-main"><strong>{program.title}</strong><small>{program.time} · {program.tasks.length} roles</small></span><span className="ready-count">{ready} of {program.tasks.length}<small>confirmed</small></span><span className="arrow">›</span></button>; }) : <Empty title="No program on this date" action="Add a program" onClick={onAddProgram}/>}<button className="card-foot" onClick={() => onPage('calendar')}>View calendar <span>→</span></button></section>
      <section className="card"><div className="card-heading"><div><h2>Next steps</h2><p>A short list of things to keep moving</p></div><span className="spark">✳</span></div>{attention.length ? attention.slice(0, 5).map((item) => <button className="attention-item" key={item.id} onClick={() => onAssignment(item.program, item)}><i className={`dot ${item.status}`}/><span><strong>{attentionLabel(item, data.people)}</strong><small>{item.program.title} · {showDate(item.program.date)}</small></span><span className="arrow">›</span></button>) : <Empty title="Everything is up to date" action="Review follow-ups" onClick={() => onPage('followups')}/>}<button className="card-foot" onClick={() => onPage('followups')}>See all follow-ups <span>→</span></button></section></div>
    <section className="card task-card"><div className="card-heading"><div><h2>Preparation tasks</h2><p>Share practical jobs and keep track of progress</p></div><button className="button secondary" onClick={onAddTask}>＋ Assign a task</button></div>{data.delegated.length ? <div className="task-list">{data.delegated.map((task) => <div className="prep-task" key={task.id}><button className={`checkbox ${task.status === 'Done' ? 'checked' : ''}`} aria-label={`Mark ${task.title} ${task.status === 'Done' ? 'unfinished' : 'done'}`} onClick={() => onTaskStatus(task.id, task.status === 'Done' ? 'In progress' : 'Done')}>{task.status === 'Done' ? '✓' : ''}</button><strong className={task.status === 'Done' ? 'struck' : ''}>{task.title}</strong><span>{task.owner || 'No person assigned'}</span><span>{showDate(task.due)}</span><select aria-label={`Progress for ${task.title}`} value={task.status} onChange={(event) => onTaskStatus(task.id, event.target.value)}><option>Not started</option><option>In progress</option><option>Done</option></select></div>)}</div> : <Empty title="No preparation tasks yet" action="Assign the first task" onClick={onAddTask}/>}</section>
  </>;
}

function RequestOverview({ requests, onOpen }) {
  const active = requests.filter((request) => ['new', 'needs_information', 'approved'].includes(request.status));
  return <section className="card request-overview"><div className="card-heading"><div><h2>Incoming program requests</h2><p>{active.length} requests need review or scheduling</p></div><button className="link-button" onClick={onOpen}>Open inbox →</button></div>{active.slice(0, 3).map((request) => <button className="request-preview" key={request.id} onClick={onOpen}><span className="request-type-icon">{request.status === 'new' ? '✉' : request.status === 'approved' ? '✓' : '?'}</span><span><strong>{request.title}</strong><small>{request.ministry} · preferred {showDate(request.preferred_date)}</small></span><RequestStatus value={request.status}/></button>)}{active.length === 0 && <Empty title="No incoming requests need attention" action="Open requests inbox" onClick={onOpen}/>}</section>;
}

function RequestsInbox({ requests, programs, onAdd, onStatus, onSchedule, onProgram }) {
  const [filter, setFilter] = useState('active');
  const [notes, setNotes] = useState({});
  const filtered = requests.filter((request) => filter === 'all' || (filter === 'active' ? !['completed', 'declined', 'cancelled'].includes(request.status) : request.status === filter));
  const activeCount = requests.filter((request) => !['completed', 'declined', 'cancelled'].includes(request.status)).length;
  return <><PageHeader eyebrow="INCOMING PROGRAMS" title="Requests inbox" description="Review requests, ask for missing details, then schedule approved programs." action={<div className="request-header-actions"><button className="button primary" onClick={onAdd}>+ Add request</button><a className="button secondary" href="/request" target="_blank" rel="noreferrer">Open request form</a></div>} />
    <div className="request-summary"><div><strong>{activeCount}</strong><span>active requests</span></div><div><strong>{requests.filter((request) => request.status === 'new').length}</strong><span>new</span></div><div><strong>{requests.filter((request) => request.status === 'needs_information').length}</strong><span>need details</span></div><div><strong>{requests.filter((request) => request.status === 'approved').length}</strong><span>ready to schedule</span></div></div>
    <div className="request-filters">{[['active', 'Active'], ['new', 'New'], ['needs_information', 'Needs information'], ['approved', 'Approved'], ['scheduled', 'Scheduled'], ['all', 'All requests']].map(([key, label]) => <button key={key} className={filter === key ? 'selected' : ''} onClick={() => setFilter(key)}>{label}</button>)}</div>
    <div className="request-list">{filtered.length ? filtered.map((request) => {
      const scheduledProgram = programs.find((program) => program.id === request.scheduled_program_id || program.request_id === request.id);
      const noteValue = notes[request.id] ?? request.secretary_notes ?? '';
      return <article className="card request-card" key={request.id}><div className="request-card-top"><div><div className="request-card-meta"><RequestStatus value={request.status}/><span>{request.program_type}</span><span>Received {showDate(request.created_at?.slice(0, 10))}</span></div><h2>{request.title}</h2><p>{request.ministry} · requested by {request.requester_name}</p></div><span className="request-date"><strong>{showDate(request.preferred_date, { month: 'short', day: 'numeric' })}</strong><small>preferred</small></span></div><div className="request-details"><div><span>CONTACT</span><strong>{request.requester_contact}</strong></div><div><span>TIME AND LENGTH</span><strong>{request.preferred_time || 'Time flexible'}{request.duration_minutes ? ` · ${request.duration_minutes} min` : ''}</strong></div><div><span>VENUE</span><strong>{request.venue || 'Not provided'}</strong></div><div><span>NEEDS</span><strong>{request.equipment_needs || 'None listed'}</strong></div></div><p className="request-purpose">{request.purpose}</p><label className="secretary-note">Secretary note<textarea value={noteValue} onChange={(event) => setNotes({ ...notes, [request.id]: event.target.value })} placeholder="Record follow-up or details to confirm"/></label><div className="request-actions"><button className="button secondary" onClick={() => onStatus(request, request.status, { secretary_notes: noteValue })}>Save note</button>{request.status === 'new' && <><button className="button secondary" onClick={() => onStatus(request, 'needs_information', { secretary_notes: noteValue })}>Needs details</button><button className="button secondary" onClick={() => onStatus(request, 'declined', { secretary_notes: noteValue })}>Decline</button><button className="button primary" onClick={() => onStatus(request, 'approved', { secretary_notes: noteValue })}>Approve request</button></>}{request.status === 'needs_information' && <><button className="button secondary" onClick={() => onStatus(request, 'declined', { secretary_notes: noteValue })}>Decline</button><button className="button primary" onClick={() => onStatus(request, 'approved', { secretary_notes: noteValue })}>Mark approved</button></>}{request.status === 'approved' && <><button className="button secondary" onClick={() => onStatus(request, 'cancelled', { secretary_notes: noteValue })}>Cancel request</button><button className="button primary" onClick={() => onSchedule(request)}>Schedule program</button></>}{request.status === 'scheduled' && scheduledProgram && <button className="button primary" onClick={() => onProgram(scheduledProgram.id)}>Open scheduled program</button>}{request.status === 'scheduled' && <button className="button secondary" onClick={() => onStatus(request, 'completed')}>Mark completed</button>}{!['completed', 'declined', 'cancelled'].includes(request.status) && request.status !== 'new' && <button className="button outline" onClick={() => onStatus(request, 'cancelled', { secretary_notes: noteValue })}>Cancel</button>}</div></article>;
    }) : <section className="card"><Empty title="No requests in this view" action="View all requests" onClick={() => setFilter('all')}/></section>}</div>
  </>;
}

function RequestStatus({ value }) {
  const labels = { new: 'New', needs_information: 'Needs information', approved: 'Approved', scheduled: 'Scheduled', completed: 'Completed', declined: 'Declined', cancelled: 'Cancelled' };
  return <span className={`request-status ${value}`}>{labels[value] || value}</span>;
}

function RequestIntake({ cloudEnabled: isCloud, onSubmit }) {
  const [form, setForm] = useState({ title: '', program_type: '', ministry: '', requester_name: '', requester_contact: '', preferred_date: '', preferred_time: '', duration_minutes: '', venue: '', purpose: '', equipment_needs: '', website: '' });
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const change = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const submit = async (event) => {
    event.preventDefault();
    if (form.website) { setState('sent'); return; }
    setState('sending');
    setError('');
    try {
      await onSubmit(form);
      setState('sent');
    } catch (submitError) {
      setState('idle');
      setError(submitError.message || 'The request could not be sent. Please contact the church secretary.');
    }
  };
  if (state === 'sent') return <div className="public-form-page"><section className="public-card success-card"><span className="success-mark">✓</span><span className="eyebrow">REQUEST RECEIVED</span><h1>Thank you for sending your request.</h1><p>The church secretary will review it and follow up with you.</p><a href="/" className="button secondary">Close this page</a></section></div>;
  return <div className="public-form-page"><section className="public-card"><div className="public-brand"><span className="brand-mark">G</span><div><strong>gather</strong><small>PROGRAM REQUEST</small></div></div><span className="eyebrow">CHURCH PROGRAMS</span><h1>Share your program request</h1><p className="public-intro">Send the secretary your program idea and preferred date. She’ll review it and contact you about next steps.</p>{!isCloud && <div className="demo-notice">Preview mode. This form is not connected to the secretary’s inbox yet.</div>}{error && <div className="form-error" role="alert">{error}</div>}<form onSubmit={submit} className="public-form"><label>Program name<input autoFocus required minLength="3" maxLength="160" value={form.title} onChange={(event) => change('title', event.target.value)}/></label><div className="form-pair"><label>Program type<input required list="program-types" value={form.program_type} onChange={(event) => change('program_type', event.target.value)} placeholder="Worship, youth, community…"/><datalist id="program-types"><option>Worship</option><option>Sabbath School</option><option>Youth program</option><option>Community program</option><option>Special event</option></datalist></label><label>Ministry or group<input required value={form.ministry} onChange={(event) => change('ministry', event.target.value)}/></label></div><div className="form-pair"><label>Your name<input required value={form.requester_name} onChange={(event) => change('requester_name', event.target.value)}/></label><label>How can we reach you?<input required value={form.requester_contact} onChange={(event) => change('requester_contact', event.target.value)} placeholder="Phone, email, or Messenger"/></label></div><div className="form-pair"><label>Preferred date<input type="date" required value={form.preferred_date} onChange={(event) => change('preferred_date', event.target.value)}/></label><label>Preferred time<input type="time" value={form.preferred_time} onChange={(event) => change('preferred_time', event.target.value)}/></label></div><div className="form-pair"><label>How long? <small>Optional</small><input type="number" min="15" max="720" step="15" value={form.duration_minutes} onChange={(event) => change('duration_minutes', event.target.value)} placeholder="Minutes"/></label><label>Preferred venue <small>Optional</small><input value={form.venue} onChange={(event) => change('venue', event.target.value)}/></label></div><label>What is the purpose of this program?<textarea required minLength="5" maxLength="2000" rows="4" value={form.purpose} onChange={(event) => change('purpose', event.target.value)}/></label><label>Equipment or other needs <small>Optional</small><textarea rows="3" maxLength="2000" value={form.equipment_needs} onChange={(event) => change('equipment_needs', event.target.value)}/></label><label className="honeypot" aria-hidden="true">Website<input tabIndex="-1" autoComplete="off" value={form.website} onChange={(event) => change('website', event.target.value)}/></label><button className="button primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending request…' : 'Send request'}</button></form></section><p className="public-footer">The secretary will confirm scheduling after reviewing your request.</p></div>;
}

function SignIn({ onSignIn, error }) {
  return <div className="public-form-page"><section className="public-card signin-card"><div className="public-brand"><span className="brand-mark">G</span><div><strong>gather</strong><small>COORDINATOR</small></div></div><span className="eyebrow">SECRETARY WORKSPACE</span><h1>Sign in to manage requests</h1><p className="public-intro">Use the Google account added as owner of this Coordinator workspace.</p>{error && <div className="form-error" role="alert">{error}</div>}<button className="button primary google-button" onClick={onSignIn}>Continue with Google</button><a className="public-request-link" href="/request">Submit a program request</a></section></div>;
}

function CenteredMessage({ title, detail, action, onAction }) {
  return <div className="public-form-page"><section className="public-card signin-card"><div className="public-brand"><span className="brand-mark">G</span><div><strong>gather</strong><small>COORDINATOR</small></div></div><h1>{title}</h1>{detail && <p className="public-intro">{detail}</p>}{action && <button className="button secondary" onClick={onAction}>{action}</button>}</section></div>;
}

function Stat({ label, value, note, icon, tone, onClick }) { return <button className="stat card" onClick={onClick}><span className={`stat-icon ${tone}`}>{icon}</span><span className="stat-label">{label}</span><strong>{value}</strong><small>{note}</small></button>; }

function Planner({ data, selected, onSelect, onAdd, onCopy, onPrint, onSaveTemplate, onAssign, onAddRole, onInvite }) {
  const programs = [...data.programs].sort((a, b) => a.date.localeCompare(b.date) || minuteOfDay(a.time) - minuteOfDay(b.time));
  return <><PageHeader eyebrow="PLAN AND PREPARE" title="Worship planner" description="Plan each program, assign helpers, and keep everyone in the loop." action={<button className="button primary" onClick={onAdd}>＋ New program</button>} />
    <div className="planner-layout"><aside className="card planner-list"><div className="planner-list-head"><strong>Upcoming and past</strong><span>{programs.length} programs</span></div>{programs.map((program) => <button key={program.id} className={`planner-choice ${selected?.id === program.id ? 'selected' : ''}`} onClick={() => onSelect(program.id)}><span className="date-box"><strong>{new Date(`${program.date}T12:00:00`).getDate()}</strong><small>{showDate(program.date, { month: 'short' })}</small></span><span><b>{program.title}</b><small>{program.time} · {program.tasks.length} roles</small></span><span className="arrow">›</span></button>)}<button className="add-link" onClick={onAdd}>＋ Add another program</button></aside>
      {selected ? <section className="card program-detail"><div className="print-title"><span className="eyebrow">COORDINATOR COPY</span></div><div className="program-detail-top"><div><span className="eyebrow">{showDate(selected.date, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}</span><h2>{selected.title}</h2><p>{selected.theme || 'Program plan and helper assignments'}</p></div><div className="program-actions"><button className="button secondary" onClick={onCopy}>Copy program</button><button className="button secondary" onClick={onSaveTemplate}>Save as template</button><button className="button primary" onClick={onPrint}>Print coordinator copy</button></div></div><div className="program-meta"><span>◷ &nbsp;{selected.time}</span><span>⌖ &nbsp;Arrive {selected.arrival}</span><span>✓ &nbsp;{selected.tasks.filter((task) => task.status === 'confirmed').length} of {selected.tasks.length} confirmed</span></div><div className="separator"/><div className="staffing-heading"><div><h3>Program roles</h3><p>Assign a helper and record their response</p></div><span className="count-pill">{selected.tasks.length} roles</span></div>{selected.tasks.length ? <div className="staffing-table"><div className="staffing-header"><span>ROLE</span><span>PERSON</span><span>RESPONSE</span><span>INVITE</span><span></span></div>{selected.tasks.map((task) => { const person = data.people.find((item) => item.id === task.personId); return <div className="staffing-row" key={task.id}><strong>{task.role}</strong><span className="assignee"><i className="person-dot">{initials(personName(data.people, task.personId))}</i>{personName(data.people, task.personId)}<small className="print-contact">{person?.phone || ''}</small></span><Status value={task.status}/><button className="invite-button" disabled={!task.personId} onClick={() => onInvite(selected, task)}>Copy message</button><button className="more-button" aria-label={`Edit ${task.role}`} onClick={() => onAssign(task)}>Edit</button></div>; })}</div> : <Empty title="No roles on this program yet" action="Add a role" onClick={onAddRole}/>}<button className="add-role" onClick={onAddRole}>＋ Add a role</button></section> : <section className="card"><Empty title="Choose a program or create one" action="Create a program" onClick={onAdd}/></section>}</div>
  </>;
}

function CalendarPage({ data, month, setMonth, onAdd, onProgram }) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstDay = new Date(year, monthIndex, 1).getDay();
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const cells = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(null);
  const programsByDay = data.programs.reduce((map, program) => { (map[program.date] ||= []).push(program); return map; }, {});
  return <><PageHeader eyebrow="LOOK AHEAD" title="Calendar" description="See your programs by date and start planning ahead." action={<button className="button primary" onClick={() => onAdd(localKey())}>＋ Plan a program</button>} />
    <section className="card calendar-card"><div className="calendar-heading"><button className="circle-button" aria-label="Previous month" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))}>‹</button><h2>{month.toLocaleDateString('en', { month: 'long', year: 'numeric' })}</h2><button className="circle-button" aria-label="Next month" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))}>›</button></div><div className="calendar-grid weekday-row">{['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => <span key={day}>{day}</span>)}</div><div className="calendar-grid">{cells.map((day, index) => { const date = day ? `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}` : ''; const events = programsByDay[date] || []; return <div key={`${date}-${index}`} className={`calendar-day ${date === localKey() ? 'today' : ''} ${!day ? 'blank' : ''}`}><div className="calendar-day-top">{day && <strong>{day}</strong>}{day && <button aria-label={`Add program on ${date}`} onClick={() => onAdd(date)}>＋</button>}</div>{events.map((event) => <button className="calendar-event" key={event.id} onClick={() => onProgram(event.id)} title={`${event.time} · ${event.title}`}><span>{event.time}</span>{event.title}</button>)}</div>; })}</div></section>
    <div className="calendar-tip">Choose a program to open its assignments. Use the plus on a date to plan a service for that day.</div>
  </>;
}

function People({ data, onAdd, onEdit, onDelete }) {
  const [query, setQuery] = useState('');
  const [sortMode, setSortMode] = useState('name');
  const counts = data.people.map((person) => ({ ...person, assigned: data.programs.reduce((sum, program) => sum + program.tasks.filter((task) => task.personId === person.id).length, 0) }));
  const people = counts.filter((person) => `${person.name} ${person.roles.join(' ')}`.toLowerCase().includes(query.toLowerCase())).sort((a, b) => sortMode === 'fewest' ? a.assigned - b.assigned || a.name.localeCompare(b.name) : a.name.localeCompare(b.name));
  return <><PageHeader eyebrow="YOUR CHURCH DIRECTORY" title="People" description="Remember who can help, what they do, and how often they have served." action={<button className="button primary" onClick={onAdd}>＋ Add a person</button>} /><section className="card directory"><div className="directory-heading"><div><h2>Helpers</h2><p>{data.people.length} people in your list</p></div><div className="directory-controls"><label className="search"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search people or roles"/></label><label className="sort-control">Sort<select value={sortMode} onChange={(event) => setSortMode(event.target.value)}><option value="name">By name</option><option value="fewest">Served least often</option></select></label></div></div><div className="directory-table"><div className="directory-head"><span>PERSON</span><span>CAN HELP WITH</span><span>ASSIGNMENTS</span><span>CONTACT</span><span></span></div>{people.map((person) => <div className="directory-row" key={person.id}><span className="directory-name"><i>{initials(person.name)}</i><strong>{person.name}</strong></span><span className="role-tags">{person.roles.length ? person.roles.map((role) => <em key={role}>{role}</em>) : <small>Roles can be added later</small>}{person.blackoutDates?.length > 0 && <em className="availability-tag">{person.blackoutDates.length} unavailable dates</em>}</span><span className="serving-count">{person.assigned} in these plans</span><span className="phone-text">{person.phone || 'No number added'}</span><span className="directory-actions"><button className="more-button" onClick={() => onEdit(person)}>Edit</button><button className="more-button" aria-label={`Remove ${person.name}`} onClick={() => onDelete(person)}>&times;</button></span></div>)}{!people.length && <Empty title="No one matches that search" action="Add a person" onClick={onAdd}/>}</div><div className="directory-foot">The assignment count helps you spread opportunities. Use Edit to update roles or unavailable dates.</div></section></>;
}

function Followups({ assignments, people, onAssign, onInvite, onProgram }) {
  const sections = ['open', 'declined', 'not_contacted', 'awaiting', 'confirmed'].map((status) => ({ status, items: assignments.filter((item) => item.status === status) })).filter((group) => group.items.length);
  return <><PageHeader eyebrow="KEEP PLANS MOVING" title="Follow-ups" description="See open roles, invitations to send, and replies to check." />{sections.length ? <div className="followup-groups">{sections.map((group) => <section className="card followup-card" key={group.status}><div className="followup-title"><Status value={group.status}/><span>{group.items.length} {group.items.length === 1 ? 'role' : 'roles'}</span></div>{group.items.map((item) => <div className="followup-row" key={item.id}><button className="followup-description" onClick={() => onProgram(item.program.id)}><strong>{attentionLabel(item, people)}</strong><small>{item.program.title} · {showDate(item.program.date)} · {item.program.time}</small></button>{item.personId && item.status !== 'confirmed' && <button className="button secondary" onClick={() => onInvite(item.program, item)}>{item.status === 'awaiting' ? 'Copy reminder' : 'Copy invitation'}</button>}<button className="button outline" onClick={() => onAssign(item.program, item)}>Update</button></div>)}</section>)}</div> : <section className="card"><Empty title="No assignments yet" action="Open planner" onClick={() => onProgram('')}/></section>}</>;
}

function attentionLabel(item, people) {
  if (item.status === 'open') return `${item.role} needs a helper`;
  if (item.status === 'declined') return `Find a replacement for ${item.role}`;
  if (item.status === 'not_contacted') return `Invite ${personName(people, item.personId)} for ${item.role}`;
  return `Follow up with ${personName(people, item.personId)} about ${item.role}`;
}

function PageHeader({ eyebrow, title, description, action }) { return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1><p>{description}</p></div>{action}</div>; }
function Empty({ title, action, onClick }) { return <div className="empty"><span>✳</span><strong>{title}</strong>{action && <button className="link-button" onClick={onClick}>{action} →</button>}</div>; }

function Modal({ dialog, data, onClose, onCreateProgram, onCopyProgram, onCreatePerson, onUpdatePerson, onCreateTask, onCreateRequest, onDeletePerson, onScheduleRequest, onUpdateAssignment, onReset }) {
  const [form, setForm] = useState({
    title: dialog.type === 'copy' ? `${dialog.program.title} copy` : dialog.type === 'schedule-request' ? dialog.request.title : '', date: dialog.type === 'schedule-request' ? dialog.request.preferred_date : dialog.date || (dialog.type === 'copy' ? datePlus(dialog.program.date, 7) : nextSabbath()), time: dialog.type === 'copy' ? dialog.program.time : dialog.type === 'schedule-request' ? displayTime(dialog.request.preferred_time || '10:30 AM') : '10:30 AM',
    arrival: dialog.type === 'copy' ? dialog.program.arrival : '30 minutes before', theme: dialog.type === 'schedule-request' ? dialog.request.purpose : '', venue: dialog.type === 'schedule-request' ? dialog.request.venue || '' : '', templateId: '', name: dialog.person?.name || '', roles: dialog.person?.roles?.join(', ') || '', phone: dialog.person?.phone || '', blackoutDates: dialog.person?.blackoutDates?.join(', ') || '', owner: '', due: nextSabbath(), program_type: '', ministry: '', requester_name: '', requester_contact: '', preferred_date: nextSabbath(), preferred_time: '', duration_minutes: dialog.type === 'incoming-request' ? '' : dialog.type === 'schedule-request' ? (dialog.request.duration_minutes || '120') : dialog.type === 'copy' ? (dialog.program.duration_minutes || '120') : '120', purpose: '', equipment_needs: '',
  });
  const program = data.programs.find((item) => item.id === dialog.programId);
  const task = dialog.task;
  const [role, setRole] = useState(task?.role || '');
  const [personId, setPersonId] = useState(task?.personId || '');
  const [status, setStatus] = useState(task?.status || 'open');
  const update = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  const useForm = (event, callback) => { event.preventDefault(); callback(form); };
  const usage = data.people.map((person) => ({ person, count: data.programs.reduce((sum, item) => sum + item.tasks.filter((entry) => entry.personId === person.id).length, 0) }));
  const unavailable = (person) => (person.blackoutDates || []).includes(program?.date);
  const overlappingPrograms = data.programs.filter((item) => programsOverlap(program, item));
  const conflictsFor = (personId) => overlappingPrograms.filter((item) => item.tasks.some((entry) => entry.personId === personId));
  const busy = [...(program?.tasks.filter((entry) => entry.id !== task?.id).map((entry) => entry.personId).filter(Boolean) || []), ...overlappingPrograms.flatMap((item) => item.tasks.map((entry) => entry.personId).filter(Boolean))];
  const suggested = [...usage].sort((a, b) => {
    const aMatch = a.person.roles.some((item) => item.toLowerCase() === role.trim().toLowerCase());
    const bMatch = b.person.roles.some((item) => item.toLowerCase() === role.trim().toLowerCase());
    return Number(bMatch) - Number(aMatch) || Number(unavailable(a.person)) - Number(unavailable(b.person)) || Number(busy.includes(a.person.id)) - Number(busy.includes(b.person.id)) || a.count - b.count || a.person.name.localeCompare(b.person.name);
  });
  const saveAssignment = (event) => {
    event.preventDefault();
    if (!role.trim() || !program) return;
    const id = task?.id || `a${Date.now()}`;
    const nextStatus = !personId ? 'open' : status === 'open' ? 'not_contacted' : status;
    const selectedPerson = data.people.find((person) => person.id === personId);
    const personConflicts = selectedPerson ? conflictsFor(selectedPerson.id) : [];
    const assignedInProgram = Boolean(personId && program.tasks.some((entry) => entry.id !== task?.id && entry.personId === personId));
    if (selectedPerson && (unavailable(selectedPerson) || personConflicts.length || assignedInProgram)) {
      const conflictNames = [...personConflicts.map((item) => `${item.title} (${item.time})`), ...(assignedInProgram ? [`another role in ${program.title}`] : [])].join(', ');
      const warning = unavailable(selectedPerson) ? `${selectedPerson.name} marked unavailable on ${showDate(program.date)}.` : `${selectedPerson.name} is already assigned to ${conflictNames}.`;
      if (!window.confirm(`${warning} Assign them anyway?`)) return;
    }
    const existing = program.tasks.some((entry) => entry.id === id);
    const nextTask = { id, role: role.trim(), personId, status: nextStatus };
    const tasks = existing ? program.tasks.map((entry) => entry.id === id ? nextTask : entry) : [...program.tasks, nextTask];
    onUpdateAssignment(program.id, id, { __replaceTasks: tasks });
  };
  const saveDelete = () => onDeletePerson(dialog.person);
  const title = ({ program: 'Plan a program', copy: 'Copy this program', 'schedule-request': 'Schedule this request', 'incoming-request': 'Add a program request', person: 'Add a person', 'edit-person': 'Update helper details', delegated: 'Assign a preparation task', assignment: 'Assignment details', message: dialog.title, 'delete-person': 'Remove this person?', reset: 'Restore sample data?' })[dialog.type];

  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><span className="eyebrow">{dialog.type === 'assignment' ? program?.title : ['person', 'edit-person'].includes(dialog.type) ? 'CHURCH DIRECTORY' : dialog.type === 'incoming-request' ? 'REQUEST INTAKE' : dialog.type === 'delegated' ? 'PREPARATION TASKS' : 'GATHER COORDINATOR'}</span><h2>{title}</h2></div><button className="modal-close" onClick={onClose}>×</button></div>
    {dialog.type === 'program' && <form onSubmit={(event) => useForm(event, onCreateProgram)}><label>Start from a template<select value={form.templateId} onChange={(event) => { const id = event.target.value; const template = data.templates.find((item) => item.id === id); update('templateId', id); if (template && !form.title) update('title', template.name); }}><option value="">Blank program</option>{data.templates.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.roles.length} roles</option>)}</select></label><label>Program name<input autoFocus value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="e.g. Divine Worship" required/></label><div className="form-pair"><label>Date<input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} required/></label><label>Start time<input value={form.time} onChange={(event) => update('time', event.target.value)}/></label></div><div className="form-pair"><label>Length in minutes<input type="number" min="15" max="720" step="15" value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.value)}/></label><label>Arrival time<input value={form.arrival} onChange={(event) => update('arrival', event.target.value)}/></label></div><label>Theme<input value={form.theme} onChange={(event) => update('theme', event.target.value)} placeholder="Optional"/></label><ModalActions onClose={onClose} submit="Create program"/></form>}
    {dialog.type === 'copy' && <form onSubmit={(event) => useForm(event, (values) => onCopyProgram(dialog.program, values))}><p className="modal-note">The program order will carry over. Every copied role starts open so you can invite helpers again.</p><label>New program name<input autoFocus value={form.title} onChange={(event) => update('title', event.target.value)} required/></label><div className="form-pair"><label>New date<input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} required/></label><label>Start time<input value={form.time} onChange={(event) => update('time', event.target.value)}/></label></div><div className="form-pair"><label>Length in minutes<input type="number" min="15" max="720" step="15" value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.value)}/></label><label>Arrival time<input value={form.arrival} onChange={(event) => update('arrival', event.target.value)}/></label></div><ModalActions onClose={onClose} submit="Copy program"/></form>}
    {dialog.type === 'incoming-request' && <form onSubmit={(event) => useForm(event, onCreateRequest)}><label>Program name<input autoFocus required minLength="3" value={form.title} onChange={(event) => update('title', event.target.value)}/></label><div className="form-pair"><label>Program type<input required value={form.program_type} onChange={(event) => update('program_type', event.target.value)} placeholder="Worship, youth, special event"/></label><label>Ministry or group<input required value={form.ministry} onChange={(event) => update('ministry', event.target.value)}/></label></div><div className="form-pair"><label>Requester name<input required value={form.requester_name} onChange={(event) => update('requester_name', event.target.value)}/></label><label>Contact details<input required value={form.requester_contact} onChange={(event) => update('requester_contact', event.target.value)}/></label></div><div className="form-pair"><label>Preferred date<input type="date" required value={form.preferred_date} onChange={(event) => update('preferred_date', event.target.value)}/></label><label>Preferred time<input type="time" value={form.preferred_time} onChange={(event) => update('preferred_time', event.target.value)}/></label></div><div className="form-pair"><label>Length in minutes<input type="number" min="15" max="720" step="15" value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.value)}/></label><label>Venue<input value={form.venue} onChange={(event) => update('venue', event.target.value)}/></label></div><label>Purpose or details<textarea rows="3" required minLength="5" value={form.purpose} onChange={(event) => update('purpose', event.target.value)}/></label><label>Equipment or other needs<textarea rows="2" value={form.equipment_needs} onChange={(event) => update('equipment_needs', event.target.value)}/></label><ModalActions onClose={onClose} submit="Add to inbox"/></form>}
    {dialog.type === 'schedule-request' && <form onSubmit={(event) => useForm(event, (values) => onScheduleRequest(dialog.request, values))}><p className="modal-note">This adds the approved request to the Coordinator calendar and links it back to the inbox.</p><label>Use a program template<select value={form.templateId} onChange={(event) => update('templateId', event.target.value)}><option value="">No roles yet</option>{data.templates.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.roles.length} roles</option>)}</select></label><label>Program name<input autoFocus value={form.title} onChange={(event) => update('title', event.target.value)} required/></label><div className="form-pair"><label>Scheduled date<input type="date" value={form.date} onChange={(event) => update('date', event.target.value)} required/></label><label>Start time<input value={form.time} onChange={(event) => update('time', event.target.value)} required/></label></div><div className="form-pair"><label>Arrival time<input value={form.arrival} onChange={(event) => update('arrival', event.target.value)}/></label><label>Venue<input value={form.venue} onChange={(event) => update('venue', event.target.value)}/></label></div><div className="form-pair"><label>Length in minutes<input type="number" min="15" max="720" step="15" value={form.duration_minutes} onChange={(event) => update('duration_minutes', event.target.value)}/></label></div><label>Theme or purpose<textarea rows="3" value={form.theme} onChange={(event) => update('theme', event.target.value)}/></label><ModalActions onClose={onClose} submit="Add to calendar"/></form>}
    {(dialog.type === 'person' || dialog.type === 'edit-person') && <form onSubmit={(event) => useForm(event, dialog.type === 'person' ? onCreatePerson : (values) => onUpdatePerson(dialog.person.id, values))}><label>Full name<input autoFocus value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="e.g. Maria Santos" required/></label><label>Can help with <small>Separate roles with commas</small><input value={form.roles} onChange={(event) => update('roles', event.target.value)} placeholder="Prayer, song leader, teacher"/></label><label>Contact number <small>Optional</small><input type="tel" value={form.phone} onChange={(event) => update('phone', event.target.value)} placeholder="09xx xxx xxxx"/></label><label>Unavailable dates <small>Optional, use YYYY-MM-DD separated by commas</small><input value={form.blackoutDates} onChange={(event) => update('blackoutDates', event.target.value)} placeholder="2026-12-26, 2027-01-02"/></label><ModalActions onClose={onClose} submit={dialog.type === 'person' ? 'Add person' : 'Save helper'}/></form>}
    {dialog.type === 'delegated' && <form onSubmit={(event) => useForm(event, onCreateTask)}><label>Preparation task<input autoFocus value={form.title} onChange={(event) => update('title', event.target.value)} placeholder="e.g. Prepare the welcome table" required/></label><label>Assign to<select value={form.owner} onChange={(event) => update('owner', event.target.value)}><option value="">Choose a person</option>{data.people.map((person) => <option key={person.id} value={person.name}>{person.name}</option>)}</select></label><label>Due date<input type="date" value={form.due} onChange={(event) => update('due', event.target.value)} required/></label><ModalActions onClose={onClose} submit="Assign task"/></form>}
    {dialog.type === 'assignment' && <form onSubmit={saveAssignment}><label>Role or responsibility<input autoFocus value={role} onChange={(event) => setRole(event.target.value)} placeholder="e.g. Opening prayer" required/></label><div className="suggestion-head"><strong>Suggestions</strong><small>People with this role and fewer recent assignments appear first.</small></div><div className="suggestion-list">{suggested.slice(0, 4).map(({ person, count }) => { const match = person.roles.some((item) => item.toLowerCase() === role.trim().toLowerCase()); const isBusy = busy.includes(person.id); return <button type="button" key={person.id} className={`suggestion ${person.id === personId ? 'chosen' : ''}`} onClick={() => { setPersonId(person.id); if (status === 'open') setStatus('not_contacted'); }}><span className="suggestion-avatar">{initials(person.name)}</span><span><strong>{person.name}</strong><small>{match ? 'Role match' : person.roles.slice(0, 2).join(', ') || 'No roles listed'} · {count} assigned in these plans</small></span>{unavailable(person) ? <em>Unavailable this date</em> : conflictsFor(person.id).length ? <em>Time conflict</em> : isBusy && <em>Already assigned</em>}</button>; })}</div><label>Assign to<select value={personId} onChange={(event) => setPersonId(event.target.value)}><option value="">Leave this role open</option>{data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label><label>Response status<select value={status} onChange={(event) => setStatus(event.target.value)}>{Object.entries(STATUS).map(([key, item]) => <option key={key} value={key}>{item.label}</option>)}</select></label><ModalActions onClose={onClose} submit="Save assignment"/></form>}
    {dialog.type === 'message' && <><textarea className="message-box" readOnly value={dialog.message} onFocus={(event) => event.target.select()}/><div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Close</button><button type="button" className="button primary" onClick={() => navigator.clipboard?.writeText(dialog.message).then(onClose)}>Copy message</button></div></>}
    {dialog.type === 'delete-person' && <><p className="modal-note">Removing {dialog.person.name} opens their assigned roles so you can choose someone else.</p><div className="modal-actions"><button className="button secondary" onClick={onClose}>Keep person</button><button className="button danger" onClick={saveDelete}>Remove person</button></div></>}
    {dialog.type === 'reset' && <><p className="modal-note">This replaces the example data saved in this browser with the original sample programs and people.</p><div className="modal-actions"><button className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" onClick={onReset}>Restore examples</button></div></>}
    </section></div>;
}

function ModalActions({ onClose, submit }) { return <div className="modal-actions"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary">{submit}</button></div>; }
