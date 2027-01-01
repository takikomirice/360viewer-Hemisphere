/**
 * Check the image key in info against both the current IMAGE_DRIVE_URL and Drive.
 * Folder mode allows only registered scene IDs. Single-image mode allows the configured file ID
 * or an empty key for backward compatibility.
 *
 * @param {*} storageFileId
 * @returns {{storageFileId:string,actualFileId:string,rootFolderId:string,scene:Object|null,sceneType:string,file:Object}}
 */
function getHotspotStorageContext_(storageFileId) {
  const storageId = String(storageFileId || '').trim();
  const config = getAppConfig_();
  const configuredUrl = config[IMAGE_DRIVE_URL_CONFIG_KEY] || '';
  const rootFolderId = extractDriveFolderId_(configuredUrl) || '';

  if (rootFolderId) {
    if (!storageId) throw new RpcValidationError_('対象シーンIDが指定されていません。');
    const editable = getEditableSceneContext_(storageId, { appConfig: config });
    return {
      storageFileId: storageId,
      actualFileId: editable.fileId,
      rootFolderId: editable.rootFolderId,
      scene: editable.scene,
      sceneType: normalizeSceneType_(editable.scene && editable.scene.type) || SCENE_TYPE_360,
      file: editable.file
    };
  }

  const configuredFileId = extractDriveFileId_(configuredUrl) || '';
  if (!configuredFileId) {
    throw new RpcValidationError_('IMAGE_DRIVE_URLに有効な画像またはフォルダが設定されていません。');
  }
  if (storageId && storageId !== configuredFileId) {
    throw new RpcValidationError_('対象シーンは設定済み単一画像と一致しません。');
  }
  const readable = getReadableImageContext_(configuredFileId);
  return {
    storageFileId: storageId,
    actualFileId: configuredFileId,
    rootFolderId: '',
    scene: readable.scene || null,
    sceneType: readable.scene
      ? (normalizeSceneType_(readable.scene.type) || SCENE_TYPE_360)
      : SCENE_TYPE_360,
    file: readable.file
  };
}

/** Validate the northOffset target and info storage key together for public loadHotspots calls. */
function getHotspotReadContext_(fileId, hotspotFileId) {
  const northFileId = String(fileId || '').trim();
  const storage = getHotspotStorageContext_(hotspotFileId);
  if (northFileId !== storage.actualFileId) {
    throw new RpcValidationError_('northOffset対象とホットスポット対象が一致しません。');
  }
  return storage;
}

/** Require finite hotspot coordinates within the range allowed for the scene type. */
function normalizeHotspotCoordinates_(pitch, yaw, sceneType) {
  if (typeof pitch !== 'number' || typeof yaw !== 'number' ||
      !isFinite(pitch) || !isFinite(yaw)) {
    return null;
  }
  const normalizedType = normalizeSceneType_(sceneType) || SCENE_TYPE_360;
  if (normalizedType === SCENE_TYPE_2D) {
    if (pitch < 0 || pitch > 100 || yaw < 0 || yaw > 100) return null;
  } else if (pitch < -90 || pitch > 90 || yaw < -180 || yaw > 180) {
    return null;
  }
  return { pitch: pitch, yaw: yaw };
}

/** Under the lock, verify that the authoritative type matches the type used when the client captured the coordinates. */
function assertHotspotSceneTypeUnchanged_(data, currentSceneType) {
  if (!data || !Object.prototype.hasOwnProperty.call(data, 'sceneType')) return;
  const requestedType = normalizeSceneType_(data.sceneType);
  const currentType = normalizeSceneType_(currentSceneType) || SCENE_TYPE_360;
  if (!requestedType || requestedType !== currentType) {
    throw new RpcValidationError_('シーン種別が変更されました。再読み込み後に座標を指定し直してください。');
  }
}

