const fs = require('node:fs');
const path = require('node:path');
const { buildAudioVendorRegion } = require('./sync-audio-vendor');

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

function buildApp({ rootDir = path.resolve(__dirname, '..'), check = false } = {}) {
  const source = name => read(path.join(rootDir, 'src', name));
  const code = assemble(source('server/main.js'), {
    'access.js': source('server/access.js'),
    'members.js': source('server/members.js'),
    'classroom.js': source('server/classroom.js'),
    'setup.js': source('server/setup.js'),
    'migration.js': source('server/migration.js'),
    'ownership.js': source('server/ownership.js'),
    'hotspots.js': source('server/hotspots.js')
  });

  // State, request handling and mode switching occupy separate positions in app.html.
  const [prefix, state, access, mode] = splitAtMarkers(source('client/edit.js'), 'section', ['state', 'access', 'mode']);
  if (prefix.trim()) throw new Error('Unexpected content before first @section in edit.js');
  const app = assemble(source('client/app.html'), {
    'audio-vendor': buildAudioVendorRegion(),
    'edit.js:state': state,
    'edit.js:access': access,
    'edit.js:mode': mode,
    'members.js': source('client/members.js')
  });

  for (const [name, output] of [['Code.js', code], ['app.html', app]]) {
    const file = path.join(rootDir, name);
    if (fs.existsSync(file)) {
      // app.html is pinned to LF for vendor:check. Git may check out Code.js with CRLF.
      const current = name === 'app.html' ? fs.readFileSync(file, 'utf8') : read(file);
      if (current === output) continue;
    }
    if (check) throw new Error(name + ' is missing or stale. Run node scripts/build-app.js');
    fs.writeFileSync(file, output);
  }
}

if (require.main === module) {
  buildApp({ check: process.argv.includes('--check') });
}

module.exports = { buildApp };
