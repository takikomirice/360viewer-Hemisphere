const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const code = fs.readFileSync(path.resolve(__dirname, '..', 'Code.js'), 'utf8');

const SELECTABLE_MARKER_ICONS = [
  'info', 'photo', 'audio', 'link', 'wifi', 'quiz', 'eye', 'warning', 'flag',
  'animal', 'leaf', 'flower', 'historic'
];
const LEGACY_MARKER_ICONS = ['video'];
const SUPPORTED_MARKER_ICONS = SELECTABLE_MARKER_ICONS.concat(LEGACY_MARKER_ICONS);

function getFunctionSource(functionName) {
  const start = code.indexOf(`function ${functionName}(`);
  assert.notEqual(start, -1, `${functionName} should exist`);
  const bodyStart = code.indexOf('{', start);
  let depth = 0;
  for (let offset = bodyStart; offset < code.length; offset += 1) {
    if (code[offset] === '{') depth += 1;
    if (code[offset] === '}') depth -= 1;
    if (depth === 0) return code.slice(start, offset + 1);
  }
  throw new Error(`Could not parse ${functionName}`);
}

function readConst(name) {
  const match = code.match(new RegExp(`const\\s+${name}\\s*=\\s*([^;]+);`));
  assert.ok(match, `${name} should exist`);
  const dependencies = name === 'SUPPORTED_MARKER_ICONS'
    ? {
        SELECTABLE_MARKER_ICONS: readConst('SELECTABLE_MARKER_ICONS'),
        LEGACY_MARKER_ICONS: readConst('LEGACY_MARKER_ICONS')
      }
    : {};
  return vm.runInNewContext(`(${match[1]})`, dependencies);
}

