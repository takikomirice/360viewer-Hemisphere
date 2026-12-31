// @section state
var isEditMode      = false;  // 現在編集モードかどうか
var appMode         = String((document.body && document.body.getAttribute('data-app-mode')) || '');
var actorKey        = String(window.__EDIT_ACCESS__ && window.__EDIT_ACCESS__.actorKey || '');
var canEdit         = !!(appMode === 'edit' && actorKey && window.__EDIT_ACCESS__.canEdit);
var canManage       = canEdit && window.__EDIT_ACCESS__.canManage === true;
var editableHotspotIds = new Set();
// @section access
function endEditAccess() {
  if (!canEdit) return;
  var drafting = isHotspotFormSessionActive() || hotspotMoveState.active || sceneSettingsTargetId;
  var saving = hotspotSaveUiRequestId || hotspotMoveState.saving || isSavingSceneSettings;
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
  document.getElementById('upload-status').textContent = '';
  window.dispatchEvent(new Event('edit-access-lost'));
  var message = '編集権限を確認できないため閲覧専用に切り替えました。' +
    (saving ? '保存できませんでした。' : '') +
    (drafting ? '下書きは未保存です。入力内容を破棄しました。' : '') +
    'Google アカウントを確認して再読み込みしてください。';
  document.getElementById('edit-access-warning').textContent = message;
  updateAccessNotice();
  showToast(message, 'error');
}

function runEditRequest(method, payload, extraArgs) {
  function denied(code) {
    return Object.assign(new Error(code), { code: code });
  }
  if (!canEdit || !actorKey) return Promise.reject(denied('EDIT_FORBIDDEN'));
  var actor = actorKey;
  function checkAccess(error) {
    var message = String(error && (error.code || error.message) || error || '');
    var match = message.match(/\b(IDENTITY_UNAVAILABLE|ACCOUNT_CHANGED|EDIT_FORBIDDEN|OWNER_ONLY)\b/);
    if (!canEdit || actor !== actorKey) throw denied('EDIT_FORBIDDEN');
    if (match) {
      endEditAccess();
      throw denied(match[1]);
    }
  }
  return new Promise(function (resolve, reject) {
    var runner = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
    runner[method].apply(runner, [Object.assign({}, payload, { __actor: actor })].concat(extraArgs || []));
  }).then(function (result) {
    checkAccess(result && (result.code || result.error));
    return result;
  }, function (error) {
    checkAccess(error);
    throw error;
  });
}

function getHotspotEditFailureMessage(error, formClosed) {
  if (!canEdit) return '保存できませんでした。下書きは未保存です。Google アカウントを確認してください。';
  var message = /編集権限/.test(String(error && error.message || error || ''))
    ? '編集権限を確認できませんでした。' : '通信エラーが発生しました。';
  return message + (formClosed ? '' : '入力内容は保持しています。') + '再度お試しください。';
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
//  モード切り替え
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
        if (!exited) showToast('全画面表示を終了できないため、編集モードへ切り替えられませんでした。', 'error');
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
  // 編集URLを開いた直後の閲覧時だけは写真のプロパティを確認できる。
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

  toggle.title = isEditMode ? 'プレビュー' : '編集に戻る';
  toggle.setAttribute('aria-label', toggle.title);
  if (is2DMode) {
    var flatImg = document.getElementById('flat-map-img');
    if (flatImg) flatImg.style.cursor = isEditMode ? 'crosshair' : 'default';
  }
  var bulkInputGroup = document.getElementById('bulk-input-group');
  var uploadBtn = document.getElementById('upload-btn');

  if (isEditMode) {
    // --- 編集モードへ ---
    closeQuizModal({ restoreFocus: false });
    closePhotoLightbox({ restoreFocus: false });
    if (canManage && bulkInputGroup) bulkInputGroup.style.display = 'flex';
    if (canManage && uploadBtn) uploadBtn.style.display = 'block';
    badge.classList.add('edit-active');
    modeLabel.textContent = '編集中';
    badge.setAttribute('aria-label', '編集中');
    editBanner.classList.add('visible');
    panoramaEl.style.cursor = 'crosshair';
    if (viewer) viewer.stopAutoRotate();

    closeActiveInfoPopup({ restoreFocus: false });
    hideJumpTooltip();
  } else {
    // --- 閲覧モードへ ---
    if (bulkInputGroup) bulkInputGroup.style.display = 'none';
    if (uploadBtn) uploadBtn.style.display = 'none';
    badge.classList.remove('edit-active');
    modeLabel.textContent = '閲覧中';
    badge.setAttribute('aria-label', '閲覧中');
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