/** Verify that photos and jump destinations reference registered images under the same configured root. */
function validateHotspotRelatedIds_(data, storageContext, allowedExistingPhotoId, allowedExistingAudioId) {
  const photoId = String(data && data.photoId || '').trim();
  const audioIdWasSpecified = !!(data && Object.prototype.hasOwnProperty.call(data, 'audioId'));
  const audioId = String(
    audioIdWasSpecified ? (data.audioId || '') : (allowedExistingAudioId || '')
  ).trim();
  const jumpSceneId = String(data && data.jumpSceneId || '').trim();
  const hasPhotoUpload = !!(data && data.photoUpload);
  const hasAudioUpload = !!(data && data.audioUpload);
  if (photoId && hasPhotoUpload) {
    throw new RpcValidationError_('既存のphotoIdと写真アップロードは同時に指定できません。');
  }
  if (audioId && hasAudioUpload) {
    throw new RpcValidationError_('既存のaudioIdと音声アップロードは同時に指定できません。');
  }
  if (jumpSceneId && (audioId || hasAudioUpload)) {
    throw new RpcValidationError_('ジャンプ用ホットスポットには音声を添付できません。');
  }
  if (!storageContext.rootFolderId && jumpSceneId) {
    throw new RpcValidationError_('単一画像モードではジャンプ先を指定できません。');
  }
  if (photoId) {
    let registeredScenePhoto = false;
    if (storageContext.rootFolderId) {
      try {
        getReadableImageContext_(photoId);
        registeredScenePhoto = true;
      } catch (scenePhotoError) {
        rethrowHotspotAccessError_(scenePhotoError);
        registeredScenePhoto = false;
      }
    }
    if (!registeredScenePhoto) {
      if (photoId !== String(allowedExistingPhotoId || '').trim()) {
        throw new RpcValidationError_('写真IDは登録済みシーンまたは現在の管理添付と一致しません。');
      }
      if (!getManagedHotspotPhotoFile_(photoId)) {
        throw new RpcValidationError_('現在の添付写真を正式な保存先で確認できません。');
      }
    }
  }
  if (audioId) {
    if (audioId !== String(allowedExistingAudioId || '').trim()) {
      throw new RpcValidationError_('音声IDは現在の管理添付と一致しません。');
    }
    if (!getManagedHotspotAudioFile_(audioId)) {
      throw new RpcValidationError_('現在の添付音声を正式な保存先で確認できません。');
    }
  }
  if (jumpSceneId) getEditableSceneContext_(jumpSceneId);
  return { photoId: photoId, audioId: audioId, jumpSceneId: jumpSceneId };
}

/** Build the normalized hotspot shared by save and update responses and marker rendering. */
function buildNormalizedHotspot_(fileId, hotspotId, fields) {
  const data = fields || {};
  return {
    id: String(hotspotId || ''),
    fileId: String(fileId || ''),
    label: String(data.label || ''),
    description: String(data.description || ''),
    linkUrl: String(data.linkUrl || ''),
    pitch: data.pitch,
    yaw: data.yaw,
    markerShape: normalizeMarkerShape_(data.markerShape),
    markerColor: normalizeMarkerColor_(data.markerColor),
    markerIcon: normalizeMarkerIcon_(data.markerIcon),
    photoId: String(data.photoId || ''),
    jumpSceneId: String(data.jumpSceneId || ''),
    audioId: String(data.audioId || '')
  };
}

/** Check whether info still references this photo ID. */
function isHotspotPhotoReferenced_(photoId, sheet) {
  const targetId = String(photoId || '').trim();
  if (!targetId || !sheet || sheet.getLastRow() <= 1) return false;
  const values = sheet.getRange(2, 11, sheet.getLastRow() - 1, 1).getValues();
  return values.some(function(row) {
    return String(row[0] || '').trim() === targetId;
  });
}

/** Trash only unreferenced photos directly inside the designated attachment folder. */
function cleanupOrphanedHotspotPhoto_(photoId, sheet) {
  const targetId = String(photoId || '').trim();
  if (!targetId) return { cleaned: false, reason: 'blank' };
  if (isHotspotPhotoReferenced_(targetId, sheet)) {
    return { cleaned: false, reason: 'referenced' };
  }
  if (findSceneRowsByFileId_(targetId).length > 0) {
    return { cleaned: false, reason: 'registered-scene' };
  }
  const managedFile = getManagedHotspotPhotoFile_(targetId);
  if (!managedFile) return { cleaned: false, reason: 'unmanaged' };
  managedFile.setTrashed(true);
  return { cleaned: true, fileId: targetId };
}

