// @section state
var isEditMode      = false;  // Whether edit mode is active
var appMode         = String((document.body && document.body.getAttribute('data-app-mode')) || '');
var actorKey        = String(window.__EDIT_ACCESS__ && window.__EDIT_ACCESS__.actorKey || '');
var canEdit         = !!(appMode === 'edit' && actorKey && window.__EDIT_ACCESS__.canEdit);
var canManage       = canEdit && window.__EDIT_ACCESS__.canManage === true;
var editableHotspotIds = new Set();
// @section access
function endEditAccess(rejectedWrite, code) {
  if (!canEdit) return;
  var drafting = isHotspotFormSessionActive() || hotspotMoveState.active || sceneSettingsOriginal;
  // Closing a form during submission and opening another draft releases the Save button's request ID.
  var draftPending = pendingEditWrites && (hotspotSaveUiRequestId || hotspotMoveState.saving || isSavingSceneSettings);
  canEdit = canManage = false;
  actorKey = '';
  window.__EDIT_ACCESS__ = null;
  editableHotspotIds.clear();
  clearHotspotCache();
  toggleMode({ forceExit: true });
  closeScenePropertiesDialog();
  closeSceneContextMenu();
  document.body.classList.remove('preview-mode');
  document.querySelectorAll('.scene-menu-button, .scene-drag-handle, .scene-drop-zone').forEach(function (node) {
    node.remove();
  });
  var confirmation = document.getElementById('delete-confirmation');
  if (confirmation) confirmation.close();
  document.querySelectorAll('#hotspot-popup input:not([type=radio]):not([type=checkbox]), #hotspot-popup textarea, #hotspot-popup select, ' +
    '#scene-settings-name, #scene-settings-north-value, #upload-file-input').forEach(function (field) {
    field.value = '';
  });
  bindEditText(document.getElementById('upload-status'), '');
  window.dispatchEvent(new Event('edit-access-lost'));
  const uploaded = completedUploadCount;
  const verifyResult = pendingEditWrites || uploaded;
  const reason = {
    IDENTITY_UNAVAILABLE: 'edit.identity', ACCOUNT_CHANGED: 'edit.accountChanged',
    EDIT_FORBIDDEN: 'edit.forbidden', OWNER_ONLY: 'edit.ownerOnly'
  }[code];
  const message = () => [
    I18n.t('edit.accessLost'), reason && I18n.t(reason),
    uploaded ? I18n.t('edit.manage.uploaded', { count: uploaded }) : rejectedWrite && I18n.t('edit.notSaved'),
    drafting && !draftPending && I18n.t('edit.draftDiscarded'),
    I18n.t(verifyResult ? 'edit.checkResult' : 'edit.reload')
  ].filter(Boolean).join(' ');
  I18n.bind(document.getElementById('edit-access-warning'), message);
  updateAccessNotice();
  showToast(message, 'error');
}

function runEditRequest(method, payload, extraArgs) {
  function denied(code) {
    return Object.assign(new Error(code), { code: code });
  }
  if (!canEdit || !actorKey) return Promise.reject(denied('EDIT_FORBIDDEN'));
  var actor = actorKey;
  var writing = ['saveHotspot', 'updateHotspot', 'deleteHotspot', 'updateSceneSettings',
    'reorderScenes', 'setHomeScene', 'deleteImageFile', 'uploadImageToDrive', 'updateStudentSheetDropdowns',
    'bulkImportStudentSheet', 'commitMemberImport', 'updateMember', 'updateGroup'].includes(method);
  if (writing) pendingEditWrites++;
  function checkAccess(error) {
    if (writing) pendingEditWrites--;
    if (!canEdit || actor !== actorKey) throw denied('EDIT_FORBIDDEN');
    // Apps Script prefixes exceptions. Ignore words in messages and filenames when matching rejection codes.
    var raw = error && (error.errorCode || error.code || error.message || error);
    var code = String(raw || '').trim().replace(/^(?:(?:ScriptError|Exception|Error):\s*)+/, '');
    if (code === 'CLASSROOM_UNAVAILABLE' || code === 'ROSTER_CHANGED') throw denied(code);
    if (['IDENTITY_UNAVAILABLE', 'ACCOUNT_CHANGED', 'EDIT_FORBIDDEN', 'OWNER_ONLY'].includes(code)) {
      endEditAccess(writing, code);
      throw denied(code);
    }
    if (code === 'ACCESS_CHECK_FAILED' || code === 'HOTSPOT_UNAVAILABLE') {
      throw Object.assign(denied(code), { writing });
    }
  }
  return new Promise(function (resolve, reject) {
    var runner = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
    runner[method].apply(runner, [Object.assign({}, payload, { __actor: actor })].concat(extraArgs || []));
  }).then(function (result) {
    checkAccess(result && (result.errorCode || result.code || result.error));
    return result;
  }, function (error) {
    checkAccess(error);
    throw error || new Error();
  });
}

