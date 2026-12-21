/* Gather authentication service. Only public Supabase configuration belongs in the browser. */
(() => {
  'use strict';
  const SIGNOUT_KEY = 'gather-signout-pending';
  let client = null,
    callbacks = {},
    busy = false,
    ready = false,
    busyLabel = '';
  let user = null,
    locallySignedOut = false,
    lifecycle = 0,
    eventTimer = null;
  let subscription = null,
    retryAction = null,
    startPromise = null,
    logoutPromise = null,
    suppressSignedOutMessage = false;
  let actionPromise = null,
    actionRevision = 0;
  let sessionTimingBlocked = false,
    refreshPaused = false,
    managesRefreshVisibility = false;
  let refreshControl = Promise.resolve();
  let authUi = {
    open: false,
    message: '',
    kind: 'info',
    ready: false,
    busy: false,
    busyLabel: '',
    retryVisible: false,
    retryLabel: 'Try again',
  };
  const sessionTimingMessage =
    'Your new sign-in session is already expired or expires too soon. Check that your device uses automatic date, time and time zone, then try again or start a fresh sign-in.';

  /** Send React an immutable snapshot; the service retains ownership of auth state. */
  function publishUi() {
    callbacks.onAuthUi?.({ ...authUi });
  }

  /** Publish whether the sign-in overlay should offer a recovery action. */
  function setRetry(action, label = 'Try again') {
    retryAction = action;
    authUi.retryVisible = Boolean(action);
    authUi.retryLabel = label;
    publishUi();
  }

  /** Persist a pending logout so a failed network request cannot restore private access. */
  function pendingSignout(value) {
    try {
      if (value === undefined) return window.sessionStorage.getItem(SIGNOUT_KEY) === 'true';
      value
        ? window.sessionStorage.setItem(SIGNOUT_KEY, 'true')
        : window.sessionStorage.removeItem(SIGNOUT_KEY);
    } catch {
      /* Private browsing may disable storage. */
    }
    return false;
  }
  /** Update the message rendered by the React sign-in overlay. */
  function status(message = '', kind = 'info') {
    authUi.message = message;
    authUi.kind = kind;
    publishUi();
  }
  /** Publish the busy, ready, and button-label values consumed by React. */
  function controls() {
    const locked = busy || Boolean(logoutPromise);
    authUi.busy = locked;
    authUi.busyLabel = busyLabel;
    authUi.ready = ready;
    publishUi();
  }
  /** Change the sign-in overlay's busy state and publish it to React. */
  function setBusy(value, label = '') {
    busy = value;
    busyLabel = value ? label : '';
    controls();
  }
  /** Ask React to open Google sign-in and optionally show a message. */
  function show(message = '') {
    authUi.open = true;
    status(message);
    controls();
  }
  /** Ask React to close the overlay after sign-in, logout, or dismissal. */
  function hide() {
    authUi.open = false;
    publishUi();
  }
  /** Close Google sign-in and clear its transient status message. */
  async function dismiss() {
    status();
    hide();
    return true;
  }
  /** Return to the current app path after removing query/hash tracking data. */
  function redirectUrl() {
    const target = new URL(window.location.href);
    target.search = '';
    target.hash = '';
    return target.href;
  }
  /** Convert common provider/network failures into useful sign-in guidance. */
  function friendlyError(error) {
    const message = String(error?.message || 'Something went wrong. Please try again.');
    if (/rate.?limit|too many|security purposes/i.test(message))
      return 'Too many attempts. Please wait a moment, then try again.';
    if (/provider.*not.*enabled|unsupported provider/i.test(message))
      return 'Google sign-in is not enabled yet. Your church admin can enable Google in Supabase Authentication.';
    if (/fetch|network|connection/i.test(message))
      return 'We couldn’t connect. Check your internet connection and try again.';
    return message;
  }
  /** Prevent overlapping auth operations and report their visible busy/error state. */
  async function action(work, label) {
    if (busy || logoutPromise) return false;
    if (!client || !ready) {
      status('Gather is still connecting. Please try again in a moment.', 'error');
      return false;
    }
    setRetry(null);
    status();
    setBusy(true, label);
    const revision = actionRevision;
    actionPromise = (async () => {
      try {
        return (await work(() => revision === actionRevision)) !== false;
      } catch (error) {
        if (revision === actionRevision) status(friendlyError(error), 'error');
        return false;
      } finally {
        actionPromise = null;
        setBusy(false);
      }
    })();
    return actionPromise;
  }
  /** Clear the verified identity and notify React that private data must be hidden. */
  function notifySignedOut() {
    user = null;
    callbacks.onSignedOut?.();
  }
  /** Invalidate a queued Auth event so its late response cannot restore an old account. */
  function cancelPending() {
    lifecycle++;
    if (eventTimer !== null) {
      clearTimeout(eventTimer);
      eventTimer = null;
    }
  }
  /** Detect sessions that are already expired or too close to expiry to trust. */
  function unusableSessionTiming(session) {
    if (!Number.isFinite(session?.expires_at)) return false;
    const margin =
      Number.isFinite(session.expires_in) && session.expires_in > 0
        ? Math.min(90, session.expires_in / 10)
        : 0;
    return session.expires_at <= Date.now() / 1000 + margin;
  }
  /** Serialize token-refresh controls and keep automatic refresh foreground-only. */
  function syncRefresh() {
    // SDK start awaits an internal stop. Serialize our controls and use the latest desired state.
    refreshControl = refreshControl
      .catch(() => {})
      .then(() =>
        refreshPaused || document.visibilityState === 'hidden'
          ? client.auth.stopAutoRefresh?.()
          : client.auth.startAutoRefresh?.(),
      );
    return refreshControl;
  }
  /** Stop repeated refresh attempts after a session timing failure. */
  async function pauseRefresh() {
    refreshPaused = true;
    // These SDK methods take over its visibility handling. Keep resumed refresh foreground-only.
    if (!managesRefreshVisibility) {
      managesRefreshVisibility = true;
      document.addEventListener?.('visibilitychange', () => {
        if (refreshPaused || !client) return;
        syncRefresh().catch(() => {
          /* A later explicit session check can retry. */
        });
      });
    }
    await syncRefresh();
  }
  /** Resume SDK refresh after a user explicitly confirms the session again. */
  async function resumeRefresh() {
    if (!refreshPaused) return;
    refreshPaused = false;
    await syncRefresh();
  }
  /** Hide the failed session and offer a user-triggered check instead of looping. */
  async function blockSessionTiming() {
    if (sessionTimingBlocked) return;
    sessionTimingBlocked = true;
    cancelPending();
    user = null;
    // Run outside the SDK event lock, and block reentrant refresh events before clearing private data.
    const paused = pauseRefresh().catch(() => {});
    callbacks.onSignedOut?.();
    show();
    status(sessionTimingMessage, 'error');
    setRetry(() => checkSession(true), 'Check session again');
    callbacks.onError?.(new Error(sessionTimingMessage));
    await paused;
  }
  /** Verify the session token and Google identity before handing the user to the app. */
  async function receiveSession(session, event, ticket, allowTimingResume = false) {
    if (ticket !== lifecycle || locallySignedOut) return;
    if (!session) {
      notifySignedOut();
      hide();
      return;
    }
    try {
      if (event === 'TOKEN_REFRESHED' && unusableSessionTiming(session)) {
        await blockSessionTiming();
        return;
      }
      if (sessionTimingBlocked) {
        if (!allowTimingResume) return;
        if (unusableSessionTiming(session)) {
          status(sessionTimingMessage, 'error');
          return;
        }
        sessionTimingBlocked = false;
      }
      if (allowTimingResume && !unusableSessionTiming(session)) await resumeRefresh();
      if (ticket !== lifecycle || locallySignedOut) return;
      // Verify this event's token with Auth directly. getUser() without a token can
      // refresh locally "expired" sessions and recursively emit TOKEN_REFRESHED.
      const result = await client.auth.getUser(session.access_token);
      if (ticket !== lifecycle || locallySignedOut) return;
      if (result.error) throw result.error;
      const verified = result.data?.user;
      if (!verified || verified.id !== session.user?.id)
        throw new Error('Your session changed. Please sign in again.');
      const providers = verified.app_metadata?.providers;
      const usesGoogle =
        verified.app_metadata?.provider === 'google' ||
        (Array.isArray(providers) && providers.includes('google'));
      if (!usesGoogle || !verified.email_confirmed_at) {
        const signedOut = await beginLogout();
        if (signedOut)
          show(
            usesGoogle
              ? 'Use a Google account with a verified email address.'
              : 'This workspace uses Google sign-in. Choose Continue with Google.',
          );
        return;
      }
      user = verified;
      // The caller checks approval before loading private data; public browsing stays available.
      if (authUi.open) status('Checking your church access...');
      await callbacks.onSession?.(verified, event);
    } catch (error) {
      if (ticket !== lifecycle || locallySignedOut) return;
      const wasAuthOpen = authUi.open;
      user = null;
      callbacks.onSignedOut?.();
      if (wasAuthOpen) show();
      status(friendlyError(error), 'error');
      setRetry(() => checkSession(), 'Try again');
      callbacks.onError?.(error);
    }
  }
  /** Defer one session verification until Supabase has released its auth event lock. */
  function scheduleSession(session, event = 'SIGNED_IN', allowTimingResume = false) {
    cancelPending();
    const ticket = lifecycle;
    // Supabase can hold an auth lock while delivering events. Never await its API inside that callback.
    eventTimer = setTimeout(() => {
      eventTimer = null;
      void receiveSession(session, event, ticket, allowTimingResume);
    }, 0);
  }
  /** Defer SDK events outside Supabase's auth lock before checking sessions. */
  function authEvent(event, session) {
    if (event === 'SIGNED_OUT') {
      cancelPending();
      // A natural expiry/cross-tab logout must permit a later SIGNED_IN.
      locallySignedOut = Boolean(logoutPromise) || pendingSignout();
      notifySignedOut();
      if (!suppressSignedOutMessage) hide();
      return;
    }
    if (sessionTimingBlocked) return;
    if (user && session?.user?.id && session.user.id !== user.id) {
      user = null;
      callbacks.onSignedOut?.();
      show('Verifying your new session…');
    }
    if (
      [
        'INITIAL_SESSION',
        'SIGNED_IN',
        'PASSWORD_RECOVERY',
        'TOKEN_REFRESHED',
        'USER_UPDATED',
      ].includes(event) &&
      !locallySignedOut
    )
      scheduleSession(session, event);
  }
  /** Recheck the current session after a retry or when access needs confirmation. */
  async function checkSession(allowTimingResume = false) {
    if (!client || locallySignedOut) return false;
    if (sessionTimingBlocked && !allowTimingResume) return false;
    cancelPending();
    const ticket = lifecycle;
    try {
      const { data, error } = await client.auth.getSession();
      if (ticket !== lifecycle || locallySignedOut) return false;
      if (error) throw error;
      await receiveSession(data.session, 'SESSION_RECHECK', ticket, allowTimingResume);
      return ticket === lifecycle && Boolean(user);
    } catch (error) {
      if (ticket !== lifecycle || locallySignedOut) return false;
      user = null;
      callbacks.onSignedOut?.();
      status(friendlyError(error), 'error');
      setRetry(checkSession, 'Try again');
      callbacks.onError?.(error);
      return false;
    }
  }
  /** Start Supabase OAuth with Google and return to this app's clean current URL. */
  async function continueWithGoogle() {
    return action(async (isCurrent) => {
      const { data, error } = await client.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: redirectUrl() },
      });
      if (!isCurrent()) return false;
      if (error) throw error;
      if (!data?.url) throw new Error('Google sign-in could not start. Please try again.');
      status('Opening Google’s secure sign-in page…');
    }, 'Opening Google…');
  }
  /** End the local session and keep private data hidden if sign-out fails. */
  function logout() {
    return beginLogout(actionPromise);
  }
  /** Invalidate pending session work before asking Supabase to sign out locally. */
  function beginLogout(pendingAction = null) {
    if (logoutPromise) return logoutPromise;
    actionRevision++;
    locallySignedOut = true;
    pendingSignout(true);
    cancelPending();
    notifySignedOut();
    setRetry(null);
    hide();
    setBusy(true);
    logoutPromise = (async () => {
      try {
        if (pendingAction) await pendingAction;
        if (client) {
          const { error } = await client.auth.signOut({ scope: 'local' });
          if (error) throw error;
        }
        pendingSignout(false);
        locallySignedOut = false;
        hide();
        return true;
      } catch (error) {
        show();
        status(
          'Private church data is hidden. We couldn’t clear the saved session: ' +
            friendlyError(error) +
            ' Retry logging out before closing this browser.',
          'error',
        );
        setRetry(logout, 'Retry log out');
        callbacks.onError?.(error);
        return false;
      }
    })().finally(() => {
      logoutPromise = null;
      setBusy(false);
    });
    return logoutPromise;
  }
  /** Remove OAuth callback tokens and errors from the visible address bar. */
  function cleanCallbackUrl() {
    const url = new URL(window.location.href);
    const authKeys = [
      'access_token',
      'refresh_token',
      'provider_token',
      'provider_refresh_token',
      'expires_in',
      'expires_at',
      'token_type',
      'code',
      'error',
      'error_code',
      'error_description',
    ];
    const fragment = new URLSearchParams(url.hash.slice(1));
    if (authKeys.some((key) => fragment.has(key))) url.hash = '';
    authKeys.forEach((key) => url.searchParams.delete(key));
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }
  /** Load the pinned SDK when it is not already present on the page. */
  async function loadSupabase(options) {
    if (window.supabase?.createClient) return;
    const sdkUrl = options.sdkUrl || window.GatherConfig?.sdkUrl;
    const sdkIntegrity = options.sdkIntegrity || window.GatherConfig?.sdkIntegrity;
    if (!sdkUrl || !sdkIntegrity)
      throw new Error('Configure the pinned Supabase SDK URL and integrity in config.js.');
    await new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = sdkUrl;
      script.integrity = sdkIntegrity;
      script.crossOrigin = 'anonymous';
      script.onload = resolve;
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load Supabase. Check your connection and try again.'));
      };
      document.head.append(script);
    });
  }
  /** Load Supabase once, subscribe to session events, and restore a returning session. */
  async function start(options) {
    callbacks = options;
    if (startPromise) return startPromise;
    startPromise = (async () => {
      const fragment = new URLSearchParams(window.location.hash.slice(1));
      const query = new URLSearchParams(window.location.search);
      const callbackError =
        fragment.get('error_description') ||
        query.get('error_description') ||
        fragment.get('error') ||
        query.get('error');
      const passwordRecovery = fragment.get('type') === 'recovery';
      locallySignedOut = pendingSignout();
      if (callbackError || passwordRecovery) show('Connecting securely...');
      else if (authUi.open) status('Connecting securely...');
      setBusy(true, 'Connecting...');
      try {
        await loadSupabase(options);
        if (!client)
          client = window.supabase.createClient(options.url, options.key, {
            auth: {
              persistSession: true,
              autoRefreshToken: true,
              detectSessionInUrl: true,
              flowType: 'implicit',
            },
          });
        callbacks.onReady?.(client);
        if (!subscription)
          subscription = client.auth.onAuthStateChange(authEvent).data.subscription;
        const ticket = lifecycle;
        const { data, error } = await client.auth.getSession();
        cleanCallbackUrl();
        ready = true;
        setBusy(false);
        // An auth event arriving during restoration owns the newer session.
        if (ticket !== lifecycle && !callbackError) return client;
        if (error) throw error;
        if (callbackError) {
          cancelPending();
          locallySignedOut = true;
          user = null;
          callbacks.onSignedOut?.();
          show();
          status(
            'Google sign-in could not be completed: ' +
              callbackError.slice(0, 240) +
              ' Please try again.',
            'error',
          );
        } else if (locallySignedOut) {
          notifySignedOut();
          hide();
          status(
            'Private church data is hidden. Retry logging out to clear the saved session.',
            'error',
          );
          setRetry(logout, 'Retry log out');
        } else if (data.session) {
          scheduleSession(data.session, passwordRecovery ? 'PASSWORD_RECOVERY' : 'INITIAL_SESSION');
        } else {
          // getSession and INITIAL_SESSION describe the same startup result.
          cancelPending();
          notifySignedOut();
          if (passwordRecovery)
            show('Password sign-in is no longer supported. Choose Continue with Google.');
          else hide();
        }
        return client;
      } catch (error) {
        cancelPending();
        user = null;
        ready = Boolean(client);
        setBusy(false);
        callbacks.onSignedOut?.();
        show();
        status(friendlyError(error), 'error');
        setRetry(retry, 'Try again');
        callbacks.onError?.(error);
        return null;
      }
    })();
    return startPromise;
  }
  /** Retry session verification or restart the initial Supabase connection. */
  function retry() {
    if (sessionTimingBlocked) return checkSession(true);
    // Reuse an in-flight connection attempt when visitors click retry twice.
    if (busy && startPromise) return startPromise;
    startPromise = null;
    return start(callbacks);
  }

  /** Run a failure-specific retry when one exists, otherwise restart Auth. */
  function retryCurrentAction() {
    return retryAction ? retryAction() : retry();
  }

  window.GatherAuth = {
    start,
    retry: retryCurrentAction,
    logout,
    show,
    hide,
    dismiss,
    redirectUrl,
    continueWithGoogle,
    checkSession,
    get currentUser() {
      return user;
    },
  };
})();
