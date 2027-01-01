// ============================================================
//  スプレッドシートメニュー（onOpen トリガー）
// ============================================================

/**
 * スプレッドシートを開いたときにカスタムメニューを追加する。
 */
function onOpen() {
  const ui = SpreadsheetApp.getUi();
  ui.createMenu('設定')
    .addItem('初期設定・更新', 'setupSheets')
    .addSeparator()
    .addItem('移行前の点検（読取のみ）', 'inspectMemberMigration_')
    .addItem('既存ツアーを移行・再開', 'migrateMembers_')
    .addSeparator()
    .addItem('一括入力用スプシを作成', 'createStudentSheetFromMenu')
    .addItem('一括入力用スプシを更新', 'updateStudentSheetDropdownsFromMenu')
    .addItem('一括入力データを取り込む', 'bulkImportStudentSheetFromMenu')
    .addToUi();
}

// ============================================================
//  初期設定シート生成
// ============================================================

/**
 * configの旧 NORTH_<DriveファイルID> 行をscenesへ移行する。
 * scenes側の同値確認後だけ元行を削除し、不正値・manual衝突は保持する。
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
      warnings.push(row.key + ': DriveファイルIDが空のため移行しませんでした。');
      return;
    }

    const isNone = rawValue.toUpperCase() === 'NONE';
    const number = isNone ? null : toFiniteNumber_(rawValue);
    if (!isNone && number == null) {
      warnings.push(row.key + ': 値「' + rawValue + '」が不正なためconfigに残しました。');
      return;
    }

    const existing = before.byFileId[fileId];
    if (existing && existing.northOffsetSource === 'manual') {
      const sameManualValue = isNone
        ? existing.northOffset == null
        : existing.northOffset === number;
      if (!sameManualValue) {
        warnings.push(row.key + ': scenesのmanual値を保護するためconfigに残しました。');
        return;
      }
    }

    candidates.push({
      rowNumber: row.rowNumber,
      key: row.key,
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
      warnings.push(candidate.key + ': scenes側の保存結果を確認できないためconfigに残しました。');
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

/** 新規設置の再開時に、持ち込まれた旧設定で補修やフォルダ移動を実行しない。 */
function checkNewTour_(ss) {
  const { config, rows, keys, props } = legacySettings_(ss);
  const hasReferences = Object.keys(props.getProperties()).some(name => /^(WEB_APP_URL|STUDENT_SHEET_ID|HOTSPOT_.*)$/.test(name));
  const configured = config && readConfigRows_(config).some(row => row.cells[1] !== '');
  const hasData = [INFO_SHEET_NAME, SCENES_SHEET_NAME].some(name => {
    const sheet = ss.getSheetByName(name);
    return sheet && sheet.getLastRow() > 1;
  });
  if (rows.length || keys.length || hasReferences || configured || hasData) {
    throw new Error('MIGRATION_REQUIRED: 新規設置中に既存データを検出しました。親シートとバックアップを確認してください。');
  }
  if (pendingMemberIssues_(ss).length) throw new Error('ROSTER_CHANGED');
}

