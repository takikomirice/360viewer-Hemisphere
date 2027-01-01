const assert = require('node:assert/strict');
const test = require('node:test');
const { createSheet } = require('./helpers/sheet');
const { createMemberApp } = require('./helpers/member-app');

const infoEn = ['Saved at', 'Image ID', 'Label', 'Description', 'Link URL', 'Pitch', 'Yaw', 'Shape', 'Color', 'Icon', 'Photo ID', 'Jump target ID', 'ID', 'Audio ID'];
const infoJa = ['保存日時', '画像ID', 'ラベル', '説明', 'リンクURL', 'Pitch', 'Yaw', '形状', '色', 'アイコン', '写真ID', 'ジャンプ先ID', 'ID', '音声ID'];
const studentEn = ['No', 'Target scene', 'Label', 'Description', 'Link URL', 'Photo', 'Jump target', 'Status'];
const studentJa = ['No', '対象シーン', 'ラベル', '説明', 'リンクURL', '写真', 'ジャンプ先', '状態'];
const existing = ['date', 'scene', '原文', '=A2', 'https://example.test', 1, 2, 'circle', 'blue', 'info', 'photo', 'jump', 'existing-id', 'audio'];

function writtenCells(sheet) {
  const cells = sheet.__setValueCalls.map(({ row, col }) => [row, col]);
  for (const { row, col, numRows, numCols } of sheet.__setValuesCalls) {
    for (let i = 0; i < numRows; i++) {
      for (let j = 0; j < numCols; j++) cells.push([row + i, col + j]);
    }
  }
  return cells;
}

