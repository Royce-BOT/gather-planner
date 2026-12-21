/* Public browser client only. RLS and restricted RPCs enforce every permission. */
(() => {
  'use strict';
  const roles = new Set(['admin', 'editor', 'viewer']);
  const statuses = new Set(['pending', 'approved', 'rejected', 'revoked']);

  /** Derive display permissions from the approved membership status and role. */
  function permissions(member) {
    const approved = member?.status === 'approved' && roles.has(member.role);
    return {
      read: approved,
      edit: approved && ['admin', 'editor'].includes(member.role),
      admin: approved && member.role === 'admin',
    };
  }

  /** Validate a membership RPC response and confirm it belongs to the expected user/church. */
  function resultRow(result, churchId, userId) {
    if (result.error) throw result.error;
    if (Array.isArray(result.data) && result.data.length !== 1)
      throw new Error('The church membership response is invalid.');
    const row = Array.isArray(result.data) ? result.data[0] : result.data;
    if (!validMember(row) || row.church_id !== churchId || row.user_id !== userId) {
      throw new Error(
        'The church membership response is invalid. Ask your administrator to check the Gather upgrade.',
      );
    }
    return row;
  }

  /** Check the safe shape of a membership record before the UI uses it. */
  function validMember(row) {
    return (
      row !== null &&
      typeof row === 'object' &&
      !Array.isArray(row) &&
      typeof row.church_id === 'string' &&
      typeof row.user_id === 'string' &&
      /^[a-zA-Z0-9_-]+$/.test(row.user_id) &&
      statuses.has(row.status) &&
      roles.has(row.role) &&
      ['full_name', 'email'].every(
        (key) => !Object.hasOwn(row, key) || typeof row[key] === 'string',
      )
    );
  }

  /** Request or retrieve this verified user's membership in the selected church. */
  async function request(client, churchId, user) {
    if (!user?.id || !user.email_confirmed_at)
      throw new Error('Verify your email before requesting church access.');
    const name =
      [user.user_metadata?.full_name, user.user_metadata?.name]
        .find((value) => typeof value === 'string' && value.trim())
        ?.trim()
        .slice(0, 120) || null;
    return resultRow(
      await client.rpc('gather_request_access', { p_church_id: churchId, p_full_name: name }),
      churchId,
      user.id,
    );
  }

  // PostgreSQL filters public fields before download; validate the response contract too.
  const validatePublic = GatherPlanner.validatePublic;

  /** Load and validate the database's field-filtered public schedule projection. */
  async function publicPlanner(client, churchId) {
    const result = await client.rpc('gather_public_planner', { p_church_id: churchId });
    if (result.error) throw result.error;
    // Earlier public RPCs also returned the retired song library. Discard that
    // known legacy collection, while still rejecting any other unexpected data.
    if (
      result.data &&
      !Array.isArray(result.data) &&
      Array.isArray(result.data.songs) &&
      Object.keys(result.data).every((key) => ['services', 'songs'].includes(key))
    )
      return validatePublic({ services: result.data.services });
    return validatePublic(result.data);
  }

  /** Verify identity and approval before reading the private versioned planner row. */
  async function refresh(client, churchId, expectedUserId = null) {
    const { data, error } = await client.auth.getUser();
    if (error) throw error;
    if (!data?.user) return { user: null, member: null, planner: null };
    const user = data.user;
    if (expectedUserId && user.id !== expectedUserId)
      throw Object.assign(
        new Error('Your session changed. Verify the current account before loading church data.'),
        { code: 'GATHER_SESSION_CHANGED' },
      );
    const member = await request(client, churchId, user);
    if (!permissions(member).read) return { user, member, planner: null };
    const planner = await readPlanner(client, churchId, user.id);
    if (!permissions(member).edit && planner.data.contacts_redacted !== true)
      throw new Error(
        'The contact privacy response could not be verified. Ask an administrator to check the privacy migration.',
      );
    return { user, member, planner };
  }

  /** Prefer the privacy RPC; old databases permit a verified editor-only read. */
  async function readPlanner(client, churchId, expectedUserId = null) {
    let result = await client.rpc('gather_read_planner', { p_church_id: churchId });
    if (result.error && ['PGRST202', '42883'].includes(result.error.code)) {
      // A schema upgrade must not hide an existing coordinator's plans. Never
      // trust a role supplied by the UI, and never use this path for viewers.
      const identity = await client.auth.getUser();
      if (identity.error) throw identity.error;
      const user = identity.data?.user;
      if (!user?.email_confirmed_at) throw new Error('Sign in again to check your church access.');
      if (expectedUserId && user.id !== expectedUserId)
        throw Object.assign(
          new Error('Your session changed. Verify the current account before loading church data.'),
          { code: 'GATHER_SESSION_CHANGED' },
        );
      const member = await request(client, churchId, user);
      if (!permissions(member).edit)
        throw Object.assign(
          new Error(
            'The contact-privacy database update is missing. Ask your administrator to apply 20261202_participants_contact_privacy.sql, then retry church access.',
          ),
          { code: 'GATHER_PRIVACY_UPGRADE_REQUIRED', gatherMember: member },
        );
      result = await client
        .from('gather_planners')
        .select('data,version')
        .eq('id', churchId)
        .single();
      if (!result.error && result.data)
        result = { ...result, data: { ...result.data, privacyUpgradeRequired: true } };
    }
    if (result.error) throw result.error;
    if (!result.data)
      throw new Error('Your church planner is unavailable. Check your access again.');
    GatherPlanner.validate(result.data.data);
    if (
      !Number.isInteger(result.data.version) ||
      result.data.version < 0 ||
      result.data.version > 2147483647
    )
      throw new Error('Invalid planner version.');
    return result.data;
  }

  /** Save with an optimistic version check so one editor cannot overwrite another's changes. */
  async function save(client, churchId, snapshot, version) {
    if (snapshot?.contacts_redacted)
      throw new Error(
        'A viewer export cannot replace the full planner. Reload with editor access.',
      );
    GatherPlanner.validate(snapshot);
    if (!Number.isInteger(version) || version < 0 || version >= 2147483647)
      throw new Error(
        'Planner version is invalid or has reached its limit. Contact the project owner.',
      );
    const result = await client
      .from('gather_planners')
      .update({ data: snapshot, version: version + 1 })
      .eq('id', churchId)
      .eq('version', version)
      .select('version')
      .maybeSingle();
    if (result.error) throw result.error;
    if (!result.data)
      throw Object.assign(
        new Error('The planner changed or your access changed. Refresh before editing again.'),
        { code: 'GATHER_CONFLICT' },
      );
    if (result.data.version !== version + 1)
      throw new Error(
        'The save response could not be confirmed. Refresh data before editing again.',
      );
    return result.data.version;
  }

  /** Fetch the church member list through the admin-only RPC and validate each row. */
  async function list(client, churchId) {
    const result = await client.rpc('gather_list_members', { p_church_id: churchId });
    if (result.error) throw result.error;
    if (
      !Array.isArray(result.data) ||
      result.data.some((m) => !validMember(m) || m.church_id !== churchId)
    ) {
      throw new Error('The member list could not be verified.');
    }
    return result.data;
  }

  /** Apply a member approval, status, or role action against its expected row version. */
  async function review(client, churchId, member, action, role = 'viewer') {
    if (!validMember(member)) throw new Error('Reload the member list before making changes.');
    if (member.church_id !== churchId)
      throw new Error('This member belongs to a different church.');
    if (!member.updated_at) throw new Error('Reload the member list before making changes.');
    if (!['approve', 'reject', 'reopen', 'revoke', 'role'].includes(action) || !roles.has(role))
      throw new Error('Invalid member action or role.');
    return resultRow(
      await client.rpc('gather_review_member', {
        p_church_id: churchId,
        p_user_id: member.user_id,
        p_action: action,
        p_role: role,
        p_expected_updated_at: member.updated_at,
      }),
      churchId,
      member.user_id,
    );
  }

  /** Fetch and validate the latest 100 comments attached to a service. */
  async function serviceComments(client, churchId, serviceId) {
    const result = await client
      .from('gather_service_comments')
      .select('id,service_id,author_name,message,created_at')
      .eq('church_id', churchId)
      .eq('service_id', serviceId)
      .order('created_at', { ascending: false })
      .limit(100);
    if (result.error) throw result.error;
    if (
      !Array.isArray(result.data) ||
      result.data.some(
        (item) =>
          !item ||
          !Number.isSafeInteger(item.id) ||
          item.service_id !== serviceId ||
          typeof item.author_name !== 'string' ||
          typeof item.message !== 'string' ||
          typeof item.created_at !== 'string' ||
          !Number.isFinite(Date.parse(item.created_at)),
      )
    ) {
      throw new Error('The service conversation could not be verified.');
    }
    return result.data.reverse();
  }

  /** Insert a bounded service comment; the database derives its author and enforces access. */
  async function addServiceComment(client, churchId, serviceId, userId, message) {
    const cleanMessage = String(message ?? '').trim();
    if (!cleanMessage || cleanMessage.length > 2000)
      throw new Error('Comments must be 1 to 2,000 characters.');
    if (!/^[a-zA-Z0-9_-]+$/.test(serviceId) || !/^[a-zA-Z0-9_-]+$/.test(userId))
      throw new Error('This service conversation is unavailable.');
    const result = await client.from('gather_service_comments').insert({
      church_id: churchId,
      service_id: serviceId,
      author_id: userId,
      message: cleanMessage,
    });
    if (result.error) throw result.error;
  }

  /** The database checks the verified email and updates exactly one saved slot. */
  async function respondAssignment(client, churchId, serviceId, assignment, response) {
    if (!['confirmed', 'declined'].includes(response) || !assignment?.member_id)
      throw new Error('Choose Accept or Decline for an assigned role.');
    const result = await client.rpc('gather_respond_assignment', {
      p_church_id: churchId,
      p_service_id: serviceId,
      p_assignment_id: assignment.id,
      p_member_id: assignment.member_id,
      p_response: response,
    });
    if (result.error) throw result.error;
    if (!Number.isInteger(result.data?.version) || result.data.status !== response)
      throw new Error('Your reply could not be confirmed. Refresh your assignments.');
    return result.data;
  }

  window.GatherAccess = Object.freeze({
    permissions,
    request,
    refresh,
    readPlanner,
    save,
    list,
    review,
    publicPlanner,
    validatePublic,
    serviceComments,
    addServiceComment,
    respondAssignment,
  });
})();