/** 新規設置または移行済みの親シートの補修。旧版からの切替は移行メニューだけで行う。 */
function setupSheets() {
  const { binding } = verifyInstaller_();
  const updating = binding.mode === 'members';
  if (!updating && binding.source !== 'new') {
    throw new Error('MIGRATION_REQUIRED: 設定メニューから「移行前の点検（読取のみ）」を実行してください。');
  }
  // 初回の登録だけは bindInstaller_ 自身がロックを取得する。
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
    if (configSheet) configSheetFormat_(configSheet); // 旧キーの削除も列順の確認後に限る。
    if (updating) {
      // 更新では欠落した権限情報を空で作り直したり、設置者を再登録したりしない。
      readMemberRoster_(ss);
      readHotspotOwners_(ss);
      removeLegacySettings_(ss);
    } else {
      checkNewTour_(ss);
      prepareInstaller_('new');
    }

    // ---- config シート ----
    const configExisted = !!configSheet;
    let configRepair;
    if (!configSheet) {
      configSheet = ss.insertSheet(CONFIG_SHEET_NAME);
      configRepair = initializeConfigSheet_(configSheet);
    } else {
      configRepair = repairConfigSheet_(configSheet);
    }
    msgs.push(configExisted
      ? '✅ 「config」シートの既存値を保持して不足項目と順序を補修しました。'
      : '✅ 「config」シートを作成しました。');
    if (configRepair.removedDuplicateKeys.length > 0) {
      msgs.push('⚠️ configの重複基本項目を1行へ統合しました: ' + configRepair.removedDuplicateKeys.join(', '));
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
        msgs.push('✅ Hemisphere Hotspot/photos/audioの構成を検証・補修し、configのHOTSPOT_FOLDER_URLを同期しました。');
        (hotspotStructure.warnings || []).forEach(function(warning) { msgs.push('⚠️ ' + warning); });
      } catch (hotspotFolderError) {
        msgs.push('⚠️ Hotspot添付フォルダ構成を安全に検証・移行できませんでした。既存データは置き換えていません。');
        console.error(
          'setupSheets Hotspotフォルダ検証・移行エラー:',
          hotspotFolderError && hotspotFolderError.message ? hotspotFolderError.message : hotspotFolderError
        );
      }
    } else {
      const emptyFolderSync = syncHotspotFolderUrlConfig_('', configSheet, null);
      if (!emptyFolderSync.success) msgs.push('⚠️ ' + emptyFolderSync.warning);
    }
    const configRows = readConfigRows_(configSheet);

    const studentReferenceRepair = repairStudentSheetUrlConfigFromProperty_(configSheet, configRows);
    if (studentReferenceRepair.repaired) {
      msgs.push('✅ 正式なSTUDENT_SHEET_IDからconfigのSTUDENT_SHEET_URLを修復しました。');
    } else if (studentReferenceRepair.warning) {
      msgs.push('⚠️ STUDENT_SHEET_URLの修復をスキップしました: ' + studentReferenceRepair.warning);
    }

    // ---- info シート ----
    let infoSheet = ss.getSheetByName(INFO_SHEET_NAME);
    if (!infoSheet) {
      infoSheet = ss.insertSheet(INFO_SHEET_NAME);
      applyInfoSheetSchema_(infoSheet);
      msgs.push('✅ 「info」シートを作成しました。');
    } else {
      const infoMigration = migrateSheetIfNeeded_(infoSheet);
      if (infoMigration.warning) {
        msgs.push('⚠️ ' + infoMigration.warning + ' 既存データは変更していません。');
      } else {
        msgs.push('✅ 「info」シートの既存行を保持してスキーマを確認・補修しました。');
      }
    }

    // ---- scenes シートとNORTH移行 ----
    const scenesExisted = !!ss.getSheetByName(SCENES_SHEET_NAME);
    const scenesSheet = getOrCreateScenesSheet_();
    msgs.push(scenesExisted
      ? '✅ 「scenes」シートの不足ヘッダーを補修しました。'
      : '✅ 「scenes」シートを作成しました。');
    const scenesDataRepair = repairScenesDataRows_(scenesSheet);
    if (scenesDataRepair.moved > 0) {
      msgs.push('✅ scenesの実データ行を順序どおり上へ' + scenesDataRepair.moved + '件詰め直しました。');
    } else if (scenesDataRepair.clearedRows > 0) {
      msgs.push('✅ scenesの空行に残っていた未チェックFALSE値を安全に消去しました。');
    }
    scenesDataRepair.warnings.forEach(function(warning) { msgs.push('⚠️ ' + warning); });
    const northMigration = migrateLegacyNorthOffsets_(configSheet, scenesSheet, configRows);
    if (northMigration.migrated > 0) {
      msgs.push('✅ configのNORTH_行をscenesへ' + northMigration.migrated + '件移行しました。');
    }
    northMigration.warnings.forEach(function(warning) { msgs.push('⚠️ ' + warning); });
    if (northMigration.duplicateFileIds.length > 0) {
      msgs.push('⚠️ scenesに重複ファイルIDがあります（自動削除していません）: ' + northMigration.duplicateFileIds.join(', '));
    }

    if (updating) {
      SpreadsheetApp.flush();
    } else {
      initializeMemberSheets_(ss, 'new');
    }
  } finally {
    lock.releaseLock();
  }

  // UI表示中にLockServiceのロックを保持しない。
  ui.alert(
    '初期設定',
    msgs.join('\n') + '\n\n' +
    '次のステップ:\n' +
    '① configのIMAGE_DRIVE_URLに画像のGoogleドライブURLを入力してください。\n' +
    '② ホットスポットはinfo、画像単位設定はscenesに保存されます。',
    ui.ButtonSet.OK
  );
}
