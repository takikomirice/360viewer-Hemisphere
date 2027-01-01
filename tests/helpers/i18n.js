const fs = require('node:fs');
const vm = require('node:vm');

const read = file => fs.readFileSync(require.resolve('../../' + file), 'utf8');
const gas = vm.createContext({});
vm.runInContext(read('Code.js'), gas);
vm.runInContext(read('Ja.js'), gas);
const bundle = gas.getI18nBundle_('manage');
const runtime = new vm.Script(read('app.html').match(/\/\/ @i18n-start([\s\S]*?)\/\/ @i18n-end/)[1]);

// Supply the deployed formatter, pack and bindings to tests that execute a
// slice of app.html. Each slice gets its own language and registered elements.
function createI18n(language = 'ja', documentElement = {}) {
  const document = { documentElement, querySelectorAll: () => [] };
  const window = { __I18N__: bundle, localStorage: { getItem: () => language, setItem() {} } };
  const context = { document, window };
  runtime.runInNewContext(context);
  return context.I18n;
}

// Check the specific markup fragment under test. A declared ID supersedes
// the fallback even when the ID no longer resolves.
const ja = createI18n();
function japaneseText(html) {
  const labels = [];
  for (const [, tag, text] of html.matchAll(/(<[^>]+>)([^<]*)/g)) {
    const id = tag.match(/\sdata-i18n="([^"]*)"/);
    const label = id ? ja.t(id[1]) : text.trim();
    if (label) labels.push(label);
  }
  return labels.join('\n');
}

function japaneseAttribute(html, id, name) {
  const tag = html.match(new RegExp('<[^>]*\\sid="' + id + '"[^>]*>'))[0];
  const binding = tag.match(new RegExp('\\sdata-i18n-' + name + '="([^"]*)"'));
  return binding ? ja.t(binding[1]) : tag.match(new RegExp('\\s' + name + '="([^"]*)"'))?.[1];
}

module.exports = { createI18n, japaneseText, japaneseAttribute };
