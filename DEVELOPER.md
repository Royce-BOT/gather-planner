# Gather developer guide

This guide covers the implementation, local development, database upgrades, authentication settings, deployment, and verification. See [README.md](README.md) for instructions for visitors, church members, editors, and admins.

Gather is a React single-page application built with Vite and backed by Supabase Auth and PostgreSQL. Vite creates the static production files; Supabase remains the backend. The browser-only planner model, access checks, and Google authentication stay in small plain JavaScript services while React renders the screens. Volunteer schedule projects the saved service assignments from the planner document; service conversations use a separate RLS-protected table installed by a migration. Retired ministry-team/event data remains preserved for backup compatibility.

## Architecture and file map

`index.html` loads the public configuration, planner model, access client, and authentication service before starting React. `src/main.jsx` mounts the app once. React components render the interface and call the existing browser services through `src/lib/gather.js`.

| File                                                                                             | Responsibility                                                                                                          |
| ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| [index.html](index.html)                                                                         | Small HTML shell, service load order, and React mount point                                                             |
| [src/main.jsx](src/main.jsx)                                                                     | React entry point; creates the root and loads shared styles                                                             |
| [src/App.jsx](src/App.jsx)                                                                       | Shared state, authentication callbacks, planner saves, comments, and the route controller                               |
| [src/routes/routeConfig.js](src/routes/routeConfig.js)                                           | Route labels and the public, approved-member, and admin access rules                                                    |
| [src/routes/WorkspaceRoutes.jsx](src/routes/WorkspaceRoutes.jsx)                                 | Maps each allowed route to its screen and connects screen actions                                                       |
| [src/components/](src/components/)                                                               | Shared workspace layout, Google sign-in screen, planner forms, and admin member review                                  |
| [src/views/PlannerViews.jsx](src/views/PlannerViews.jsx)                                         | Overview, services, volunteers, staffing, programs, and shared calendar controls                                        |
| [src/views/VolunteerScheduleView.jsx](src/views/VolunteerScheduleView.jsx)                       | Individual volunteer schedule, month/person/status filters, and assignment links                                        |
| [src/lib/gather.js](src/lib/gather.js)                                                           | React-facing helpers and adapters for the existing Gather services                                                      |
| [style.css](style.css)                                                                           | Navy & Sky theme tokens, responsive layouts, print rules, and notification animation                                    |
| [config.js](config.js)                                                                           | Public project URL, publishable key, church UUID, pinned SDK URL, and integrity hash                                    |
| [planner.js](planner.js)                                                                         | Framework-free model validation, safe import handling, public response validation, and service lifecycle calculations   |
| [access.js](access.js)                                                                           | Membership and public RPC calls, private reads, versioned writes, comments, response validation, and permission helpers |
| [auth.js](auth.js)                                                                               | Supabase SDK loading, Google OAuth, verified provider sessions, session restoration, and logout                         |
| [vite.config.js](vite.config.js), [scripts/copy-client-files.mjs](scripts/copy-client-files.mjs) | React build setup and copying the framework-free browser services into `dist/`                                          |
| [.prettierrc.json](.prettierrc.json)                                                             | Shared code formatting rules for the React app, browser services, and build files                                       |
| [migrations/](migrations/)                                                                       | Upgrades for approval, public projection, database hardening, and team scheduling/comments                              |
| [sql/](sql/)                                                                                     | First-admin bootstrap, isolated SQL tests, and read-only hosted verification                                            |
| [tests/](tests/)                                                                                 | Node tests for planner validation, authentication, access rules, service lifecycle, and secret scanning                 |
| [scripts/audit-secrets.mjs](scripts/audit-secrets.mjs)                                           | Redacted credential-pattern audit of repository files and reachable Git history                                         |
| [vercel.json](vercel.json), [.vercelignore](.vercelignore)                                       | Vite build output, production routes/security headers, and upload restrictions                                          |

### Follow the React startup

1. `index.html` loads `config.js`, `planner.js`, `access.js`, and `auth.js` in that order, then loads `src/main.jsx` as a module.
2. `src/main.jsx` mounts `src/App.jsx` into `<div id="root">` and imports the shared stylesheet.
3. `src/App.jsx` owns the screen state and calls the browser services for sign-in, access checks, planner reads/writes, and comments.
4. `src/routes/routeConfig.js` defines route labels and access. `src/routes/WorkspaceRoutes.jsx` selects the matching page and passes its actions.
5. `src/components/` contains shared layout and form pieces; `src/views/PlannerViews.jsx` contains the page content.
6. `src/lib/gather.js` gives React clean imports for the existing `window.Gather*` services.

This split keeps the React UI separate from the data and security rules. Change page layout in `src/views/` or shared controls in `src/components/`; change planner validation or Supabase behavior in the corresponding root service file.

