import { useEffect, useRef, useState } from 'react';
import { accountName, initials } from '../lib/gather.js';
import { getNavigation, followWorkspaceLink } from '../routes/routeConfig.js';

/** Render the shared sidebar, account controls, access notice, and page content. */
export default function WorkspaceLayout({
  children,
  view,
  breadcrumb,
  user,
  member,
  privateReady,
  publicReady,
  accountMessage,
  accessLoading,
  saving,
  authOpen,
  onNavigate,
  getHref,
  onRefresh,
  onSignIn,
  onLogOut,
  onExport,
  onImport,
}) {
  // Navigation visibility comes from the same route table used by direct route checks.
  const navigation = getNavigation({ privateReady, member });
  const accessMessage = getAccessMessage(member, accountMessage);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  const importInput = useRef(null);
  useEffect(() => {
    setMenuOpen(false);
  }, [view]);
  useEffect(() => {
    if (!menuOpen || authOpen) return;
    const close = (event) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menuOpen, authOpen]);
  const link = (item) => {
    const active =
      view === item.id ||
      (view === 'program' && item.id === 'services') ||
      (view === 'participants' && item.id === 'team');
    return (
      <a
        key={item.id}
        href={getHref({ view: item.id })}
        className={active ? 'active' : undefined}
        aria-current={active ? 'page' : undefined}
        aria-disabled={!publicReady && !privateReady ? true : undefined}
        onClick={(event) => {
          if (!publicReady && !privateReady) {
            event.preventDefault();
            return;
          }
          followWorkspaceLink(event, () => {
            onNavigate(item.id);
            if (menuOpen) {
              setMenuOpen(false);
              window.requestAnimationFrame(() => {
                const heading = document.querySelector('#content h1');
                if (heading) {
                  heading.setAttribute('tabindex', '-1');
                  heading.focus({ preventScroll: true });
                }
              });
            }
          });
        }}
      >
        <span aria-hidden="true">{item.icon}</span>
        {item.label}
      </a>
    );
  };

  return (
    <>
      <a className="skip-link" href="#content" inert={authOpen}>
        Skip to content
      </a>
      <aside id="workspace-sidebar" inert={authOpen}>
        <div className="brand-row">
          <a
            className="brand"
            href={getHref({ view: 'overview' })}
            aria-label="Gather home"
            translate="no"
            onClick={(event) => followWorkspaceLink(event, () => onNavigate('overview'))}
          >
            <span className="brand-mark" aria-hidden="true" />
            <span>
              gather
              <small>WORSHIP &amp; MINISTRY</small>
            </span>
          </a>
          <button
            className="secondary mobile-menu-button"
            type="button"
            ref={menuButton}
            aria-expanded={menuOpen}
            aria-controls="workspace-menu"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? 'Close menu' : 'Menu'}
          </button>
        </div>
        <div id="workspace-menu" className={`workspace-menu${menuOpen ? ' is-open' : ''}`}>
          <p className="navlabel">Your workspace</p>
          <nav aria-label="Workspace">
            {navigation.filter((item) => item.id !== 'admin').map(link)}
          </nav>

          <div className="asidebottom">
            {navigation.some((item) => item.id === 'admin') && (
              <nav aria-label="Administration">
                {navigation.filter((item) => item.id === 'admin').map(link)}
              </nav>
            )}
            {privateReady && (
              <details className="backup-menu">
                <summary>Backups</summary>
                <button type="button" onClick={onExport}>
                  {member?.role === 'viewer' ? 'Export without contacts' : 'Export backup'}
                </button>
                {member && ['admin', 'editor'].includes(member.role) && (
                  <>
                    <button
                      type="button"
                      onClick={() => importInput.current?.click()}
                      disabled={saving}
                    >
                      Import backup
                    </button>
                    <input
                      ref={importInput}
                      type="file"
                      accept="application/json"
                      onChange={onImport}
                      hidden
                      disabled={saving}
                    />
                  </>
                )}
              </details>
            )}
            <small>Church workspace</small>
          </div>
        </div>
      </aside>

      <main id="workspace-main" inert={authOpen}>
        <header>
          <div id="breadcrumb">
            <a
              href={getHref({ view: 'overview' })}
              onClick={(event) => followWorkspaceLink(event, () => onNavigate('overview'))}
            >
              Overview
            </a>
            {view !== 'overview' && (
              <span> / {breadcrumb.replace(/^(Workspace|Public) \/ /, '')}</span>
            )}
          </div>
          <div id="account-tools">
            <button className="secondary" type="button" onClick={onRefresh} disabled={saving}>
              {privateReady ? 'Refresh data' : 'Refresh schedules'}
            </button>
            {user ? (
              <details className="account-menu">
                <summary aria-label="Account options">
                  <span className="profile" aria-hidden="true">
                    {initials(accountName(user))}
                  </span>
                  <span className="account-label">Account</span>
                </summary>
                <div className="account-popover">
                  <strong>{accountName(user)}</strong>
                  <span id="cloud-status" role="status">
                    {user
                      ? `${user.email || 'Signed in'} · ${member?.status === 'approved' ? member.role : member?.status || (accessLoading ? 'Checking access' : 'Workspace unavailable')}`
                      : ''}
                  </span>
                  <button className="secondary" type="button" onClick={onLogOut}>
                    Log out
                  </button>
                </div>
              </details>
            ) : (
              <button className="secondary" type="button" onClick={onSignIn}>
                Sign in with Google
              </button>
            )}
          </div>
        </header>

        {user && !privateReady && (
          <div className="notice public-notice" role="status" aria-live="polite">
            <div>
              <strong>{accessMessage.title}</strong>
              <p>{accessMessage.message}</p>
            </div>
            <button className="secondary" type="button" onClick={onRefresh}>
              Check status
            </button>
          </div>
        )}
        {privateReady && accountMessage && (
          <div className="notice" role="status">
            <strong>Database update needed</strong>
            <p>{accountMessage}</p>
          </div>
        )}

        <div id="content" tabIndex={-1}>
          {children}
        </div>
        <footer>
          <strong>Gather · Plan with purpose. Serve with joy.</strong>
        </footer>
      </main>
    </>
  );
}

/** Turn membership status into a short, visitor-safe access notice. */
function getAccessMessage(member, accountMessage) {
  const messages = {
    pending: [
      'Awaiting admin approval',
      'You can browse public schedules while your church access request is reviewed.',
    ],
    rejected: [
      'Your access request was declined',
      'Public schedules remain available. Contact your church administrator to reconsider church access.',
    ],
    revoked: [
      'Your church access has been revoked',
      'Public schedules remain available. Contact your church administrator to request a review.',
    ],
  };

  const [title, message] = messages[member?.status] || [
    'Your account',
    accountMessage || 'Checking church access. Public schedules remain available.',
  ];
  return { title, message };
}
