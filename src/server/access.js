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
