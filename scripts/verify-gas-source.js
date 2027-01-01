const fs = require('node:fs');
const path = require('node:path');

const sourceFiles = ['appsscript.json', 'Code.js', 'index.html', 'styles.html', 'app.html', 'delivery-lab.html', 'progressive-client.html'];

function normalize(source) {
  return source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd();
}

function verifyGasSource(referenceDir, downloadedDir, pack) {
  if (pack === undefined) pack = fs.existsSync(path.join(referenceDir, 'Ja.js')) ? 'ja' : 'none';
  if (pack !== 'none' && pack !== 'ja') throw new Error('Expected --pack=none or --pack=ja');

  const files = pack === 'ja' ? [...sourceFiles, 'Ja.js'] : sourceFiles;
  const results = files.map((name) => {
    const reference = fs.readFileSync(path.join(referenceDir, name), 'utf8');
    const destination = path.join(downloadedDir, name);
    if (!fs.existsSync(destination)) return { name, status: 'missing' };
    const downloaded = fs.readFileSync(destination, 'utf8');
    return { name, status: normalize(reference) === normalize(downloaded) ? 'match' : 'different' };
  });
  if (pack === 'none' && fs.existsSync(path.join(downloadedDir, 'Ja.js'))) {
    results.push({ name: 'Ja.js', status: 'unexpected' });
  }
  return results;
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    const options = args.filter(arg => arg.startsWith('-'));
    const directories = args.filter(arg => !arg.startsWith('-'));
    if (directories.length !== 1 || !directories[0] || options.length > 1 ||
        (options.length && !options[0].startsWith('--pack='))) {
      throw new Error('Invalid arguments');
    }
    const pack = options[0]?.slice('--pack='.length);
    const results = verifyGasSource(path.resolve(__dirname, '..'), path.resolve(directories[0]), pack);
    for (const result of results) console.log(`${result.status}: ${result.name}`);
    if (results.some((result) => result.status !== 'match')) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    console.error('Usage: node scripts/verify-gas-source.js <directory downloaded with clasp> [--pack=none|--pack=ja]');
    process.exitCode = 1;
  }
}

module.exports = { verifyGasSource };
