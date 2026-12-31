const { execSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function run(command) {
  console.log('> ' + command);
  execSync(command, { stdio: 'inherit' });
}

function checkClientScripts(filename) {
  const html = fs.readFileSync(filename, 'utf8');
  for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
    // GAS replaces template expressions before serving the page.
    const source = match[1].replace(/<\?!=[\s\S]*?\?>/g, 'null');
    new vm.Script(source, { filename, lineOffset: html.slice(0, match.index).split('\n').length - 1 });
  }
}

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== '--check')) {
  throw new Error('Usage: node scripts/validate.js [--check]');
}
process.chdir(path.resolve(__dirname, '..'));
run('node scripts/build-app.js --check');
run('npm run vendor:check');
run('node --check Code.js');
for (const filename of ['app.html', 'index.html', 'delivery-lab.html', 'progressive-client.html']) {
  checkClientScripts(filename);
}
run('node --test "tests/*.test.js"');
// Browser specs own the lifetime of their harness servers.
if (!args.length) run('npm run test:browser');
