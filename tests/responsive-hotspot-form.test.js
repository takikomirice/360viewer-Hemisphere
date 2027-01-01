const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { createI18n, clientBindings, japaneseAttribute, japaneseText } = require('./helpers/i18n');

const rootDir = path.resolve(__dirname, '..');
const app = fs.readFileSync(path.join(rootDir, 'app.html'), 'utf8');
const index = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const styles = fs.readFileSync(path.join(rootDir, 'styles.html'), 'utf8');

function getFunctionSource(source, functionName) {
  const start = source.indexOf(`function ${functionName}(`);
  assert.notEqual(start, -1, `${functionName} should exist`);
  const bodyStart = source.indexOf('{', start);
  let depth = 0;
  for (let offset = bodyStart; offset < source.length; offset += 1) {
    if (source[offset] === '{') depth += 1;
    if (source[offset] === '}') depth -= 1;
    if (depth === 0) return source.slice(start, offset + 1);
  }
  throw new Error(`Could not parse ${functionName}`);
}

function readVarObject(name) {
  const match = app.match(new RegExp(`var\\s+${name}\\s*=\\s*(\\{[\\s\\S]*?\\n\\});`));
  assert.ok(match, `${name} should exist`);
  return JSON.parse(JSON.stringify(vm.runInNewContext(`(${match[1]})`)));
}

test('new hotspot drafts use a dedicated state separate from existing marker moves', () => {
  const draft = readVarObject('hotspotDraftState');
  const move = readVarObject('hotspotMoveState');

  assert.deepEqual(Object.keys(draft).sort(), [
    'active',
    'coordinates',
    'draftElement',
    'initialCoordinates',
    'listenersAttached',
    'mode2D',
    'pannellumHotspotId',
    'pointerDown',
    'pointerPosition',
    'positionBeforeChange',
    'rafId',
    'repositioning',
    'sceneType',
    'startSceneId'
  ].sort());
  assert.equal(draft.active, false);
  assert.equal(draft.repositioning, false);
  assert.equal(move.target, null);
  assert.equal(Object.hasOwn(move, 'coordinates'), false);
});

