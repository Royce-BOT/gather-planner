import AdminWorkspace from '../components/AdminWorkspace.jsx';
import { MyAssignmentsView } from '../views/SabbathViews.jsx';
import VolunteerScheduleView from '../views/VolunteerScheduleView.jsx';
import {
  OverviewView,
  ProgramView,
  ServicesView,
  StaffingView,
  VolunteerView,
} from '../views/PlannerViews.jsx';

/**
 * Selects the page for the current route and connects page actions to the app controller.
 * Route-specific visibility checks stay here so private views never render for visitors.
 */
export default function WorkspaceRoutes({ state, actions }) {
  const {
    view,
    planner,
    displayPlanner,
    publicPlanner,
    privateReady,
    publicReady,
    publicLoading,
    publicError,
    canEdit,
    member,
    currentUser,
    client,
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
    commentDraft,
  } = state;

  const {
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
    setCommentDraft,
    setEditing,
  } = actions;

  const selectedService = (privateReady ? planner : publicPlanner).services.find(
    (service) => service.id === selectedServiceId,
  );

  let page;

  // Admin screens require admin membership. The controller also enforces this on navigation.
  if (view === 'admin' && privateReady && member?.role === 'admin') {
    page = (
      <AdminWorkspace
        client={client}
        churchId={state.churchId}
        userId={currentUser?.id}
        isAdmin={member.status === 'approved'}
        recheck={recheckAccess}
        notify={showToast}
      />
    );
  } else if (view === 'overview') {
    page = (
      <OverviewView
        planner={displayPlanner}
        privateReady={privateReady}
        canEdit={canEdit}
        now={now}
        month={overviewMonth}
        onChangeMonth={handleServiceMonth}
        onAddService={() => handleAdd('services')}
        onOpenService={handleOpenService}
        onNavigate={handleNavigate}
        onPlanSabbath={(date) => handleAdd('services', { date })}
        onOpenAssignment={handleOpenAssignment}
        onSettings={() => handleAdd('settings')}
        onCopy={handleCopy}
        getHref={getHref}
      />
    );
  } else if (view === 'services') {
    page = (
      <ServicesView
        planner={displayPlanner}
        privateReady={privateReady}
        canEdit={canEdit}
        now={now}
        range={serviceRange}
        onRange={handleServiceRange}
        onAdd={() => handleAdd('services')}
        onEdit={(record) => handleEdit('services', record)}
        onDelete={handleDelete}
        onOpen={handleOpenService}
        onCopy={handleCopy}
        onSaveTemplate={handleSaveTemplate}
        saving={state.saving}
      />
    );
  } else if (['team', 'participants'].includes(view) && privateReady) {
    page = (
      <VolunteerView
        planner={planner}
        canEdit={canEdit}
        directory={view === 'participants' ? 'participant' : 'volunteer'}
        onDirectory={handleNavigate}
        getHref={getHref}
        onAdd={() => handleAdd(view)}
        onEdit={(record) => handleEdit(view, record)}
        onDelete={handleDelete}
        onSchedule={handleVolunteerSchedule}
        onMove={handleMovePerson}
      />
    );
  } else if (view === 'volunteer-schedule' && privateReady) {
    page = (
      <VolunteerScheduleView
        planner={planner}
        canEdit={canEdit}
        volunteerId={selectedVolunteerId}
        status={scheduleStatus}
        month={volunteerScheduleMonth}
        now={now}
        onVolunteer={handleScheduleVolunteer}
        onStatus={handleScheduleStatus}
        onChangeMonth={handleVolunteerMonth}
        onAddService={() => handleAdd('services')}
        onAddVolunteer={() => handleAdd('team')}
        onOpenAssignment={handleOpenAssignment}
      />
    );
  } else if (view === 'staffing' && privateReady) {
    page = (
      <StaffingView
        planner={planner}
        canEdit={canEdit}
        now={now}
        range={serviceRange}
        onRange={handleServiceRange}
        onOpen={handleOpenService}
        onAddService={() => handleAdd('services')}
        onOpenAssignment={handleOpenAssignment}
      />
    );
  } else if (view === 'my-assignments' && privateReady) {
    page = (
      <MyAssignmentsView
        planner={planner}
        user={currentUser}
        now={now}
        onRespond={handleRespond}
        saving={state.saving}
      />
    );
  } else if (view === 'program' && selectedService) {
    page = (
      <ProgramView
        service={selectedService}
        planner={displayPlanner}
        canEdit={canEdit}
        privateReady={privateReady}
        now={now}
        range={serviceRange}
        section={serviceSection}
        onSection={handleServiceSection}
        onSwitch={(id) => handleOpenService(id, serviceSection)}
        getHref={getHref}
        comments={serviceComments}
        commentsStatus={commentsStatus}
        commentsError={commentsError}
        commentSending={commentSending}
        commentDraft={commentDraft}
        onDraft={setCommentDraft}
        onBack={() =>
          handleNavigate(serviceRange === 'past' ? 'services' : 'overview', { range: serviceRange })
        }
        onEditService={() => handleEdit('services', selectedService)}
        onAddItem={() => setEditing({ kind: 'item', id: null, index: null })}
        onEditItem={(index) => setEditing({ kind: 'item', id: null, index })}
        onRemoveItem={handleDeleteItem}
        onMoveItem={handleMoveItem}
        onAddAssignment={() => setEditing({ kind: 'assignment', id: null, index: null })}
        onEditAssignment={(index) =>
          setEditing({
            kind: 'assignment',
            id: selectedService.assignments?.[index]?.id || null,
            index,
          })
        }
        onRemoveAssignment={handleDeleteAssignment}
        onRefreshComments={handleRefreshComments}
        onPostComment={handleCommentSubmit}
        onCopy={() => handleCopy(selectedService)}
        onSaveAsTemplate={handleSaveAsTemplate}
        onLesson={() => handleAdd('lesson')}
        onAddQuarter={() => handleAdd('lesson_quarters')}
        onEditQuarter={(quarter) => handleEdit('lesson_quarters', quarter)}
        onAddClass={() => handleAdd('school_class')}
        onOpenAssignment={(assignmentId) => handleOpenAssignment(selectedService.id, assignmentId)}
      />
    );
  } else {
    page = (
      <div className="empty" role="status">
        {publicLoading
          ? 'Loading public worship schedules…'
          : publicError || 'No schedule is selected.'}
      </div>
    );
  }

  // A failed private load is different from an empty public schedule.
  if (
    currentUser &&
    !privateReady &&
    (state.accessLoading || !member || member.status === 'approved')
  ) {
    return (
      <section className="panel access-panel" aria-busy={state.accessLoading}>
        <span className="eyebrow">YOUR CHURCH WORKSPACE</span>
        <h1>{state.accessLoading ? 'Checking church access' : 'Church workspace unavailable'}</h1>
        <p role={state.accessLoading ? 'status' : 'alert'}>
          {state.accountMessage || 'Your church data could not be loaded. Retry church access.'}
        </p>
        <button className="secondary" onClick={handleRefresh} disabled={state.accessLoading}>
          Retry church access
        </button>
      </section>
    );
  }

  // Give visitors an actionable initial error/loading state; later errors keep the last good data.
  if (!privateReady && !publicReady && publicError) {
    return (
      <section className="panel access-panel">
        <span className="eyebrow">WELCOME TO GATHER</span>
        <h1>Schedules unavailable</h1>
        <p role="status">{publicError}</p>
        <button className="secondary" type="button" onClick={retryPublic}>
          Try again
        </button>
      </section>
    );
  }

  if (!privateReady && !publicReady && !publicError) {
    return (
      <div className="empty" role="status">
        Loading public worship schedules…
      </div>
    );
  }

  return page;
}
