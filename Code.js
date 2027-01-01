// ============================================================
//  360° viewer — Google Apps Script backend
//  Supports scripts bound to a spreadsheet
// ============================================================

/** Configuration sheet name */
const CONFIG_SHEET_NAME = 'config';
const CONFIG_HEADERS = ['Setting', 'Value', 'Description'];
const CONFIG_HEADERS_JA = ['設定項目', '値', '説明'];
const IMAGE_DRIVE_URL_CONFIG_KEY = 'IMAGE_DRIVE_URL';
const HOTSPOT_FOLDER_URL_CONFIG_KEY = 'HOTSPOT_FOLDER_URL';
const HOTSPOT_PHOTO_FOLDER_URL_CONFIG_KEY = 'HOTSPOT_PHOTO_FOLDER_URL';
const HOTSPOT_AUDIO_FOLDER_URL_CONFIG_KEY = 'HOTSPOT_AUDIO_FOLDER_URL';
const STUDENT_SHEET_URL_CONFIG_KEY = 'STUDENT_SHEET_URL';
const WEB_APP_URL_CONFIG_KEY = 'WEB_APP_URL';
const CONFIG_PRIMARY_KEYS = [
  IMAGE_DRIVE_URL_CONFIG_KEY,
  HOTSPOT_FOLDER_URL_CONFIG_KEY,
  STUDENT_SHEET_URL_CONFIG_KEY,
  WEB_APP_URL_CONFIG_KEY
];
const CONFIG_DESCRIPTIONS = {
  IMAGE_DRIVE_URL: 'Enter the Google Drive URL of a 360-degree image or folder. Give anyone with the link viewer access.',
  HOTSPOT_FOLDER_URL: 'Hemisphere sets this Google Drive folder URL automatically for hotspot attachments.',
  STUDENT_SHEET_URL: 'Bulk input spreadsheet URL. Editing this cell does not change the link stored in the STUDENT_SHEET_ID script property.',
  WEB_APP_URL: 'Enter the deployed web app URL ending in /exec for sharing links and QR codes.'
};
const CONFIG_DESCRIPTIONS_JA = {
  IMAGE_DRIVE_URL: '360度画像のGoogleドライブURL（単一ファイルまたはフォルダ）。共有設定を「リンクを知っている全員が閲覧可」にしてください。',
  HOTSPOT_FOLDER_URL: 'ホットスポット添付ファイルの共通Google DriveフォルダURL。システムが自動設定します。',
  STUDENT_SHEET_URL: 'ScriptPropertiesのSTUDENT_SHEET_IDに紐づく一括入力用スプシの表示URL（直接編集しても紐づき先は変わりません）。',
  WEB_APP_URL: 'デプロイ済みWebアプリの /exec URLを直接入力します。共有URL・QR生成に使います。'
};

/** Hotspot storage sheet name */
const INFO_SHEET_NAME = 'info';
const INFO_HEADERS = ['Saved at', 'Image ID', 'Label', 'Description', 'Link URL', 'Pitch', 'Yaw', 'Shape', 'Color', 'Icon', 'Photo ID', 'Jump target ID', 'ID', 'Audio ID'];
const INFO_HEADERS_JA = ['保存日時', '画像ID', 'ラベル', '説明', 'リンクURL', 'Pitch', 'Yaw', '形状', '色', 'アイコン', '写真ID', 'ジャンプ先ID', 'ID', '音声ID'];
const HOTSPOT_FOLDER_ID_KEY = 'HOTSPOT_FOLDER_ID';
const HOTSPOT_FOLDER_MIGRATION_STATE_KEY = 'HOTSPOT_FOLDER_MIGRATION_STATE';
const HOTSPOT_FOLDER_MIGRATION_VERSION = 1;
const HOTSPOT_FOLDER_PENDING_SEPARATOR = '.__pending__';
const HOTSPOT_FOLDER_NAME = 'Hemisphere Hotspot';
const HOTSPOT_PHOTO_FOLDER_ID_KEY = 'HOTSPOT_PHOTO_FOLDER_ID';
const HOTSPOT_PHOTO_FOLDER_NAME = 'photos';
const HOTSPOT_PHOTO_ORIGINAL_MAX_BYTES = 20 * 1024 * 1024;
const HOTSPOT_PHOTO_FINAL_MAX_BYTES = 6 * 1024 * 1024;
const HOTSPOT_PHOTO_MIME_EXTENSIONS = {
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'image/webp': ['webp']
};
const HOTSPOT_AUDIO_FOLDER_ID_KEY = 'HOTSPOT_AUDIO_FOLDER_ID';
const HOTSPOT_AUDIO_FOLDER_NAME = 'audio';
const HOTSPOT_AUDIO_MIME_TYPE = 'audio/mpeg';
const HOTSPOT_AUDIO_FINAL_MAX_BYTES = 4 * 1024 * 1024;
const HOTSPOT_AUDIO_MIN_DURATION_SECONDS = 0.5;
const HOTSPOT_AUDIO_MAX_DURATION_SECONDS = 120;
const DEFAULT_MARKER_SHAPE = 'circle';
const DEFAULT_MARKER_COLOR = 'blue';
const DEFAULT_MARKER_ICON = 'info';
const ALLOWED_MARKER_SHAPES = ['circle', 'square', 'diamond'];
const ALLOWED_MARKER_COLORS = ['blue', 'cyan', 'teal', 'green', 'lime', 'yellow', 'orange', 'red', 'pink', 'purple', 'gray', 'white'];
const SELECTABLE_MARKER_ICONS = [
  'info', 'photo', 'audio', 'link', 'wifi', 'quiz', 'eye', 'warning', 'flag',
  'animal', 'leaf', 'flower', 'historic'
];
const LEGACY_MARKER_ICONS = ['video'];
const SUPPORTED_MARKER_ICONS = SELECTABLE_MARKER_ICONS.concat(LEGACY_MARKER_ICONS);

/** Zero-based info column indices. Keep existing IDs in column M. */
const INFO_COLUMN_INDEX = {
  photoId: 10,
  jumpSceneId: 11,
  id: 12,
  audioId: 13
};
const ID_COL_INDEX = INFO_COLUMN_INDEX.id;
const AUDIO_ID_COL_INDEX = INFO_COLUMN_INDEX.audioId;

/** PropertiesService key for the bulk input spreadsheet ID */
const STUDENT_SHEET_ID_KEY = 'STUDENT_SHEET_ID';

/** Sheet name in the bulk input spreadsheet */
const STUDENT_SHEET_NAME = 'シート1';
const STUDENT_SHEET_HEADERS = ['No', 'Target scene', 'Label', 'Description', 'Link URL', 'Photo', 'Jump target', 'Status'];
const STUDENT_SHEET_HEADERS_JA = ['No', '対象シーン', 'ラベル', '説明', 'リンクURL', '写真', 'ジャンプ先', '状態'];

/** Per-scene settings sheet */
const SCENES_SHEET_NAME = 'scenes';
const SCENES_HEADERS = [
  'DriveファイルID',
  '表示名',
  '親フォルダID',
  '種別',
  'ホーム設定',
  '表示順',
  'northOffset',
  'northOffset取得元',
  'Drive更新日時',
  'scenes行の更新日時'
];
const SCENE_COLUMN_INDEX = {
  fileId: 0,
  displayName: 1,
  parentFolderId: 2,
  type: 3,
  isHome: 4,
  displayOrder: 5,
  northOffset: 6,
  northOffsetSource: 7,
  driveUpdatedAt: 8,
  sceneUpdatedAt: 9
};
const NORTH_OFFSET_SOURCES = ['xmp', 'none', 'manual'];
const SCENE_TYPE_360 = '360';
const SCENE_TYPE_2D = '2D';
const IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];

/** LockService timeout in milliseconds */
const LOCK_TIMEOUT_MS = 15000;

const FOLDER_LIST_CACHE_TTL_SECONDS = 300;
const FOLDER_LIST_CACHE_PREFIX = 'FOLDER_LIST_V2_';


// ============================================================
//  Locking and cache utilities
// ============================================================

/**
 * Acquire the script lock or throw an error.
 *
 * @returns {GoogleAppsScript.Lock.Lock}
 */
function acquireLock_() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_TIMEOUT_MS)) {
    throw new Error('他のユーザーが編集中です。しばらく待ってから再度お試しください。');
  }
  return lock;
}

const INSTALLER_BINDING_KEY = 'HEMISPHERE_INSTALLER';

/** Compare Session and roster addresses literally, preserving aliases, dots and plus tags. */
function normalizeMemberEmail_(value) {
  if (typeof value !== 'string') return '';
  const email = value.trim().toLowerCase();
  if (email.length > 254) return '';
  const parts = email.split('@');
  if (parts.length !== 2 || parts[0].length > 64 ||
      !/^[a-z0-9_][a-z0-9_.+'-]*$/.test(parts[0]) || parts[0].endsWith('.') || parts[0].includes('..')) return '';
  const labels = parts[1].split('.');
  return labels.length > 1 && labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
    ? email : '';
}

/** Handle only service exceptions here. The caller rejects missing or mismatched results. */
function readAccessValue_(read) {
  try {
    return read();
  } catch (e) {
    throw new Error('ACCESS_CHECK_FAILED');
  }
}

/** Reject sharing beyond the owner, including web publishing, shared drives and incomplete responses. */
function assertPrivateParent_(ss, owner) {
  const result = readAccessValue_(() => Drive.Permissions.list(ss.getId(), {
    fields: 'nextPageToken,permissions(type,role,emailAddress,deleted)',
    includePermissionsForView: 'published'
  }));
  const permission = result && result.permissions && result.permissions[0];
  if (!owner || !permission || result.nextPageToken || result.permissions.length !== 1 ||
      permission.type !== 'user' || permission.role !== 'owner' || permission.deleted ||
      normalizeMemberEmail_(permission.emailAddress) !== owner) {
    throw new Error('OWNER_ONLY');
  }
}

/** Store only the immutable binding in the parent. Keep the account change secret and progress in Script Properties. */
function installerRecord_(binding) {
  const { spreadsheetId, scriptId, owner, source } = binding;
  return JSON.stringify({ spreadsheetId, scriptId, owner, source });
}

/** Verify the script record before querying the spreadsheet. Editing remains disabled at this stage. */
function readScriptBinding_(setup) {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(INSTALLER_BINDING_KEY);
  const scriptId = ScriptApp.getScriptId();
  if (!scriptId || !scriptId.trim()) throw new Error('IDENTITY_UNAVAILABLE');
  const binding = raw === null ? null : JSON.parse(raw);
  if (!binding && (!setup || raw !== null)) throw new Error('IDENTITY_UNAVAILABLE');
  if (binding && (binding.scriptId !== scriptId || typeof binding.spreadsheetId !== 'string' ||
      !/^[a-zA-Z0-9_-]+$/.test(binding.spreadsheetId) || (!setup && binding.mode === 'binding') ||
      !binding.owner || normalizeMemberEmail_(binding.owner) !== binding.owner ||
      !['new', 'legacy'].includes(binding.source) || !['binding', 'migrating', 'members'].includes(binding.mode) ||
      typeof binding.actorSecret !== 'string' || !binding.actorSecret.trim())) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }

  return { props, scriptId, binding };
}

/** Read-only check also used for public viewing. Only menu setup handles missing or partially written records. */
function readTourBinding_(setup, script = readScriptBinding_(setup)) {
  const { props, scriptId, binding } = script;
  let ss;
  if (setup) {
    ss = getSpreadsheetMenuContainer_();
  } else {
    // The web app may lack access to the active parent. Use only the verified ID stored by the script.
    try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
    if (!ss) ss = readAccessValue_(() => SpreadsheetApp.openById(binding.spreadsheetId));
  }
  if (!ss || typeof ss.getId !== 'function' || typeof ss.getDeveloperMetadata !== 'function') {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  const spreadsheetId = readAccessValue_(() => ss.getId());
  if (!spreadsheetId || !spreadsheetId.trim() || (binding && binding.spreadsheetId !== spreadsheetId)) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  const metadata = readAccessValue_(() => ss.getDeveloperMetadata());
  if (!Array.isArray(metadata) ||
      metadata.some(item => !item || typeof item.getKey !== 'function' || typeof item.getValue !== 'function')) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  const records = metadata.filter(item => readAccessValue_(() => item.getKey()) === INSTALLER_BINDING_KEY);
  if (records.length > 1 ||
      (records.length && (!binding || readAccessValue_(() => records[0].getValue()) !== installerRecord_(binding)))) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  if (binding) {
    if (binding.mode !== 'binding' && !records.length) throw new Error('IDENTITY_UNAVAILABLE');
    return { ss, binding, recorded: records.length === 1 };
  }

  // Prevent copies or damaged installations with only roster data left from registering again, even as legacy tours.
  if (['members', 'groups', 'hotspotOwners'].some(name => ss.getSheetByName(name))) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  const legacy = ['config', 'info', 'scenes'].some(name => ss.getSheetByName(name)) ||
    Object.keys(props.getProperties()).some(name => /^(EDIT_KEY|EDIT_URL|WEB_APP_URL|STUDENT_SHEET_ID|HOTSPOT_.*)$/.test(name));
  return { ss, binding: { spreadsheetId, scriptId, source: legacy ? 'legacy' : 'new', mode: 'unbound' } };
}

function getTourSpreadsheet_() {
  try {
    return readTourBinding_(false).ss;
  } catch (e) {
    if (e && e.message === 'ACCESS_CHECK_FAILED') throw e;
    throw new Error('IDENTITY_UNAVAILABLE');
  }
}

/** Preserve in-sheet behavior and open the recorded parent when the web app lacks an active container. */
function getAppSpreadsheet_() {
  let active;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { active = null; }
  return active || getTourSpreadsheet_();
}

/** Check the menu user against the current owner every time setup starts or resumes. */
function verifyInstaller_() {
  try {
    const { ss, binding, recorded } = readTourBinding_(true);
    const visitor = normalizeMemberEmail_(Session.getActiveUser().getEmail());
    if (!visitor || visitor !== normalizeMemberEmail_(Session.getEffectiveUser().getEmail()) ||
        (binding.mode !== 'unbound' && visitor !== binding.owner)) throw new Error('OWNER_ONLY');
    assertPrivateParent_(ss, visitor);
    binding.owner = visitor;
    return { ss, binding, recorded };
  } catch (e) {
    throw new Error(e.message === 'OWNER_ONLY' ? 'OWNER_ONLY' : 'IDENTITY_UNAVAILABLE');
  }
}

/** Read-only setup preflight. Omit the installer identity and account change secret from the result. */
function inspectInstaller_() {
  const { ss, binding } = verifyInstaller_();
  return { ss, source: binding.source, mode: binding.mode };
}

/** First-time setup only. Editing stays disabled even when explicitly invoked from the parent menu. */
function bindInstaller_() {
  const lock = acquireLock_();
  try {
    prepareInstaller_('new', true);
  } finally {
    lock.releaseLock();
  }
}

/**
 * Under one lock, call prepareInstaller_('new'|'legacy'), initialize and verify, then call activateInstaller_ with the same argument.
 * Bind the installer first so only that installer can resume an interrupted write to the parent.
 */
function prepareInstaller_(source, firstOnly) {
  const { ss, binding, recorded } = verifyInstaller_();
  const mode = binding.mode;
  if (source !== binding.source) throw new Error('MIGRATION_REQUIRED');
  if (mode === 'members' || (firstOnly && mode !== 'unbound')) throw new Error('EDIT_FORBIDDEN');
  if (mode === 'migrating') return ss;
  const props = PropertiesService.getScriptProperties();
  if (mode === 'unbound') {
    binding.actorSecret = Utilities.getUuid();
    if (typeof binding.actorSecret !== 'string' || !binding.actorSecret.trim()) throw new Error('IDENTITY_UNAVAILABLE');
    binding.mode = 'binding';
    props.setProperty(INSTALLER_BINDING_KEY, JSON.stringify(binding));
  }
  if (!recorded) {
    ss.addDeveloperMetadata(INSTALLER_BINDING_KEY, installerRecord_(binding), SpreadsheetApp.DeveloperMetadataVisibility.DOCUMENT);
    SpreadsheetApp.flush();
  }
  binding.mode = 'migrating';
  props.setProperty(INSTALLER_BINDING_KEY, JSON.stringify(binding));
  return ss;
}

/** Call this last under the same lock after verifying ownership records and shutdown of legacy access paths. */
function activateInstaller_(source) {
  const { ss, binding } = verifyInstaller_();
  if (binding.mode !== 'migrating' || source !== binding.source) throw new Error('EDIT_FORBIDDEN');
  readMemberRoster_(ss);
  binding.mode = 'members';
  PropertiesService.getScriptProperties().setProperty(INSTALLER_BINDING_KEY, JSON.stringify(binding));
}

/** Ignore browser claims. Use actorKey only to detect account changes in the same tab. */
function resolveActor_() {
  const unavailable = { role: 'viewer', code: 'IDENTITY_UNAVAILABLE' };
  const forbidden = { role: 'viewer', code: 'EDIT_FORBIDDEN' };
  try {
    const visitor = normalizeMemberEmail_(Session.getActiveUser().getEmail());
    if (!visitor) return unavailable;
    const script = readScriptBinding_(false);
    const { binding } = script;
    if (normalizeMemberEmail_(Session.getEffectiveUser().getEmail()) !== binding.owner) return unavailable;
    if (binding.mode !== 'members') return forbidden;
    // Even if parent, sharing or roster reads fail, we can still check whether the draft belongs to the same user.
    const actorKey = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(visitor, binding.actorSecret));
    if (!actorKey) return unavailable;
    unavailable.actorKey = actorKey;
    const { ss } = readTourBinding_(false, script);
    assertPrivateParent_(ss, binding.owner);
    const { members, groups } = readMemberRoster_(ss);
    if (!Array.isArray(members) || !Array.isArray(groups) ||
        members.some(row => normalizeMemberEmail_(row.email) === binding.owner)) return unavailable;
    const matches = members.filter(row => normalizeMemberEmail_(row.email) === visitor);
    if (matches.length > 1) return unavailable;
    if (visitor === binding.owner) return { role: 'owner', memberId: 'owner', groupId: '', scope: 'all', actorKey };
    // Distinguish a suspended user from a different unregistered user to keep the previous draft private.
    forbidden.actorKey = actorKey;
    const member = matches[0];
    if (!member) return forbidden;
    const { memberId, groupId, scope } = member;
    if (!memberId || memberId === 'owner' || !['self', 'group', 'all'].includes(scope)) return unavailable;
    if (member.disabled !== false) return forbidden;
    if (groupId) {
      const group = groups.find(row => row.groupId === groupId);
      if (!group || group.disabled !== false) return forbidden;
    }
    return { role: 'editor', memberId, groupId, scope, actorKey };
  } catch (e) {
    if (unavailable.actorKey && e && e.message === 'ACCESS_CHECK_FAILED') unavailable.code = 'ACCESS_CHECK_FAILED';
    return unavailable;
  }
}

/** Edit entry point only. Use the identifier solely to detect account changes. */
function getEditAccess_() {
  const actor = resolveActor_();
  const canManage = actor.role === 'owner';
  const canEdit = canManage || actor.role === 'editor';
  return { canEdit, canManage, actorKey: canEdit ? actor.actorKey : '' };
}

const EDIT_ACTIONS_ = [
  'loadHotspots', 'saveHotspot', 'updateHotspot', 'deleteHotspot', 'getAudioVendorBundle'
];
const OWNER_ACTIONS_ = [
  'members.manage', 'classroom.read', 'getSceneSettings', 'updateSceneSettings',
  'setHomeScene', 'reorderScenes', 'prepareSceneThumbnail', 'getImageFileProperties',
  'getHotspotFolderUrlForEdit', 'getHotspotPhotoFolderUrlForEdit', 'getHotspotAudioFolderUrlForEdit',
  'uploadImageToDrive', 'deleteImageFile', 'updateStudentSheetDropdowns',
  'bulkImportStudentSheet', 'importDataFromStudentSheet'
];

/** Call under the write lock. For existing hotspots, also check the current user against the stored ownership record. */
function requireAction_(action, target) {
  const ownerOnly = OWNER_ACTIONS_.includes(action);
  if ((!ownerOnly && !EDIT_ACTIONS_.includes(action)) ||
      !target || typeof target.__actor !== 'string' || !target.__actor ||
      target.__editToken !== undefined || target.editKey !== undefined) {
    throw new Error('EDIT_FORBIDDEN');
  }
  const actor = resolveActor_();
  if (actor.actorKey && target.__actor !== actor.actorKey) throw new Error('ACCOUNT_CHANGED');
  if (!actor.actorKey || (actor.role !== 'owner' && actor.role !== 'editor')) {
    throw new Error(actor.code || 'EDIT_FORBIDDEN');
  }
  if (ownerOnly && actor.role !== 'owner') throw new Error('OWNER_ONLY');
  return actor;
}

// Propagate access denials to the RPC caller before mapping other errors to generic Drive or Sheets failures.
function rethrowAccessError_(error) {
  if (/^(IDENTITY_UNAVAILABLE|ACCOUNT_CHANGED|ACCESS_CHECK_FAILED|EDIT_FORBIDDEN|OWNER_ONLY)$/.test(error.message)) throw error;
}

/** Menu actions require both the parent UI and the installer of the migrated tour. */
function getOwnerMenuContainer_() {
  const ss = getSpreadsheetMenuContainer_();
  if (resolveActor_().role !== 'owner') throw new Error('OWNER_ONLY');
  return ss;
}
// Store only in the private parent spreadsheet. Use row numbers only from the read immediately before a write.
const MEMBER_ROSTER_HEADERS = {
  groups: ['groupId', 'name', 'disabled'],
  members: ['memberId', 'email', 'groupId', 'scope', 'disabled']
};

function checkMemberRoster_(condition) {
  if (!condition) throw new Error('ROSTER_CHANGED');
}

// Setup and migration only. The caller must verify the installer and hold one lock throughout initialization.
function createMemberRoster_(ss) {
  let file;
  try {
    file = Drive.Files.get(ss.getId(), { fields: 'ownedByMe,shared' });
  } catch (error) {
    throw new Error('OWNER_ONLY');
  }
  if (!file || file.ownedByMe !== true || file.shared !== false) throw new Error('OWNER_ONLY');
  const names = Object.keys(MEMBER_ROSTER_HEADERS);
  // If either sheet has entries, check for missing data instead of creating an empty replacement sheet.
  for (const name of names) {
    const sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() > 1) return readMemberRoster_(ss);
  }
  for (const name of names) {
    const sheet = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sheet.getLastRow() === 0) {
      const header = MEMBER_ROSTER_HEADERS[name];
      sheet.getRange(1, 1, 1, header.length).setValues([header]);
    }
  }
  return readMemberRoster_(ss);
}

function rosterEmail_(value) {
  const email = typeof value === 'string' && normalizeMemberEmail_(value);
  return email && email.length <= 254 && !/^[=+\-@']|[\x00-\x1f\x7f]/.test(email) ? email : '';
}

function validRosterId_(id) {
  return typeof id === 'string' && /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,127}$/.test(id) && id !== 'owner';
}

function validRosterGroupName_(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 100 &&
    name.trim() === name && !/^[=+\-@']|[\x00-\x1f\x7f]/.test(name);
}

function checkRosterAccess_(groupIds, groupId, scope) {
  checkMemberRoster_((groupId === '' || groupIds.has(groupId)) && ['self', 'group', 'all'].includes(scope));
}

function readRosterRows_(ss, name) {
  const header = MEMBER_ROSTER_HEADERS[name];
  let rows, formulas;
  try {
    const sheet = ss.getSheetByName(name);
    if (sheet) {
      const range = sheet.getDataRange();
      rows = range.getValues();
      formulas = range.getFormulas();
    }
  } catch (error) {
    // Distinguish read failures from confirmed missing or inconsistent roster data.
    throw new Error('ACCESS_CHECK_FAILED');
  }
  checkMemberRoster_(rows && formulas);
  checkMemberRoster_(rows.length && rows[0].length === header.length &&
    header.every((key, i) => key === rows[0][i]));
  checkMemberRoster_(!formulas.some(row => row.some(Boolean)));
  return rows.slice(1);
}

function readMemberRoster_(ss) {
  try {
    const groupIds = new Set();
    const groups = readRosterRows_(ss, 'groups').map(([groupId, name, disabled]) => {
      checkMemberRoster_(validRosterId_(groupId) && !groupIds.has(groupId) &&
        validRosterGroupName_(name) && typeof disabled === 'boolean');
      groupIds.add(groupId);
      return { groupId, name, disabled };
    });
    const memberIds = new Set();
    const emails = new Set();
    const members = readRosterRows_(ss, 'members').map(([memberId, value, groupId, scope, disabled]) => {
      const email = rosterEmail_(value);
      checkMemberRoster_(validRosterId_(memberId) && !memberIds.has(memberId) &&
        email && !emails.has(email) && typeof disabled === 'boolean');
      checkRosterAccess_(groupIds, groupId, scope);
      memberIds.add(memberId);
      emails.add(email);
      return { memberId, email, groupId, scope, disabled };
    });
    return { members, groups };
  } catch (error) {
    if (error && error.message === 'ACCESS_CHECK_FAILED') throw error;
    throw new Error('ROSTER_CHANGED');
  }
}

// Use only to detect conflicts with the displayed data. Never treat this as proof of identity or access.
function rosterRevision_(value) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256, JSON.stringify(value), Utilities.Charset.UTF_8));
}

function rosterSnapshot_(roster) {
  return { members: roster.members, groups: roster.groups, revision: rosterRevision_(roster) };
}

function listMembers(payload) {
  requireAction_('members.manage', payload);
  return rosterSnapshot_(readMemberRoster_(getTourSpreadsheet_()));
}

function changeMemberRoster_(payload, change) {
  requireAction_('members.manage', payload);
  const lock = acquireLock_();
  try {
    requireAction_('members.manage', payload);
    const ss = getTourSpreadsheet_();
    const roster = readMemberRoster_(ss);
    const result = change(ss, roster);
    return Object.assign(rosterSnapshot_(readMemberRoster_(ss)), result);
  } finally {
    lock.releaseLock();
  }
}

function writeRosterRows_(ss, name, row, column, values) {
  try {
    const sheet = ss.getSheetByName(name);
    try {
      // Store group names as text even if they resemble numbers or dates.
      if (name === 'groups') sheet.getRange(row, 2).setNumberFormat('@');
      sheet.getRange(row, column, values.length, values[0].length).setValues(values);
    } finally {
      SpreadsheetApp.flush();
    }
  } catch (error) {
    // Avoid repeating a write after a lost response. Have the UI reload the list to verify the result.
    readMemberRoster_(ss);
    throw new Error('ROSTER_CHANGED');
  }
}

function updateMember(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    checkMemberRoster_(payload.revision === rosterRevision_(roster) &&
      payload.role === undefined && payload.email === undefined);
    checkMemberRoster_(payload.disabled === undefined ||
      (payload.scope === undefined && payload.groupId === undefined));
    const index = roster.members.findIndex(member => member.memberId === payload.memberId);
    checkMemberRoster_(index >= 0);
    const current = roster.members[index];
    const { groupId = current.groupId, scope = current.scope, disabled = current.disabled } = payload;
    checkRosterAccess_(new Set(roster.groups.map(g => g.groupId)), groupId, scope);
    checkMemberRoster_(typeof disabled === 'boolean');
    writeRosterRows_(ss, 'members', index + 2, 3, [[groupId, scope, disabled]]);
  });
}

function updateGroup(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    checkMemberRoster_(payload.revision === rosterRevision_(roster));
    if (payload.groupId === undefined) {
      checkMemberRoster_(validRosterGroupName_(payload.name) && payload.disabled === undefined);
      const groupId = Utilities.getUuid();
      checkMemberRoster_(validRosterId_(groupId) && !roster.groups.some(g => g.groupId === groupId));
      writeRosterRows_(ss, 'groups', roster.groups.length + 2, 1, [[groupId, payload.name, false]]);
      return;
    }
    checkMemberRoster_(payload.disabled === undefined || payload.name === undefined);
    const index = roster.groups.findIndex(group => group.groupId === payload.groupId);
    checkMemberRoster_(index >= 0);
    const current = roster.groups[index];
    const { name = current.name, disabled = current.disabled } = payload;
    checkMemberRoster_(validRosterGroupName_(name) && typeof disabled === 'boolean');
    writeRosterRows_(ss, 'groups', index + 2, 2, [[name, disabled]]);
  });
}

function memberImportPlan_(payload, roster) {
  const { groupId = '', scope = 'self', courseId, students } = payload;
  checkRosterAccess_(new Set(roster.groups.map(g => g.groupId)), groupId, scope);
  checkMemberRoster_(payload.role === undefined);

  let emails = payload.emails;
  let selection = null;
  if (courseId !== undefined || students !== undefined) {
    checkMemberRoster_(emails === undefined && typeof courseId === 'string' && courseId && Array.isArray(students));
    emails = verifiedClassroomEmails_(payload);
    selection = [courseId, students.map(student => [student.id, student.email])];
  }
  checkMemberRoster_(Array.isArray(emails));

  // Count the installer as registered only after members.manage confirms their identity.
  let installer;
  try {
    installer = rosterEmail_(Session.getActiveUser().getEmail());
  } catch (error) {
    throw new Error('IDENTITY_UNAVAILABLE');
  }
  if (!installer) throw new Error('IDENTITY_UNAVAILABLE');
  const registered = new Set(roster.members.map(m => m.email));
  registered.add(installer);
  const seen = new Set();
  const plan = { newEmails: [], existingEmails: [], duplicates: [], invalid: [], groupId, scope };
  for (const value of emails) {
    checkMemberRoster_(typeof value === 'string');
    const email = rosterEmail_(value);
    if (!email) plan.invalid.push(value);
    else if (seen.has(email)) plan.duplicates.push(email);
    else {
      seen.add(email);
      if (registered.has(email)) plan.existingEmails.push(email);
      else plan.newEmails.push(email);
    }
  }
  plan.confirmation = rosterRevision_([roster, selection, plan]);
  return plan;
}

function previewMemberImport(payload) {
  requireAction_('members.manage', payload);
  return memberImportPlan_(payload, readMemberRoster_(getTourSpreadsheet_()));
}

function commitMemberImport(payload) {
  return changeMemberRoster_(payload, (ss, roster) => {
    const plan = memberImportPlan_(payload, roster);
    checkMemberRoster_(payload.confirmation === plan.confirmation);
    const ids = new Set(roster.members.map(member => member.memberId));
    const rows = plan.newEmails.map(email => {
      const memberId = Utilities.getUuid();
      checkMemberRoster_(validRosterId_(memberId) && !ids.has(memberId));
      ids.add(memberId);
      return [memberId, email, plan.groupId, plan.scope, false];
    });
    if (rows.length) writeRosterRows_(ss, 'members', roster.members.length + 2, 1, rows);
    return { added: rows.length };
  });
}
/**
 * Return candidates only after fetching every page. API exceptions may contain personal information.
 * An empty list may omit the repeated field entirely.
 */
function readClassroomPages_(key, options, list, project) {
  const result = [];
  const ids = new Set();
  const tokens = new Set();
  try {
    // Access the optional advanced service only when reading data after authorization.
    const courses = Classroom.Courses;
    while (true) {
      const page = list(courses, options);
      if (!page || typeof page !== 'object' || Array.isArray(page) || page.error) throw new Error();
      const items = page[key] === undefined ? [] : page[key];
      if (!Array.isArray(items)) throw new Error();
      for (const item of items) {
        const candidate = project(item);
        const id = candidate.id;
        if (typeof id !== 'string' || !id.trim() || ids.has(id)) throw new Error();
        ids.add(id);
        result.push(candidate);
      }
      const token = page.nextPageToken;
      if (token === undefined || token === '') return result;
      if (typeof token !== 'string' || tokens.has(token)) throw new Error();
      tokens.add(token);
      options.pageToken = token;
    }
  } catch (error) {
    throw new Error('CLASSROOM_UNAVAILABLE');
  }
}

function listClassroomCourses(payload) {
  requireAction_('classroom.read', payload);
  const courses = readClassroomPages_('courses', {
    teacherId: 'me',
    courseStates: ['ACTIVE'],
    fields: 'nextPageToken,courses(id,name,section)'
  }, (api, options) => api.list(options), course => ({
    id: course.id,
    name: course.name || '',
    section: course.section || ''
  }));
  return { courses };
}

function listClassroomStudents(payload) {
  const { courses } = listClassroomCourses(payload);
  const courseId = payload && payload.courseId;
  if (!courses.some(course => course.id === courseId)) throw new Error('ROSTER_CHANGED');

  const students = readClassroomPages_('students', {
    fields: 'nextPageToken,students(userId,profile(name(fullName),emailAddress))'
  }, (api, options) => api.Students.list(courseId, options), student => {
    const profile = student.profile;
    const candidate = { id: student.userId, name: profile.name?.fullName || '' };
    const address = typeof profile.emailAddress === 'string' ? profile.emailAddress.trim() : '';
    if (/^[-+']/.test(address)) {
      // Replace only the first character to preserve length during validation. Never use the replacement for candidates or registration.
      if (!normalizeMemberEmail_('a' + address.slice(1))) throw new Error();
      return { ...candidate, email: address.toLowerCase(), unsupported: true };
    }
    const email = normalizeMemberEmail_(address);
    if (!email) throw new Error();
    return { ...candidate, email };
  });
  return { students };
}

/** Recheck teaching assignments, enrollment and email at both registration preview and confirmation. */
function verifiedClassroomEmails_(payload) {
  const { students } = listClassroomStudents(payload);
  const selected = payload.students;
  if (!Array.isArray(selected) || !selected.length) throw new Error('ROSTER_CHANGED');
  const remaining = new Map(students.filter(student => !student.unsupported)
    .map(student => [student.id, student.email]));
  const emails = [];
  for (const item of selected) {
    const email = item && remaining.get(item.id);
    if (!email || typeof item.email !== 'string' || normalizeMemberEmail_(item.email) !== email) {
      throw new Error('ROSTER_CHANGED');
    }
    remaining.delete(item.id);
    emails.push(email);
  }
  return emails;
}
// Shared between the Sheets UI and the browser. Values are never parsed as templates.
function formatI18nMessage_(message, params) {
  if (!message) return '';
  const values = params || {};
  const text = typeof message === 'string' ? message : message[values.count === 1 ? 'one' : 'other'];
  return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (token, name) {
    return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : token;
  });
}

// The caller passes the server's existing edit decision, never a URL scope.
function webLanguageScope_(access) {
  if (!access || access.canEdit !== true) return 'view';
  return access.canManage === true ? 'manage' : 'edit';
}

function getI18nBundle_(scope, includePack = true) {
  const english = getEnglishMessages_();
  const en = Object.create(null);
  for (const [id, text] of english) {
    if (id.startsWith('common.') ||
        (scope === 'server' ? id.startsWith('server.') : id.startsWith('view.')) ||
        (id.startsWith('edit.') && (scope === 'manage' ||
          (scope === 'edit' && !id.startsWith('edit.manage.'))))) {
      en[id] = text;
    }
  }
  let pack = null;
  if (includePack && typeof hemisphereLanguagePack_ === 'function') {
    try {
      const candidate = hemisphereLanguagePack_();
      if (candidate && candidate.language === 'ja' &&
          typeof candidate.label === 'string' && candidate.label.trim()) {
        // Check the entire pack before selecting the subset needed for this page.
        validateI18nMessages_(english, candidate.messages, true);
        const translations = new Map(candidate.messages);
        const messages = Object.create(null);
        for (const id of Object.keys(en)) messages[id] = translations.get(id) || en[id];
        pack = { language: 'ja', label: candidate.label, messages };
      }
    } catch (_) {
      // A broken optional translation must not prevent English startup.
    }
  }
  return { en, pack };
}

function getMessages_(scope, language) {
  const { en, pack } = getI18nBundle_(scope, language === 'ja');
  return pack ? pack.messages : en;
}

function getI18nJson_(scope) {
  return JSON.stringify(getI18nBundle_(scope)).replace(/[<>&\u2028\u2029]/g, function (character) {
    return '\\u' + character.charCodeAt(0).toString(16).padStart(4, '0');
  });
}

// Compatibility detail for older RPC clients. Only use with fixed, non-personal validation text.
class RpcValidationError_ extends Error {}

function rpcErrorText_(error, fallback) {
  return error instanceof RpcValidationError_ ? error.message : fallback;
}

// Treat formulas that return empty strings as unknown headers and exclude them from repairs.
function readSheetHeaders_(sheet, width) {
  const range = sheet.getRange(1, 1, 1, width);
  const cells = range.getValues()[0].map(cell => String(cell).trim());
  if (!cells.includes('')) return cells;
  const formulas = range.getFormulas()[0];
  return cells.map((cell, index) => cell || formulas[index]);
}

// Headers are shared data. Repair only if all nonblank columns match one language and column order.
function matchSheetHeaders_(current, english, japanese, allowBlanks, positions) {
  const matches = [english, japanese].filter(function(headers) {
    return current.every(function(cell, index) {
      return (allowBlanks && !cell) || cell === headers[positions ? positions[index] : index];
    });
  });
  return matches.length === 1 ? matches[0] : null;
}

function fillSheetHeaders_(sheet, current, headers) {
  if (!current.length) {
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
    return;
  }
  headers.forEach(function(header, index) {
    if (!current[index]) sheet.getRange(1, index + 1).setValue(header);
  });
}

function readSheetFormat_(sheet, english, japanese, name) {
  const width = sheet.getLastColumn();
  const current = width ? readSheetHeaders_(sheet, Math.min(width, english.length)) : [];
  const headers = width ? matchSheetHeaders_(current, english, japanese, true) : english;
  if (!headers) throw new Error(name + 'シートのヘッダーが想定と異なります。');
  return { current, headers, hasExtraColumns: width > english.length };
}

function configSheetFormat_(sheet) {
  const format = readSheetFormat_(sheet, CONFIG_HEADERS, CONFIG_HEADERS_JA, 'config');
  format.descriptions = format.headers === CONFIG_HEADERS_JA ? CONFIG_DESCRIPTIONS_JA : CONFIG_DESCRIPTIONS;
  return format;
}

/**
 * Create the initial headers and base rows in config.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 */
function initializeConfigSheet_(sheet) {
  return repairConfigSheet_(sheet);
}

/**
 * Read config values and formulas in bulk. Preserve formula text when rearranging rows.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {Array<{rowNumber:number,key:string,value:*,description:*,cells:Array<*>}>}
 */
function readConfigRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const range = sheet.getRange(2, 1, lastRow - 1, 3);
  const values = range.getValues();
  const formulas = range.getFormulas();

  return values.map(function(row, index) {
    const rowFormulas = formulas[index] || [];
    const cells = row.map(function(value, columnIndex) {
      return rowFormulas[columnIndex] || (typeof value === 'string' ? protectSceneDisplayNameForSheet_(value) : value);
    });
    return {
      rowNumber: index + 2,
      key: String(row[0] || '').trim(),
      value: row[1],
      description: row[2],
      cells: cells
    };
  });
}

// Keep existing keys in place if columns D onward contain user notes or formulas.
// Restore retained rows to their original positions, clear only A:C for removed rows and append new keys.
function alignConfigRows_(existing, rows) {
  const byKey = new Map();
  const aligned = existing.map(function(row) {
    const key = String(row.cells[0]);
    if (!key) return row.cells; // Preserve descriptions and notes even on rows without a settings key.
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
    return ['', '', ''];
  });
  for (const cells of rows) {
    const key = String(cells[0]);
    if (!key) continue;
    const candidates = byKey.get(key);
    if (!candidates || !candidates.length) {
      aligned.push(cells);
      continue;
    }
    // For duplicate keys, prefer the original row containing the value chosen during repair.
    const index = candidates.findIndex(row => row.cells[1] === cells[1]);
    const [original] = candidates.splice(Math.max(index, 0), 1);
    aligned[original.rowNumber - 2] = cells;
  }
  return aligned;
}