### Theme

The Navy & Sky palette is centralized in `style.css` under `:root`. Use `--primary` for actions and branding, `--highlight` for selected items and banners, `--surface` for white panels, and `--ink` / `--muted` for readable text. Keep success, warning, and error tokens separate from decorative colors. Form controls use the darker `--control-border` for a visible boundary; cards and dividers use `--line`. Disabled controls use opaque colors, and keyboard focus uses a navy outline with an offset. The existing transparent logo supplies a CSS mask so the on-page mark follows the primary color without changing the original PNG files or Google's logo.

## Storage and access model

### Private planner document

Each church has one `public.gather_planners` row identified by its church UUID. Its `data` JSON document contains the required `services`, `team`, and legacy `songs` arrays plus optional `ministry_teams` and `team_events` arrays; `version` is the shared optimistic-lock counter. Older documents and backups without the optional arrays load as empty teams and events. Song library screens are removed, but existing song records remain private in the document and in backups to avoid discarding user data. Current and past services remain in the same `services` array. Import replaces the whole document rather than merging records.

Service records include a program order and may include private `tech_notes` and an `assignments` list. Legacy assignments are `{id, role, member_id}`; Sabbath workflow extensions are described below. Congregations can name their own roles; the form offers familiar roles as volunteer capability suggestions. Volunteer records can include `ministry_team_ids`, comma-separated `serving_roles`, recurring `availability` weekdays, and comma-separated `blackout_dates` in `YYYY-MM-DD` format. Ministry teams have `{id, name, description}` fields. Team events have `{id, team_id, title, date, time, location, notes}` fields and reference a ministry team. Existing records without these optional fields remain valid. Approved editors/admins maintain these records; approved viewers can read them and reply to their own assignments through the restricted RPC.

`public.gather_service_comments` stores service-specific messages separately from the versioned planner. RLS permits select/insert only for approved, email-verified members of the same church. A private trigger derives the author's display name from the approved membership, so clients cannot impersonate another member. Approved viewers can post comments without gaining planner edit access. Messages are limited to 2,000 characters. The browser loads the most recent 100 messages and offers a manual refresh. Comments are not included in public schedules or planner backups.

`public.gather_members` holds church/user membership, role, approval status, display details, request/review timestamps, and an `updated_at` concurrency token. Supabase manages the underlying accounts in `auth.users`. Account metadata may supply a display name; it never determines church permissions.

| Account state                          | Private planner                | Planner writes | Private backups | Member management |
| -------------------------------------- | ------------------------------ | -------------- | --------------- | ----------------- |
| Visitor, pending, rejected, or revoked | Denied; public projection only | Denied         | Hidden          | Denied            |
| Approved, email-verified viewer        | Read/print without contacts    | Denied         | Redacted export | Denied            |
| Approved, email-verified editor        | Read/print                     | Allowed        | Export/import   | Denied            |
| Approved, email-verified admin         | Read/print                     | Allowed        | Export/import   | Own church only   |

The UI permission helpers determine which controls to display. PostgreSQL policies and restricted functions enforce access independently of the UI. Keep RLS enabled. Authenticated users can select only their own membership directly; admins use RPCs to list or review members in their church.

### Public projection

Visitors do not download the private planner JSON. `GatherAccess.publicPlanner()` calls `gather_public_planner(p_church_id)`, which constructs an explicit field allowlist inside PostgreSQL. Both `anon` and `authenticated` can execute this function; anonymous private-table reads and all anonymous writes remain denied.

The public RPC response contract is `{ services: [...] }`:

| Record                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Allowed fields                                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Service                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `id`, `title`, `date`, `time`, `theme`, `location`, `program`                                            |
| Program item                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | `title`, `minutes`, optional `hymn_number`, `hymn_title`, `scripture`, and explicitly published `person` |
| Only services with the actual JSON boolean `is_public: true` are published. A program item's `person` is included only with `public_assignment: true`; team-role assignments, member availability, blackout dates, preparation notes, tech notes, and conversations are never part of the public projection. Truthy strings do not enable publication. Public `location` comes from the separate public attendance location; the private service location is never its fallback. The service comments table grants no access to `anon`. |

Private preparation and tech notes, volunteer contact information/directory, ministry teams and memberships, team schedule events, account emails, memberships, legacy song data, service assignments, availability, blackout dates, comments, unmarked program assignments, and backups are excluded at the database boundary. The client also rejects unexpected public response fields, but this validation is an additional check after the database projection. Do not replace the RPC with anonymous SELECT permission on `gather_planners`.

Existing records stay private until an editor/admin explicitly publishes them. An empty public page can therefore be the expected result of a successful upgrade.