for (const [lang, headers, studentHeaders, done] of [
  ['ja', infoJa, studentJa, '済'], ['en', infoEn, studentEn, 'done']
]) {
  test(lang + ' info accepts only complete 13/14-column public layouts and preserves existing IDs and formulas', () => {
    const { gas } = createMemberApp();
    for (const width of [10, 11, 12, 13, 14]) {
      const row = existing.slice(0, width);
      if (width >= 13) row[12] = { formula: '="existing-id"', value: 'existing-id' };
      const sheet = createSheet('info', [headers.slice(0, width), row, ['date', 'scene', 'second']]);
      assert.equal(gas.hasReadableInfoSheetSchema_(sheet), width >= 13);
      const result = gas.migrateSheetIfNeeded_(sheet);
      assert.equal(result.warning, undefined);
      assert.deepEqual(sheet.__rows[0], headers);
      assert.deepEqual(sheet.__rows[1].slice(0, width), row);
      assert.equal(result.idsAdded, width >= 13 ? 1 : 2);
      assert.ok(sheet.__rows[2][12]);
      if (width >= 13) assert.equal(writtenCells(sheet).some(([r]) => r === 2), false);
      assert.equal(gas.hasReadableInfoSheetSchema_(sheet), true);
      const writes = writtenCells(sheet);
      gas.ensureInfoSheetSchema_(sheet);
      assert.deepEqual(writtenCells(sheet), writes);
    }
  });

  test(lang + ' 5/9-column migration inserts only the absent fields and keeps coordinates and formulas', () => {
    const { gas } = createMemberApp();
    gas.getAppConfig_ = () => ({ IMAGE_DRIVE_URL: 'https://drive.google.com/file/d/legacyFile123456789/view' });
    for (const indices of [[0, 2, 3, 5, 6], [0, 1, 2, 3, 5, 6, 7, 8, 9]]) {
      const sheet = createSheet('info', [indices.map(i => headers[i]), indices.map(i => existing[i])]);
      assert.equal(gas.migrateSheetIfNeeded_(sheet).idsAdded, 1);
      assert.deepEqual(sheet.__rows[0], headers);
      assert.equal(sheet.__rows[1][1], indices.length === 5 ? 'legacyFile123456789' : 'scene');
      assert.deepEqual(sheet.__rows[1].slice(2, 7), ['原文', '=A2', '', 1, 2]);
      if (indices.length === 9) assert.deepEqual(sheet.__rows[1].slice(7, 10), ['circle', 'blue', 'info']);
    }
  });

  test(lang + ' only missing input headers are written in the sheet language', () => {
    const { gas } = createMemberApp();
    const partial = studentHeaders.slice(0, 7);
    partial[2] = '';
    const sheet = createSheet('シート1', [partial]);
    assert.throws(() => gas.ensureStudentSheetHeaders_(sheet, false));
    assert.equal(gas.ensureStudentSheetHeaders_(sheet, true).repaired, true);
    assert.deepEqual(sheet.__rows[0], studentHeaders);
    assert.deepEqual(writtenCells(sheet), [[1, 3], [1, 8]]);
  });

  test(lang + ' import skips 済 and case-insensitive done, keeps their spelling and formulas and imports near matches once', () => {
    const { gas, parent, state, roster } = createMemberApp();
    state.menu = true;
    const info = createSheet('info', [infoJa, existing]);
    const config = createSheet('config', [
      ['設定項目', '値', '説明'],
      ['IMAGE_DRIVE_URL', 'https://drive.google.com/drive/folders/images1234567890', ''],
      ['STUDENT_SHEET_URL', 'old', '残す説明']
    ]);
    const student = createSheet('シート1', [
      studentHeaders,
      [1, 'Scene', 'already imported', '', '', '', '', { value: '済', formula: '="済"' }],
      [2, 'Scene', '説明A', '', '', 'Photo', '', ''],
      [3, 'Scene', 'already done', '', '', '', '', 'done'],
      [4, 'Missing', 'unresolved', '', '', '', '', { value: 'pending', formula: '=A5' }],
      [5, 'Scene', '説明B', '', '', '', 'Next', ''],
      [6, 'Scene', 'already done', '', '', '', '', 'Done'],
      [7, 'Scene', 'already done', '', '', '', '', 'DONE'],
      [8, 'Scene', 'already done', '', '', '', '', { value: '  DoNe ', formula: '="  DoNe "' }],
      [9, 'Scene', 'already done', '', '', '', '', ' 済 '],
      [10, 'Scene', 'not complete', '', '', '', '', 'undone'],
      [11, 'Scene', 'still pending', '', '', '', '', 'done?']
    ]);
    const getSheet = parent.getSheetByName;
    parent.getSheetByName = name => ({ info, config })[name] || getSheet(name);
    gas.PropertiesService.getScriptProperties().setProperty('STUDENT_SHEET_ID', 'linked1234567890');
    gas.SpreadsheetApp.openById = id => {
      assert.equal(id, 'linked1234567890');
      return { getSheetByName: name => name === 'シート1' ? student : null, getUrl: () => 'official' };
    };
    gas.Session.getScriptTimeZone = () => 'Asia/Tokyo';
    gas.Utilities.formatDate = () => 'date';
    gas.getConfigFromFolder_ = () => ({ images: [
      { name: 'Scene', id: 'scene' }, { name: 'Photo', id: 'photo' }, { name: 'Next', id: 'jump' }
    ] });
    const result = gas.importDataFromStudentSheet_();
    assert.equal(result.success, true, result.error);
    assert.equal(result.count, 4);
    assert.equal(result.skipped, 1);
    assert.deepEqual(writtenCells(student), [[3, 8], [6, 8], [11, 8], [12, 8]]);
    assert.deepEqual(student.__rows.slice(1).map(row => row[7]), [
      { value: '済', formula: '="済"' }, done, 'done', { value: 'pending', formula: '=A5' }, done,
      'Done', 'DONE', { value: '  DoNe ', formula: '="  DoNe "' }, ' 済 ', done, done
    ]);
    assert.deepEqual(info.__rows[1], existing);
    assert.deepEqual(info.__rows.slice(2).map(row => [row[2], row[10], row[11]]),
      [['説明A', 'photo', ''], ['説明B', '', 'jump'], ['not complete', '', ''], ['still pending', '', '']]);
    assert.equal(new Set(info.__rows.slice(1).map(row => row[12])).size, 5);
    assert.ok(writtenCells(info).every(([row]) => row > 2));
    const before = structuredClone(info.__rows);
    info.__setValuesCalls.length = info.__setValueCalls.length = 0;
    student.__setValuesCalls.length = student.__setValueCalls.length = 0;
    const again = gas.importDataFromStudentSheet_();
    assert.equal(again.success, true, again.error);
    assert.equal(again.count, 0);
    assert.equal(again.skipped, 1);
    assert.deepEqual(info.__rows, before);
    assert.deepEqual(writtenCells(info), []);
    assert.deepEqual(writtenCells(student), []);
    assert.deepEqual(roster.writes, []);
    assert.deepEqual(config.__rows[2], ['STUDENT_SHEET_URL', 'official', '残す説明']);
  });

  test(lang + ' input accepts extra columns and repairs only missing managed headers', () => {
    const { gas } = createMemberApp();
    const notes = { formula: '=C2', value: 'original' };
    const sheet = createSheet('シート1', [
      [...studentHeaders.with(7, ''), 'Notes', 'Formula'],
      [1, 'Scene', 'original', '', '', '', '', '', 'memo', notes]
    ]);
    assert.equal(gas.ensureStudentSheetHeaders_(sheet, true).headerLanguage, lang);
    assert.equal(gas.ensureStudentSheetHeaders_(sheet, false).repaired, false);
    assert.deepEqual(sheet.__rows[0], [...studentHeaders, 'Notes', 'Formula']);
    assert.deepEqual(sheet.__rows[1].slice(8), ['memo', notes]);
    assert.deepEqual(writtenCells(sheet), [[1, 8]]);
  });
}