/** Check whether info still references this audio ID. */
function isHotspotAudioReferenced_(audioId, sheet) {
  const targetId = String(audioId || '').trim();
  if (!targetId || !sheet || sheet.getLastRow() <= 1) return false;
  const values = sheet.getRange(2, AUDIO_ID_COL_INDEX + 1, sheet.getLastRow() - 1, 1).getValues();
  return values.some(function(row) {
    return String(row[0] || '').trim() === targetId;
  });
}

/** Trash only unreferenced audio files directly inside the designated audio folder. */
function cleanupOrphanedHotspotAudio_(audioId, sheet) {
  const targetId = String(audioId || '').trim();
  if (!targetId) return { cleaned: false, reason: 'blank' };
  if (isHotspotAudioReferenced_(targetId, sheet)) {
    return { cleaned: false, reason: 'referenced' };
  }
  const managedFile = getManagedHotspotAudioFile_(targetId);
  if (!managedFile) return { cleaned: false, reason: 'unmanaged' };
  managedFile.setTrashed(true);
  return { cleaned: true, fileId: targetId };
}

/** Append unique warnings from non-destructive follow-up work to an otherwise successful result. */
function addPartialSuccessWarning_(result, warning) {
  const normalizedWarning = String(warning || '').trim();
  if (!normalizedWarning) return result;
  const warnings = Array.isArray(result.warnings) ? result.warnings.slice() : [];
  if (result.warning && warnings.indexOf(result.warning) === -1) warnings.push(result.warning);
  if (warnings.indexOf(normalizedWarning) === -1) warnings.push(normalizedWarning);
  result.partialSuccess = true;
  result.warnings = warnings;
  result.warning = warnings.join(' ');
  return result;
}

/** Carry over warnings about preserved attachment folder settings once per successful save response. */
function addHotspotFolderConfigWarnings_(result, configSync) {
  if (!configSync) return result;
  if (!configSync.success) addPartialSuccessWarning_(result, configSync.warning);
  (Array.isArray(configSync.warnings) ? configSync.warnings : []).forEach(function(warning) {
    addPartialSuccessWarning_(result, warning);
  });
  return result;
}

/** Report cleanup failures after committing info as partial success. */
function addHotspotCleanupWarning_(result, error, action, attachmentType) {
  const attachmentLabel = attachmentType === 'audio' ? '添付音声' : '添付写真';
  const warning = action === 'delete'
    ? 'ホットスポットは削除されましたが、古い' + attachmentLabel + 'の整理に失敗しました。'
    : 'ホットスポットは保存されましたが、古い' + attachmentLabel + 'の整理に失敗しました。';
  addPartialSuccessWarning_(result, warning);
  console.error('ホットスポット' + attachmentLabel + '整理エラー');
  return result;
}

/** Use the log of attachment types to roll back files created before saving info. */
function rollbackCreatedHotspotAttachment_(file, attachmentLabel) {
  if (!file) return true;
  const label = String(attachmentLabel || '添付ファイル');
  try {
    file.setTrashed(true);
    return true;
  } catch (_) {
    console.error('ホットスポット' + label + 'rollbackエラー');
    return false;
  }
}

function rollbackCreatedHotspotPhoto_(file) {
  return rollbackCreatedHotspotAttachment_(file, '添付写真');
}

function rollbackCreatedHotspotAudio_(file) {
  return rollbackCreatedHotspotAttachment_(file, '添付音声');
}

/** Roll back all photos and audio created before saving info and report whether every deletion succeeded. */
function rollbackCreatedHotspotAttachments_(photoFile, audioFile) {
  let allRolledBack = true;
  if (photoFile && !rollbackCreatedHotspotPhoto_(photoFile)) allRolledBack = false;
  if (audioFile && !rollbackCreatedHotspotAudio_(audioFile)) allRolledBack = false;
  return allRolledBack;
}