/**
 * Replace config data rows in bulk.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {Array<Array<*>>} rows
 * @param {Object=} format Headers already checked during this repair
 * @param {Array<Object>=} existing Rows read during this repair
 */
function writeConfigRows_(sheet, rows, format, existing) {
  const layout = format || configSheetFormat_(sheet);
  if (layout.hasExtraColumns) rows = alignConfigRows_(existing || readConfigRows_(sheet), rows);
  const previousLastRow = sheet.getLastRow();
  const requiredRows = rows.length + 1;
  if (requiredRows > previousLastRow) {
    // Add only missing space at the end, keeping notes, formula references and migration recovery locations in place.
    const maxRows = sheet.getMaxRows();
    if (requiredRows > maxRows) sheet.insertRowsAfter(maxRows, requiredRows - maxRows);
  }
  fillSheetHeaders_(sheet, layout.current, layout.headers);
  sheet.getRange(1, 1, 1, CONFIG_HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#E8F0FE');

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, CONFIG_HEADERS.length).setValues(rows);
  }
  if (previousLastRow > requiredRows) {
    sheet.getRange(requiredRows + 1, 1, previousLastRow - requiredRows, CONFIG_HEADERS.length).clearContent();
  }

  sheet.setColumnWidth(1, 200);
  sheet.setColumnWidth(2, 420);
  sheet.setColumnWidth(3, 420);
  sheet.setFrozenRows(1);
}

/**
 * Repair base config entries in order. If extra columns exist, append missing items without moving existing rows.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {{ addedKeys:Array<string>, removedDuplicateKeys:Array<string> }}
 */
function repairConfigSheet_(sheet) {
  const format = configSheetFormat_(sheet);
  const existingRows = readConfigRows_(sheet);
  const addedKeys = [];
  const removedDuplicateKeys = [];
  const primaryRows = [];

  CONFIG_PRIMARY_KEYS.forEach(function(key) {
    const matches = existingRows.filter(function(row) { return row.key === key; });
    let selected = null;
    for (let i = 0; i < matches.length; i++) {
      if (String(matches[i].cells[1] || '').trim()) {
        selected = matches[i];
        break;
      }
    }
    if (!selected && matches.length > 0) selected = matches[0];

    if (!selected) {
      addedKeys.push(key);
      primaryRows.push([key, '', format.descriptions[key]]);
      return;
    }

    if (matches.length > 1) removedDuplicateKeys.push(key);
    primaryRows.push([
      selected.cells[0],
      selected.cells[1] == null ? '' : selected.cells[1],
      selected.cells[2] === '' ? format.descriptions[key] : selected.cells[2]
    ]);
  });

  const otherRows = existingRows
    .filter(function(row) {
      return CONFIG_PRIMARY_KEYS.indexOf(row.key) === -1 && row.cells.some(cell => cell !== '');
    })
    .map(function(row) { return row.cells.slice(0, CONFIG_HEADERS.length); });

  writeConfigRows_(sheet, primaryRows.concat(otherRows), format, existingRows);
  return { addedKeys: addedKeys, removedDuplicateKeys: removedDuplicateKeys };
}

/**
 * Get the config sheet or create it if missing.
 *
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getOrCreateConfigSheet_() {
  const ss = getAppSpreadsheet_();
  let sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(CONFIG_SHEET_NAME);
    initializeConfigSheet_(sheet);
  }
  return sheet;
}

/**
 * Return the row for a config key, or 0 if missing.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {string} key
 * @returns {number}
 */
function findConfigRow_(sheet, key) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;

  const keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (let i = 0; i < keys.length; i++) {
    if (String(keys[i][0]).trim() === key) {
      return i + 2;
    }
  }
  return 0;
}

/**
 * Look up a key in previously loaded config rows.
 *
 * @param {Array<Object>} rows
 * @param {string} key
 * @returns {Object|null}
 */
function findConfigSnapshotRow_(rows, key) {
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].key === key) return rows[i];
  }
  return null;
}

/**
 * Set a value in config.
 *
 * @param {string} key
 * @param {string} value
 * @param {string=} description Description for new rows only
 */
function setConfigValue_(key, value, description) {
  const sheet = getOrCreateConfigSheet_();
  setConfigValueInSheet_(sheet, key, value, description);
}

/**
 * Update a value in the supplied config sheet.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {string} key
 * @param {*} value
 * @param {string=} description Description for new rows only
 * @returns {string|undefined} Description for an appended row. Existing rows receive only a value update.
 */
function setConfigValueInSheet_(sheet, key, value, description) {
  const format = configSheetFormat_(sheet);
  fillSheetHeaders_(sheet, format.current, format.headers);
  const row = findConfigRow_(sheet, key);
  if (!row) {
    const addedDescription = description || format.descriptions[key] || '';
    sheet.appendRow([key, value, addedDescription]);
    return addedDescription;
  }
  sheet.getRange(row, 2).setValue(value);
}

/** Build a readable Drive URL from the canonical hotspot attachment folder ID. */
function buildHotspotFolderUrl_(folderId) {
  const normalizedId = String(folderId || '').trim();
  if (!normalizedId) return '';
  if (!/^[A-Za-z0-9_-]+$/.test(normalizedId)) {
    throw new Error('正式なホットスポット添付フォルダIDが不正です。');
  }
  return 'https://drive.google.com/drive/folders/' + normalizedId;
}

/**
 * Remove legacy subfolder URL rows only if blank or equal to the canonical subfolder URL.
 * Keep user edits that differ from the canonical URL and return a warning.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {{photoFolder:Object,audioFolder:Object}} structure
 * @returns {{removed:number,warnings:Array<string>}}
 */
function removeVerifiedLegacyHotspotFolderUrlRows_(sheet, structure) {
  if (!sheet || !structure || !structure.photoFolder || !structure.audioFolder) {
    return { removed: 0, warnings: [] };
  }
  const expectedByKey = {};
  expectedByKey[HOTSPOT_PHOTO_FOLDER_URL_CONFIG_KEY] = buildHotspotFolderUrl_(structure.photoFolder.getId());
  expectedByKey[HOTSPOT_AUDIO_FOLDER_URL_CONFIG_KEY] = buildHotspotFolderUrl_(structure.audioFolder.getId());
  const rows = readConfigRows_(sheet);
  const keepRows = [];
  const warnings = [];
  let removed = 0;
  rows.forEach(function(row) {
    if (!Object.prototype.hasOwnProperty.call(expectedByKey, row.key)) {
      keepRows.push(row.cells.slice(0, CONFIG_HEADERS.length));
      return;
    }
    const value = String(row.cells[1] == null ? '' : row.cells[1]).trim();
    if (!value || value === expectedByKey[row.key]) {
      removed += 1;
      return;
    }
    keepRows.push(row.cells.slice(0, CONFIG_HEADERS.length));
    warnings.push(row.key + ' に想定外の旧URL値があるため削除せず保持しました。');
  });
  if (removed > 0) writeConfigRows_(sheet, keepRows);
  return { removed: removed, warnings: warnings };
}

/** Sync display URLs in config using only the canonical root ID. */
function syncHotspotFolderUrlConfig_(folderId, sheet, structure) {
  const url = buildHotspotFolderUrl_(folderId);
  try {
    const configSheet = sheet || getOrCreateConfigSheet_();
    repairConfigSheet_(configSheet);
    setConfigValueInSheet_(configSheet, HOTSPOT_FOLDER_URL_CONFIG_KEY, url);
    const cleanup = structure
      ? removeVerifiedLegacyHotspotFolderUrlRows_(configSheet, structure)
      : { removed: 0, warnings: [] };
    return { success: true, url: url, warnings: cleanup.warnings, removedLegacyRows: cleanup.removed };
  } catch (e) {
    console.error('HotspotフォルダURLのconfig同期エラー');
    return {
      success: false,
      url: url,
      warnings: [],
      warning: 'Hotspotフォルダ構成を確認できましたが、configのフォルダURLを同期できませんでした。'
    };
  }
}

/** Support legacy internal callers without updating canonical config entries. */
function buildHotspotPhotoFolderUrl_(folderId) { return buildHotspotFolderUrl_(folderId); }
function buildHotspotAudioFolderUrl_(folderId) { return buildHotspotFolderUrl_(folderId); }

/**
 * Ensure config has a WEB_APP_URL row and preserve any existing value.
 */
function ensureWebAppUrlConfig_() {
  const sheet = getOrCreateConfigSheet_();
  const existed = findConfigRow_(sheet, WEB_APP_URL_CONFIG_KEY) !== 0;
  repairConfigSheet_(sheet);
  return { created: !existed };
}

/**
 * Normalize the web app URL.
 *
 * @param {string} value
 * @returns {string}
 */
function normalizeWebAppUrl_(value) {
  let url = String(value || '').trim();
  if (!url) return '';

  const hashIndex = url.indexOf('#');
  if (hashIndex !== -1) url = url.slice(0, hashIndex);
  const queryIndex = url.indexOf('?');
  if (queryIndex !== -1) url = url.slice(0, queryIndex);
  url = url.trim();

  if (url.length > 1 && url.charAt(url.length - 1) === '/') {
    url = url.slice(0, -1);
  }

  url = url.replace(
    /^https:\/\/script\.google\.com\/a\/([^/]+)\/macros\/s\/([^/]+)\/(exec|dev)$/i,
    'https://script.google.com/a/macros/$1/s/$2/$3'
  );

  return /^https:\/\/[^\s/?#]+(?:\/[^\s?#]*)?\/exec$/i.test(url) ? url : '';
}

/**
 * Return the web app URL for generating share links.
 * Use only a valid /exec URL entered directly in config.
 *
 * @param {Object=} appConfig
 * @returns {string}
 */
function getConfiguredWebAppUrl_(appConfig) {
  try {
    const config = appConfig || getAppConfig_();
    return normalizeWebAppUrl_(config[WEB_APP_URL_CONFIG_KEY] || '');
  } catch (e) {
    return '';
  }
}

/**
 * Return the cache key for a folder listing.
 *
 * @param {string} folderId
 * @returns {string}
 */
function getFolderListCacheKey_(folderId) {
  return FOLDER_LIST_CACHE_PREFIX + String(folderId || '');
}

/**
 * Read a folder listing from CacheService.
 *
 * @param {string} folderId
 * @returns {{ images: Array }|null}
 */
function getCachedFolderList_(folderId) {
  if (!folderId) return null;
  try {
    const cached = CacheService.getScriptCache().get(getFolderListCacheKey_(folderId));
    if (!cached) return null;
    const parsed = JSON.parse(cached);
    return parsed && Array.isArray(parsed.images) ? parsed : null;
  } catch (e) {
    return null;
  }
}

/**
 * Save a folder listing in CacheService. Let the caller continue on failure.
 *
 * @param {string} folderId
 * @param {{ images: Array }} result
 */
function setCachedFolderList_(folderId, result) {
  if (!folderId || !result || !Array.isArray(result.images)) return;
  try {
    CacheService.getScriptCache().put(
      getFolderListCacheKey_(folderId),
      JSON.stringify(result),
      FOLDER_LIST_CACHE_TTL_SECONDS
    );
  } catch (e) {
    // Continue normally if the cache entry exceeds the size limit or the write otherwise fails.
  }
}

/**
 * Clear the folder listing cache and report success or failure without interrupting edits.
 *
 * @param {string} folderId
 * @returns {boolean}
 */
function invalidateFolderListCache_(folderId) {
  if (!folderId) return true;
  try {
    CacheService.getScriptCache().remove(getFolderListCacheKey_(folderId));
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * Clear the listing cache for the folder containing a Drive file.
 *
 * @param {GoogleAppsScript.Drive.File} file
 */
function invalidateContainingFolderListCache_(file) {
  if (!file) return;
  try {
    const parents = file.getParents();
    while (parents.hasNext()) {
      invalidateFolderListCache_(parents.next().getId());
    }
  } catch (e) {
    // ignore
  }
}

// ============================================================
//  Core scenes sheet operations
// ============================================================

/**
 * Set up input aids in scenes while preserving existing values and formulas.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 */
function applyScenesDataValidations_(sheet) {
  const applyRows = Math.max(sheet.getMaxRows() - 1, 1);
  const typeRule = SpreadsheetApp.newDataValidation()
    .requireValueInList([SCENE_TYPE_360, SCENE_TYPE_2D], true)
    .setAllowInvalid(false)
    .build();
  const homeRule = SpreadsheetApp.newDataValidation()
    .requireCheckbox()
    .setAllowInvalid(false)
    .build();
  const northOffsetRule = SpreadsheetApp.newDataValidation()
    .requireFormulaSatisfied('=OR(G2="",AND(ISNUMBER(G2),G2>=0,G2<360))')
    .setAllowInvalid(false)
    .build();
  const northOffsetSourceRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['', 'xmp', 'manual', 'none'], true)
    .setAllowInvalid(false)
    .build();

  sheet.getRange(2, 4, applyRows, 1).setDataValidation(typeRule);
  sheet.getRange(2, 5, applyRows, 1).setDataValidation(homeRule);
  sheet.getRange(2, 7, applyRows, 1).setDataValidation(northOffsetRule);
  sheet.getRange(2, 8, applyRows, 1).setDataValidation(northOffsetSourceRule);
}

/**
 * Restore missing scenes headers without moving columns.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {{ repaired:boolean }}
 */
function repairScenesSheet_(sheet) {
  const current = sheet.getRange(1, 1, 1, SCENES_HEADERS.length).getValues()[0];
  const repaired = current.slice();
  let changed = false;
  for (let i = 0; i < SCENES_HEADERS.length; i++) {
    const value = String(current[i] || '').trim();
    if (value && value !== SCENES_HEADERS[i]) {
      throw new Error('scenesシートのヘッダーが想定と異なります（' + (i + 1) + '列目）。');
    }
    if (!value) {
      repaired[i] = SCENES_HEADERS[i];
      changed = true;
    }
  }

  sheet.getRange(1, 1, 1, SCENES_HEADERS.length)
    .setValues([repaired])
    .setFontWeight('bold')
    .setBackground('#E8F0FE');
  sheet.setColumnWidth(1, 220);
  sheet.setColumnWidth(2, 240);
  sheet.setColumnWidth(3, 220);
  sheet.setColumnWidth(4, 100);
  sheet.setColumnWidth(5, 100);
  sheet.setColumnWidth(6, 100);
  sheet.setColumnWidth(7, 120);
  sheet.setColumnWidth(8, 150);
  sheet.setColumnWidth(9, 190);
  sheet.setColumnWidth(10, 190);
  sheet.setFrozenRows(1);
  applyScenesDataValidations_(sheet);
  return { repaired: changed };
}

/**
 * Get the scenes sheet or create it if missing.
 *
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
function getOrCreateScenesSheet_() {
  const ss = getAppSpreadsheet_();
  let sheet = ss.getSheetByName(SCENES_SHEET_NAME);
  if (!sheet) sheet = ss.insertSheet(SCENES_SHEET_NAME);
  repairScenesSheet_(sheet);
  return sheet;
}

/**
 * Return only finite numbers, including zero.
 *
 * @param {*} value
 * @returns {number|null}
 */
function toFiniteNumber_(value) {
  if (value === '' || value == null || typeof value === 'boolean') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  return typeof number === 'number' && isFinite(number) ? number : null;
}

/**
 * Normalize boolean values from Sheets.
 *
 * @param {*} value
 * @returns {boolean}
 */
function toSceneBoolean_(value) {
  if (value === true || value === 1) return true;
  const normalized = String(value == null ? '' : value).trim().toLowerCase();
  return normalized === 'true' || normalized === '1' || normalized === 'yes';
}

/**
 * Normalize explicit scene types only. Return an empty string for unknown types.
 *
 * @param {*} value
 * @returns {string}
 */
function normalizeSceneType_(value) {
  const normalized = String(value == null ? '' : value).trim().toUpperCase();
  if (normalized === SCENE_TYPE_2D) return SCENE_TYPE_2D;
  if (normalized === SCENE_TYPE_360) return SCENE_TYPE_360;
  return '';
}

/**
 * Convert dates, ISO strings and similar values to milliseconds for comparison.
 *
 * @param {*} value
 * @returns {number|null}
 */
function toSceneDateMillis_(value) {
  if (value == null || value === '') return null;
  try {
    if (value && typeof value.getTime === 'function') {
      const time = value.getTime();
      return isFinite(time) ? time : null;
    }
    const parsed = new Date(value).getTime();
    return isFinite(parsed) ? parsed : null;
  } catch (e) {
    return null;
  }
}

/**
 * Convert timestamps to ISO strings for the client.
 *
 * @param {*} value
 * @returns {string}
 */
function toSceneIsoString_(value) {
  const time = toSceneDateMillis_(value);
  return time == null ? '' : new Date(time).toISOString();
}

/** Store scene display names as literal text to prevent Google Sheets from interpreting them as formulas. */
function protectSceneDisplayNameForSheet_(value) {
  const text = String(value == null ? '' : value);
  return text.charAt(0) === '=' ? "'" + text : text;
}

/** Normalize API values that retain the leading apostrophe used to protect literal text. */
function unprotectSceneDisplayNameFromSheet_(value) {
  const text = String(value == null ? '' : value);
  return text.indexOf("'=") === 0 ? text.slice(1) : text;
}

/**
 * Convert a scenes row to an object with named fields.
 *
 * @param {Array<*>} values
 * @param {number} rowNumber
 * @returns {Object}
 */
function sceneValuesToObject_(values, rowNumber) {
  return {
    rowNumber: rowNumber,
    values: values,
    fileId: String(values[SCENE_COLUMN_INDEX.fileId] || '').trim(),
    displayName: unprotectSceneDisplayNameFromSheet_(values[SCENE_COLUMN_INDEX.displayName]),
    parentFolderId: String(values[SCENE_COLUMN_INDEX.parentFolderId] || ''),
    type: normalizeSceneType_(values[SCENE_COLUMN_INDEX.type]),
    isHome: toSceneBoolean_(values[SCENE_COLUMN_INDEX.isHome]),
    displayOrder: toFiniteNumber_(values[SCENE_COLUMN_INDEX.displayOrder]),
    northOffset: toFiniteNumber_(values[SCENE_COLUMN_INDEX.northOffset]),
    northOffsetSource: String(values[SCENE_COLUMN_INDEX.northOffsetSource] || '').trim().toLowerCase(),
    driveUpdatedAt: values[SCENE_COLUMN_INDEX.driveUpdatedAt],
    sceneUpdatedAt: values[SCENE_COLUMN_INDEX.sceneUpdatedAt]
  };
}

/** Check whether a scenes cell contains data. Formulas count regardless of their displayed value. */
function isMeaningfulSceneCell_(value, formula) {
  if (String(formula || '').trim()) return true;
  return value !== '' && value !== null && value !== undefined && value !== false;
}

/** Check whether a scenes row contains data even if it lacks a Drive file ID. */
function isLogicalSceneDataRow_(values, formulas) {
  const rowValues = values || [];
  const rowFormulas = formulas || [];
  for (let i = 0; i < SCENES_HEADERS.length; i++) {
    if (isMeaningfulSceneCell_(rowValues[i], rowFormulas[i])) return true;
  }
  return false;
}

/**
 * Read scenes in bulk and return a file ID index and any existing duplicates.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet=} sheet
 * @returns {{rows:Array<Object>,values:Array<Array<*>>,formulas:Array<Array<string>>,byFileId:Object,duplicateFileIds:Array<string>}}
 */
function readSceneRows_(sheet) {
  const targetSheet = sheet || getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
  if (!targetSheet || targetSheet.getLastRow() <= 1) {
    return {
      rows: [],
      values: [],
      formulas: [],
      byFileId: {},
      duplicateFileIds: [],
      orphanRowNumbers: [],
      logicalLastRow: 1,
      physicalLastRow: targetSheet ? targetSheet.getLastRow() : 0
    };
  }

  const physicalLastRow = targetSheet.getLastRow();
  const range = targetSheet.getRange(2, 1, physicalLastRow - 1, SCENES_HEADERS.length);
  const values = range.getValues();
  let formulas = [];
  try {
    formulas = range.getFormulas();
  } catch (e) {
    throw new Error(
      'scenesシートの数式を安全に取得できません。既存データを保護するため処理を中止しました: ' +
      (e && e.message ? e.message : String(e))
    );
  }
  const writableValues = values.map(function(row, rowIndex) {
    const rowFormulas = formulas[rowIndex] || [];
    return row.map(function(value, columnIndex) {
      if (rowFormulas[columnIndex]) return rowFormulas[columnIndex];
      return columnIndex === SCENE_COLUMN_INDEX.displayName
        ? protectSceneDisplayNameForSheet_(unprotectSceneDisplayNameFromSheet_(value))
        : value;
    });
  });
  const rows = [];
  const byFileId = {};
  const duplicateFileIds = [];
  const orphanRowNumbers = [];
  let logicalLastRow = 1;
  values.forEach(function(rowValues, index) {
    const rowNumber = index + 2;
    const rowFormulas = formulas[index] || [];
    if (!isLogicalSceneDataRow_(rowValues, rowFormulas)) return;
    logicalLastRow = rowNumber;
    const row = sceneValuesToObject_(rowValues, rowNumber);
    if (!row.fileId) {
      orphanRowNumbers.push(rowNumber);
      return;
    }
    rows.push(row);
    if (byFileId[row.fileId]) {
      if (duplicateFileIds.indexOf(row.fileId) === -1) duplicateFileIds.push(row.fileId);
    } else {
      byFileId[row.fileId] = row;
    }
  });

  if (duplicateFileIds.length > 0) {
    console.warn('scenesシートでDriveファイルIDの重複を検出しました:', duplicateFileIds.join(', '));
  }
  return {
    rows: rows,
    values: writableValues.slice(0, Math.max(logicalLastRow - 1, 0)),
    formulas: formulas.slice(0, Math.max(logicalLastRow - 1, 0)),
    byFileId: byFileId,
    duplicateFileIds: duplicateFileIds,
    orphanRowNumbers: orphanRowNumbers,
    logicalLastRow: logicalLastRow,
    physicalLastRow: physicalLastRow
  };
}

/**
 * Repair scenes safely for setupSheets.
 * Leave rows in place if data lacks IDs or IDs repeat. Otherwise compact rows with IDs in their original order.
 */
function repairScenesDataRows_(sheet, t) {
  const snapshot = readSceneRows_(sheet);
  const warnings = [];
  if (snapshot.orphanRowNumbers.length > 0) {
    warnings.push(t('server.scenesOrphans', { rows: snapshot.orphanRowNumbers.join(', ') }));
  }
  if (snapshot.duplicateFileIds.length > 0) {
    warnings.push(t('server.scenesDuplicates'));
  }
  if (warnings.length > 0) {
    applyScenesDataValidations_(sheet);
    return { moved: 0, clearedRows: 0, warnings: warnings };
  }

  const rowPlans = snapshot.rows.map(function(row, index) {
    const sourceIndex = row.rowNumber - 2;
    const formulas = snapshot.formulas[sourceIndex] || [];
    return {
      rowNumber: row.rowNumber,
      targetRowNumber: index + 2,
      values: snapshot.values[sourceIndex].slice(0, SCENES_HEADERS.length),
      hasFormula: formulas.some(function(formula) {
        return String(formula || '').trim() !== '';
      })
    };
  });
  const movingFormulaRows = rowPlans.filter(function(plan) {
    return plan.hasFormula && plan.rowNumber !== plan.targetRowNumber;
  });

  if (movingFormulaRows.length > 0) {
    warnings.push(t('server.scenesFormulas', { rows: movingFormulaRows.map(plan => plan.rowNumber).join(', ') }));
    const trailingRowCount = Math.max(snapshot.physicalLastRow - snapshot.logicalLastRow, 0);
    if (trailingRowCount > 0) {
      sheet.getRange(
        snapshot.logicalLastRow + 1,
        1,
        trailingRowCount,
        SCENES_HEADERS.length
      ).clearContent();
    }
    applyScenesDataValidations_(sheet);
    return { moved: 0, clearedRows: trailingRowCount, warnings: warnings };
  }

  const movedPlans = rowPlans.filter(function(plan) {
    return plan.rowNumber !== plan.targetRowNumber;
  });
  const moved = movedPlans.length;

  if (moved > 0 && rowPlans.length > 0) {
    const hasAnyFormula = rowPlans.some(function(plan) { return plan.hasFormula; });
    if (hasAnyFormula) {
      movedPlans.forEach(function(plan) {
        sheet.getRange(plan.targetRowNumber, 1, 1, SCENES_HEADERS.length).setValues([plan.values]);
      });
    } else {
      sheet.getRange(2, 1, rowPlans.length, SCENES_HEADERS.length).setValues(
        rowPlans.map(function(plan) { return plan.values; })
      );
    }
  }

  const firstEmptyRow = rowPlans.length + 2;
  const clearedRows = Math.max(snapshot.physicalLastRow - firstEmptyRow + 1, 0);
  if (clearedRows > 0) {
    sheet.getRange(firstEmptyRow, 1, clearedRows, SCENES_HEADERS.length).clearContent();
  }
  applyScenesDataValidations_(sheet);
  return { moved: moved, clearedRows: clearedRows, warnings: warnings };
}

/**
 * Find the scenes row for a file ID in the previously loaded snapshot.
 *
 * @param {string} fileId
 * @param {{rows:Array<Object>}=} snapshot
 * @returns {Array<Object>}
 */
function findSceneRowsByFileId_(fileId, snapshot) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return [];
  const data = snapshot || readSceneRows_();
  return data.rows.filter(function(row) { return row.fileId === targetId; });
}

/**
 * Apply an update object to a scenes row.
 *
 * @param {Array<*>} row
 * @param {Object} update
 * @param {string=} existingNorthOffsetSource
 * @returns {boolean}
 */
function applySceneUpdate_(row, update, existingNorthOffsetSource) {
  const hasOwn = function(key) { return Object.prototype.hasOwnProperty.call(update, key); };
  const source = hasOwn('northOffsetSource')
    ? String(update.northOffsetSource || '').trim().toLowerCase()
    : '';
  const existingSource = String(
    existingNorthOffsetSource != null
      ? existingNorthOffsetSource
      : (row[SCENE_COLUMN_INDEX.northOffsetSource] || '')
  ).trim().toLowerCase();
  const protectsManual = existingSource === 'manual' && source !== 'manual' &&
    update.allowManualNorthOffsetOverride !== true &&
    (hasOwn('northOffset') || hasOwn('northOffsetSource'));
  let changed = false;

  const assign = function(index, value) {
    const previous = row[index];
    const isDateColumn = index === SCENE_COLUMN_INDEX.driveUpdatedAt ||
      index === SCENE_COLUMN_INDEX.sceneUpdatedAt;
    const previousTime = isDateColumn ? toSceneDateMillis_(previous) : null;
    const nextTime = isDateColumn ? toSceneDateMillis_(value) : null;
    const same = isDateColumn && previousTime != null && nextTime != null
      ? previousTime === nextTime
      : previous === value;
    if (!same) {
      row[index] = value;
      changed = true;
    }
  };

  const fields = [
    ['displayName', SCENE_COLUMN_INDEX.displayName],
    ['parentFolderId', SCENE_COLUMN_INDEX.parentFolderId],
    ['type', SCENE_COLUMN_INDEX.type],
    ['isHome', SCENE_COLUMN_INDEX.isHome],
    ['displayOrder', SCENE_COLUMN_INDEX.displayOrder],
    ['driveUpdatedAt', SCENE_COLUMN_INDEX.driveUpdatedAt]
  ];
  fields.forEach(function(field) {
    if (!hasOwn(field[0])) return;
    const value = field[0] === 'displayName'
      ? protectSceneDisplayNameForSheet_(unprotectSceneDisplayNameFromSheet_(update[field[0]]))
      : update[field[0]];
    assign(field[1], value);
  });

  if (!protectsManual && hasOwn('northOffset')) {
    const number = toFiniteNumber_(update.northOffset);
    assign(SCENE_COLUMN_INDEX.northOffset, number == null ? '' : number);
  }
  if (!protectsManual && hasOwn('northOffsetSource')) {
    if (source && NORTH_OFFSET_SOURCES.indexOf(source) === -1) {
      throw new Error('northOffset取得元が不正です: ' + source);
    }
    assign(SCENE_COLUMN_INDEX.northOffsetSource, source);
  }
  return changed;
}

/**
 * Update existing scenes rows safely and append unregistered IDs in bulk.
 *
 * @param {Array<Object>} updates
 * @param {GoogleAppsScript.Spreadsheet.Sheet=} sheet
 * @param {{rows:Array<Object>,values:Array<Array<*>>,byFileId:Object,duplicateFileIds:Array<string>}=} existingSnapshot
 * @returns {{updated:number,added:number,duplicateFileIds:Array<string>}}
 */
function upsertScenes_(updates, sheet, existingSnapshot) {
  const targetSheet = sheet || getOrCreateScenesSheet_();
  if (sheet) repairScenesSheet_(targetSheet);
  const snapshot = existingSnapshot || readSceneRows_(targetSheet);
  const mergedUpdates = {};
  const updateOrder = [];
  (updates || []).forEach(function(update) {
    const fileId = String(update && (update.fileId || update.driveFileId) || '').trim();
    if (!fileId) return;
    if (!mergedUpdates[fileId]) {
      mergedUpdates[fileId] = { fileId: fileId };
      updateOrder.push(fileId);
    }
    Object.keys(update).forEach(function(key) { mergedUpdates[fileId][key] = update[key]; });
  });

  const existingValues = snapshot.values;
  const additions = [];
  let updated = 0;

  updateOrder.forEach(function(fileId) {
    const update = mergedUpdates[fileId];
    const existing = snapshot.byFileId[fileId];
    if (existing) {
      const row = existingValues[existing.rowNumber - 2];
      if (applySceneUpdate_(row, update, existing.northOffsetSource)) {
        row[SCENE_COLUMN_INDEX.sceneUpdatedAt] = update.sceneUpdatedAt || new Date();
        updated++;
      }
      return;
    }

    const row = Array(SCENES_HEADERS.length).fill('');
    row[SCENE_COLUMN_INDEX.fileId] = fileId;
    applySceneUpdate_(row, update);
    row[SCENE_COLUMN_INDEX.sceneUpdatedAt] = update.sceneUpdatedAt || new Date();
    additions.push(row);
  });

  try {
    if (updated > 0) {
      targetSheet.getRange(2, 1, existingValues.length, SCENES_HEADERS.length).setValues(existingValues);
    }
    if (additions.length > 0) {
      const logicalLastRow = typeof snapshot.logicalLastRow === 'number'
        ? snapshot.logicalLastRow
        : snapshot.values.length + 1;
      targetSheet.getRange(logicalLastRow + 1, 1, additions.length, SCENES_HEADERS.length).setValues(additions);
    }
  } finally {
    // If an append fails, commit earlier updates to existing rows while the caller still holds the lock.
    if (updated || additions.length) SpreadsheetApp.flush();
  }
  return { updated: updated, added: additions.length, duplicateFileIds: snapshot.duplicateFileIds };
}

/** Map the northOffset source to one of the three settings modes. */
function getSceneNorthOffsetMode_(scene) {
  const source = String(scene && scene.northOffsetSource || '').trim().toLowerCase();
  if (source === 'manual') return 'manual';
  if (source === 'none') return 'none';
  return 'auto';
}

/** Normalize manual northOffset to a finite number in [0, 360). Return null for invalid input. */
function normalizeManualNorthOffset_(value) {
  if (value === '' || value == null || typeof value === 'boolean') return null;
  const number = typeof value === 'number' ? value : Number(String(value).trim());
  if (typeof number !== 'number' || !isFinite(number) || number < 0 || number >= 360) return null;
  return number;
}

/** Return the supported extension at the end of an image filename and its MIME type. */
function getSupportedImageExtension_(fileName) {
  const match = String(fileName || '').match(/\.(jpe?g|png|gif|webp)$/i);
  if (!match) return null;
  const normalized = String(match[1] || '').toLowerCase();
  const mimeType = normalized === 'jpg' || normalized === 'jpeg'
    ? 'image/jpeg'
    : 'image/' + normalized;
  return {
    extension: match[0],
    normalizedExtension: normalized,
    mimeType: mimeType
  };
}

/**
 * Validate the name from the settings dialog and preserve the original extension in the Drive filename.
 *
 * @param {*} requestedName
 * @param {*} originalFileName
 * @param {*} mimeType
 * @returns {{baseName:string,fullName:string,extension:string}}
 */
function normalizeSceneNameForSave_(requestedName, originalFileName, mimeType) {
  const original = String(originalFileName || '').trim();
  const extensionInfo = getSupportedImageExtension_(original);
  if (!extensionInfo) {
    throw new RpcValidationError_('元のDrive名に対応画像拡張子がないため、名前を変更できません。');
  }
  if (String(mimeType || '').trim().toLowerCase() !== extensionInfo.mimeType) {
    throw new RpcValidationError_('元のDrive名の拡張子とMIMEタイプが一致しません。');
  }

  let baseName = String(requestedName == null ? '' : requestedName).trim();
  if (!baseName) throw new RpcValidationError_('名前を空にはできません。');
  if (/[\u0000-\u001f\u007f-\u009f]/.test(baseName)) {
    throw new RpcValidationError_('名前に制御文字は使用できません。');
  }

  const originalBaseName = original.slice(0, -extensionInfo.extension.length);

  // Treat only a final dot followed by two to five letters as a possible extension.
  // Keep numeric suffixes such as .v2 and .2026 as part of names like Map.v2 and Photo.2026.
  // Accept an exact match to the original base name first, even if it contains several dots.
  if (baseName !== originalBaseName) {
    const extensionLikeMatch = baseName.match(/\.([A-Za-z]{2,5})$/);
    if (extensionLikeMatch) {
      const requestedExtension = String(extensionLikeMatch[1] || '').toLowerCase();
      if (requestedExtension !== extensionInfo.normalizedExtension) {
        throw new RpcValidationError_('元の画像と異なる拡張子は指定できません。');
      }
      baseName = baseName.slice(0, -extensionLikeMatch[0].length).trim();
    }
  }
  if (!baseName) throw new RpcValidationError_('名前を空にはできません。');
  if (/[\u0000-\u001f\u007f-\u009f]/.test(baseName)) {
    throw new RpcValidationError_('名前に制御文字は使用できません。');
  }

  return {
    baseName: baseName,
    fullName: baseName + extensionInfo.extension,
    extension: extensionInfo.extension
  };
}

/**
 * Check the scene being edited against both Sheets and Drive.
 * Reject unregistered or duplicate scenes, files outside the root, parent mismatches and non-image files.
 *
 * @param {string} fileId
 * @param {{scenesSheet?:GoogleAppsScript.Spreadsheet.Sheet,snapshot?:Object,appConfig?:Object}=} options Use only settings and sheets already fetched on the server.
 * @returns {{fileId:string,rootFolderId:string,scenesSheet:Object,snapshot:Object,scene:Object,file:Object,parentFolderIds:Array<string>}}
 */
function getEditableSceneContext_(fileId, options) {
  const targetId = String(fileId || '').trim();
  if (!targetId) throw new RpcValidationError_('ファイルIDが指定されていません。');

  const opts = options || {};
  const config = opts.appConfig || getAppConfig_();
  const rootFolderId = extractDriveFolderId_(config[IMAGE_DRIVE_URL_CONFIG_KEY] || '') || '';
  if (!rootFolderId) throw new RpcValidationError_('IMAGE_DRIVE_URLに有効なルートフォルダが設定されていません。');

  const scenesSheet = opts.scenesSheet || getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
  if (!scenesSheet) throw new RpcValidationError_('scenesシートに対象画像が登録されていません。');
  const snapshot = opts.snapshot || readSceneRows_(scenesSheet);
  if (opts.profile) opts.profile.mark('sceneRowsMs');
  if ((snapshot.duplicateFileIds || []).indexOf(targetId) !== -1) {
    throw new RpcValidationError_('scenesシートに対象ファイルIDの重複があります。先に重複を解消してください。');
  }
  const scene = snapshot.byFileId[targetId];
  if (!scene) throw new RpcValidationError_('scenesシートに対象画像が登録されていません。');

  const sceneParentFolderId = String(scene.parentFolderId || '').trim();
  if (!sceneParentFolderId || !isDriveFolderWithinRoot_(sceneParentFolderId, rootFolderId)) {
    throw new RpcValidationError_('対象シーンは設定済みルートフォルダの配下ではありません。');
  }

  const file = DriveApp.getFileById(targetId);
  if (opts.profile) opts.profile.mark('registeredParentMs');
  if (String(file.getId() || '').trim() !== targetId) {
    throw new RpcValidationError_('DriveファイルIDがscenesの登録内容と一致しません。');
  }
  if (IMAGE_MIME_TYPES.indexOf(String(file.getMimeType() || '')) === -1) {
    throw new RpcValidationError_('対象ファイルは対応画像形式ではありません。');
  }

  const parentFolderIds = getFileParentFolderIds_(file);
  if (opts.profile) opts.profile.mark('fileMetadataMs');
  if (parentFolderIds.indexOf(sceneParentFolderId) === -1) {
    throw new RpcValidationError_('Drive上の親フォルダとscenesの親フォルダが一致しません。一覧を同期してください。');
  }
  const hasParentWithinRoot = parentFolderIds.some(function(parentFolderId) {
    return isDriveFolderWithinRoot_(parentFolderId, rootFolderId);
  });
  if (!hasParentWithinRoot) {
    throw new RpcValidationError_('対象Driveファイルは設定済みルートフォルダの配下ではありません。');
  }

  if (opts.profile) opts.profile.mark('actualParentMs');
  return {
    fileId: targetId,
    rootFolderId: rootFolderId,
    scenesSheet: scenesSheet,
    snapshot: snapshot,
    scene: scene,
    file: file,
    parentFolderIds: parentFolderIds
  };
}

/** Return the normalized scene shared by the edit API and local client updates. */
function buildEditableSceneResult_(context, scene) {
  const currentScene = scene || context.scene;
  const type = normalizeSceneType_(currentScene.type) || SCENE_TYPE_360;
  const northOffset = toFiniteNumber_(currentScene.northOffset);
  return {
    fileId: context.fileId,
    id: context.fileId,
    name: String(currentScene.displayName || context.file.getName() || ''),
    displayName: String(currentScene.displayName || context.file.getName() || ''),
    driveName: String(context.file.getName() || ''),
    parentFolderId: String(currentScene.parentFolderId || ''),
    type: type,
    sceneType: type,
    isHome: toSceneBoolean_(currentScene.isHome),
    displayOrder: toFiniteNumber_(currentScene.displayOrder),
    order: toFiniteNumber_(currentScene.displayOrder),
    northOffset: northOffset,
    northOffsetSource: String(currentScene.northOffsetSource || '').trim().toLowerCase(),
    northOffsetMode: getSceneNorthOffsetMode_(currentScene),
    isRootScene: String(currentScene.parentFolderId || '') === context.rootFolderId,
    mimeType: String(context.file.getMimeType() || ''),
    driveUpdatedAt: toSceneIsoString_(currentScene.driveUpdatedAt),
    sceneUpdatedAt: toSceneIsoString_(currentScene.sceneUpdatedAt)
  };
}

/** Fetch settings for one scene as the administrator. */
function getSceneSettings(payload) {
  requireAction_('getSceneSettings', payload);
  try {
    const fileId = payload && typeof payload === 'object' ? payload.fileId : '';
    const context = getEditableSceneContext_(fileId);
    return { success: true, scene: buildEditableSceneResult_(context) };
  } catch (e) {
    console.error('[scene-settings] stage=get');
    return { success: false, errorCode: 'SCENE_UNAVAILABLE', error: rpcErrorText_(e, 'シーン設定を取得できませんでした。') };
  }
}

/**
 * Check whether info contains at least one hotspot for the scene.
 * Check before changing the type because 360° and 2D scenes interpret coordinates differently.
 *
 * @param {string} fileId
 * @param {GoogleAppsScript.Spreadsheet.Sheet=} infoSheet
 * @returns {boolean}
 */
function hasStoredHotspotsForScene_(fileId, infoSheet) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return false;
  const sheet = infoSheet || getAppSpreadsheet_().getSheetByName(INFO_SHEET_NAME);
  if (!sheet || sheet.getLastRow() <= 1) return false;
  const imageIds = sheet.getRange(2, 2, sheet.getLastRow() - 1, 1).getValues();
  return imageIds.some(function(row) {
    return String(row[0] || '').trim() === targetId;
  });
}

