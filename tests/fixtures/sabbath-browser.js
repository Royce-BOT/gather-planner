// Loaded only by scripts/verify-sabbath-browser.mjs; never included in production.
(() => {
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : ['2026-12-05T01:00:00Z']));
    }
    static now() {
      return new RealDate('2026-12-05T01:00:00Z').getTime();
    }
  };
  const planner = {
    settings: { timezone: 'Asia/Manila', congregation_name: 'Gather Test Congregation' },
    services: [
      {
        id: 'last-sabbath',
        title: 'Sabbath School',
        date: '2026-11-28',
        time: '09:00',
        notes: 'PRIVATE PREPARATION',
        tech_notes: 'PRIVATE TECH',
        is_public: false,
        lesson_quarter_id: 'quarter',
        lesson_topic: 'Growing in grace',
        program: [
          {
            title: 'Opening hymn',
            person: '',
            minutes: 5,
            hymn_number: '10',
            hymn_title: 'Come, Christians, Join to Sing',
            scripture: 'Psalm 100',
            cue: 'Open platform microphone',
          },
          { title: 'Lesson study', person: '', minutes: 55, assignment_id: 'teacher-slot' },
        ],
        assignments: [
          {
            id: 'teacher-slot',
            role: 'Teacher',
            class_id: 'adults',
            class_name: 'Adult class',
            member_id: 'teacher',
            status: 'confirmed',
          },
          {
            id: 'sub-slot',
            role: 'Substitute',
            class_id: 'adults',
            class_name: 'Adult class',
            optional: true,
            member_id: '',
            status: 'open',
          },
        ],
      },
    ],
    team: [
      {
        id: 'teacher',
        name: 'First Teacher',
        email: 'first@example.invalid',
        contact: '+1 202 555 0101',
        serving_roles: 'Teacher',
        ministry_team_ids: ['school'],
      },
      {
        id: 'replacement',
        name: 'Replacement Teacher',
        email: 'replacement@example.invalid',
        contact: '+1 202 555 0102',
        serving_roles: 'Teacher',
        ministry_team_ids: ['school'],
      },
    ],
    songs: [{ id: 'legacy', title: 'Legacy song' }],
    ministry_teams: [{ id: 'school', name: 'Sabbath School Team' }],
    team_events: [
      {
        id: 'legacy-rehearsal',
        team_id: 'school',
        title: 'Legacy rehearsal',
        date: '2026-12-05',
        time: '08:00',
      },
    ],
    program_templates: [],
    lesson_quarters: [{ id: 'quarter', title: '2026 Q4', resource: 'Adult Bible Study Guide' }],
  };
  const state = (window.__sabbathTest = {
    planner,
    version: 7,
    actor: 'teacher',
    role: 'editor',
    printCount: 0,
    rawReads: 0,
    comments: [],
  });
  const mode = new URLSearchParams(window.location.search).get('qa');
  if (mode === 'weekly') {
    planner.settings.timezone = 'America/Los_Angeles';
    const school = structuredClone(planner.services[0]);
    school.id = 'this-sabbath';
    school.date = '2026-12-05';
    school.assignments[0].status = 'awaiting';
    school.assignments.push({
      id: 'junior-teacher',
      role: 'Teacher',
      class_id: 'juniors',
      class_name: 'Junior class',
      member_id: 'replacement',
      status: 'confirmed',
    });
    const vespers = {
      ...structuredClone(school),
      id: 'vespers',
      title: 'Friday Vespers',
      date: '2026-12-04',
      time: '18:00',
      assignments: [],
      program: Array.from({ length: 30 }, (_, i) => ({
        title: `Vespers reading ${i + 1}`,
        person: 'PRIVATE PARTICIPANT',
        minutes: 5,
        scripture: 'Psalm 100',
        hymn_number: '10',
        hymn_title: 'Come, Christians, Join to Sing',
        cue: 'PRIVATE PLATFORM CUE',
      })),
    };
    const worship = {
      ...structuredClone(school),
      id: 'worship',
      title: 'Divine Worship',
      time: '10:30',
      assignments: [
        { id: 'speaker', role: 'Speaker', member_id: '', status: 'open' },
        { id: 'reader', role: 'Scripture reader', member_id: 'teacher', status: 'confirmed' },
      ],
      program: [
        {
          title: 'Opening hymn',
          person: '',
          minutes: 5,
          hymn_number: '10',
          hymn_title: 'Come, Christians, Join to Sing',
        },
        {
          title: 'Scripture reading',
          person: '',
          minutes: 3,
          scripture: 'Psalm 100',
          assignment_id: 'reader',
        },
        { title: 'Sermon', person: '', minutes: 30, assignment_id: 'speaker' },
        { title: 'Closing prayer', person: '', minutes: 3 },
      ],
    };
    planner.services.push(vespers, worship, school);
    state.comments.push({
      id: 1,
      service_id: 'vespers',
      author_name: 'Test Coordinator',
      message: 'PRIVATE EXISTING COMMENT',
      created_at: '2026-12-04T22:00:00Z',
    });
  }
  if (mode === 'legacy-admin' || mode === 'legacy-viewer') {
    state.role = mode === 'legacy-admin' ? 'admin' : 'viewer';
    state.missingPrivacyRpc = true;
    state.legacyPublic = true;
  }
  if (mode === 'hang') {
    state.role = 'admin';
    state.hangAccess = true;
  }
  const user = () => ({
    id: state.actor,
    email:
      state.planner.team.find((person) => person.id === state.actor)?.email ||
      'replacement@example.invalid',
    email_confirmed_at: '2026-01-01T00:00:00Z',
    user_metadata: { full_name: 'Test Coordinator' },
  });
  const clone = (value) => structuredClone(value);
  const supabase = {
    auth: {
      getUser: async () => (state.hangAccess ? new Promise(() => {}) : { data: { user: user() } }),
    },
    rpc: async (name, args) => {
      if (name === 'gather_request_access')
        return {
          data: {
            church_id: window.GatherConfig.churchId,
            user_id: user().id,
            role: state.role,
            status: 'approved',
          },
        };
      if (name === 'gather_public_planner')
        return { data: { services: [], ...(state.legacyPublic ? { songs: [] } : {}) } };
      if (name === 'gather_read_planner') {
        if (state.missingPrivacyRpc)
          return { error: { code: 'PGRST202', message: 'Privacy upgrade missing' } };
        const result = {
          data: window.GatherPlanner.backup(
            state.planner,
            ['admin', 'editor'].includes(state.role),
          ),
          version: state.version,
        };
        state.lastRead = clone(result);
        return { data: result };
      }
      if (name === 'gather_respond_assignment') {
        const service = state.planner.services.find((s) => s.id === args.p_service_id);
        const assignment = service.assignments.find((a) => a.id === args.p_assignment_id);
        if (assignment.member_id !== state.actor)
          return { error: { message: 'Not your assignment', code: '42501' } };
        assignment.status = args.p_response;
        assignment.responded_at = new Date().toISOString();
        return { data: { version: ++state.version, status: args.p_response } };
      }
      throw Error(`Unexpected test RPC: ${name}`);
    },
    from: (table) => {
      let update, version, serviceId;
      const chain = {
        select() {
          return this;
        },
        eq(key, value) {
          if (key === 'version') version = value;
          if (key === 'service_id') serviceId = value;
          return this;
        },
        order() {
          return this;
        },
        limit: async () => ({
          data: clone(state.comments.filter((c) => c.service_id === serviceId).reverse()),
        }),
        insert: async (value) => {
          if (table !== 'gather_service_comments') throw Error('Unexpected test insert');
          state.comments.push({
            ...value,
            id: state.comments.length + 1,
            author_name: 'Test Coordinator',
            created_at: new Date().toISOString(),
          });
          return { error: null };
        },
        update(value) {
          update = value;
          return this;
        },
        single: async () => {
          state.rawReads++;
          return { data: { data: clone(state.planner), version: state.version } };
        },
        maybeSingle: async () => {
          if (table !== 'gather_planners') throw Error('Unexpected test write');
          if (version !== state.version) return { data: null };
          state.planner = clone(update.data);
          state.version = update.version;
          return { data: { version: state.version } };
        },
      };
      return chain;
    },
  };
  window.print = () => {
    state.printCount++;
  };
  window.confirm = () => true;
  window.GatherAuth = {
    start: async (callbacks) => {
      state.signIn = () => callbacks.onSession(user());
      await callbacks.onReady(supabase);
      await callbacks.onSession(user());
    },
    hide() {},
    show() {},
    dismiss() {},
    checkSession() {},
  };
})();