### Authentication and private loading

The public page starts loading without a forced sign-in screen. `auth.js` loads the pinned Supabase browser SDK and creates one public client with persisted sessions, automatic token refresh, URL-session detection, and the implicit OAuth flow.

Gather uses Google OAuth as its only browser sign-in path. The client verifies each session with `auth.getUser()` and accepts only a confirmed account whose Supabase provider metadata includes Google. `GatherAccess.refresh()` checks membership through `gather_request_access`, then calls `gather_read_planner` for a role-filtered `data,version` snapshot after approval. Google sign-ins preserve existing approved, rejected, and revoked statuses and reviews.

The controller keeps public and private data separate. Request epochs and account identity checks prevent a stale asynchronous response from restoring an earlier account's private data. Logout/access loss clears private records, edit forms, import state, admin review state, and notifications, while leaving public browsing available.

Focus, visibility changes, and a one-minute check recheck membership while the page is active. The database enforces future requests using current permissions; already downloaded data disappears from the interface when access is rechecked. Shared planner changes use **Refresh data** rather than a realtime push subscription.

### Administration and database guards

`gather_list_members` and `gather_review_member` require an approved, email-verified admin in the requested church. Reviews carry the member's `updated_at` value so stale actions fail. Admins cannot review themselves. Approval defaults to Viewer unless another role is explicitly selected.

Membership changes serialize through church lock rows in the private schema. The membership trigger protects the last approved admin, including privileged direct membership changes and user-deletion cascades. Planner writes use the same church lock plus fresh authorization checks to prevent a save waiting on concurrent revocation/demotion from succeeding with stale editing permission. Stronger-isolation transactions conflict through the lock revision. Whole-church deletion intentionally removes its members.

## Save, validation, and notification behavior

An edit updates the in-memory document, then `save()` validates a cloned snapshot. `GatherAccess.save()` updates the church row only when its `version` equals the version loaded by the client, sends `version + 1`, and verifies the returned version. The database also requires a one-step version increment. A stale editor cannot silently overwrite a newer save.

A confirmed save updates the controller's confirmed snapshot and displays **Saved**. A rejected save reports **Not saved**; an ambiguous request/response failure reports **Save not confirmed**. On failure, the controller restores its last confirmed snapshot and reloads server data before further editing. An uncertain result may already have reached the server, so inspect the reloaded plan before retrying.

Notifications remain visible for most of a six-second interval, then fade during its final 600 milliseconds. A new notification restarts the timer/animation. Reduced-motion preferences disable the animation while retaining timed dismissal. Logout clears the timer and message immediately.

`GatherPlanner.validate()` checks loaded/edit/import data, IDs, real calendar dates, times, whole-number durations, publication booleans, unsafe keys, and nesting. Invalid form drafts remain open for correction. Backup imports require valid model data, safe property names, and a file no larger than 10 MiB. Exports include the entire private document, including current and past services and publication choices.

## Service lifecycle and history

`GatherPlanner.serviceLifecycle(service, now)` calculates `finished`, `archived`, and `archiveDate` without mutating records. `localDate()` and the lifecycle helper use the browser's local calendar, avoiding UTC parsing and daylight-saving arithmetic.

- A service is finished when its date is before today's local date. Its scheduled time does not mark it finished during the same day.
- A service is archived on the same numbered date of the next calendar month, clamped to that month's final day.
- Invalid dates or clocks do not produce a finished/archive classification.

| Service date       | Finished begins    | Past programs begins |
| ------------------ | ------------------ | -------------------- |
| September 19, 2026 | September 20, 2026 | October 19, 2026     |
| December 31, 2026  | January 1, 2027    | January 31, 2027     |
| January 31, 2027   | February 1, 2027   | February 28, 2027    |
| January 31, 2028   | February 1, 2028   | February 29, 2028    |

`src/lib/gather.js` partitions the same service array for **Current plans** and **Past programs**. Current plans sort by date/time ascending; past programs sort most recent first. The overview month calendar displays all services in the selected month, including archived services; the planned service count omits archived services. Search applies to the selected list. The program's Back target follows its calculated category, including after rescheduling a past service into the future.

The active page checks for a changed local date every minute and on focus/visibility changes. Reclassification performs no database write or history-specific request. Different device time zones can cross a cutoff at different moments. Service history does not delete records, alter permissions, unpublish services, or remove team/song records. Published history remains public until an editor/admin unpublishes it.

## Run locally

Use Node.js 20.19 or newer, or Node.js 22.12 or newer. Install the project dependencies once from the repository root, then run Vite for local development:

```powershell
npm.cmd install
npm.cmd run dev
```