// Count only submitted writes, including reorders, deletions and roster changes. The UI can also be busy loading photos.
var pendingEditWrites = 0;

function bindEditText(node, id, prop) {
  I18n.bind(node, () => id ? I18n.t(id) : '', prop);
}

function bindEditButton(button, id) {
  bindEditText(button, id, 'title');
  bindEditText(button, id, 'aria-label');
}

// Only errors normalized by checkAccess can describe a retry or a target-specific denial.
function editRequestGuidance(error) {
  const code = error?.code;
  if (code !== 'ACCESS_CHECK_FAILED' && code !== 'HOTSPOT_UNAVAILABLE') return null;
  return () => [
    error.writing && I18n.t('edit.notSaved'),
    I18n.t(code === 'ACCESS_CHECK_FAILED' ? 'edit.accessCheckFailed' : 'edit.hotspotUnavailable')
  ].filter(Boolean).join(' ');
}

function showEditRequestFailure(error, fallback = 'edit.connectionError') {
  if (canEdit) showToast(editRequestGuidance(error) || (() => I18n.t(fallback)), 'error');
}

function getHotspotEditFailureMessage(error, formClosed) {
  var draft = formClosed ? '' : I18n.t('edit.draftKept');
  const guidance = editRequestGuidance(error);
  if (guidance) return [guidance(), draft].filter(Boolean).join(' ');
  if (['IDENTITY_UNAVAILABLE', 'ACCOUNT_CHANGED', 'EDIT_FORBIDDEN', 'OWNER_ONLY'].includes(error && error.code)) {
    return I18n.t('edit.accessLost') + ' ' + I18n.t('edit.reload');
  }
  return [I18n.t('edit.unknownResult'), draft, I18n.t('edit.beforeRetry')].filter(Boolean).join(' ');
}

function canEditHotspot(target) {
  return canEdit && isEditMode && !!target && (canManage || editableHotspotIds.has(target.id));
}

function normalizeDeliveryMode(value) {
  value = String(value || '').trim().toLowerCase();
  return (value === 'auto' || value === 'base64' || value === 'direct') ? value : 'auto';
}

function isPublicViewingMode() {
  return appMode === 'public' || appMode === 'internal' || !canEdit;
}

function isSmallViewport() {
  if (window.matchMedia) {
    return window.matchMedia('(max-width: 700px)').matches;
  }
  return window.innerWidth <= 700;
}

function updateViewingModeClasses() {
  var publicView = isPublicViewingMode();
  var mobileView = isSmallViewport();
  var topbarHiddenView = appMode === 'public' || appMode === 'internal' || (publicView && mobileView);
  var initialMode = appMode === 'public' || appMode === 'internal' || appMode === 'edit' ? appMode : '';
  document.body.setAttribute('data-app-mode', initialMode);
  document.body.classList.toggle('public-view', publicView);
  document.body.classList.toggle('mobile-view', mobileView);
  document.body.classList.toggle('mobile-public-view', publicView && mobileView);
  document.body.classList.toggle('topbar-hidden-view', topbarHiddenView);
}

function updateAccessNotice() {
  var viewOnlyNotice = document.getElementById('view-only-notice');
  var editAccessWarning = document.getElementById('edit-access-warning');
  var showViewOnly = !appMode && !canEdit && appMode !== 'public' && appMode !== 'internal';
  var showEditWarning = appMode === 'edit' && !canEdit && appMode !== 'public' && appMode !== 'internal';

  if (viewOnlyNotice) viewOnlyNotice.classList.toggle('visible', showViewOnly);
  if (editAccessWarning) editAccessWarning.classList.toggle('visible', showEditWarning);
}
// @section mode
// =============================================
//  Switch modes
// =============================================
function isModeSwitchBusy() {
  return isSceneListBusy() || hotspotMoveState.active || !!sceneSettingsTargetId ||
    document.getElementById('upload-modal').style.display === 'flex' ||
    Object.keys(pendingHotspotMutationRequests).length > 0;
}

