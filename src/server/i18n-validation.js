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
