# Gather — User Guide

Gather helps your church organize worship services, schedule volunteers, and coordinate each team. Use this guide to browse schedules, prepare a service, and manage your church workspace.

The website screens are built with React. The existing planner, Supabase access checks, and Google sign-in services remain in plain JavaScript so the interface can change without changing how church data is stored or protected. See [DEVELOPER.md](DEVELOPER.md) for the project map and local development steps.

The main menu contains **Overview**, **Service planner**, **People**, **Volunteer schedule**, and **My assignments**. **People** groups the existing **Volunteers** and **Participants** directories as tabs. Admins find **Admin workspace** below the main navigation. On a phone, choose **Menu** to open navigation. Expand **Backups** for export/import, and open **Account** for your account details and **Log out**.

## Browse worship schedules

1. Open your church's Gather website. You can browse published content without an account.
2. Use **Overview** to find the next service, or open **Service planner** to browse schedules.
3. Choose **Current plans** for upcoming and recently finished services, or **Past programs** for older services. Use the search box to find an entry in the selected list.
4. Choose **Open program** on a service to see its theme, program order, durations, and any publicly shared assignments.
5. Choose **Preview Bulletin**, then **Print / Save as PDF** inside the preview.

Choose **Refresh schedules** to check for updated public content. If no schedules are listed, your church may not have published any yet. Use **Try again** if schedules fail to load.

## Sign in with Google

1. Choose **Sign in with Google** in the header.
2. Choose your Google account and complete Google's sign-in steps.
3. After your first sign-in, a church admin must approve workspace access.

While **Awaiting admin approval** appears, you can continue browsing public schedules. Choose **Check status** after an admin reviews your request. If your request is declined or access is revoked, contact your church admin; public browsing remains available.

Choose **Back to public schedules** to close the sign-in screen. Open **Account** in the header and choose **Log out** when you finish using your account; you can continue browsing public content.

## Check what your account can do

| Your access                                                | Available actions                                                                                                     |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Visitor or account awaiting approval, declined, or revoked | Browse and print published services.                                                                                  |
| Approved viewer                                            | Read/print schedules without contact numbers, reply to their assignments, post comments, and export without contacts. |
| Approved editor                                            | Viewer actions, plus add, edit, and delete planner entries, publish content, and import backups.                      |
| Approved admin                                             | Editor actions, plus approve requests and manage member roles and access.                                             |

Signing in alone does not enable editing. Ask your church admin if you need a different role.

## Plan or edit a service

Overview starts with **This Sabbath**, using the congregation timezone (initially Asia/Manila; change it in **Congregation settings**). It shows the upcoming Saturday, including the whole of Saturday itself. Open roles, declines, awaiting replies, and detected overlaps link directly to the corresponding assignment. When there are no programs, **Plan this Sabbath** opens a dated plan. **Copy last Sabbath’s plan** reuses a previous Saturday’s service through the existing copy dialog. The monthly calendar remains below for planning ahead.

Within a service, use **Program**, **Staffing**, and **Preview Bulletin** without returning to the sidebar. Staffing rows show the role, person or **Unassigned**, reply status, and **Assign** or **Change**. **More** contains **Remove role**, with the same confirmation safeguards. Expand **Service Comments** to read or post updates; comments start collapsed.

**Continue planning** opens a Sabbath program that needs attention, prioritizing missing roles. Awaiting replies can be expanded to review the individual invitations. If several programs share a date, use **Another program on this day** to switch services while keeping your current section. Links remember the service, section, schedule filters, and calendar month, so browser Back, Forward, and refresh keep your place. Unsent comments remain with their service as you switch sections or programs; refreshing or closing the browser warns about an unsent draft. Drafts are cleared when accounts change.

Start with **Sabbath School** or **Divine Worship**, or choose Friday Vespers, Adventist Youth, Communion, or a blank service. Set the date explicitly for Friday Vespers. **Customize** in the reusable-program library changes a template’s name, time, roles, order, hymns, Scripture, and cues. Changes affect future plans created from the template. Use **Save as template** inside a program to create another reusable order.

Choose **Copy** on a previous service, set its new date, and optionally copy volunteers. Program details, required roles, classes and lesson information carry over. Every copied invitation awaits a fresh reply; copied plans start unpublished. Without the volunteer option, both role assignments and free-text participants are cleared.

These actions require an approved **Editor** or **Admin** account.

1. Open **Service planner** and choose **Plan a service**.
2. Choose a program template, then enter the **Service name**, **Date**, **Start time**, and optional arrival time.
3. Add the theme, church member location, preparation notes, and private tech crew notes as needed.
4. Leave publication unchecked while preparing a private plan. Follow the publishing instructions below when it is ready for visitors.
5. Choose **Save changes** and wait for **Saved**.
6. Choose **Open program** to prepare the service order.

To change an existing service, choose **Edit** on its card or **Edit service** inside its program. To delete a service, choose **Delete** on its card and confirm the prompt. Use **Past programs** to find an older service before editing it.