/** As the administrator, update the name, type and northOffset settings in one save. */
function updateSceneSettings(payload) {
  requireAction_('updateSceneSettings', payload);
  const req = payload && typeof payload === 'object' ? payload : {};

  let validatedContext = null;
  try {
    // Check that the scene and Drive file are editable before validating input.
    validatedContext = getEditableSceneContext_(req.fileId);
  } catch (e) {
    rethrowAccessError_(e);
    console.error('[scene-settings] stage=validate-target');
    return { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, '対象シーンを確認できませんでした。') };
  }

  const requestedType = normalizeSceneType_(req.type);
  if (!requestedType) {
    return { success: false, errorCode: 'SAVE_FAILED', error: '種別は360または2Dを指定してください。' };
  }
  const validatedCurrentType = normalizeSceneType_(validatedContext.scene.type) || SCENE_TYPE_360;
  try {
    if (requestedType !== validatedCurrentType && hasStoredHotspotsForScene_(validatedContext.fileId)) {
      return {
        success: false,
        errorCode: 'SAVE_FAILED', error: '保存済みのホットスポットがあるため、シーン種別を360と2Dの間で変更できません。先にホットスポットを削除してください。'
      };
    }
  } catch (e) {
    return { success: false, errorCode: 'SAVE_FAILED', error: 'ホットスポットを確認できませんでした。' };
  }

  const hasRequestedName = Object.prototype.hasOwnProperty.call(req, 'name');
  let validatedName = null;
  if (hasRequestedName) {
    try {
      validatedName = normalizeSceneNameForSave_(
        req.name,
        validatedContext.file.getName(),
        validatedContext.file.getMimeType()
      );
    } catch (e) {
      return { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, '名前が不正です。') };
    }
  }

  const hasNorthOffsetMode = Object.prototype.hasOwnProperty.call(req, 'northOffsetMode') &&
    String(req.northOffsetMode || '').trim() !== '';
  const northOffsetMode = String(req.northOffsetMode || '').trim().toLowerCase();
  let manualNorthOffset = null;
  if (requestedType === SCENE_TYPE_360 && hasNorthOffsetMode) {
    if (['auto', 'manual', 'none'].indexOf(northOffsetMode) === -1) {
      return { success: false, errorCode: 'SAVE_FAILED', error: '北方向補正モードが不正です。' };
    }
    if (northOffsetMode === 'manual') {
      manualNorthOffset = normalizeManualNorthOffset_(req.northOffset);
      if (manualNorthOffset == null) {
        return { success: false, errorCode: 'SAVE_FAILED', error: '手動northOffsetは0以上360未満の有限数を指定してください。' };
      }
    }
  }

  let lock = null;
  let context = null;
  let updatedScene = null;
  let driveUpdated = false;
  let sceneUpdated = false;
  let cacheInvalidated = true;
  const warnings = [];
  try {
    // After validating all input, acquire the lock and recheck the target for concurrent changes.
    lock = acquireLock_();
    requireAction_('updateSceneSettings', payload);
    const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
    const snapshot = readSceneRows_(scenesSheet);
    context = getEditableSceneContext_(req.fileId, { scenesSheet: scenesSheet, snapshot: snapshot });
    const lockedCurrentType = normalizeSceneType_(context.scene.type) || SCENE_TYPE_360;
    if (requestedType !== lockedCurrentType && hasStoredHotspotsForScene_(
      context.fileId,
      getAppSpreadsheet_().getSheetByName(INFO_SHEET_NAME)
    )) {
      throw new Error('保存済みのホットスポットがあるため、シーン種別を360と2Dの間で変更できません。');
    }

    if (hasRequestedName) {
      // Revalidate against current values, including any Drive rename while waiting for the lock.
      validatedName = normalizeSceneNameForSave_(
        req.name,
        context.file.getName(),
        context.file.getMimeType()
      );
      if (validatedName.fullName !== String(context.file.getName() || '')) {
        try {
          context.file.setName(validatedName.fullName);
          driveUpdated = true;
        } catch (driveError) {
          console.error('[scene-settings] stage=rename-drive');
          return {
            success: false,
            partialSuccess: false,
            driveUpdated: false,
            sceneUpdated: false,
            errorCode: 'SAVE_FAILED', error: '名前の変更に失敗しました。scenesの設定は変更していません。'
          };
        }
      }
    }

    const update = {
      fileId: context.fileId,
      type: requestedType,
      sceneUpdatedAt: new Date()
    };
    if (hasRequestedName) {
      update.displayName = validatedName.fullName;
      if (driveUpdated && context.file.getLastUpdated) {
        update.driveUpdatedAt = context.file.getLastUpdated();
      }
    }
    if (requestedType === SCENE_TYPE_360 && hasNorthOffsetMode) {
      update.allowManualNorthOffsetOverride = true;
      if (northOffsetMode === 'manual') {
        update.northOffset = manualNorthOffset;
        update.northOffsetSource = 'manual';
      } else if (northOffsetMode === 'none') {
        update.northOffset = null;
        update.northOffsetSource = 'none';
      } else {
        update.northOffset = null;
        update.northOffsetSource = '';
      }
    }
    try {
      upsertScenes_([update], context.scenesSheet, context.snapshot);
      updatedScene = readSceneRows_(context.scenesSheet).byFileId[context.fileId];
      if (!updatedScene) throw new Error('更新後のscenes行を確認できませんでした。');
      sceneUpdated = true;
    } catch (sceneError) {
      if (!driveUpdated) throw sceneError;
      warnings.push('Drive名は変更済みですが、scenesの設定更新に失敗しました。次回同期で表示名を修復できます。');
      console.error('[scene-settings] stage=update-scenes-after-drive');
      updatedScene = Object.assign({}, context.scene, {
        displayName: String(context.file.getName() || validatedName.fullName),
        driveUpdatedAt: context.file.getLastUpdated ? context.file.getLastUpdated() : context.scene.driveUpdatedAt
      });
    }
  } catch (e) {
    rethrowAccessError_(e);
    console.error('[scene-settings] stage=update');
    if (!driveUpdated) {
      return {
        success: false,
        partialSuccess: false,
        driveUpdated: false,
        sceneUpdated: false,
        errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'シーン設定を更新できませんでした。')
      };
    }
    warnings.push('Drive名は変更済みですが、scenesの設定更新に失敗しました。次回同期で表示名を修復できます。');
    updatedScene = Object.assign({}, context ? context.scene : validatedContext.scene, {
      displayName: String((context || validatedContext).file.getName() || '')
    });
  } finally {
    if (lock) lock.releaseLock();
  }

  const folderId = String(updatedScene && updatedScene.parentFolderId || context.scene.parentFolderId || '');
  cacheInvalidated = invalidateFolderListCache_(folderId);
  if (!cacheInvalidated) {
    warnings.push(
      sceneUpdated
        ? 'シーン設定は更新済みですが、フォルダ一覧キャッシュを無効化できませんでした。'
        : 'Drive名は変更済みですが、フォルダ一覧キャッシュを無効化できませんでした。'
    );
  }
  if (!cacheInvalidated) {
    console.error(
      '[scene-settings] fileId=' + context.fileId + ' folderId=' + folderId + ' stage=cache-invalidate:',
      'folder list cache invalidation failed'
    );
  }
  return {
    success: true,
    partialSuccess: warnings.length > 0,
    driveUpdated: driveUpdated,
    sceneUpdated: sceneUpdated,
    cacheInvalidated: cacheInvalidated,
    scene: buildEditableSceneResult_(context, updatedScene),
    warning: warnings.join('\n'),
    warnings: warnings
  };
}

/**
 * Under the lock, allow at most one home scene directly inside the root.
 * Call only from the public wrapper and after uploads.
 *
 * @param {string} fileId
 * @param {{lockAlreadyHeld?:boolean}=} options
 * @returns {{success:boolean,partialSuccess:boolean,scene:Object,homeImageId:string,changedFileIds:Array<string>,cacheInvalidated:boolean,warning:string,warnings:Array<string>}}
 */
function setHomeSceneInternal_(fileId, options) {
  const opts = options || {};
  const targetId = String(fileId || '').trim();
  let lock = null;
  let context = null;
  let updatedScene = null;
  let changedFileIds = [];
  try {
    lock = opts.lockAlreadyHeld ? null : acquireLock_();
    if (opts.payload) requireAction_('setHomeScene', opts.payload);
    const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
    const snapshot = readSceneRows_(scenesSheet);
    if ((snapshot.duplicateFileIds || []).length > 0) {
      throw new RpcValidationError_('scenesシートにファイルIDの重複があります。ホーム設定の前に重複を解消してください。');
    }
    context = getEditableSceneContext_(targetId, { scenesSheet: scenesSheet, snapshot: snapshot });
    if (String(context.scene.parentFolderId || '') !== context.rootFolderId) {
      throw new RpcValidationError_('ホームに設定できるのはルートフォルダ直下の画像だけです。サブフォルダ画像は指定できません。');
    }

    const updates = [];
    snapshot.rows.forEach(function(scene) {
      if (String(scene.parentFolderId || '') !== context.rootFolderId) return;
      const shouldBeHome = scene.fileId === targetId;
      if (toSceneBoolean_(scene.isHome) === shouldBeHome) return;
      updates.push({
        fileId: scene.fileId,
        isHome: shouldBeHome,
        sceneUpdatedAt: new Date()
      });
      changedFileIds.push(scene.fileId);
    });
    if (updates.length > 0) upsertScenes_(updates, context.scenesSheet, context.snapshot);
    updatedScene = readSceneRows_(context.scenesSheet).byFileId[targetId];
  } finally {
    if (lock) lock.releaseLock();
  }

  // Retry even when setting the same home to recover from earlier CacheService failures.
  const cacheInvalidated = invalidateFolderListCache_(context.rootFolderId);
  const warnings = cacheInvalidated
    ? []
    : ['ホーム設定は更新済みですが、ルート一覧キャッシュを無効化できませんでした。'];
  if (!cacheInvalidated) {
    console.error(
      '[scene-home] fileId=' + targetId + ' folderId=' + context.rootFolderId + ' stage=cache-invalidate:',
      'folder list cache invalidation failed'
    );
  }
  return {
    success: true,
    partialSuccess: warnings.length > 0,
    scene: buildEditableSceneResult_(context, updatedScene),
    homeImageId: targetId,
    changedFileIds: changedFileIds,
    cacheInvalidated: cacheInvalidated,
    warning: warnings.join('\n'),
    warnings: warnings
  };
}

/** Change the home scene at the root as the administrator. */
function setHomeScene(payload) {
  requireAction_('setHomeScene', payload);
  const fileId = payload && typeof payload === 'object' ? payload.fileId : '';
  try {
    return setHomeSceneInternal_(fileId, { payload });
  } catch (e) {
    rethrowAccessError_(e);
    console.error('[scene-home] stage=update');
    return { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'ホームシーンを更新できませんでした。') };
  }
}

/**
 * Save the display order in scenes in bulk only if it exactly covers the current images directly under the Drive root.
 *
 * @param {{folderId:string,orderedFileIds:Array<string>,__actor:string}} payload
 * @returns {{success:boolean,orderedFileIds?:Array<string>,cacheInvalidated?:boolean,partialSuccess?:boolean,warning?:string,error?:string}}
 */
function reorderScenes(payload) {
  requireAction_('reorderScenes', payload);
  const request = payload && typeof payload === 'object' ? payload : {};
  let lock = null;
  try {
    lock = acquireLock_();
    requireAction_('reorderScenes', payload);

    if (typeof request.folderId !== 'string' || !request.folderId.trim()) {
      throw new RpcValidationError_('並び替え対象のフォルダIDが指定されていません。');
    }
    const folderId = request.folderId.trim();
    if (!Array.isArray(request.orderedFileIds) || request.orderedFileIds.length === 0) {
      throw new RpcValidationError_('並び替え対象の画像ID一覧が指定されていません。');
    }

    const orderedFileIds = [];
    const requestedIdSet = {};
    request.orderedFileIds.forEach(function(rawFileId) {
      if (typeof rawFileId !== 'string' || !rawFileId.trim()) {
        throw new RpcValidationError_('画像ID一覧に空または不正な値が含まれています。');
      }
      const fileId = rawFileId.trim();
      if (requestedIdSet[fileId]) {
        throw new RpcValidationError_('画像ID一覧に重複があります。');
      }
      requestedIdSet[fileId] = true;
      orderedFileIds.push(fileId);
    });

    const rootFolderId = extractDriveFolderId_(
      getAppConfig_()[IMAGE_DRIVE_URL_CONFIG_KEY] || ''
    ) || '';
    if (!rootFolderId || !isDriveFolderWithinRoot_(folderId, rootFolderId)) {
      throw new RpcValidationError_('並び替え対象のフォルダは設定済みルートフォルダの配下ではありません。');
    }

    const driveListing = listDriveFolderItems_(folderId);
    const currentFileIds = driveListing.images.map(function(image) {
      return String(image && image.id || '').trim();
    });
    const currentIdSet = {};
    currentFileIds.forEach(function(fileId) { currentIdSet[fileId] = true; });
    if (orderedFileIds.length !== currentFileIds.length) {
      throw new RpcValidationError_('送信された画像一覧が現在のフォルダ直下の画像一覧と一致しません。');
    }
    orderedFileIds.forEach(function(fileId) {
      if (!currentIdSet[fileId]) {
        throw new RpcValidationError_('並び替え対象外の画像IDが含まれています。');
      }
    });

    const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
    if (!scenesSheet) throw new RpcValidationError_('scenesシートが見つかりません。シーン一覧を再読み込みしてください。');
    const snapshot = readSceneRows_(scenesSheet);
    if ((snapshot.duplicateFileIds || []).length > 0) {
      throw new RpcValidationError_('scenesシートにファイルIDの重複があります。並び替えの前に重複を解消してください。');
    }

    const targetRows = orderedFileIds.map(function(fileId) {
      const scene = snapshot.byFileId[fileId];
      if (!scene || String(scene.parentFolderId || '') !== folderId) {
        throw new RpcValidationError_('対象画像のscenes行が現在のフォルダと一致しません。');
      }
      return scene.rowNumber;
    });
    const firstRow = Math.min.apply(null, targetRows);
    const lastRow = Math.max.apply(null, targetRows);
    const displayOrderValues = [];
    for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
      const sourceRow = snapshot.values[rowNumber - 2] || [];
      displayOrderValues.push([sourceRow[SCENE_COLUMN_INDEX.displayOrder]]);
    }
    orderedFileIds.forEach(function(fileId, index) {
      const rowNumber = snapshot.byFileId[fileId].rowNumber;
      displayOrderValues[rowNumber - firstRow][0] = index + 1;
    });
    scenesSheet.getRange(
      firstRow,
      SCENE_COLUMN_INDEX.displayOrder + 1,
      displayOrderValues.length,
      1
    ).setValues(displayOrderValues);
    SpreadsheetApp.flush();

    const cacheInvalidated = invalidateFolderListCache_(folderId);
    const warning = cacheInvalidated
      ? ''
      : '並び順は保存済みですが、フォルダ一覧キャッシュを無効化できませんでした。';
    if (!cacheInvalidated) {
      console.error(
        '[scene-reorder] folderId=' + folderId + ' stage=cache-invalidate:',
        'folder list cache invalidation failed'
      );
    }
    return {
      success: true,
      orderedFileIds: orderedFileIds,
      cacheInvalidated: cacheInvalidated,
      partialSuccess: !cacheInvalidated,
      warning: warning
    };
  } catch (e) {
    rethrowAccessError_(e);
    console.error('[scene-reorder] stage=update');
    return { success: false, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'シーンの並び順を保存できませんでした。') };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Interpret legacy filename tags only when first adding a scenes row.
 *
 * @param {*} fileName
 * @returns {{type:string,isHomeCandidate:boolean}}
 */
function parseLegacySceneTags_(fileName) {
  const name = String(fileName || '');
  return {
    type: name.indexOf('[2D]') !== -1 ? SCENE_TYPE_2D : SCENE_TYPE_360,
    isHomeCandidate: name.indexOf('[HOME]') !== -1
  };
}

/**
 * Stable comparison using localeCompare with support for empty strings.
 *
 * @param {*} left
 * @param {*} right
 * @returns {number}
 */
function compareSceneText_(left, right) {
  return String(left == null ? '' : left).localeCompare(
    String(right == null ? '' : right),
    'ja'
  );
}

/**
 * Sort by display order in scenes, then by name and ID for a stable fallback.
 *
 * @param {Object} left
 * @param {Object} right
 * @returns {number}
 */
function compareSceneImages_(left, right) {
  const leftOrder = toFiniteNumber_(left && (
    left.displayOrder != null ? left.displayOrder : left.order
  ));
  const rightOrder = toFiniteNumber_(right && (
    right.displayOrder != null ? right.displayOrder : right.order
  ));
  if (leftOrder != null && rightOrder != null && leftOrder !== rightOrder) {
    return leftOrder - rightOrder;
  }
  if (leftOrder != null && rightOrder == null) return -1;
  if (leftOrder == null && rightOrder != null) return 1;

  const displayCompare = compareSceneText_(
    left && (left.displayName || left.name || left.driveName),
    right && (right.displayName || right.name || right.driveName)
  );
  if (displayCompare !== 0) return displayCompare;
  const driveCompare = compareSceneText_(left && left.driveName, right && right.driveName);
  if (driveCompare !== 0) return driveCompare;
  return compareSceneText_(left && left.id, right && right.id);
}

/**
 * Merge sync updates for the same file ID.
 *
 * @param {Object} updatesById
 * @param {Array<string>} updateOrder
 * @param {string} fileId
 * @param {Object} values
 */
function mergeSceneSyncUpdate_(updatesById, updateOrder, fileId, values) {
  if (!updatesById[fileId]) {
    updatesById[fileId] = { fileId: fileId };
    updateOrder.push(fileId);
  }
  Object.keys(values || {}).forEach(function(key) {
    updatesById[fileId][key] = values[key];
  });
}

/**
 * Combine a Drive image and its scene state into an image entry the client understands.
 *
 * @param {Object} driveImage
 * @param {Object} scene
 * @returns {Object}
 */
function joinDriveImageWithScene_(driveImage, scene) {
  const driveName = String(driveImage && driveImage.driveName || '');
  const displayName = String(scene && scene.displayName || driveName);
  const sceneType = normalizeSceneType_(scene && scene.type);
  const displayOrder = toFiniteNumber_(scene && scene.displayOrder);
  const northOffset = toFiniteNumber_(scene && scene.northOffset);
  return {
    id: String(driveImage && driveImage.id || ''),
    name: displayName,
    driveName: driveName,
    displayName: displayName,
    imageUrl: 'https://lh3.googleusercontent.com/d/' + String(driveImage && driveImage.id || '') + '=s0',
    mimeType: String(driveImage && driveImage.mimeType || ''),
    parentFolderId: String(scene && scene.parentFolderId || ''),
    type: sceneType,
    sceneType: sceneType,
    isHome: toSceneBoolean_(scene && scene.isHome),
    displayOrder: displayOrder,
    order: displayOrder,
    northOffset: northOffset,
    northOffsetSource: String(scene && scene.northOffsetSource || '').trim().toLowerCase(),
    driveUpdatedAt: toSceneIsoString_(driveImage && driveImage.driveUpdatedAt),
    sceneUpdatedAt: toSceneIsoString_(scene && scene.sceneUpdatedAt)
  };
}

/**
 * Plan writes and the merged list from the scenes snapshot and Drive images without side effects.
 *
 * @param {Array<Object>} driveImages
 * @param {{rows:Array<Object>,byFileId:Object}} snapshot
 * @param {{folderId:string,rootFolderId?:string,now?:Date,newSceneOverridesByFileId?:Object}=} options
 * @returns {{updates:Array<Object>,images:Array<Object>,homeNormalized:number,previousParentFolderIds:Array<string>}}
 */
function buildSceneFolderSyncPlan_(driveImages, snapshot, options) {
  const opts = options || {};
  const folderId = String(opts.folderId || '');
  const rootFolderId = String(opts.rootFolderId || '');
  const isRootFolder = !!folderId && folderId === rootFolderId;
  const now = opts.now || new Date();
  const overridesById = opts.newSceneOverridesByFileId || {};
  const existingSnapshot = snapshot || { rows: [], byFileId: {} };
  const updatesById = {};
  const updateOrder = [];
  const previousParentFolderIds = [];
  const previousParentFolderIdSet = {};
  let confirmedRootHomeMovedOut = false;
  let maximumOrder = null;

  (existingSnapshot.rows || []).forEach(function(row) {
    if (String(row.parentFolderId || '') !== folderId) return;
    const order = toFiniteNumber_(row.displayOrder);
    if (order != null && (maximumOrder == null || order > maximumOrder)) maximumOrder = order;
  });

  const newImages = (driveImages || []).filter(function(image) {
    return !existingSnapshot.byFileId[String(image.id || '')];
  }).slice().sort(function(left, right) {
    const nameCompare = compareSceneText_(left.driveName, right.driveName);
    return nameCompare !== 0 ? nameCompare : compareSceneText_(left.id, right.id);
  });
  const newOrderById = {};
  let nextOrder = maximumOrder == null ? 1 : maximumOrder + 1;
  newImages.forEach(function(image) {
    newOrderById[String(image.id || '')] = nextOrder;
    nextOrder += 1;
  });

  const projectedScenes = [];
  const driveImageIdSet = {};
  (driveImages || []).forEach(function(driveImage) {
    const fileId = String(driveImage && driveImage.id || '').trim();
    if (!fileId) return;
    driveImageIdSet[fileId] = true;
    const existing = existingSnapshot.byFileId[fileId];
    if (existing) {
      const existingUpdate = {};
      let needsUpdate = false;
      let projectedIsHome = toSceneBoolean_(existing.isHome);
      if (String(existing.parentFolderId || '') !== folderId) {
        const previousParentFolderId = String(existing.parentFolderId || '').trim();
        if (previousParentFolderId && !previousParentFolderIdSet[previousParentFolderId]) {
          previousParentFolderIdSet[previousParentFolderId] = true;
          previousParentFolderIds.push(previousParentFolderId);
        }
        existingUpdate.parentFolderId = folderId;
        if (!isRootFolder && projectedIsHome) {
          existingUpdate.isHome = false;
          projectedIsHome = false;
          if (previousParentFolderId === rootFolderId) confirmedRootHomeMovedOut = true;
        }
        needsUpdate = true;
      }
      const previousDriveTime = toSceneDateMillis_(existing.driveUpdatedAt);
      const nextDriveTime = toSceneDateMillis_(driveImage.driveUpdatedAt);
      let displayName = String(existing.displayName || '');
      const driveMetadataIsNewer = nextDriveTime != null &&
        (previousDriveTime == null || nextDriveTime > previousDriveTime);
      if (driveMetadataIsNewer) {
        existingUpdate.driveUpdatedAt = driveImage.driveUpdatedAt || '';
        if (String(driveImage.driveName || '') && displayName !== String(driveImage.driveName || '')) {
          displayName = String(driveImage.driveName || '');
          existingUpdate.displayName = displayName;
        }
        needsUpdate = true;
      }
      if (!displayName) {
        existingUpdate.displayName = String(driveImage.driveName || '');
        displayName = existingUpdate.displayName;
        needsUpdate = true;
      }
      if (needsUpdate) {
        existingUpdate.sceneUpdatedAt = now;
        mergeSceneSyncUpdate_(updatesById, updateOrder, fileId, existingUpdate);
      }
      projectedScenes.push({
        id: fileId,
        displayName: displayName || String(driveImage.driveName || ''),
        driveName: String(driveImage.driveName || ''),
        parentFolderId: folderId,
        type: normalizeSceneType_(existing.type),
        isHome: projectedIsHome,
        displayOrder: toFiniteNumber_(existing.displayOrder),
        northOffset: toFiniteNumber_(existing.northOffset),
        northOffsetSource: String(existing.northOffsetSource || ''),
        driveUpdatedAt: driveImage.driveUpdatedAt || '',
        sceneUpdatedAt: needsUpdate ? now : existing.sceneUpdatedAt,
        _driveImage: driveImage,
        _isNew: false,
        _homeCandidate: false
      });
      return;
    }

    const legacyTags = parseLegacySceneTags_(driveImage.driveName);
    const override = overridesById[fileId] || {};
    const hasOverrideType = Object.prototype.hasOwnProperty.call(override, 'type');
    const hasOverrideHome = Object.prototype.hasOwnProperty.call(override, 'isHome');
    const sceneType = hasOverrideType
      ? (normalizeSceneType_(override.type) || SCENE_TYPE_360)
      : legacyTags.type;
    const displayName = String(
      Object.prototype.hasOwnProperty.call(override, 'displayName')
        ? override.displayName
        : driveImage.driveName
    );
    const newScene = {
      id: fileId,
      displayName: displayName,
      driveName: String(driveImage.driveName || ''),
      parentFolderId: folderId,
      type: sceneType,
      isHome: false,
      displayOrder: newOrderById[fileId],
      northOffset: null,
      northOffsetSource: '',
      driveUpdatedAt: driveImage.driveUpdatedAt || '',
      sceneUpdatedAt: now,
      _driveImage: driveImage,
      _isNew: true,
      _homeCandidate: hasOverrideHome ? toSceneBoolean_(override.isHome) : legacyTags.isHomeCandidate
    };
    projectedScenes.push(newScene);
    mergeSceneSyncUpdate_(updatesById, updateOrder, fileId, {
      displayName: newScene.displayName,
      parentFolderId: folderId,
      type: newScene.type,
      isHome: false,
      displayOrder: newScene.displayOrder,
      northOffset: null,
      northOffsetSource: '',
      driveUpdatedAt: newScene.driveUpdatedAt,
      sceneUpdatedAt: now
    });
  });

  let homeNormalized = 0;
  if (!isRootFolder && confirmedRootHomeMovedOut && rootFolderId) {
    const remainingRootScenes = (existingSnapshot.rows || []).filter(function(scene) {
      const fileId = String(scene.fileId || '').trim();
      return !!fileId &&
        !driveImageIdSet[fileId] &&
        String(scene.parentFolderId || '') === rootFolderId;
    }).slice().sort(function(left, right) {
      return compareSceneImages_(
        Object.assign({ id: left.fileId }, left),
        Object.assign({ id: right.fileId }, right)
      );
    });
    const remainingHome = remainingRootScenes.filter(function(scene) {
      return toSceneBoolean_(scene.isHome);
    })[0] || null;
    if (!remainingHome && remainingRootScenes.length > 0) {
      homeNormalized += 1;
      mergeSceneSyncUpdate_(updatesById, updateOrder, remainingRootScenes[0].fileId, {
        isHome: true,
        sceneUpdatedAt: now
      });
    }
  }
  const hasUnlistedRootHome = isRootFolder && (existingSnapshot.rows || []).some(function(scene) {
    const fileId = String(scene.fileId || '').trim();
    return !!fileId &&
      !driveImageIdSet[fileId] &&
      String(scene.parentFolderId || '') === rootFolderId &&
      toSceneBoolean_(scene.isHome);
  });
  // Drive listings can temporarily omit files. If the existing home is missing from this listing,
  // keep its designation and defer any replacement until the next complete sync.
  if (isRootFolder && projectedScenes.length > 0 && !hasUnlistedRootHome) {
    const stableScenes = projectedScenes.slice().sort(compareSceneImages_);
    let selectedHome = stableScenes.filter(function(scene) {
      return !scene._isNew && scene.isHome;
    })[0] || null;
    if (!selectedHome) {
      selectedHome = stableScenes.filter(function(scene) {
        return scene._isNew && scene._homeCandidate;
      })[0] || null;
    }
    if (!selectedHome) selectedHome = stableScenes[0];

    projectedScenes.forEach(function(scene) {
      const shouldBeHome = scene.id === selectedHome.id;
      if (scene.isHome === shouldBeHome) return;
      scene.isHome = shouldBeHome;
      scene.sceneUpdatedAt = now;
      homeNormalized += 1;
      mergeSceneSyncUpdate_(updatesById, updateOrder, scene.id, {
        isHome: shouldBeHome,
        sceneUpdatedAt: now
      });
    });
  }

  const joinedImages = projectedScenes.map(function(scene) {
    return joinDriveImageWithScene_(scene._driveImage, scene);
  }).sort(compareSceneImages_);
  return {
    updates: updateOrder.map(function(fileId) { return updatesById[fileId]; }),
    images: joinedImages,
    homeNormalized: homeNormalized,
    previousParentFolderIds: previousParentFolderIds
  };
}

/**
 * List direct children of the requested Drive folder. Propagate failures to the caller.
 *
 * @param {string} folderId
 * @returns {{folders:Array<Object>,images:Array<Object>}}
 */
function getOfficialHotspotPhotoFolderId_() {
  return String(
    PropertiesService.getScriptProperties().getProperty(HOTSPOT_PHOTO_FOLDER_ID_KEY) || ''
  ).trim();
}

function getOfficialHotspotFolderId_() {
  return String(
    PropertiesService.getScriptProperties().getProperty(HOTSPOT_FOLDER_ID_KEY) || ''
  ).trim();
}

function getOfficialHotspotAudioFolderId_() {
  return String(
    PropertiesService.getScriptProperties().getProperty(HOTSPOT_AUDIO_FOLDER_ID_KEY) || ''
  ).trim();
}

function getProtectedHotspotAttachmentFolderIds_() {
  return [
    getOfficialHotspotFolderId_(),
    getOfficialHotspotPhotoFolderId_(),
    getOfficialHotspotAudioFolderId_()
  ].filter(function(folderId, index, all) {
    return !!folderId && all.indexOf(folderId) === index;
  });
}

function listDriveFolderItems_(folderId) {
  const protectedFolderIds = getProtectedHotspotAttachmentFolderIds_();
  if (protectedFolderIds.indexOf(String(folderId || '').trim()) !== -1) {
    throw new Error('ホットスポット添付専用フォルダはシーン一覧へ公開できません。');
  }
  const folder = DriveApp.getFolderById(folderId);
  const folders = [];
  const subfolders = folder.getFolders();
  while (subfolders.hasNext()) {
    const subfolder = subfolders.next();
    if (protectedFolderIds.indexOf(String(subfolder.getId() || '').trim()) !== -1) {
      continue;
    }
    folders.push({ id: subfolder.getId(), name: subfolder.getName(), type: 'folder' });
  }
  folders.sort(function(left, right) {
    const nameCompare = compareSceneText_(left.name, right.name);
    return nameCompare !== 0 ? nameCompare : compareSceneText_(left.id, right.id);
  });

  const images = [];
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    if (IMAGE_MIME_TYPES.indexOf(file.getMimeType()) === -1) continue;
    let driveUpdatedAt = '';
    try {
      driveUpdatedAt = file.getLastUpdated() || '';
    } catch (e) {
      driveUpdatedAt = '';
    }
    images.push({
      id: file.getId(),
      driveName: file.getName(),
      mimeType: file.getMimeType(),
      driveUpdatedAt: driveUpdatedAt
    });
  }
  return { folders: folders, images: images };
}

/** Record the failing sync stage to distinguish Drive listing errors from scenes errors. */
function tagSceneSyncError_(error, stage) {
  const taggedError = error && typeof error === 'object'
    ? error
    : new Error(String(error || 'unknown error'));
  if (!taggedError.sceneSyncStage) taggedError.sceneSyncStage = stage;
  return taggedError;
}

/**
 * Sync scenes in bulk under the lock only after the Drive listing succeeds.
 *
 * @param {string} folderId
 * @param {{rootFolderId?:string,newSceneOverridesByFileId?:Object,lockAlreadyHeld?:boolean}=} options
 * @returns {{images:Array<Object>,sync:Object}}
 */
function syncDriveFolderToScenes_(folderId, options) {
  const opts = options || {};
  let lock = null;
  let driveListing;
  let writeResult;
  let plan;
  try {
    lock = opts.lockAlreadyHeld ? null : acquireLock_();
    try {
      driveListing = listDriveFolderItems_(folderId);
    } catch (driveError) {
      throw tagSceneSyncError_(driveError, 'drive-list');
    }
    const scenesSheet = getOrCreateScenesSheet_();
    const snapshot = readSceneRows_(scenesSheet);
    plan = buildSceneFolderSyncPlan_(driveListing.images, snapshot, {
      folderId: folderId,
      rootFolderId: opts.rootFolderId,
      newSceneOverridesByFileId: opts.newSceneOverridesByFileId,
      now: new Date()
    });
    writeResult = upsertScenes_(plan.updates, scenesSheet, snapshot);
  } catch (sceneError) {
    if (sceneError && sceneError.sceneSyncStage) throw sceneError;
    throw tagSceneSyncError_(sceneError, 'scenes-sync');
  } finally {
    if (lock) lock.releaseLock();
  }

  const hasSceneChanges = writeResult.added > 0 || writeResult.updated > 0 || plan.homeNormalized > 0;
  const cacheFolderIdsToInvalidate = [];
  const cacheFolderIdSet = {};
  if (hasSceneChanges) {
    [String(folderId || '')].concat(plan.previousParentFolderIds || []).forEach(function(cacheFolderId) {
      const normalizedId = String(cacheFolderId || '').trim();
      if (!normalizedId || cacheFolderIdSet[normalizedId]) return;
      cacheFolderIdSet[normalizedId] = true;
      cacheFolderIdsToInvalidate.push(normalizedId);
    });
  }

  const cacheInvalidationFailedFolderIds = [];
  cacheFolderIdsToInvalidate.forEach(function(cacheFolderId) {
    if (invalidateFolderListCache_(cacheFolderId)) return;
    cacheInvalidationFailedFolderIds.push(cacheFolderId);
    console.error(
      '[scene-sync] folderId=' + cacheFolderId + ' stage=cache-invalidate:',
      'folder list cache invalidation failed'
    );
  });
  const partialSuccess = cacheInvalidationFailedFolderIds.length > 0;
  const warnings = partialSuccess
    ? ['scenesは更新済みですが、一部のフォルダ一覧キャッシュを無効化できませんでした。']
    : [];
  return {
    images: driveListing.folders.concat(plan.images),
    partialSuccess: partialSuccess,
    warning: warnings.join('\n'),
    warnings: warnings,
    sync: {
      added: writeResult.added,
      updated: writeResult.updated,
      homeNormalized: plan.homeNormalized,
      duplicateFileIds: writeResult.duplicateFileIds,
      cacheFolderIdsToInvalidate: cacheFolderIdsToInvalidate,
      cacheInvalidationFailedFolderIds: cacheInvalidationFailedFolderIds,
      partialSuccess: partialSuccess,
      warning: warnings.join('\n')
    }
  };
}

/**
 * Return the cached northOffset.
 * Check scenes first, then NORTH_<ID> in config during migration.
 *
 * @param {string} fileId
 * @returns {{ cached:boolean, value:number|null, source?:string }}
 */
function getCachedNorthOffset_(fileId) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return { cached: false, value: null };

  const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
  if (scenesSheet) {
    const snapshot = readSceneRows_(scenesSheet);
    const scene = snapshot.byFileId[targetId];
    if (scene) {
      if (scene.northOffset != null) {
        return { cached: true, value: scene.northOffset, source: scene.northOffsetSource || 'xmp' };
      }
      if (scene.northOffsetSource === 'none') {
        return { cached: true, value: null, source: 'none' };
      }
    }
  }

  const config = getAppConfig_();
  const legacyValue = config['NORTH_' + targetId];
  if (legacyValue === undefined || legacyValue === '') return { cached: false, value: null };
  if (String(legacyValue).trim().toUpperCase() === 'NONE') {
    return { cached: true, value: null, source: 'legacy' };
  }
  const number = toFiniteNumber_(legacyValue);
  return number == null
    ? { cached: false, value: null }
    : { cached: true, value: number, source: 'legacy' };
}

/**
 * Save XMP results in scenes. The upsert preserves manual values.
 *
 * @param {string} fileId
 * @param {number|null} northOffset
 * @param {string=} source
 * @returns {{ saved:boolean, source?:string }}
 */
function setCachedNorthOffset_(fileId, northOffset, source) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return { saved: false };
  const number = toFiniteNumber_(northOffset);
  const normalizedSource = String(source || (number == null ? 'none' : 'xmp')).trim().toLowerCase();
  const lock = acquireLock_();
  let parentFolderId = '';
  let writeResult = null;
  try {
    const scenesSheet = getOrCreateScenesSheet_();
    const snapshot = readSceneRows_(scenesSheet);
    const existing = snapshot.byFileId[targetId];
    parentFolderId = existing ? String(existing.parentFolderId || '') : '';
    writeResult = upsertScenes_([{
      fileId: targetId,
      northOffset: number,
      northOffsetSource: normalizedSource
    }], scenesSheet, snapshot);
  } finally {
    lock.releaseLock();
  }
  if (parentFolderId && writeResult && (writeResult.updated > 0 || writeResult.added > 0)) {
    invalidateFolderListCache_(parentFolderId);
  }
  return { saved: true, source: normalizedSource };
}

/**
 * Limit public northOffset writes to existing scenes rows.
 * Keep this separate from upserts for Drive sync and uploads so unregistered IDs cannot create rows.
 *
 * @param {string} fileId
 * @param {number|null} northOffset
 * @param {string=} source
 * @returns {{ saved:boolean, source?:string }}
 */
function updateExistingSceneNorthOffset_(fileId, northOffset, source) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return { saved: false };

  const number = toFiniteNumber_(northOffset);
  const normalizedSource = String(source || (number == null ? 'none' : 'xmp')).trim().toLowerCase();
  const lock = acquireLock_();
  let parentFolderId = '';
  let writeResult = null;
  try {
    const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
    if (!scenesSheet) return { saved: false };

    const snapshot = readSceneRows_(scenesSheet);
    const existing = snapshot.byFileId[targetId];
    if (!existing) return { saved: false };

    parentFolderId = String(existing.parentFolderId || '');
    writeResult = upsertScenes_([{
      fileId: targetId,
      northOffset: number,
      northOffsetSource: normalizedSource
    }], scenesSheet, snapshot);
  } finally {
    lock.releaseLock();
  }

  const saved = !!(writeResult && writeResult.updated > 0);
  if (parentFolderId && saved) invalidateFolderListCache_(parentFolderId);
  return { saved: saved, source: normalizedSource };
}