function baseContext(overrides = {}) {
  return Object.assign({
    console: { error() {}, warn() {} },
    INFO_SHEET_NAME: 'info',
    INFO_HEADERS: Array.from({ length: 14 }, (_, index) => `h${index}`),
    ID_COL_INDEX: 12,
    AUDIO_ID_COL_INDEX: 13,
    DEFAULT_MARKER_SHAPE: 'circle',
    DEFAULT_MARKER_COLOR: 'blue',
    DEFAULT_MARKER_ICON: 'info',
    ALLOWED_MARKER_SHAPES: readConst('ALLOWED_MARKER_SHAPES'),
    ALLOWED_MARKER_COLORS: readConst('ALLOWED_MARKER_COLORS'),
    SUPPORTED_MARKER_ICONS: readConst('SUPPORTED_MARKER_ICONS'),
    getOrExtractNorthOffset_() { return null; },
    normalizeLinkUrl_(value) { return /^https?:\/\//i.test(String(value || '').trim()) ? String(value).trim() : ''; },
    getHotspotReadContext_() { return { sceneType: '360' }; },
    getHotspotStorageContext_(fileId) {
      return {
        storageFileId: String(fileId || ''),
        actualFileId: String(fileId || ''),
        rootFolderId: 'test-root',
        sceneType: '360'
      };
    },
    normalizeHotspotCoordinates_(pitch, yaw) {
      return typeof pitch === 'number' && typeof yaw === 'number' &&
        Number.isFinite(pitch) && Number.isFinite(yaw) &&
        pitch >= -90 && pitch <= 90 && yaw >= -180 && yaw <= 180
        ? { pitch, yaw }
        : null;
    },
    validateHotspotRelatedIds_(data) {
      return {
        photoId: String(data && data.photoId || '').trim(),
        audioId: String(data && data.audioId || '').trim(),
        jumpSceneId: String(data && data.jumpSceneId || '').trim()
      };
    },
    hasReadableInfoSheetSchema_() { return true; },
    buildNormalizedHotspot_(fileId, id, fields) {
      return Object.assign({ id: String(id || ''), fileId: String(fileId || '') }, fields || {});
    },
    addHotspotFolderConfigWarnings_(result) { return result; },
    assertHotspotSceneTypeUnchanged_() {},
    assertEditToken_() {},
    acquireLock_() { return { releaseLock() {} }; },
    ensureInfoSheetSchema_() {},
    Utilities: {
      getUuid() { return 'new-id'; },
      formatDate() { return 'date'; }
    },
    Session: { getScriptTimeZone() { return 'Asia/Tokyo'; } }
  }, overrides);
}

function installMarkerHelpers(context) {
  vm.createContext(context);
  const helperNames = [
    'normalizeMarkerShape_',
    'normalizeMarkerColor_',
    'normalizeMarkerIcon_',
    'hasHotspotLabelOrJump_'
  ];
  const sources = helperNames
    .filter((name) => code.includes(`function ${name}(`))
    .map(getFunctionSource);
  vm.runInContext(sources.join('\n'), context);
}

test('server separates selectable marker icons from supported legacy values', () => {
  assert.deepEqual(Array.from(readConst('SELECTABLE_MARKER_ICONS')), SELECTABLE_MARKER_ICONS);
  assert.deepEqual(Array.from(readConst('LEGACY_MARKER_ICONS')), LEGACY_MARKER_ICONS);
  assert.deepEqual(Array.from(readConst('SUPPORTED_MARKER_ICONS')), SUPPORTED_MARKER_ICONS);
});

test('server accepts all supported marker icons and normalizes only unknown values to info', () => {
  const context = baseContext();
  installMarkerHelpers(context);

  SUPPORTED_MARKER_ICONS.forEach((icon) => {
    assert.equal(context.normalizeMarkerIcon_(icon), icon);
  });
  assert.equal(context.normalizeMarkerIcon_('unknown-icon'), 'info');
  assert.equal(context.normalizeMarkerIcon_(''), 'info');
});

test('saveHotspot and updateHotspot preserve the four new marker icon values', () => {
  ['animal', 'leaf', 'flower', 'historic'].forEach((icon) => {
    const appended = [];
    const saveSheet = { appendRow(row) { appended.push(row.slice()); } };
    const saveContext = baseContext({
      SpreadsheetApp: {
        getActiveSpreadsheet() {
          return { getSheetByName() { return saveSheet; } };
        }
      }
    });
    installMarkerHelpers(saveContext);
    vm.runInContext(getFunctionSource('saveHotspot'), saveContext);

    const saveResult = saveContext.saveHotspot({
      label: `new ${icon}`, fileId: 'scene-a', pitch: 1, yaw: 2,
      markerShape: 'circle', markerColor: 'blue', markerIcon: icon
    });

    assert.equal(saveResult.success, true);
    assert.equal(appended[0][9], icon);
    assert.equal(saveResult.hotspot.markerIcon, icon);

    const stored = [
      'date', 'scene-a', `old ${icon}`, '', '', 1, 2,
      'circle', 'blue', 'info', '', '', `${icon}-id`, ''
    ];
    let written = null;
    const updateSheet = {
      getLastRow() { return 2; },
      getRange() {
        return {
          getValues() { return [stored.slice()]; },
          setValues(rows) { written = rows[0].slice(); }
        };
      }
    };
    const updateContext = baseContext({
      SpreadsheetApp: {
        getActiveSpreadsheet() {
          return { getSheetByName() { return updateSheet; } };
        }
      }
    });
    installMarkerHelpers(updateContext);
    vm.runInContext(getFunctionSource('updateHotspot'), updateContext);

    const updateResult = updateContext.updateHotspot({
      fileId: 'scene-a', label: `updated ${icon}`, description: '', linkUrl: '',
      pitch: 3, yaw: 4, markerShape: 'circle', markerColor: 'blue', markerIcon: icon,
      photoId: '', jumpSceneId: ''
    }, `${icon}-id`);

    assert.equal(updateResult.success, true);
    assert.equal(written[9], icon);
    assert.equal(updateResult.hotspot.markerIcon, icon);
  });
});

test('loadHotspots and updateHotspot preserve existing video and audio icon values', () => {
  LEGACY_MARKER_ICONS.forEach((icon) => {
    const stored = [
      'date', 'scene-a', `${icon} marker`, 'old description', '', 1, 2,
      'circle', 'blue', icon, '', '', `${icon}-id`, ''
    ];
    let written = null;
    const sheet = {
      getLastRow() { return 2; },
      getRange() {
        return {
          getValues() { return [stored.slice()]; },
          setValues(rows) { written = rows[0].slice(); }
        };
      }
    };
    const context = baseContext({
      SpreadsheetApp: {
        getActiveSpreadsheet() {
          return { getSheetByName() { return sheet; } };
        }
      }
    });
    installMarkerHelpers(context);
    vm.runInContext(`${getFunctionSource('loadHotspots')}\n${getFunctionSource('updateHotspot')}`, context);

    const loaded = context.loadHotspots('scene-a');
    assert.equal(loaded.hotspots[0].markerIcon, icon);

    const updateResult = context.updateHotspot({
      fileId: 'scene-a', label: `${icon} marker renamed`, description: 'new description',
      linkUrl: '', pitch: 1, yaw: 2, markerShape: 'circle', markerColor: 'blue',
      markerIcon: icon, photoId: '', jumpSceneId: ''
    }, `${icon}-id`);

    assert.equal(updateResult.success, true);
    assert.equal(written[9], icon);
    assert.equal(updateResult.hotspot.markerIcon, icon);
  });
});

test('loading legacy star data returns circle, keeps blank-label jumps, and never writes the info sheet', () => {
  const writes = [];
  const rows = [
    ['date', 'scene-a', 'legacy marker', 'desc', '', 1, 2, 'star', 'blue', 'info', '', '', 'legacy-id', ''],
    ['date', 'scene-a', '', '', '', 3, 4, 'circle', 'cyan', 'flag', '', 'scene-b', 'jump-id', ''],
    ['date', 'scene-a', '', '', '', 5, 6, 'circle', 'blue', 'info', '', '', 'empty-id', '']
  ];
  const sheet = {
    getLastRow() { return rows.length + 1; },
    getRange() {
      return {
        getValues() { return rows.map((row) => row.slice()); },
        setValues(value) { writes.push(value); }
      };
    },
    appendRow(value) { writes.push(value); }
  };
  const context = baseContext({
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        return { getSheetByName() { return sheet; } };
      }
    }
  });
  installMarkerHelpers(context);
  vm.runInContext(getFunctionSource('loadHotspots'), context);

  const result = context.loadHotspots('scene-a');

  assert.equal(result.hotspots.length, 2);
  assert.equal(result.hotspots[0].markerShape, 'circle');
  assert.equal(result.hotspots[1].label, '');
  assert.equal(result.hotspots[1].jumpSceneId, 'scene-b');
  assert.deepEqual(writes, []);
});

