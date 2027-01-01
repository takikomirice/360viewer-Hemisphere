// Run after npm ci with node docs/mockups/tour/pack.cjs to make a portable demo.
const fs = require('node:fs');
const path = require('node:path');
const pannellum = path.dirname(require.resolve('pannellum/package.json'));
const read = name => fs.readFileSync(path.join(pannellum, name), 'utf8');
const html = fs.readFileSync(path.join(__dirname, 'preview.htm'), 'utf8')
  .replace(/<link rel="stylesheet".+>/, () => '<style>' + read('build/pannellum.css') + '</style>')
  .replace(/<script src=.+<\/script>/, () =>
    '<script>/*' + read('COPYING') + '*/\n' + read('build/pannellum.js') + '\n</script>')
  .replace(/[a-z_]+\.webp/g, name =>
    'data:image/webp;base64,' + fs.readFileSync(path.join(__dirname, name)).toString('base64'));

const output = path.resolve(__dirname, '../../../output/playwright');
fs.mkdirSync(output, { recursive: true });
fs.writeFileSync(path.join(output, 'Hemisphere.html'), html);