/**
 * Check public northOffset access before fetching a Drive blob.
 * In folder mode, require a registered 360° scene under the configured root. In single-image mode, require an exact file ID match.
 *
 * @param {string} fileId
 * @returns {{ allowed:boolean, mode?:string, scene?:Object|null, reason?:string }}
 */
function getNorthOffsetAccessContext_(fileId) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return { allowed: false, reason: 'empty-file-id' };

  const config = getAppConfig_();
  const configuredUrl = config[IMAGE_DRIVE_URL_CONFIG_KEY] || '';
  const rootFolderId = extractDriveFolderId_(configuredUrl) || '';
  const configuredFileId = extractDriveFileId_(configuredUrl) || '';
  const scenesSheet = getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
  const snapshot = scenesSheet ? readSceneRows_(scenesSheet) : { byFileId: {}, duplicateFileIds: [] };
  const scene = snapshot.byFileId[targetId] || null;

  if (rootFolderId) {
    if (!scene) return { allowed: false, reason: 'unregistered-scene' };
    if ((snapshot.duplicateFileIds || []).indexOf(targetId) !== -1) {
      return { allowed: false, reason: 'duplicate-scene-id', scene: scene };
    }
    if (normalizeSceneType_(scene.type) !== SCENE_TYPE_360) {
      return { allowed: false, reason: 'not-360-scene', scene: scene };
    }
    const parentFolderId = String(scene.parentFolderId || '').trim();
    if (!parentFolderId || !isDriveFolderWithinRoot_(parentFolderId, rootFolderId)) {
      return { allowed: false, reason: 'outside-configured-root', scene: scene };
    }
    try {
      const file = DriveApp.getFileById(targetId);
      if (String(file.getId() || '').trim() !== targetId) {
        return { allowed: false, reason: 'drive-id-mismatch', scene: scene };
      }
      if (IMAGE_MIME_TYPES.indexOf(String(file.getMimeType() || '')) === -1) {
        return { allowed: false, reason: 'not-image', scene: scene };
      }
      const parentFolderIds = getFileParentFolderIds_(file);
      if (parentFolderIds.indexOf(parentFolderId) === -1) {
        return { allowed: false, reason: 'drive-parent-mismatch', scene: scene };
      }
      const isActuallyWithinRoot = parentFolderIds.some(function(actualParentFolderId) {
        return isDriveFolderWithinRoot_(actualParentFolderId, rootFolderId);
      });
      if (!isActuallyWithinRoot) {
        return { allowed: false, reason: 'drive-outside-configured-root', scene: scene };
      }
      return { allowed: true, mode: 'folder', scene: scene, file: file };
    } catch (e) {
      return { allowed: false, reason: 'drive-validation-failed', scene: scene };
    }
  }

  if (configuredFileId && configuredFileId === targetId) {
    if (scene && normalizeSceneType_(scene.type) === SCENE_TYPE_2D) {
      return { allowed: false, reason: 'not-360-scene', scene: scene };
    }
    try {
      const file = DriveApp.getFileById(targetId);
      if (String(file.getId() || '').trim() !== targetId ||
          IMAGE_MIME_TYPES.indexOf(String(file.getMimeType() || '')) === -1) {
        return { allowed: false, reason: 'configured-file-invalid', scene: scene };
      }
      return { allowed: true, mode: 'single', scene: scene, file: file };
    } catch (e) {
      return { allowed: false, reason: 'drive-validation-failed', scene: scene };
    }
  }

  return { allowed: false, reason: 'not-configured-file' };
}

/**
 * Confirm public access and parse XMP once for uncached JPEGs only.
 * In folder mode, write only to existing scenes rows. Skip Drive reads for 2D, unregistered or out-of-root images.
 *
 * @param {string} fileId
 * @param {GoogleAppsScript.Drive.File=} file
 * @param {{fileId:string,allowed:boolean,scene:Object,file:Object}=} validatedAccess Only targets authorized by the server during this call.
 * @returns {number|null}
 */
function getOrExtractNorthOffset_(fileId, file, validatedAccess) {
  const targetId = String(fileId || '').trim();
  if (!targetId) return null;

  const access = validatedAccess && validatedAccess.fileId === targetId
    ? validatedAccess : getNorthOffsetAccessContext_(targetId);
  if (!access.allowed) return null;

  // Treat existing scenes rows as authoritative. Return manual or none without reading the blob, even for non-JPEGs.
  // When resetting to a blank auto value, avoid falling back to the old NORTH_<ID> entry in config.
  if (access.scene) {
    const sceneValue = toFiniteNumber_(access.scene.northOffset);
    const sceneSource = String(access.scene.northOffsetSource || '').trim().toLowerCase();
    if (sceneValue != null) return sceneValue;
    if (sceneSource === 'manual' || sceneSource === 'none') return null;
  } else {
    const cached = getCachedNorthOffset_(targetId);
    if (cached.cached) return cached.value;
  }

  const targetFile = file || access.file || DriveApp.getFileById(targetId);
  if (targetFile.getMimeType() !== 'image/jpeg') return null;

  const northOffset = toFiniteNumber_(extractHeadingFromBlob_(getImageHeadingBlob_(targetFile)));
  try {
    updateExistingSceneNorthOffset_(targetId, northOffset, northOffset == null ? 'none' : 'xmp');
  } catch (cacheError) {
    console.warn('northOffsetのscenes保存をスキップしました');
  }
  return northOffset;
}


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
function getDeliveryLabHtml_() { return "<!doctype html><html lang=\"ja\"><head><meta charset=\"utf-8\">\n<link rel=\"stylesheet\" href=\"https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.css\">\n<script src=\"https://cdn.jsdelivr.net/npm/pannellum@2.5.6/build/pannellum.js\"></script>\n<style>body{margin:0;background:#17191d;color:#fff;font:14px system-ui}header{padding:12px;display:flex;gap:12px;flex-wrap:wrap;align-items:center}select,button{font:inherit;padding:7px}#view{height:62vh}#status{padding:10px}pre{white-space:pre-wrap;max-height:25vh;overflow:auto;margin:8px}small{color:#bbc}</style>\n</head><body><header><strong>Google内の画像配信比較</strong>\n<select id=\"scene\" aria-label=\"比較する写真\"></select>\n<select id=\"method\" aria-label=\"配信方式\"><option value=\"single\">現在の一枚画像</option><option value=\"full\">軽い全景 → 高精細全景</option><option value=\"tiles\">軽い全景 → 分割画像</option><option value=\"profile\">一枚画像の処理内訳（改善後）</option><option value=\"profile-native\">一枚画像の処理内訳（従来の変換）</option></select>\n<label><input id=\"cold\" type=\"checkbox\" checked>アプリ内キャッシュを消して開始</label>\n<button id=\"start\" disabled>計測開始</button><button id=\"cancel\">中止</button><button id=\"series\" disabled>3方式を3回比較</button>\n<button id=\"encoding\" disabled>変換の改善前後を3回比較</button>\n<small>編集や共有設定の変更は行いません。サーバー側キャッシュは消去しません。</small></header>\n<div id=\"status\" role=\"status\">写真一覧を取得しています</div><div id=\"view\"></div><pre id=\"results\" aria-label=\"計測結果\"></pre>\n<script>\n(function(root) {\n  'use strict';\n  // Bounds of a rectilinear viewport on the sphere, including edge extrema.\n  function visibleTiles(yaw,pitch,hfov,vfov) {\n    if (![yaw,pitch,hfov,vfov].every(Number.isFinite)) return [];\n    pitch=Math.max(-90,Math.min(90,pitch));\n    if(hfov<=0 || vfov<=0 || hfov>=180 || vfov>=180)return [];\n    const h=Math.tan(hfov*Math.PI/360), v=Math.tan(vfov*Math.PI/360);\n    const sine=Math.sin(pitch*Math.PI/180), cosine=Math.cos(pitch*Math.PI/180), latitudes=[];\n    for(const u of [0,h]){\n      const vertical=[-v,v], extreme=cosine*(1+u*u)/sine;\n      if(Number.isFinite(extreme) && Math.abs(extreme)<=v)vertical.push(extreme);\n      for(const y of vertical)latitudes.push(Math.asin(Math.max(-1,Math.min(1,(sine+y*cosine)/Math.hypot(1,u,y))))*180/Math.PI);\n    }\n    const top=Math.min(90,Math.max(...latitudes)+.1), bottom=Math.max(-90,Math.min(...latitudes)-.1);\n    const nearestZ=cosine-v*Math.abs(sine);\n    const longitude=nearestZ<=0 ? 180 : Math.atan2(h,nearestZ)*180/Math.PI+.1;\n    const selected=[];\n    for(let y=0;y<4;y++) for(let x=0;x<8;x++) {\n      const latTop=90-y*45, latBottom=latTop-45, center=-180+(x+.5)*45;\n      const delta=Math.abs(((center-yaw+540)%360+360)%360-180);\n      if(latBottom<=top && latTop>=bottom && delta<=longitude+22.5) selected.push(y*8+x);\n    }\n    return selected;\n  }\n  const api={visibleTiles};\n  if(typeof module!=='undefined') module.exports=api;\n  else root.HemisphereProgressive=api;\n})(typeof window!=='undefined'?window:globalThis);\n</script>\n<script>\n'use strict';\nconst $=id=>document.getElementById(id), cache=new Map();\nlet generation=0, viewer=null, monitor=null, records=[], running=false, activeRpc=0;\nfunction rpc(name,args) {return new Promise((resolve,reject)=>{\n  if(activeRpc>=2){reject(Error('前の通信の終了を待って再試行してください'));return;}\n  activeRpc++;\n  const timer=setTimeout(()=>reject(Error('GAS応答が30秒以内にありませんでした')),30000);\n  const finish=callback=>value=>{activeRpc--;clearTimeout(timer);callback(value);};\n  google.script.run.withSuccessHandler(finish(resolve)).withFailureHandler(finish(()=>reject(Error('GASとの通信に失敗しました'))))[name](...args);\n});}\nfunction frame(){return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));}\nfunction decode(url){return new Promise((resolve,reject)=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>reject(Error('画像を復号できませんでした'));image.src=url;});}\nfunction saveCache(key,value) {\n  cache.delete(key);cache.set(key,{value,expires:Date.now()+300000,chars:JSON.stringify(value).length});\n  let chars=0;cache.forEach(entry=>chars+=entry.chars);\n  while(chars>24000000 || cache.size>100){const key=cache.keys().next().value;chars-=cache.get(key).chars;cache.delete(key);}\n}\nasync function measure(method,cold) {\n  const id=$('scene').value;\n  if(!id)throw Error('写真を選択してください');\n  if(cold)cache.clear();\n  const mine=++generation, started=performance.now();\n  clearInterval(monitor);if(viewer){viewer.destroy();viewer=null;}\n  const row={method,cache:cold?'cleared':'retained',firstImageReadyMs:null,firstSceneMs:null,currentViewMs:null,rpcMs:0,frameWaitMs:0,slowFrameWait:false,rpcCount:0,cacheHits:0,imageBytes:0,tiles:0,status:'running'};\n  records.push(row);const publish=()=>{$('results').textContent=JSON.stringify(records,null,2);};publish();\n  const current=()=>mine===generation;\n  async function paintWait(){const start=performance.now();await frame();const elapsed=performance.now()-start;row.frameWaitMs+=Math.round(elapsed);if(elapsed>250)row.slowFrameWait=true;}\n  async function get(name,args,key) {\n    const old=cache.get(key);if(old && old.expires>Date.now()){row.cacheHits++;return old.value;}\n    row.rpcCount++;const rpcStart=performance.now();let result;\n    try{result=await rpc(name,args);}finally{row.rpcMs+=Math.round(performance.now()-rpcStart);}\n    if(!result || !result.success)throw Error(result?.error || '画像を取得できませんでした');\n    if(!current())throw Error('中止');\n    if(result.timings)row.serverTimings=result.timings;\n    if(result.imageUrl)row.imageBytes+=Math.floor(result.imageUrl.split(',')[1].length*3/4);\n    if(result.tiles)result.tiles.forEach(tile=>row.imageBytes+=Math.floor(tile.imageUrl.split(',')[1].length*3/4));\n    if(!result.failed || !result.failed.length)saveCache(key,result);return result;\n  }\n  $('status').textContent='最初の景色を取得しています';\n  let first;\n  try {\n    first=method.startsWith('profile')?await get('getImageDeliveryProfile',[id,method==='profile-native'],id+':'+method):\n      method==='single'?await get('getImageDataUri',[id,'public','fast'],id+':single'):\n      await get('getSceneProgressiveImage',[id,'preview'],id+':preview');\n    const image=await decode(first.imageUrl);if(!current())throw Error('中止');\n    row.firstImageReadyMs=Math.round(performance.now()-started);publish();\n    const canvas=document.createElement('canvas');canvas.width=first.width||image.width;canvas.height=first.height||image.height;\n    const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,canvas.width,canvas.height);\n    const instance=pannellum.viewer('view',{type:'equirectangular',panorama:canvas,dynamic:true,dynamicUpdate:true,autoLoad:true,yaw:0,pitch:0,hfov:90,showControls:true});\n    viewer=instance;\n    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('描画タイムアウト')),15000);instance.on('load',()=>{clearTimeout(timer);resolve();});instance.on('error',()=>{clearTimeout(timer);reject(Error('描画失敗'));});if(instance.isLoaded()){clearTimeout(timer);resolve();}});\n    await paintWait();if(!current())throw Error('中止');instance.setUpdate(false);\n    row.firstSceneMs=Math.round(performance.now()-started);publish();\n    $('status').textContent=method==='single'||method.startsWith('profile')?'表示完了':'操作できます。細部を読み込んでいます';\n    if(method==='full') {\n      const full=await get('getSceneProgressiveImage',[id,'full'],id+':full:'+first.checksum);\n      const high=await decode(full.imageUrl);if(!current())throw Error('中止');\n      ctx.drawImage(high,0,0,canvas.width,canvas.height);instance.setUpdate(true);await paintWait();instance.setUpdate(false);\n    }\n    if(method==='tiles') {\n      const loaded=new Set();let fetching=false;\n      async function refine() {\n        if(fetching || !current())return;\n        fetching=true;\n        try {\n          while(current()) {\n            const hfov=instance.getHfov(), vfov=2*Math.atan(Math.tan(hfov*Math.PI/360)*$('view').clientHeight/$('view').clientWidth)*180/Math.PI;\n            const wanted=HemisphereProgressive.visibleTiles(instance.getYaw(),instance.getPitch(),hfov,vfov);\n            const missing=wanted.filter(index=>!loaded.has(index));\n            if(!missing.length)break;\n            const indices=missing.slice(0,8);\n            const batch=await get('getSceneTileBatch',[{fileId:id,checksum:first.checksum,tiles:indices}],id+':tiles:'+first.checksum+':'+indices.join(','));\n            for(const tile of batch.tiles){const picture=await decode(tile.imageUrl);if(!current())return;\n              ctx.drawImage(picture,(tile.index%8)*canvas.width/8,Math.floor(tile.index/8)*canvas.height/4,canvas.width/8,canvas.height/4);loaded.add(tile.index);}\n            instance.setUpdate(true);await paintWait();if(!current())return;instance.setUpdate(false);row.tiles=loaded.size;publish();\n            if(batch.failed.length)throw Error('一部の分割画像が取得できませんでした。再計測で再試行できます。');\n          }\n        } finally {fetching=false;}\n      }\n      await refine();\n      monitor=setInterval(()=>refine().catch(error=>{if(current()){clearInterval(monitor);$('status').textContent=error.message;}}),500);\n    }\n    if(!current())throw Error('中止');\n    row.currentViewMs=Math.round(performance.now()-started);row.status='complete';$('status').textContent='表示完了。ドラッグで方向を変えられます';publish();\n  } catch(error) {row.status=error.message;if(current())$('status').textContent=error.message;publish();}\n  return row;\n}\nasync function run(series) {\n  if(running)return;running=true;$('start').disabled=true;$('series').disabled=true;$('encoding').disabled=true;\n  try {\n    if(series){const methods=series==='encoding'?['profile-native','profile']:['single','full','tiles'];for(let repeat=0;repeat<3;repeat++)for(let offset=0;offset<methods.length;offset++){const row=await measure(methods[(offset+repeat)%methods.length],$('cold').checked);if(row.status!=='complete')return;}}\n    else await measure($('method').value,$('cold').checked);\n  } finally {running=false;$('start').disabled=false;$('series').disabled=false;$('encoding').disabled=false;}\n}\n$('start').onclick=()=>run(false);$('series').onclick=()=>run(true);\n$('encoding').onclick=()=>run('encoding');\n$('cancel').onclick=()=>{generation++;clearInterval(monitor);if(viewer)viewer.setUpdate(false);$('status').textContent='中止しました。送信済みの通信は応答を待ちます';};\nrpc('getConfig',['public',false]).then(config=>{for(const image of config.images||[]){const option=document.createElement('option');option.value=image.id;option.textContent=image.name;$('scene').append(option);} $('start').disabled=false;$('series').disabled=false;$('encoding').disabled=false;$('status').textContent='分割配信は派生画像を準備済みの写真を選んでください。一枚画像の計測は全写真で利用できます。';}).catch(error=>{$('status').textContent=error.message;});\n</script></body></html>\n"; }


// ============================================================
//  Web app entry point
// ============================================================

/** Read identity and roster data only at the edit entry point. Legacy URLs are read-only even for the administrator. */
function doGet(e) {
  const params = (e && e.parameter) || {};
  const mode = String(params.mode || '');
  const diagnostic = params.deliveryLab === '1';
  const template = diagnostic
    ? HtmlService.createTemplate(getDeliveryLabHtml_())
    : HtmlService.createTemplateFromFile('Index');
  template.initialMode = mode === 'public' || mode === 'internal' || mode === 'edit' ? mode : '';
  template.editAccess = mode === 'edit' && !diagnostic && params.editKey === undefined &&
    params.__editToken === undefined ? getEditAccess_() : null;
  if (!diagnostic) template.i18nJson = getI18nJson_(webLanguageScope_(template.editAccess));

  const output = template.evaluate()
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setTitle('360°Viewer - Hemisphere');
  if (mode !== 'edit' && !diagnostic) output.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  return output;
}

const AUDIO_VENDOR_VERSION = '1.50.8';
const AUDIO_VENDOR_START_MARKER = 'AUDIO_VENDOR_BUNDLE_START';
const AUDIO_VENDOR_END_MARKER = 'AUDIO_VENDOR_BUNDLE_END';

/**
 * Strictly validate and return the audio vendor section of App.html.
 *
 * @param {string} appSource
 * @returns {{ markerStart: number, markerEnd: number, source: string }}
 */
function locateAudioVendorRegion_(appSource) {
  const source = String(appSource || '');
  const startAt = source.indexOf(AUDIO_VENDOR_START_MARKER);
  const endAt = source.indexOf(AUDIO_VENDOR_END_MARKER);
  if (startAt === -1 || startAt !== source.lastIndexOf(AUDIO_VENDOR_START_MARKER)) {
    throw new Error('Audio vendor start marker must appear exactly once.');
  }
  if (endAt === -1 || endAt !== source.lastIndexOf(AUDIO_VENDOR_END_MARKER)) {
    throw new Error('Audio vendor end marker must appear exactly once.');
  }
  if (startAt >= endAt) {
    throw new Error('Audio vendor marker order is invalid.');
  }

  const markedStart = startAt + AUDIO_VENDOR_START_MARKER.length;
  const markedSource = source.slice(markedStart, endAt);
  const prefix = markedSource.match(/^(?:\r\n|\n)<script>(?:\r\n|\n)/);
  if (!prefix
      || markedSource.split('<script>').length - 1 !== 1
      || markedSource.split('</script>').length - 1 !== 1) {
    throw new Error('Audio vendor region must contain one directly wrapped script.');
  }
  const closingScriptAt = markedSource.indexOf('</script>');
  const suffix = markedSource.slice(closingScriptAt + '</script>'.length);
  if (!/^(?:\r\n|\n)$/.test(suffix)) {
    throw new Error('Audio vendor region has an invalid closing boundary.');
  }

  const contentStart = markedStart + prefix[0].length;
  const contentEnd = markedStart + closingScriptAt;
  const vendorSource = source.slice(contentStart, contentEnd);
  if (/<\/script/i.test(vendorSource)) {
    throw new Error('Audio vendor source contains an unsafe closing script sequence.');
  }
  return {
    markerStart: startAt,
    markerEnd: endAt + AUDIO_VENDOR_END_MARKER.length,
    source: vendorSource
  };
}

/**
 * Return the audio vendor bundle to the authenticated editor.
 *
 * @param {{ __actor: string }} payload
 * @returns {{ version: string, source: string }}
 */
function getAudioVendorBundle(payload) {
  requireAction_('getAudioVendorBundle', payload);
  let appSource;
  try {
    appSource = HtmlService.createHtmlOutputFromFile('App').getContent();
  } catch (_) {
    throw new Error('ATTACHMENT_UNAVAILABLE');
  }
  const region = locateAudioVendorRegion_(appSource);
  return { version: AUDIO_VENDOR_VERSION, source: region.source };
}

/**
 * Use <?!= include('filename') ?> in an HTML template
 * to embed the contents of another file.
 *
 * @param {string} filename Filename without its extension
 * @returns {string}
 */
function include(filename) {
  const source = HtmlService.createHtmlOutputFromFile(filename).getContent();
  if (filename !== 'App') return source;

  const region = locateAudioVendorRegion_(source);
  return source.slice(0, region.markerStart) + source.slice(region.markerEnd);
}


// ============================================================
//  Internal helper for reading settings from config
// ============================================================

/**
 * Return all config settings as a key-value object.
 *
 * @returns {{ [key: string]: string }}
 */
function getAppConfig_() {
  const ss    = getAppSpreadsheet_();
  const sheet = ss.getSheetByName(CONFIG_SHEET_NAME);
  if (!sheet) return {};

  const lastRow = sheet.getLastRow();
  if (lastRow <= 1) return {};

  const data   = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const config = {};
  data.forEach(function(row) {
    const key   = String(row[0]).trim();
    const value = String(row[1]).trim();
    if (key && value) config[key] = value;
  });
  return config;
}


// ============================================================
//  Client API
// ============================================================

/**
 * Return settings such as the image URL to the client.
 * For a folder IMAGE_DRIVE_URL, return its direct child images in the images array.
 * For a single file URL, return imageUrl for backward compatibility.
 *
 * @param {string} [mode] View mode. The client controls image delivery through delivery.
 * @param {boolean} [forceRefresh] Set to true to sync without the merged listing cache.
 * @returns {{ imageUrl?: string, fileId?: string, imageName?: string, images?: Array<{id:string,name:string}>, error?: string }}
 */
function getConfig(mode, forceRefresh) {
  let execUrl = '';
  try {
    const appConfig = getAppConfig_();
    execUrl = getConfiguredWebAppUrl_(appConfig);
    const imageDriveUrl = appConfig['IMAGE_DRIVE_URL'] || '';

    // Use the demo image when no URL is set
    if (!imageDriveUrl) {
      return { imageUrl: 'https://pannellum.org/images/alma.jpg', execUrl: execUrl };
    }

    const folderId = extractDriveFolderId_(imageDriveUrl);
    if (folderId) {
      const result = getConfigFromFolder_(folderId, {
        forceRefresh: !!forceRefresh,
        rootFolderId: folderId
      });
      result.execUrl = execUrl;
      result.rootFolderId = folderId;
      return result;
    }

    const fileId = extractDriveFileId_(imageDriveUrl);
    if (!fileId) return { imageUrl: 'https://pannellum.org/images/alma.jpg', execUrl: execUrl };

    const file = DriveApp.getFileById(fileId);
    return {
      imageUrl: 'https://lh3.googleusercontent.com/d/' + fileId + '=s0',
      fileId: fileId,
      imageName: file.getName(),
      execUrl: execUrl
    };
  } catch (e) {
    return { errorCode: 'CONFIG_UNAVAILABLE', error: '画像の取得に失敗しました。ファイルIDまたは権限を確認してください。', execUrl: execUrl };
  }
}

/**
 * List image files directly inside a folder by ID.
 *
 * @param {string} folderId
 * @param {{forceRefresh?:boolean,rootFolderId?:string,newSceneOverridesByFileId?:Object}|boolean=} options
 * @returns {{ images: Array<{id:string,name:string,imageUrl:string}>, error?: string }}
 */
function getConfigFromFolder_(folderId, options) {
  const opts = options === true ? { forceRefresh: true } : (options || {});
  let lock = null;
  try {
    if (!opts.forceRefresh && !opts.newSceneOverridesByFileId) {
      const cached = getCachedFolderList_(folderId);
      if (cached) return cached;
    }

    lock = opts.lockAlreadyHeld ? null : acquireLock_();
    if (!opts.forceRefresh && !opts.newSceneOverridesByFileId) {
      const cachedAfterLock = getCachedFolderList_(folderId);
      if (cachedAfterLock) return cachedAfterLock;
    }

    const syncOptions = Object.assign({}, opts, { lockAlreadyHeld: true });
    const result = syncDriveFolderToScenes_(folderId, syncOptions);
    // Publish under the same lock as renames, deletions and uploads to prevent stale listings from repopulating an invalidated cache.
    setCachedFolderList_(folderId, result);
    return result;
  } catch (e) {
    const errorStage = e && ['drive-list', 'scenes-sync'].includes(e.sceneSyncStage) ? e.sceneSyncStage : 'unknown';
    console.error('[scene-sync] stage=' + errorStage);
    return {
      errorCode: 'CONFIG_UNAVAILABLE', error: 'フォルダまたはscenesの同期に失敗しました。フォルダID、権限、scenesシートを確認してください。',
      errorStage: errorStage
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Follow only the target folder's ancestors to check that it is under the configured root.
 * Avoid recursively scanning all descendant folders.
 *
 * @param {string} folderId
 * @param {string} rootFolderId
 * @param {Object<string,Array<string>>=} parentIdsByFolder Parent lists for this read check only. Discard after Drive changes.
 * @returns {boolean}
 */
function isDriveFolderWithinRoot_(folderId, rootFolderId, parentIdsByFolder) {
  const targetId = String(folderId || '').trim();
  const rootId = String(rootFolderId || '').trim();
  if (!targetId || !rootId) return false;
  if (targetId === rootId) return true;

  const pendingIds = [targetId];
  const visited = {};
  let inspected = 0;
  while (pendingIds.length > 0 && inspected < 100) {
    const currentId = pendingIds.shift();
    if (!currentId || visited[currentId]) continue;
    visited[currentId] = true;
    inspected += 1;

    let parentIds;
    if (parentIdsByFolder && Object.prototype.hasOwnProperty.call(parentIdsByFolder, currentId)) {
      parentIds = parentIdsByFolder[currentId];
    } else {
      const folder = DriveApp.getFolderById(currentId);
      const parents = folder.getParents();
      parentIds = [];
      while (parents.hasNext()) parentIds.push(String(parents.next().getId() || '').trim());
      if (parentIdsByFolder) parentIdsByFolder[currentId] = parentIds;
    }
    for (let i = 0; i < parentIds.length; i++) {
      const parentId = parentIds[i];
      if (parentId === rootId) return true;
      if (parentId && !visited[parentId]) pendingIds.push(parentId);
    }
  }
  return false;
}

/**
 * Public wrapper for clients to list subfolders and images in a folder.
 * Called when opening a subfolder in the sidebar, among other actions.
 *
 * @param {string} folderId Google Drive folder ID
 * @param {boolean=} forceRefresh Set to true to bypass the cache and sync.
 * @returns {{ images: Array, error?: string }}
 */
function navigateToFolder(folderId, forceRefresh) {
  if (!folderId) return { errorCode: 'CONFIG_UNAVAILABLE', error: 'フォルダIDが指定されていません。' };
  let rootFolderId = '';
  try {
    rootFolderId = extractDriveFolderId_(getAppConfig_()[IMAGE_DRIVE_URL_CONFIG_KEY] || '') || '';
  } catch (e) {
    rootFolderId = '';
  }
  if (!rootFolderId) {
    return { errorCode: 'CONFIG_UNAVAILABLE', error: '設定済みルートフォルダを確認できません。configを確認してください。' };
  }
  try {
    if (!isDriveFolderWithinRoot_(folderId, rootFolderId)) {
      console.warn(
        '[scene-sync] stage=folder-scope: configured root subtree rejected'
      );
      return { errorCode: 'CONFIG_UNAVAILABLE', error: '指定フォルダは設定済みルートフォルダの配下ではありません。' };
    }
  } catch (scopeError) {
    console.error('[scene-sync] stage=folder-scope');
    return {
      errorCode: 'CONFIG_UNAVAILABLE', error: '指定フォルダの範囲確認に失敗しました。フォルダIDまたは権限を確認してください。',
      errorStage: 'drive-list'
    };
  }
  return getConfigFromFolder_(folderId, {
    forceRefresh: forceRefresh !== false,
    rootFolderId: rootFolderId
  });
}

/**
 * Convert a Drive file to a Base64 data URI.
 *
 * @param {GoogleAppsScript.Drive.File} file
 * @returns {string} Data URI
 */
function fileToDataUri_(file) {
  const blob   = file.getBlob();
  const base64 = Utilities.base64Encode(blob.getBytes());
  return 'data:' + blob.getContentType() + ';base64,' + base64;
}

/** Read dimensions from the JPEG SOF marker without converting image data to text. Reject truncated data. */
function readJpegDimensions_(bytes) {
  function byte(index) { return bytes[index] & 255; }
  if (!bytes || bytes.length < 4 || byte(0) !== 255 || byte(1) !== 216) return null;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (byte(offset) !== 255) return null;
    while (byte(offset) === 255) offset++;
    const marker = byte(offset++);
    if (marker === 217 || marker === 218) return null;
    if (marker === 1 || (marker >= 208 && marker <= 215)) continue;
    const length = (byte(offset) << 8) + byte(offset + 1);
    if (length < 2 || offset + length > bytes.length) return null;
    if ([192,193,194,195,197,198,199,201,202,203,205,206,207].indexOf(marker) !== -1) {
      if (length < 8) return null;
      return { width: (byte(offset + 5) << 8) + byte(offset + 6), height: (byte(offset + 3) << 8) + byte(offset + 4) };
    }
    offset += length;
  }
  return null;
}

/**
 * Fetch a Drive preview with authentication. The requested size is a hint.
 * Use the original image if Google changes the service, the thumbnail is too small, the aspect ratio differs or the fetch fails.
 * Keep thumbnailLink and the OAuth token on the server.
 */
function getFastImageDataUri_(file, profile) {
  try {
    const metadata = Drive.Files.get(file.getId(), { fields: 'thumbnailLink,imageMediaMetadata(width,height,rotation),size' });
    if (profile) profile.mark('previewMetadataMs');
    const source = metadata.imageMediaMetadata || {};
    const width = Number(source.width), height = Number(source.height);
    const link = String(metadata.thumbnailLink || '');
    if (!(width > 4096 && height > 0) || Number(source.rotation || 0) !== 0) return null;
    if (!/^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(link) || !/=s\d+$/.test(link)) return null;
    const response = UrlFetchApp.fetch(link.replace(/=s\d+$/, '=w4096'), {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      followRedirects: false,
      muteHttpExceptions: true
    });
    if (response.getResponseCode() !== 200) return null;
    const blob = response.getBlob();
    if (String(blob.getContentType()).split(';')[0] !== 'image/jpeg') return null;
    const bytes = blob.getBytes();
    if (profile) profile.mark('previewFetchMs');
    if (bytes.length > 3 * 1024 * 1024 || bytes.length >= Number(metadata.size)) return null;
    const dimensions = readJpegDimensions_(bytes);
    if (!dimensions || dimensions.width < 2048 || dimensions.width > 4096 ||
        Math.abs(dimensions.height - dimensions.width * height / width) > 2) return null;
    const result = 'data:image/jpeg;base64,' + (profile && profile.nativeEncoding
      ? Utilities.base64Encode(bytes) : encodeImageBytes_(bytes));
    if (profile) profile.mark('encodingMs');
    return result;
  } catch (error) {
    console.warn('縮小画像を取得できなかったため原寸画像を使用します。');
    return null;
  }
}

/** Fetch only the first 128 KiB needed for heading extraction from a JPEG the caller already authorized. */
function getImageHeadingBlob_(file) {
  try {
    const response = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(file.getId()) + '?alt=media', {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=0-131071' },
      followRedirects: false,
      muteHttpExceptions: true
    });
    if (response.getResponseCode() === 206) {
      const headers = response.getHeaders();
      const range = String(headers['Content-Range'] || headers['content-range'] || '').match(/^bytes 0-(\d+)\/\d+$/);
      const blob = response.getBlob();
      const length = blob.getBytes().length;
      if (range && length > 0 && length <= 131072 && Number(range[1]) + 1 === length) return blob;
    }
  } catch (error) {
    console.warn('画像の部分取得を利用できなかったため従来方式で方位を取得します。');
  }
  return file.getBlob();
}

/**
 * Extract a file ID from a Google Drive URL.
 *
 * @param {string} url
 * @returns {string|null}
 */
function extractDriveFileId_(url) {
  if (!url || url === 'YOUR_GOOGLE_DRIVE_IMAGE_URL_HERE') return null;
  if (/\/folders\//.test(url)) return null;
  const match = url.match(/(?:\/d\/|[?&]id=)([a-zA-Z0-9_-]{15,})/);
  return match ? match[1] : null;
}

/**
 * Extract a folder ID from a Google Drive folder URL.
 *
 * @param {string} url
 * @returns {string|null}
 */
function extractDriveFolderId_(url) {
  if (!url) return null;
  const match = url.match(/\/folders\/([a-zA-Z0-9_-]{15,})/);
  return match ? match[1] : null;
}

/**
 * Restrict public image delivery to the configured IMAGE_DRIVE_URL.
 * In folder mode, apply the same scene and Drive checks as for editing. For a single image, require an exact ID match.
 *
 * @param {string} fileId
 * @returns {{fileId:string,file:Object,scene?:Object|null,rootFolderId:string}}
 */
function getReadableImageContext_(fileId, profile) {
  const targetId = String(fileId || '').trim();
  if (!targetId) throw new Error('ファイルIDが指定されていません。');

  const config = getAppConfig_();
  if (profile) profile.mark('configMs');
  const configuredUrl = config[IMAGE_DRIVE_URL_CONFIG_KEY] || '';
  const rootFolderId = extractDriveFolderId_(configuredUrl) || '';
  if (rootFolderId) return getEditableSceneContext_(targetId, { appConfig: config, profile: profile });

  const configuredFileId = extractDriveFileId_(configuredUrl) || '';
  if (!configuredFileId || configuredFileId !== targetId) {
    throw new Error('対象画像は設定済みIMAGE_DRIVE_URLの範囲外です。');
  }
  const file = DriveApp.getFileById(targetId);
  if (String(file.getId() || '').trim() !== targetId) {
    throw new Error('DriveファイルIDが設定内容と一致しません。');
  }
  if (IMAGE_MIME_TYPES.indexOf(String(file.getMimeType() || '')) === -1) {
    throw new Error('対象ファイルは対応画像形式ではありません。');
  }
  return { fileId: targetId, file: file, scene: null, rootFolderId: '' };
}

/**
 * Return the image URL for a file ID for lazy loading.
 * The client calls this when switching scenes in folder mode.
 *
 * @param {string} fileId Google Drive file ID
 * @param {string} [mode] Return a Base64 data URI for 'public' and a direct lh3 link otherwise.
 * @returns {{ success: boolean, imageUrl?: string, error?: string }}
 */
/** Derived images stay under the existing private attachment root. Callers hold the write lock. */
function getSceneThumbnailFolder_(createIfMissing) {
  const root = getHotspotRootFolder_(false);
  if (!root) return null;
  const folders = root.getFoldersByName('thumbnail');
  if (!folders.hasNext()) return createIfMissing ? root.createFolder('thumbnail') : null;
  const folder = folders.next();
  if (folders.hasNext()) throw new Error('サムネイルフォルダが重複しています。');
  return folder;
}

/** Encode bounded preview bytes locally, avoiding the Utilities service's large-array conversion. */
function encodeImageBytes_(bytes) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const chunks = [];
  let chunk = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] & 255, b = bytes[i + 1] & 255, c = bytes[i + 2] & 255;
    chunk += alphabet[a >> 2] + alphabet[((a & 3) << 4) | (b >> 4)] +
      (i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=') +
      (i + 2 < bytes.length ? alphabet[c & 63] : '=');
    if (chunk.length >= 32768) { chunks.push(chunk); chunk = ''; }
  }
  chunks.push(chunk);
  return chunks.join('');
}