test('saveHotspot accepts a blank label only when a jump destination is preserved', () => {
  const appended = [];
  const sheet = {
    appendRow(row) { appended.push(row.slice()); }
  };
  const context = baseContext({
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        return { getSheetByName() { return sheet; } };
      }
    }
  });
  installMarkerHelpers(context);
  vm.runInContext(getFunctionSource('saveHotspot'), context);

  const jumpResult = context.saveHotspot({
    label: '', jumpSceneId: 'scene-b', fileId: 'scene-a', pitch: 1, yaw: 2,
    markerShape: 'circle', markerColor: 'blue', markerIcon: 'flag'
  });
  const emptyResult = context.saveHotspot({
    label: '', jumpSceneId: '', fileId: 'scene-a', pitch: 1, yaw: 2
  });

  assert.equal(jumpResult.success, true);
  assert.equal(appended[0][2], '');
  assert.equal(appended[0][11], 'scene-b');
  assert.equal(emptyResult.success, false);
});

test('single-image updates can only retain the jump ID already in the verified row', () => {
  const rows = [
    ['date', 'scene-b', '', '', '', 1, 2, 'circle', 'blue', 'info', '', 'other', 'jump-id', ''],
    ['date', 'scene-a', '', '', '', 1, 2, 'circle', 'blue', 'info', '', 'garden', 'jump-id', ''],
    ['date', 'scene-a', '庭', '', '', 1, 2, 'circle', 'blue', 'info', '', '', 'info-id', '']
  ];
  const writes = [];
  const lookups = [];
  const sheet = {
    getLastRow() { return rows.length + 1; },
    getRange(row) {
      return {
        getValues() { return rows.map(r => r.slice()); },
        setValues(values) { writes.push({ row, data: values[0] }); }
      };
    },
    appendRow(data) { writes.push({ data }); }
  };
  const context = baseContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) },
    IMAGE_DRIVE_URL_CONFIG_KEY: 'IMAGE_DRIVE_URL',
    SCENE_TYPE_360: '360',
    SCENE_TYPE_2D: '2D',
    getAppConfig_: () => ({ IMAGE_DRIVE_URL: 'scene-a' }),
    extractDriveFolderId_: () => '',
    extractDriveFileId_: url => url,
    getReadableImageContext_(id) { lookups.push(id); return {}; },
    getEditableSceneContext_(id) {
      lookups.push(id);
      if (id !== 'scene-a') throw new Error('未登録の移動先');
      return { fileId: id, rootFolderId: 'root' };
    },
    assertEditToken_(data) {
      if (data.__editToken !== 'valid') throw new Error('unauthorized');
    }
  });
  installMarkerHelpers(context);
  vm.runInContext(['normalizeSceneType_', 'getHotspotStorageContext_', 'validateHotspotRelatedIds_', 'buildNormalizedHotspot_',
    'saveHotspot', 'updateHotspot'].map(getFunctionSource).join('\n'), context);
  const data = { fileId: 'scene-a', label: '', pitch: 3, yaw: 4, jumpSceneId: 'garden', __editToken: 'valid' };
  assert.throws(() => context.updateHotspot({ ...data, __editToken: '' }, 'jump-id'), /unauthorized/);
  assert.equal(context.saveHotspot(data).success, false);
  assert.equal(context.updateHotspot(data, 'info-id').success, false);
  assert.equal(context.updateHotspot({ ...data, jumpSceneId: 'other' }, 'jump-id').success, false);
  assert.equal(context.updateHotspot({ ...data, fileId: 'scene-b' }, 'jump-id').success, false);
  assert.equal(context.updateHotspot({ ...data, audioId: 'audio' }, 'jump-id').success, false);
  assert.equal(writes.length, 0);

  const result = context.updateHotspot(data, 'jump-id');
  assert.equal(result.success, true, result.error);
  assert.equal(result.hotspot.jumpSceneId, 'garden');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].row, 3);
  assert.equal(writes[0].data[11], 'garden');
  assert.equal(context.updateHotspot({ ...data, fileId: '' }, 'jump-id').success, false);

  // 単一画像の保存キーは空文字。応答は実画像IDを返し、シートの空キーは書き換えない。
  rows.push(['date', '', '', '', '', 1, 2, 'circle', 'blue', 'info', '', 'garden', 'single-id', '']);
  const single = context.updateHotspot({ ...data, fileId: '' }, 'single-id');
  assert.equal(single.success, true, single.error);
  assert.equal(single.hotspot.fileId, 'scene-a');
  assert.equal(single.hotspot.jumpSceneId, 'garden');
  assert.equal(writes[1].row, 5);
  assert.equal(writes[1].data[1], '');
  assert.equal(writes[1].data[11], 'garden');
  assert.deepEqual([...new Set(lookups)], ['scene-a']);

  // フォルダでは同じIDを送っても、行き先の登録状況を再検証する。
  context.extractDriveFolderId_ = () => 'root';
  assert.match(context.updateHotspot(data, 'jump-id').error, /未登録の移動先/);
  assert.equal(lookups.at(-1), 'garden');
  assert.equal(writes.length, 2);
});

