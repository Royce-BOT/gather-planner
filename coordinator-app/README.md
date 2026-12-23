# Gather Coordinator

An independent app prototype for one coordinator to plan church programs, assign helpers, keep track of replies, and delegate preparation tasks.

## Run it locally

From this folder, run:

```powershell
npm install
npm run dev
```

## Included in this prototype

- Program request form and secretary inbox for reviewing, approving, scheduling, and completing incoming programs
- Overview of open roles, invitations, replies, and confirmed helpers
- Program templates, program copying, scheduling conflict warnings, staffing assignments, and response tracking
- Monthly calendar view
- People directory with roles, availability dates, and assignment counts
- Suggested helpers based on role fit, availability, scheduling conflicts, and the number of assignments in saved plans
- Invitation messages to copy into Messenger or SMS
- Preparation tasks with an owner, due date, and progress
- Printable coordinator copy with assignment statuses and listed contact numbers

## Data and deployment

The app has a local demo mode and a Supabase-backed mode for the secretary. The public request page can submit requests without signing in. Its database rules allow public inserts only. Reading and managing requests and program data requires the secretary-owned workspace account. In preview mode, data stays in the current browser and public form submissions are not shared across devices.

The Coordinator app uses its own Supabase project. Do not apply `supabase/schema.sql` to the existing Gather project. See [Supabase setup](supabase/README.md) before connecting a project. Until the project, owner account, and `.env` values are configured, the app stays in local demo mode and form submissions stay in that browser.

The current Gather app and database remain separate. Approved programs must be entered into Gather separately if they also need to appear in its public schedule.
