// ============================================================
//  Spreadsheet menu (onOpen trigger)
// ============================================================

const MENU_LANGUAGE_KEY = 'hemisphere.language';
const MENU_NAME = 'Hemisphere';

function menuLanguage_() {
  try {
    return PropertiesService.getUserProperties().getProperty(MENU_LANGUAGE_KEY) === 'ja' ? 'ja' : 'en';
  } catch (_) {
    return 'en';
  }
}

function menuTranslator_(messages = getMessages_('server', menuLanguage_())) {
  return (id, params) => formatI18nMessage_(messages[id], params);
}

function onOpen() {
  buildMenu_(menuLanguage_(), getI18nBundle_('server'));
}

function buildMenu_(language, { en, pack }) {
  const japanese = pack && language === 'ja';
  const t = menuTranslator_(japanese ? pack.messages : en);
  const menu = SpreadsheetApp.getUi().createMenu(MENU_NAME)
    .addItem(t('server.setup'), 'setupSheets')
    .addSeparator()
    .addItem(t('server.inspect'), 'inspectMemberMigration_')
    .addItem(t('server.migrate'), 'migrateMembers_')
    .addSeparator()
    .addItem(t('server.createSheet'), 'createStudentSheetFromMenu')
    .addItem(t('server.updateLists'), 'updateStudentSheetDropdownsFromMenu')
    .addItem(t('server.import'), 'bulkImportStudentSheetFromMenu');
  if (pack) {
    menu.addSeparator().addItem(t('server.language', { language: japanese ? 'English' : pack.label }),
      japanese ? 'useEnglishMenu_' : 'useJapaneseMenu_');
  }
  menu.addToUi();
}

function useEnglishMenu_() { setMenuLanguage_('en'); }
function useJapaneseMenu_() { setMenuLanguage_('ja'); }

function setMenuLanguage_(language) {
  const bundle = getI18nBundle_('server');
  if (!bundle.pack) return buildMenu_('en', bundle);
  const ui = SpreadsheetApp.getUi();
  try {
    PropertiesService.getUserProperties().setProperty(MENU_LANGUAGE_KEY, language);
  } catch (_) {
    const t = menuTranslator_(menuLanguage_() === 'ja' ? bundle.pack.messages : bundle.en);
    ui.alert(MENU_NAME, t('server.languageFailed'), ui.ButtonSet.OK);
    return;
  }
  buildMenu_(language, bundle);
}

// Only known denial codes can cross the menu boundary. Never display service exceptions.
function menuErrorCode_(error) {
  const code = error && error.message;
  return ['OWNER_ONLY', 'IDENTITY_UNAVAILABLE', 'EDIT_FORBIDDEN', 'ACCOUNT_CHANGED',
    'ACCESS_CHECK_FAILED', 'ROSTER_CHANGED', 'MIGRATION_REQUIRED'].includes(code) ? code : '';
}

function installerFailure_(error, t, fallback) {
  const code = menuErrorCode_(error);
  if (!code) return new Error(t(fallback));
  const id = code === 'MIGRATION_REQUIRED' ? 'server.migrationRequired'
    : code === 'ROSTER_CHANGED' ? 'server.checkRoster' : 'server.installerOnly';
  return new Error(code + ': ' + t(id));
}

// ============================================================
//  Create initial setup sheets
// ============================================================

/**
 * Migrate legacy NORTH_<DriveFileID> rows from config to scenes.
 * Remove a source row only after confirming the same value in scenes. Keep invalid values and conflicts with manual settings.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} configSheet
 * @param {GoogleAppsScript.Spreadsheet.Sheet} scenesSheet
 * @param {Array<Object>=} configRowsSnapshot
 * @returns {{ migrated:number, warnings:Array<string>, duplicateFileIds:Array<string> }}
 */