/** Authorize every read, including cache hits. Never return a signed Drive URL. */
function readSceneThumbnail_(fileId, persist, payload) {
  const context = getReadableImageContext_(fileId);
  const metadata = Drive.Files.get(context.fileId, { fields: 'md5Checksum,thumbnailLink' });
  const checksum = String(metadata.md5Checksum || '');
  const name = 'scene-v1-' + context.fileId + '-' + checksum + '.jpg';
  const reusable = /^[a-f0-9]{32}$/i.test(checksum);
  let folder = getSceneThumbnailFolder_(false);
  if (folder && reusable) {
    const files = folder.getFilesByName(name);
    if (files.hasNext()) {
      const file = files.next();
      if (file.getSize() <= 100000) return { success: true, imageUrl: fileToDataUri_(file) };
    }
  }
  const link = String(metadata.thumbnailLink || '');
  if (!/^https:\/\/lh[0-9]+\.googleusercontent\.com\//.test(link) || !/=s\d+$/.test(link)) {
    throw new Error('サムネイルを利用できません。');
  }
  const response = UrlFetchApp.fetch(link.replace(/=s\d+$/, '=w320'), {
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
    followRedirects: false, muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error('サムネイル取得失敗');
  const blob = response.getBlob();
  const bytes = blob.getBytes();
  const dimensions = readJpegDimensions_(bytes);
  if (String(blob.getContentType()).split(';')[0] !== 'image/jpeg' || bytes.length > 100000 ||
      !dimensions || dimensions.width > 640 || dimensions.height > 640) throw new Error('サムネイル形式不正');
  if (persist && reusable) {
    const lock = acquireLock_();
    try {
      requireAction_('prepareSceneThumbnail', payload);
      folder = getSceneThumbnailFolder_(true);
      // Another editor may have completed the same generation while we fetched it.
      if (folder && !folder.getFilesByName(name).hasNext()) folder.createFile(blob.setName(name));
    } finally { lock.releaseLock(); }
  }
  return { success: true, imageUrl: 'data:image/jpeg;base64,' + Utilities.base64Encode(bytes) };
}

function getSceneThumbnail(fileId) {
  try { return readSceneThumbnail_(fileId, false); }
  catch (error) { return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: 'サムネイルを取得できませんでした。' }; }
}

/** Read-only experimental derivatives. Revalidate scene scope and source revision on every RPC. */
function getGooglePackContext_(fileId) {
  const context = getReadableImageContext_(fileId);
  const checksum = String(Drive.Files.get(context.fileId, { fields: 'md5Checksum' }).md5Checksum || '');
  if (!/^[a-f0-9]{32}$/.test(checksum)) throw new Error('Unsupported source');
  const cacheKey = 'google-pack-v1:' + (context.rootFolderId || '') + ':' + context.fileId + ':' + checksum;
  let metadataCache = null;
  try {
    metadataCache = CacheService.getScriptCache();
    const cached = metadataCache.get(cacheKey);
    if (cached) return JSON.parse(cached);
  } catch (cacheError) { /* Cache is optional; authorization and revision checks above are never skipped. */ }
  const root = getHotspotRootFolder_(false);
  function uniqueFolder(parent, name) {
    if (!parent) throw new Error('No pack');
    const entries = parent.getFoldersByName(name);
    if (!entries.hasNext()) throw new Error('No pack');
    const folder = entries.next();
    if (entries.hasNext()) throw new Error('Duplicate pack');
    return folder;
  }
  const parent = uniqueFolder(root, 'progressive');
  const folder = uniqueFolder(parent, 'google-v1-' + context.fileId + '-' + checksum);
  const manifests = folder.getFilesByName('manifest.json');
  if (!manifests.hasNext()) throw new Error('Incomplete pack');
  const manifestFile = manifests.next();
  if (manifests.hasNext() || manifestFile.getSize() > 20000) throw new Error('Invalid manifest');
  const manifest = JSON.parse(manifestFile.getBlob().getDataAsString());
  if (manifest.schemaVersion !== 1 || manifest.sceneId !== context.fileId || manifest.checksum !== checksum ||
      !Number.isInteger(manifest.width) || manifest.width < 512 || manifest.width > 4096 || manifest.width % 8 ||
      manifest.height !== manifest.width / 2 || manifest.columns !== 8 || manifest.rows !== 4) throw new Error('Invalid manifest');
  const listing = Drive.Files.list({q: "'" + folder.getId() + "' in parents and trashed = false", pageSize:100,
    fields:'nextPageToken,files(id,name,size,mimeType)'});
  if (listing.nextPageToken) throw new Error('Oversized pack');
  const result = { checksum:checksum, manifest:manifest, files:listing.files || [] };
  try { if (metadataCache) metadataCache.put(cacheKey, JSON.stringify(result), 120); } catch (cacheError) { /* optional */ }
  return result;
}

function getSceneProgressiveImage(fileId, kind) {
  try {
    if (kind !== 'preview' && kind !== 'full') throw new Error('Invalid kind');
    const context = getGooglePackContext_(fileId);
    const matches = context.files.filter(function(file) { return file.name === kind + '.jpg'; });
    if (matches.length !== 1 || Number(matches[0].size) > 4000000 || matches[0].mimeType !== 'image/jpeg') throw new Error('Missing image');
    const file = DriveApp.getFileById(matches[0].id);
    return { success:true, checksum:context.checksum, width:context.manifest.width, height:context.manifest.height,
      imageUrl:fileToDataUri_(file) };
  } catch (error) { return { success:false, errorCode: 'IMAGE_UNAVAILABLE', error: '比較用画像が未準備、変更済み、または取得できません。' }; }
}

function getSceneTileBatch(request) {
  try {
    const req = request || {};
    if (!Array.isArray(req.tiles) || !req.tiles.length || req.tiles.length > 8 ||
        req.tiles.some(function(index) { return !Number.isInteger(index) || index < 0 || index >= 32; })) throw new Error('Invalid tiles');
    const context = getGooglePackContext_(req.fileId);
    if (req.checksum !== context.checksum) throw new Error('Stale pack');
    const indices = Array.from(new Set(req.tiles));
    let total = 0;
    const files = indices.map(function(index) {
      const matches = context.files.filter(function(file) { return file.name === 'tile-' + index + '.jpg'; });
      if (matches.length !== 1 || matches[0].mimeType !== 'image/jpeg' || !(Number(matches[0].size) > 0) || Number(matches[0].size) > 400000) throw new Error('Missing tile');
      total += Number(matches[0].size);
      return matches[0];
    });
    if (total > 2000000) throw new Error('Oversized batch');
    const token = ScriptApp.getOAuthToken();
    const responses = UrlFetchApp.fetchAll(files.map(function(file) {
      return {url:'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(file.id) + '?alt=media',
        headers:{Authorization:'Bearer ' + token}, followRedirects:false, muteHttpExceptions:true};
    }));
    const tiles = [], failed = [];
    responses.forEach(function(response, i) {
      if (response.getResponseCode() !== 200) { failed.push(indices[i]); return; }
      const blob = response.getBlob(), bytes = blob.getBytes(), size = readJpegDimensions_(bytes);
      if (bytes.length > 400000 || String(blob.getContentType()).split(';')[0] !== 'image/jpeg' || !size ||
          size.width !== context.manifest.width / 8 || size.height !== context.manifest.height / 4) { failed.push(indices[i]); return; }
      tiles.push({index:indices[i], imageUrl:'data:image/jpeg;base64,' + Utilities.base64Encode(bytes)});
    });
    return {success:true, tiles:tiles, failed:failed};
  } catch (error) { return {success:false, errorCode: 'IMAGE_UNAVAILABLE', error: '分割画像を取得できませんでした。'}; }
}

function prepareSceneThumbnail(payload) {
  requireAction_('prepareSceneThumbnail', payload);
  try {
    return readSceneThumbnail_(payload.fileId, true, payload);
  } catch (error) {
    rethrowAccessError_(error);
    return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: 'サムネイルを準備できませんでした。' };
  }
}

/** Read-only diagnostics; returns durations, never tokens or signed Drive URLs. */
function getImageDeliveryProfile(fileId, nativeEncoding) {
  const started = Date.now(), timings = {};
  let previous = started;
  const profile = { nativeEncoding: nativeEncoding === true, mark: function(name) { const now = Date.now(); timings[name] = now - previous; previous = now; } };
  try {
    const context = getReadableImageContext_(fileId, profile);
    timings.authorizationMs = Date.now() - started;
    previous = Date.now();
    const preview = getFastImageDataUri_(context.file, profile);
    const imageUrl = preview || fileToDataUri_(context.file);
    if (!preview) profile.mark('originalFallbackMs');
    timings.totalMs = Date.now() - started;
    return { success: true, imageUrl: imageUrl, quality: preview ? 'fast' : 'original', timings: timings };
  } catch (error) {
    return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: '画像の取得に失敗しました。' };
  }
}

function getImageDataUri(fileId, mode, quality) {
  try {
    const context = getReadableImageContext_(fileId);
    const file = context.file;
    if (mode === 'public') {
      const preview = quality === 'fast' ? getFastImageDataUri_(file) : null;
      return { success: true, imageUrl: preview || fileToDataUri_(file), quality: preview ? 'fast' : 'original' };
    }
    return { success: true, imageUrl: 'https://lh3.googleusercontent.com/d/' + context.fileId + '=s0' };
  } catch (e) {
    console.error('getImageDataUri エラー');
    return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: '画像の取得に失敗しました。' };
  }
}

/**
 * Return the photo attached to a hotspot as a Base64 data URI.
 *
 * @param {{fileId:string,hotspotId:string,photoId:string}} request Public read request identifying the association in info
 * @returns {{ success: boolean, dataUri?: string, error?: string }}
 */
function getHotspotPhotoDataUri(request) {
  try {
    const req = request && typeof request === 'object' ? request : {};
    const fileId = String(req.fileId || '').trim();
    const hotspotId = String(req.hotspotId || '').trim();
    const photoId = String(req.photoId || '').trim();
    if (!fileId || !hotspotId || !photoId) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真の関連付け情報が不足しています。' };
    }

    const hotspotContext = getHotspotStorageContext_(fileId);

    // Match the scene, hotspot and photo IDs against the current info row before accessing the photo in Drive.
    const sheet = getAppSpreadsheet_().getSheetByName(INFO_SHEET_NAME);
    if (!sheet || sheet.getLastRow() <= 1 || !hasReadableInfoSheetSchema_(sheet)) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真は公開中のホットスポットに関連付けられていません。' };
    }
    const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, INFO_HEADERS.length).getValues();
    const allowedStorageIds = [String(hotspotContext.storageFileId || '')];
    if (!hotspotContext.rootFolderId && allowedStorageIds.indexOf('') === -1) {
      allowedStorageIds.push('');
    }
    const isAssociated = data.some(function(row) {
      return allowedStorageIds.indexOf(String(row[1] || '').trim()) !== -1 &&
        String(row[ID_COL_INDEX] || '').trim() === hotspotId &&
        String(row[10] || '').trim() === photoId;
    });
    if (!isAssociated) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真は公開中のホットスポットに関連付けられていません。' };
    }

    let photoFile = null;
    if (hotspotContext.rootFolderId) {
      try {
        const scenePhotoContext = getEditableSceneContext_(photoId);
        if (scenePhotoContext.rootFolderId === hotspotContext.rootFolderId) {
          photoFile = scenePhotoContext.file;
        }
      } catch (scenePhotoError) {
        // For photos absent from scenes, proceed to the designated attachment folder check.
      }
    }
    if (!photoFile) {
      photoFile = getManagedHotspotPhotoFile_(photoId);
    }
    if (!photoFile) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真は公開可能な保存先にありません。' };
    }
    return { success: true, dataUri: fileToDataUri_(photoFile) };
  } catch (e) {
    console.error('getHotspotPhotoDataUri エラー');
    return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真の取得に失敗しました。' };
  }
}

/**
 * Get the current parent folder ID of a Drive file.
 *
 * @param {GoogleAppsScript.Drive.File} file
 * @returns {Array<string>}
 */
function getFileParentFolderIds_(file) {
  const parentIds = [];
  const parents = file.getParents();
  while (parents.hasNext()) {
    const parentId = String(parents.next().getId() || '');
    if (parentId && parentIds.indexOf(parentId) === -1) parentIds.push(parentId);
  }
  return parentIds;
}

/** Identify the MIME type from the uploaded image's byte signature. */
function detectHotspotPhotoMime_(bytes) {
  const data = bytes || [];
  const byteAt = function(index) { return Number(data[index]) & 0xff; };
  if (data.length >= 3 && byteAt(0) === 0xff && byteAt(1) === 0xd8 && byteAt(2) === 0xff) {
    return 'image/jpeg';
  }
  if (data.length >= 8 &&
      byteAt(0) === 0x89 && byteAt(1) === 0x50 && byteAt(2) === 0x4e && byteAt(3) === 0x47 &&
      byteAt(4) === 0x0d && byteAt(5) === 0x0a && byteAt(6) === 0x1a && byteAt(7) === 0x0a) {
    return 'image/png';
  }
  if (data.length >= 12 &&
      byteAt(0) === 0x52 && byteAt(1) === 0x49 && byteAt(2) === 0x46 && byteAt(3) === 0x46 &&
      byteAt(8) === 0x57 && byteAt(9) === 0x45 && byteAt(10) === 0x42 && byteAt(11) === 0x50) {
    return 'image/webp';
  }
  return '';
}

/** Decode the hotspot attachment and check that its MIME type, extension, size and actual bytes agree. */
function normalizeHotspotPhotoUpload_(photoUpload) {
  if (!photoUpload || typeof photoUpload !== 'object') {
    throw new Error('写真アップロードデータが不正です。');
  }
  const mimeType = String(photoUpload.mimeType || '').trim().toLowerCase();
  const allowedExtensions = HOTSPOT_PHOTO_MIME_EXTENSIONS[mimeType];
  if (!allowedExtensions) {
    throw new Error('写真はJPEG、PNG、WebP形式だけアップロードできます。');
  }

  const originalFileName = String(photoUpload.fileName || '').trim();
  if (!originalFileName || /[\u0000-\u001f\u007f-\u009f]/.test(originalFileName)) {
    throw new Error('写真ファイル名が不正です。');
  }
  const extensionMatch = originalFileName.match(/\.([A-Za-z0-9]+)$/);
  const suppliedExtension = extensionMatch ? String(extensionMatch[1] || '').toLowerCase() : '';
  if (allowedExtensions.indexOf(suppliedExtension) === -1) {
    throw new Error('写真のMIMEと拡張子が一致しません。');
  }

  const originalSizeBytes = photoUpload.originalSizeBytes;
  const declaredSizeBytes = photoUpload.sizeBytes;
  if (typeof originalSizeBytes !== 'number' || !isFinite(originalSizeBytes) ||
      originalSizeBytes <= 0 || Math.floor(originalSizeBytes) !== originalSizeBytes) {
    throw new Error('元写真のサイズが不正です。');
  }
  if (originalSizeBytes > HOTSPOT_PHOTO_ORIGINAL_MAX_BYTES) {
    throw new Error('元写真は20MB以下を選択してください。');
  }
  if (typeof declaredSizeBytes !== 'number' || !isFinite(declaredSizeBytes) ||
      declaredSizeBytes <= 0 || Math.floor(declaredSizeBytes) !== declaredSizeBytes) {
    throw new Error('処理後写真のサイズが不正です。');
  }
  if (declaredSizeBytes > HOTSPOT_PHOTO_FINAL_MAX_BYTES) {
    throw new Error('処理後写真は6MB以下にしてください。');
  }

  const base64 = String(photoUpload.base64 || '');
  const maximumBase64Length = Math.ceil(HOTSPOT_PHOTO_FINAL_MAX_BYTES / 3) * 4 + 4;
  if (!base64 || base64.length > maximumBase64Length || base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || /=/.test(base64.slice(0, -2))) {
    throw new Error('写真のBase64データが不正です。');
  }

  let bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (decodeError) {
    throw new Error('写真のBase64データを復号できません。');
  }
  if (!bytes || bytes.length === 0 || bytes.length !== declaredSizeBytes) {
    throw new Error('写真の申告サイズと実データのサイズが一致しません。');
  }
  if (bytes.length > HOTSPOT_PHOTO_FINAL_MAX_BYTES) {
    throw new Error('処理後写真は6MB以下にしてください。');
  }
  const detectedMimeType = detectHotspotPhotoMime_(bytes);
  if (!detectedMimeType || detectedMimeType !== mimeType) {
    throw new Error('写真のMIME、拡張子、実データの形式が一致しません。');
  }

  return {
    bytes: bytes,
    mimeType: mimeType,
    extension: mimeType === 'image/jpeg' ? 'jpg' : allowedExtensions[0],
    originalFileName: originalFileName,
    originalSizeBytes: originalSizeBytes,
    sizeBytes: bytes.length
  };
}

function getFolderParentObjects_(folder) {
  const result = [];
  const parents = folder.getParents();
  while (parents.hasNext()) result.push(parents.next());
  return result;
}

function getHotspotFolderContainerContext_() {
  const spreadsheet = getAppSpreadsheet_();
  if (!spreadsheet || !spreadsheet.getId()) {
    throw new Error('本体スプレッドシートを特定できません。');
  }
  const spreadsheetFile = DriveApp.getFileById(spreadsheet.getId());
  const spreadsheetParents = getFolderParentObjects_(spreadsheetFile);
  const spreadsheetParentIds = spreadsheetParents.map(function(folder) {
    return String(folder.getId() || '').trim();
  }).filter(Boolean);
  if (spreadsheetParentIds.length === 0) {
    throw new Error('本体スプレッドシートの親フォルダを特定できません。');
  }
  const configuredImageRootId = extractDriveFolderId_(
    getAppConfig_()[IMAGE_DRIVE_URL_CONFIG_KEY] || ''
  ) || '';
  const eligibleParents = spreadsheetParents.filter(function(folder) {
    const folderId = String(folder.getId() || '').trim();
    return !configuredImageRootId || !isDriveFolderWithinRoot_(folderId, configuredImageRootId);
  });
  if (eligibleParents.length === 0) {
    throw new RpcValidationError_('HotspotフォルダはIMAGE_DRIVE_URL配下には作成・移行できません。');
  }
  return {
    spreadsheetParentIds: spreadsheetParentIds,
    parentFolder: eligibleParents[0],
    configuredImageRootId: configuredImageRootId
  };
}

function getOfficialDriveFolder_(folderId, propertyKey) {
  if (!folderId) return null;
  let folder;
  try {
    folder = DriveApp.getFolderById(folderId);
  } catch (error) {
    throw new Error('ScriptProperties の ' + propertyKey + ' が壊れています。');
  }
  if (String(folder.getId() || '').trim() !== folderId) {
    throw new Error('ScriptProperties の ' + propertyKey + ' とDriveフォルダIDが一致しません。');
  }
  return folder;
}

function findDirectChildFoldersByName_(parentFolder, name, ignoredFolderId) {
  const matches = [];
  const ignoredId = String(ignoredFolderId || '').trim();
  const folders = parentFolder.getFolders();
  while (folders.hasNext()) {
    const folder = folders.next();
    const folderId = String(folder.getId() || '').trim();
    if (folderId === ignoredId) continue;
    if (String(folder.getName() || '') === name) matches.push(folder);
  }
  return matches;
}

function findDirectChildFolderByName_(parentFolder, name, ignoredFolderId) {
  const matches = findDirectChildFoldersByName_(parentFolder, name, ignoredFolderId);
  return matches.length > 0 ? matches[0] : null;
}

function assertNoUntrackedHotspotFolderName_(parentFolder, name, officialId) {
  if (findDirectChildFoldersByName_(parentFolder, name, officialId).length > 0) {
    throw new Error('正式IDに紐付かない同名の「' + name + '」フォルダがあるため自動採用・重複作成を停止しました。');
  }
}

function createHotspotFolderMigrationError_(message, unsafe) {
  const error = new Error(message);
  error.hotspotFolderMigrationUnsafe = !!unsafe;
  return error;
}

function getHotspotFolderPropertyIds_(properties) {
  return {
    rootId: String(properties.getProperty(HOTSPOT_FOLDER_ID_KEY) || '').trim(),
    photoId: String(properties.getProperty(HOTSPOT_PHOTO_FOLDER_ID_KEY) || '').trim(),
    audioId: String(properties.getProperty(HOTSPOT_AUDIO_FOLDER_ID_KEY) || '').trim()
  };
}

function getHotspotFolderConfigKeys_() {
  return [
    HOTSPOT_FOLDER_URL_CONFIG_KEY,
    HOTSPOT_PHOTO_FOLDER_URL_CONFIG_KEY,
    HOTSPOT_AUDIO_FOLDER_URL_CONFIG_KEY
  ];
}

function captureHotspotFolderConfigState_(sheet) {
  const keys = getHotspotFolderConfigKeys_();
  const rows = [];
  readConfigRows_(sheet).forEach(function(row, index) {
    if (keys.indexOf(row.key) === -1) return;
    rows.push({
      index: index,
      cells: row.cells.slice(0, CONFIG_HEADERS.length)
    });
  });
  return { rows: rows };
}

function restoreHotspotFolderConfigState_(sheet, savedState) {
  const keys = getHotspotFolderConfigKeys_();
  const format = configSheetFormat_(sheet);
  const current = readConfigRows_(sheet);
  const savedRows = savedState && Array.isArray(savedState.rows)
    ? savedState.rows.slice().sort(function(a, b) { return Number(a.index) - Number(b.index); })
    : [];
  if (format.hasExtraColumns) {
    // Restore the saved position. Preserve any different setting added during the interruption.
    for (const entry of savedRows) {
      const row = current[entry.index];
      if (row && !keys.includes(row.key) && row.cells.some(cell => cell !== '')) {
        throw new Error('configシートの復旧先に別の設定があります。');
      }
    }
    current.filter(row => keys.includes(row.key))
      .forEach(row => sheet.getRange(row.rowNumber, 1, 1, CONFIG_HEADERS.length).clearContent());
    savedRows.forEach(entry => sheet.getRange(entry.index + 2, 1, 1, CONFIG_HEADERS.length)
      .setValues([entry.cells.slice(0, CONFIG_HEADERS.length)]));
    return;
  }
  const keepRows = current.filter(row => !keys.includes(row.key)).map(row => row.cells);
  savedRows.forEach(function(entry) {
    const index = Math.max(0, Math.min(keepRows.length, Number(entry.index) || 0));
    keepRows.splice(index, 0, entry.cells.slice(0, CONFIG_HEADERS.length));
  });
  writeConfigRows_(sheet, keepRows, format);
}

function hotspotFolderConfigStateMatches_(sheet, savedState) {
  return JSON.stringify(captureHotspotFolderConfigState_(sheet)) ===
    JSON.stringify(savedState || { rows: [] });
}

function buildHotspotFolderPendingName_(baseName, transactionId) {
  return baseName + HOTSPOT_FOLDER_PENDING_SEPARATOR + transactionId;
}

function validateHotspotFolderMigrationState_(state) {
  if (!state || typeof state !== 'object' || state.version !== HOTSPOT_FOLDER_MIGRATION_VERSION) {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルの形式が不正です。', true);
  }
  const transactionId = String(state.transactionId || '').trim();
  if (!/^[A-Za-z0-9_-]{1,160}$/.test(transactionId)) {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルの識別子が不正です。', true);
  }
  if (!state.oldProperties || !state.root || !state.photo || !state.audio ||
      !state.oldConfig || !Array.isArray(state.oldConfig.rows)) {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルに復旧情報が不足しています。', true);
  }
  if (state.mode !== 'forward' && state.mode !== 'rollback') {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルの実行モードが不正です。', true);
  }
  if (typeof state.phase !== 'string' || !state.phase.trim()) {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルのphaseが不正です。', true);
  }
  const expectedNames = {
    root: buildHotspotFolderPendingName_(HOTSPOT_FOLDER_NAME, transactionId),
    photo: buildHotspotFolderPendingName_(HOTSPOT_PHOTO_FOLDER_NAME, transactionId),
    audio: buildHotspotFolderPendingName_(HOTSPOT_AUDIO_FOLDER_NAME, transactionId)
  };
  ['root', 'photo', 'audio'].forEach(function(key) {
    if (String(state[key].temporaryName || '') !== expectedNames[key]) {
      throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルの一時名が一致しません。', true);
    }
    if (typeof state[key].created !== 'boolean' || typeof state[key].renamed !== 'boolean' ||
        (key !== 'root' && typeof state[key].moved !== 'boolean')) {
      throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルの変更状態が不正です。', true);
    }
    state[key].id = String(state[key].id || '').trim();
  });
  state.oldConfig.rows.forEach(function(entry) {
    if (!entry || typeof entry.index !== 'number' || !isFinite(entry.index) ||
        Math.floor(entry.index) !== entry.index || entry.index < 0 || !Array.isArray(entry.cells)) {
      throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルのconfig復元情報が不正です。', true);
    }
  });
  state.oldProperties.rootId = String(state.oldProperties.rootId || '').trim();
  state.oldProperties.photoId = String(state.oldProperties.photoId || '').trim();
  state.oldProperties.audioId = String(state.oldProperties.audioId || '').trim();
  state.phase = state.phase.trim();
  state.configWarnings = Array.isArray(state.configWarnings) ? state.configWarnings.map(String) : [];
  state.configSynced = !!state.configSynced || state.phase === 'config_synced';
  return state;
}

function readHotspotFolderMigrationState_(properties) {
  const raw = String(properties.getProperty(HOTSPOT_FOLDER_MIGRATION_STATE_KEY) || '').trim();
  if (!raw) return null;
  let state;
  try {
    state = JSON.parse(raw);
  } catch (error) {
    throw createHotspotFolderMigrationError_('Hotspotフォルダ移行ジャーナルを解析できません。', true);
  }
  return validateHotspotFolderMigrationState_(state);
}

function writeHotspotFolderMigrationState_(properties, state, phase) {
  if (phase) state.phase = phase;
  validateHotspotFolderMigrationState_(state);
  properties.setProperty(HOTSPOT_FOLDER_MIGRATION_STATE_KEY, JSON.stringify(state));
}

function getMigrationFolderById_(folderId, label) {
  if (!folderId) return null;
  let folder;
  try {
    folder = DriveApp.getFolderById(folderId);
  } catch (error) {
    throw createHotspotFolderMigrationError_('移行ジャーナルの' + label + 'フォルダをDrive上で確認できません。', true);
  }
  if (String(folder.getId() || '').trim() !== folderId) {
    throw createHotspotFolderMigrationError_('移行ジャーナルの' + label + 'フォルダIDがDriveと一致しません。', true);
  }
  return folder;
}

function validateMigrationRootFolder_(folder, containerContext, allowedNames) {
  const folderId = String(folder.getId() || '').trim();
  const parentIds = getFileParentFolderIds_(folder);
  if (parentIds.length !== 1 || containerContext.spreadsheetParentIds.indexOf(parentIds[0]) === -1) {
    throw createHotspotFolderMigrationError_('移行中のHotspotルートの親フォルダが一致しません。', true);
  }
  if (allowedNames.indexOf(String(folder.getName() || '')) === -1) {
    throw createHotspotFolderMigrationError_('移行中のHotspotルート名がジャーナルと一致しません。', true);
  }
  if (containerContext.configuredImageRootId &&
      isDriveFolderWithinRoot_(folderId, containerContext.configuredImageRootId, containerContext.readOnlyParentIds)) {
    throw createHotspotFolderMigrationError_('移行中のHotspotルートはIMAGE_DRIVE_URL配下に配置できません。', true);
  }
}

function validateRecoverableHotspotChildContents_(folder, kind, containerContext) {
  const folderId = String(folder.getId() || '').trim();
  if (containerContext.configuredImageRootId &&
      isDriveFolderWithinRoot_(folderId, containerContext.configuredImageRootId)) {
    throw createHotspotFolderMigrationError_('未追跡の添付候補はIMAGE_DRIVE_URL配下にあるため採用できません。', true);
  }
  const childFolders = folder.getFolders();
  if (childFolders.hasNext()) {
    throw createHotspotFolderMigrationError_('未追跡の添付候補にサブフォルダがあるため自動採用できません。', true);
  }
  const spreadsheet = getAppSpreadsheet_();
  const scenesSheet = spreadsheet ? spreadsheet.getSheetByName(SCENES_SHEET_NAME) : null;
  const registeredScenes = scenesSheet ? readSceneRows_(scenesSheet).byFileId : {};
  const files = folder.getFiles();
  while (files.hasNext()) {
    const file = files.next();
    const fileId = String(file.getId() || '').trim();
    const mimeType = String(file.getMimeType() || '').trim().toLowerCase();
    const mimeMatches = kind === 'photo'
      ? !!HOTSPOT_PHOTO_MIME_EXTENSIONS[mimeType]
      : mimeType === HOTSPOT_AUDIO_MIME_TYPE;
    if (!mimeMatches || registeredScenes[fileId]) {
      throw createHotspotFolderMigrationError_('未追跡の添付候補の内容が対象種別と一致しません。', true);
    }
  }
}

function recoverHotspotRootFromOfficialChildren_(photoFolder, audioFolder, containerContext) {
  const candidates = [];
  [photoFolder, audioFolder].forEach(function(childFolder) {
    if (!childFolder) return;
    const parents = getFolderParentObjects_(childFolder);
    if (parents.length !== 1) {
      throw createHotspotFolderMigrationError_('正式な添付子フォルダに複数または不明な親があります。', true);
    }
    const parent = parents[0];
    const parentId = String(parent.getId() || '').trim();
    if (containerContext.spreadsheetParentIds.indexOf(parentId) !== -1) return;
    if (String(parent.getName() || '') !== HOTSPOT_FOLDER_NAME) {
      throw createHotspotFolderMigrationError_('正式な添付子フォルダの親をHotspotルートとして確認できません。', true);
    }
    validateMigrationRootFolder_(parent, containerContext, [HOTSPOT_FOLDER_NAME]);
    candidates.push(parent);
  });
  if (candidates.length === 0) return null;
  const rootId = String(candidates[0].getId() || '').trim();
  if (candidates.some(function(folder) { return String(folder.getId() || '').trim() !== rootId; })) {
    throw createHotspotFolderMigrationError_('正式な写真・音声フォルダが異なるHotspotルートを指しています。', true);
  }
  const childIds = [photoFolder, audioFolder].filter(Boolean).map(function(folder) {
    return String(folder.getId() || '').trim();
  });
  if (!rootId || childIds.indexOf(rootId) !== -1) {
    throw createHotspotFolderMigrationError_('Hotspotルートと添付子フォルダのIDが衝突しています。', true);
  }
  return candidates[0];
}

function recoverUntrackedHotspotChild_(rootFolder, targetName, kind, otherOfficialId, containerContext) {
  const candidates = findDirectChildFoldersByName_(rootFolder, targetName, '');
  if (candidates.length === 0) return null;
  if (candidates.length !== 1) {
    throw createHotspotFolderMigrationError_('正式IDのない「' + targetName + '」候補が複数あるため自動採用できません。', true);
  }
  const candidate = candidates[0];
  const candidateId = String(candidate.getId() || '').trim();
  if (!candidateId || candidateId === String(rootFolder.getId() || '').trim() ||
      candidateId === String(otherOfficialId || '').trim()) {
    throw createHotspotFolderMigrationError_('未追跡の添付候補IDが既存の正式フォルダと衝突しています。', true);
  }
  validateRecoverableHotspotChildContents_(candidate, kind, containerContext);
  return candidate;
}

function inspectHotspotFolderStructure_(propertyIds, containerContext, allowInterruptedRecovery) {
  // Keep this entire operation read-only, including recovery checks. Share a private copy internally.
  // Always reread the parent after a move during creation, migration or a subsequent call.
  containerContext = Object.assign({}, containerContext, { readOnlyParentIds: Object.create(null) });
  const distinctIds = [propertyIds.rootId, propertyIds.photoId, propertyIds.audioId].filter(Boolean);
  if (new Set(distinctIds).size !== distinctIds.length) {
    throw new Error('Hotspotルート、photos、audioにはすべて異なる正式IDが必要です。');
  }
  let rootFolder = getOfficialDriveFolder_(propertyIds.rootId, HOTSPOT_FOLDER_ID_KEY);
  let photoFolder = getOfficialDriveFolder_(propertyIds.photoId, HOTSPOT_PHOTO_FOLDER_ID_KEY);
  let audioFolder = getOfficialDriveFolder_(propertyIds.audioId, HOTSPOT_AUDIO_FOLDER_ID_KEY);
  if (!rootFolder && allowInterruptedRecovery && (photoFolder || audioFolder)) {
    rootFolder = recoverHotspotRootFromOfficialChildren_(photoFolder, audioFolder, containerContext);
  }
  if (rootFolder) validateMigrationRootFolder_(rootFolder, containerContext, [HOTSPOT_FOLDER_NAME]);
  photoFolder = validateHotspotChildForRead_(photoFolder, rootFolder, containerContext, 'photos');
  audioFolder = validateHotspotChildForRead_(audioFolder, rootFolder, containerContext, 'audio');
  if (allowInterruptedRecovery && rootFolder) {
    if (!photoFolder && !propertyIds.photoId) {
      photoFolder = recoverUntrackedHotspotChild_(
        rootFolder,
        HOTSPOT_PHOTO_FOLDER_NAME,
        'photo',
        propertyIds.audioId,
        containerContext
      );
    }
    if (!audioFolder && !propertyIds.audioId) {
      audioFolder = recoverUntrackedHotspotChild_(
        rootFolder,
        HOTSPOT_AUDIO_FOLDER_NAME,
        'audio',
        photoFolder ? photoFolder.getId() : propertyIds.photoId,
        containerContext
      );
    }
  }
  return { rootFolder: rootFolder, photoFolder: photoFolder, audioFolder: audioFolder };
}

function isCompleteHotspotFolderStructure_(propertyIds, inspected) {
  if (!propertyIds.rootId || !propertyIds.photoId || !propertyIds.audioId ||
      !inspected.rootFolder || !inspected.photoFolder || !inspected.audioFolder) return false;
  const rootId = String(inspected.rootFolder.getId() || '').trim();
  return rootId === propertyIds.rootId &&
    String(inspected.rootFolder.getName() || '') === HOTSPOT_FOLDER_NAME &&
    String(inspected.photoFolder.getId() || '').trim() === propertyIds.photoId &&
    String(inspected.photoFolder.getName() || '') === HOTSPOT_PHOTO_FOLDER_NAME &&
    getFileParentFolderIds_(inspected.photoFolder).join(',') === rootId &&
    String(inspected.audioFolder.getId() || '').trim() === propertyIds.audioId &&
    String(inspected.audioFolder.getName() || '') === HOTSPOT_AUDIO_FOLDER_NAME &&
    getFileParentFolderIds_(inspected.audioFolder).join(',') === rootId;
}

function createHotspotFolderMigrationState_(properties, configSheet, containerContext) {
  const oldProperties = getHotspotFolderPropertyIds_(properties);
  const inspected = inspectHotspotFolderStructure_(oldProperties, containerContext, true);
  if (!inspected.rootFolder &&
      findDirectChildFoldersByName_(containerContext.parentFolder, HOTSPOT_FOLDER_NAME, '').length > 0) {
    throw new Error('正式な子フォルダIDから確認できない同名の「' + HOTSPOT_FOLDER_NAME + '」があるため自動採用を停止しました。');
  }
  const transactionId = String(Utilities.getUuid() || '').replace(/[^A-Za-z0-9_-]/g, '') ||
    String(new Date().getTime());
  function childState(folder, oldId, targetName) {
    const parents = folder ? getFolderParentObjects_(folder) : [];
    if (folder && parents.length !== 1) {
      throw createHotspotFolderMigrationError_('正式な添付子フォルダの親を一意に記録できません。', true);
    }
    return {
      id: folder ? String(folder.getId() || '').trim() : '',
      oldName: folder ? String(folder.getName() || '') : '',
      oldParentId: folder ? String(parents[0].getId() || '').trim() : '',
      created: !folder,
      moved: false,
      renamed: false,
      temporaryName: buildHotspotFolderPendingName_(targetName, transactionId)
    };
  }
  const state = {
    version: HOTSPOT_FOLDER_MIGRATION_VERSION,
    transactionId: transactionId,
    mode: 'forward',
    phase: 'started',
    oldProperties: oldProperties,
    oldConfig: captureHotspotFolderConfigState_(configSheet),
    root: {
      id: inspected.rootFolder ? String(inspected.rootFolder.getId() || '').trim() : '',
      temporaryName: buildHotspotFolderPendingName_(HOTSPOT_FOLDER_NAME, transactionId),
      created: !inspected.rootFolder,
      renamed: false
    },
    photo: childState(inspected.photoFolder, oldProperties.photoId, HOTSPOT_PHOTO_FOLDER_NAME),
    audio: childState(inspected.audioFolder, oldProperties.audioId, HOTSPOT_AUDIO_FOLDER_NAME),
    configWarnings: [],
    configSynced: false
  };
  writeHotspotFolderMigrationState_(properties, state, 'started');
  return state;
}

function restoreHotspotFolderProperty_(properties, key, value) {
  if (value) properties.setProperty(key, value);
  else properties.deleteProperty(key);
}

function isHotspotFolderEmpty_(folder) {
  return !folder.getFiles().hasNext() && !folder.getFolders().hasNext();
}

function hasDirectChildFolderId_(parentFolder, folderId) {
  if (!parentFolder || !folderId) return false;
  const folders = parentFolder.getFolders();
  while (folders.hasNext()) {
    if (String(folders.next().getId() || '').trim() === String(folderId || '').trim()) return true;
  }
  return false;
}

function findMigrationFolderForRollback_(component, parentFolder, failures, label) {
  if (component.id) {
    try { return DriveApp.getFolderById(component.id); } catch (error) {
      failures.push(label + 'フォルダの再取得');
      return null;
    }
  }
  if (!parentFolder || !component.temporaryName) return null;
  const matches = findDirectChildFoldersByName_(parentFolder, component.temporaryName, '');
  if (matches.length > 1) {
    failures.push(label + '一時フォルダ候補の重複');
    return null;
  }
  return matches.length === 1 ? matches[0] : null;
}

function rollbackHotspotFolderTransaction_(transaction) {
  const failures = [];
  const state = transaction.state;
  const properties = transaction.properties;
  const previousMode = state.mode;
  const previousPhase = state.phase;
  try {
    state.mode = 'rollback';
    writeHotspotFolderMigrationState_(properties, state, 'rollback_started');
  } catch (error) {
    state.mode = previousMode;
    state.phase = previousPhase;
    failures.push('移行ジャーナルのrollback状態保存');
    console.error('Hotspotフォルダjournal rollback開始エラー');
    return failures;
  }

  ['audio', 'photo'].forEach(function(key) {
    const component = state[key];
    if (component.created || !component.id) return;
    let folder;
    try { folder = DriveApp.getFolderById(component.id); } catch (error) {
      failures.push(key + 'フォルダの再取得');
      return;
    }
    if (component.oldName && String(folder.getName() || '') !== component.oldName) {
      try { folder.setName(component.oldName); } catch (error) {
        failures.push(key + 'フォルダ名の復元');
        console.error('Hotspotフォルダ名rollbackエラー');
      }
    }
    const parentIds = getFileParentFolderIds_(folder);
    if (component.oldParentId && (parentIds.length !== 1 || parentIds[0] !== component.oldParentId)) {
      try { folder.moveTo(DriveApp.getFolderById(component.oldParentId)); } catch (error) {
        failures.push(key + '親フォルダの復元');
        console.error('Hotspotフォルダ親rollbackエラー');
      }
    }
  });

  const rootFolder = findMigrationFolderForRollback_(
    state.root,
    transaction.containerContext.parentFolder,
    failures,
    'ルート'
  );
  ['audio', 'photo'].forEach(function(key) {
    const component = state[key];
    if (!component.created) return;
    const folder = findMigrationFolderForRollback_(component, rootFolder, failures, key);
    if (!folder) return;
    try {
      if (!isHotspotFolderEmpty_(folder)) throw new Error('作成した子フォルダが空ではありません。');
      folder.setTrashed(true);
    } catch (error) {
      failures.push('作成した' + key + 'フォルダの破棄');
      console.error('Hotspot子フォルダrollbackエラー');
    }
  });

  const oldValueByKey = {};
  oldValueByKey[HOTSPOT_FOLDER_ID_KEY] = state.oldProperties.rootId;
  oldValueByKey[HOTSPOT_PHOTO_FOLDER_ID_KEY] = state.oldProperties.photoId;
  oldValueByKey[HOTSPOT_AUDIO_FOLDER_ID_KEY] = state.oldProperties.audioId;
  Object.keys(oldValueByKey).forEach(function(key) {
    try { restoreHotspotFolderProperty_(properties, key, oldValueByKey[key]); } catch (error) {
      failures.push('ScriptPropertiesの復元');
      console.error('HotspotフォルダScriptProperties rollbackエラー');
    }
  });
  try { restoreHotspotFolderConfigState_(transaction.configSheet, state.oldConfig); } catch (error) {
    failures.push('configの復元');
    console.error('Hotspotフォルダconfig rollbackエラー');
  }

  if (state.root.created && rootFolder) {
    try {
      if (!isHotspotFolderEmpty_(rootFolder)) throw new Error('作成したルートフォルダが空ではありません。');
      rootFolder.setTrashed(true);
    } catch (error) {
      failures.push('作成したルートフォルダの破棄');
      console.error('Hotspotルートフォルダrollbackエラー');
    }
  }

  try {
    const restored = getHotspotFolderPropertyIds_(properties);
    if (JSON.stringify(restored) !== JSON.stringify(state.oldProperties)) {
      throw new Error('ScriptPropertiesが旧状態と一致しません。');
    }
    if (!hotspotFolderConfigStateMatches_(transaction.configSheet, state.oldConfig)) {
      throw new Error('configが旧状態と一致しません。');
    }
    ['photo', 'audio'].forEach(function(key) {
      const component = state[key];
      if (component.created || !component.id) return;
      const folder = DriveApp.getFolderById(component.id);
      if (component.oldName && String(folder.getName() || '') !== component.oldName) {
        throw new Error(key + 'フォルダ名が旧状態と一致しません。');
      }
      const parentIds = getFileParentFolderIds_(folder);
      if (component.oldParentId &&
          (parentIds.length !== 1 || parentIds[0] !== component.oldParentId)) {
        throw new Error(key + 'フォルダの親が旧状態と一致しません。');
      }
    });
    ['photo', 'audio'].forEach(function(key) {
      const component = state[key];
      if (!component.created || !component.id || !rootFolder) return;
      if (hasDirectChildFolderId_(rootFolder, component.id)) {
        throw new Error('作成した' + key + 'フォルダが移行ルート直下に残っています。');
      }
    });
    if (state.root.created && state.root.id &&
        hasDirectChildFolderId_(transaction.containerContext.parentFolder, state.root.id)) {
      throw new Error('作成したHotspotルートが元の親直下に残っています。');
    }
  } catch (error) {
    failures.push('rollback結果の再検証');
    console.error('Hotspotフォルダrollback再検証エラー');
  }

  if (failures.length === 0) {
    try { properties.deleteProperty(HOTSPOT_FOLDER_MIGRATION_STATE_KEY); } catch (error) {
      failures.push('移行ジャーナルの削除');
      console.error('Hotspotフォルダjournal削除エラー');
    }
  }
  return failures;
}

