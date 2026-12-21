import { useEffect, useMemo, useState } from 'react';
import { GatherAccess, errorMessage } from '../lib/gather.js';

const statuses = ['pending', 'approved', 'rejected', 'revoked'];
const roles = ['viewer', 'editor', 'admin'];

/** Review membership requests and manage roles for the current church. */
export default function AdminWorkspace({ client, churchId, userId, isAdmin, recheck, notify }) {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('pending');
  const [feedback, setFeedback] = useState('Loading church members…');
  const [roleDrafts, setRoleDrafts] = useState({});

  useEffect(() => {
    let active = true;

    /** Load member records only while this route is mounted for an approved admin. */
    async function loadMembers() {
      if (!isAdmin) return;
      setLoading(true);
      setFeedback('Loading church members…');
      try {
        const result = await GatherAccess.list(client, churchId);
        if (!active || !isAdmin) return;
        setMembers(result);
        setRoleDrafts({});
        setFeedback('');
      } catch (error) {
        if (!active) return;
        setMembers([]);
        setFeedback(errorMessage(error));
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadMembers();
    return () => {
      active = false;
    };
  }, [client, churchId, isAdmin]);

  const counts = useMemo(
    () =>
      Object.fromEntries(
        statuses.map((status) => [
          status,
          members.filter((member) => member.status === status).length,
        ]),
      ),
    [members],
  );
  const visibleMembers = members.filter((member) => {
    const matchesStatus = filter === 'all' || member.status === filter;
    const searchable = `${member.full_name || ''} ${member.email || ''}`.toLowerCase();
    return matchesStatus && searchable.includes(search.toLowerCase());
  });
  const approvedAdmins = members.filter(
    (member) => member.status === 'approved' && member.role === 'admin',
  ).length;

  /** Re-fetch the member list after new requests or access changes. */
  async function reloadMembers() {
    if (busy || loading) return;
    setLoading(true);
    setFeedback('Loading church members…');
    try {
      const result = await GatherAccess.list(client, churchId);
      if (!isAdmin) return;
      setMembers(result);
      setRoleDrafts({});
      setFeedback('');
    } catch (error) {
      setFeedback(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }

  /** Confirm and send one member-management action to the protected RPC. */
  async function reviewMember(member, action) {
    if (busy || !isAdmin || member.user_id === userId) return;
    const lastAdmin =
      member.status === 'approved' && member.role === 'admin' && approvedAdmins === 1;
    if (lastAdmin && ['role', 'revoke'].includes(action)) return;

    const role =
      roleDrafts[member.user_id] || (member.status === 'pending' ? 'viewer' : member.role);
    const name = member.full_name || member.email;
    const prompts = {
      approve: `Approve ${name} as ${role}?`,
      reject: `Reject ${name}'s request?`,
      reopen: `Return ${name} to pending for review?`,
      revoke: `Revoke ${name}'s church access?`,
      role: `Change ${name}'s role to ${role}?`,
    };
    if (!prompts[action] || !window.confirm(prompts[action])) return;

    setBusy(true);
    setFeedback('Saving access change…');
    try {
      const updated = await GatherAccess.review(client, churchId, member, action, role);
      if (!isAdmin) return;
      setMembers((current) =>
        current.map((entry) => (entry.user_id === updated.user_id ? updated : entry)),
      );
      setRoleDrafts((current) => {
        const next = { ...current };
        delete next[updated.user_id];
        return next;
      });
      setFeedback(
        'Access updated. The member can use Check status or Refresh data to see the change.',
      );
    } catch (error) {
      const message = `${errorMessage(error)} Refresh members before trying again.`;
      setFeedback(message);
      notify(message);
      await recheck();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="heading">
        <div>
          <h1>Admin workspace</h1>
          <p>Welcome people into your church workspace and manage their access.</p>
        </div>
        <button
          className="secondary"
          type="button"
          onClick={reloadMembers}
          disabled={busy || loading}
        >
          Refresh members
        </button>
      </div>
      <div className="member-counts">
        {Object.entries(counts).map(([status, count]) => (
          <button
            className={`stat${filter === status ? ' selected' : ''}`}
            type="button"
            key={status}
            onClick={() => setFilter(status)}
          >
            <span>{status.toUpperCase()}</span>
            <b>{count}</b>
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="member-filters">
          <label>
            Search members
            <input
              type="search"
              placeholder="Name or email"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label>
            Status
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              {[...statuses, 'all'].map((status) => (
                <option key={status} value={status}>
                  {capitalize(status)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {feedback && (
          <p className="notice" role="status">
            {feedback}
          </p>
        )}
        <p className="member-help">
          Viewer can view and export. Editor can also edit and import. Admin can also manage
          members. Your own access is managed by another admin.
        </p>
        <div className="member-list">
          {visibleMembers.map((member) => {
            const self = member.user_id === userId;
            const isLastAdmin =
              member.status === 'approved' && member.role === 'admin' && approvedAdmins === 1;
            const disabled = busy || self || loading;
            const draftRole =
              roleDrafts[member.user_id] || (member.status === 'pending' ? 'viewer' : member.role);
            const reviewedBy =
              members.find((entry) => entry.user_id === member.reviewed_by)?.full_name ||
              member.reviewed_by ||
              'Project owner';

            return (
              <article className="member-row" key={member.user_id}>
                <div className="member-identity">
                  <h2>
                    {member.full_name || 'Church member'} {self && <small>(you)</small>}
                  </h2>
                  <p>{member.email}</p>
                  <span className={`status-badge status-${member.status}`}>
                    {member.status}
                  </span>{' '}
                  <span className="tag">{member.role}</span>
                  <p>Requested {formatTimestamp(member.requested_at)}</p>
                  {member.reviewed_at && (
                    <p>
                      Last reviewed {formatTimestamp(member.reviewed_at)} by {reviewedBy}
                    </p>
                  )}
                  {isLastAdmin && (
                    <p>Last approved admin · add another admin before changing this access.</p>
                  )}
                </div>
                <div className="member-actions">
                  {member.status === 'pending' && (
                    <>
                      <RoleSelect
                        label="Approve as"
                        value={draftRole}
                        disabled={disabled}
                        onChange={(value) => setDraftRole(member.user_id, value, setRoleDrafts)}
                      />
                      <button
                        className="primary"
                        type="button"
                        disabled={disabled}
                        onClick={() => reviewMember(member, 'approve')}
                      >
                        Approve
                      </button>
                      <button
                        className="secondary"
                        type="button"
                        disabled={disabled}
                        onClick={() => reviewMember(member, 'reject')}
                      >
                        Reject
                      </button>
                    </>
                  )}
                  {member.status === 'approved' && (
                    <>
                      <RoleSelect
                        label="Church role"
                        value={draftRole}
                        disabled={disabled || isLastAdmin}
                        onChange={(value) => setRoleDraft(member.user_id, value, setRoleDrafts)}
                      />
                      <button
                        className="secondary"
                        type="button"
                        disabled={disabled || isLastAdmin}
                        onClick={() => reviewMember(member, 'role')}
                      >
                        Save role
                      </button>
                      <button
                        className="secondary danger"
                        type="button"
                        disabled={disabled || isLastAdmin}
                        onClick={() => reviewMember(member, 'revoke')}
                      >
                        Revoke access
                      </button>
                    </>
                  )}
                  {['rejected', 'revoked'].includes(member.status) && (
                    <button
                      className="secondary"
                      type="button"
                      disabled={disabled}
                      onClick={() => reviewMember(member, 'reopen')}
                    >
                      Reconsider request
                    </button>
                  )}
                </div>
              </article>
            );
          })}
          {!visibleMembers.length && (
            <div className="empty">
              <h2>
                {search
                  ? 'No matching members'
                  : `No ${filter === 'all' ? '' : `${filter} `}members`}
              </h2>
              <p>
                {search
                  ? 'Try a different name, email, or status.'
                  : 'New verified Google accounts appear here after their first sign-in.'}
              </p>
            </div>
          )}
          {loading && !members.length && <p role="status">Loading church members…</p>}
        </div>
      </section>
    </>
  );
}

/** Reusable select control for changing an approved member's role. */
function RoleSelect({ label, value, disabled, onChange }) {
  return (
    <label>
      {label}
      <select value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        {roles.map((role) => (
          <option key={role} value={role}>
            {capitalize(role)}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Keep an admin's unsaved role selection separate from server membership data. */
function setRoleDraft(memberId, role, setRoleDrafts) {
  setRoleDrafts((current) => ({ ...current, [memberId]: role }));
}

/** Format role values for display in the admin controls. */
function capitalize(value) {
  return value[0].toUpperCase() + value.slice(1);
}

/** Show a readable review date, or an em dash when no date is available. */
function formatTimestamp(value) {
  return value && Number.isFinite(new Date(value).getTime())
    ? new Date(value).toLocaleString()
    : '—';
}