test('info rejects extra columns and managed headers reject unknown, reordered, missing or mixed layouts', () => {
  const { gas } = createMemberApp();
  for (const header of [
    ['保存日時', '画像ID', 'ラベル', '説明', 'Pitch', '形状', 'Yaw', '色', 'アイコン'],
    [...infoEn, 'other'], infoJa.with(3, 'Description'), infoJa.slice(0, 6), Array(14).fill('')
  ]) {
    const sheet = createSheet('info', [header, existing.slice(0, header.length)]);
    const before = structuredClone(sheet.__rows);
    assert.equal(gas.hasReadableInfoSheetSchema_(sheet), false);
    assert.throws(() => gas.ensureInfoSheetSchema_(sheet));
    assert.deepEqual(sheet.__rows, before);
    assert.deepEqual(writtenCells(sheet), []);
  }
  for (const header of [studentJa.with(3, 'Label'), ['No'], [...studentEn.with(5, 'other'), 'memo'],
    [...studentJa.with(1, 'ラベル').with(2, '対象シーン'), 'memo'], [...Array(8).fill(''), 'memo']]) {
    const sheet = createSheet('シート1', [header, [1, 'input']]);
    assert.throws(() => gas.ensureStudentSheetHeaders_(sheet, true));
    assert.deepEqual(writtenCells(sheet), []);
    assert.deepEqual(sheet.__clearContentCalls, []);
  }
});

test('config rewrite and single-key update reject unidentified managed columns even with notes', () => {
  const { gas } = createMemberApp();
  for (const header of [['Value', 'Setting', 'Description'], ['Setting', '値', 'Description'],
    ['設定項目', '値', 'other', 'memo'], ['Value', 'Setting', 'Description', 'memo'], ['', '', '', 'memo']]) {
    const sheet = createSheet('config', [header, ['WEB_APP_URL', '=A1', 'keep']]);
    assert.throws(() => gas.repairConfigSheet_(sheet));
    assert.throws(() => gas.writeConfigRows_(sheet, []));
    assert.throws(() => gas.setConfigValueInSheet_(sheet, 'WEB_APP_URL', 'new'));
    assert.deepEqual(writtenCells(sheet), []);
    assert.deepEqual(sheet.__clearContentCalls, []);
  }
});

for (const header of [['Setting', 'Value', 'Description'], ['設定項目', '値', '説明']]) {
  test(header[0] + ' config leaves notes, formulas and their corresponding keys in place across repairs', () => {
    const { gas } = createMemberApp();
    const rows = [
      [...header, 'Memo', 'Check'],
      ['WEB_APP_URL', 'https://example.test/exec', 'web', 'web note', { formula: '=A2', value: 'WEB_APP_URL' }],
      ['', '', '', 'unassigned'],
      ['CUSTOM', '=B2', 'keep', 'custom note'],
      ['IMAGE_DRIVE_URL', 'folder', 'image', 'folder note'],
      ['', '', 'standalone description', 'description note']
    ];
    const config = createSheet('config', rows);
    gas.repairConfigSheet_(config);
    gas.setConfigValueInSheet_(config, 'STUDENT_SHEET_URL', 'official');
    gas.repairConfigSheet_(config);
    assert.deepEqual(config.__rows.slice(0, rows.length).map(row => row.slice(3)), rows.map(row => row.slice(3)));
    assert.deepEqual(config.__rows.slice(0, 5).map(row => row[0]), [header[0], 'WEB_APP_URL', '', 'CUSTOM', 'IMAGE_DRIVE_URL']);
    assert.equal(config.getRange(4, 2).getFormulas()[0][0], '=B2');
    assert.deepEqual(config.__rows[2], ['', '', '', 'unassigned']);
    assert.deepEqual(config.__rows[5], ['', '', 'standalone description', 'description note']);
    assert.equal(config.getLastRow(), 8);
    assert.equal(config.__rows.find(row => row[0] === 'STUDENT_SHEET_URL')[1], 'official');
    assert.ok(writtenCells(config).every(([, column]) => column <= 3));
    assert.ok(config.__clearContentCalls.every(call => call.col + call.numCols - 1 <= 3));
  });
}

