// @section state
var isEditMode      = false;  // 現在編集モードかどうか
var appMode         = String((document.body && document.body.getAttribute('data-app-mode')) || ''); // URLパラメータ: 'public' | 'internal' | ''
var editToken       = String(window.__EDIT_TOKEN__ || '');
var editTokenRefreshPromise = null;
var canEdit         = !!editToken;
// @section access
function withEditToken(payload) {
  var next = {};
  if (payload && typeof payload === 'object') {
    Object.keys(payload).forEach(function (key) {
      next[key] = payload[key];
    });
  }
  next.__editToken = editToken;
  return next;
}

function isExpiredEditTokenError(error) {
  return String(error && error.message || error || '').indexOf(
    '編集権限が確認できません。通常の編集画面を開き直してください。'
  ) !== -1;
}

function refreshHotspotEditToken() {
  if (editTokenRefreshPromise) return editTokenRefreshPromise;
  var request = new Promise(function (resolve, reject) {
    if (!canEdit || !google.script.url || typeof google.script.url.getLocation !== 'function') {
      reject(new Error('編集権限を更新できません。configの最新の編集URLを確認してください。'));
      return;
    }
    // GAS iframeのURLではなく、現在開いている編集URLから取得する。キーは保存しない。
    google.script.url.getLocation(function (location) {
      var params = location && location.parameter || {};
      if (params.mode !== 'edit' || !params.editKey) {
        reject(new Error('編集権限を更新できません。configの最新の編集URLを確認してください。'));
        return;
      }
      google.script.run.withSuccessHandler(function (result) {
        if (!result || typeof result.editToken !== 'string' || !result.editToken) {
          reject(new Error('編集権限を更新できませんでした。もう一度お試しください。'));
          return;
        }
        editToken = result.editToken;
        resolve();
      }).withFailureHandler(reject).refreshEditToken({ mode: params.mode, editKey: params.editKey });
    });
  });
  editTokenRefreshPromise = request.then(function () {
    editTokenRefreshPromise = null;
  }, function (error) {
    editTokenRefreshPromise = null;
    throw error;
  });
  return editTokenRefreshPromise;
}

function runHotspotEditRequest(method, payload, extraArgs, canRetry) {
  function send() {
    return new Promise(function (resolve, reject) {
      var runner = google.script.run.withSuccessHandler(resolve).withFailureHandler(reject);
      runner[method].apply(runner, [withEditToken(payload)].concat(extraArgs || []));
    });
  }
  var requestToken = editToken;
  return send().catch(function (error) {
    // この拒否は対象APIの副作用より前に発生する。通信エラーや部分成功は再送しない。
    if (!isExpiredEditTokenError(error) || !canEdit || (canRetry && !canRetry())) throw error;
    var renewed = editToken !== requestToken ? Promise.resolve() : refreshHotspotEditToken();
    return renewed.then(function () {
      if (canRetry && !canRetry()) throw error;
      return send();
    });
  });
}

function getHotspotEditFailureMessage(error, formClosed) {
  var message = String(error && error.message || error || '');
  var retained = formClosed ? '' : '入力内容は保持しています。';
  return /編集権限/.test(message)
    ? '編集権限を確認できませんでした。' + retained + 'configの最新の編集URLを確認してください。'
    : '通信エラーが発生しました。' + retained + '再度お試しください。';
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
  var editKeyWarning = document.getElementById('edit-key-warning');
  var showViewOnly = !appMode && !canEdit && appMode !== 'public' && appMode !== 'internal';
  var showEditWarning = appMode === 'edit' && !canEdit && appMode !== 'public' && appMode !== 'internal';

  if (viewOnlyNotice) viewOnlyNotice.classList.toggle('visible', showViewOnly);
  if (editKeyWarning) editKeyWarning.classList.toggle('visible', showEditWarning);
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
    if (bulkInputGroup) bulkInputGroup.style.display = 'flex';
    if (uploadBtn) uploadBtn.style.display = 'block';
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