test('updateHotspot moves a blank-label jump without discarding marker metadata', () => {
  const stored = ['date', 'scene-a', '', '', '', 1, 2, 'diamond', 'pink', 'flag', 'photo-a', 'scene-b', 'jump-id', ''];
  let written = null;
  const range = {
    getValues() { return [stored.slice()]; },
    setValues(rows) { written = rows[0].slice(); }
  };
  const sheet = {
    getLastRow() { return 2; },
    getRange() { return range; }
  };
  const context = baseContext({
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        return { getSheetByName() { return sheet; } };
      }
    }
  });
  installMarkerHelpers(context);
  vm.runInContext(getFunctionSource('updateHotspot'), context);

  const result = context.updateHotspot({
    fileId: 'scene-a', label: '', description: '', linkUrl: '', pitch: 33, yaw: 44,
    markerShape: 'diamond', markerColor: 'pink', markerIcon: 'flag',
    photoId: 'photo-a', jumpSceneId: 'scene-b'
  }, 'jump-id');

  assert.equal(result.success, true);
  assert.equal(written[2], '');
  assert.equal(written[5], 33);
  assert.equal(written[6], 44);
  assert.deepEqual(Array.from(written.slice(7, 12)), ['diamond', 'pink', 'flag', 'photo-a', 'scene-b']);
});