function migrateLegacyNorthOffsets_(configSheet, scenesSheet, configRowsSnapshot) {
  const configRows = configRowsSnapshot || readConfigRows_(configSheet);
  const candidates = [];
  const warnings = [];
  const before = readSceneRows_(scenesSheet);

  configRows.forEach(function(row) {
    if (row.key.indexOf('NORTH_') !== 0) return;
    const fileId = row.key.slice('NORTH_'.length).trim();
    const rawValue = String(row.value == null ? '' : row.value).trim();
    if (!fileId) {
      warnings.push('server.northMissing');
      return;
    }

    const isNone = rawValue.toUpperCase() === 'NONE';
    const number = isNone ? null : toFiniteNumber_(rawValue);
    if (!isNone && number == null) {
      warnings.push('server.northInvalid');
      return;
    }

    const existing = before.byFileId[fileId];
    if (existing && existing.northOffsetSource === 'manual') {
      const sameManualValue = isNone
        ? existing.northOffset == null
        : existing.northOffset === number;
      if (!sameManualValue) {
        warnings.push('server.northManual');
        return;
      }
    }

    candidates.push({
      rowNumber: row.rowNumber,
      fileId: fileId,
      isNone: isNone,
      number: number
    });
  });

  if (candidates.length > 0) {
    upsertScenes_(candidates.map(function(candidate) {
      return {
        fileId: candidate.fileId,
        northOffset: candidate.number,
        northOffsetSource: candidate.isNone ? 'none' : 'xmp'
      };
    }), scenesSheet, before);
  }

  const verifiedRows = [];
  const after = readSceneRows_(scenesSheet);
  candidates.forEach(function(candidate) {
    const scene = after.byFileId[candidate.fileId];
    const verified = !!scene && (candidate.isNone
      ? scene.northOffset == null && scene.northOffsetSource === 'none'
      : scene.northOffset === candidate.number &&
        (scene.northOffsetSource === 'xmp' || scene.northOffsetSource === 'manual'));
    if (verified) {
      verifiedRows.push(candidate.rowNumber);
    } else {
      warnings.push('server.northUnverified');
    }
  });

  if (verifiedRows.length > 0) {
    const keepRows = configRows
      .filter(function(row) { return verifiedRows.indexOf(row.rowNumber) === -1; })
      .map(function(row) { return row.cells.slice(0, CONFIG_HEADERS.length); });
    writeConfigRows_(configSheet, keepRows);
  }

  return {
    migrated: verifiedRows.length,
    warnings: warnings,
    duplicateFileIds: after.duplicateFileIds
  };
}

/** When resuming a new installation, ignore imported legacy settings for repairs and folder moves. */
function checkNewTour_(ss) {
  const { config, rows, keys, props } = legacySettings_(ss);
  const hasReferences = Object.keys(props.getProperties()).some(name => /^(WEB_APP_URL|STUDENT_SHEET_ID|HOTSPOT_.*)$/.test(name));
  const configured = config && readConfigRows_(config).some(row => row.cells[1] !== '');
  const hasData = [INFO_SHEET_NAME, SCENES_SHEET_NAME].some(name => {
    const sheet = ss.getSheetByName(name);
    return sheet && sheet.getLastRow() > 1;
  });
  if (rows.length || keys.length || hasReferences || configured || hasData) {
    throw new Error('MIGRATION_REQUIRED');
  }
  if (pendingMemberIssues_(ss).length) throw new Error('ROSTER_CHANGED');
}

