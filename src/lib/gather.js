// Security-sensitive services stay framework-free and load before React in index.html.
export const GatherPlanner = window.GatherPlanner;
export const GatherAccess = window.GatherAccess;
export const GatherAuth = window.GatherAuth;
export const GatherConfig = window.GatherConfig;

/** Use the planner's shared date formatter throughout React views. */
export function formatDate(value) {
  return GatherPlanner.date(value);
}

/** Compare services by local date, then by start time. */
export { scheduleOrder } from './sabbath.js';
import { churchDate, timezone, scheduleOrder } from './sabbath.js';
import { normalizePlanner } from './sabbath.js';

/** Separate current plans from archived history without changing the stored records. */
export function serviceLists(planner, now = new Date()) {
  const current = [];
  const past = [];

  planner.services.forEach((service) => {
    const destination = churchLifecycle(service, planner, now).archived ? past : current;
    destination.push(service);
  });

  current.sort(scheduleOrder);
  past.sort((first, second) => scheduleOrder(second, first));
  return { current, past };
}

export function churchLifecycle(service, planner, now = new Date()) {
  return GatherPlanner.serviceLifecycle(
    service,
    new Date(`${churchDate(now, timezone(planner))}T12:00:00`),
  );
}

/** Format a YYYY-MM month key for calendar headings. */
export function monthLabel(month) {
  return new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });
}

/** Move a YYYY-MM key by months while keeping it within the supported year range. */
export function shiftMonth(month, amount) {
  const [year, monthNumber] = month.split('-').map(Number);
  const absoluteMonth = year * 12 + monthNumber - 1 + amount;
  const nextYear = Math.floor(absoluteMonth / 12);

  if (nextYear < 1 || nextYear > 9999) return month;
  return `${String(nextYear).padStart(4, '0')}-${String((absoluteMonth % 12) + 1).padStart(2, '0')}`;
}

/** Ask the planner model for a fresh, valid empty document. */
export function initialPlanner() {
  return normalizePlanner(GatherPlanner.empty());
}

/** Prefer the Google profile name and fall back to the email address. */
export function accountName(user) {
  const fullName = user?.user_metadata?.full_name;
  return typeof fullName === 'string' && fullName.trim() ? fullName : user?.email || 'Gather';
}

/** Create a compact profile label for the workspace header. */
export function initials(value) {
  return String(value || 'Gather')
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

/** Keep user-facing error wording consistent with the planner model. */
export function errorMessage(error, fallback) {
  return GatherPlanner.message(error, fallback);
}