function validateHotspotChildForRead_(folder, rootFolder, containerContext, label) {
  if (!folder) return null;
  const folderId = String(folder.getId() || '').trim();
  const parentIds = getFileParentFolderIds_(folder);
  const rootId = rootFolder ? String(rootFolder.getId() || '').trim() : '';
  const isRootChild = !!rootId && parentIds.length === 1 && parentIds[0] === rootId;
  const isLegacySibling = parentIds.length === 1 &&
    containerContext.spreadsheetParentIds.indexOf(parentIds[0]) !== -1;
  if (!isRootChild && !isLegacySibling) {
    throw new Error('正式な' + label + 'フォルダの親フォルダが不正です。');
  }
  if (containerContext.configuredImageRootId &&
      isDriveFolderWithinRoot_(folderId, containerContext.configuredImageRootId, containerContext.readOnlyParentIds)) {
    throw new Error('正式な' + label + 'フォルダはIMAGE_DRIVE_URL配下に配置できません。');
  }
  return folder;
}

function migrateOrCreateHotspotChild_(options) {
  const state = options.state;
  const properties = options.properties;
  const rootFolder = options.rootFolder;
  const rootId = String(rootFolder.getId() || '').trim();
  let folder = state.id ? getMigrationFolderById_(state.id, options.label) : null;
  if (!folder) {
    if (!state.created) {
      throw createHotspotFolderMigrationError_('移行ジャーナルの' + options.label + 'フォルダIDがありません。', true);
    }
    const pendingMatches = findDirectChildFoldersByName_(rootFolder, state.temporaryName, '');
    if (pendingMatches.length > 1) {
      throw createHotspotFolderMigrationError_('同じ移行識別子の' + options.label + '一時フォルダが複数あります。', true);
    }
    if (pendingMatches.length === 1) {
      folder = pendingMatches[0];
    } else {
      if (findDirectChildFoldersByName_(rootFolder, options.targetName, '').length > 0) {
        throw createHotspotFolderMigrationError_('正式IDに紐付かない同名の' + options.label + 'フォルダがあります。', true);
      }
      writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_create_pending');
      folder = rootFolder.createFolder(state.temporaryName);
    }
    state.id = String(folder.getId() || '').trim();
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_created');
  }
  const folderId = String(folder.getId() || '').trim();
  if (findDirectChildFoldersByName_(rootFolder, state.temporaryName, folderId).length > 0) {
    throw createHotspotFolderMigrationError_('同じ移行識別子の' + options.label + '一時フォルダが複数あります。', true);
  }
  if (!folderId || folderId === rootId || folderId === String(options.otherFolderId || '').trim()) {
    throw createHotspotFolderMigrationError_('Hotspotルートと添付子フォルダのIDが衝突しています。', true);
  }
  const parents = getFolderParentObjects_(folder);
  const parentIds = parents.map(function(parent) { return String(parent.getId() || '').trim(); });
  const isDirectChild = parentIds.length === 1 && parentIds[0] === rootId;
  const isRecordedOldParent = parentIds.length === 1 && !!state.oldParentId && parentIds[0] === state.oldParentId;
  if (!isDirectChild && !isRecordedOldParent) {
    throw createHotspotFolderMigrationError_('移行中の' + options.label + 'フォルダの親がジャーナルと一致しません。', true);
  }
  if (options.containerContext.configuredImageRootId &&
      isDriveFolderWithinRoot_(folderId, options.containerContext.configuredImageRootId)) {
    throw createHotspotFolderMigrationError_('正式な' + options.label + 'フォルダはIMAGE_DRIVE_URL配下から移行できません。', true);
  }
  if (!isDirectChild) {
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_move_pending');
    folder.moveTo(rootFolder);
    state.moved = true;
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_moved');
  } else if (state.oldParentId && state.oldParentId !== rootId) {
    state.moved = true;
  }

  const currentPropertyId = String(properties.getProperty(options.propertyKey) || '').trim();
  if (currentPropertyId && currentPropertyId !== folderId) {
    throw createHotspotFolderMigrationError_('移行中の' + options.label + '正式IDがジャーナルと一致しません。', true);
  }
  if (!currentPropertyId) {
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_property_pending');
    properties.setProperty(options.propertyKey, folderId);
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_property_saved');
  }

  const currentName = String(folder.getName() || '');
  const allowedCurrentNames = [options.targetName, state.temporaryName];
  if (!state.created && state.oldName) allowedCurrentNames.push(state.oldName);
  if (allowedCurrentNames.indexOf(currentName) === -1) {
    throw createHotspotFolderMigrationError_('移行中の' + options.label + 'フォルダ名がジャーナルと一致しません。', true);
  }
  if (currentName !== options.targetName) {
    if (findDirectChildFoldersByName_(rootFolder, options.targetName, folderId).length > 0) {
      throw createHotspotFolderMigrationError_('移行先に別IDの同名' + options.label + 'フォルダがあります。', true);
    }
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_rename_pending');
    folder.setName(options.targetName);
    state.renamed = true;
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_ready');
  } else {
    if (state.oldName && state.oldName !== options.targetName) state.renamed = true;
    writeHotspotFolderMigrationState_(properties, options.migrationState, options.phasePrefix + '_ready');
  }
  return folder;
}

function resumeHotspotFolderMigration_(transaction) {
  const state = transaction.state;
  const properties = transaction.properties;
  const containerContext = transaction.containerContext;
  let rootFolder = state.root.id ? getMigrationFolderById_(state.root.id, 'ルート') : null;
  if (!rootFolder) {
    if (!state.root.created) {
      throw createHotspotFolderMigrationError_('移行ジャーナルのHotspotルートIDがありません。', true);
    }
    const pendingMatches = findDirectChildFoldersByName_(
      containerContext.parentFolder,
      state.root.temporaryName,
      ''
    );
    if (pendingMatches.length > 1) {
      throw createHotspotFolderMigrationError_('同じ移行識別子のHotspot一時ルートが複数あります。', true);
    }
    if (pendingMatches.length === 1) {
      rootFolder = pendingMatches[0];
    } else {
      if (findDirectChildFoldersByName_(containerContext.parentFolder, HOTSPOT_FOLDER_NAME, '').length > 0) {
        throw createHotspotFolderMigrationError_('正式な子IDで確認できない同名Hotspotルートがあります。', true);
      }
      writeHotspotFolderMigrationState_(properties, state, 'root_create_pending');
      rootFolder = containerContext.parentFolder.createFolder(state.root.temporaryName);
    }
    state.root.id = String(rootFolder.getId() || '').trim();
    writeHotspotFolderMigrationState_(properties, state, 'root_created');
  }
  if (findDirectChildFoldersByName_(
    containerContext.parentFolder,
    state.root.temporaryName,
    String(rootFolder.getId() || '').trim()
  ).length > 0) {
    throw createHotspotFolderMigrationError_('同じ移行識別子のHotspot一時ルートが複数あります。', true);
  }
  validateMigrationRootFolder_(
    rootFolder,
    containerContext,
    [HOTSPOT_FOLDER_NAME, state.root.temporaryName]
  );
  const rootId = String(rootFolder.getId() || '').trim();
  let officialRootId = String(properties.getProperty(HOTSPOT_FOLDER_ID_KEY) || '').trim();
  if (officialRootId && officialRootId !== rootId) {
    throw createHotspotFolderMigrationError_('正式なHotspotルートIDが移行ジャーナルと一致しません。', true);
  }
  if (!officialRootId) {
    writeHotspotFolderMigrationState_(properties, state, 'root_property_pending');
    properties.setProperty(HOTSPOT_FOLDER_ID_KEY, rootId);
    writeHotspotFolderMigrationState_(properties, state, 'root_property_saved');
    officialRootId = rootId;
  }
  const rootName = String(rootFolder.getName() || '');
  if (rootName === state.root.temporaryName) {
    if (findDirectChildFoldersByName_(containerContext.parentFolder, HOTSPOT_FOLDER_NAME, rootId).length > 0) {
      throw createHotspotFolderMigrationError_('移行先に別IDの同名Hotspotルートがあります。', true);
    }
    writeHotspotFolderMigrationState_(properties, state, 'root_rename_pending');
    rootFolder.setName(HOTSPOT_FOLDER_NAME);
    state.root.renamed = true;
    writeHotspotFolderMigrationState_(properties, state, 'root_ready');
  } else if (rootName === HOTSPOT_FOLDER_NAME) {
    if (state.root.created) state.root.renamed = true;
    writeHotspotFolderMigrationState_(properties, state, 'root_ready');
  } else {
    throw createHotspotFolderMigrationError_('移行中のHotspotルート名が一致しません。', true);
  }

  const photoFolder = migrateOrCreateHotspotChild_({
    state: state.photo,
    migrationState: state,
    properties: properties,
    rootFolder: rootFolder,
    targetName: HOTSPOT_PHOTO_FOLDER_NAME,
    label: 'photos',
    phasePrefix: 'photo',
    propertyKey: HOTSPOT_PHOTO_FOLDER_ID_KEY,
    otherFolderId: state.audio.id,
    containerContext: containerContext
  });
  const audioFolder = migrateOrCreateHotspotChild_({
    state: state.audio,
    migrationState: state,
    properties: properties,
    rootFolder: rootFolder,
    targetName: HOTSPOT_AUDIO_FOLDER_NAME,
    label: 'audio',
    phasePrefix: 'audio',
    propertyKey: HOTSPOT_AUDIO_FOLDER_ID_KEY,
    otherFolderId: photoFolder.getId(),
    containerContext: containerContext
  });
  const finalIds = [rootFolder.getId(), photoFolder.getId(), audioFolder.getId()].map(function(id) {
    return String(id || '').trim();
  });
  if (finalIds.some(function(id) { return !id; }) || new Set(finalIds).size !== 3 ||
      String(rootFolder.getName() || '') !== HOTSPOT_FOLDER_NAME ||
      String(photoFolder.getName() || '') !== HOTSPOT_PHOTO_FOLDER_NAME ||
      String(audioFolder.getName() || '') !== HOTSPOT_AUDIO_FOLDER_NAME ||
      getFileParentFolderIds_(photoFolder).join(',') !== finalIds[0] ||
      getFileParentFolderIds_(audioFolder).join(',') !== finalIds[0]) {
    throw createHotspotFolderMigrationError_('Hotspot添付フォルダの最終構成を検証できません。', true);
  }

  writeHotspotFolderMigrationState_(properties, state, 'final_properties_pending');
  const finalProperties = getHotspotFolderPropertyIds_(properties);
  if (finalProperties.rootId !== finalIds[0] || finalProperties.photoId !== finalIds[1] ||
      finalProperties.audioId !== finalIds[2]) {
    throw createHotspotFolderMigrationError_('Hotspot添付フォルダの正式IDを確定できません。', true);
  }
  writeHotspotFolderMigrationState_(properties, state, 'final_properties_saved');

  const structure = {
    rootFolder: rootFolder,
    photoFolder: photoFolder,
    audioFolder: audioFolder,
    warnings: state.configWarnings.slice()
  };
  if (!state.configSynced) {
    writeHotspotFolderMigrationState_(properties, state, 'config_sync_pending');
    const configSync = syncHotspotFolderUrlConfig_(finalIds[0], transaction.configSheet, structure);
    if (!configSync.success) {
      throw new Error(configSync.warning || 'configのHotspotフォルダURLを保存できませんでした。');
    }
    state.configWarnings = configSync.warnings || [];
    state.configSynced = true;
    structure.warnings = state.configWarnings.slice();
    structure.configSync = configSync;
    writeHotspotFolderMigrationState_(properties, state, 'config_synced');
  } else {
    const config = getAppConfig_();
    if (String(config[HOTSPOT_FOLDER_URL_CONFIG_KEY] || '').trim() !== buildHotspotFolderUrl_(finalIds[0])) {
      throw createHotspotFolderMigrationError_('移行済みconfigとHotspotルートIDが一致しません。', true);
    }
  }
  properties.deleteProperty(HOTSPOT_FOLDER_MIGRATION_STATE_KEY);
  return structure;
}

/**
 * Validate the root, photos and audio folders using canonical IDs, the migration journal and limited legacy recovery rules.
 * When necessary, create or migrate them in the same resumable transaction.
 * Callers using createIfMissing=true must hold the LockService lock.
 */
function getHotspotFolderStructure_(createIfMissing, configSheet) {
  const properties = PropertiesService.getScriptProperties();
  const propertyIds = getHotspotFolderPropertyIds_(properties);
  const distinctIds = [propertyIds.rootId, propertyIds.photoId, propertyIds.audioId].filter(Boolean);
  if (!createIfMissing && distinctIds.length === 0) {
    return { rootFolder: null, photoFolder: null, audioFolder: null, warnings: [] };
  }
  const containerContext = getHotspotFolderContainerContext_();
  if (!createIfMissing) {
    const readOnly = inspectHotspotFolderStructure_(propertyIds, containerContext, false);
    return {
      rootFolder: readOnly.rootFolder,
      photoFolder: readOnly.photoFolder,
      audioFolder: readOnly.audioFolder,
      warnings: []
    };
  }

  const effectiveConfigSheet = configSheet || getOrCreateConfigSheet_();
  let state = readHotspotFolderMigrationState_(properties);
  if (!state) {
    const inspected = inspectHotspotFolderStructure_(propertyIds, containerContext, true);
    if (isCompleteHotspotFolderStructure_(propertyIds, inspected)) {
      const completeStructure = {
        rootFolder: inspected.rootFolder,
        photoFolder: inspected.photoFolder,
        audioFolder: inspected.audioFolder,
        warnings: []
      };
      const configSync = syncHotspotFolderUrlConfig_(propertyIds.rootId, effectiveConfigSheet, completeStructure);
      if (!configSync.success) throw new Error(configSync.warning || 'configのHotspotフォルダURLを保存できませんでした。');
      completeStructure.warnings = configSync.warnings || [];
      completeStructure.configSync = configSync;
      return completeStructure;
    }
    try {
      state = createHotspotFolderMigrationState_(properties, effectiveConfigSheet, containerContext);
    } catch (error) {
      if (error && error.hotspotFolderMigrationUnsafe) throw error;
      throw new Error(
        'Hotspot添付フォルダの移行ジャーナルを保存できませんでした。Drive構造は変更していません: ' +
        String(error && error.message ? error.message : error)
      );
    }
  }
  const transaction = {
    properties: properties,
    state: state,
    configSheet: effectiveConfigSheet,
    containerContext: containerContext
  };
  if (state.mode === 'rollback') {
    const pendingRollbackFailures = rollbackHotspotFolderTransaction_(transaction);
    if (pendingRollbackFailures.length > 0) {
      throw new Error('Hotspot添付フォルダのロールバックを再開できず、構造不整合が残りました。管理者による確認が必要です。');
    }
    return getHotspotFolderStructure_(true, effectiveConfigSheet);
  }
  try {
    return resumeHotspotFolderMigration_(transaction);
  } catch (error) {
    if (error && (error.hotspotFolderMigrationUnsafe || state.configSynced)) {
      throw new Error('Hotspot添付フォルダの移行ジャーナルとDrive構造が一致しません。既存データは変更せず、管理者による確認が必要です。');
    }
    const rollbackFailures = rollbackHotspotFolderTransaction_(transaction);
    if (rollbackFailures.length > 0) {
      throw new Error('Hotspot添付フォルダのロールバックに失敗し、構造不整合が残りました。管理者による確認が必要です。');
    }
    throw new Error(
      'Hotspot添付フォルダ構成を保存・移行できませんでした: ' +
      String(error && error.message ? error.message : error)
    );
  }
}

function getHotspotRootFolder_(createIfMissing) {
  return getHotspotFolderStructure_(!!createIfMissing).rootFolder;
}

function getHotspotPhotoFolder_(createIfMissing) {
  return getHotspotFolderStructure_(!!createIfMissing).photoFolder;
}

function getHotspotAudioFolder_(createIfMissing) {
  return getHotspotFolderStructure_(!!createIfMissing).audioFolder;
}

/** Return only the URL for opening the shared hotspot root from the editor. */
function getHotspotFolderUrlForEdit(payload) {
  requireAction_('getHotspotFolderUrlForEdit', payload);
  let lock = null;
  try {
    lock = acquireLock_();
    requireAction_('getHotspotFolderUrlForEdit', payload);
    const structure = getHotspotFolderStructure_(true);
    SpreadsheetApp.flush();
    const result = { success: true, url: buildHotspotFolderUrl_(structure.rootFolder.getId()) };
    if (structure.warnings && structure.warnings.length > 0) {
      result.warnings = structure.warnings.slice();
      result.warning = structure.warnings.join(' ');
    }
    return result;
  } catch (e) {
    rethrowAccessError_(e);
    console.error('Hotspotフォルダ取得エラー');
    return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: 'Hotspotフォルダを開けませんでした。管理者に設定を確認してください。' };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/** Return subfolder URLs for older clients while keeping only the shared root in the canonical config. */
function getHotspotPhotoFolderUrlForEdit(payload) {
  requireAction_('getHotspotPhotoFolderUrlForEdit', payload);
  let lock = null;
  try {
    lock = acquireLock_();
    requireAction_('getHotspotPhotoFolderUrlForEdit', payload);
    const structure = getHotspotFolderStructure_(true);
    SpreadsheetApp.flush();
    return { success: true, url: buildHotspotFolderUrl_(structure.photoFolder.getId()) };
  } catch (e) {
    rethrowAccessError_(e);
    console.error('写真フォルダ取得エラー');
    return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '写真フォルダを開けませんでした。管理者に設定を確認してください。' };
  } finally {
    if (lock) lock.releaseLock();
  }
}

/**
 * Save the validated attachment to the designated folder with a safe, unique name.
 * Create the attachment only after setting up the shared folders and syncing config.
 */
function createHotspotPhotoFile_(upload) {
  const structure = getHotspotFolderStructure_(true);
  const folder = structure.photoFolder;
  const timestampDigits = String(
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss') || ''
  ).replace(/[^0-9]/g, '').slice(0, 14) || String(new Date().getTime());
  const timestamp = timestampDigits.length >= 14
    ? timestampDigits.slice(0, 8) + '_' + timestampDigits.slice(8, 14)
    : timestampDigits;
  const uniqueId = String(Utilities.getUuid() || '').replace(/[^A-Za-z0-9]/g, '') || String(new Date().getTime());
  const safeName = 'hotspot_' + timestamp + '_' + uniqueId + '.' + upload.extension;
  const blob = Utilities.newBlob(upload.bytes, upload.mimeType, safeName);
  return {
    file: folder.createFile(blob),
    configSync: structure.configSync
  };
}

/** Return the Drive file only for JPEG, PNG or WebP images directly inside the designated attachment folder. */
function getManagedHotspotPhotoFile_(photoId) {
  const targetId = String(photoId || '').trim();
  if (!targetId) return null;
  const folder = getHotspotPhotoFolder_(false);
  if (!folder) return null;
  const file = DriveApp.getFileById(targetId);
  const mimeType = String(file.getMimeType() || '').trim().toLowerCase();
  if (!HOTSPOT_PHOTO_MIME_EXTENSIONS[mimeType]) return null;
  const parentIds = getFileParentFolderIds_(file);
  return parentIds.indexOf(String(folder.getId() || '').trim()) !== -1 ? file : null;
}

/** Check for a valid MPEG Layer III frame at the start of the MP3, immediately after any optional ID3v2 tag. */
function hasHotspotMp3Frame_(bytes) {
  const data = bytes || [];
  const byteAt = function(index) { return Number(data[index]) & 0xff; };
  let offset = 0;
  if (data.length >= 10 &&
      byteAt(0) === 0x49 && byteAt(1) === 0x44 && byteAt(2) === 0x33) {
    const version = byteAt(3);
    if (version < 2 || version > 4) return false;
    for (let i = 6; i <= 9; i++) {
      if ((byteAt(i) & 0x80) !== 0) return false;
    }
    const tagSize = (byteAt(6) << 21) | (byteAt(7) << 14) | (byteAt(8) << 7) | byteAt(9);
    const hasFooter = version === 4 && (byteAt(5) & 0x10) !== 0;
    offset = 10 + tagSize + (hasFooter ? 10 : 0);
  }
  if (offset + 4 > data.length) return false;

  const first = byteAt(offset);
  const second = byteAt(offset + 1);
  const third = byteAt(offset + 2);
  const fourth = byteAt(offset + 3);
  const versionBits = (second >> 3) & 0x03;
  const layerBits = (second >> 1) & 0x03;
  const bitrateIndex = (third >> 4) & 0x0f;
  const sampleRateIndex = (third >> 2) & 0x03;
  const emphasis = fourth & 0x03;
  return first === 0xff && (second & 0xe0) === 0xe0 &&
    versionBits !== 0x01 && layerBits === 0x01 &&
    bitrateIndex !== 0x00 && bitrateIndex !== 0x0f &&
    sampleRateIndex !== 0x03 && emphasis !== 0x02;
}

/** Decode the audio attachment and verify the MP3 format, size and duration against the actual bytes. */
function normalizeHotspotAudioUpload_(audioUpload) {
  if (!audioUpload || typeof audioUpload !== 'object') {
    throw new Error('音声アップロードデータが不正です。');
  }
  const mimeType = String(audioUpload.mimeType || '').trim().toLowerCase();
  if (mimeType !== HOTSPOT_AUDIO_MIME_TYPE) {
    throw new Error('音声はMP3（audio/mpeg）形式だけアップロードできます。');
  }
  const originalFileName = String(audioUpload.fileName || '').trim();
  if (!originalFileName || originalFileName.length > 180 ||
      /[\u0000-\u001f\u007f-\u009f\\/]/.test(originalFileName)) {
    throw new Error('音声ファイル名が不正です。');
  }
  if (!/\.mp3$/i.test(originalFileName)) {
    throw new Error('音声のMIMEと拡張子が一致しません。MP3を指定してください。');
  }

  const declaredSizeBytes = audioUpload.sizeBytes;
  if (typeof declaredSizeBytes !== 'number' || !isFinite(declaredSizeBytes) ||
      declaredSizeBytes <= 0 || Math.floor(declaredSizeBytes) !== declaredSizeBytes) {
    throw new Error('音声のサイズが不正です。');
  }
  if (declaredSizeBytes > HOTSPOT_AUDIO_FINAL_MAX_BYTES) {
    throw new Error('音声は4MB以下にしてください。');
  }
  const durationSeconds = audioUpload.durationSeconds;
  if (typeof durationSeconds !== 'number' || !isFinite(durationSeconds) ||
      durationSeconds < HOTSPOT_AUDIO_MIN_DURATION_SECONDS ||
      durationSeconds > HOTSPOT_AUDIO_MAX_DURATION_SECONDS) {
    throw new Error('音声の時間は0.5秒以上120秒以下にしてください。');
  }

  const base64 = String(audioUpload.base64 || '');
  const maximumBase64Length = Math.ceil(HOTSPOT_AUDIO_FINAL_MAX_BYTES / 3) * 4 + 4;
  if (!base64 || base64.length > maximumBase64Length || base64.length % 4 !== 0 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(base64) || /=/.test(base64.slice(0, -2))) {
    throw new Error('音声のBase64データが不正です。');
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (decodeError) {
    throw new Error('音声のBase64データを復号できません。');
  }
  if (!bytes || bytes.length === 0 || bytes.length !== declaredSizeBytes) {
    throw new Error('音声の申告サイズと実データのサイズが一致しません。');
  }
  if (bytes.length > HOTSPOT_AUDIO_FINAL_MAX_BYTES) {
    throw new Error('音声は4MB以下にしてください。');
  }
  if (!hasHotspotMp3Frame_(bytes)) {
    throw new Error('音声の実データに有効なMP3 Layer IIIフレームがありません。');
  }
  return {
    bytes: bytes,
    mimeType: mimeType,
    extension: 'mp3',
    originalFileName: originalFileName,
    sizeBytes: bytes.length,
    durationSeconds: durationSeconds
  };
}

/** Return only the URL for opening the designated audio folder from the editor. */
function getHotspotAudioFolderUrlForEdit(payload) {
  requireAction_('getHotspotAudioFolderUrlForEdit', payload);
  let lock = null;
  try {
    lock = acquireLock_();
    requireAction_('getHotspotAudioFolderUrlForEdit', payload);
    const structure = getHotspotFolderStructure_(true);
    SpreadsheetApp.flush();
    return { success: true, url: buildHotspotFolderUrl_(structure.audioFolder.getId()) };
  } catch (e) {
    rethrowAccessError_(e);
    console.error('音声フォルダ取得エラー');
    return {
      success: false,
      errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声フォルダを開けませんでした。管理者に設定を確認してください。'
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

function sanitizeHotspotAudioBaseName_(fileName) {
  const withoutExtension = String(fileName || '').replace(/\.mp3$/i, '');
  const safe = withoutExtension
    .replace(/[\u0000-\u001f\u007f-\u009f\\/:*?"<>|]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9._\-\u3040-\u30ff\u3400-\u9fff]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[_\.\-]+|[_\.\-]+$/g, '')
    .slice(0, 60);
  return safe || 'audio';
}

/** Save the validated MP3 to the designated audio folder with a safe, unique name. */
function createHotspotAudioFile_(upload) {
  const structure = getHotspotFolderStructure_(true);
  const folder = structure.audioFolder;
  const timestampDigits = String(
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd_HHmmss') || ''
  ).replace(/[^0-9]/g, '').slice(0, 14) || String(new Date().getTime());
  const timestamp = timestampDigits.length >= 14
    ? timestampDigits.slice(0, 8) + '_' + timestampDigits.slice(8, 14)
    : timestampDigits;
  const uniqueId = String(Utilities.getUuid() || '').replace(/[^A-Za-z0-9]/g, '') || String(new Date().getTime());
  const safeName = 'hotspot_audio_' + timestamp + '_' + uniqueId + '_' +
    sanitizeHotspotAudioBaseName_(upload.originalFileName) + '.mp3';
  const blob = Utilities.newBlob(upload.bytes, HOTSPOT_AUDIO_MIME_TYPE, safeName);
  return {
    file: folder.createFile(blob),
    configSync: structure.configSync
  };
}

/** Return only an untrashed MP3 within the size limit directly inside the designated audio folder. */
function getManagedHotspotAudioFile_(audioId) {
  const targetId = String(audioId || '').trim();
  if (!targetId) return null;
  const folder = getHotspotAudioFolder_(false);
  if (!folder) return null;
  const file = DriveApp.getFileById(targetId);
  if (String(file.getMimeType() || '').trim().toLowerCase() !== HOTSPOT_AUDIO_MIME_TYPE) return null;
  if (typeof file.isTrashed === 'function' && file.isTrashed()) return null;
  const sizeBytes = Number(file.getSize());
  if (!isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > HOTSPOT_AUDIO_FINAL_MAX_BYTES) return null;
  const parentIds = getFileParentFolderIds_(file);
  return parentIds.indexOf(String(folder.getId() || '').trim()) !== -1 ? file : null;
}

/** Allow public reads only for the legacy 13-column or current 14-column layout to avoid treating unknown columns as audio IDs. */
function hasReadableInfoSheetSchema_(sheet) {
  if (!sheet) return false;
  const columns = sheet.getLastColumn();
  if (columns < ID_COL_INDEX + 1 || columns > INFO_HEADERS.length) return false;
  const header = readSheetHeaders_(sheet, columns);
  return !!matchSheetHeaders_(header, INFO_HEADERS, INFO_HEADERS_JA, false);
}

/** Return audio as a data URI only when both the published info association and the designated storage location match. */
function getHotspotAudioData(request) {
  try {
    const req = request && typeof request === 'object' ? request : {};
    const fileId = String(req.fileId || '').trim();
    const hotspotId = String(req.hotspotId || '').trim();
    const audioId = String(req.audioId || '').trim();
    if (!fileId || !hotspotId || !audioId) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声の関連付け情報が不足しています。' };
    }
    const hotspotContext = getHotspotStorageContext_(fileId);
    const sheet = getAppSpreadsheet_().getSheetByName(INFO_SHEET_NAME);
    if (!sheet || sheet.getLastRow() <= 1 || !hasReadableInfoSheetSchema_(sheet)) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声は公開中のホットスポットに関連付けられていません。' };
    }
    const data = sheet.getRange(2, 1, sheet.getLastRow() - 1, INFO_HEADERS.length).getValues();
    const allowedStorageIds = [String(hotspotContext.storageFileId || '')];
    if (!hotspotContext.rootFolderId && allowedStorageIds.indexOf('') === -1) allowedStorageIds.push('');
    const isAssociated = data.some(function(row) {
      return allowedStorageIds.indexOf(String(row[1] || '').trim()) !== -1 &&
        String(row[ID_COL_INDEX] || '').trim() === hotspotId &&
        String(row[AUDIO_ID_COL_INDEX] || '').trim() === audioId;
    });
    if (!isAssociated) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声は公開中のホットスポットに関連付けられていません。' };
    }
    const audioFile = getManagedHotspotAudioFile_(audioId);
    if (!audioFile) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声は公開可能な保存先にありません。' };
    }
    const blob = audioFile.getBlob();
    const bytes = blob.getBytes();
    if (!bytes || bytes.length === 0 || bytes.length > HOTSPOT_AUDIO_FINAL_MAX_BYTES ||
        !hasHotspotMp3Frame_(bytes)) {
      return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声ファイルを確認できません。' };
    }
    return {
      success: true,
      dataUri: 'data:' + HOTSPOT_AUDIO_MIME_TYPE + ';base64,' + Utilities.base64Encode(bytes),
      mimeType: HOTSPOT_AUDIO_MIME_TYPE,
      sizeBytes: bytes.length
    };
  } catch (e) {
    console.error('getHotspotAudioData エラー');
    return { success: false, errorCode: 'ATTACHMENT_UNAVAILABLE', error: '音声の取得に失敗しました。' };
  }
}

/** Invalidate each parent listing cache once and report whether all invalidations succeeded. */
function invalidateFolderListCaches_(folderIds) {
  const seen = {};
  let allInvalidated = true;
  (folderIds || []).forEach(function(folderId) {
    const targetId = String(folderId || '');
    if (!targetId || seen[targetId]) return;
    seen[targetId] = true;
    if (!invalidateFolderListCache_(targetId)) allInvalidated = false;
  });
  return allInvalidated;
}

/**
 * Return properties of the requested image file.
 *
 * @param {{fileId:string,__actor:string}} payload Request with an identifier for detecting account changes
 * @returns {{ success: boolean, properties?: Object, error?: string }}
 */
function getImageFileProperties(payload) {
  requireAction_('getImageFileProperties', payload);
  const fileId = payload && typeof payload === 'object' ? String(payload.fileId || '').trim() : '';
  try {
    if (!fileId) return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: 'ファイルIDが指定されていません。' };

    const targetContext = getEditableSceneContext_(fileId);
    const file = targetContext.file;

    // Prefer the scenes cache and parse XMP only for JPEGs with no cached result.
    var northOffset = null;
    try {
      northOffset = getOrExtractNorthOffset_(fileId, file);
    } catch (headingErr) {
      console.warn('northOffset 取得スキップ (properties)');
    }

    // Fetch imageMediaMetadata using the Advanced Drive API
    var width = null, height = null, cameraMake = null, cameraModel = null, exifDate = null;
    try {
      var advancedFile = Drive.Files.get(fileId, { fields: 'imageMediaMetadata' });
      var meta = advancedFile.imageMediaMetadata;
      if (meta) {
        width       = meta.width       != null ? meta.width       : null;
        height      = meta.height      != null ? meta.height      : null;
        cameraMake  = meta.cameraMake  || null;
        cameraModel = meta.cameraModel || null;
        exifDate    = meta.time        || null; // Capture date and time from EXIF
      }
    } catch (metaErr) {
      console.warn('imageMediaMetadata 取得スキップ');
    }

    return {
      success: true,
      properties: {
        id:          file.getId(),
        name:        file.getName(),
        mimeType:    file.getMimeType(),
        sizeBytes:   file.getSize(),
        lastUpdated: file.getLastUpdated() ? file.getLastUpdated().toISOString() : '',
        url:         file.getUrl(),
        northOffset: northOffset,
        width:       width,
        height:      height,
        cameraMake:  cameraMake,
        cameraModel: cameraModel,
        exifDate:    exifDate
      }
    };
  } catch (e) {
    console.error('getImageFileProperties エラー');
    return { success: false, errorCode: 'IMAGE_UNAVAILABLE', error: 'プロパティの取得に失敗しました。' };
  }
}

/** Remove the image's info rows in bulk only on explicit deletion. */
function deleteInfoRowsForImage_(fileId, sheet) {
  const targetSheet = sheet || getAppSpreadsheet_().getSheetByName(INFO_SHEET_NAME);
  if (!targetSheet) return 0;
  ensureInfoSheetSchema_(targetSheet);
  const lastRow = targetSheet.getLastRow();
  if (lastRow <= 1) return 0;

  const data = targetSheet.getRange(2, 1, lastRow - 1, INFO_HEADERS.length).getValues();
  const rowNumbers = [];
  data.forEach(function(row, index) {
    if (String(row[1]) === String(fileId)) rowNumbers.push(index + 2);
  });
  rowNumbers.sort(function(left, right) { return right - left; });
  rowNumbers.forEach(function(rowNumber) {
    targetSheet.deleteRows(rowNumber, 1);
  });
  return rowNumbers.length;
}

// Identify attachments before moving Drive files. Removing one duplicate ID could give the other row access rights to someone else's work.
function getImageDeletionCandidates_(fileId, sheet) {
  const photos = new Set();
  const audio = new Set();
  if (!sheet) return { photos, audio };
  if (!hasReadableInfoSheetSchema_(sheet)) {
    throw new Error('infoシートに未知または想定外のヘッダーがあるため、添付を確認できません。');
  }
  const count = sheet.getLastRow() - 1;
  if (count <= 0) return { photos, audio };
  const rows = sheet.getRange(2, 1, count, INFO_HEADERS.length).getValues();
  const counts = hotspotIdCounts_(rows.map(row => row[ID_COL_INDEX]));
  let ambiguous = false;
  for (const row of rows) {
    if (String(row[1]) !== fileId) continue;
    const id = String(row[ID_COL_INDEX] || '').trim();
    if (id && counts.get(id) > 1) ambiguous = true;
    const photoId = String(row[INFO_COLUMN_INDEX.photoId] || '').trim();
    const audioId = String(row[AUDIO_ID_COL_INDEX] || '').trim();
    if (photoId) photos.add(photoId);
    if (audioId) audio.add(audioId);
  }
  return { photos, audio, ambiguous };
}

function deleteSceneRowsForFileId_(fileId, sheet) {
  const targetSheet = sheet || getAppSpreadsheet_().getSheetByName(SCENES_SHEET_NAME);
  if (!targetSheet) return 0;
  const snapshot = readSceneRows_(targetSheet);
  const rowNumbers = snapshot.rows.filter(function(row) {
    return row.fileId === String(fileId);
  }).map(function(row) {
    return row.rowNumber;
  }).sort(function(left, right) {
    return right - left;
  });
  rowNumbers.forEach(function(rowNumber) { targetSheet.deleteRows(rowNumber, 1); });
  return rowNumbers.length;
}

/**
 * Trash the specified image file and delete its related hotspots in bulk.
 *
 * @param {string} fileId Google Drive file ID
 * @returns {{ success: boolean, deletedHotspots?: number, error?: string }}
 */
function deleteImageFile(payload) {
  requireAction_('deleteImageFile', payload);
  let lock = null;
  let targetId = '';
  let driveDeleted = false;
  try {
    lock = acquireLock_();
    requireAction_('deleteImageFile', payload);
    const fileId = payload && typeof payload === 'object' ? payload.fileId : payload;
    targetId = String(fileId || '').trim();
    if (!targetId) return { success: false, errorCode: 'SAVE_FAILED', error: 'ファイルIDが指定されていません。' };

    const targetContext = getEditableSceneContext_(targetId);
    targetId = targetContext.fileId;
    const file = targetContext.file;
    const parentFolderIds = targetContext.parentFolderIds.slice();
    const ss = getAppSpreadsheet_();
    const infoSheet = ss.getSheetByName(INFO_SHEET_NAME);
    // Confirm the info schema and cleanup candidates before changing Drive to avoid reading an unknown column N as an audio ID.
    const candidates = getImageDeletionCandidates_(targetId, infoSheet);
    // Even a single surviving duplicate ID has ambiguous authorship. Leave Drive and info unchanged until cleanup finishes.
    if (candidates.ambiguous) pruneHotspotOwners_(ss);
    file.setTrashed(true);
    driveDeleted = true;

    let deletedHotspots = 0;
    let deletedScenes = 0;
    let infoDeleted = false;
    let sceneDeleted = false;
    const warnings = [];
    try {
      deletedHotspots = deleteInfoRowsForImage_(targetId, infoSheet);
      SpreadsheetApp.flush();
      infoDeleted = true;
    } catch (infoError) {
      const warning = 'Driveファイルは削除済みですが、infoの関連ホットスポット削除に失敗しました。';
      warnings.push(warning);
      console.error('[scene-mutation] stage=delete-info');
    }

    if (infoDeleted && infoSheet) {
      try {
        pruneHotspotOwners_(ss);
      } catch (ownerError) {
        // Treat info as authoritative. Avoid guessing ownership and keep attachments for the next cleanup attempt.
        warnings.push('所有者記録の整理に失敗しました。次回の画像削除時に自動で再試行します。残した添付ファイルは管理者が手動で確認してください。');
        candidates.photos.clear();
        candidates.audio.clear();
      }
      candidates.photos.forEach(function(photoId) {
        try {
          cleanupOrphanedHotspotPhoto_(photoId, infoSheet);
        } catch (cleanupError) {
          const warning = '関連ホットスポットは削除済みですが、孤立した添付写真の整理に失敗しました。';
          warnings.push(warning);
          console.error('[scene-mutation] stage=delete-hotspot-photo-cleanup');
        }
      });
      candidates.audio.forEach(function(audioId) {
        try {
          cleanupOrphanedHotspotAudio_(audioId, infoSheet);
        } catch (cleanupError) {
          const warning = '関連ホットスポットは削除済みですが、孤立した添付音声の整理に失敗しました。';
          warnings.push(warning);
          console.error('[scene-mutation] stage=delete-hotspot-audio-cleanup');
        }
      });
    }

    try {
      deletedScenes = deleteSceneRowsForFileId_(targetId, ss.getSheetByName(SCENES_SHEET_NAME));
      SpreadsheetApp.flush();
      sceneDeleted = true;
    } catch (sceneError) {
      const warning = 'Driveファイルは削除済みですが、scenes行の削除に失敗しました。';
      warnings.push(warning);
      console.error('[scene-mutation] stage=delete-scenes');
    }

    const cacheInvalidated = invalidateFolderListCaches_(parentFolderIds);
    if (!cacheInvalidated) {
      warnings.push('Driveファイルと関連シートは更新済みですが、フォルダ一覧キャッシュの無効化に失敗しました。');
      console.error(
        '[scene-mutation] fileId=' + targetId + ' stage=delete-cache:',
        'folder list cache invalidation failed'
      );
    }
    return {
      success: true,
      partialSuccess: warnings.length > 0,
      driveDeleted: true,
      infoDeleted: infoDeleted,
      sceneDeleted: sceneDeleted,
      cacheInvalidated: cacheInvalidated,
      deletedHotspots: deletedHotspots,
      deletedScenes: deletedScenes,
      warning: warnings.join('\n'),
      warnings: warnings
    };
  } catch (e) {
    rethrowAccessError_(e);
    console.error('[scene-mutation] stage=delete-drive');
    return {
      success: false,
      partialSuccess: false,
      driveDeleted: driveDeleted,
      infoDeleted: false,
      sceneDeleted: false,
      errorCode: 'SAVE_FAILED', error: '写真の削除に失敗しました。'
    };
  } finally {
    if (lock) lock.releaseLock();
  }
}

const HOTSPOT_OWNER_HEADERS = ['hotspotId', 'memberId', 'groupIdAtCreation'];

/** Use only the private sheet created during setup or migration. Never recreate a missing sheet or infer authorship. */
function readHotspotOwners_(ss) {
  try {
    const sheet = ss.getSheetByName('hotspotOwners');
    const header = HOTSPOT_OWNER_HEADERS;
    const height = sheet && sheet.getLastRow();
    checkMemberRoster_(height && sheet.getLastColumn() === header.length);
    const range = sheet.getRange(1, 1, height, header.length);
    const [keys, ...rows] = range.getValues();
    checkMemberRoster_(header.every((key, i) => keys[i] === key) && rows.length === height - 1 &&
      !range.getFormulas().some(row => row.some(Boolean)));
    return { sheet, rows };
  } catch (error) {
    throw new Error('ROSTER_CHANGED');
  }
}

/** Count hidden rows and other scenes too. Prevent permissions from carrying over to different work with the same ID. */
function hotspotIdCounts_(ids) {
  const counts = new Map();
  for (const id of ids) {
    const key = String(id || '').trim();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return counts;
}

function canEditHotspot_(actor, owner) {
  if (actor.role === 'owner') return true;
  if (actor.role !== 'editor' || !owner || owner.memberId === 'owner') return false;
  if (actor.memberId === owner.memberId || actor.scope === 'all') return true;
  // requireAction_ has already confirmed that the user's group exists and is active.
  return actor.scope === 'group' && !!actor.groupId &&
    actor.groupId === owner.groupIdAtCreation && actor.groupId === owner.groupId;
}

/** Check all info rows against ownership records and the current roster in bulk before filtering by scene. */
function editableHotspotIds_(ss, actor, info) {
  const ids = info.map(row => row[ID_COL_INDEX]);
  if (actor.role === 'owner') return new Set(ids.map(String).filter(Boolean));
  const { rows } = readHotspotOwners_(ss);
  const roster = readMemberRoster_(ss);
  const members = new Map(roster.members.map(member => [member.memberId, member]));
  const groups = new Set(roster.groups.map(group => group.groupId));
  const infoCounts = hotspotIdCounts_(ids);
  const ownerCounts = hotspotIdCounts_(rows.map(row => row[0]));
  const editable = new Set();
  for (const [id, memberId, groupIdAtCreation] of rows) {
    const member = members.get(memberId);
    if (!validRosterId_(id) || infoCounts.get(id) !== 1 || ownerCounts.get(id) !== 1 ||
        !member || (groupIdAtCreation !== '' && !groups.has(groupIdAtCreation))) continue;
    if (canEditHotspot_(actor, { memberId, groupIdAtCreation, groupId: member.groupId })) editable.add(id);
  }
  return editable;
}

/** Under the lock, verify IDs, storage locations and permissions before repairing the schema or creating attachments. */
function findEditableHotspot_(ss, sheet, actor, fileId, id) {
  const lastRow = hasReadableInfoSheetSchema_(sheet) ? sheet.getLastRow() : 0;
  const rows = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, INFO_HEADERS.length).getValues() : [];
  const index = rows.findIndex(row => String(row[ID_COL_INDEX]) === id && String(row[1]) === fileId);
  // The user still has edit access. Avoid disclosing whether the target exists or who created it.
  if (actor.role !== 'owner' && (index < 0 || !editableHotspotIds_(ss, actor, rows).has(id))) {
    throw new Error('HOTSPOT_UNAVAILABLE');
  }
  if (index < 0) return null;
  return {
    rowNumber: index + 2,
    row: rows[index],
    duplicate: rows.some((row, i) => i !== index && String(row[ID_COL_INDEX]).trim() === id.trim())
  };
}

function readHotspotIds_(sheet) {
  if (!sheet || sheet.getLastRow() <= 1) return [];
  return sheet.getRange(2, ID_COL_INDEX + 1, sheet.getLastRow() - 1, 1).getValues()
    .map(row => String(row[0] || '').trim());
}

/**
 * Run under the caller's lock. Invalidate duplicate IDs before deleting the image and clean up orphan records afterward.
 * Retries after interruption are safe because records for surviving unique items remain untouched.
 */
function pruneHotspotOwners_(ss, onlyId) {
  const info = ss.getSheetByName(INFO_SHEET_NAME);
  if (!hasReadableInfoSheetSchema_(info)) throw new Error('ROSTER_CHANGED');
  const counts = hotspotIdCounts_(readHotspotIds_(info));
  const { sheet, rows } = readHotspotOwners_(ss);
  for (let i = rows.length - 1; i >= 0; i--) {
    const id = String(rows[i][0]).trim();
    if (onlyId !== undefined && id !== onlyId.trim()) continue;
    if (counts.get(id) !== 1) sheet.deleteRow(i + 2);
  }
  SpreadsheetApp.flush();
}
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


// ============================================================
//  Internal utilities inaccessible to direct client calls
// ============================================================

/** Group only contiguous target rows to preserve intervening values and formulas. */
function writeSelectedRows_(sheet, column, rows, valueForRow) {
  for (let i = 0; i < rows.length;) {
    const start = rows[i];
    const values = [];
    while (i < rows.length && rows[i] === start + values.length) {
      values.push([valueForRow()]);
      i++;
    }
    sheet.getRange(start, column, values.length, 1).setValues(values);
  }
}

/**
 * Migrate a legacy schema to the current layout.
 * Add missing columns automatically based on the header width.
 * Assign UUIDs to existing rows with blank IDs.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {{preserveCurrentLayout?:boolean}=} options Preserve current schema formatting during regular saves.
 */
function migrateSheetIfNeeded_(sheet, options) {
  const originalColumns = sheet.getLastColumn();
  const targetColumns = INFO_HEADERS.length;
  if (originalColumns === 0) {
    applyInfoSheetSchema_(sheet);
    return { migrated: true, idsAdded: 0 };
  }

  if (originalColumns > targetColumns) {
    return { migrated: false, warning: 'infoシートの列数が想定より多いため、自動補修しませんでした。' };
  }

  const current = readSheetHeaders_(sheet, originalColumns);
  // The five-column layout lacks image IDs and link URLs. The nine-column layout lacks link URLs. Check all columns before inserting.
  const positions = { 5: [0, 2, 3, 5, 6], 9: [0, 1, 2, 3, 5, 6, 7, 8, 9] }[originalColumns];
  const headers = (positions || originalColumns >= 10) &&
    matchSheetHeaders_(current, INFO_HEADERS, INFO_HEADERS_JA, !positions, positions);
  if (!headers) {
    return { migrated: false, warning: 'infoシートに未知または想定外のヘッダーがあるため、自動補修しませんでした。' };
  }
  const lastRow = sheet.getLastRow();
  if (originalColumns === 5) {
    const fileId = extractDriveFileId_(getAppConfig_().IMAGE_DRIVE_URL || '');
    sheet.insertColumnAfter(1);
    current.splice(1, 0, '');
    if (lastRow > 1 && fileId) {
      sheet.getRange(2, 2, lastRow - 1, 1).setValues(Array.from({ length: lastRow - 1 }, () => [fileId]));
    }
  }
  if (positions) {
    sheet.insertColumnAfter(4);
    current.splice(4, 0, '');
  }
  if (current.length < targetColumns) {
    sheet.insertColumnsAfter(current.length, targetColumns - current.length);
  }

  const missingIds = [];
  if (lastRow > 1) {
    const idRange = sheet.getRange(2, ID_COL_INDEX + 1, lastRow - 1, 1);
    const idValues = idRange.getValues();
    if (idValues.some(row => row[0] === '')) {
      const formulas = idRange.getFormulas();
      idValues.forEach(function(row, index) {
        if (row[0] === '' && !formulas[index][0]) missingIds.push(index + 2);
      });
      writeSelectedRows_(sheet, ID_COL_INDEX + 1, missingIds, () => Utilities.getUuid());
    }
  }

  const migrated = originalColumns < targetColumns;
  if (migrated || current.includes('') || !(options && options.preserveCurrentLayout)) {
    applyInfoSheetSchema_(sheet, current, headers);
  }
  return { migrated: migrated, idsAdded: missingIds.length };
}

/**
 * Stop the caller's update if the info schema cannot be repaired safely.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @returns {{migrated:boolean,idsAdded?:number}}
 */
function ensureInfoSheetSchema_(sheet) {
  const result = migrateSheetIfNeeded_(sheet, { preserveCurrentLayout: true });
  if (result && result.warning) throw new Error(result.warning);
  return result;
}

function applyInfoSheetSchema_(sheet, current = [], headers = INFO_HEADERS) {
  fillSheetHeaders_(sheet, current, headers);
  sheet.getRange(1, 1, 1, INFO_HEADERS.length)
    .setFontWeight('bold')
    .setBackground('#E8F0FE');
  sheet.setColumnWidth(1, 180);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 160);
  sheet.setColumnWidth(4, 280);
  sheet.setColumnWidth(5, 320);
  sheet.setColumnWidth(6, 80);
  sheet.setColumnWidth(7, 80);
  sheet.setColumnWidth(8, 110);
  sheet.setColumnWidth(9, 110);
  sheet.setColumnWidth(10, 110);
  sheet.setColumnWidth(11, 220);
  sheet.setColumnWidth(12, 220);
  sheet.setColumnWidth(13, 280);
  sheet.setColumnWidth(14, 280);
  sheet.setFrozenRows(1);
}

