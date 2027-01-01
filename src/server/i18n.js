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
