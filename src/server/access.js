/**
 * 編集トークンの CacheService キーを返す。
 *
 * @param {string} token
 * @returns {string}
 */
function getEditTokenCacheKey_(token) {
  return EDIT_TOKEN_CACHE_PREFIX + token;
}

/**
 * 編集トークンへ紐付ける現在の共有キー世代を返す。
 * CacheService はキー一覧を削除できないため、発行時と現在のEDIT_KEYを照合し、
 * キー変更・再生成直後に既発行トークンを失効させる。
 *
 * @param {*} editKey
 * @returns {string}
 */
function getEditTokenCacheValue_(editKey) {
  const normalized = String(editKey || '').trim();
  return normalized ? 'edit-key:' + normalized : '';
}

/**
 * 編集系APIが通常編集画面から呼ばれていることを確認する。
 * 個人認証ではなく、公開・埋め込みビューからの編集API呼び出しを防ぐための検証。
 *
 * @param {{ __editToken?: string }|null|undefined} payload
 */
function assertEditToken_(payload) {
  const token = payload && typeof payload === 'object'
    ? String(payload.__editToken || '')
    : '';
  if (!token) {
    throw new Error('編集権限が確認できません。通常の編集画面を開き直してください。');
  }

  const cached = CacheService.getScriptCache().get(getEditTokenCacheKey_(token));
  const currentValues = getAcceptedEditKeys_().map(function(editKey) {
    return getEditTokenCacheValue_(editKey);
  });
  if (!cached || currentValues.indexOf(cached) === -1) {
    throw new Error('編集権限が確認できません。通常の編集画面を開き直してください。');
  }
}

/**
 * 元の編集URLを再認証し、失効・キャッシュ退避済みの一時トークンを再発行する。
 * doGetと同じ共有キー検証を行い、公開・internalモードでは発行しない。
 *
 * @returns {{editToken: string}}
 */
function refreshEditToken(payload) {
  const params = payload && typeof payload === 'object' ? payload : {};
  const requestedKey = String(params.editKey || '');
  if (params.mode !== 'edit' || !requestedKey || getAcceptedEditKeys_().indexOf(requestedKey) === -1) {
    throw new Error('編集権限を更新できません。configの最新の編集URLを確認してください。');
  }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put(
    getEditTokenCacheKey_(token), getEditTokenCacheValue_(requestedKey), EDIT_TOKEN_TTL_SECONDS
  );
  return { editToken: token };
}

/** 編集URLに使う共有キーを生成する。 */
function generateEditKey_() {
  let uuid = '';
  try {
    uuid = String(Utilities.getUuid() || '');
  } catch (e) {
    uuid = '';
  }

  const normalized = uuid.replace(/[^A-Za-z0-9]/g, '');
  if (normalized) return 'ed_' + normalized;

  return 'ed_' + String(new Date().getTime()) + String(Math.floor(Math.random() * 1000000000));
}
