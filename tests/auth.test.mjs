import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../auth.js', import.meta.url), 'utf8');
const verifiedUser = {
  id: 'member-a',
  email: 'member@example.test',
  email_confirmed_at: '2026-10-13T00:00:00Z',
  app_metadata: { provider: 'google', providers: ['google'] },
  user_metadata: { full_name: 'Church Member' },
};
const sessionFor = (user) => ({
  user,
  access_token: 'fixture-access-' + user.id,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
});
const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
const plain = (value) => JSON.parse(JSON.stringify(value));

/** Start Auth with a fake Supabase client and observable React callbacks. */
async function fixture({
  session = null,
  currentUser = verifiedUser,
  href = 'http://localhost:5173/',
  failure = {},
  deferred = {},
  storedSignout = false,
  configureAuth,
} = {}) {
  const calls = [];
  const store = new Map();
  if (storedSignout) store.set('gather-signout-pending', 'true');

  let activeSession = session;
  let activeUser = currentUser;
  let listener;
  let ui = {};
  const auth = {
    onAuthStateChange(callback) {
      calls.push(['subscribe']);
      listener = callback;
      return { data: { subscription: { unsubscribe() {} } } };
    },
    async getSession() {
      calls.push(['getSession']);
      return { data: { session: activeSession }, error: failure.getSession || null };
    },
    async getUser(jwt) {
      calls.push(['getUser', jwt]);
      if (deferred.getUser) return deferred.getUser;
      return { data: { user: activeUser }, error: failure.getUser || null };
    },
    async signInWithOAuth(values) {
      calls.push(['signInWithOAuth', plain(values)]);
      return {
        data: { url: 'https://accounts.google.example.test/oauth' },
        error: failure.google || null,
      };
    },
    async signOut(values) {
      calls.push(['signOut', plain(values)]);
      if (failure.signOut) return { error: failure.signOut };
      activeSession = null;
      listener?.('SIGNED_OUT', null);
      return { error: null };
    },
    async stopAutoRefresh() {
      calls.push(['stopAutoRefresh']);
    },
    async startAutoRefresh() {
      calls.push(['startAutoRefresh']);
    },
  };

  const window = {
    location: new URL(href),
    sessionStorage: {
      getItem: (key) => store.get(key) || null,
      setItem: (key, value) => store.set(key, value),
      removeItem: (key) => store.delete(key),
    },
    history: {
      state: null,
      replaceState(state, title, target) {
        calls.push(['replaceState', target]);
        window.location = new URL(target, window.location);
      },
    },
    supabase: {
      createClient(url, key, options) {
        calls.push(['createClient', plain(options)]);
        return { auth };
      },
    },
  };
  const documentHandlers = new Map();
  const document = {
    visibilityState: 'visible',
    addEventListener(type, handler) {
      documentHandlers.set(type, handler);
    },
  };

  const context = vm.createContext({
    window,
    document,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
  });
  vm.runInContext(source, context);
  const api = window.GatherAuth;
  const emit = (event, nextSession) => {
    activeSession = nextSession;
    if (nextSession?.user) activeUser = nextSession.user;
    listener(event, nextSession);
  };
  configureAuth?.(auth, emit, calls);

  await api.start({
    url: 'https://test.supabase.co',
    key: 'public-test-key',
    onAuthUi(nextUi) {
      ui = nextUi;
    },
    onReady() {
      calls.push(['ready']);
    },
    onSession(user, event) {
      calls.push(['session', user.id, event]);
    },
    onSignedOut() {
      calls.push(['signedOut']);
    },
    onError(error) {
      calls.push(['error', error.message]);
    },
  });
  await flush();

  return {
    api,
    calls,
    window,
    store,
    auth,
    emit,
    documentHandlers,
    get ui() {
      return ui;
    },
  };
}

test('signed-out startup keeps Google sign-in optional for public browsing', async () => {
  const f = await fixture();
  assert.equal(f.ui.open, false);
  assert.equal(f.ui.ready, true);
  assert.equal(
    f.calls.some((call) => call[0] === 'getUser'),
    false,
  );

  f.api.show();
  assert.equal(f.ui.open, true);
  await f.api.dismiss();
  assert.equal(f.ui.open, false);
});

test('Google OAuth uses the clean current-page URL and reports provider setup errors', async () => {
  const f = await fixture({ href: 'http://localhost:5173/?source=calendar#section' });
  assert.equal(await f.api.continueWithGoogle(), true);
  assert.deepEqual(
    f.calls.find((call) => call[0] === 'signInWithOAuth'),
    ['signInWithOAuth', { provider: 'google', options: { redirectTo: 'http://localhost:5173/' } }],
  );

  const failed = await fixture({
    failure: { google: { message: 'Unsupported provider: provider is not enabled' } },
  });
  assert.equal(await failed.api.continueWithGoogle(), false);
  assert.match(failed.ui.message, /Google sign-in is not enabled/);
  assert.equal(failed.ui.kind, 'error');
});

test('saved Google sessions are verified with their exact token before reaching the app', async () => {
  const session = sessionFor(verifiedUser);
  const f = await fixture({
    session,
    href: 'http://localhost:5173/?source=oauth#access_token=redacted',
  });
  assert.deepEqual(
    f.calls.find((call) => call[0] === 'getUser'),
    ['getUser', session.access_token],
  );
  assert.deepEqual(
    f.calls.find((call) => call[0] === 'session'),
    ['session', verifiedUser.id, 'INITIAL_SESSION'],
  );
  assert.equal(f.window.location.hash, '');
  assert.equal(f.window.location.search, '?source=oauth');
});