/** The write may have succeeded despite a lost response. Keep attachments if the result cannot be read back. */
function rollbackHotspotWrite_(sheet, photo, audio, pendingOwner) {
  try {
    SpreadsheetApp.flush();
    if ((pendingOwner && readHotspotIds_(sheet).includes(pendingOwner.id)) ||
        (photo && isHotspotPhotoReferenced_(photo.getId(), sheet)) ||
        (audio && isHotspotAudioReferenced_(audio.getId(), sheet))) return false;
    const cleaned = rollbackCreatedHotspotAttachments_(photo, audio);
    if (pendingOwner) {
      const { sheet: owners, rowNumber, id } = pendingOwner;
      if (owners.getLastRow() >= rowNumber) {
        if (owners.getRange(rowNumber, 1).getValues()[0][0] !== id) return false;
        owners.deleteRow(rowNumber);
        SpreadsheetApp.flush();
      }
    }
    return cleaned;
  } catch (error) {
    return false;
  }
}

/** Let the UI distinguish access denial, verification failure and denial for a specific target. */
function rethrowHotspotAccessError_(error) {
  if (['ACCOUNT_CHANGED', 'IDENTITY_UNAVAILABLE', 'EDIT_FORBIDDEN', 'OWNER_ONLY',
       'ROSTER_CHANGED', 'ACCESS_CHECK_FAILED', 'HOTSPOT_UNAVAILABLE'].includes(error.message)) throw error;
}

/**
 * Return the hotspots stored in the spreadsheet for the requested image.
 * Return an empty array if the sheet is missing.
 * Public views also call this function. Leave hotspots and Drive unchanged.
 * Read northOffset from scenes or legacy config. Cache only newly retrieved JPEG XMP results in scenes.
 *
 * @param {string|{fileId?:string,hotspotFileId?:string,__actor?:string}} request Single-image mode accepts an empty storage key.
 * @returns {{ hotspots: Array, northOffset: number|null, editableIds?:string[] }}
 */
function loadHotspots(request) {
  const isPayload = request && typeof request === 'object';
  const actor = isPayload && Object.prototype.hasOwnProperty.call(request, '__actor')
    ? requireAction_('loadHotspots', request) : null;
  const result = { hotspots: [], northOffset: null };
  if (actor) result.editableIds = [];
  const fileId = String(isPayload ? (request.fileId || '') : (request || '')).trim();
  const hotspotFileId = String(
    isPayload && Object.prototype.hasOwnProperty.call(request, 'hotspotFileId')
      ? (request.hotspotFileId || '')
      : fileId
  );
  var accessContext = null;
  try {
    accessContext = getHotspotReadContext_(fileId, hotspotFileId);
  } catch (accessError) {
    if (actor) rethrowHotspotAccessError_(accessError);
    console.warn('loadHotspots: 対象範囲外のため取得スキップ');
    return result;
  }

  if (fileId) {
    try {
      // For folder images, the checks above already verified the Drive parent, scenes registration and target ID.
      // Use the original path for single images to also check heading settings stored separately in scenes.
      const validatedNorthAccess = accessContext.rootFolderId ? {
        fileId: accessContext.actualFileId,
        allowed: normalizeSceneType_(accessContext.scene && accessContext.scene.type) === SCENE_TYPE_360,
        scene: accessContext.scene,
        file: accessContext.file
      } : null;
      result.northOffset = getOrExtractNorthOffset_(fileId, accessContext.file, validatedNorthAccess);
    } catch (metaErr) {
      if (actor) rethrowHotspotAccessError_(metaErr);
      console.warn('loadHotspots: northOffset 取得スキップ');
    }
  }

  try {
    const ss    = getAppSpreadsheet_();
    const sheet = ss.getSheetByName(INFO_SHEET_NAME);
    if (!sheet) return result;
    if (!hasReadableInfoSheetSchema_(sheet)) {
      console.warn('loadHotspots: infoシートの未知ヘッダーを検出したため取得をスキップしました。');
      return result;
    }

    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) return result;

    const data     = sheet.getRange(2, 1, lastRow - 1, INFO_HEADERS.length).getValues();
    const targetId = hotspotFileId;

    const hotspots = data
      .filter(function(row) {
        return String(row[1]) === targetId && hasHotspotLabelOrJump_({
          label: row[2],
          jumpSceneId: row[11]
        });
      })
      .map(function(row) {
        const coordinates = normalizeHotspotCoordinates_(
          row[5],
          row[6],
          accessContext.sceneType
        );
        if (!coordinates) return null;
        return {
          id:          String(row[ID_COL_INDEX] || ''),
          fileId:      String(accessContext.actualFileId || targetId || ''),
          label:       unprotectSceneDisplayNameFromSheet_(row[2]),
          description: unprotectSceneDisplayNameFromSheet_(row[3]),
          linkUrl:     normalizeLinkUrl_(row[4]),
          pitch:       coordinates.pitch,
          yaw:         coordinates.yaw,
          markerShape: normalizeMarkerShape_(row[7]),
          markerColor: normalizeMarkerColor_(row[8]),
          markerIcon:  normalizeMarkerIcon_(row[9]),
          photoId:     String(row[10] || ''),
          jumpSceneId: String(row[11] || ''),
          audioId:     String(row[AUDIO_ID_COL_INDEX] || '')
        };
      })
      .filter(function(hotspot) { return !!hotspot; });

    if (actor) {
      const editable = editableHotspotIds_(ss, actor, data);
      result.editableIds = hotspots.map(spot => spot.id).filter(id => editable.has(id));
    }
    result.hotspots = hotspots;
    return result;

  } catch (e) {
    if (actor) {
      rethrowHotspotAccessError_(e);
      throw new Error('SCENE_UNAVAILABLE');
    }
    console.error('loadHotspots エラー');
    return result;
  }
}

