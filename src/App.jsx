import { useCallback, useEffect, useRef, useState } from 'react';
import WorkspaceLayout from './components/WorkspaceLayout.jsx';
import AuthScreen from './components/AuthScreen.jsx';
import PlannerDialog, { fieldsByKind } from './components/PlannerDialog.jsx';
import WorkspaceRoutes from './routes/WorkspaceRoutes.jsx';
import { withTimeout, privacyUpgradeNotice } from './lib/loading.js';
import {
  normalizePlanner,
  churchDate,
  timezone,
  programTemplates,
  copyService,
  saveTemplate,
  assignVolunteer,
  addSchoolClass,
  sabbathDate,
  addDays,
} from './lib/sabbath.js';
import {
  canNavigateTo,
  privateViews,
  routeTitles,
  readWorkspaceRoute,
  workspaceHref,
} from './routes/routeConfig.js';
import {
  GatherAccess,
  GatherAuth,
  GatherConfig,
  GatherPlanner,
  errorMessage,
  initialPlanner,
  shiftMonth,
  churchLifecycle,
} from './lib/gather.js';
const initialMonth = churchDate().slice(0, 7);

/** Owns shared app state and passes screen data/actions to the layout, routes, and dialogs. */
export default function App() {
  const initialRoute = useRef(readWorkspaceRoute(window.location.search, initialMonth)).current;
  const [client, setClient] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [member, setMember] = useState(null);
  const [privateReady, setPrivateReady] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [planner, setPlanner] = useState(initialPlanner);
  const [publicPlanner, setPublicPlanner] = useState({ services: [] });
  const [publicReady, setPublicReady] = useState(false);
  const [publicLoading, setPublicLoading] = useState(false);
  const [publicError, setPublicError] = useState('');
  const [accountMessage, setAccountMessage] = useState('');
  const [accessLoading, setAccessLoading] = useState(false);
  const [authUi, setAuthUi] = useState({
    open: false,
    message: '',
    kind: 'info',
    ready: false,
    busy: false,
    busyLabel: '',
    retryVisible: false,
    retryLabel: 'Try again',
  });
  const [view, setView] = useState(initialRoute.view);
  const [selectedServiceId, setSelectedServiceId] = useState(initialRoute.serviceId);
  const [serviceSection, setServiceSection] = useState(initialRoute.section);
  const [serviceRange, setServiceRange] = useState(initialRoute.range);
  const [overviewMonth, setOverviewMonth] = useState(initialRoute.overviewMonth);
  const [volunteerScheduleMonth, setVolunteerScheduleMonth] = useState(initialRoute.scheduleMonth);
  const [selectedVolunteerId, setSelectedVolunteerId] = useState(initialRoute.volunteerId);
  const [scheduleStatus, setScheduleStatus] = useState(initialRoute.status);
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [serviceComments, setServiceComments] = useState([]);
  const [commentsStatus, setCommentsStatus] = useState('idle');
  const [commentsError, setCommentsError] = useState('');
  const [commentSending, setCommentSending] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState({});
  const [formError, setFormError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  const clientRef = useRef(null);
  const userRef = useRef(null);
  const publicPlannerRef = useRef(publicPlanner);
  const plannerRef = useRef(planner);
  const confirmedPlannerRef = useRef(initialPlanner());
  const cloudVersionRef = useRef(0);
  const accessEpochRef = useRef(0);
  const publicEpochRef = useRef(0);
  const publicRequestRef = useRef(null);
  const isSavingRef = useRef(false);
  const isCheckingRef = useRef(false);
  const viewRef = useRef(view);
  const selectedServiceRef = useRef(selectedServiceId);
  const toastTimerRef = useRef(null);
  const navigationModeRef = useRef('replace');
  const currentRoute = {
    view,
    serviceId: selectedServiceId,
    section: serviceSection,
    range: serviceRange,
    overviewMonth,
    scheduleMonth: volunteerScheduleMonth,
    volunteerId: selectedVolunteerId,
    status: scheduleStatus,
  };
  const getHref = (changes) =>
    workspaceHref({ ...currentRoute, ...changes }, window.location.search);
  const markNavigation = () => {
    navigationModeRef.current = 'push';
  };

  // URL state contains only view IDs and filters. It never grants access to church data.
  useEffect(() => {
    if (!client || accessLoading) return;
    const href = workspaceHref(currentRoute, window.location.search) + window.location.hash;
    if (href !== window.location.search + window.location.hash)
      window.history[`${navigationModeRef.current}State`](null, '', href);
    navigationModeRef.current = 'replace';
  }, [
    view,
    selectedServiceId,
    serviceSection,
    serviceRange,
    overviewMonth,
    volunteerScheduleMonth,
    selectedVolunteerId,
    scheduleStatus,
    client,
    accessLoading,
  ]);

  useEffect(() => {
    const restore = () => {
      const route = readWorkspaceRoute(
        window.location.search,
        churchDate(new Date(), timezone(plannerRef.current)).slice(0, 7),
      );
      setView(canNavigateTo(route.view, { privateReady, member }) ? route.view : 'overview');
      setSelectedServiceId(route.serviceId);
      setServiceSection(route.section);
      setServiceRange(route.range);
      setOverviewMonth(route.overviewMonth);
      setVolunteerScheduleMonth(route.scheduleMonth);
      setSelectedVolunteerId(route.volunteerId);
      setScheduleStatus(route.status);
      setEditing(null);
      navigationModeRef.current = 'replace';
    };
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [privateReady, member]);

  useEffect(() => {
    setFormError('');
  }, [editing]);
  useEffect(() => {
    setCommentDrafts({});
  }, [currentUser?.id]);
  useEffect(() => {
    if (!Object.values(commentDrafts).some((draft) => draft.trim())) return;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [commentDrafts]);

  // Keep refs in sync so asynchronous Supabase responses can check the latest state.
  clientRef.current = client;
  userRef.current = currentUser;
  plannerRef.current = planner;
  viewRef.current = view;
  selectedServiceRef.current = selectedServiceId;
  publicPlannerRef.current = publicPlanner;

  const showToast = useCallback((message) => {
    window.clearTimeout(toastTimerRef.current);
    setToastMessage(message);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(''), 6000);
  }, []);

  const setPlannerSnapshot = useCallback((snapshot) => {
    const normalized = normalizePlanner(snapshot);
    plannerRef.current = normalized;
    setPlanner(normalized);
  }, []);

  /** Clear protected planner and member state before an unauthorized screen can render. */
  const clearPrivateData = useCallback(
    (message) => {
      accessEpochRef.current += 1;
      setMember(null);
      setPrivateReady(false);
      setCanEdit(false);
      setAccessLoading(false);
      setPlannerSnapshot(initialPlanner());
      confirmedPlannerRef.current = initialPlanner();
      cloudVersionRef.current = 0;
      setServiceComments([]);
      setCommentsStatus('idle');
      setCommentsError('');
      setCommentSending(false);
      setCommentDrafts({});
      setEditing(null);
      setAccountMessage(message);

      if (privateViews.has(viewRef.current)) setView('overview');
      if (
        viewRef.current === 'program' &&
        !publicPlannerRef.current.services.some(
          (service) => service.id === selectedServiceRef.current,
        )
      ) {
        setView('services');
        setSelectedServiceId(null);
      }
    },
    [setPlannerSnapshot],
  );

  /** Load the database's public projection; visitors never read the private planner row. */
  const loadPublicPlanner = useCallback(async (supabase, force = false) => {
    if (!supabase) return;
    if (publicRequestRef.current && !force) return publicRequestRef.current.promise;

    const epoch = ++publicEpochRef.current;
    setPublicLoading(true);
    setPublicError('');

    const request = { epoch };
    request.promise = (async () => {
      try {
        const data = await withTimeout(
          GatherAccess.publicPlanner(supabase, GatherConfig.churchId),
          'Loading public schedules',
        );
        if (epoch !== publicEpochRef.current) return;
        setPublicPlanner(data);
        setPublicReady(true);
      } catch (error) {
        if (epoch !== publicEpochRef.current) return;
        setPublicError(
          ['PGRST202', '42883'].includes(error?.code)
            ? 'Public schedules are not configured yet. The project owner needs to run the public-view migration in DEVELOPER.md.'
            : 'Public schedules could not be loaded. Check your connection and try again.',
        );
      } finally {
        if (epoch === publicEpochRef.current) setPublicLoading(false);
      }
    })();

    publicRequestRef.current = request;
    try {
      await request.promise;
    } finally {
      if (publicRequestRef.current === request) publicRequestRef.current = null;
    }
  }, []);

  /** Verify the signed-in user and approval before loading the private planner document. */
  const refreshPrivatePlanner = useCallback(
    async (supabase, expectedUserId = null) => {
      if (!supabase) return;
      const returnView = viewRef.current;
      const returnServiceId = selectedServiceRef.current;
      const epoch = ++accessEpochRef.current;

      setPrivateReady(false);
      setCanEdit(false);
      setMember(null);
      setPlannerSnapshot(initialPlanner());
      setAccountMessage('Checking your church access…');
      setAccessLoading(true);
      if (privateViews.has(returnView)) setView('overview');

      try {
        const result = await withTimeout(
          GatherAccess.refresh(supabase, GatherConfig.churchId, expectedUserId),
          'Checking church access',
        );
        if (epoch !== accessEpochRef.current) return;
        userRef.current = result.user;
        setCurrentUser(result.user);

        if (!result.user) {
          clearPrivateData('Public schedules are available without an account.');
          GatherAuth.hide();
          return;
        }

        setMember(result.member);
        GatherAuth.hide();
        if (!GatherAccess.permissions(result.member).read) {
          setAccountMessage('Your church access request is being reviewed.');
          return;
        }

        GatherPlanner.validate(result.planner.data);
        if (!Number.isInteger(result.planner.version) || result.planner.version < 0)
          throw new Error('Invalid planner version.');
        setPlannerSnapshot(result.planner.data);
        confirmedPlannerRef.current = structuredClone(result.planner.data);
        cloudVersionRef.current = result.planner.version;
        setCanEdit(GatherAccess.permissions(result.member).edit);
        setPrivateReady(true);
        setAccountMessage(result.planner.privacyUpgradeRequired ? privacyUpgradeNotice : '');
        setView(returnView === 'admin' && result.member.role !== 'admin' ? 'overview' : returnView);
        setSelectedServiceId(returnServiceId);
      } catch (error) {
        if (epoch !== accessEpochRef.current) return;
        if (error?.code === 'GATHER_SESSION_CHANGED') {
          userRef.current = null;
          setCurrentUser(null);
          clearPrivateData('Verifying the current account…');
          await GatherAuth.checkSession();
          return;
        }

        clearPrivateData(accessError(error));
        if (error.gatherMember) setMember(error.gatherMember);
        GatherAuth.hide();
      } finally {
        if (epoch === accessEpochRef.current) setAccessLoading(false);
      }
    },
    [clearPrivateData, setPlannerSnapshot],
  );

  /** Recheck identity and role when the tab returns or a private workspace stays open. */
  const recheckAccess = useCallback(async () => {
    const supabase = clientRef.current;
    const signedInUser = userRef.current;
    if (
      !supabase ||
      !signedInUser ||
      isCheckingRef.current ||
      isSavingRef.current ||
      document.visibilityState === 'hidden'
    )
      return;

    isCheckingRef.current = true;
    const epoch = accessEpochRef.current;
    try {
      const { data, error } = await withTimeout(supabase.auth.getUser(), 'Checking your session');
      if (epoch !== accessEpochRef.current) return;
      if (error) throw error;
      if (!data.user) {
        userRef.current = null;
        setCurrentUser(null);
        clearPrivateData('Public schedules are available without an account.');
        GatherAuth.hide();
        return;
      }
      if (data.user.id !== userRef.current?.id) {
        userRef.current = null;
        setCurrentUser(null);
        clearPrivateData('Verifying the current account…');
        await GatherAuth.checkSession();
        return;
      }

      const latestMember = await withTimeout(
        GatherAccess.request(supabase, GatherConfig.churchId, data.user),
        'Checking church membership',
      );
      if (epoch !== accessEpochRef.current) return;
      if (!member || latestMember.status !== member.status || latestMember.role !== member.role) {
        await refreshPrivatePlanner(supabase, data.user.id);
      } else if (GatherAccess.permissions(latestMember).read) {
        // Replies from another device increment the same planner version.
        const versionAtRead = cloudVersionRef.current;
        const latestPlanner = await withTimeout(
          GatherAccess.readPlanner(supabase, GatherConfig.churchId, data.user.id),
          'Loading your church planner',
        );
        if (epoch === accessEpochRef.current)
          setAccountMessage(latestPlanner.privacyUpgradeRequired ? privacyUpgradeNotice : '');
        if (
          epoch === accessEpochRef.current &&
          !isSavingRef.current &&
          cloudVersionRef.current === versionAtRead &&
          latestPlanner.version > versionAtRead
        ) {
          cloudVersionRef.current = latestPlanner.version;
          confirmedPlannerRef.current = structuredClone(latestPlanner.data);
          setPlannerSnapshot(latestPlanner.data);
        }
      }
    } catch (error) {
      if (epoch === accessEpochRef.current)
        clearPrivateData(`${accessError(error)} Use Refresh data to check access again.`);
    } finally {
      isCheckingRef.current = false;
    }
  }, [clearPrivateData, member, refreshPrivatePlanner, setPlannerSnapshot]);

  // Start auth once, then route every session event through the access-checking callbacks.
  useEffect(() => {
    let active = true;

    /** Load the browser services once and connect Auth events to workspace state. */
    async function startAuthentication() {
      const placeholders = [GatherConfig.url, GatherConfig.key, GatherConfig.churchId].some(
        (value) => value.startsWith('YOUR_'),
      );
      if (placeholders) {
        setPublicError(
          'Set your public Supabase URL, publishable key, and church UUID in config.js.',
        );
        return;
      }

      await GatherAuth.start({
        ...GatherConfig,
        onAuthUi: (nextState) => {
          if (active) setAuthUi(nextState);
        },
        onReady: (supabase) => {
          if (!active) return;
          clientRef.current = supabase;
          setClient(supabase);
          void loadPublicPlanner(supabase);
        },
        onSession: async (user) => {
          if (!active) return;
          userRef.current = user;
          setCurrentUser(user);
          await refreshPrivatePlanner(clientRef.current, user.id);
        },
        onSignedOut: () => {
          if (!active) return;
          userRef.current = null;
          setCurrentUser(null);
          clearPrivateData('Public schedules are available without an account.');
          if (clientRef.current) void loadPublicPlanner(clientRef.current);
        },
        onError: (error) => {
          if (!active) return;
          clearPrivateData(accessError(error));
          if (!clientRef.current)
            setPublicError(
              'Could not connect to public schedules. Check your connection and try again.',
            );
        },
      });
    }

    void startAuthentication();
    return () => {
      active = false;
    };
  }, [clearPrivateData, loadPublicPlanner, refreshPrivatePlanner]);

  useEffect(() => {
    /** Recheck approved membership when the tab returns or the private route stays open. */
    function checkWorkspace() {
      setNow(new Date());
      void recheckAccess();
    }
    window.addEventListener('focus', checkWorkspace);
    document.addEventListener('visibilitychange', checkWorkspace);
    const timer = window.setInterval(checkWorkspace, 60_000);
    return () => {
      window.removeEventListener('focus', checkWorkspace);
      document.removeEventListener('visibilitychange', checkWorkspace);
      window.clearInterval(timer);
    };
  }, [recheckAccess]);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);

  useEffect(() => {
    const today = churchDate(now, timezone(planner));
    const previousDay = churchDate(new Date(now.getTime() - 60_000), timezone(planner));
    if (today !== previousDay) {
      if (overviewMonth === previousDay.slice(0, 7)) setOverviewMonth(today.slice(0, 7));
      if (volunteerScheduleMonth === previousDay.slice(0, 7))
        setVolunteerScheduleMonth(today.slice(0, 7));
    }
  }, [now, overviewMonth, volunteerScheduleMonth, planner.settings?.timezone]);

  const selectedService =
    (privateReady ? planner : publicPlanner).services.find(
      (service) => service.id === selectedServiceId,
    ) || null;

  useEffect(() => {
    if (view !== 'program' || !privateReady || !selectedService) {
      setServiceComments([]);
      setCommentsStatus('idle');
      setCommentsError('');
      return undefined;
    }

    let active = true;
    setCommentsStatus('loading');
    setCommentsError('');
    GatherAccess.serviceComments(clientRef.current, GatherConfig.churchId, selectedService.id)
      .then((comments) => {
        if (active) {
          setServiceComments(comments);
          setCommentsStatus('ready');
        }
      })
      .catch((error) => {
        if (active) {
          setCommentsError(commentsSetupError(error));
          setCommentsStatus('error');
        }
      });
    return () => {
      active = false;
    };
  }, [view, privateReady, selectedService?.id]);

  /** Refresh public schedules and, when signed in, reload the private planner after approval. */
  const handleRefresh = async () => {
    const supabase = clientRef.current;
    if (!supabase) {
      await retryPublic();
      return;
    }
    await Promise.all([
      loadPublicPlanner(supabase, true),
      userRef.current ? refreshPrivatePlanner(supabase, userRef.current.id) : Promise.resolve(),
    ]);
  };

  /** Retry the public request or restart Auth if the Supabase client is not ready yet. */
  const retryPublic = async () => {
    if (clientRef.current) {
      await loadPublicPlanner(clientRef.current, true);
      return;
    }

    setPublicError('');
    setPublicLoading(true);
    await GatherAuth.retry();
    if (!clientRef.current) {
      setPublicLoading(false);
      setPublicError('Could not connect to public schedules. Check your connection and try again.');
    }
  };

  /** Validate and version-save a planner snapshot, restoring confirmed data after a failure. */
  const savePlanner = async (nextPlanner = plannerRef.current) => {
    const supabase = clientRef.current;
    if (!privateReady || !canEdit || !supabase || isSavingRef.current) return false;

    const snapshot = structuredClone(nextPlanner);
    const epoch = accessEpochRef.current;
    const version = cloudVersionRef.current;
    const actorId = userRef.current?.id;
    isSavingRef.current = true;
    setSaving(true);

    try {
      GatherPlanner.validate(snapshot);
      const nextVersion = await GatherAccess.save(
        supabase,
        GatherConfig.churchId,
        snapshot,
        version,
      );
      if (epoch !== accessEpochRef.current || !privateReady) return false;

      cloudVersionRef.current = nextVersion;
      confirmedPlannerRef.current = structuredClone(snapshot);
      setPlannerSnapshot(snapshot);
      showToast('Saved');
    } catch (error) {
      if (epoch !== accessEpochRef.current || !privateReady) return false;
      setPlannerSnapshot(structuredClone(confirmedPlannerRef.current));
      const prefix = ['GATHER_CONFLICT', '42501'].includes(error?.code)
        ? 'Not saved: '
        : 'Save not confirmed: ';
      const message = `${prefix}${errorMessage(error)} Refresh before editing again.`;
      await refreshPrivatePlanner(supabase, actorId);
      if (userRef.current?.id === actorId) showToast(message);
      return false;
    } finally {
      isSavingRef.current = false;
      setSaving(false);
      if (epoch !== accessEpochRef.current && userRef.current)
        await refreshPrivatePlanner(supabase, userRef.current.id);
    }

    if (epoch === accessEpochRef.current && privateReady) void loadPublicPlanner(supabase, true);
    return true;
  };

  /** Apply an editor action to a clone, validate it, and save the resulting snapshot. */
  const changePlanner = async (change) => {
    if (!privateReady || !canEdit || isSavingRef.current) return false;
    const candidate = structuredClone(plannerRef.current);
    change(candidate);
    GatherPlanner.validate(candidate);
    setPlannerSnapshot(candidate);
    return savePlanner(candidate);
  };

  /** Convert the active form into a service, volunteer, lesson, or assignment record. */
  const handleFormSubmit = async (event) => {
    event.preventDefault();
    if (!editing || !privateReady || !canEdit || isSavingRef.current) return;

    const { kind, id, index } = editing;
    const collection = kind === 'participants' ? 'team' : kind;
    const form = event.currentTarget;
    const formData = new FormData(form);
    const raw = Object.fromEntries(formData);
    const values = Object.fromEntries(
      fieldsByKind[kind].map(([key, , type]) => [
        key,
        ['roles', 'weekdays'].includes(type)
          ? formData
              .getAll(key)
              .map((value) => String(value).trim())
              .join(', ')
          : type === 'checkbox'
            ? raw[key] === 'on'
            : String(raw[key] ?? '').trim(),
      ]),
    );

    const candidate = structuredClone(plannerRef.current);
    if (kind === 'team' || kind === 'participants')
      values.person_type = kind === 'participants' ? 'participant' : 'volunteer';
    let newServiceId = null;
    if (kind === 'copy') {
      const source = getSelectedService(candidate, id);
      const copy = copyService(source, values.date, values.copy_volunteers);
      candidate.services.push(copy);
      newServiceId = copy.id;
    } else if (kind === 'settings') {
      candidate.settings = { ...candidate.settings, ...values };
    } else if (kind === 'school_class') {
      addSchoolClass(
        getSelectedService(candidate, selectedServiceId),
        values.name,
        values.teacher,
        values.substitute,
      );
    } else if (kind === 'lesson') {
      Object.assign(getSelectedService(candidate, selectedServiceId), values);
    } else if (kind === 'item') {
      values.minutes = GatherPlanner.duration(values.minutes);
      const program = getSelectedService(candidate, selectedServiceId).program;
      if (index !== null && !isValidIndex(index, program.length))
        throw new Error('This program item is no longer available.');
      if (index === null) program.push(values);
      else program[index] = { ...program[index], ...values };
    } else if (kind === 'assignment') {
      const service = getSelectedService(candidate, selectedServiceId);
      service.assignments ||= [];
      if (index !== null && !isValidIndex(index, service.assignments.length))
        throw new Error('This service assignment is no longer available.');
      if (id) {
        const assignment = service.assignments.find((item) => item.id === id);
        if (!assignment) throw new Error('This service assignment is no longer available.');
        const previousMember = assignment.member_id;
        const previousStatus = assignment.status;
        assignVolunteer(assignment, values.member_id);
        const status = assignment.status;
        Object.assign(assignment, values);
        if (previousMember !== values.member_id) assignment.status = status;
        if (!assignment.member_id) assignment.status = 'open';
        else if (assignment.status === 'open') assignment.status = 'awaiting';
        if (
          previousMember === values.member_id &&
          previousStatus !== assignment.status &&
          ['confirmed', 'declined'].includes(assignment.status)
        )
          assignment.responded_at = new Date().toISOString();
      } else {
        service.assignments.push({
          ...values,
          id: crypto.randomUUID(),
          status: values.member_id ? 'awaiting' : 'open',
        });
      }
    } else if (id) {
      const record = candidate[collection].find((entry) => entry.id === id);
      if (!record) throw new Error('This record is no longer available. Refresh data.');
      Object.assign(record, values);
    } else {
      const template =
        kind === 'services' && programTemplates(candidate).find((t) => t.id === raw.template_id);
      const created = template
        ? copyService(template, values.date)
        : { id: crypto.randomUUID(), program: [], assignments: [] };
      candidate[collection].push({
        ...values,
        id: created.id,
        ...(kind === 'services'
          ? { program: created.program, assignments: created.assignments }
          : {}),
      });
      if (kind === 'services') newServiceId = created.id;
      if (kind === 'lesson_quarters' && selectedServiceId)
        getSelectedService(candidate, selectedServiceId).lesson_quarter_id = created.id;
    }

    GatherPlanner.validate(candidate);
    setEditing(null);
    setPlannerSnapshot(candidate);
    const saved = await savePlanner(candidate);
    if (saved && newServiceId) {
      markNavigation();
      setSelectedServiceId(newServiceId);
      setServiceSection('program');
      setView('program');
      setOverviewMonth(candidate.services.find((s) => s.id === newServiceId).date.slice(0, 7));
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  /** Delete a planner record and reopen the assignments of a removed volunteer. */
  const handleDelete = async (kind, id) => {
    const collection = kind === 'participants' ? 'team' : kind;
    const record = plannerRef.current[collection].find((entry) => entry.id === id);
    if (!record) return;
    const prompt = `Delete ${record.name || record.title || 'this entry'}?`;
    if (!window.confirm(prompt)) return;

    await changePlanner((candidate) => {
      candidate[collection] = candidate[collection].filter((entry) => entry.id !== id);
      if (kind === 'services' && selectedServiceRef.current === id) {
        setSelectedServiceId(null);
        setView('services');
      }
      if (collection === 'team') {
        if (selectedVolunteerId === id) setSelectedVolunteerId('');
        candidate.services.forEach((s) =>
          (s.assignments || []).forEach((a) => {
            if (a.member_id === id) assignVolunteer(a, '');
          }),
        );
      }
    });
  };

  /** Open the approved private record or its public projection, then select its history filter. */
  const handleOpenService = (serviceId, section = 'program') => {
    const source = privateReady ? plannerRef.current : publicPlanner;
    const service = source.services.find((entry) => entry.id === serviceId);
    if (!service) return;
    markNavigation();
    setSelectedServiceId(serviceId);
    setServiceSection(section);
    setServiceRange(churchLifecycle(service, source).archived ? 'past' : 'current');
    setView('program');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  /** Reject unknown or unauthorized destinations before changing the active route. */
  const handleNavigate = (nextView, options = {}) => {
    if (!canNavigateTo(nextView, { privateReady, member })) return;
    markNavigation();
    setView(nextView);
    if (['services', 'staffing'].includes(nextView)) setServiceRange(options.range || 'current');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleVolunteerSchedule = (volunteerId = '') => {
    if (!privateReady) return;
    markNavigation();
    setSelectedVolunteerId(volunteerId);
    setVolunteerScheduleMonth(churchDate(new Date(), timezone(planner)).slice(0, 7));
    setView('volunteer-schedule');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleMovePerson = (id, category) =>
    runAction(() =>
      changePlanner((candidate) => {
        const person = candidate.team.find((p) => p.id === id);
        if (person) person.person_type = category;
      }),
    );

  /** Open a blank dialog for the requested planner record type. */
  const handleAdd = (kind, seed) => setEditing({ kind, id: null, index: null, seed });
  /** Open the dialog with an existing record's values. */
  const handleEdit = (kind, record) => setEditing({ kind, id: record.id, index: null });

  const handleOpenAssignment = (serviceId, assignmentId) => {
    handleOpenService(serviceId, 'staffing');
    if (!canEdit) return;
    const service = getSelectedService(plannerRef.current, serviceId);
    const index = (service.assignments || []).findIndex((a) => a.id === assignmentId);
    if (index >= 0) setEditing({ kind: 'assignment', id: assignmentId, index });
  };
  const handleCopy = (service) => {
    const upcoming = sabbathDate(new Date(), timezone(plannerRef.current));
    setEditing({
      kind: 'copy',
      id: service.id,
      index: null,
      seed: { date: service.date === upcoming ? addDays(upcoming, 7) : upcoming },
    });
  };
  const handleSaveTemplate = async (template) =>
    changePlanner((candidate) => {
      candidate.program_templates ||= [];
      const index = candidate.program_templates.findIndex((t) => t.id === template.id);
      if (index < 0) candidate.program_templates.push(template);
      else candidate.program_templates[index] = template;
    });
  const handleSaveAsTemplate = () =>
    runAction(async () => {
      const service = getSelectedService(plannerRef.current, selectedServiceId);
      await handleSaveTemplate(saveTemplate(service));
    });
  const handleRespond = async (service, assignment, response) => {
    if (!privateReady || !userRef.current || isSavingRef.current) return;
    isSavingRef.current = true;
    setSaving(true);
    const epoch = accessEpochRef.current;
    try {
      const result = await GatherAccess.respondAssignment(
        clientRef.current,
        GatherConfig.churchId,
        service.id,
        assignment,
        response,
      );
      if (epoch !== accessEpochRef.current) return;
      const latest = await GatherAccess.refresh(
        clientRef.current,
        GatherConfig.churchId,
        userRef.current.id,
      );
      if (epoch !== accessEpochRef.current) return;
      if (!latest.planner) {
        clearPrivateData('Your church access changed.');
        return;
      }
      cloudVersionRef.current = latest.planner.version;
      confirmedPlannerRef.current = structuredClone(latest.planner.data);
      setPlannerSnapshot(latest.planner.data);
      showToast(
        result.status === 'confirmed'
          ? 'Assignment accepted'
          : 'Declined. The coordinator can find a replacement.',
      );
    } catch (error) {
      if (['PGRST202', '42883'].includes(error.code))
        throw new Error('Apply the Sabbath workflow migration to enable volunteer replies.');
      throw error;
    } finally {
      isSavingRef.current = false;
      setSaving(false);
    }
  };

  /** Remove one role assignment after confirming, then save the updated service. */
  const handleDeleteAssignment = async (index) => {
    const service = getSelectedService(plannerRef.current, selectedServiceId);
    const assignments = service.assignments || [];
    if (!isValidIndex(index, assignments.length)) return;
    const target = assignments[index];
    const removingClass = target.class_id && target.role === 'Teacher';
    if (
      !window.confirm(
        removingClass
          ? `Remove ${target.class_name} and its teacher/substitute roles?`
          : 'Remove this required role?',
      )
    )
      return;
    await changePlanner((candidate) => {
      const selected = getSelectedService(candidate, selectedServiceId);
      selected.assignments ||= [];
      const removedIds = new Set(
        selected.assignments
          .filter((a) => (removingClass ? a.class_id === target.class_id : a.id === target.id))
          .map((a) => a.id),
      );
      selected.assignments = selected.assignments.filter((a) => !removedIds.has(a.id));
      selected.program.forEach((p) => {
        if (removedIds.has(p.assignment_id)) p.assignment_id = '';
      });
    });
  };

  /** Remove one item from the selected service program after confirmation. */
  const handleDeleteItem = async (index) => {
    const program = getSelectedService(plannerRef.current, selectedServiceId).program;
    if (!isValidIndex(index, program.length) || !window.confirm('Remove this program item?'))
      return;
    await changePlanner((candidate) =>
      getSelectedService(candidate, selectedServiceId).program.splice(index, 1),
    );
  };

  /** Move a program item one position earlier in the service order. */
  const handleMoveItem = async (index) => {
    const program = getSelectedService(plannerRef.current, selectedServiceId).program;
    if (index < 1 || !isValidIndex(index, program.length)) return;
    await changePlanner((candidate) => {
      const items = getSelectedService(candidate, selectedServiceId).program;
      [items[index], items[index - 1]] = [items[index - 1], items[index]];
    });
  };

  /** Fetch comments for the selected service and discard responses for a service left behind. */
  const loadComments = async (serviceId = selectedServiceId) => {
    if (!privateReady || !clientRef.current || !serviceId) return;
    setCommentsStatus('loading');
    setCommentsError('');
    try {
      const comments = await GatherAccess.serviceComments(
        clientRef.current,
        GatherConfig.churchId,
        serviceId,
      );
      if (selectedServiceRef.current !== serviceId || viewRef.current !== 'program') return;
      setServiceComments(comments);
      setCommentsStatus('ready');
    } catch (error) {
      if (selectedServiceRef.current !== serviceId) return;
      setCommentsError(commentsSetupError(error));
      setCommentsStatus('error');
    }
  };

  /** Post a comment through the approved-member RPC; comments never enter planner backups. */
  const handleCommentSubmit = async (event) => {
    event.preventDefault();
    if (!currentUser || !selectedServiceId || commentSending) return;
    const draft = String(new FormData(event.currentTarget).get('message') || '');
    const message = draft.trim();
    const serviceId = selectedServiceId;
    if (!message || message.length > 2000) return;
    setCommentSending(true);
    try {
      await GatherAccess.addServiceComment(
        clientRef.current,
        GatherConfig.churchId,
        selectedServiceId,
        currentUser.id,
        message,
      );
      await loadComments(selectedServiceId);
      setCommentDrafts((drafts) =>
        drafts[serviceId] === draft ? { ...drafts, [serviceId]: '' } : drafts,
      );
    } catch (error) {
      setCommentsError(commentsSetupError(error));
      setCommentsStatus('error');
    } finally {
      setCommentSending(false);
    }
  };

  /** Download a private planner backup for an approved member. */
  const handleExport = () => {
    if (!privateReady) return;
    const blob = new Blob(
      [JSON.stringify(GatherPlanner.backup(plannerRef.current, canEdit), null, 2)],
      {
        type: 'application/json',
      },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'gather-backup.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  /** Validate and confirm a backup before replacing the editor's current planner. */
  const handleImport = async (event) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file || !privateReady || !canEdit || isSavingRef.current) return;

    try {
      if (file.size > 10 * 1024 * 1024) throw new Error('Backups must be no larger than 10 MiB.');
      const backup = JSON.parse(await file.text());
      GatherPlanner.validate(backup);
      if (backup.contacts_redacted)
        throw new Error(
          'This viewer export omits contact numbers. Use a complete admin/editor backup to restore the planner.',
        );
      if (!window.confirm('Replace your current planner with this backup?')) return;
      setPlannerSnapshot(backup);
      await savePlanner(backup);
    } catch (error) {
      showToast(`This file is not a valid Gather backup. ${errorMessage(error)}`);
    } finally {
      input.value = '';
    }
  };

  /** Change the overview calendar month or jump back to the current month. */
  const handleServiceMonth = (change) => {
    markNavigation();
    if (change === 'today') setOverviewMonth(churchDate(new Date(), timezone(planner)).slice(0, 7));
    else setOverviewMonth((month) => shiftMonth(month, change));
  };

  /** Browse the volunteer assignment calendar without changing saved services. */
  const handleVolunteerMonth = (change) => {
    markNavigation();
    if (change === 'today')
      setVolunteerScheduleMonth(churchDate(new Date(), timezone(planner)).slice(0, 7));
    else setVolunteerScheduleMonth((month) => shiftMonth(month, change));
  };

  /** Select whether service pages show current plans or archived history. */
  const handleServiceRange = (range) => {
    markNavigation();
    setServiceRange(range);
  };
  const handleServiceSection = (section) => {
    markNavigation();
    setServiceSection(section);
  };
  const handleScheduleVolunteer = (id) => {
    markNavigation();
    setSelectedVolunteerId(id);
  };
  const handleScheduleStatus = (status) => {
    markNavigation();
    setScheduleStatus(status);
  };
  /** Reload the comments for the service currently open in the program view. */
  const handleRefreshComments = () => void loadComments(selectedServiceId);
  /** Open the Google-only sign-in overlay. */
  const handleSignIn = () => GatherAuth.show();
  /** Clear private app data and end the current Supabase session. */
  const handleLogOut = async () => {
    try {
      await GatherAuth.logout();
    } catch (error) {
      showToast(errorMessage(error));
    }
  };

  const displayPlanner = privateReady ? planner : publicPlanner;

  // Keep screen data separate from handlers so route rendering stays easy to scan.
  const routeState = {
    view,
    planner,
    publicPlanner,
    displayPlanner,
    privateReady,
    publicReady,
    publicLoading,
    publicError,
    canEdit,
    member,
    currentUser,
    accountMessage,
    accessLoading,
    client,
    churchId: GatherConfig.churchId,
    now,
    serviceRange,
    overviewMonth,
    volunteerScheduleMonth,
    selectedVolunteerId,
    scheduleStatus,
    selectedServiceId,
    serviceSection,
    serviceComments,
    commentsStatus,
    commentsError,
    commentSending,
    commentDraft: commentDrafts[selectedServiceId] || '',
    saving,
  };
  const routeActions = {
    recheckAccess,
    handleRefresh,
    showToast,
    handleAdd,
    handleOpenService,
    handleOpenAssignment,
    handleCopy,
    handleSaveTemplate,
    handleSaveAsTemplate,
    handleRespond,
    handleNavigate,
    handleDelete,
    handleEdit,
    handleServiceMonth,
    handleVolunteerMonth,
    handleVolunteerSchedule,
    handleMovePerson,
    handleServiceRange,
    handleDeleteItem,
    handleMoveItem,
    handleDeleteAssignment,
    handleRefreshComments,
    handleCommentSubmit,
    retryPublic,
    handleScheduleVolunteer,
    handleScheduleStatus,
    handleServiceSection,
    getHref,
    setCommentDraft: (draft) =>
      setCommentDrafts((drafts) => ({ ...drafts, [selectedServiceId]: draft })),
    setEditing,
  };
  const breadcrumb =
    view === 'program' && selectedService
      ? `${selectedService.title} / ${{ program: 'Program', staffing: 'Staffing', bulletin: 'Bulletin' }[serviceSection]}`
      : routeTitles[view] || routeTitles.overview;

  return (
    <>
      <WorkspaceLayout
        view={view}
        breadcrumb={breadcrumb}
        user={currentUser}
        member={member}
        privateReady={privateReady}
        publicReady={publicReady}
        accountMessage={accountMessage}
        accessLoading={accessLoading}
        saving={saving}
        authOpen={authUi.open}
        onNavigate={handleNavigate}
        getHref={getHref}
        onRefresh={handleRefresh}
        onSignIn={handleSignIn}
        onLogOut={handleLogOut}
        onExport={handleExport}
        onImport={handleImport}
      >
        {publicError && publicReady && !privateReady && (
          <p className="notice" role="status">
            {publicError} Showing the last loaded public schedules.
          </p>
        )}
        {publicLoading && !privateReady && (
          <p className="notice" role="status">
            Updating public schedules…
          </p>
        )}
        <WorkspaceRoutes state={routeState} actions={routeActions} />
      </WorkspaceLayout>

      <PlannerDialog
        editing={editing}
        planner={planner}
        selectedService={selectedService}
        saving={saving}
        error={formError}
        onClose={() => setEditing(null)}
        onSubmit={(event) => {
          setFormError('');
          void handleFormSubmit(event).catch((error) => setFormError(errorMessage(error)));
        }}
      />
      <AuthScreen
        authUi={authUi}
        onClose={() => {
          void GatherAuth.dismiss();
        }}
        onGoogle={() => {
          void GatherAuth.continueWithGoogle();
        }}
        onRetry={() => {
          void GatherAuth.retry();
        }}
      />
      {toastMessage && (
        <div id="toast" role="status">
          {toastMessage}
        </div>
      )}
    </>
  );

  /** Turn expected form/save errors into the app's visible status message. */
  async function runAction(action) {
    try {
      return await action();
    } catch (error) {
      showToast(errorMessage(error));
      return false;
    }
  }
}

/** Find a selected service or stop an edit if that service was removed. */
function getSelectedService(currentPlanner, id) {
  const service = currentPlanner.services.find((entry) => entry.id === id);
  if (!service) throw new Error('This service is no longer available. Refresh data.');
  return service;
}

/** Check that an indexed program or assignment row still exists. */
function isValidIndex(index, length) {
  return Number.isInteger(index) && index >= 0 && index < length;
}

/** Translate missing approval migrations and network errors into workspace guidance. */
function accessError(error) {
  const message = errorMessage(
    error,
    'Could not check church access. Check your connection and try again.',
  );
  if (['PGRST202', '42883', '42703'].includes(error?.code)) {
    return 'The latest Gather database upgrade is not installed. Apply the migrations in DEVELOPER.md, including participant contact privacy.';
  }
  return message;
}

/** Explain whether comments need migration setup or only a retry. */
function commentsSetupError(error) {
  if (['42P01', 'PGRST205'].includes(error?.code)) {
    return 'Service comments are not set up yet. Apply the service comments migration in DEVELOPER.md.';
  }
  return 'The service conversation could not be loaded. Check your connection and refresh comments.';
}