test('config cannot replace formulas with cached values if a formula read fails', () => {
  const { gas } = createMemberApp();
  const sheet = createSheet('config', [['設定項目', '値', '説明'], ['WEB_APP_URL', '=A1', 'keep']]);
  const getRange = sheet.getRange;
  sheet.getRange = (...args) => {
    const range = getRange(...args);
    if (args[0] === 2) range.getFormulas = () => { throw Error('failed to read formulas'); };
    return range;
  };
  assert.throws(() => gas.repairConfigSheet_(sheet), /failed to read formulas/);
  assert.deepEqual(writtenCells(sheet), []);
  assert.deepEqual(sheet.__clearContentCalls, []);
});

test('duplicates and retired folder URLs do not reassign notes, even on folder rollback', () => {
  const { gas } = createMemberApp();
  const config = createSheet('config', [
    ['Setting', 'Value', 'Description', 'Notes'],
    ['HOTSPOT_PHOTO_FOLDER_URL', 'https://drive.google.com/drive/folders/photos', 'legacy', 'photos'],
    ['WEB_APP_URL', '', '', 'duplicate'],
    ['WEB_APP_URL', 'https://example.test/exec', 'service', 'web'],
    ['CUSTOM', 'keep', 'keep', 'custom']
  ]);
  const saved = gas.captureHotspotFolderConfigState_(config);
  const synced = gas.syncHotspotFolderUrlConfig_('root', config, {
    photoFolder: { getId: () => 'photos' }, audioFolder: { getId: () => 'audio' }
  });
  assert.equal(synced.success, true);
  assert.deepEqual(config.__rows.slice(1, 3), [['', '', '', 'photos'], ['', '', '', 'duplicate']]);
  gas.restoreHotspotFolderConfigState_(config, saved);
  assert.equal(gas.hotspotFolderConfigStateMatches_(config, saved), true);
  assert.deepEqual(config.__rows[1], ['HOTSPOT_PHOTO_FOLDER_URL', 'https://drive.google.com/drive/folders/photos', 'legacy', 'photos']);
  assert.deepEqual(config.__rows[3], ['WEB_APP_URL', 'https://example.test/exec', 'service', 'web']);
  assert.deepEqual(config.__rows[4], ['CUSTOM', 'keep', 'keep', 'custom']);
  assert.ok(writtenCells(config).every(([, column]) => column <= 3));
  config.getRange(2, 1).setValue('NEW_KEY');
  const before = structuredClone(config.__rows);
  assert.throws(() => gas.restoreHotspotFolderConfigState_(config, saved));
  assert.deepEqual(config.__rows, before);
});

test('an empty result from a header formula is not a missing cell', () => {
  const { gas } = createMemberApp();
  const blank = { value: '', formula: '=""' };
  for (const [name, header, repair] of [
    ['config', ['Setting', 'Value', blank], sheet => gas.repairConfigSheet_(sheet)],
    ['info', infoJa.with(2, blank), sheet => gas.ensureInfoSheetSchema_(sheet)],
    ['シート1', studentEn.with(3, blank), sheet => gas.ensureStudentSheetHeaders_(sheet, true)]
  ]) {
    const sheet = createSheet(name, [header]);
    assert.throws(() => repair(sheet));
    assert.deepEqual(sheet.__rows, [header]);
    assert.deepEqual(writtenCells(sheet), []);
  }
});

test('config rewrite preserves literal text beginning with an equals sign as text', () => {
  const { gas } = createMemberApp();
  const config = createSheet('config', [
    ['Setting', 'Value', 'Description'],
    ['CUSTOM', "'=A1", "'=B2"]
  ]);
  gas.repairConfigSheet_(config);
  assert.deepEqual(config.getRange(6, 2, 1, 2).getValues(), [['=A1', '=B2']]);
  assert.deepEqual(config.getRange(6, 2, 1, 2).getFormulas(), [['', '']]);
});

test('two-column config keeps its own language when adding descriptions and syncing managed URLs', () => {
  const { gas } = createMemberApp();
  for (const [header, description] of [
    [['設定項目', '値'], '説明'], [['Setting', 'Value'], 'Description']
  ]) {
    const sheet = createSheet('config', [header, ['WEB_APP_URL', '=A2'], ['OTHER', '=B2']]);
    gas.repairConfigSheet_(sheet);
    assert.deepEqual(sheet.__rows[0], [...header, description]);
    assert.equal(sheet.__rows[4][1].formula, '=A2');
    assert.equal(sheet.__rows[5][1].formula, '=B2');
    for (const row of sheet.__rows.slice(1, 5)) {
      assert.match(row[2], description === '説明' ? /[ぁ-ん]/ : /^[ -~]+$/);
    }
    const before = structuredClone(sheet.__rows);
    gas.repairConfigSheet_(sheet);
    assert.deepEqual(sheet.__rows, before);
  }
});