Each successful save shows **Saved**, which fades away after a few seconds. Wait for the result before continuing. Choose **Refresh data** before editing if another person may have changed the planner.

## Build the service program

1. Open a service and choose **Add program item**.
2. Enter the item title and a duration of 1–300 whole minutes. Link a service assignment or enter a participant. Add a hymn number/title, Scripture reference, and leader-only platform cue where relevant.
3. Leave the public-assignment option unchecked unless that name or assignment should be visible to visitors.
4. Choose **Save changes**. Repeat for each part of the service.
5. Use **Edit** beside an item to change it. Use **↑** to move an item up one position; repeat to place it where you want it.
6. Use **×** beside an item to remove it, then confirm. Reordering and removal save immediately; wait for **Saved**.
7. Choose **Preview Bulletin** to review the congregation program, then **Print / Save as PDF**.

The congregation bulletin contains the order, hymns and Scripture. Authorized members see cumulative timings, assigned people, and platform cues in **Program**. These internal details, preparation/tech notes, comments, and volunteer contacts are excluded from the bulletin and print output. There is one print version.

## Confirm an assignment on your phone

An editor adds each volunteer’s unique **Google sign-in email** to their volunteer record. The volunteer signs in with that account, receives church approval (Viewer access is sufficient), and opens **My assignments**. Each invitation shows the role, program, date, start and arrival time, with **Accept** and **Decline** actions.

**Service staffing** shows Open, Awaiting reply, Confirmed and Declined states. A decline immediately creates a replacement need on that device’s Overview. Other open devices refresh on focus or within one minute; **Refresh data** checks immediately. Replacing the volunteer resets the invitation to Awaiting reply. Coordinators can also record a reply in the assignment form.

Overlapping assignments, including arrival time, show a warning. Consecutive programs are allowed when their times do not overlap. Availability/blackout reminders remain available.

## Plan Sabbath School classes

Open the program’s **Classes & lesson** section. Add the quarter’s resource once, then use **Weekly lesson** to choose it and enter the weekly topic for all classes. Add each class with a teacher and optional substitute. Their assignments use the same reply states as other staffing. Classes needing a teacher appear on Overview. Copy the program next week to reuse its classes and quarter, then update the weekly topic.

## Schedule volunteers and communicate

- **Volunteers:** Add each person’s name, primary role, serving area, contact number, optional Google sign-in email and dated blackouts. The generic role checklist and recurring weekday grid have been removed. Choose **View schedule** to see their assignments.
- **Participants:** Add people who take parts in the Sabbath program. **Can serve as** accepts your congregation’s role names, separated by commas: for example Speaker, Teacher, Prayer leader, Scripture reader, Song leader or Special music. Add their contact number and optional sign-in email. Participants use the same service assignments, confirmations and schedule as volunteers. **Move to Participants / Volunteers** changes the directory while preserving the person’s saved assignments.
- **Volunteer schedule:** Browse the monthly calendar and assignment list. Filter by volunteer and reply status to see dates, start/arrival times, open roles, confirmations and declines. Select a calendar entry or **Assign / update** to open the original service assignment. Approved viewers can open the service without editing it.
- **Staffing:** Open a service’s **Staffing** section and choose **Add required role**, **Assign**, or **Change**. Roles can use the names your congregation needs.
- **Service comments:** Approved church members can post comments on a service program and refresh the thread to see new messages.
- **Tech crew notes:** Editors can add private production notes by editing the service. These notes stay inside the church workspace.

Approved viewers can read schedules and participant capabilities, reply to their own assignments, and post service comments. Coordinators edit assignments in the service plan; the same saved records update Volunteer schedule, Overview and Service staffing. Adding, editing, assigning, or deleting planner records requires an approved editor or admin. Contact numbers are visible only to admins and editors; viewers receive a version of the planner with contact fields removed by the database.

Contact numbers are required when adding or editing a volunteer or participant. Existing records without a number still load; an admin/editor can fill them in without recreating people. Legacy weekday availability and old role lists stay in backups, but hidden weekday settings no longer block Sabbath assignments. Dated blackouts still apply.

Ministry teams and Team schedule have been replaced by Volunteer schedule. Earlier team records, events and memberships remain in saved planner data and backup imports/exports; no separate schedule is created from those legacy events.

## Publish content for visitors

An approved editor or admin chooses what appears publicly.

1. Edit a service and check **Publish this schedule, theme, and program for visitors**.
2. Review its title, date, time, theme, program titles, durations, hymns, and Scripture; these will be visible to visitors. Platform cues stay private.
3. Enter **Public attendance location (optional)** if visitors should see where to attend. Leave it blank to show **Location to be announced**. The separate **Church member location** remains private.
4. Choose **Save changes**.
5. To share an assignment, edit that individual program item, check **Show this assignment in the public program when its service is published**, and save. Service publication alone keeps assignments private.

Check the result in a separate signed-out or private browser window. Choose **Refresh schedules** there to see your changes.

