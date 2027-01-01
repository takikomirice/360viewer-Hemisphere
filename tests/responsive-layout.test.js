const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const rootDir = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(rootDir, 'Code.js'), 'utf8');
const index = fs.readFileSync(path.join(rootDir, 'Index.html'), 'utf8');
const styles = fs.readFileSync(path.join(rootDir, 'Styles.html'), 'utf8');
const app = fs.readFileSync(path.join(rootDir, 'App.html'), 'utf8');

function getBlock(source, marker) {
  const markerIndex = source.indexOf(marker);
  assert.notEqual(markerIndex, -1, `${marker} should exist`);
  const braceIndex = source.indexOf('{', markerIndex);
  assert.notEqual(braceIndex, -1, `${marker} should have a block`);
  let depth = 0;
  for (let index = braceIndex; index < source.length; index += 1) {
    if (source[index] === '{') depth += 1;
    if (source[index] === '}') depth -= 1;
    if (depth === 0) return source.slice(braceIndex + 1, index);
  }
  throw new Error(`${marker} block is not closed`);
}

test('GAS seeds only a normalized initial mode into the HTML template', () => {
  const doGet = getBlock(code, 'function doGet(');

  assert.match(doGet, /template\.initialMode\s*=/);
  assert.match(doGet, /mode\s*===\s*'public'/);
  assert.match(doGet, /mode\s*===\s*'internal'/);
  assert.match(doGet, /mode\s*===\s*'edit'/);
  assert.match(index, /<body\s+data-app-mode="<\?!=\s*initialMode\s*\?>">/);
});

test('layout exposes one dynamic viewport and safe-area contract', () => {
  assert.match(styles, /--app-top-offset\s*:/);
  assert.match(styles, /--app-viewport-height\s*:/);
  assert.match(styles, /100dvh/);
  assert.match(styles, /env\(safe-area-inset-top/);
  assert.match(styles, /env\(safe-area-inset-right/);
  assert.match(styles, /env\(safe-area-inset-bottom/);
  assert.match(styles, /env\(safe-area-inset-left/);
});

test('360, 2D, loading and transitions fill the viewport under the controls', () => {
  for (const id of ['panorama', 'flat-map-container', 'loading', 'scene-transition-overlay']) {
    const block = getBlock(styles, `#${id} {`);
    assert.match(block, /top:\s*var\(--app-top-offset\)/);
    assert.match(block, /left:\s*0/);
  }
  assert.doesNotMatch(styles + app, /with-sidebar|scene-sidebar-width|sidebar-expand-tab/);
  assert.match(styles, /#scene-nav\s*\{[^}]*position:\s*fixed/);
});

test('public and internal initial modes remove the topbar before client callbacks', () => {
  assert.match(styles, /body\[data-app-mode="public"\][\s\S]*--app-top-offset:\s*0px/);
  assert.match(styles, /body\[data-app-mode="internal"\][\s\S]*--app-top-offset:\s*0px/);
  assert.match(styles, /body\[data-app-mode="public"\][\s\S]*#topbar/);
  assert.match(styles, /body\[data-app-mode="internal"\][\s\S]*#topbar/);
  assert.doesNotMatch(app, /topbar\.style\.display\s*=\s*'none'/);
});

test('edit and view toolbars overlay the unchanged viewport without measuring offsets', () => {
  const toggleMode = getBlock(app, 'function toggleMode(');
  assert.match(toggleMode, /classList\.toggle\('edit-mode-active'/);
  assert.match(getBlock(styles, '#tour-header {'), /position:\s*fixed/);
  assert.doesNotMatch(app, /scheduleAppLayoutMetrics|sceneSidebarWidth/);
  assert.doesNotMatch(styles, /--app-toolbar-height|--app-edit-banner-height/);
});

test('narrow editing controls wrap and keep touch-sized interactive areas', () => {
  const topbar = getBlock(styles, '#tour-actions {');

  assert.match(topbar, /flex-wrap:\s*wrap/);
  assert.match(styles, /@media\s*\(max-width:\s*420px\)/);
  assert.match(styles, /@media[^{}]*\(max-height:\s*420px\)/);
  assert.match(styles, /min-height:\s*44px/);
  assert.match(styles, /:focus-visible/);
  assert.match(index, /id="mode-toggle"[^>]+aria-label=/);
  assert.match(index, /id="bulk-input-trigger"[^>]+title=/);
});