function syncModeToggle() {
  document.getElementById('mode-toggle').disabled = isHotspotFormSessionActive() || isModeSwitchBusy();
  document.getElementById('cancel-hotspot-move').classList.toggle('visible', hotspotMoveState.active && !hotspotMoveState.saving);
}

function beginSceneWrite() {
  pendingSceneWrites++;
  syncSceneActionButtons();
  return function () {
    pendingSceneWrites--;
    syncSceneActionButtons();
  };
}

function toggleMode(options) {
  var opts = options || {};
  var toggle = document.getElementById('mode-toggle');
  if (!canEdit) {
    canManage = false;
    toggle.hidden = true;
    updateViewingModeClasses();
  }
  if (!canEdit || opts.forceExit) {
    if (!isEditMode) return false;
    if (sceneSettingsTargetId) closeSceneSettingsModal(true);
    closeUploadModal();
  } else if (!guardHotspotFormOperation('toggle-mode') || isModeSwitchBusy()) {
    return false;
  }
  if (!isEditMode && !opts.fullscreenExitCompleted && (isFullscreenActive_() || fullscreenEntryPromise)) {
    if (editModeFullscreenExitPending) return false;
    editModeFullscreenExitPending = true;
    fullscreenRequestGeneration += 1;
    return exitFullscreenBeforeEdit_().then(function (exited) {
      editModeFullscreenExitPending = false;
      if (!exited || isEditMode) {
        if (!exited) showToast(() => I18n.t('edit.exitFullscreen'), 'error');
        return false;
      }
      var nextOptions = Object.assign({}, opts, { fullscreenExitCompleted: true });
      return toggleMode(nextOptions);
    });
  }
  stopGyroIfActive('mode');
  closeSceneContextMenu();
  closeScenePropertiesDialog();
  closeHotspotContextMenu();
  closeBulkInputDropdown();
  isEditMode = !isEditMode;
  syncMemberControls();
  document.body.classList.toggle('edit-mode-active', isEditMode);
  // Allow photo properties in view mode only immediately after opening the edit URL.
  document.body.classList.toggle('preview-mode', canEdit && !isEditMode);
  if (!isEditMode) {
    finishSceneReorderDrag();
    cancelHotspotMove('', { silent: true, allowDuringSave: true });
  }

  var badge      = document.getElementById('mode-badge');
  var modeLabel  = document.getElementById('mode-label');
  var editBanner = document.getElementById('edit-banner');
  editBanner.setAttribute('aria-pressed', 'false');
  var panoramaEl = document.getElementById('panorama');

  bindEditButton(toggle, isEditMode ? 'edit.preview' : 'edit.return');
  const modeId = isEditMode ? 'edit.editing' : 'view.viewing';
  bindEditText(modeLabel, modeId);
  bindEditText(badge, modeId, 'aria-label');
  if (is2DMode) {
    var flatImg = document.getElementById('flat-map-img');
    if (flatImg) flatImg.style.cursor = isEditMode ? 'crosshair' : 'default';
  }
  var bulkInputGroup = document.getElementById('bulk-input-group');
  var uploadBtn = document.getElementById('upload-btn');

  if (isEditMode) {
    // --- Enter edit mode ---
    closeQuizModal({ restoreFocus: false });
    closePhotoLightbox({ restoreFocus: false });
    if (canManage && bulkInputGroup) bulkInputGroup.style.display = 'flex';
    if (canManage && uploadBtn) uploadBtn.style.display = 'block';
    editBanner.classList.add('visible');
    panoramaEl.style.cursor = 'crosshair';
    if (viewer) viewer.stopAutoRotate();

    closeActiveInfoPopup({ restoreFocus: false });
    hideJumpTooltip();
  } else {
    // --- Enter view mode ---
    if (bulkInputGroup) bulkInputGroup.style.display = 'none';
    if (uploadBtn) uploadBtn.style.display = 'none';
    editBanner.classList.remove('visible');
    panoramaEl.style.cursor = 'grab';
    closePopup({ silent: true });
    editModeDragStart = null;
    editModeWasDragging = false;
  }
  syncDriveFolderButtons();
  syncSceneActionButtons();
  if (isEditMode) clearHotspotCache();
  startSceneMetadataPrefetchQueue(allImages);
  revealActiveSceneCard();
}
