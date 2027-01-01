const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function readMessages(rootDir, language) {
  const messages = [];
  for (const scope of ['common', 'view', 'edit', 'server']) {
    const file = path.join(rootDir, 'src/i18n', scope + '.' + language + '.json');
    const pairs = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(pairs)) throw new Error(file + ': expected an array of messages');
    for (const pair of pairs) {
      if (Array.isArray(pair) && typeof pair[0] === 'string' && !pair[0].startsWith(scope + '.')) {
        throw new Error(file + ': wrong scope for ' + pair[0]);
      }
      messages.push(pair);
    }
  }
  return messages;
}

function messageFunction(name, value) {
  const json = JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  return `function ${name}() {\n  return ${json};\n}\n`;
}

function buildI18n(rootDir) {
  const filename = path.join(rootDir, 'src/server/i18n-validation.js');
  const validation = fs.readFileSync(filename, 'utf8').replace(/\r\n/g, '\n');
  const context = {};
  vm.runInNewContext(validation, context, { filename });
  const english = readMessages(rootDir, 'en');
  const messages = readMessages(rootDir, 'ja');
  context.validateI18nMessages_(english, messages);
  return {
    server: validation + '\n' + messageFunction('getEnglishMessages_', english),
    pack: messageFunction('hemisphereLanguagePack_', { language: 'ja', label: '日本語', messages })
  };
}

module.exports = { buildI18n };

if (require.main === module) {
  const { buildApp } = require('./build-app');
  buildApp({ check: process.argv.includes('--check'), i18nOnly: true });
}
