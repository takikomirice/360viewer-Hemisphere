const INSTALLER_BINDING_KEY = 'HEMISPHERE_INSTALLER';

/** Session と名簿の比較用。別名、ドット、+タグは同一視しない。 */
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

/** サービス呼出の例外だけを区別する。取得結果の欠落や不一致は呼出側で拒否する。 */
function readAccessValue_(read) {
  try {
    return read();
  } catch (e) {
    throw new Error('ACCESS_CHECK_FAILED');
  }
}

/** 所有者以外の共有（ウェブ公開を含む）、共有ドライブ、不完全な応答は許可しない。 */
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

/** 親には不変の組だけを保存する。切替検出用の秘密値と進捗は Script Properties に限定。 */
function installerRecord_(binding) {
  const { spreadsheetId, scriptId, owner, source } = binding;
  return JSON.stringify({ spreadsheetId, scriptId, owner, source });
}

/** シート照会前にスクリプト側の記録を検証する。この段階では編集を許可しない。 */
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

/** 公開閲覧でも使う読取専用の照合。メニューからの設置時だけ未登録・書込途中を扱う。 */
function readTourBinding_(setup, script = readScriptBinding_(setup)) {
  const { props, scriptId, binding } = script;
  let ss;
  if (setup) {
    ss = getSpreadsheetMenuContainer_();
  } else {
    // Web アプリでは親の取得自体が使えない場合がある。照合済みのスクリプト側 ID のみ使用。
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

  // 名簿等だけ残ったコピー・破損環境は、旧版としても再登録させない。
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

/** シート内の既存処理を保ち、コンテナが使えない Web アプリでは記録済みの親を開く。 */
function getAppSpreadsheet_() {
  let active;
  try { active = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { active = null; }
  return active || getTourSpreadsheet_();
}

/** 設置・再開時にはメニュー実行者と現在の所有者を毎回照合する。 */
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

/** H の読取専用事前確認。設置者や切替検出用の秘密値を結果に含めない。 */
function inspectInstaller_() {
  const { ss, binding } = verifyInstaller_();
  return { ss, source: binding.source, mode: binding.mode };
}

/** 初回の新規設置だけ。親メニューからの明示実行でも、この段階では編集不可。 */
function bindInstaller_() {
  const lock = acquireLock_();
  try {
    prepareInstaller_('new', true);
  } finally {
    lock.releaseLock();
  }
}

/**
 * H はロック内で prepareInstaller_('new'|'legacy') → 初期化・検証 → activateInstaller_(同じ値)。
 * 最初に設置者を固定し、親への書込が中断しても同じ設置者だけが再開できる。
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

/** H が所有者記録・旧経路停止等を確認した後だけ、同じロック内で最後に呼ぶ。 */
function activateInstaller_(source) {
  const { ss, binding } = verifyInstaller_();
  if (binding.mode !== 'migrating' || source !== binding.source) throw new Error('EDIT_FORBIDDEN');
  readMemberRoster_(ss);
  binding.mode = 'members';
  PropertiesService.getScriptProperties().setProperty(INSTALLER_BINDING_KEY, JSON.stringify(binding));
}

/** ブラウザの申告は使わない。actorKey は同じタブでの本人切替検出専用。 */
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
    // 親シート・共有・名簿の読取に失敗しても、同じ本人の下書きかどうかだけは照合できる。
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
    // 停止された本人と未登録の別人を区別し、別人に前の下書きを見せない。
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

/** 編集入口専用。識別値は利用者の切替検出にだけ使う。 */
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

/** 更新時はロック内で呼び、既存スポットはこの本人と保存中の所有記録を追加で照合する。 */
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

// エラーを一般的な Drive / シート失敗に置き換える前に、権限の拒否だけを RPC に返す。
function rethrowAccessError_(error) {
  if (/^(IDENTITY_UNAVAILABLE|ACCOUNT_CHANGED|ACCESS_CHECK_FAILED|EDIT_FORBIDDEN|OWNER_ONLY)$/.test(error.message)) throw error;
}

/** メニュー実行には親の UI と、移行済みツアーの設置者本人の両方が必要。 */
function getOwnerMenuContainer_() {
  const ss = getSpreadsheetMenuContainer_();
  if (resolveActor_().role !== 'owner') throw new Error('OWNER_ONLY');
  return ss;
}