/**
 * Append the hotspot to the spreadsheet.
 * Generate a UUID automatically and serialize writes with a lock.
 *
 * @param {{ fileId:string, label:string, description:string, linkUrl?:string, pitch:number, yaw:number, markerShape?:string, markerColor?:string, markerIcon?:string, photoId?:string, jumpSceneId?:string }} data
 * @returns {{ success:boolean, id?:string, error?:string }}
 */
function saveHotspot(data) {
  requireAction_('saveHotspot', data);
  const lock = acquireLock_();
  let sheet = null;
  let pendingOwner = null;
  let createdPhotoFile = null;
  let createdAudioFile = null;
  let photoFolderConfigSync = null;
  let audioFolderConfigSync = null;
  let infoSaved = false;
  try {
    const actor = requireAction_('saveHotspot', data);
    if (!hasHotspotLabelOrJump_(data)) {
      return { success: false, errorCode: 'SAVE_FAILED', error: 'ラベルが空です。' };
    }
    const storageContext = getHotspotStorageContext_(data.fileId);
    assertHotspotSceneTypeUnchanged_(data, storageContext.sceneType);
    const coordinates = normalizeHotspotCoordinates_(data.pitch, data.yaw, storageContext.sceneType);
    if (!coordinates) {
      return { success: false, errorCode: 'SAVE_FAILED', error: '座標データが不正です。' };
    }
    const relatedIds = validateHotspotRelatedIds_(data, storageContext);
    const normalizedUpload = data.photoUpload
      ? normalizeHotspotPhotoUpload_(data.photoUpload)
      : null;
    const normalizedAudioUpload = data.audioUpload
      ? normalizeHotspotAudioUpload_(data.audioUpload)
      : null;

    const ss = getAppSpreadsheet_();
    sheet = ss.getSheetByName(INFO_SHEET_NAME);
    const owners = readHotspotOwners_(ss);
    const id = Utilities.getUuid();
    if (!validRosterId_(id) || readHotspotIds_(sheet).includes(id) ||
        owners.rows.some(row => String(row[0]).trim() === id)) {
      throw new Error('新しいホットスポットIDを確定できません。');
    }
    const label = String(data.label || '').trim();
    const markerShape = normalizeMarkerShape_(data.markerShape);
    const markerColor = normalizeMarkerColor_(data.markerColor);
    const markerIcon = normalizeMarkerIcon_(data.markerIcon);
    const linkUrl = normalizeLinkUrl_(data.linkUrl);
    const description = String(data.description || '').trim();

    if (!sheet) {
      sheet = ss.insertSheet(INFO_SHEET_NAME);
      applyInfoSheetSchema_(sheet);
    } else {
      ensureInfoSheetSchema_(sheet);
    }

    let photoId = relatedIds.photoId;
    if (normalizedUpload) {
      const createdPhoto = createHotspotPhotoFile_(normalizedUpload);
      createdPhotoFile = createdPhoto.file;
      photoFolderConfigSync = createdPhoto.configSync;
      photoId = String(createdPhotoFile.getId() || '').trim();
      if (!photoId) throw new Error('作成した添付写真のDrive IDを取得できませんでした。');
    }
    let audioId = relatedIds.audioId;
    if (normalizedAudioUpload) {
      const createdAudio = createHotspotAudioFile_(normalizedAudioUpload);
      createdAudioFile = createdAudio.file;
      audioFolderConfigSync = createdAudio.configSync;
      audioId = String(createdAudioFile.getId() || '').trim();
      if (!audioId) throw new Error('作成した添付音声のDrive IDを取得できませんでした。');
    }
    const normalizedHotspot = buildNormalizedHotspot_(storageContext.actualFileId, id, {
      label: label,
      description: description,
      linkUrl: linkUrl,
      pitch: coordinates.pitch,
      yaw: coordinates.yaw,
      markerShape: markerShape,
      markerColor: markerColor,
      markerIcon: markerIcon,
      photoId: photoId,
      jumpSceneId: relatedIds.jumpSceneId,
      audioId: audioId
    });

    // Commit the author record before the info row becomes visible.
    pendingOwner = { sheet: owners.sheet, rowNumber: owners.rows.length + 2, id };
    owners.sheet.appendRow([id, actor.memberId, actor.groupId]);
    SpreadsheetApp.flush();
    sheet.appendRow([
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss'),
      storageContext.storageFileId,
      protectSceneDisplayNameForSheet_(label),
      protectSceneDisplayNameForSheet_(description),
      linkUrl,
      coordinates.pitch,
      coordinates.yaw,
      markerShape,
      markerColor,
      markerIcon,
      photoId,
      relatedIds.jumpSceneId,
      id,
      audioId
    ]);
    SpreadsheetApp.flush();
    infoSaved = true;

    const result = {
      success: true,
      id: id,
      photoId: photoId,
      audioId: audioId,
      hotspot: normalizedHotspot
    };
    addHotspotFolderConfigWarnings_(result, photoFolderConfigSync);
    addHotspotFolderConfigWarnings_(result, audioFolderConfigSync);
    return result;

  } catch (e) {
    const rollbackFailed = (pendingOwner || createdPhotoFile || createdAudioFile) && !infoSaved &&
      !rollbackHotspotWrite_(sheet, createdPhotoFile, createdAudioFile, pendingOwner);
    rethrowHotspotAccessError_(e);
    console.error('saveHotspot エラー');
    const failure = { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'ホットスポットの変更を保存できませんでした。') };
    if (rollbackFailed) {
      failure.cleanupRequired = true;
      failure.warning = '保存結果または添付・所有記録の整理を確認できません。再読み込みし、管理者へ連絡してください。';
    }
    return failure;
  } finally {
    lock.releaseLock();
  }
}


