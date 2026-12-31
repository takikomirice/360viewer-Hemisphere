// 旧版からの切替は非公開の親メニューだけで実行する。既存の作品には所有者を推定しない。
const MIGRATION_OWNER_COLUMNS = ['hotspotId', 'memberId', 'groupIdAtCreation'];

function legacySettings_(ss) {
  const names = ['EDIT_KEY', 'EDIT_URL'];
  const config = ss.getSheetByName(CONFIG_SHEET_NAME);
  const rows = [];
  const lastRow = config && config.getLastRow();
  if (lastRow) {
    // ヘッダーがない旧シートの先頭や重複行も対象。値・説明・他の数式は読み直して転記しない。
    const range = config.getRange(1, 1, lastRow, 1);
    range.getValues().forEach(function(row, i) {
      if (names.includes(String(row[0]).trim())) rows.push(i + 1);
    });
  }
  const props = PropertiesService.getScriptProperties();
  const keys = names.filter(name => props.getProperty(name) !== null);
  return { config, rows, props, keys };
}

function removeLegacySettings_(ss) {
  const { config, rows, props, keys } = legacySettings_(ss);
  rows.forEach(row => config.getRange(row, 1, 1, CONFIG_HEADERS.length).clearContent());
  keys.forEach(key => props.deleteProperty(key));
}

function checkOwnerSheet_(ss) {
  const sheet = ss.getSheetByName('hotspotOwners');
  if (!sheet || sheet.getLastColumn() !== MIGRATION_OWNER_COLUMNS.length) throw new Error('ROSTER_CHANGED');
  const range = sheet.getRange(1, 1, 1, MIGRATION_OWNER_COLUMNS.length);
  const header = range.getValues()[0];
  if (range.getFormulas()[0].some(Boolean) || !MIGRATION_OWNER_COLUMNS.every((name, i) => header[i] === name)) {
    throw new Error('ROSTER_CHANGED');
  }
}

// 切替前には登録・作品への権限付与が起こり得ない。途中に持ち込まれた行は上書きも採用もしない。
function pendingMemberIssues_(ss, requireHeaders) {
  const issues = [];
  for (const name of ['members', 'groups', 'hotspotOwners']) {
    const sheet = ss.getSheetByName(name);
    const count = sheet && sheet.getLastRow();
    if (!count && !requireHeaders) continue;
    try {
      if (count !== 1) throw new Error('ROSTER_CHANGED');
      if (name === 'hotspotOwners') checkOwnerSheet_(ss);
      else readRosterRows_(ss, name);
    } catch (e) {
      issues.push(name + ' の見出しまたは登録行を確認してください。');
    }
  }
  return issues;
}

/** ロック内で準備を済ませた親だけを扱う。切替は実際に保存された内容の再検査後、最後に行う。 */
function initializeMemberSheets_(ss, source) {
  createMemberRoster_(ss);
  const owners = ss.getSheetByName('hotspotOwners') || ss.insertSheet('hotspotOwners');
  if (!owners.getLastRow()) {
    owners.getRange(1, 1, 1, MIGRATION_OWNER_COLUMNS.length).setValues([MIGRATION_OWNER_COLUMNS]);
  }
  if (source === 'legacy') removeLegacySettings_(ss);
  SpreadsheetApp.flush();

  const { rows, keys } = legacySettings_(ss);
  if (rows.length || keys.length) throw new Error('旧編集設定が残っています。移行前の点検を実行してください。');
  if (pendingMemberIssues_(ss, true).length) throw new Error('ROSTER_CHANGED');
  activateInstaller_(source);
}

function migrationSummary_(ss, source, mode) {
  const { rows, keys } = legacySettings_(ss);
  const issues = [];
  if (mode === 'members') issues.push('移行済みです。');
  else if (source !== 'legacy') issues.push('新規設置には「初期設定・更新」を使ってください。');
  else issues.push(...pendingMemberIssues_(ss));

  const info = ss.getSheetByName(INFO_SHEET_NAME);
  const scenes = ss.getSheetByName(SCENES_SHEET_NAME);
  if (info && info.getLastRow() && !hasReadableInfoSheetSchema_(info)) {
    issues.push('info の見出しを確認してください。');
  }
  const lastScene = scenes && scenes.getLastRow();
  const sceneCount = lastScene > 1
    ? scenes.getRange(2, 1, lastScene - 1, 1).getValues().filter(row => String(row[0]).trim()).length
    : 0;
  return {
    scenes: sceneCount, hotspots: info ? Math.max(0, info.getLastRow() - 1) : 0,
    configKeys: rows.length, propertyKeys: keys.length, issues
  };
}

function migrationMessage_(summary) {
  return [
    'シーン ' + summary.scenes + ' 件、スポット ' + summary.hotspots + ' 行',
    '旧編集設定は config ' + summary.configKeys + ' 行、Script Properties ' + summary.propertyKeys + ' 件'
  ].concat(summary.issues).join('\n');
}

/** 読取専用。シート、メール、設置記録、キーの値は返さない。 */
function inspectMemberMigration_() {
  const { ss, source, mode } = inspectInstaller_();
  const summary = migrationSummary_(ss, source, mode);
  const ui = SpreadsheetApp.getUi();
  const title = ['binding', 'migrating'].includes(mode) ? '移行前の点検（準備中）' : '移行前の点検';
  ui.alert(title, migrationMessage_(summary), ui.ButtonSet.OK);
  return summary;
}

/** UIでの明示確認は毎回ロックの前。中断後も同じ親・スクリプト・設置者だけが再開できる。 */
function migrateMembers_() {
  const { ss, binding } = verifyInstaller_();
  const summary = migrationSummary_(ss, binding.source, binding.mode);
  if (summary.issues.length) throw new Error(summary.issues.join('\n'));
  const ui = SpreadsheetApp.getUi();
  const answer = ui.alert('既存ツアーを移行・再開', migrationMessage_(summary) + '\n\n' +
    '親シート・配布版・共有範囲を確認し、非公開のバックアップを取りましたか？\n' +
    'すべての旧デプロイを停止または更新し、旧URL・旧トークンの両方で保存できないことを確認しましたか？\n' +
    'すべて確認した場合のみ「はい」を選んでください。旧編集設定を削除します。', ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;

  const lock = acquireLock_();
  try {
    const current = verifyInstaller_();
    if (installerRecord_(current.binding) !== installerRecord_(binding) || current.binding.mode !== binding.mode) {
      throw new Error('IDENTITY_UNAVAILABLE');
    }
    const checked = migrationSummary_(current.ss, current.binding.source, current.binding.mode);
    if (JSON.stringify(checked) !== JSON.stringify(summary)) throw new Error('移行前の点検をやり直してください。');
    initializeMemberSheets_(prepareInstaller_('legacy'), 'legacy');
  } finally {
    lock.releaseLock();
  }
  ui.alert('移行完了', '旧編集設定を削除し、設置者だけが編集できる状態にしました。', ui.ButtonSet.OK);
}
