// Exercise the distributed GAS code with an installer and a private spreadsheet.
const assert = require('node:assert/strict');
const { createHash, createHmac, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createSession, createRoster } = require('./access-fixtures');

const source = fs.readFileSync(path.resolve(__dirname, '../../Code.js'), 'utf8');
const installer = 'installer@example.test';

function createMemberApp(data = {}) {
  const roster = createRoster(data);
  const session = createSession(installer);
  const state = { menu: true, installed: false, locked: false, reads: [], metadata: [] };
  const properties = {};
  const parent = {
    getId: () => 'parent',
    getSheetByName(name) {
      state.reads.push(name);
      return state.installed ? roster.getSheetByName(name) : null;
    },
    getDeveloperMetadata: () => state.metadata,
    addDeveloperMetadata(key, value) {
      state.metadata.push({ getKey: () => key, getValue: () => value });
    }
  };
  const gas = vm.createContext({
    Session: session, ScriptApp: { getScriptId: () => 'script' },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: key => properties[key] ?? null,
      getProperties: () => ({ ...properties }),
      setProperty(key, value) { properties[key] = value; }
    }) },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => state.menu ? parent : null,
      getUi() { if (!state.menu) throw new Error('No container UI'); },
      openById(id) { assert.equal(id, 'parent'); return parent; },
      DeveloperMetadataVisibility: { DOCUMENT: 'DOCUMENT' }, flush() {}
    },
    LockService: { getScriptLock: () => ({
      tryLock() {
        assert.equal(state.locked, false);
        state.locked = true;
        state.onLock?.();
        return true;
      },
      releaseLock() { state.locked = false; }
    }) },
    Drive: { Permissions: { list: () => ({
      permissions: [{ role: 'owner', type: 'user', emailAddress: installer }]
    }) } },
    Utilities: {
      getUuid: randomUUID, DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (algorithm, text, encoding) => createHash(algorithm).update(text, encoding).digest(),
      computeHmacSha256Signature: (value, key) => createHmac('sha256', key).update(value).digest(),
      base64EncodeWebSafe: bytes => bytes.toString('base64url')
    }
  });
  vm.runInContext(source, gas, { filename: 'Code.js' });
  gas.bindInstaller_();
  state.installed = true;
  gas.activateInstaller_('new');
  state.menu = false;
  state.reads.length = 0;
  return { gas, session, state, roster, parent };
}

module.exports = { createMemberApp, installer };
