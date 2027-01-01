var I18n = (function () {
  'use strict';
  const storageKey = 'hemisphere.language';
  const attributes = ['title', 'aria-label', 'placeholder', 'alt'];
  const staticFields = [['data-i18n', 'textContent']].concat(
    attributes.map(name => ['data-i18n-' + name, name])
  );
  const selector = staticFields.map(([key]) => '[' + key + ']').join(',') + ',[data-i18n-bound]';
  const bindings = new WeakMap();
  let english, pack, language;

  function t(id, params) {
    if (!Object.prototype.hasOwnProperty.call(english, id)) return '';
    const message = language === 'ja' && pack.messages[id] || english[id];
    return formatI18nMessage_(message, params);
  }

  function write(element, prop, value) {
    if (value == null) return;
    if (prop === 'textContent') {
      if (element.textContent !== value) element.textContent = value;
    } else if (element.getAttribute(prop) !== value) {
      element.setAttribute(prop, value);
    }
  }

  function bind(element, render, prop = 'textContent') {
    if (prop !== 'textContent' && !attributes.includes(prop)) throw new Error('Unsupported translation target');
    let fields = bindings.get(element);
    if (!fields) {
      fields = new Map();
      bindings.set(element, fields);
      element.setAttribute('data-i18n-bound', '');
    }
    fields.set(prop, render);
    write(element, prop, render());
  }

  function applyElement(element) {
    if (!english['edit.preview'] && element.closest('[data-i18n-scope="edit"]')) return;
    if (!english['edit.manage.members'] && element.closest('[data-i18n-scope="manage"]')) return;
    const dynamic = bindings.get(element);
    for (const [attribute, prop] of staticFields) {
      const id = element.getAttribute(attribute);
      if (id && !dynamic?.has(prop) && Object.prototype.hasOwnProperty.call(english, id)) {
        write(element, prop, t(id));
      }
    }
    if (dynamic) {
      for (const [prop, render] of dynamic) write(element, prop, render());
    }
  }

  function apply(root = document) {
    if (root.matches?.(selector)) applyElement(root);
    root.querySelectorAll(selector).forEach(applyElement);
  }

  function refresh() {
    document.documentElement.lang = language;
    document.title = t('common.title');
    apply();
    const select = document.getElementById?.('language-select');
    if (select) select.value = language;
  }

  function init(bundle) {
    english = bundle.en;
    pack = bundle.pack;
    language = 'en';
    try {
      if (pack && window.localStorage.getItem(storageKey) === 'ja') language = 'ja';
    } catch (_) { /* Embedded viewers may not have storage access. */ }
    refresh();
  }

  function setLanguage(code) {
    if (code === language || (code !== 'en' && !(code === 'ja' && pack))) return;
    language = code;
    try { window.localStorage.setItem(storageKey, code); } catch (_) { /* Keep the in-page choice. */ }
    refresh();
  }

  return {
    init, t, apply, bind, setLanguage,
    get language() { return language; },
    get hasPack() { return !!pack; }
  };
}());
I18n.init(window.__I18N__);