Open the local URL printed by Vite (normally **http://127.0.0.1:5173/**). Vite serves the React source directly and refreshes the browser after edits. Stop it with Ctrl+C. Authentication requires internet access for the Supabase SDK and project. Use the local HTTP server rather than opening `index.html` with `file://`.

Useful project commands:

```powershell
npm.cmd run format
npm.cmd run build
npm.cmd run preview
npm.cmd run check
npm.cmd test
npm.cmd run audit:secrets
```

`npm run format` applies the shared Prettier style to the React app, existing browser services, scripts, remaining tests, and top-level Markdown/configuration files. `npm run build` writes the deployable static site to `dist/`; `npm run preview` serves that production build locally. On macOS/Linux, use `npm` instead of `npm.cmd`.

Browser activity uses the Supabase project in `config.js`. Use a separate test project for experiments that should not affect church data. Automated Node tests use fixtures rather than the live project configuration.

The secret audit reads tracked/nonignored files, reachable Git blobs, and commit messages. It reports redacted locations/classifications/counts and summarizes synthetic fixture matches by default. Use `npm.cmd run audit:secrets -- --include-fixtures` to include all redacted fixture locations. A pattern scan cannot prove the absence of every possible credential or private record.

## Database installation and upgrades

### Existing installation

If upgrades fail with prerequisite errors, use [sql/upgrade-existing-gather.sql](sql/upgrade-existing-gather.sql) in the **existing Gather Supabase project**, as `postgres`. Export a backup first. Copy the whole file into a new SQL Editor query and run it once. This complete bundle includes all six upgrades in dependency order inside one transaction; it does not include setup, account promotion, fixtures or planner resets. It checks that the original Gather tables exist and stops if the wrong project was selected. The final result is `Gather upgrade completed. Refresh the app.` Any error prevents the transaction from committing; resolve that error before proceeding.

The bundle is generated by `npm run sql:upgrade` from the migration files below. Do not hand-edit its sections. `node scripts/build-upgrade.mjs --check` verifies it is current, and the SQL suite exercises both an original-schema upgrade and reruns on upgraded data, including preservation of planner JSON/versions and existing memberships. Individual migrations remain available for installations where the missing upgrades are known.

Export a private Gather backup and retain a database snapshot/backup if available. In the existing Supabase project's SQL Editor, run only missing upgrades, as the project owner (`postgres`), in this order:

1. [migrations/20261013_member_approval.sql](migrations/20261013_member_approval.sql)
2. [migrations/20261013_public_view.sql](migrations/20261013_public_view.sql)
3. [migrations/20261013_audit_hardening.sql](migrations/20261013_audit_hardening.sql)
4. [migrations/20261124_team_scheduling_and_service_comments.sql](migrations/20261124_team_scheduling_and_service_comments.sql)
5. [migrations/20261201_sabbath_workflow.sql](migrations/20261201_sabbath_workflow.sql)
6. [migrations/20261202_participants_contact_privacy.sql](migrations/20261202_participants_contact_privacy.sql)

If approval and public viewing are installed, apply only audit hardening if it is still missing. If approval alone is installed, begin with public viewing. Check the installed state before running SQL; the migrations also check prerequisites. Confirm each transaction succeeds; a failure rolls back that migration. Keep the error and address its cause before continuing.

**Do not rerun `setup.sql` on an existing installation.** It creates the original tables and a new church. The upgrades preserve existing church IDs, planner JSON, and planner versions. Rerunning the upgrades preserves membership statuses, review timestamps, and planner records, but does not replace verifying which upgrades are already installed. The scheduling/comments migration requires all three existing upgrades and creates only the comments table, its RLS policies, and the service-only public projection; it does not delete legacy song records.

Apply migration 4 before deploying the updated browser files. The client expects the new `{ services }` public response and uses the comments table for service conversations.

Apply migration 5 for Sabbath planning and volunteer replies. It adds `gather_respond_assignment` and extends the explicit public allowlist with hymn numbers/titles and Scripture references. It does not rewrite any planner rows, versions, memberships or publication flags. Existing installations apply only missing migrations; do not rerun `setup.sql`.

Apply migration 6 **before enabling viewer access to the participant/contact-privacy client**. Private loads and background refreshes prefer `gather_read_planner`. If that specific RPC is missing, the client re-verifies identity and membership and permits a legacy table read only for an approved admin/editor, with a visible database-update notice. Viewers never use this compatibility path, and authorization/network/validation errors do not trigger it. The migration changes the raw planner SELECT policy to approved verified editors/admins only. Its SECURITY DEFINER read RPC returns full data to editors/admins and removes contact fields for viewers. Anonymous, pending, revoked, unverified and other-church reads are denied. Existing JSON, numbers, IDs and versions are preserved. Until the migration is applied, the old database's contact-read policy has not been upgraded; the frontend compatibility fix does not substitute for it.

Older public RPC responses containing exactly `services` and the retired `songs` array are adapted by discarding `songs` and strictly validating the service projection. Other unexpected public fields still fail closed. Church-access/public-load requests have a 15-second timeout, and private access failures show their actual error with a retry instead of being presented as empty public schedules. A missing migration does not imply that stored plans have been deleted.

Participants and volunteers remain in the existing `team` collection so saved assignment IDs, responses, schedules and backups remain compatible. Optional `person_type` is `participant` or `volunteer`; absent values mean volunteer. The Participants directory uses editable `serving_roles` strings. Both person forms require the existing `contact` string as their telephone field, but legacy records missing it still validate. Moving a person changes only their category, preserving assignments. Recurring weekday controls and the generic volunteer role checklist were removed; legacy values are preserved without enforcing hidden weekday restrictions. Date-specific blackouts remain active.

Contact redaction removes `contact`, `phone`, `phone_number`, `contact_number`, `mobile` and `telephone` keys recursively, including nested legacy data. Viewer snapshots/exports contain `contacts_redacted: true`; the client also applies defensive redaction when exporting and refuses to save/import marked incomplete documents. Admin/editor exports preserve full contacts and legacy values. This is enforced by database access and response projection, in addition to hidden UI fields. The existing public RPC and both bulletin allowlists still exclude contacts.

Because viewer comments previously checked service existence by directly reading the planner under RLS, migration 6 replaces that part of the comment policy with an access-checked boolean helper. Viewers retain comments and their own assignment replies without raw planner access. The SQL privacy suite verifies these behaviors and direct API bypass attempts.

### Sabbath records and confirmation permissions

`src/lib/sabbath.js` is the shared source for congregation-local dates, upcoming Saturday, staffing summaries, copies, overlap detection, volunteer schedule entries and print projections. React views derive their state from the same planner snapshot. `planner.js` validates backups without mutating them; the React boundary adds missing optional arrays in memory.

The `volunteer-schedule` route replaces `teams` and `team-schedule`. `volunteerScheduleEntries()` filters the original saved service assignments by month, volunteer and reply status, and includes service/assignment IDs for direct editing. Volunteers no longer edit ministry-team memberships, and removed team/event views and form handlers are not shipped. Legacy `ministry_teams`, `team_events`, and `ministry_team_ids` still validate and round-trip through backups unchanged. This UI replacement needs no additional SQL migration or Supabase permission changes.

New optional root fields are `settings` (`congregation_name`, IANA `timezone`), `program_templates` (service-shaped records without a date), and `lesson_quarters` (`id`, `title`, `resource`). The initial timezone is Asia/Manila; set the congregation’s actual timezone in Overview. Services can store `arrival_time`, `lesson_quarter_id`, and `lesson_topic`. Program items retain legacy `person` and can add `assignment_id`, `hymn_number`, `hymn_title`, `scripture`, and private `cue`.

An assignment retains `id`, `role`, and `member_id`, adds `status` (`open`, `awaiting`, `confirmed`, `declined`), and can add `arrival_time` and `responded_at`. Empty member IDs are required open slots. A legacy assigned role without a status awaits a reply. A missing volunteer counts as open without rewriting the legacy record. Roles accept congregation-defined names. Class teachers and substitutes are ordinary assignments with shared `class_id`, `class_name`, and an `optional` flag on the substitute; no separate class staffing list is stored.

Volunteer `email` is the unique, case-insensitive Google sign-in email, separate from free-text `contact`. An approved, email-verified member, including a Viewer, may call `gather_respond_assignment(church, service, assignment, expected_member, response)`. The SECURITY DEFINER function locks the planner and membership revision, rechecks approval, compares the authenticated account email with the assigned volunteer’s unique email, and modifies only that slot’s status/timestamp. It increments the existing planner version, so stale editor writes conflict normally. Anonymous, other-church, unverified, revoked and other-volunteer replies are denied. No viewer table-write permission or bearer-link credential is added.

Copies get fresh service/assignment/class IDs, remapped item references and unpublished visibility. Including volunteers resets all their invitations to Awaiting reply; excluding volunteers also clears free-text participants. Legacy songs and unknown string fields remain preserved in existing records/backups. Backups keep the raw JSON document format and include templates, settings, classes, quarter resources and replies. Accounts/memberships/comments remain outside backups.

The congregation bulletin is built from a dedicated allowlist (order, hymns and Scripture). `programOrder` resolves cumulative times, assigned people, and cues for the authorized Program view. It is separate from the public `bulletin` projection, which has no leader mode. Program, Staffing, and Preview Bulletin reuse the existing service route; assignment shortcuts select Staffing and the exact assignment dialog. The single print action lives inside the preview. Print CSS hides the interactive workspace completely and keeps bulletin rows together across pages. Public browsing remains backed by the database allowlist, which excludes cues, staffing, classes, lesson resources and contacts. There is no per-service bulletin-disable setting in the current model; this redesign adds no database setting or migration. Service dates remain local `YYYY-MM-DD` dates with separate local times, including Friday Vespers whose instant falls on Saturday UTC.

The simplified navigation reuses `team` and `participants` as People tabs; `staffing` remains an authorized route with its main entry inside a service. No collection is renamed or migrated. `routeConfig.js` parses and creates query links for the selected service/section, history range, calendar month, person, and reply status. The controller updates browser history and checks permissions again on Back/Forward; URL state never grants access. Links preserve ordinary new-tab behavior. `nextService` compares church-local dates and times using the congregation timezone, independent of the viewer’s device timezone.

Comment drafts live only in App memory, keyed by service ID. They survive section/service switches, clear after successful posting or account changes, and warn on browser unload. They are never added to planner backups, the bulletin, URL parameters, or browser storage. Native dialogs have accessible titles and focus inline validation errors. The mobile menu supports Escape, and backup import has a keyboard-accessible button using the original file/import handler.

Other devices read a newer planner version on focus or every 60 seconds; the current device updates after a confirmed write/reply. Concurrent saves retain the existing optimistic conflict handling. This is polling, not a realtime subscription.

The approval upgrade retains legacy editor/viewer roles and approves those memberships. New requests default to pending/viewer. Legacy request timestamps reflect the upgrade because the old schema did not record them. The public migration does not mark existing records public.

Audit hardening adds concurrent-write authorization checks, excludes invalid public calendar dates/duplicate IDs, and enforces the document's three required root arrays on future writes. Its `NOT VALID` constraint leaves malformed historical rows intact. If the client refuses such a document, keep an owner-only database backup and prepare a reviewed correction before editing; do not reset or discard the planner.

### Completely new project

Run [setup.sql](setup.sql) once, retain the returned church UUID, then run all four upgrades in the order above. Configure that UUID in `config.js`. Bootstrap the first approved admin only after the upgrades.

### First-admin bootstrap

Skip this step when the church already has an approved admin. Subsequent promotions belong in the Admin workspace.

1. Sign in to the intended Google account and confirm it has a verified email.
2. Copy the existing church UUID from `gather_planners.id` and the account UUID from Supabase Authentication → Users.
3. Open [sql/first-admin.sql](sql/first-admin.sql), replacing both `REPLACE_WITH_CHURCH_UUID` and `REPLACE_WITH_EXISTING_USER_UUID` with those explicit UUIDs.
4. Run the edited script once in SQL Editor as the project owner. It refuses an unverified user or a church that already has an approved admin.
5. Sign in and choose **Refresh data** to load the Admin workspace.

No registrant automatically becomes an admin. Keep a second trusted admin so another admin can manage your membership; self-review is denied and the last approved admin is protected against removal/demotion.

## Public browser configuration

[config.js](config.js) holds `url`, `key`, and `churchId`. Preserve the existing project values unless intentionally connecting to another project. New installations need the Project URL, public publishable key, and the church UUID.

These are public browser values. Never place a `service_role` key, Supabase secret key, or Google Client Secret in browser assets or Git history. Google credentials belong in Supabase dashboard settings. Plain browser JavaScript does not automatically read Vercel environment variables, so setting them alone does not configure this app.

Public viewing uses the publishable key with the database `anon` role, without creating an Auth account. **Do not enable Supabase Anonymous Sign-Ins for this feature.** The public migration installs the RPC grants; no anonymous private-table SELECT policy should be added manually.

The Supabase browser SDK is pinned to **2.117.3**, loaded with a SHA-384 integrity hash and `crossorigin="anonymous"`. When upgrading it, review official package changes/advisories, recompute integrity from the exact CDN file, and update `sdkUrl`, `sdkIntegrity`, and `script-src` in `vercel.json` together. If changing projects, update the exact HTTPS/WSS origins in `connect-src` too. Run `npm run dev` for local development; Vercel applies the production security policy in `vercel.json`. Google Fonts remains an external dependency with system-font fallbacks.

## Authentication settings

### Google provider and redirects

Gather exposes Google sign-in only. The browser rejects sessions that do not include Google in Supabase provider metadata. To make Google the only provider for every client using this Supabase project, disable the Email provider in the dashboard; this affects other apps that share the project.

Configure Authentication -> URL Configuration with the actual app addresses:

| Setting                             | Example                         |
| ----------------------------------- | ------------------------------- |
| Site URL                            | `https://YOUR-SITE.vercel.app/` |
| Development Redirect URL            | `http://127.0.0.1:5173/`        |
| Production Redirect URL             | `https://YOUR-SITE.vercel.app/` |
| Custom-domain Redirect URL, if used | `https://YOUR-DOMAIN/`          |

During local-only setup the Site URL may be localhost; change it for production. Gather returns to the current page without its query/fragment. Match the path and trailing slash. If using `/index.html`, allow that exact address too, or consistently open `/`. Other ports or preview domains require their own allowed return URLs. See [Supabase redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).

### Google Cloud OAuth client

1. In Google Cloud Console → Google Auth Platform, configure Branding and Audience. While in Testing, add the accounts being tested to the test-user list.
2. Create an OAuth client of type **Web application**.
3. Add Authorized JavaScript origins for `http://127.0.0.1:5173`, `https://YOUR-SITE.vercel.app`, and any custom domain. Origins have no path or trailing slash.
4. Add Authorized redirect URI `https://YOUR-PROJECT-REF.supabase.co/auth/v1/callback`, copying the exact value from Supabase's Google provider page.
5. Enable Google in Supabase Authentication → Sign In / Providers and save the Client ID/Client Secret there. Leave skip-nonce-check disabled.

The Google callback goes to Supabase; final app URLs belong in Supabase's redirect allowlist. Google sign-in still requires church approval and preserves existing membership status. See [Supabase Google sign-in](https://supabase.com/docs/guides/auth/social-login/auth-google).

## Verification and release checklist

### Local checks

Run `npm run check` for plain JavaScript syntax, `npm test` for the remaining planner/auth/access/lifecycle fixtures, and `npm run build` to compile React and prepare the Vercel output. These local checks do not connect to the production database or verify live OAuth redirects.

The October 13, 2026 SQL audit recorded **130 security assertions** in an isolated PostgreSQL 18 cluster: 81 core permission/member checks and 49 public-interface checks, plus nine migration/bootstrap preservation checks and six two-connection concurrency scenarios. These exercise actual RLS/RPCs using a minimal `auth.users`/`auth.uid()` fixture and synthetic claims. They include anonymous/pending/viewer/editor/admin access, exact public projection contents, denied writes, church/last-admin protections, and saves racing revocation/demotion. Rejected writes leave JSON and versions unchanged. The presentation/history updates added no migration and did not rerun that historical SQL suite.

To repeat the SQL checks with Windows PostgreSQL installed:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File sql/test-local.ps1
# If PostgreSQL is installed elsewhere:
powershell -NoProfile -ExecutionPolicy Bypass -File sql/test-local.ps1 -PostgresBin "C:\path\to\PostgreSQL\bin"
```

The runner creates/removes a temporary local cluster, tests all six upgrades (including reruns without document/version changes), and runs [sql/security-tests.sql](sql/security-tests.sql), [sql/public-security-tests.sql](sql/public-security-tests.sql), [sql/sabbath-security-tests.sql](sql/sabbath-security-tests.sql), and [sql/contact-privacy-tests.sql](sql/contact-privacy-tests.sql). Core legacy security fixtures run before the privacy policy change; the new suite verifies the narrower viewer read policy afterward. It does not connect to the live project. Mocked client tests do not prove database policies, and local SQL fixtures do not exercise hosted Auth/PostgREST.

Run `npm run test:browser` with installed Chrome (`GATHER_CHROME` can override its executable path). It starts a local Vite instance, injects fake records/auth only into that test server, blocks live Supabase requests and uses a disposable browser profile. It verifies the copy/decline/replacement/confirmation scenario with Overview after each change, empty-state prefill, Saturday handling, multiple services, local Friday/UTC Saturday Vespers, class-specific decline and conflict shortcuts, retained comments, compact assignment editing, mobile layout, and the single public PDF flow including pagination and privacy. Screenshots and PDFs are written to ignored `artifacts/sabbath-qa/`. No fixture is included in production builds. `npm run test:sql` runs the disposable Windows PostgreSQL suite.

That SQL audit is a historical record. It does not mean the React interface, live Google sign-in, or a deployed build has been checked. Use the hosted checklist below for those checks.

### Hosted/browser checklist

Use a separate test project and test accounts for writes or role changes:

1. Browse logged out/incognito. Check public loading/empty/error/retry states, published schedules, Google sign-in, public printing, and desktop/mobile layout. Editing, team directory, backups/import, and Admin must be hidden.
2. Publish a service, set a distinct public attendance location, and mark only one program assignment public. Inspect the logged-out `gather_public_planner` response for the `{ services }` allowlist. Confirm private locations, preparation/tech notes, volunteer contacts, staffing, availability, blackout dates, comments, emails, memberships, and unmarked program assignments are absent. Unpublish and refresh. Direct anonymous private-table reads/writes/admin RPCs must fail.
3. Sign in with Google. Before admin approval, the account should browse public content without a private fetch; direct private reads/edits must fail. Test Google consent/redirects, persisted sessions, unsupported non-Google sessions, and dismissal of cancelled OAuth feedback.
4. Approve a Viewer and check status: private records become read-only and direct writes fail. Approve an Editor and verify saves/publication. Editor member-list/review RPCs and cross-church private/admin access must fail.
5. Reject/reconsider/revoke accounts and verify later Google sign-ins preserve status/public browsing. Recheck a revoked session and confirm private records/forms disappear. Check self-review, last-admin protection, stale member actions, and concurrent admin actions.
6. Use two editor sessions to check a stale-save conflict. Check services/program order, volunteer roles/availability/blackouts, tech notes, service comments as Viewer and Editor, printing, and backups. Logout must clear private records/forms/admin state and retain public browsing.
7. Create services dated today, yesterday, and one calendar month ago. Verify finished status, current/past filters, overview counts/calendar, sorting/search, and the month-end examples above. Reschedule an archived service into the future and check its Back target. Published history stays public; unpublished history stays private; viewer controls stay read-only; backups retain all services.
8. Check **Saved** after a successful edit and its fade/dismissal, a replacement message restarting its timer, reduced-motion behavior, and immediate message cleanup on logout.

For owner-only read-only hosted inspection, run [sql/verify-live-readonly.sql](sql/verify-live-readonly.sql) and compare installed schema/grants/functions with the migrations. It outputs metadata and aggregate legacy-data health counts, without private planner/member rows, routine bodies, or setting values. Policy/constraint literals are redacted; custom names remain visible, so retain output with the owner. Extra live functions/policies need review. If malformed-data counts appear, retain an owner-only backup and review a correction before editing.

## Deployment

Gather keeps the existing Vercel + Supabase architecture. Use repository root, the configured build command `npm run build`, output `dist`, and a supported Node version (Node 24 was used for local verification). The existing `vercel.json` already sets the build/output configuration. Apply pending SQL migrations in order; this client requires migration 6 for participant/contact privacy before deployment. Set Supabase Auth’s Site URL and allowed redirect URLs to the actual production domain before testing Google sign-in.

When a release is authorized, run checks, review the diff, and commit/push through the repository's Vercel Git integration. Use repository root and Framework Preset **Other**. `vercel.json` installs dependencies, runs `npm run build`, publishes `dist/`, and applies exact public routes and security headers; `.vercelignore` restricts uploads. Keep both. A generic static host serving the entire repository root does not apply these restrictions. See [Vercel configuration](https://vercel.com/docs/project-configuration/vercel-json) and [deployment exclusions](https://vercel.com/docs/deployments/vercel-ignore).

The production output contains `index.html`, the compiled React JavaScript and CSS under `/assets/`, `config.js`, `planner.js`, `access.js`, `auth.js`, and the three logo/icon images. React source files, tests, and developer documentation are build inputs or repository-only files; only Vite's `dist/` output is served. Keep SQL, backups, and local QA artifacts outside public routes.

Keep privileged credentials/private backups out of the repository. Do not commit `.local-qa` artifacts. `.gitignore` excludes new environment files/private backups; it cannot erase already committed Git history.

After an authorized deployment:

1. Set the actual production Site URL/redirects in Supabase and origins in Google.
2. Check response security headers and confirm `/README.md`, `/DEVELOPER.md`, `/setup.sql`, `/.env`, `/src/App.jsx`, `/sql/first-admin.sql`, and `/tests/access.test.mjs` return 404.
3. Check the console for CSP/SRI failures, then perform the hosted/browser checklist before inviting users.

Local builds and fixtures do not establish hosted Vercel behavior. Verify the deployed version when investigating a report; a correct workspace change does not update an older deployment until it is deployed.

## Troubleshooting authentication refresh loops

Repeated `token?grant_type=refresh_token` requests followed by `429 Too Many Requests` can accompany a browser warning that a session expires in a negative number. Check automatic device date/time and time zone, an old OAuth return URL, and the failed request's response error. If refreshed sessions still appear expired, Gather pauses session refresh handling and hides private records instead of continuously re-verifying the session.

On Windows, use Settings → Time & language → Date & time → Sync now. Close duplicate app tabs, let the rate limit recover, and start a fresh sign-in from the normal app address. Do not reopen or share URLs containing OAuth session tokens; do not share access/refresh tokens from Network tools. If the clock is correct, inspect the actual response error before assuming a cause. See [Supabase Auth rate limits](https://supabase.com/docs/guides/auth/rate-limits).