/** Set up a new parent or repair a migrated one. Use the migration menu for legacy upgrades. */
function setupSheets() {
  const t = menuTranslator_();
  try {
    const { binding } = verifyInstaller_();
    const updating = binding.mode === 'members';
    if (!updating && binding.source !== 'new') {
      throw new Error('MIGRATION_REQUIRED');
    }
    // Only for initial registration does bindInstaller_ acquire its own lock.
    if (binding.mode === 'unbound') bindInstaller_();

    const ui = SpreadsheetApp.getUi();
    const msgs = [];
    const lock = acquireLock_();
    try {
      const { ss, binding: current } = verifyInstaller_();
      if (installerRecord_(current) !== installerRecord_(binding) || updating !== (current.mode === 'members')) {
        throw new Error('IDENTITY_UNAVAILABLE');
      }
      let configSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
      if (configSheet) configSheetFormat_(configSheet); // Verify column order before removing legacy keys as well.
      if (updating) {
        // During updates, leave missing access records alone and keep the original installer registration.
        readMemberRoster_(ss);
        readHotspotOwners_(ss);
        removeLegacySettings_(ss);
      } else {
        checkNewTour_(ss);
        prepareInstaller_('new');
      }

      // ---- config sheet ----
      const configExisted = !!configSheet;
      let configRepair;
      if (!configSheet) {
        configSheet = ss.insertSheet(CONFIG_SHEET_NAME);
        configRepair = initializeConfigSheet_(configSheet);
      } else {
        configRepair = repairConfigSheet_(configSheet);
      }
      msgs.push(t(configExisted ? 'server.configRepaired' : 'server.configCreated'));
      if (configRepair.removedDuplicateKeys.length > 0) {
        msgs.push(t('server.configDuplicates', { keys: configRepair.removedDuplicateKeys.join(', ') }));
      }
      const hasOfficialHotspotFolder = !!(
        getOfficialHotspotFolderId_() ||
        getOfficialHotspotPhotoFolderId_() ||
        getOfficialHotspotAudioFolderId_() ||
        String(PropertiesService.getScriptProperties().getProperty(HOTSPOT_FOLDER_MIGRATION_STATE_KEY) || '').trim()
      );
      if (hasOfficialHotspotFolder) {
        try {
          const hotspotStructure = getHotspotFolderStructure_(true, configSheet);
          msgs.push(t('server.foldersChecked'));
          if (hotspotStructure.warnings && hotspotStructure.warnings.length) msgs.push(t('server.foldersKept'));
        } catch (_) {
          msgs.push(t('server.foldersFailed'));
        }
      } else {
        const emptyFolderSync = syncHotspotFolderUrlConfig_('', configSheet, null);
        if (!emptyFolderSync.success) msgs.push(t('server.folderSyncFailed'));
      }
      const configRows = readConfigRows_(configSheet);

      const studentReferenceRepair = repairStudentSheetUrlConfigFromProperty_(configSheet, configRows);
      if (studentReferenceRepair.repaired) {
        msgs.push(t('server.studentRepaired'));
      } else if (studentReferenceRepair.warning) {
        msgs.push(t('server.studentSkipped'));
      }

      // ---- info sheet ----
      let infoSheet = ss.getSheetByName(INFO_SHEET_NAME);
      if (!infoSheet) {
        infoSheet = ss.insertSheet(INFO_SHEET_NAME);
        applyInfoSheetSchema_(infoSheet);
        msgs.push(t('server.infoCreated'));
      } else {
        const infoMigration = migrateSheetIfNeeded_(infoSheet);
        msgs.push(t(infoMigration.warning ? 'server.infoSkipped' : 'server.infoChecked'));
      }

      // ---- scenes sheet and NORTH migration ----
      const scenesExisted = !!ss.getSheetByName(SCENES_SHEET_NAME);
      const scenesSheet = getOrCreateScenesSheet_();
      msgs.push(t(scenesExisted ? 'server.scenesChecked' : 'server.scenesCreated'));
      const scenesDataRepair = repairScenesDataRows_(scenesSheet, t);
      if (scenesDataRepair.moved > 0) {
        msgs.push(t('server.scenesMoved', { count: scenesDataRepair.moved }));
      } else if (scenesDataRepair.clearedRows > 0) {
        msgs.push(t('server.scenesCleared'));
      }
      msgs.push(...scenesDataRepair.warnings);
      const northMigration = migrateLegacyNorthOffsets_(configSheet, scenesSheet, configRows);
      if (northMigration.migrated > 0) {
        msgs.push(t('server.northMoved', { count: northMigration.migrated }));
      }
      for (const id of new Set(northMigration.warnings)) msgs.push(t(id));

      if (updating) {
        SpreadsheetApp.flush();
      } else {
        initializeMemberSheets_(ss, 'new');
      }
    } finally {
      lock.releaseLock();
    }

    // Release the LockService lock before displaying the UI.
    ui.alert(t('server.setupComplete'), msgs.join('\n') + '\n\n' + t('server.setupNext'), ui.ButtonSet.OK);
  } catch (error) {
    throw installerFailure_(error, t, 'server.setupFailed');
  }
}