/**
 * Delete a hotspot from the spreadsheet by UUID.
 *
 * @param {{ id:string, fileId?:string }} payload
 * @returns {{ success: boolean, error?: string }}
 */
function deleteHotspot(payload) {
  requireAction_('deleteHotspot', payload);
  const lock = acquireLock_();
  try {
    const actor = requireAction_('deleteHotspot', payload);
    const hotspotId = payload.id;
    if (typeof hotspotId !== 'string' || !hotspotId) {
      return { success: false, errorCode: 'SAVE_FAILED', error: 'ホットスポットIDが指定されていません。' };
    }
    const storageContext = getHotspotStorageContext_(payload.fileId);

    const ss    = getAppSpreadsheet_();
    const sheet = ss.getSheetByName(INFO_SHEET_NAME);
    if (!sheet && actor.role === 'owner') return { success: false, errorCode: 'SAVE_FAILED', error: 'シートが見つかりません。' };

    const target = findEditableHotspot_(ss, sheet, actor, storageContext.storageFileId, hotspotId);
    if (!target) return { success: false, errorCode: 'SAVE_FAILED', error: '削除対象が見つかりません。再読み込みしてください。' };
    if (target.duplicate) pruneHotspotOwners_(ss, hotspotId);
    ensureInfoSheetSchema_(sheet);
    const previousPhotoId = String(target.row[10] || '').trim();
    const previousAudioId = String(target.row[AUDIO_ID_COL_INDEX] || '').trim();
    try {
      sheet.deleteRow(target.rowNumber);
      SpreadsheetApp.flush();
    } catch (error) {
      // Never retry deletion after a lost response. Continue cleanup only if the unique target is gone.
      SpreadsheetApp.flush();
      if (target.duplicate || readHotspotIds_(sheet).includes(hotspotId.trim())) throw error;
    }
    const result = { success: true };
    try {
      pruneHotspotOwners_(ss, hotspotId);
    } catch (error) {
      addPartialSuccessWarning_(result, 'ホットスポットは削除されましたが、所有記録の整理に失敗しました。管理者へ連絡してください。');
    }
    if (previousPhotoId) {
      try {
        cleanupOrphanedHotspotPhoto_(previousPhotoId, sheet);
      } catch (cleanupError) {
        addHotspotCleanupWarning_(result, cleanupError, 'delete');
      }
    }
    if (previousAudioId) {
      try {
        cleanupOrphanedHotspotAudio_(previousAudioId, sheet);
      } catch (cleanupError) {
        addHotspotCleanupWarning_(result, cleanupError, 'delete', 'audio');
      }
    }
    return result;
  } catch (e) {
    rethrowHotspotAccessError_(e);
    console.error('deleteHotspot エラー');
    return { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'ホットスポットの変更を保存できませんでした。') };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Update the hotspot with the specified UUID in the spreadsheet.
 *
 * @param {{ fileId:string, label:string, description:string, linkUrl?:string, pitch:number, yaw:number, markerShape?:string, markerColor?:string, markerIcon?:string, photoId?:string, jumpSceneId?:string }} data
 * @param {string} hotspotId  UUID of the hotspot to update
 * @returns {{ success: boolean, error?: string }}
 */
function updateHotspot(data, hotspotId) {
  requireAction_('updateHotspot', data);
  const lock = acquireLock_();
  let sheet = null;
  let createdPhotoFile = null;
  let createdAudioFile = null;
  let photoFolderConfigSync = null;
  let audioFolderConfigSync = null;
  let infoSaved = false;
  try {
    const actor = requireAction_('updateHotspot', data);
    if (!hasHotspotLabelOrJump_(data)) {
      return { success: false, errorCode: 'SAVE_FAILED', error: 'ラベルが空です。' };
    }
    if (typeof hotspotId !== 'string' || !hotspotId) {
      return { success: false, errorCode: 'SAVE_FAILED', error: 'ホットスポットIDが不正です。' };
    }

    const storageContext = getHotspotStorageContext_(data.fileId);
    assertHotspotSceneTypeUnchanged_(data, storageContext.sceneType);
    const coordinates = normalizeHotspotCoordinates_(data.pitch, data.yaw, storageContext.sceneType);
    if (!coordinates) {
      return { success: false, errorCode: 'SAVE_FAILED', error: '座標データが不正です。' };
    }

    const ss    = getAppSpreadsheet_();
    sheet = ss.getSheetByName(INFO_SHEET_NAME);
    if (!sheet && actor.role === 'owner') return { success: false, errorCode: 'SAVE_FAILED', error: 'シートが見つかりません。' };
    const target = findEditableHotspot_(ss, sheet, actor, storageContext.storageFileId, hotspotId);
    if (!target) {
      return { success: false, errorCode: 'SAVE_FAILED', error: '更新対象が見つかりません。再読み込みしてください。' };
    }

    const previousRow = target.row;
    const previousPhotoId = String(previousRow[10] || '').trim();
    const previousAudioId = String(previousRow[AUDIO_ID_COL_INDEX] || '').trim();
    const relatedIds = validateHotspotRelatedIds_(data, storageContext, previousPhotoId, previousAudioId);
    const normalizedUpload = data.photoUpload
      ? normalizeHotspotPhotoUpload_(data.photoUpload)
      : null;
    const normalizedAudioUpload = data.audioUpload
      ? normalizeHotspotAudioUpload_(data.audioUpload)
      : null;

    const label       = String(data.label || '').trim();
    const description = String(data.description || '').trim();
    const markerShape = normalizeMarkerShape_(data.markerShape);
    const markerColor = normalizeMarkerColor_(data.markerColor);
    const markerIcon  = normalizeMarkerIcon_(data.markerIcon);
    const linkUrl     = normalizeLinkUrl_(data.linkUrl);
    ensureInfoSheetSchema_(sheet);
    let photoId = relatedIds.photoId;
    if (normalizedUpload) {
      const createdPhoto = createHotspotPhotoFile_(normalizedUpload);
      createdPhotoFile = createdPhoto.file;
      photoFolderConfigSync = createdPhoto.configSync;
      photoId = String(createdPhotoFile.getId() || '').trim();
      if (!photoId) throw new Error('作成した添付写真のDrive IDを取得できませんでした。');
    }
    let audioId = relatedIds.audioId;
    if (normalizedAudioUpload) {
      const createdAudio = createHotspotAudioFile_(normalizedAudioUpload);
      createdAudioFile = createdAudio.file;
      audioFolderConfigSync = createdAudio.configSync;
      audioId = String(createdAudioFile.getId() || '').trim();
      if (!audioId) throw new Error('作成した添付音声のDrive IDを取得できませんでした。');
    }
    const normalizedHotspot = buildNormalizedHotspot_(storageContext.actualFileId, hotspotId, {
      label: label,
      description: description,
      linkUrl: linkUrl,
      pitch: coordinates.pitch,
      yaw: coordinates.yaw,
      markerShape: markerShape,
      markerColor: markerColor,
      markerIcon: markerIcon,
      photoId: photoId,
      jumpSceneId: relatedIds.jumpSceneId,
      audioId: audioId
    });

    sheet.getRange(target.rowNumber, 1, 1, INFO_HEADERS.length).setValues([[
      Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss'),
      storageContext.storageFileId,
      protectSceneDisplayNameForSheet_(label),
      protectSceneDisplayNameForSheet_(description),
      linkUrl,
      coordinates.pitch,
      coordinates.yaw,
      markerShape,
      markerColor,
      markerIcon,
      photoId,
      relatedIds.jumpSceneId,
      hotspotId,
      audioId
    ]]);
    SpreadsheetApp.flush();
    infoSaved = true;

    const result = {
      success: true,
      id: String(hotspotId),
      photoId: photoId,
      audioId: audioId,
      hotspot: normalizedHotspot
    };
    addHotspotFolderConfigWarnings_(result, photoFolderConfigSync);
    addHotspotFolderConfigWarnings_(result, audioFolderConfigSync);
    if (previousPhotoId && previousPhotoId !== photoId) {
      try {
        cleanupOrphanedHotspotPhoto_(previousPhotoId, sheet);
      } catch (cleanupError) {
        addHotspotCleanupWarning_(result, cleanupError);
      }
    }
    if (previousAudioId && previousAudioId !== audioId) {
      try {
        cleanupOrphanedHotspotAudio_(previousAudioId, sheet);
      } catch (cleanupError) {
        addHotspotCleanupWarning_(result, cleanupError, '', 'audio');
      }
    }
    return result;
  } catch (e) {
    const hasCreatedFiles = !!(createdPhotoFile || createdAudioFile);
    const rollbackFailed = hasCreatedFiles && !infoSaved &&
      !rollbackHotspotWrite_(sheet, createdPhotoFile, createdAudioFile);
    rethrowHotspotAccessError_(e);
    console.error('updateHotspot エラー');
    const failure = { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'ホットスポットの変更を保存できませんでした。') };
    if (rollbackFailed) {
      failure.cleanupRequired = true;
      failure.warning = '更新結果または添付の整理を確認できません。再読み込みし、管理者へ連絡してください。';
    }
    return failure;
  } finally {
    lock.releaseLock();
  }
}
