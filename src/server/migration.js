// Migrate legacy tours only from the private parent menu. Leave ownership of existing work unspecified.
function legacySettings_(ss) {
  const names = ['EDIT_KEY', 'EDIT_URL'];
  const config = ss.getSheetByName(CONFIG_SHEET_NAME);
  const rows = [];
  const lastRow = config && config.getLastRow();
  if (lastRow) {
    // Include the first row of legacy sheets without headers and any duplicate rows. Avoid copying values, descriptions or other formulas back.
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

// Registration and grants on existing work are impossible before migration. Leave unexpected rows untouched and ignore them.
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

/** Process only a parent prepared under the lock. Switch over last, after rechecking the persisted data. */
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

/** Read-only check. Omit sheets, email addresses, installation records and key values from the result. */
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

/** Always request explicit UI confirmation before locking. Only the same parent, script and installer can resume. */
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