function hasHotspotLabelOrJump_(data) {
  return !!(
    String(data && data.label || '').trim() ||
    String(data && data.jumpSceneId || '').trim()
  );
}

function normalizeMarkerShape_(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return ALLOWED_MARKER_SHAPES.indexOf(normalized) >= 0 ? normalized : DEFAULT_MARKER_SHAPE;
}

function normalizeMarkerColor_(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return ALLOWED_MARKER_COLORS.indexOf(normalized) >= 0 ? normalized : DEFAULT_MARKER_COLOR;
}

function normalizeMarkerIcon_(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return SUPPORTED_MARKER_ICONS.indexOf(normalized) >= 0 ? normalized : DEFAULT_MARKER_ICON;
}

function normalizeLinkUrl_(value) {
  const url = String(value || '').trim();
  if (!url) return '';
  return /^https?:\/\//i.test(url) ? url : '';
}


// ============================================================
//  XMP metadata extraction
// ============================================================

/**
 * Extract the XMP PoseHeadingDegrees value (camera heading) from a JPEG blob.
 * Return null if extraction fails.
 *
 * @param {GoogleAppsScript.Base.Blob} blob
 * @returns {number|null}
 */
function extractHeadingFromBlob_(blob) {
  try {
    var bytes = blob.getBytes();
    // Read only the first 128 KB because the XMP packet usually appears near the start
    var limit = Math.min(bytes.length, 131072);
    var chunk = bytes.slice(0, limit);

    // Convert bytes to text in 8 KB chunks to avoid stack overflow
    var str = '';
    var blockSize = 8192;
    for (var i = 0; i < chunk.length; i += blockSize) {
      str += String.fromCharCode.apply(null, chunk.slice(i, Math.min(i + blockSize, chunk.length)));
    }

    // Element form: <gpano:PoseHeadingDegrees>number</gpano:PoseHeadingDegrees>
    var tagMatch = str.match(/<gpano:PoseHeadingDegrees>([\d.+\-]+)<\/gpano:PoseHeadingDegrees>/i);
    if (tagMatch) {
      var val = parseFloat(tagMatch[1]);
      if (!isNaN(val)) return val;
    }

    // Attribute form: gpano:PoseHeadingDegrees="number"
    var attrMatch = str.match(/gpano:PoseHeadingDegrees="([\d.+\-]+)"/i);
    if (attrMatch) {
      var val2 = parseFloat(attrMatch[1]);
      if (!isNaN(val2)) return val2;
    }

    return null;
  } catch (e) {
    console.warn('extractHeadingFromBlob_ エラー');
    return null;
  }
}


// ============================================================
//  Image uploads from the client
// ============================================================

/**
 * Save Base64 image data in the folder specified by IMAGE_DRIVE_URL.
 * Pass the selected type directly to the scenes sync after creation. Keep the filename unchanged.
 *
 * @param {{ base64?: string, dataUrl?: string, fileName?: string, mimeType?: string, is2D?: boolean, setAsHome?:boolean }|string} payload
 * @param {string=} fileName
 * @param {string=} mimeType
 * @param {boolean=} is2D
 * @returns {{ success: boolean, partialSuccess?:boolean, file?:Object, sceneRegistered?:boolean, warning?:string, error?:string }}
 */
function uploadImageToDrive(payload, fileName, mimeType, is2D) {
  requireAction_('uploadImageToDrive', payload);
  const lock = acquireLock_();
  try {
    requireAction_('uploadImageToDrive', payload);
    let createdFile = null;
    let uploadFolderId = '';
    let rootFolderId = '';
    let req = null;
    let cacheInvalidated = true;
    const mutationWarnings = [];
    try {
      req = normalizeUploadPayload_(payload, fileName, mimeType, is2D);
      const config = getAppConfig_();
      const folderUrl = config['IMAGE_DRIVE_URL'] || '';
      if (!folderUrl) throw new RpcValidationError_('IMAGE_DRIVE_URL が設定されていません。config シートを確認してください。');

      rootFolderId = extractDriveFolderId_(folderUrl);
      if (!rootFolderId) throw new RpcValidationError_('IMAGE_DRIVE_URL にはフォルダのURLを設定してください（ファイルURLは不可）。');

      // Use targetFolderId when supplied and otherwise use the root folder.
      uploadFolderId = req.targetFolderId || rootFolderId;
      if (!isDriveFolderWithinRoot_(uploadFolderId, rootFolderId)) {
        throw new RpcValidationError_('アップロード先は設定済みルートフォルダの配下を指定してください。');
      }
      if (req.setAsHome && uploadFolderId !== rootFolderId) {
        throw new RpcValidationError_('ホームに設定できるのはルートフォルダへアップロードする画像だけです。');
      }
      const folder = DriveApp.getFolderById(uploadFolderId);

      // Strip the data URI prefix ("data:image/jpeg;base64,")
      let base64Data = req.base64;
      const commaIdx = base64Data.indexOf(',');
      if (commaIdx !== -1) base64Data = base64Data.slice(commaIdx + 1);
      if (!base64Data) throw new RpcValidationError_('画像データが空です。');

      const blob = Utilities.newBlob(
        Utilities.base64Decode(base64Data),
        req.mimeType,
        req.fileName
      );

      createdFile = folder.createFile(blob);
      try {
        createdFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      } catch (sharingErr) {
        console.warn('setSharing スキップ（権限制限の可能性）');
      }
    } catch (e) {
      console.error('[scene-mutation] stage=upload-drive');
      return { success: false, driveUpdated: !!createdFile, errorCode: 'SAVE_FAILED', error: rpcErrorText_(e, 'SAVE_FAILED') };
    }

    const fileId = createdFile.getId();
    cacheInvalidated = invalidateFolderListCaches_([rootFolderId, uploadFolderId]);
    if (!cacheInvalidated) {
      mutationWarnings.push('Driveへの保存は完了しましたが、フォルダ一覧キャッシュの無効化に失敗しました。');
      console.error(
        '[scene-mutation] fileId=' + fileId + ' stage=upload-cache:',
        'folder list cache invalidation failed'
      );
    }
    const explicitType = req.is2D ? SCENE_TYPE_2D : SCENE_TYPE_360;
    const fallbackFile = {
      id: fileId,
      name: createdFile.getName(),
      driveName: createdFile.getName(),
      displayName: createdFile.getName(),
      parentFolderId: uploadFolderId,
      type: explicitType,
      sceneType: explicitType,
      isHome: false,
      displayOrder: null,
      order: null,
      northOffset: null,
      northOffsetSource: ''
    };

    try {
      const overrides = {};
      overrides[fileId] = {
        type: explicitType,
        displayName: createdFile.getName(),
        isHome: false
      };
      const synced = getConfigFromFolder_(uploadFolderId, {
        lockAlreadyHeld: true,
        forceRefresh: true,
        rootFolderId: rootFolderId,
        newSceneOverridesByFileId: overrides
      });
      if (!synced || synced.error) {
        const warning = 'Driveへの保存は完了しましたが、scenes同期に失敗しました。次回の一覧同期で再登録してください。';
        const warnings = mutationWarnings.concat([warning]);
        console.error('[scene-mutation] stage=upload-scenes');
        return {
          success: true,
          partialSuccess: true,
          driveUpdated: true,
          sceneRegistered: false,
          homeSet: false,
          cacheInvalidated: cacheInvalidated,
          file: fallbackFile,
          warning: warnings.join('\n'),
          warnings: warnings,
          error: warning
        };
      }
      let joinedFile = (synced.images || []).filter(function(item) {
        return String(item.id || '') === fileId;
      })[0] || fallbackFile;
      let homeSet = false;
      if (req.setAsHome) {
        try {
          const homeResult = setHomeSceneInternal_(fileId, { lockAlreadyHeld: true });
          if (!homeResult || !homeResult.success) {
            throw new Error(homeResult && homeResult.error ? homeResult.error : 'ホーム設定に失敗しました。');
          }
          homeSet = true;
          joinedFile = Object.assign({}, joinedFile, homeResult.scene || {}, { id: fileId, fileId: fileId });
          if (homeResult.partialSuccess) {
            mutationWarnings.push(homeResult.warning || 'ホーム設定後のキャッシュ更新に失敗しました。');
            cacheInvalidated = false;
          }
        } catch (homeError) {
          mutationWarnings.push('Drive保存とscenes登録は完了しましたが、ホーム設定に失敗しました。右クリックメニューから再設定してください。');
          console.error('[scene-mutation] stage=upload-home');
        }
      }
      return {
        success: true,
        partialSuccess: mutationWarnings.length > 0,
        driveUpdated: true,
        sceneRegistered: true,
        homeSet: homeSet,
        cacheInvalidated: cacheInvalidated,
        file: joinedFile,
        warning: mutationWarnings.join('\n'),
        warnings: mutationWarnings
      };
    } catch (sceneError) {
      const warning = 'Driveへの保存は完了しましたが、scenes同期に失敗しました。次回の一覧同期で再登録してください。';
      const warnings = mutationWarnings.concat([warning]);
      console.error('[scene-mutation] stage=upload-scenes');
      return {
        success: true,
        partialSuccess: true,
        driveUpdated: true,
        sceneRegistered: false,
        homeSet: false,
        cacheInvalidated: cacheInvalidated,
        file: fallbackFile,
        warning: warnings.join('\n'),
        warnings: warnings,
        error: warning
      };
    }
  } finally {
    lock.releaseLock();
  }
}

/**
 * Normalize the input payload for uploadImageToDrive.
 * Accept PNG, GIF and WebP images as well as JPEGs without conversion.
 *
 * @param {{ base64?: string, dataUrl?: string, fileName?: string, mimeType?: string, is2D?: boolean, targetFolderId?: string, setAsHome?:boolean }|string|null|undefined} payload
 * @param {string=} fileName
 * @param {string=} mimeType
 * @param {boolean=} is2D
 * @returns {{ base64: string, fileName: string, mimeType: string, is2D: boolean, targetFolderId: string, setAsHome:boolean }}
 */
function normalizeUploadPayload_(payload, fileName, mimeType, is2D) {
  let base64 = '';
  let safeName = String(fileName || 'image.jpg');
  let safeMime = String(mimeType || 'image/jpeg');
  let safe2D = !!is2D;
  let targetFolderId = '';
  let setAsHome = false;

  if (payload && typeof payload === 'object') {
    base64 = String(payload.base64 || payload.dataUrl || '');
    safeName = String(payload.fileName || safeName);
    safeMime = String(payload.mimeType || safeMime);
    safe2D = payload.is2D != null ? !!payload.is2D : safe2D;
    targetFolderId = String(payload.targetFolderId || '');
    setAsHome = payload.setAsHome === true;
  } else if (typeof payload === 'string') {
    base64 = payload;
  }

  safeName = safeName.trim() || 'image.jpg';

  const ALLOWED_IMAGE_TYPES = {
    'image/jpeg': '.jpg',
    'image/png':  '.png',
    'image/gif':  '.gif',
    'image/webp': '.webp'
  };
  if (!ALLOWED_IMAGE_TYPES[safeMime]) {
    safeMime = 'image/jpeg';
  }
  const expectedExt = ALLOWED_IMAGE_TYPES[safeMime];
  const extMatch = safeName.match(/\.[^.]+$/);
  if (!extMatch || extMatch[0].toLowerCase() !== expectedExt) {
    safeName = safeName.replace(/\.[^.]+$/, '') + expectedExt;
  }

  return {
    base64: base64,
    fileName: safeName,
    mimeType: safeMime,
    is2D: safe2D,
    targetFolderId: targetFolderId,
    setAsHome: setAsHome
  };
}


// ============================================================
//  Bulk input spreadsheet management
// ============================================================

/**
 * Safely extract a spreadsheet ID from a Google Sheets URL or raw ID.
 *
 * @param {*} value
 * @returns {string|null}
 */
function extractSpreadsheetId_(value) {
  const input = String(value || '').trim();
  if (!input) return null;
  if (/^[A-Za-z0-9_-]{15,}$/.test(input)) return input;

  const pathMatch = input.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{15,})/i);
  if (pathMatch) return pathMatch[1];
  const queryMatch = input.match(/[?&]id=([A-Za-z0-9_-]{15,})/i);
  return queryMatch ? queryMatch[1] : null;
}

/**
 * Read the canonical bulk input spreadsheet ID only from ScriptProperties.
 * STUDENT_SHEET_URL in config is for display only. It cannot change the binding.
 *
 * @returns {string}
 */
function getStudentSheetId_() {
  const rawValue = PropertiesService.getScriptProperties().getProperty(STUDENT_SHEET_ID_KEY);
  const value = String(rawValue || '').trim();
  if (!value) return '';
  const id = extractSpreadsheetId_(value);
  if (!id) {
    throw new Error('ScriptProperties の STUDENT_SHEET_ID が不正です。');
  }
  return id;
}

/**
 * Confirm that the call came from the bound spreadsheet menu.
 * Reject direct google.script.run calls from the web app before any side effects.
 *
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
function getSpreadsheetMenuContainer_() {
  SpreadsheetApp.getUi();
  const spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet || typeof spreadsheet.getId !== 'function' || !String(spreadsheet.getId() || '').trim()) {
    throw new Error('この操作は本体スプレッドシートのメニューから実行してください。');
  }
  return spreadsheet;
}

/**
 * Validate the bulk input headers and repair only empty cells.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} sheet
 * @param {boolean} repair
 * @returns {{ repaired:boolean, headerLanguage:string }}
 */
function ensureStudentSheetHeaders_(sheet, repair) {
  const { current, headers } = readSheetFormat_(sheet, STUDENT_SHEET_HEADERS, STUDENT_SHEET_HEADERS_JA, '一括入力用');
  const needsRepair = current.length < headers.length || current.includes('');
  if (needsRepair) {
    if (!repair) throw new Error('一括入力用シートに必要なヘッダーがありません。');
    fillSheetHeaders_(sheet, current, headers);
  }
  return { repaired: needsRepair, headerLanguage: headers === STUDENT_SHEET_HEADERS ? 'en' : 'ja' };
}

/**
 * Open the bulk input spreadsheet and validate the target sheet and headers.
 *
 * Always refresh the display URL in config from the canonical ID.
 *
 * @param {{repairHeaders?:boolean}=} options
 * @returns {{id:string,spreadsheet:GoogleAppsScript.Spreadsheet.Spreadsheet,sheet:GoogleAppsScript.Spreadsheet.Sheet,repairedHeaders:boolean,headerLanguage:string}}
 */
function getStudentSheetContext_(options) {
  const id = getStudentSheetId_();
  if (!id) throw new Error('一括入力用スプシが紐づけられていません。');
  const spreadsheet = SpreadsheetApp.openById(id);
  const sheet = spreadsheet.getSheetByName(STUDENT_SHEET_NAME);
  if (!sheet) throw new Error('一括入力用シート「' + STUDENT_SHEET_NAME + '」が見つかりません。');
  const headerResult = ensureStudentSheetHeaders_(sheet, !!(options && options.repairHeaders));
  const url = String(spreadsheet.getUrl() || '').trim();
  setConfigValue_(STUDENT_SHEET_URL_CONFIG_KEY, url);
  return {
    id: id,
    url: url,
    spreadsheet: spreadsheet,
    sheet: sheet,
    headerLanguage: headerResult.headerLanguage,
    repairedHeaders: headerResult.repaired
  };
}

/**
 * For a new bulk input spreadsheet, save its canonical ID first, then its display URL.
 *
 * @param {string} id
 * @param {string} url
 */
function saveStudentSheetReference_(id, url) {
  const normalizedId = extractSpreadsheetId_(id || url);
  if (!normalizedId) throw new Error('一括入力用スプレッドシートIDを取得できません。');
  const normalizedUrl = String(url || '').trim() || ('https://docs.google.com/spreadsheets/d/' + normalizedId + '/edit');
  PropertiesService.getScriptProperties().setProperty(STUDENT_SHEET_ID_KEY, normalizedId);
  setConfigValue_(STUDENT_SHEET_URL_CONFIG_KEY, normalizedUrl);
}

/**
 * Validate the canonical ID in ScriptProperties and repair the display URL in config.
 *
 * @param {GoogleAppsScript.Spreadsheet.Sheet} configSheet
 * @param {Array<Object>=} configRows
 * @returns {{ repaired:boolean, warning?:string, repairedHeaders?:boolean }}
 */
function repairStudentSheetUrlConfigFromProperty_(configSheet, configRows) {
  const rows = configRows || readConfigRows_(configSheet);
  const configRow = findConfigSnapshotRow_(rows, STUDENT_SHEET_URL_CONFIG_KEY);

  try {
    const officialId = getStudentSheetId_();
    if (!officialId) return { repaired: false };
    const spreadsheet = SpreadsheetApp.openById(officialId);
    const studentSheet = spreadsheet.getSheetByName(STUDENT_SHEET_NAME);
    if (!studentSheet) throw new Error('一括入力用シート「' + STUDENT_SHEET_NAME + '」が見つかりません。');
    const headerResult = ensureStudentSheetHeaders_(studentSheet, true);
    const url = spreadsheet.getUrl();
    const description = setConfigValueInSheet_(configSheet, STUDENT_SHEET_URL_CONFIG_KEY, url);
    if (configRow) {
      configRow.value = url;
      configRow.cells[1] = url;
    } else {
      rows.push({
        rowNumber: configSheet.getLastRow(),
        key: STUDENT_SHEET_URL_CONFIG_KEY,
        value: url,
        description: description,
        cells: [STUDENT_SHEET_URL_CONFIG_KEY, url, description]
      });
    }
    return { repaired: true, repairedHeaders: headerResult.repaired };
  } catch (e) {
    return { repaired: false, warning: 'IMPORT_FAILED' };
  }
}

// Notifications run after lock release. A missing UI cannot invalidate a completed write.
function bulkMenuNotice_(container, t, message, seconds) {
  try {
    if (container) {
      container.toast(message, t('server.bulkTitle'), seconds);
    } else {
      const ui = SpreadsheetApp.getUi();
      ui.alert(t('server.bulkTitle'), message, ui.ButtonSet.OK);
    }
  } catch (_) {}
}

function bulkMenuFailure_(container, t, error, id) {
  const code = menuErrorCode_(error);
  const message = code ? t('server.installerOnly') : t(id);
  bulkMenuNotice_(container, t, message, 8);
  return { success: false, error: code || message, errorCode: code || 'IMPORT_FAILED' };
}

function createStudentSheetFromMenu() {
  const t = menuTranslator_();
  let container = null;
  let officialId = '';
  let lock = null;
  try {
    container = getOwnerMenuContainer_();
    lock = acquireLock_();
    let result;
    try {
      getOwnerMenuContainer_();
      officialId = getStudentSheetId_();
      if (officialId) {
        const existing = getStudentSheetContext_({ repairHeaders: true });
        result = {
          success: true,
          alreadyExists: true,
          id: existing.id,
          url: existing.url,
          dropdownUpdated: false,
          warning: ''
        };
      } else {
        result = createStudentSheet_();
      }
      SpreadsheetApp.flush();
    } finally {
      lock.releaseLock();
      lock = null;
    }

    // Save the reference and release the script lock before updating validation rules, which need the same lock.
    const dropdownResult = updateStudentSheetDropdowns_();
    result.dropdownUpdated = !!dropdownResult.success;
    result.warning = dropdownResult.success ? '' : t('server.listsFailed');
    const message = t(result.alreadyExists ? 'server.sheetExists' : 'server.sheetCreated');
    bulkMenuNotice_(container, t, message + (result.warning ? ' ' + result.warning : ''), result.warning ? 8 : 5);
    return result;
  } catch (error) {
    if (lock) lock.releaseLock();
    return { ...bulkMenuFailure_(container, t, error, 'server.createFailed'), alreadyExists: !!officialId };
  }
}

/**
 * Create the bulk input spreadsheet only when no canonical ID exists.
 *
 * @returns {{success:boolean,alreadyExists:boolean,id:string,url:string,dropdownUpdated:boolean,warning:string}}
 */
function createStudentSheet_() {
  if (getStudentSheetId_()) {
    throw new Error('一括入力用スプシはすでに正式IDで紐づけられています。');
  }
  const ss = SpreadsheetApp.create('Hemisphere Bulk Input');
  // Move to the same parent folder as the bound spreadsheet
  const containerFile = DriveApp.getFileById(getAppSpreadsheet_().getId());
  const parentFolder = containerFile.getParents().next();
  DriveApp.getFileById(ss.getId()).moveTo(parentFolder);
  const sheet = ss.getActiveSheet();
  sheet.setName(STUDENT_SHEET_NAME);

  // Set up headers
  sheet.getRange(1, 1, 1, STUDENT_SHEET_HEADERS.length)
    .setValues([STUDENT_SHEET_HEADERS])
    .setFontWeight('bold')
    .setBackground('#E8F0FE');

  sheet.setColumnWidth(1,  60);
  sheet.setColumnWidth(2, 220);
  sheet.setColumnWidth(3, 160);
  sheet.setColumnWidth(4, 280);
  sheet.setColumnWidth(5, 320);
  sheet.setColumnWidth(6, 220);
  sheet.setColumnWidth(7, 220);
  sheet.setColumnWidth(8,  80);
  sheet.setFrozenRows(1);

  const id  = ss.getId();
  const url = ss.getUrl();

  saveStudentSheetReference_(id, url);

  return {
    success: true,
    alreadyExists: false,
    id: id,
    url: url,
    dropdownUpdated: false,
    warning: ''
  };
}

/**
 * Menu wrapper for updating data validation rules.
 * Show the result in a toast.
 */
function updateStudentSheetDropdownsFromMenu() {
  const t = menuTranslator_();
  let container = null;
  try {
    container = getOwnerMenuContainer_();
    const result = updateStudentSheetDropdowns_();
    bulkMenuNotice_(container, t, t(result.success ? 'server.listsUpdated' : 'server.listsFailed'), result.success ? 5 : 8);
    return result;
  } catch (error) {
    return bulkMenuFailure_(container, t, error, 'server.listsFailed');
  }
}


// ============================================================
//  Bulk input spreadsheet integration
// ============================================================

/**
 *Set up dropdown validation in columns B, F and G of the bulk input sheet
 * using the list of image names from config.
 *
 * @param {{ __actor: string }} payload
 * @returns {{ success: boolean, error?: string }}
 */
function updateStudentSheetDropdowns(payload) {
  requireAction_('updateStudentSheetDropdowns', payload);
  return updateStudentSheetDropdowns_(payload);
}

// Commit sheet changes after reauthorization before releasing the lock, even for header or reference repairs alone.
function finishStudentSheetWrite_(lock, authorized) {
  try {
    if (authorized) SpreadsheetApp.flush();
  } catch (_) {
    throw new Error('IMPORT_FAILED');
  } finally {
    lock.releaseLock();
  }
}

/**
 * Update data validation rules in the bulk input spreadsheet.
 *
 * @returns {{ success: boolean, error?: string }}
 */
function updateStudentSheetDropdowns_(payload) {
  const lock = acquireLock_();
  let authorized = false;
  try {
    if (payload) requireAction_('updateStudentSheetDropdowns', payload);
    else getOwnerMenuContainer_();
    authorized = true;
    // 1. Open the external sheet by canonical ID and repair the URL and blank headers
    const studentContext = getStudentSheetContext_({ repairHeaders: true });
    const studentSheet = studentContext.sheet;

    // 2. Get the image folder ID from config
    const appConfig  = getAppConfig_();
    const folderUrl  = appConfig['IMAGE_DRIVE_URL'] || '';
    const folderId   = extractDriveFolderId_(folderUrl);
    if (!folderId) {
      return { success: false, errorCode: 'IMPORT_FAILED', error: 'config シートの IMAGE_DRIVE_URL にフォルダURLが設定されていません。' };
    }

    // 3. List image names in the folder
    const folderResult = getConfigFromFolder_(folderId, { rootFolderId: folderId, lockAlreadyHeld: true });
    if (folderResult.error) return { success: false, errorCode: 'IMPORT_FAILED', error: 'IMPORT_FAILED' };

    const imageNames = folderResult.images
      .filter(function(item) { return item.type !== 'folder' && item.name; })
      .map(function(item) { return item.name; });

    if (imageNames.length === 0) {
      return { success: false, errorCode: 'IMPORT_FAILED', error: 'フォルダ内に画像が見つかりません。' };
    }

    // 4. Create the validation rule
    const rule = SpreadsheetApp.newDataValidation()
      .requireValueInList(imageNames, true)
      .build();

    // 5. Apply it to columns B, F and G from row 2 onward, ensuring at least 100 rows
    const applyRows = Math.max(studentSheet.getMaxRows() - 1, 100);
    studentSheet.getRange(2, 2, applyRows, 1).setDataValidation(rule); // Column B
    studentSheet.getRange(2, 6, applyRows, 1).setDataValidation(rule); // Column F
    studentSheet.getRange(2, 7, applyRows, 1).setDataValidation(rule); // Column G

    return { success: true };

  } catch (e) {
    rethrowAccessError_(e);
    return { success: false, errorCode: 'IMPORT_FAILED', error: 'IMPORT_FAILED' };
  } finally {
    finishStudentSheetWrite_(lock, authorized);
  }
}


/**
 * Append unprocessed bulk input rows to info in one batch.
 * Accept both the Japanese completion marker and "done" in column H. Mark only appended rows in the header language.
 *
 * @param {{ __actor: string }} payload
 * @returns {{ success: boolean, count: number, error?: string }}
 */
function bulkImportStudentSheet(payload) {
  requireAction_('bulkImportStudentSheet', payload);
  return importDataFromStudentSheet_('bulkImportStudentSheet', payload);
}

/**
 * Import bulk input data from the spreadsheet menu.
 */
function bulkImportStudentSheetFromMenu() {
  const t = menuTranslator_();
  let container = null;
  try {
    container = getOwnerMenuContainer_();
    const result = importDataFromStudentSheet_();
    const skipped = result.success && result.skipped > 0;
    const message = result.success
      ? t('server.imported', { count: result.count }) + (skipped ? ' ' + t('server.skipped', { count: result.skipped }) : '')
      : t('server.importFailed');
    bulkMenuNotice_(container, t, message, result.success && !skipped ? 5 : 8);
    return result;
  } catch (error) {
    return { ...bulkMenuFailure_(container, t, error, 'server.importFailed'), count: 0 };
  }
}

/**
 * Administrator-only compatibility wrapper for the legacy UI function name.
 *
 * @param {{ __actor: string }} payload
 * @returns {{ success: boolean, count: number, error?: string }}
 */
function importDataFromStudentSheet(payload) {
  requireAction_('importDataFromStudentSheet', payload);
  return importDataFromStudentSheet_('importDataFromStudentSheet', payload);
}

/**
 * Import data from the bulk input spreadsheet.
 *
 * @returns {{ success: boolean, count: number, error?: string }}
 */
