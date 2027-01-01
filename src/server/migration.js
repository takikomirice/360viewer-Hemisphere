// 旧版からの切替は非公開の親メニューだけで実行する。既存の作品には所有者を推定しない。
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

// 切替前には登録・作品への権限付与が起こり得ない。途中に持ち込まれた行は上書きも採用もしない。
function pendingMemberIssues_(ss, requireHeaders) {
  const issues = [];
  for (const name of ['members', 'groups', 'hotspotOwners']) {
    const sheet = ss.getSheetByName(name);
    const count = sheet && sheet.getLastRow();
    if (!count && !requireHeaders) continue;
    try {
      if (count !== 1) throw new Error('ROSTER_CHANGED');
      if (name === 'hotspotOwners') readHotspotOwners_(ss);
      else readRosterRows_(ss, name);
    } catch (e) {
      issues.push(name);
    }
  }
  return issues;
}

/** ロック内で準備を済ませた親だけを扱う。切替は実際に保存された内容の再検査後、最後に行う。 */
function initializeMemberSheets_(ss, source) {
  createMemberRoster_(ss);
  const owners = ss.getSheetByName('hotspotOwners') || ss.insertSheet('hotspotOwners');
  if (!owners.getLastRow()) {
    owners.getRange(1, 1, 1, HOTSPOT_OWNER_HEADERS.length).setValues([HOTSPOT_OWNER_HEADERS]);
  }
  if (source === 'legacy') removeLegacySettings_(ss);
  SpreadsheetApp.flush();

  const { rows, keys } = legacySettings_(ss);
  if (rows.length || keys.length) throw new Error('MIGRATION_REQUIRED');
  if (pendingMemberIssues_(ss, true).length) throw new Error('ROSTER_CHANGED');
  activateInstaller_(source);
}

function migrationSummary_(ss, source, mode) {
  const { rows, keys } = legacySettings_(ss);
  const issues = [];
  if (mode === 'members') issues.push('server.alreadyMigrated');
  else if (source !== 'legacy') issues.push('server.newTour');
  else issues.push(...pendingMemberIssues_(ss));

  const info = ss.getSheetByName(INFO_SHEET_NAME);
  const scenes = ss.getSheetByName(SCENES_SHEET_NAME);
  if (info && info.getLastRow() && !hasReadableInfoSheetSchema_(info)) {
    issues.push('info');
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

// Summary comparisons under lock use only counts, sheet names and stable issue IDs.
function migrationMessage_(summary, t) {
  const issues = summary.issues.map(issue => issue.startsWith('server.')
    ? t(issue) : t('server.migrationSheet', { sheet: issue }));
  return [t('server.migrationSummary', summary), ...issues].join('\n');
}

/** 読取専用。シート、メール、設置記録、キーの値は返さない。 */
function inspectMemberMigration_() {
  const t = menuTranslator_();
  try {
    const { ss, source, mode } = inspectInstaller_();
    const summary = migrationSummary_(ss, source, mode);
    const ui = SpreadsheetApp.getUi();
    const title = ['binding', 'migrating'].includes(mode) ? 'server.inspectionPending' : 'server.inspection';
    ui.alert(t(title), migrationMessage_(summary, t), ui.ButtonSet.OK);
    return summary;
  } catch (error) {
    throw installerFailure_(error, t, 'server.migrationFailed');
  }
}

/** UIでの明示確認は毎回ロックの前。中断後も同じ親・スクリプト・設置者だけが再開できる。 */
function migrateMembers_() {
  const t = menuTranslator_();
  let summary;
  try {
    const { ss, binding } = verifyInstaller_();
    summary = migrationSummary_(ss, binding.source, binding.mode);
    if (summary.issues.length) throw new Error('EDIT_FORBIDDEN');
    const ui = SpreadsheetApp.getUi();
    const answer = ui.alert(t('server.migrate'), migrationMessage_(summary, t) + '\n\n' +
      t('server.migrationConfirm'), ui.ButtonSet.YES_NO);
    if (answer !== ui.Button.YES) return;

    const lock = acquireLock_();
    try {
      const current = verifyInstaller_();
      if (installerRecord_(current.binding) !== installerRecord_(binding) || current.binding.mode !== binding.mode) {
        throw new Error('IDENTITY_UNAVAILABLE');
      }
      const checked = migrationSummary_(current.ss, current.binding.source, current.binding.mode);
      if (JSON.stringify(checked) !== JSON.stringify(summary)) throw new Error('MIGRATION_REQUIRED');
      initializeMemberSheets_(prepareInstaller_('legacy'), 'legacy');
    } finally {
      lock.releaseLock();
    }
    ui.alert(t('server.migrationComplete'), t('server.migrationResult'), ui.ButtonSet.OK);
  } catch (error) {
    if (summary && summary.issues.length) throw new Error('EDIT_FORBIDDEN: ' + migrationMessage_(summary, t));
    throw installerFailure_(error, t, 'server.migrationFailed');
  }
}