test('non-Google and unverified sessions are signed out before the app can read private data', async () => {
  for (const user of [
    { ...verifiedUser, app_metadata: { provider: 'email', providers: ['email'] } },
    { ...verifiedUser, email_confirmed_at: null },
  ]) {
    const f = await fixture({ session: sessionFor(user), currentUser: user });
    assert.equal(
      f.calls.some((call) => call[0] === 'session'),
      false,
    );
    assert.equal(f.api.currentUser, null);
    assert.ok(f.calls.some((call) => call[0] === 'signOut' && call[1].scope === 'local'));
    assert.equal(f.ui.open, true);
    assert.match(f.ui.message, /Google account|Google sign-in/);
  }
});

test('OAuth callback errors are removed from the URL and shown as safe text', async () => {
  const f = await fixture({
    href: 'http://localhost:5173/?error=access_denied&error_description=Access%20was%20cancelled&access_token=secret',
  });
  assert.equal(f.ui.open, true);
  assert.match(f.ui.message, /Access was cancelled/);
  assert.equal(
    f.calls.some((call) => call[0] === 'session'),
    false,
  );
  assert.equal(f.window.location.href, 'http://localhost:5173/');
  assert.equal(f.window.location.href.includes('secret'), false);
});

test('Auth events defer Supabase API work until after the callback returns', async () => {
  const f = await fixture();
  const count = f.calls.length;
  f.emit('SIGNED_IN', sessionFor(verifiedUser));
  assert.equal(f.calls.length, count);
  await flush();
  assert.ok(f.calls.some((call) => call[0] === 'session'));
});

test('a newer auth event wins over a stale signed-out startup snapshot', async () => {
  const f = await fixture({
    configureAuth(auth, emit) {
      auth.getSession = async () => {
        emit('SIGNED_IN', sessionFor(verifiedUser));
        return { data: { session: null }, error: null };
      };
    },
  });
  assert.equal(f.api.currentUser.id, verifiedUser.id);
  assert.equal(f.calls.filter((call) => call[0] === 'session').length, 1);
});

test('logout hides the account before a failed sign-out and offers a retry', async () => {
  const f = await fixture({
    session: sessionFor(verifiedUser),
    failure: { signOut: { message: 'Network connection failed' } },
  });
  assert.equal(f.api.currentUser.id, verifiedUser.id);
  assert.equal(await f.api.logout(), false);
  assert.equal(f.api.currentUser, null);
  assert.equal(f.store.get('gather-signout-pending'), 'true');
  assert.equal(f.ui.open, true);
  assert.match(f.ui.message, /Private church data is hidden/);
  assert.equal(f.ui.retryVisible, true);
  assert.equal(f.ui.retryLabel, 'Retry log out');
});

test('logout invalidates a late verified-session response', async () => {
  let finishVerification;
  const f = await fixture({
    deferred: {
      getUser: new Promise((resolve) => {
        finishVerification = resolve;
      }),
    },
  });
  f.emit('SIGNED_IN', sessionFor(verifiedUser));
  await flush();
  await f.api.logout();
  finishVerification({ data: { user: verifiedUser }, error: null });
  await flush();
  assert.equal(f.api.currentUser, null);
  assert.equal(
    f.calls.some((call) => call[0] === 'session'),
    false,
  );
});

test('cross-tab logout allows a later verified Google account to sign in', async () => {
  const f = await fixture({ session: sessionFor(verifiedUser) });
  f.emit('SIGNED_OUT', null);
  assert.equal(f.api.currentUser, null);
  const other = { ...verifiedUser, id: 'member-b' };
  f.emit('SIGNED_IN', sessionFor(other));
  await flush();
  assert.equal(f.api.currentUser.id, other.id);
  assert.equal(f.calls.filter((call) => call[0] === 'session').at(-1)[1], other.id);
});

test('overlapping logout requests share one sign-out and block a new OAuth request', async () => {
  const f = await fixture({ session: sessionFor(verifiedUser) });
  let finishLogout;
  f.auth.signOut = async (values) => {
    f.calls.push(['delayedSignOut', plain(values)]);
    return new Promise((resolve) => {
      finishLogout = resolve;
    });
  };

  const first = f.api.logout();
  const second = f.api.logout();
  assert.equal(first, second);
  assert.equal(await f.api.continueWithGoogle(), false);
  assert.equal(
    f.calls.some((call) => call[0] === 'signInWithOAuth'),
    false,
  );
  finishLogout({ error: null });
  assert.equal(await first, true);
  assert.equal(f.calls.filter((call) => call[0] === 'delayedSignOut').length, 1);
});

test('an expired token pauses refresh and hides the account instead of looping', async () => {
  const expired = { ...sessionFor(verifiedUser), expires_at: Math.floor(Date.now() / 1000) - 10 };
  const f = await fixture();
  f.emit('TOKEN_REFRESHED', expired);
  await flush();
  assert.equal(f.api.currentUser, null);
  assert.equal(
    f.calls.some((call) => call[0] === 'getUser'),
    false,
  );
  assert.equal(f.calls.filter((call) => call[0] === 'stopAutoRefresh').length, 1);
  assert.match(f.ui.message, /automatic date, time and time zone/);
  assert.equal(f.ui.retryVisible, true);
});

test('an explicit retry can resume refresh after a healthy session is received', async () => {
  const f = await fixture();
  f.emit('TOKEN_REFRESHED', {
    ...sessionFor(verifiedUser),
    expires_at: Math.floor(Date.now() / 1000) - 10,
  });
  await flush();
  f.emit('TOKEN_REFRESHED', sessionFor(verifiedUser));
  assert.equal(await f.api.retry(), true);
  assert.equal(f.api.currentUser.id, verifiedUser.id);
  assert.equal(f.calls.filter((call) => call[0] === 'startAutoRefresh').length, 1);
});