function importDataFromStudentSheet_(action, payload) {
  const lock = acquireLock_();
  let authorized = false;
  try {
    if (action) requireAction_(action, payload);
    else getOwnerMenuContainer_();
    authorized = true;
    // 1. Open the external sheet by canonical ID and repair the URL and blank headers
    const studentContext = getStudentSheetContext_({ repairHeaders: true });
    const studentSheet = studentContext.sheet;

    // 2. Build a map from image names to IDs using config
    const appConfig  = getAppConfig_();
    const folderUrl  = appConfig['IMAGE_DRIVE_URL'] || '';
    const folderId   = extractDriveFolderId_(folderUrl);
    if (!folderId) {
      return { success: false, count: 0, errorCode: 'IMPORT_FAILED', error: 'config シートの IMAGE_DRIVE_URL にフォルダURLが設定されていません。' };
    }

    const folderResult = getConfigFromFolder_(folderId, {
      rootFolderId: folderId,
      lockAlreadyHeld: true
    });
    if (folderResult.error) return { success: false, count: 0, errorCode: 'IMPORT_FAILED', error: 'IMPORT_FAILED' };

    /** @type {{ [name: string]: Array<string> }} */
    const nameToIds = {};
    folderResult.images
      .filter(function(item) { return item.type !== 'folder' && item.name; })
      .forEach(function(item) {
        const name = String(item.name || '').trim();
        if (!nameToIds[name]) nameToIds[name] = [];
        if (nameToIds[name].indexOf(String(item.id || '')) === -1) {
          nameToIds[name].push(String(item.id || ''));
        }
      });
    const resolveUniqueImageId = function(name) {
      const ids = nameToIds[String(name || '').trim()] || [];
      return ids.length === 1 ? ids[0] : '';
    };

    const lastRow = studentSheet.getLastRow();
    if (lastRow <= 1) return { success: true, count: 0 };

    // 3. Read columns A through H in bulk
    const data = studentSheet.getRange(2, 1, lastRow - 1, 8).getValues();

    const now        = new Date();
    const infoRows   = [];
    const targetRows = [];
    const skippedRows = [];

    // 4. Filter entries and build the array of info rows
    data.forEach(function(row, i) {
      const sceneName = String(row[1] || '').trim(); // Column B holds the target scene
      const status    = String(row[7] || '').trim(); // Column H holds the status

      if (!sceneName || status === '済' || status.toLowerCase() === 'done') return;

      const sceneId   = resolveUniqueImageId(sceneName);
      const label     = String(row[2] || '').trim();              // Column C holds the label
      const desc      = String(row[3] || '').trim();              // Column D holds the description
      const linkUrl   = normalizeLinkUrl_(row[4]);                // Column E holds the link URL
      const photoName = String(row[5] || '').trim();              // Column F holds the photo
      const jumpName  = String(row[6] || '').trim();              // Column G holds the jump destination
      const photoId   = photoName ? resolveUniqueImageId(photoName) : '';
      const jumpId    = jumpName  ? resolveUniqueImageId(jumpName) : '';

      const invalidReferences = !sceneId ||
        (photoName && !photoId) ||
        (jumpName && !jumpId);
      if (invalidReferences || (!label && !jumpId)) {
        skippedRows.push(i + 2);
        return;
      }

      infoRows.push([
        Utilities.formatDate(now, Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm:ss'),
        sceneId,
        protectSceneDisplayNameForSheet_(label),
        protectSceneDisplayNameForSheet_(desc),
        linkUrl,
        0,                    // Pitch
        0,                    // Yaw
        DEFAULT_MARKER_SHAPE,
        DEFAULT_MARKER_COLOR,
        DEFAULT_MARKER_ICON,
        photoId,
        jumpId,
        Utilities.getUuid(),
        ''
      ]);
      targetRows.push(i + 2);
    });

    if (infoRows.length === 0) {
      return {
        success: true,
        count: 0,
        skipped: skippedRows.length,
        warnings: skippedRows.length > 0
          ? ['参照先が存在しない、同名で曖昧、または通常ラベルが空の行を未処理のまま残しました: ' + skippedRows.join(', ')]
          : []
      };
    }

    // 5. Repair and append to info only when there are rows to add.
    const ss = getAppSpreadsheet_();
    let infoSheet = ss.getSheetByName(INFO_SHEET_NAME);
    if (!infoSheet) {
      infoSheet = ss.insertSheet(INFO_SHEET_NAME);
      applyInfoSheetSchema_(infoSheet);
    } else {
      ensureInfoSheetSchema_(infoSheet);
    }
    const insertRow = infoSheet.getLastRow() + 1;
    infoSheet.getRange(insertRow, 1, infoRows.length, INFO_HEADERS.length).setValues(infoRows);

    // 6. Leave existing completion markers and unprocessed formulas untouched.
    const done = studentContext.headerLanguage === 'en' ? 'done' : '済';
    writeSelectedRows_(studentSheet, 8, targetRows, () => done);

    return {
      success: true,
      count: infoRows.length,
      skipped: skippedRows.length,
      warnings: skippedRows.length > 0
        ? ['参照先が存在しない、同名で曖昧、または通常ラベルが空の行を未処理のまま残しました: ' + skippedRows.join(', ')]
        : []
    };

  } catch (e) {
    rethrowAccessError_(e);
    return { success: false, count: 0, errorCode: 'IMPORT_FAILED', error: 'IMPORT_FAILED' };
  } finally {
    finishStudentSheetWrite_(lock, authorized);
  }
}

// Shared by the build and GAS. Only an optional runtime pack may omit English IDs.
function validateI18nMessages_(english, translations, allowMissing) {
  function placeholders_(id, text, plural) {
    if (typeof text !== 'string' || !text.trim()) throw new Error('Empty or invalid text: ' + id);
    const names = [];
    const rest = text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, function (_, name) {
      names.push(name);
      return '';
    });
    if (/[{}]/.test(rest)) throw new Error('Invalid placeholder: ' + id);
    if (plural && !names.includes('count')) throw new Error('Missing {count}: ' + id);
    return names.sort().join(',');
  }

  function signature_(id, value) {
    if (typeof value === 'string') return [placeholders_(id, value, false)];
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).sort().join(',') !== 'one,other') {
      throw new Error('Expected text or plural forms one and other: ' + id);
    }
    return [placeholders_(id, value.one, true), placeholders_(id, value.other, true)];
  }

  function index_(messages) {
    if (!Array.isArray(messages)) throw new Error('Expected an array of messages');
    const index = new Map();
    for (const pair of messages) {
      if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Expected an [id, text] pair');
      const [id, value] = pair;
      if (typeof id !== 'string' || !/^[a-z]+(?:\.[A-Za-z][A-Za-z0-9_]*)+$/.test(id)) {
        throw new Error('Invalid message ID: ' + id);
      }
      if (index.has(id)) throw new Error('Duplicate message ID: ' + id);
      index.set(id, signature_(id, value));
    }
    return index;
  }

  const source = index_(english);
  const target = index_(translations);
  for (const [id, forms] of target) {
    const expected = source.get(id);
    if (!expected) throw new Error('Unknown message ID: ' + id);
    if (forms.length !== expected.length) throw new Error('Plural mismatch: ' + id);
    if (forms.some((names, i) => names !== expected[i])) throw new Error('Placeholder mismatch: ' + id);
  }
  if (allowMissing !== true) {
    for (const id of source.keys()) {
      if (!target.has(id)) throw new Error('Missing translation: ' + id);
    }
  }
}

function getEnglishMessages_() {
  return [["common.title","360° Viewer - Hemisphere"],["common.more","More actions"],["common.language","Switch to 日本語"],["common.cancel","Cancel"],["common.close","Close"],["common.save","Save"],["common.saving","Saving…"],["common.loading","Loading…"],["common.retry","Try again"],["common.error","Something went wrong. Please try again."],["common.unknownValue","Unknown"],["common.hotspot","Hotspot"],["common.quiz","Quiz"],["common.photo","Photo"],["view.sceneCount",{"one":"{count} scene","other":"{count} scenes"}],["view.viewing","Viewing"],["view.readOnly","View only"],["view.signIn","To edit, open /exec?mode=edit with your registered Google account."],["view.accessWarning","View only. Open /exec?mode=edit with your registered Google account. If you still can’t edit, contact the administrator."],["view.controls","View controls"],["view.themeLight","Switch to light theme"],["view.themeDark","Switch to dark theme"],["view.mobileHint","Drag to look around, or turn on the gyroscope to tilt your device."],["view.expand","Show controls"],["view.collapse","Hide controls"],["view.home","Go home"],["view.fullscreen","Full screen"],["view.exitFullscreen","Exit full screen"],["view.qualityHigh","High quality"],["view.qualityFast","Fast loading"],["view.switchToHigh","Fast loading. Switch to high quality"],["view.switchToFast","High quality. Switch to fast loading"],["view.gyroOn","Turn on gyroscope"],["view.gyroOff","Turn off gyroscope"],["view.gyroPending","Starting gyroscope"],["view.gyroError","Could not start the gyroscope. Check device support and permissions."],["view.gyroRequestError","Could not request gyroscope access."],["view.gyroDenied","Gyroscope access was denied."],["view.navigation","Photo navigation"],["view.previous","Previous photo"],["view.next","Next photo"],["view.sceneList","Photo list"],["view.chooseScene","Choose a photo"],["view.untitled","Untitled photo"],["view.untitledFolder","Untitled folder"],["view.refresh","Refresh photo list"],["view.back","Back"],["view.folderError","Could not open the folder. Please try again."],["view.refreshError","Could not refresh the photo list. Please try again."],["view.refreshed","Photo list updated."],["view.firstPhoto","The current photo is unavailable. Showing the first photo instead."],["view.loading","Loading photo…"],["view.empty","No photos available."],["view.chooseFolder","Open a folder and choose a photo."],["view.chooseFromList","Choose a photo from the list."],["view.loadError","Could not load the tour settings. Please try again."],["view.sceneError","Could not load the photo list. Please try again."],["view.noImage","No image has been configured."],["view.timeout","The image took too long to load. Please try again."],["view.imageError","Could not load the image. Check the file and its sharing settings."],["view.directError","Could not load the image. Try compatibility mode or check the sharing settings."],["view.fallbackError","The image could not be loaded, even in compatibility mode. Check its sharing settings in Drive."],["view.reload","Reload"],["view.compatibleRetry","Retry in compatibility mode"],["view.loadPanorama","Load panorama"],["view.panoramaError","Could not load the panorama."],["view.mapError","Could not load the 2D image."],["view.webglError","This browser cannot display the panorama. Check WebGL support."],["view.textureError","This panorama is too large for your device."],["view.byline","By %s"],["view.openHotspot","Open {name}"],["view.jumpTo","Go to {name}"],["view.jumpError","Could not find the destination photo."],["view.closeInfo","Close details"],["view.openLink","Open link"],["view.loadingPhoto","Loading photo…"],["view.expandPhoto","Enlarge photo"],["view.photoOf","Photo of {name}"],["view.photoError","Could not load the photo"],["view.audioOf","Audio for {name}"],["view.audioLoading","Preparing audio…"],["view.audioError","Could not load the audio"],["view.lightbox","Enlarged hotspot photo"],["view.zoomControls","Photo zoom controls"],["view.zoomOut","Zoom out"],["view.zoomIn","Zoom in"],["view.zoomOutPhoto","Zoom out of photo"],["view.zoomInPhoto","Zoom in on photo"],["view.reset","Reset"],["view.resetZoom","Reset zoom"],["view.resetPhoto","Reset photo zoom"],["view.closePhoto","Close enlarged photo"],["view.panPhoto","Enlarged photo. Drag to pan when zoomed in."],["view.enlargedPhotoOf","Enlarged photo of {name}"],["view.quizHint","Tap the card to see the answer ↻"],["view.quizAudio","Quiz audio"],["view.noQuestion","No question provided"],["view.noAnswer","No answer provided"],["view.answer","Answer"],["view.learnMore","Learn more"],["view.showAnswer","Show answer"],["view.backToQuestion","Back to question"],["view.closeQuiz","Close quiz"],["view.share","Share"],["view.openShare","Share a link, embed code or QR code"],["view.format","Format"],["view.copyUrl","Copy URL"],["view.embed","Embed"],["view.embedHint","Copy the embed code for a website"],["view.qrHint","Show a QR code for the viewing link"],["view.delivery","Image loading"],["view.directHint","Load images directly. Sharing settings may prevent them from appearing."],["view.direct","Direct"],["view.fast","Fast"],["view.autoHint","Switch to compatibility mode if direct loading fails."],["view.auto","Auto"],["view.recommended","Recommended"],["view.compatibleHint","Always use compatibility mode. The first image may take longer to load."],["view.compatible","Compatible"],["view.fixed","Always"],["view.target","Start at"],["view.homeHint","Open the home photo."],["view.startHome","Home"],["view.homePhoto","First photo"],["view.sceneHint","Open the current photo."],["view.thisPhoto","This photo"],["view.viewHint","Open this photo facing the current direction."],["view.view","View"],["view.direction","This angle"],["view.shareUrl","Share URL"],["view.iframe","Embed code"],["view.qrUrl","QR code URL"],["view.viewOnlyLink","This link allows viewing only."],["view.qr","QR code for the viewing link"],["view.qrNote","Scan with your camera to open the tour."],["view.qrTooLong","The URL is too long for a QR code."],["view.qrError","Could not create a QR code."],["view.copy","Copy"],["view.copied","Copied."],["view.copyError","Could not copy. Copy the text manually."],["edit.preview","Preview"],["edit.manage.members","Manage members"],["edit.manage.updateLists","Refresh spreadsheet lists"],["edit.manage.importSheet","Import from spreadsheet"],["edit.manage.hotspotFolder","Open the hotspot folder in Google Drive"],["edit.start","Switch to editing"],["edit.manage.uploadPhotos","Upload photos"],["edit.manage.add","Add"],["edit.manage.folder","Open the scene folder in Google Drive"],["edit.manage.scenesDrive","Scene folder"],["edit.manage.photos","Photos"],["edit.manage.attachmentsFolder","Hotspot folder"],["edit.manage.files","Files"],["edit.manage.settings","Scene settings"],["edit.manage.setHome","Set as home"],["edit.manage.properties","View properties"],["edit.manage.addPhoto","Add photos"],["edit.manage.moveBack","Move earlier"],["edit.manage.moveForward","Move later"],["edit.manage.deletePhoto","Delete photo"],["edit.manage.closeSettings","Close scene settings"],["edit.manage.name","Name"],["edit.manage.type","Type"],["edit.manage.panorama","360° panorama"],["edit.manage.flat","2D image"],["edit.manage.correction","North offset"],["edit.manage.auto","Automatic"],["edit.manage.manual","Manual"],["edit.manage.off","No correction"],["edit.manage.degrees","North offset (degrees)"],["edit.manage.xmp","Automatic mode checks the JPEG’s XMP metadata the next time you open it."],["edit.manage.photoProperties","Photo properties"],["edit.actions","Hotspot actions"],["edit.edit","Edit"],["edit.move","Move"],["edit.delete","Delete"],["edit.add","Add hotspot"],["edit.cancelMove","Cancel move"],["edit.addTitle","Add a hotspot"],["edit.closeForm","Close hotspot form"],["edit.info","Information"],["edit.infoHint","Show text, photos, audio and links"],["edit.quizHint","Flip a card to reveal the answer"],["edit.jump","Jump"],["edit.jumpHint","Go to another scene"],["edit.label","Label (display name)"],["edit.labelExample","Example: Summit lookout"],["edit.description","Description"],["edit.descExample","Example: On clear days you can see the city from this lookout at 1,523 m."],["edit.question","Question"],["edit.questionExample","Example: How high is this mountain?"],["edit.answer","Answer"],["edit.answerExample","Example: 3,776 m (Mount Fuji)"],["edit.media","Photos and audio"],["edit.photo","Photo (optional)"],["edit.photoPreview","Preview of selected photo"],["edit.change","Change"],["edit.remove","Remove"],["edit.audio","Audio (optional, one file)"],["edit.chooseAudio","Choose audio to edit"],["edit.previewAudio","Preview audio attachment"],["edit.link","Link"],["edit.linkUrl","Link URL (optional)"],["edit.destination","Destination scene"],["edit.destinationHint","Viewers see the destination scene’s name."],["edit.appearance","Appearance"],["edit.defaultMarker","Circle · Blue · Information"],["edit.shape","Shape"],["edit.circle","Circle"],["edit.square","Square"],["edit.diamond","Diamond"],["edit.color","Color"],["edit.blue","Blue"],["edit.cyan","Light blue"],["edit.teal","Teal"],["edit.green","Green"],["edit.lime","Lime"],["edit.yellow","Yellow"],["edit.orange","Orange"],["edit.red","Red"],["edit.pink","Pink"],["edit.purple","Purple"],["edit.gray","Gray"],["edit.white","White"],["edit.icon","Icon"],["edit.basic","Basic"],["edit.infoIcon","Information"],["edit.audioIcon","Audio"],["edit.wifi","Wi-Fi"],["edit.eye","Observation"],["edit.warning","Caution"],["edit.flag","Destination"],["edit.nature","Nature and local history"],["edit.animal","Animal"],["edit.leaf","Leaf"],["edit.flower","Flower"],["edit.historic","Historic site"],["edit.legacy","Legacy icons"],["edit.backToType","Back to hotspot types"],["edit.position","Adjust position"],["edit.save","Save"],["edit.positioning","Position controls"],["edit.drag","Drag the marker or choose a spot on the photo"],["edit.undo","Undo move"],["edit.redo","Redo move"],["edit.cancelPosition","Cancel adjustment"],["edit.applyPosition","Apply position"],["edit.editorTitle","Edit hotspot audio"],["edit.editorDescription","Select 0.5 to 120 seconds of audio to create an MP3."],["edit.closeEditor","Close audio editor"],["edit.editor","Audio editor"],["edit.helpOpen","Open help"],["edit.recommended","Recommended: up to 5 min and 50 MB"],["edit.limits","Maximum: 10 min and 200 MB"],["edit.replaceAudio","Choose another audio file"],["edit.trim","Edit audio selection"],["edit.fullWave","Full waveform"],["edit.waveHint","Full waveform. Click or drag to move the playhead."],["edit.playhead","Playback position"],["edit.controls","Playback controls"],["edit.rewind","Return to the beginning"],["edit.play","Play from current position"],["edit.currentTime","Current position"],["edit.totalTime","Total duration"],["edit.detailWave","Waveform detail"],["edit.detailHint","Detailed waveform of the selection"],["edit.moveSelection","Move selection"],["edit.startPosition","Start position"],["edit.endPosition","End position"],["edit.rangeInstructions","Drag the center to move the selection or the handles to adjust its boundaries."],["edit.timeInstructions","Click a number to type a time, or drag left or right to adjust it by 0.1 seconds. Hold Shift for 1-second steps."],["edit.rangeControls","Selection controls"],["edit.duration","Selection duration"],["edit.startTime","Start time"],["edit.endTime","End time"],["edit.trimControls","Trim controls"],["edit.playSelection","Play selection"],["edit.encode","Convert selection to MP3"],["edit.createAudio","Create MP3"],["edit.cancelAudio","Cancel and close audio"],["edit.loudness","Volume"],["edit.autoVolume","Automatic volume adjustment"],["edit.auto","Auto"],["edit.volumeTarget","Target volume"],["edit.quieter","Quieter"],["edit.low","Low"],["edit.normal","Normal"],["edit.louder","Louder"],["edit.high","High"],["edit.gain","Fine-tune volume"],["edit.resetGain","Reset volume adjustment"],["edit.result","Generated MP3"],["edit.playResult","Preview generated MP3"],["edit.attachResult","Attach generated MP3 to hotspot"],["edit.attachAudio","Attach audio"],["edit.adjust","Adjust selection"],["edit.helpTitle","How to edit audio"],["edit.closeHelp","Close help"],["edit.folder","Folder"],["edit.beginning","Rewind"],["edit.togglePlayback","Play / stop"],["edit.playbackHint","Play the full track or the selection. Press again to stop."],["edit.startHint","Start time of the clip"],["edit.endHint","End time of the clip"],["edit.arrows","Double arrow"],["edit.durationHint","Length of the clip"],["edit.check","Check mark"],["edit.encodeHint","Convert the selection to MP3"],["edit.closeAudio","Close audio"],["edit.attach","Attach"],["edit.attachHint","Attach the generated MP3 to the hotspot"],["edit.adjustLabel","Adjust"],["edit.adjustHint","Change the selection or settings"],["edit.waveHelp","Using the waveform"],["edit.moveHelp","Drag the center of the selection to move it."],["edit.resizeHelp","Drag either edge to change the start or end."],["edit.timeHelp","Type a time or drag it left or right."],["edit.autoHelp","Turn on Auto to even out volume differences between tracks."],["edit.targetHelp","Choose Low, Normal or High and fine-tune the volume with the slider."],["edit.trimHelp","Trimming"],["edit.durationHelp","Select a clip between 0.5 and 120 seconds long."],["edit.encodeHelp","Longer clips may take more time to convert to MP3."],["edit.privacyHelp","Audio is processed in your browser."],["edit.manage.closeMembers","Close member management"],["edit.manage.uploadType","Type"],["edit.manage.map","2D map"],["edit.manage.makeHome","Set this image as home"],["edit.manage.rootOnly","Only available for uploads to the root folder."],["edit.manage.confirm","Confirm"],["edit.return","Return to editing"],["edit.editing","Editing"],["edit.exitFullscreen","Could not exit full screen to start editing."],["edit.accessLost","We could not verify editing access. Switched to read-only mode."],["edit.accountChanged","The active Google Account changed."],["edit.forbidden","Check whether you or your group can still edit."],["edit.ownerOnly","Only the owner can perform this action."],["edit.identity","We could not verify your identity."],["edit.manage.uploaded",{"one":"Upload stopped after saving {count} photo.","other":"Upload stopped after saving {count} photos."}],["edit.notSaved","This change was not saved."],["edit.draftDiscarded","Your unsaved draft was discarded."],["edit.draftKept","Your input has been kept."],["edit.checkResult","Check your Google Account and reload to verify which changes were saved."],["edit.reload","Check your Google Account and reload the page."],["edit.accessCheckFailed","Editing access could not be verified temporarily. Please wait and try again."],["edit.hotspotUnavailable","You cannot edit this hotspot right now. Check the hotspot and your editing scope."],["edit.saveFailed","Could not save the hotspot."],["edit.unknownResult","We could not confirm the save result."],["edit.beforeRetry","Check editing access and the save result before resubmitting."],["edit.connectionError","Connection failed. Please try again."],["edit.manage.self","Only my hotspots"],["edit.manage.sameGroup","My group"],["edit.manage.all","All editors"],["edit.manage.cancel","Cancel"],["edit.manage.saving","Saving…"],["edit.manage.loading","Loading…"],["edit.manage.classroomUnavailable","Classroom is unavailable. You can paste email addresses instead."],["edit.manage.addByEmail","Add by email"],["edit.manage.rosterChanged","The roster or candidates may have changed. Reload the roster and review your choices."],["edit.manage.unconfirmed","Could not confirm the save. Reload the roster to check which changes took effect."],["edit.manage.loadFailed","Could not load the list. Reload the roster and try again."],["edit.manage.reload","Reload roster"],["edit.manage.suspendedGroup","{name} (group suspended)"],["edit.manage.noGroup","No group"],["edit.manage.nameRequired","Enter a group name."],["edit.manage.nameTooLong","Use up to 100 characters for the group name."],["edit.manage.namePrefix","Group names cannot start with = + - @ or '."],["edit.manage.controlCharacters","Remove tabs and other control characters."],["edit.manage.nameTaken","A group with this name already exists."],["edit.manage.addFromClassroom","Add from Classroom"],["edit.manage.newGroup","New group name"],["edit.manage.create","Create group"],["edit.manage.created","Group created."],["edit.manage.resume","Resume"],["edit.manage.stop","Suspend"],["edit.manage.groupResumed","Group access restored. Individual suspensions still apply."],["edit.manage.groupStopped","Group suspended."],["edit.manage.groups","Groups"],["edit.manage.editorCount",{"one":"{count} editor","other":"{count} editors"}],["edit.manage.suspended","Individually suspended"],["edit.manage.memberSettings","Settings"],["edit.manage.resumed","Individual suspension lifted."],["edit.manage.stopped","Editor suspended."],["edit.manage.courses","Choose a class and section"],["edit.manage.noCourses","You have no classes."],["edit.manage.untitled","Untitled class"],["edit.manage.groupAndScope","Choose group and scope"],["edit.manage.selectAll","Select all"],["edit.manage.selected",{"one":"{count} student selected","other":"{count} students selected"}],["edit.manage.noName","No name"],["edit.manage.unsupported","This email address format is not supported."],["edit.manage.reveal","Show email"],["edit.manage.hide","Hide email"],["edit.manage.empty","No students in this class."],["edit.manage.email","Email addresses"],["edit.manage.paste","Paste email addresses"],["edit.manage.separators","Separate addresses with line breaks, spaces or commas."],["edit.manage.group","Group"],["edit.manage.scope","Editing scope"],["edit.manage.save","Save changes"],["edit.manage.review","Review additions"],["edit.manage.updated","Group and editing scope updated."],["edit.manage.assign","Group and editing scope"],["edit.manage.canEdit","Editable hotspots"],["edit.manage.scopeHint","The owner’s hotspots are excluded. With “My group” and no group assigned, editors can only edit their own hotspots."],["edit.manage.register",{"one":"Register {count} editor","other":"Register {count} editors"}],["edit.manage.registered",{"one":"Registered {count} editor.","other":"Registered {count} editors."}],["edit.manage.planned",{"one":"Adding {count} editor","other":"Adding {count} editors"}],["edit.manage.manualImport","This is a manual Classroom import. Departures and transfers do not sync automatically. Suspend access as needed."],["edit.manage.existingUnchanged","Existing editors keep their suspension status, group and editing scope."],["edit.manage.newEmails",{"one":"{count} new address","other":"{count} new addresses"}],["edit.manage.existingEmails",{"one":"{count} registered address","other":"{count} registered addresses"}],["edit.manage.duplicates",{"one":"{count} duplicate address","other":"{count} duplicate addresses"}],["edit.manage.invalid",{"one":"{count} invalid address","other":"{count} invalid addresses"}],["edit.manage.reorder","Reorder scene"],["edit.manage.drag","Drag to reorder"],["edit.manage.sceneActions","Actions for {name}"],["edit.manage.orderFailed","Could not save scene order. The original order has been restored."],["edit.manage.orderWarning","Scene order saved, but the cache could not be refreshed."],["edit.manage.orderSaved","Scene order saved."],["edit.manage.wait","Please wait for the photo operation to finish."],["edit.manage.editOnly","Available while editing"],["edit.manage.noSubfolder","Photos in subfolders cannot be set as home."],["edit.manage.deleteScene","Delete “{name}”?\nThe photo will move to Google Drive trash and all hotspots in this scene will be deleted."],["edit.manage.deleteFailed","Could not delete the photo."],["edit.manage.deleted","Photo deleted."],["edit.manage.deletedSpots",{"one":"Also deleted {count} hotspot.","other":"Also deleted {count} hotspots."}],["edit.manage.deleteWarning","Some related data could not be deleted."],["edit.manage.noScenes","No scenes yet. Upload a photo to get started."],["edit.manage.flatNote","2D images use no north offset, XMP analysis or compass."],["edit.manage.manualNote","Enter a number from 0 up to, but not including, 360."],["edit.manage.offNote","Disables the offset and skips future XMP analysis."],["edit.manage.autoNote","Reads the offset from the JPEG’s XMP metadata next time the panorama opens."],["edit.manage.busy","Please wait for the hotspots in this scene to finish processing."],["edit.manage.loadSettings","Loading settings…"],["edit.manage.settingsError","Could not load scene settings."],["edit.manage.sceneNameRequired","Enter a name."],["edit.manage.badName","Names cannot contain control characters."],["edit.manage.invalidNorth","Enter a north offset of at least 0 and less than 360 degrees."],["edit.manage.saveError","Could not save settings. Your input has been kept."],["edit.manage.settingsWarning","Settings saved, but the cache could not be refreshed."],["edit.manage.settingsSaved","Settings saved."],["edit.manage.homeFailed","Could not set the home scene."],["edit.manage.homeWarning","Home scene changed, but the cache could not be refreshed."],["edit.manage.homeSaved","Home scene changed."],["edit.manage.propertiesError","Could not load photo properties."],["edit.manage.north","{degrees}° from north"],["edit.manage.unavailable","Unavailable"],["edit.manage.shotDate","Date taken"],["edit.manage.camera","Camera model"],["edit.manage.resolution","Resolution"],["edit.manage.heading","Heading"],["edit.manage.size","File size"],["edit.manage.driveUrl","Drive URL"],["edit.manage.none","None"],["edit.deleteTitle","Confirm deletion"],["edit.deleteConfirm","Delete"],["edit.deleteSpot","Delete “{name}”?\nThis also removes its description, link and attachment references."],["edit.deleteChanged","Deletion canceled because the target changed. Check the target and try again."],["edit.deleteFailed","Could not delete this hotspot."],["edit.deleted","Hotspot deleted."],["edit.cleanupWarning","Some old attachments could not be removed."],["edit.longAudio","Audio over 5 minutes or 50 MB may take longer to process on phones."],["edit.audioTooLarge","This audio exceeds the 200 MB limit."],["edit.audioReadError","Could not read this audio. Choose another file."],["edit.audioFormat","Choose an M4A, MP3 or WAV file."],["edit.audioDecodeError","This browser could not decode the audio. Try another file or browser."],["edit.audioInvalid","This browser could not load the audio."],["edit.audioTooLong","Choose audio no longer than 10 minutes."],["edit.audioTooShort","Choose audio at least 0.5 seconds long."],["edit.audioPlaybackError","Could not play audio. Check your browser’s playback settings."],["edit.audioChannels","Convert the audio to mono or stereo before trying again. More than two channels are not supported."],["edit.encodeError","Could not create the MP3. Try again."],["edit.audioWait","Please wait while the audio is prepared for saving."],["edit.existingAudioError","Could not load the saved audio. You can still save without removing it."],["edit.audioStartError","Could not start the audio editor. Reload the page."],["edit.mp3TooLarge","The MP3 exceeds the attachment limit of 4 MB or 120 seconds."],["edit.audioConversionError","Could not prepare the MP3 for saving. Edit the audio again."],["edit.mp3Error","Could not prepare the MP3 attachment. Edit the audio again."],["edit.stopped","Stopped"],["edit.playing","Playing full audio"],["edit.playingSelection","Playing selection"],["edit.paused","Paused"],["edit.stop","Stop playback"],["edit.stopSelection","Stop playing selection"],["edit.analyzing","Analyzing volume"],["edit.unavailable","Unavailable"],["edit.encoding","Creating MP3…"],["edit.resultDetails","MP3 · 48kHz · 192kbps · {channels}"],["edit.mono","Mono"],["edit.stereo","Stereo"],["edit.selection","Start {start}, end {end}"],["edit.selectionStart","Start {start}"],["edit.selectionEnd","End {end}"],["edit.preparingEditor","Preparing audio editor…"],["edit.otherAudio","Edit different audio"],["edit.restore","Undo removal"],["edit.preparing","Preparing…"],["edit.removeAudio","Audio will be removed when you save."],["edit.keepRemoval","If saving fails, this choice will be kept."],["edit.pendingAudio","Audio ready to attach"],["edit.attached","Attached audio"],["edit.savedAudio","Saved audio"],["edit.loadingAudio","Loading saved audio…"],["edit.preparingData","Preparing data to save…"],["edit.mp3Pending","The MP3 will upload when you press the check mark to save."],["edit.audioError","Could not prepare the audio editor. Try again."],["edit.guard","Save or cancel the hotspot before continuing."],["edit.video","Video"],["edit.movePending","Please wait while the hotspot position is saved."],["edit.manage.deleting","Please wait while this photo is deleted."],["edit.singleImage","A single image cannot have a jump destination."],["edit.sceneChanged","Hotspot editing ended because the scene changed."],["edit.moveCancelled","Move canceled."],["edit.busy","Please wait while this hotspot is updated."],["edit.movingWait","Please wait while the move is saved."],["edit.anotherMove","Please wait while another move is saved."],["edit.moveHint","Click or tap the new position. Press Esc to cancel."],["edit.moveAborted","Move canceled because the scene changed."],["edit.outside","Click inside the image."],["edit.coordinatesError","Could not get the position. Click again."],["edit.moving","Moving…"],["edit.moved","Hotspot moved."],["edit.restored","Connection failed. The original position has been restored."],["edit.addQuiz","Add a quiz"],["edit.cannotEdit","You cannot edit this hotspot. Open it in preview."],["edit.choosePosition","Choose a position for the hotspot."],["edit.missingPosition","Missing coordinates. Click again."],["edit.photoWait","Please wait while the photo is processed."],["edit.choosePhoto","Choose a photo to upload."],["edit.linkError","Enter a URL starting with http:// or https://."],["edit.updated","Hotspot updated."],["edit.saved","Hotspot saved."],["edit.photoReadError","Could not read the photo."],["edit.photoConvertError","Could not convert the photo."],["edit.dimensionsError","Could not read the photo dimensions."],["edit.photoLoadError","Could not open this photo as an image."],["edit.compressionError","Could not compress the photo."],["edit.photoStartError","Could not start processing the photo."],["edit.browserFormat","Could not convert to a format supported by the browser."],["edit.compressionLimit","Could not compress the photo to 6 MB or less. Choose another photo."],["edit.noPhoto","No photo selected."],["edit.emptyPhoto","Choose a nonempty photo file."],["edit.originalSize","Choose a photo of 20 MB or less."],["edit.photoFormat","Choose a JPEG, PNG or WebP photo."],["edit.mimeMismatch","The photo’s MIME type and extension do not match."],["edit.formatMismatch","The photo’s extension, MIME type and contents do not match."],["edit.sizeLimit","The processed photo must be 6 MB or less."],["edit.unsupportedPhoto","Could not convert the photo to a supported format."],["edit.uploadPhoto","Upload a photo…"],["edit.none","(None)"],["edit.currentPhoto","Current uploaded photo"],["edit.legacyIcon","{name} (legacy icon)"],["edit.marker","{shape} · {color} · {icon}"],["edit.positionCancelled","Position change canceled."],["edit.positionApplied","New position set."],["edit.moveFailed","Could not move this hotspot."],["edit.addJump","Add a jump"],["edit.addInfo","Add information"],["edit.editQuiz","Edit quiz"],["edit.editInfo","Edit information"],["edit.editJump","Edit jump"],["edit.update","Update"],["edit.updating","Updating…"],["edit.updateFailed","Could not update the hotspot."],["edit.cleanupRequired","Check whether uploaded attachments need to be removed."],["edit.photoError","Could not process the photo."],["edit.photoSize","Original {original} / Processed {size}"],["edit.currentJump","Current destination"],["edit.manage.noFolder","Could not find the folder ID."],["edit.manage.blocked","Allow pop-ups in your browser and try again."],["edit.manage.openError","Could not open the hotspot folder. Try again."],["edit.manage.tabError","Could not update the hotspot folder tab. Try again."],["edit.manage.folderError","Could not retrieve the hotspot folder. Check your connection and try again."],["edit.manage.homeHelp","This replaces the current home image. If you select multiple images, the last one becomes home."],["edit.manage.subfolderHelp","Photos uploaded to a subfolder cannot be set as home."],["edit.manage.chooseFiles","Choose files to upload."],["edit.manage.processing","Processing…"],["edit.manage.listsUpdated","Spreadsheet lists updated."],["edit.manage.nothing","No rows to import."],["edit.manage.folderWarning","The folder opened, but some setup steps could not be completed."],["edit.manage.reading",{"one":"Reading {count} file…","other":"Reading {count} files…"}],["edit.manage.upload","Uploading {current} of {total}…"],["edit.manage.completed",{"one":"Uploaded {count} file.","other":"Uploaded {count} files."}],["edit.manage.failed",{"one":"{count} upload failed.","other":"{count} uploads failed."}],["edit.manage.partial",{"one":"{count} file was saved but not fully processed.","other":"{count} files were saved but not fully processed."}],["edit.manage.allFailed","All uploads failed. Check your files and connection."],["edit.manage.updateFailed","Could not update the spreadsheet lists."],["edit.manage.importFailed","Could not import the spreadsheet. Check the results before retrying."],["edit.manage.imported",{"one":"Imported {count} row.","other":"Imported {count} rows."}],["edit.manage.skipped",{"one":"Skipped {count} row. Check references, duplicate names and labels.","other":"Skipped {count} rows. Check references, duplicate names and labels."}],["server.setup","Set up or update"],["server.inspect","Inspect before migration (read only)"],["server.migrate","Migrate an existing tour or resume migration"],["server.createSheet","Create a bulk input spreadsheet"],["server.updateLists","Refresh bulk input dropdowns"],["server.import","Import bulk input rows"],["server.language","Switch to {language}"],["server.languageFailed","Could not save your language preference. Check your account and try again."],["server.setupComplete","Setup complete"],["server.setupNext","In config, enter the Google Drive URL of your image or folder in IMAGE_DRIVE_URL.\nHemisphere stores hotspots in info and image settings in scenes.\nTo add editors, open the web app in edit mode and choose More actions → Manage members. Keep the parent spreadsheet unshared."],["server.configCreated","✅ Created the config sheet."],["server.configRepaired","✅ Repaired missing settings and their order in config, keeping existing values."],["server.configDuplicates","⚠️ Merged duplicate settings in config ({keys})."],["server.foldersChecked","✅ Checked the Hemisphere Hotspot photos and audio folders and synced HOTSPOT_FOLDER_URL in config."],["server.foldersKept","⚠️ Kept unexpected legacy photo or audio folder URLs in config. Check those settings."],["server.foldersFailed","⚠️ Could not verify or migrate the attachment folders safely. Check the existing folders."],["server.folderSyncFailed","⚠️ Could not sync HOTSPOT_FOLDER_URL in config."],["server.studentRepaired","✅ Restored STUDENT_SHEET_URL in config from the linked spreadsheet ID."],["server.studentSkipped","⚠️ Skipped STUDENT_SHEET_URL repair. Check the linked spreadsheet, its headers and permissions."],["server.infoCreated","✅ Created the info sheet."],["server.infoChecked","✅ Checked and repaired info, keeping existing rows."],["server.infoSkipped","⚠️ Check the number and order of columns and the headers in info. Existing data is unchanged."],["server.scenesCreated","✅ Created the scenes sheet."],["server.scenesChecked","✅ Checked and repaired missing headers in scenes."],["server.scenesMoved",{"one":"✅ Moved {count} scene row up, preserving the order.","other":"✅ Moved {count} scene rows up, preserving the order."}],["server.scenesCleared","✅ Cleared leftover FALSE values from empty rows in scenes."],["server.scenesOrphans","⚠️ Left scenes in place because these rows have no Drive file ID ({rows})."],["server.scenesDuplicates","⚠️ Found duplicate file IDs in scenes. No rows were moved or deleted automatically."],["server.scenesFormulas","⚠️ Left scenes in place to preserve formulas and references in rows {rows}."],["server.northMoved",{"one":"✅ Moved {count} NORTH_ row from config to scenes.","other":"✅ Moved {count} NORTH_ rows from config to scenes."}],["server.northMissing","⚠️ A NORTH_ entry has no Drive file ID. Kept it in config."],["server.northInvalid","⚠️ Kept an invalid NORTH_ value in config. Check the north offset."],["server.northManual","⚠️ Kept a NORTH_ entry in config to protect a manual setting in scenes."],["server.northUnverified","⚠️ Kept a NORTH_ entry in config because the change in scenes could not be verified."],["server.migrationRequired","Check the parent spreadsheet and backup. Choose Inspect before migration (read only) from the Hemisphere menu."],["server.installerOnly","Check that you are signed in as the installer and the parent spreadsheet is unshared."],["server.checkRoster","Check the members, groups and hotspotOwners sheets before continuing."],["server.setupFailed","Setup was interrupted. Check the config, info and scenes headers and formulas, then verify the saved data before continuing."],["server.migrationFailed","Migration was interrupted. Check the parent spreadsheet and backup, then inspect again before resuming."],["server.inspection","Migration inspection"],["server.inspectionPending","Migration inspection (in progress)"],["server.migrationSummary","Scenes ({scenes}) · Hotspot rows ({hotspots})\nOld edit settings in config ({configKeys}) and Script Properties ({propertyKeys})"],["server.migrationSheet","Check the headers and rows in {sheet}."],["server.alreadyMigrated","This tour has already been migrated."],["server.newTour","For a new tour, choose Set up or update."],["server.migrationConfirm","Have you checked the parent spreadsheet, deployed version and sharing settings, and made a private backup?\nHave you stopped or updated all old deployments and verified that neither old URLs nor old tokens can save changes?\nChoose Yes only after all checks pass. This removes the old edit settings."],["server.migrationComplete","Migration complete"],["server.migrationResult","Removed the old edit settings. Only the installer can edit now. To add editors, open the web app in edit mode and choose More actions → Manage members."],["server.bulkTitle","Bulk input"],["server.sheetCreated","Created the bulk input spreadsheet. Open STUDENT_SHEET_URL in config."],["server.sheetExists","The bulk input spreadsheet already exists. Verified its ID and STUDENT_SHEET_URL in config."],["server.createFailed","Could not verify or create the spreadsheet. Check STUDENT_SHEET_ID, the sheet and permissions before trying again."],["server.listsUpdated","Updated the bulk input dropdowns."],["server.listsFailed","Could not update dropdowns. Check the linked sheet, IMAGE_DRIVE_URL, images and permissions."],["server.importFailed","Import could not be confirmed. Check info, column H and the image folder before trying again."],["server.imported",{"one":"Imported {count} row.","other":"Imported {count} rows."}],["server.skipped",{"one":"Skipped {count} row. Check references, duplicate names and labels.","other":"Skipped {count} rows. Check references, duplicate names and labels."}]];
}