test('hotspot popup is split into fixed header, scrollable content, and fixed footer', () => {
  const popupStart = index.search(/<div[^>]*id="hotspot-popup"/);
  const popupEnd = index.indexOf('<div id="toast"', popupStart);
  assert.ok(popupStart >= 0 && popupEnd > popupStart);
  const popup = index.slice(popupStart, popupEnd);

  const header = popup.indexOf('class="popup-header"');
  const content = popup.indexOf('id="hotspot-popup-content"');
  const footer = popup.indexOf('id="hotspot-popup-footer"');
  assert.ok(header >= 0 && content > header && footer > content);
  const formFooter = popup.slice(popup.indexOf('id="hs-form-footer"'), popup.indexOf('id="hs-adjust-bar"'));
  assert.match(formFooter, /id="hs-change-position-btn"[^>]*onclick="startHotspotDraftReposition\(\)"/);
  assert.match(formFooter, /id="hs-position-status"[^>]*aria-live="polite"/);
  assert.doesNotMatch(popup, /id="hs-position-controls"/);
  assert.equal(japaneseAttribute(popup, 'hs-type-back-btn', 'aria-label'), '種類へ戻る');
  assert.equal(japaneseAttribute(popup, 'hs-back-btn', 'aria-label'), 'キャンセル');

  assert.match(styles, /#hotspot-popup\s*\{[\s\S]*display:\s*none;[\s\S]*flex-direction:\s*column;/);
  assert.match(styles, /#hotspot-popup-content\s*\{[\s\S]*overflow-y:\s*auto;/);
  assert.match(styles, /#hotspot-popup-footer\s*\{[\s\S]*flex-shrink:\s*0;/);
  assert.match(styles, /max-height:[^;]*var\(--hotspot-visual-height\)/);

  const popupMode = getFunctionSource(app, 'setPopupMode');
  assert.match(popupMode, /document\.activeElement/);
  assert.match(popupMode, /popup\.contains\(document\.activeElement\)/);
});

test('smartphone hotspot editor is a safe-area bottom sheet driven by the visual viewport', () => {
  assert.match(styles, /@media\s*\(max-width:\s*700px\)[\s\S]*#hotspot-popup[\s\S]*border-radius:\s*[^;]*[^0]\s+[^;]*[^0]\s+0\s+0/);
  assert.match(styles, /#hotspot-popup\s*\{[\s\S]*--hotspot-visual-left/);
  assert.match(styles, /env\(safe-area-inset-left/);
  assert.match(styles, /env\(safe-area-inset-right/);

  const layout = getFunctionSource(app, 'positionHotspotPopup');
  const listeners = getFunctionSource(app, 'initializeHotspotPopupViewportTracking');
  assert.match(layout, /window\.visualViewport/);
  assert.doesNotMatch(layout, /client[XY]|anchorClient/);
  assert.match(listeners, /visualViewport\.addEventListener\('resize'/);
  assert.match(listeners, /visualViewport\.addEventListener\('scroll'/);
});

test('one central form guard protects every scene-changing and hotspot-conflicting entry point', () => {
  const guard = getFunctionSource(app, 'guardHotspotFormOperation');
  const messages = [];
  const context = {
    currentFileId: 'scene', hotspotFormSessionState: { startSceneId: 'scene' },
    isHotspotFormSessionActive: () => true, I18n: createI18n(),
    showToast(message) { messages.push(typeof message === 'function' ? message() : message); }
  };
  const messageVar = app.match(/^var HOTSPOT_FORM_GUARD_MESSAGE = .*$/m);
  vm.runInNewContext([messageVar?.[0], guard].join('\n'), context);
  assert.equal(context.guardHotspotFormOperation('go-home'), false);
  assert.deepEqual(messages, ['ホットスポットの保存またはキャンセル後に操作してください。']);

  [
    'openSubfolder',
    'goBackFolder',
    'refreshSceneList',
    'openSceneContextMenu',
    'openHotspotContextMenu',
    'openSceneSettingsModal',
    'openSceneProperties',
    'requestSceneDelete',
    'requestSetHomeScene',
    'goHome',
    'loadScene',
    'toggleQuality',
    'toggleMode',
    'openUploadModal',
    'openHotspotFolderInDrive',
    'onBulkInputDropdownClick'
  ].forEach((functionName) => {
    assert.match(
      getFunctionSource(app, functionName),
      /guardHotspotFormOperation\(/,
      `${functionName} should call the central guard`
    );
  });
});

test('edit-only scene and hotspot attachment Drive controls are accessible and use guarded popup-safe API flows', () => {
  for (const [id, name, label] of [
    ['open-folder-btn', 'シーン画像フォルダをGoogle Driveで開く', 'シーンDrive'],
    ['open-hotspot-folder-btn', 'HotspotフォルダをGoogle Driveで開く', 'Hotspotフォルダ'],
    ['open-hotspot-folder-topbar-btn', 'HotspotフォルダをGoogle Driveで開く']
  ]) {
    assert.equal(japaneseAttribute(index, id, 'title'), name);
    assert.equal(japaneseAttribute(index, id, 'aria-label'), name);
    if (label) {
      const button = index.match(new RegExp('id="' + id + '"[\\s\\S]*?</button>'))[0];
      assert.match(button, /<svg/);
      assert.equal(japaneseText(button.match(/<span[^>]*class="scene-action-label-full"[^>]*>[^<]*/)[0]), label);
    }
  }
  assert.match(index, /id="open-hotspot-folder-topbar-btn"[^>]*>\s*<svg[^>]*aria-hidden="true"[\s\S]*?<\/svg>\s*<\/button>/);
  assert.doesNotMatch(index, /id="open-hotspot-(?:photo|audio)-folder/);
  assert.doesNotMatch(index, />写真フォルダ<|>音声フォルダ</);

  const open = getFunctionSource(app, 'openHotspotFolderInDrive');
  assert.match(open, /!canManage\s*\|\|\s*!isEditMode/);
  assert.match(open, /guardHotspotFormOperation\(/);
  assert.match(open, /hotspotFolderOpenPending/);
  assert.match(open, /window\.open\(/);
  assert.ok(open.indexOf('window.open(') < open.indexOf('runEditRequest('), 'blank tab must open before the asynchronous GAS API call');
  assert.match(open, /if\s*\(!popupTab\)[\s\S]*showToast[\s\S]*return false/);
  assert.match(open, /runEditRequest\('getHotspotFolderUrlForEdit', \{\}\)/);
  assert.match(open, /popupTab\.close\(\)/);
  assert.match(open, /setHotspotFolderButtonBusy\(false\)/);

  const lockControls = getFunctionSource(app, 'getHotspotFormLockControls');
  assert.match(lockControls, /#open-hotspot-folder-btn/);
  assert.match(lockControls, /#open-hotspot-folder-topbar-btn/);
  assert.doesNotMatch(lockControls, /open-hotspot-(?:photo|audio)-folder/);
  const toggleMode = getFunctionSource(app, 'toggleMode');
  assert.match(toggleMode, /syncDriveFolderButtons\(\)/);

  const getFolderButtons = getFunctionSource(app, 'getHotspotFolderButtons');
  assert.match(getFolderButtons, /querySelectorAll\('\.hotspot-folder-button'\)/);
  const setBusy = getFunctionSource(app, 'setHotspotFolderButtonBusy');
  assert.match(setBusy, /getHotspotFolderButtons\(\)/);
  assert.match(setBusy, /setAttribute\('aria-busy'/);

  assert.match(styles, /\.scene-actions button\s*\{[^}]*height:\s*44px/);
  assert.match(styles, /html\[data-theme="dark"\]\s*#open-folder-btn,\s*html\[data-theme="dark"\]\s*#open-hotspot-folder-btn/);
  assert.match(styles, /#open-hotspot-folder-topbar-btn\s*\{[\s\S]*min-height:\s*44px/);
  assert.match(styles, /#open-hotspot-folder-topbar-btn\.loading,\s*#open-hotspot-folder-topbar-btn:disabled/);
});

test('Drive controls follow the current mode, permission and folder context', () => {
  const sync = getFunctionSource(app, 'syncDriveFolderButtons');
  for (const [canManage, isEditMode, rootFolderId, expected] of [
    [true, true, 'folder', ['open-folder-btn', 'open-hotspot-folder-btn']],
    [true, true, '', ['open-hotspot-folder-topbar-btn']],
    [true, false, 'folder', []],
    [true, false, '', []],
    [false, true, 'folder', []],
    [false, true, '', []]
  ]) {
    const visible = [];
    vm.runInNewContext(sync + '\nsyncDriveFolderButtons()', {
      canManage, isEditMode, rootFolderId,
      document: { getElementById() { return null; } },
      syncDriveFolderButton_(id, show) { if (show) visible.push(id); }
    });
    assert.deepEqual(visible, expected);
  }
});

test('form lock reflects disabled state in the DOM and restores the previous state', () => {
  const sync = getFunctionSource(app, 'syncHotspotFormInteractionLock');
  assert.match(sync, /lockedControls/);
  assert.match(sync, /control\.disabled\s*=\s*true/);
  assert.match(sync, /setAttribute\('aria-disabled',\s*'true'\)/);
  assert.match(sync, /previousDisabled/);
  assert.match(sync, /previousAriaDisabled/);
  assert.match(styles, /\[aria-disabled="true"\][\s\S]*pointer-events:\s*none/);
});

test('draft reposition supports pointer following, drag discrimination, Escape restore, and cleanup', () => {
  const start = getFunctionSource(app, 'startHotspotDraftReposition');
  const move = getFunctionSource(app, 'onHotspotDraftPointerMove');
  const up = getFunctionSource(app, 'onHotspotDraftPointerUp');
  const restore = getFunctionSource(app, 'cancelHotspotDraftReposition');
  const cleanup = getFunctionSource(app, 'cleanupHotspotDraft');

  assert.match(start, /positionBeforeChange/);
  assert.match(move, /scheduleHotspotDraftRender/);
  assert.match(up, /isHotspotDraftPointerDrag/);
  assert.match(up, /finishHotspotDraftReposition/);
  assert.match(restore, /positionBeforeChange/);
  assert.match(cleanup, /removeHotSpot/);
  assert.match(cleanup, /detachHotspotDraftListeners/);
  assert.match(cleanup, /hotspotDraftState\.active\s*=\s*false/);
});

test('new save validates the captured scene and keeps draft state on save failure paths', () => {
  const save = getFunctionSource(app, 'onSaveClick');
  assert.match(save, /validateHotspotFormScene\(/);
  assert.match(save, /hotspotDraftState\.coordinates/);
  assert.match(save, /sceneType:\s*hotspotFormSessionState\.sceneType/);
  assert.match(save, /completeHotspotDraftSave\(/);

  const close = getFunctionSource(app, 'closePopup');
  assert.match(close, /cleanupHotspotDraft\(/);
  assert.match(close, /endHotspotFormSession\(/);

  const failureBranches = Array.from(save.matchAll(/\}, function \(error\)/g));
  assert.equal(failureBranches.length, 2);
  assert.doesNotMatch(save, /\}, function \(error\)[\s\S]{0,500}cleanupHotspotDraft/);
});

test('all terminal lifecycle paths tear down drafts, listeners, and operation locks', () => {
  const keydown = getFunctionSource(app, 'onGlobalKeyDown');
  assert.match(keydown, /cancelHotspotDraftReposition/);
  assert.match(keydown, /closePopup/);

  const sceneChange = getFunctionSource(app, 'handleUnexpectedHotspotSceneChange');
  assert.match(sceneChange, /closePopup/);

  const toggleMode = getFunctionSource(app, 'toggleMode');
  assert.match(toggleMode, /opts\.forceExit[\s\S]*closePopup/);

  assert.match(app, /window\.addEventListener\('pagehide',[\s\S]*teardownHotspotFormForPageExit/);
  assert.match(app, /window\.addEventListener\('beforeunload',[\s\S]*teardownHotspotFormForPageExit/);
});

test('hotspot photo UI exposes an unconstrained mobile picker and upload preview controls', () => {
  const photoGroupStart = index.indexOf('id="photo-select-group"');
  const photoGroupEnd = index.indexOf('</div>\n      </div>', photoGroupStart);
  const photoGroup = index.slice(photoGroupStart, photoGroupEnd);

  assert.match(photoGroup, /id="hotspot-photo-file-input"/);
  assert.match(photoGroup, /type="file"/);
  assert.match(photoGroup, /accept="[^"]*(?:image\/jpeg|\.jpe?g)[^"]*(?:image\/png|\.png)[^"]*(?:image\/webp|\.webp)[^"]*"/i);
  assert.doesNotMatch(photoGroup, /\bcapture(?:=|\s|>)/i);
  assert.match(photoGroup, /id="hotspot-photo-upload-card"/);
  assert.match(photoGroup, /id="hotspot-photo-preview"/);
  assert.match(photoGroup, /id="hotspot-photo-file-name"/);
  assert.match(photoGroup, /id="hotspot-photo-file-size"/);
  assert.equal(japaneseText(photoGroup.match(/<button[^>]*id="hotspot-photo-change-btn"[\s\S]*?<\/button>/)[0]), '変更');
  assert.equal(japaneseText(photoGroup.match(/<button[^>]*id="hotspot-photo-clear-btn"[\s\S]*?<\/button>/)[0]), '解除');
  assert.match(photoGroup, /id="hotspot-photo-error"[^>]*role="alert"/);
});

test('hotspot photo select is ordered upload, none, existing and retains a managed current photo', () => {
  const build = getFunctionSource(app, 'buildPhotoSelect');
  const options = [];
  const select = { appendChild(option) { options.push(option); } };
  const state = {};
  vm.runInNewContext(build + "\nbuildPhotoSelect('managed')", {
    ...clientBindings(), HOTSPOT_PHOTO_UPLOAD_OPTION: 'upload', hotspotPhotoUploadState: state,
    allImages: [{ id: 'scene', name: '玄関' }, { type: 'folder', id: 'folder' }],
    getSceneDisplayName: img => img.name,
    disposeHotspotPhotoUploadState() {}, renderHotspotPhotoUploadState() {},
    document: {
      getElementById: id => id === 'input-photo-id' && select,
      createElement: () => ({ setAttribute() {} })
    }
  });
  assert.deepEqual(options.map(o => [o.value, o.textContent]), [
    ['upload', '写真をアップロード…'], ['', '（なし）'], ['managed', '現在のアップロード写真'], ['scene', '玄関']
  ]);
  assert.equal(select.value, 'managed');
  assert.equal(state.selectedValue, 'managed');
  assert.match(getFunctionSource(app, 'onHotspotPhotoSelectChange'), /openHotspotPhotoPicker/);
  assert.match(getFunctionSource(app, 'cancelHotspotPhotoPicker'), /selectedValue/);
});

test('hotspot photo processing enforces limits, signatures, compression, and Object URL cleanup', () => {
  assert.match(app, /HOTSPOT_PHOTO_ORIGINAL_MAX_BYTES\s*=\s*20\s*\*\s*1024\s*\*\s*1024/);
  assert.match(app, /HOTSPOT_PHOTO_FINAL_MAX_BYTES\s*=\s*6\s*\*\s*1024\s*\*\s*1024/);
  assert.match(app, /HOTSPOT_PHOTO_MAX_EDGE\s*=\s*2560/);
  assert.match(app, /HOTSPOT_PHOTO_INITIAL_QUALITY\s*=\s*0\.85/);

  const process = getFunctionSource(app, 'processHotspotPhotoFile');
  assert.match(process, /detectHotspotPhotoMime/);
  assert.match(process, /image\/jpeg/);
  assert.match(process, /image\/png/);
  assert.match(process, /image\/webp/);
  assert.match(process, /resizeAndEncodeHotspotPhoto/);
  assert.match(process, /HOTSPOT_PHOTO_FINAL_MAX_BYTES/);

  const resize = getFunctionSource(app, 'resizeAndEncodeHotspotPhoto');
  assert.match(resize, /HOTSPOT_PHOTO_MAX_EDGE/);
  assert.match(resize, /HOTSPOT_PHOTO_INITIAL_QUALITY/);
  assert.match(getFunctionSource(app, 'hotspotPhotoCanvasToBlob'), /toBlob/);
  assert.match(resize, /image\/webp/);
  assert.match(resize, /image\/jpeg/);

  const dispose = getFunctionSource(app, 'disposeHotspotPhotoUploadState');
  assert.match(dispose, /releaseHotspotPhotoProcessedData/);
  assert.match(dispose, /decodeObjectUrls/);
  assert.match(getFunctionSource(app, 'releaseHotspotPhotoProcessedData'), /URL\.revokeObjectURL/);
  assert.match(getFunctionSource(app, 'loadHotspotPhotoImage'), /decodeObjectUrls/);
  assert.match(getFunctionSource(app, 'closePopup'), /disposeHotspotPhotoUploadState/);
  assert.match(getFunctionSource(app, 'teardownHotspotFormForPageExit'), /disposeHotspotPhotoUploadState/);
});

test('hotspot photo upload is available in single-image as well as folder mode', () => {
  const open = getFunctionSource(app, 'openPopup');
  const popupMode = getFunctionSource(app, 'setPopupMode');
  const save = getFunctionSource(app, 'onSaveClick');

  assert.match(open, /buildPhotoSelect\(editArgs\s*\?\s*\(editArgs\.photoId/);
  assert.doesNotMatch(open, /if\s*\(inFolderMode\)\s*\{\s*buildPhotoSelect/);
  assert.match(popupMode, /photoGroup\.style\.display\s*=\s*mode\s*===\s*'info'/);
  assert.doesNotMatch(popupMode, /inFolderMode\s*&&\s*mode\s*===\s*'info'/);
  assert.match(save, /currentPopupMode\s*===\s*'info'/);
  assert.doesNotMatch(save, /inFolderMode\s*&&\s*currentPopupMode\s*===\s*'info'/);
});

test('hotspot photo data is sent only with CRUD save and server-normalized hotspots drive markers', () => {
  const save = getFunctionSource(app, 'onSaveClick');
  assert.match(save, /photoUpload/);
  assert.match(save, /HOTSPOT_PHOTO_UPLOAD_OPTION/);
  assert.match(save, /result\.hotspot/);
  assert.match(save, /partialSuccess/);
  assert.doesNotMatch(getFunctionSource(app, 'handleHotspotPhotoFileChange'), /google\.script\.run/);
  assert.doesNotMatch(save, /withFailureHandler\([\s\S]{0,500}disposeHotspotPhotoUploadState/);

  const render = getFunctionSource(app, 'renderPhotoInPopup');
  assert.match(render, /fileId/);
  assert.match(render, /hotspotId/);
  assert.match(render, /requestHotspotPhoto\(args,/);
  const request = getFunctionSource(app, 'requestHotspotPhoto');
  assert.match(request, /getHotspotPhotoDataUri\(\{ fileId: fileId, hotspotId: hotspotId, photoId: photoId \}\)/);
});

test('hotspot delete surfaces attachment cleanup partial success as a warning', () => {
  const remove = getFunctionSource(app, 'onHotspotDeleteClick');
  assert.doesNotMatch(remove, /result\.warning/);
  assert.match(remove, /if \(result\.partialSuccess\) \{\s*showToast\(\s*\(\) => I18n\.t\('edit\.deleted'\) \+ ' ' \+ I18n\.t\('edit\.cleanupWarning'\),\s*'warning'/);
});

test('hotspot photo styles stay responsive and theme-aware with touch-sized actions', () => {
  assert.match(styles, /\.hotspot-photo-upload-card\s*\{[\s\S]*min-width:\s*0/);
  assert.match(styles, /\.hotspot-photo-preview\s*\{[\s\S]*max-width:\s*100%/);
  assert.match(styles, /\.hotspot-photo-action[^}]*min-height:\s*44px/);
  assert.match(styles, /html\[data-theme="dark"\][\s\S]*\.hotspot-photo-upload-card/);
  assert.match(styles, /@media\s*\(max-width:\s*600px\)[\s\S]*\.hotspot-photo-actions/);
});
