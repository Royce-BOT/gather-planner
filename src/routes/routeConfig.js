/**
 * The route table is the single source of truth for screen names and navigation access.
 * Public routes can load without signing in; private routes require approved workspace access.
 */
export const routeConfig = {
  overview: { title: 'Overview', navLabel: 'Overview', icon: '◫' },
  services: { title: 'Service planner', navLabel: 'Service planner', icon: '▦' },
  team: { title: 'People', navLabel: 'People', icon: '♧', private: true },
  participants: { title: 'People', private: true },
  'volunteer-schedule': {
    title: 'Volunteer schedule',
    navLabel: 'Volunteer schedule',
    icon: '▦',
    private: true,
  },
  staffing: { title: 'Service staffing', private: true },
  'my-assignments': {
    title: 'My assignments',
    navLabel: 'My assignments',
    icon: '✓',
    private: true,
  },
  admin: { title: 'Admin workspace', navLabel: 'Admin workspace', icon: '⚙', admin: true },
  program: { title: 'Service program' },
};

/** Set of routes that must be left when workspace access is cleared. */
export const privateViews = new Set(
  Object.entries(routeConfig)
    .filter(([, route]) => route.private || route.admin)
    .map(([id]) => id),
);

/** Build breadcrumb labels from the route table to avoid duplicated titles. */
export const routeTitles = Object.fromEntries(
  Object.entries(routeConfig).map(([id, route]) => [id, route.title]),
);

/** Return the routes this account is allowed to show in the workspace navigation. */
export function getNavigation({ privateReady, member }) {
  return Object.entries(routeConfig)
    .filter(([, route]) => route.navLabel)
    .filter(([, route]) => !route.private || privateReady)
    .filter(([, route]) => !route.admin || (privateReady && member?.role === 'admin'))
    .map(([id, route]) => ({ id, label: route.navLabel, icon: route.icon }));
}

const routeKeys = ['view', 'service', 'section', 'range', 'month', 'person', 'status'];
const recordId = (value) => (/^[a-zA-Z0-9_-]{1,160}$/.test(value || '') ? value : '');

/** Only recognized UI state enters navigation. Permissions are checked separately by the app. */
export function readWorkspaceRoute(search, defaultMonth) {
  const params = new URLSearchParams(search);
  const month = params.get('month');
  const validMonth = /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(month || '') ? month : defaultMonth;
  return {
    view: Object.hasOwn(routeConfig, params.get('view')) ? params.get('view') : 'overview',
    serviceId: recordId(params.get('service')) || null,
    section: ['program', 'staffing', 'bulletin'].includes(params.get('section'))
      ? params.get('section')
      : 'program',
    range: params.get('range') === 'past' ? 'past' : 'current',
    overviewMonth: validMonth,
    scheduleMonth: validMonth,
    volunteerId: recordId(params.get('person')),
    status: ['open', 'awaiting', 'confirmed', 'declined'].includes(params.get('status'))
      ? params.get('status')
      : '',
  };
}

/** Query links work on the current static Vercel deployment and preserve OAuth/other parameters. */
export function workspaceHref(route, search = '') {
  const params = new URLSearchParams(search);
  routeKeys.forEach((key) => params.delete(key));
  params.set('view', Object.hasOwn(routeConfig, route.view) ? route.view : 'overview');
  if (route.view === 'program') {
    if (recordId(route.serviceId)) params.set('service', route.serviceId);
    params.set('section', route.section || 'program');
  }
  if (['services', 'staffing', 'program'].includes(route.view) && route.range === 'past')
    params.set('range', 'past');
  if (route.view === 'overview' && route.overviewMonth) params.set('month', route.overviewMonth);
  if (route.view === 'volunteer-schedule') {
    if (route.scheduleMonth) params.set('month', route.scheduleMonth);
    if (recordId(route.volunteerId)) params.set('person', route.volunteerId);
    if (route.status) params.set('status', route.status);
  }
  return `?${params.toString()}`;
}

/** Preserve ordinary link behavior for opening a view in another tab. */
export function followWorkspaceLink(event, navigate) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  event.preventDefault();
  navigate();
}

/** Keep direct navigation attempts behind the same role and access checks as the sidebar. */
export function canNavigateTo(routeId, { privateReady, member }) {
  const route = routeConfig[routeId];
  if (!route) return false;
  if (route.private && !privateReady) return false;
  if (route.admin && (!privateReady || member?.role !== 'admin')) return false;
  return true;
}
