const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { buildAudioVendorRegion } = require('./sync-audio-vendor');
const { buildI18n } = require('./sync-i18n');

function read(file) {
  return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
}

// Check the entire marker sequence before inserting anything, including vendor JS.
function splitAtMarkers(source, kind, names) {
  const chunks = source.split(new RegExp('^// @' + kind + ' (.*)\\n?', 'gm'));
  if (chunks.length !== 2 * names.length + 1 || names.some((name, i) => chunks[2 * i + 1] !== name)) {
    throw new Error('Expected @' + kind + ' markers exactly once in order: ' + names.join(', '));
  }
  return chunks.filter((_, i) => i % 2 === 0);
}

function assemble(template, parts) {
  const names = Object.keys(parts);
  const chunks = splitAtMarkers(template, 'include', names);
  let output = chunks[0];
  for (const [i, name] of names.entries()) {
    const part = parts[name];
    if (!part.trim()) throw new Error('Empty include: ' + name);
    output += part.replace(/\n$/, '') + '\n' + chunks[i + 1];
  }
  return output;
}

function buildServer(source) {
  const lab = assemble(source('diagnostics/delivery-lab.html'), {
    'progressive-client.js': source('diagnostics/progressive-client.js')
  });
  return assemble(source('server/main.js'), {
    'access.js': source('server/access.js'),
    'members.js': source('server/members.js'),
    'classroom.js': source('server/classroom.js'),
    'i18n.js': source('i18n/format.js') + '\n' + source('server/i18n.js'),
    'setup.js': source('server/setup.js'),
    'migration.js': source('server/migration.js'),
    'delivery-lab': 'function getDeliveryLabHtml_() { return ' + JSON.stringify(lab) + '; }',
    'ownership.js': source('server/ownership.js'),
    'hotspots.js': source('server/hotspots.js')
  });
}

function buildClient(source) {
  // State, request handling and mode switching occupy separate positions in App.html.
  const [prefix, state, access, mode] = splitAtMarkers(source('client/edit.js'), 'section', ['state', 'access', 'mode']);
  if (prefix.trim()) throw new Error('Unexpected content before first @section in edit.js');
  return assemble(source('client/app.html'), {
    'audio-vendor': buildAudioVendorRegion(),
    'i18n.js': source('i18n/format.js') + '\n' + source('client/i18n.js'),
    'edit.js:state': state,
    'edit.js:access': access,
    'edit.js:mode': mode,
    'members.js': source('client/members.js')
  });
}

function buildApp({ rootDir = path.resolve(__dirname, '..'), check = false, i18nOnly = false } = {}) {
  const source = name => read(path.join(rootDir, 'src', name));
  const { server, pack } = buildI18n(rootDir);
  const code = buildServer(source) + '\n' + server;
  const outputs = [['Code.js', code], ['Ja.js', pack]];
  for (const [filename, output] of outputs) new vm.Script(output, { filename });
  if (!i18nOnly) outputs.push(['App.html', buildClient(source)]);

  for (const [name, output] of outputs) {
    const file = path.join(rootDir, name);
    if (fs.existsSync(file)) {
      const current = fs.readFileSync(file, 'utf8');
      if (current === output) continue;
      if (check && name.endsWith('.js')) new vm.Script(current, { filename: name });
    }
    if (check) throw new Error(name + ' is missing or stale. Run node scripts/build-app.js');
    fs.writeFileSync(file, output);
  }
}

if (require.main === module) {
  buildApp({ check: process.argv.includes('--check') });
}

module.exports = { buildApp };
