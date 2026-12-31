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
    .addItem('編集用URLを生成・更新', 'generateOrUpdateEditUrlFromMenu')
    .addItem('編集キーを再生成', 'regenerateEditKey')
    .addSeparator()
    .addItem('一括入力用スプシを作成', 'createStudentSheetFromMenu')
    .addItem('一括入力用スプシを更新', 'updateStudentSheetDropdownsFromMenu')
    .addItem('一括入力データを取り込む', 'bulkImportStudentSheetFromMenu')
    .addToUi();
}

/**
 * configのWEB_APP_URLまたはEDIT_KEYが直接編集されたとき、古いEDIT_URLだけを消去する。
 * 値の再生成や外部リソースへのアクセスは行わない。
 *
 * @param {GoogleAppsScript.Events.SheetsOnEdit=} e
 */
function onEdit(e) {
  const range = e && e.range;
  if (!range || typeof range.getSheet !== 'function') return;
  const sheet = range.getSheet();
  if (!sheet || sheet.getName() !== CONFIG_SHEET_NAME) return;

  const firstColumn = range.getColumn();
  const lastColumn = firstColumn + range.getNumColumns() - 1;
  if (firstColumn > 2 || lastColumn < 2) return;

  const firstRow = range.getRow();
  const rowCount = range.getNumRows();
  const keys = sheet.getRange(firstRow, 1, rowCount, 1).getValues();
  const shouldInvalidate = keys.some(function(row) {
    const key = String(row[0] || '').trim();
    return key === WEB_APP_URL_CONFIG_KEY || key === EDIT_KEY_CONFIG_KEY;
  });
  if (!shouldInvalidate) return;

  const editUrlRow = findConfigRow_(sheet, EDIT_URL_CONFIG_KEY);
  if (editUrlRow) sheet.getRange(editUrlRow, 2).clearContent();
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

/**
 * config/info/scenesを既存データを保持しながら作成・補修・移行する。
 */
function setupSheets() {
  const ss   = SpreadsheetApp.getActiveSpreadsheet();
  const ui   = SpreadsheetApp.getUi();
  const msgs = [];
  const lock = acquireLock_();
  try {
    // ---- config シート ----
    let configSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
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

    const editKeyResult = ensureEditKeyConfig_(configSheet, configRows);
    msgs.push(editKeyResult.migrated
      ? '✅ 旧スクリプト プロパティのEDIT_KEYをconfigへ移行しました。'
      : (editKeyResult.generated
          ? '✅ configにEDIT_KEYを生成しました。'
          : 'ℹ️ configの既存EDIT_KEYを保持しました。'));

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

/**
 * configのWEB_APP_URLとEDIT_KEYからEDIT_URLを明示的に生成・更新する。
 * 無効なWEB_APP_URLでは古いEDIT_URLを必ず空にする。
 *
 * @returns {{success:boolean,url:string,error?:string}}
 */
function generateOrUpdateEditUrlFromMenu() {
  let ss = null;
  try {
    ss = getSpreadsheetMenuContainer_();
    let configSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (!configSheet) {
      configSheet = ss.insertSheet(CONFIG_SHEET_NAME);
      initializeConfigSheet_(configSheet);
    } else {
      repairConfigSheet_(configSheet);
    }
    const configRows = readConfigRows_(configSheet);
    ensureEditKeyConfig_(configSheet, configRows);
    const editUrlResult = refreshEditUrlConfig_(configSheet, configRows);

    if (editUrlResult.url) {
      ss.toast(
        'configシートのEDIT_URLを生成・更新しました。',
        '編集用URL',
        5
      );
      return { success: true, url: editUrlResult.url };
    }

    const error = editUrlResult.error || 'EDIT_URLを生成できませんでした。';
    ss.toast(
      error + ' 古いEDIT_URLは空欄にしました。',
      '編集用URL',
      8
    );
    return { success: false, url: '', error: error };
  } catch (e) {
    console.error('generateOrUpdateEditUrlFromMenu エラー:', e.message);
    if (ss) ss.toast('EDIT_URLの生成・更新に失敗しました: ' + e.message, '編集用URL', 8);
    return { success: false, url: '', error: e.message };
  }
}

/**
 * configのEDIT_KEYとEDIT_URLを同じ範囲書き込みで更新する。
 * 範囲内に別のconfig行がある場合も値・数式をそのまま保持する。
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<Object>} configRows
 * @param {string} newKey
 * @param {string} newEditUrl
 */
function updateEditKeyConfigPair_(sheet, configRows, newKey, newEditUrl) {
  const editKeyRow = findConfigSnapshotRow_(configRows, EDIT_KEY_CONFIG_KEY);
  const editUrlRow = findConfigSnapshotRow_(configRows, EDIT_URL_CONFIG_KEY);
  if (!editKeyRow || !editUrlRow) {
    throw new Error('configシートのEDIT_KEYまたはEDIT_URL行が見つかりません。');
  }

  const startRow = Math.min(editKeyRow.rowNumber, editUrlRow.rowNumber);
  const rowCount = Math.abs(editKeyRow.rowNumber - editUrlRow.rowNumber) + 1;
  const valueRange = sheet.getRange(startRow, 2, rowCount, 1);
  const values = valueRange.getValues();
  const formulas = valueRange.getFormulas();
  const previousCells = values.map(function(row, index) {
    const formula = formulas[index] && formulas[index][0];
    return [formula || row[0]];
  });
  const nextCells = previousCells.map(function(row) { return row.slice(); });
  nextCells[editKeyRow.rowNumber - startRow][0] = newKey;
  nextCells[editUrlRow.rowNumber - startRow][0] = newEditUrl;

  try {
    valueRange.setValues(nextCells);
  } catch (writeError) {
    // setValuesは一括書き込みだが、失敗時も旧値を明示的に復元して正本の分裂を防ぐ。
    let restoreError = null;
    try {
      valueRange.setValues(previousCells);
    } catch (e) {
      restoreError = e;
    }
    let restored = false;
    try {
      const restoredValues = valueRange.getValues();
      const restoredFormulas = valueRange.getFormulas();
      const restoredCells = restoredValues.map(function(row, index) {
        const formula = restoredFormulas[index] && restoredFormulas[index][0];
        return [formula || row[0]];
      });
      restored = restoredCells.length === previousCells.length && restoredCells.every(function(row, index) {
        return String(row[0] == null ? '' : row[0]) ===
          String(previousCells[index][0] == null ? '' : previousCells[index][0]);
      });
    } catch (verifyError) {
      restored = false;
    }
    writeError.configRestoreVerified = restored;
    if (restoreError) writeError.configRestoreError = restoreError.message || String(restoreError);
    throw writeError;
  }
}

/** config シートの EDIT_KEY を再生成する。 */
function regenerateEditKey() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.alert(
    '編集キーを再生成',
    '編集キーを再生成すると、これまで共有した編集URLは使えなくなります。続行しますか？',
    ui.ButtonSet.YES_NO
  );
  if (response !== ui.Button.YES) return { success: false, cancelled: true };

  let lock = null;
  let result = null;
  try {
    lock = acquireLock_();
    const ss = getSpreadsheetMenuContainer_();
    const configSheet = ss.getSheetByName(CONFIG_SHEET_NAME);
    if (!configSheet) {
      throw new Error('configシートがありません。先に「初期設定・更新」を実行してください。');
    }

    const configRows = readConfigRows_(configSheet);
    [WEB_APP_URL_CONFIG_KEY, EDIT_URL_CONFIG_KEY, EDIT_KEY_CONFIG_KEY].forEach(function(key) {
      const matches = configRows.filter(function(row) { return row.key === key; });
      if (matches.length !== 1) {
        throw new Error(
          'configシートの' + key + '行が' + matches.length + '件あります。' +
          '「初期設定・更新」でconfigを補修してから再実行してください。'
        );
      }
    });

    // Lock取得後の現在値だけを使い、待機中に行われたconfig編集を取りこぼさない。
    const currentEditKeyRow = findConfigSnapshotRow_(configRows, EDIT_KEY_CONFIG_KEY);
    const currentEditUrlRow = findConfigSnapshotRow_(configRows, EDIT_URL_CONFIG_KEY);
    const currentWebAppUrlRow = findConfigSnapshotRow_(configRows, WEB_APP_URL_CONFIG_KEY);
    const oldEditKey = String(currentEditKeyRow && currentEditKeyRow.value || '').trim();
    const oldEditUrl = String(currentEditUrlRow && currentEditUrlRow.value || '').trim();
    const rawWebAppUrl = String(currentWebAppUrlRow && currentWebAppUrlRow.value || '').trim();
    const normalizedWebAppUrl = normalizeWebAppUrl_(rawWebAppUrl);
    const newKey = generateEditKey_();
    const newEditUrl = buildEditUrl_(normalizedWebAppUrl, newKey);

    try {
      updateEditKeyConfigPair_(configSheet, configRows, newKey, newEditUrl);
    } catch (configError) {
      result = {
        success: false,
        partialSuccess: false,
        oldEditKey: oldEditKey,
        oldEditUrl: oldEditUrl,
        oldValuesVerified: configError && configError.configRestoreVerified === true,
        error: configError && configError.message ? configError.message : String(configError)
      };
    }

    if (!result) {
      let scriptPropertyUpdated = false;
      let scriptPropertyError = '';
      try {
        PropertiesService.getScriptProperties().setProperty(EDIT_KEY_CONFIG_KEY, newKey);
        scriptPropertyUpdated = true;
      } catch (propertyError) {
        scriptPropertyError = propertyError && propertyError.message
          ? propertyError.message
          : String(propertyError);
      }

      result = {
        success: true,
        partialSuccess: !scriptPropertyUpdated,
        key: newKey,
        editUrl: newEditUrl,
        webAppUrlValid: !!normalizedWebAppUrl,
        scriptPropertyUpdated: scriptPropertyUpdated
      };
      if (scriptPropertyError) result.error = scriptPropertyError;
    }
  } catch (e) {
    result = {
      success: false,
      partialSuccess: false,
      oldValuesVerified: false,
      error: e && e.message ? e.message : String(e)
    };
  } finally {
    if (lock) lock.releaseLock();
  }

  // UI表示中にLockServiceのロックを保持しない。
  if (!result.success) {
    ui.alert(
      '編集キーの再生成に失敗しました',
      (result.oldValuesVerified
        ? 'configの旧EDIT_KEY・旧EDIT_URLを保持し、ScriptPropertiesも変更していません。\n' +
          '旧編集URLは引き続き利用できます。時間をおいて再度お試しください。'
        : 'configまたはその更新状態を安全に確認できなかったため、ScriptPropertiesは変更していません。\n' +
          'configのEDIT_KEY・EDIT_URL・WEB_APP_URLを確認し、必要なら「初期設定・更新」後に再実行してください。'),
      ui.ButtonSet.OK
    );
    return result;
  }

  if (result.partialSuccess) {
    ui.alert(
      '編集キーを一部更新しました',
      'configのEDIT_KEYとEDIT_URLは新しいキーへ更新しました。\n' +
      'ScriptPropertiesの同期に失敗しましたが、configを正本として新しい編集キーだけが有効です。',
      ui.ButtonSet.OK
    );
    return result;
  }

  ui.alert(
    '編集キーを再生成しました',
    'configのEDIT_KEYとScriptPropertiesを新しい値へ同期しました。\n' +
    (result.editUrl
      ? 'configシートのEDIT_URLも新しいキーで更新しました。'
      : 'WEB_APP_URLが空または不正なため、EDIT_URLを空欄にしました。WEB_APP_URL入力後に「編集用URLを生成・更新」を実行してください。'),
    ui.ButtonSet.OK
  );
  return result;
}