To stop publishing a service, uncheck its publication option and save. To hide only a program assignment, uncheck that item's public-assignment option and save. Volunteer scheduling, ministry team memberships and events, team availability, blackout dates, preparation notes, tech notes, service comments, account emails, member records, and backups are not included in public browsing.

## Find finished and past programs

Open **Service planner** and switch between:

- **Current plans:** Upcoming services and programs finished less than one calendar month ago, ordered by date and time.
- **Past programs:** Older services, with the most recent first. Open any program to revisit or print it; approved editors and admins can also edit it.

A **Program finished** banner appears the day after a service's date. Today's service has no finished banner, even if its start time has passed.

A service enters **Past programs** one calendar month after its date. For example, a September 19 service appears there on October 19. A January 31 service appears there on February 28, or February 29 in a leap year. Historical plans remain available in their month on the Overview calendar.

Plans are kept, so use **Past programs** instead of creating a replacement for a missing older plan. Rescheduling a past service to a future date returns it to **Current plans**. Published past programs remain visible to visitors until you turn off publication. Set the congregation timezone in Overview; keep your device’s clock accurate.

## Manage members as an admin

1. Open **Admin workspace**. New requests appear under **Pending**.
2. Find the person using **Search members** or the **Status** filter. Choose **Refresh members** to check for new requests.
3. Select **Approve as**: **Viewer**, **Editor**, or **Admin**. Viewer is the default.
4. Choose **Approve** and confirm, or choose **Reject** and confirm.
5. Ask the person to choose **Check status** in their account to see the result.

For an approved member, select a **Church role**, choose **Save role**, and confirm. Choose **Revoke access** to remove their private workspace access. Use **Reconsider request** for a rejected or revoked account to return it to Pending, then review it again.

Another admin must manage your own role and access. The last approved admin cannot be removed or demoted; approve another trusted admin before changing that access.

## Export or restore a backup

### Export

Admins and editors choose **Export backup** to download a complete `gather-backup.json`, including contact numbers. Viewers choose **Export without contacts**; the database removes contact fields and the export is marked incomplete. This viewer export cannot be used to restore the full planner, which prevents contact numbers being erased during a restore. Complete backups include current/past services, people and participant roles, replies, classes, resources, templates, settings and preserved legacy data. Older complete Gather backups remain importable. Store full backups privately.

### Restore

1. Sign in as an approved editor or admin.
2. Export the current planner first, and coordinate the restore with other editors.
3. Choose **Import backup** and select a valid Gather JSON backup no larger than 10 MiB.
4. Confirm **Replace your current planner with this backup?** only when you intend to replace the shared planner, including its publication choices.
5. Wait for **Saved**, then review the restored entries and public content.

Import replaces the planner; it does not merge entries. A backup restores planner content, not user accounts or member approvals.

## Get help with common problems

If the newer SQL files report missing member approval, public view, audit hardening or Sabbath workflow prerequisites, stop running those files separately. Open [sql/upgrade-existing-gather.sql](sql/upgrade-existing-gather.sql), copy the whole file, and run it as `postgres` in a new SQL Editor query in your existing Gather Supabase project. It includes all six upgrades in order and preserves stored plans. Wait for `Gather upgrade completed. Refresh the app.`, then reload Gather. Do not run `setup.sql` on the existing database.

If your plans and admin navigation disappear after an update, check the account/access message first. A failed load is not an empty planner. The current client keeps approved admin/editor access compatible with an older database and shows **Database update needed**. Public schedules also support the older response format. If a request stalls, it times out and offers **Retry church access**. Apply missing database migrations in the order in [DEVELOPER.md](DEVELOPER.md) to enable confirmations and enforce contact privacy for viewers. Do not rerun `setup.sql` or restore an empty backup to address a loading error.

| Problem                                                 | What to do                                                                                                                                                                       |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Editing buttons are missing                             | Check your approval status and role. An approved viewer needs an admin to grant Editor or Admin access.                                                                          |
| Another person's changes are missing                    | Choose **Refresh data**, or **Refresh schedules** when browsing public content.                                                                                                  |
| A save reports a conflict or **Not saved**              | Refresh the planner, review the latest version, then apply your change again.                                                                                                    |
| A save reports **Save not confirmed**                   | Check your connection, refresh, and inspect the plan before retrying; the change may already have reached the server.                                                            |
| A form reports an invalid date or duration              | Correct the reported value and choose **Save changes** again.                                                                                                                    |
| A service is missing                                    | Check **Past programs**, clear your search, and refresh. Visitors see only published services.                                                                                   |
| Google sign-in does not open                            | Allow pop-ups and redirects for your Gather site, then choose **Sign in with Google** again. Contact your church admin if it continues.                                          |
| Sign-in reports an expired session or too many requests | Enable automatic date and time, close duplicate tabs, wait before retrying, and start a fresh sign-in from the normal Gather address. Contact your church admin if it continues. |

For installation, configuration, architecture, testing, and maintenance, see [DEVELOPER.md](DEVELOPER.md).
