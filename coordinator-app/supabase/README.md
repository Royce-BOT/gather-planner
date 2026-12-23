# Separate Supabase setup

This schema is for a dedicated Coordinator project. Keep it separate from Gather's existing database.

## Setup steps

1. Create a Supabase project for Gather Coordinator.
2. In that project, enable Google sign-in and turn off public account creation. Create or invite the secretary's Google account.
3. Run `schema.sql` in the new project's SQL Editor.
4. Copy the secretary's Auth user UUID from Authentication > Users. In the SQL Editor, create the owner workspace, replacing the UUID with the secretary account UUID:

   ```sql
   insert into public.coordinator_workspaces (owner_id)
   values ('SECRETARY_AUTH_USER_UUID')
   returning id;
   ```

5. Copy the returned workspace UUID and the project URL and publishable key into `coordinator-app/.env`:

   ```dotenv
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY
   VITE_COORDINATOR_WORKSPACE_ID=YOUR_RETURNED_WORKSPACE_UUID
   ```

6. Restart the Vite server. The secretary signs in with the Google account used in step 4. The `/request` page is the shareable, no-login request form.

Never put a Supabase secret or service-role key in this app. Public visitors can submit a new request, but the database policies do not let them read requests, secretary notes, contacts, or the private workspace.

The database project has not been created or connected from this workspace. Project creation requires selecting an organization and reviewing any quoted cost first.
