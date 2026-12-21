import { useEffect, useRef } from 'react';

/** Render the Google-only sign-in overlay and its loading, error, and retry states. */
export default function AuthScreen({ authUi, onClose, onGoogle, onRetry }) {
  const googleButtonRef = useRef(null);
  const closeButtonRef = useRef(null);

  useEffect(() => {
    if (!authUi.open) return;
    (authUi.ready ? googleButtonRef : closeButtonRef).current?.focus();
  }, [authUi.open, authUi.ready]);

  if (!authUi.open) return null;

  return (
    <section className="auth-screen" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <div className="auth-story">
        <a className="brand auth-brand" href="#">
          <span className="brand-mark" aria-hidden="true" />
          <span>
            gather
            <small>WORSHIP &amp; MINISTRY</small>
          </span>
        </a>

        <div className="auth-story-copy">
          <h1>
            Plan worship.
            <br />
            Welcome everyone.
          </h1>
          <p>
            Keep service plans, volunteer schedules, and team notes together in one shared church
            workspace.
          </p>
          <div className="auth-story-detail">
            <span aria-hidden="true">✦</span>
            <span>
              Prepare thoughtfully.
              <br />
              Serve with joy.
            </span>
          </div>
        </div>
        <small>Built for the people who make each service happen.</small>
      </div>

      <div className="auth-panel-wrap">
        <button
          className="textbutton auth-close"
          type="button"
          onClick={onClose}
          ref={closeButtonRef}
        >
          Back to public schedules
        </button>
        <div className="auth-panel" aria-busy={authUi.busy}>
          <span className="eyebrow">CHURCH WORKSPACE</span>
          <h2 id="auth-title">Sign in to Gather.</h2>
          <p>Use your Google account. Your church admin will review first-time access.</p>

          <button
            className="google-button"
            type="button"
            onClick={onGoogle}
            disabled={!authUi.ready || authUi.busy}
            ref={googleButtonRef}
          >
            <GoogleMark />
            <span>{authUi.busy ? authUi.busyLabel || 'Please wait…' : 'Continue with Google'}</span>
          </button>

          <p className="auth-access-note">
            After you sign in, your church admin will approve workspace access.
          </p>
          {authUi.message && (
            <p
              className={`auth-status${authUi.kind === 'error' ? ' is-error' : ''}`}
              role={authUi.kind === 'error' ? 'alert' : 'status'}
            >
              {authUi.message}
            </p>
          )}
          {authUi.retryVisible && (
            <button
              className="secondary auth-retry"
              type="button"
              onClick={onRetry}
              disabled={authUi.busy}
            >
              {authUi.retryLabel}
            </button>
          )}
        </div>
        <small className="auth-footnote">Gather · Plan with purpose. Serve with joy.</small>
      </div>
    </section>
  );
}

/** Render Google's brand mark inside the sign-in button. */
function GoogleMark() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.5-.2-2.2H12v4.2h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c1.9-1.8 2.9-4.3 2.9-7.5Z"
      />
      <path
        fill="#34A853"
        d="M12 22c2.7 0 5-1 6.7-2.4l-3.3-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3v2.6A10 10 0 0 0 12 22Z"
      />
      <path fill="#FBBC05" d="M6.4 14a6 6 0 0 1 0-4V7.4H3a10 10 0 0 0 0 9.2L6.4 14Z" />
      <path
        fill="#EA4335"
        d="M12 5.9c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.7 9.7 0 0 0 12 2a10 10 0 0 0-9 5.4L6.4 10A5.9 5.9 0 0 1 12 5.9Z"
      />
    </svg>
  );
}
