/* sync-share.test.js — loadShareFromCloud size guard & loadFromCloud share-map reset.
   Sets up minimal DOM/localStorage globals before importing src/sync.js (matching
   tests/sync.test.js), since sync.js imports UI helpers. */
import { test } from 'node:test';
import { strict as assert } from 'node:assert';

const mockElements = new Map();
globalThis.document = {
  getElementById(id) {
    return mockElements.has(id) ? mockElements.get(id) : { addEventListener() {} };
  },
  documentElement: { lang: 'en' },
  querySelectorAll() {
    return [];
  }
};
const storageMap = new Map();
globalThis.localStorage = {
  getItem: k => storageMap.get(k) || null,
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: k => storageMap.delete(k)
};
if (typeof globalThis.BroadcastChannel === 'undefined') {
  globalThis.BroadcastChannel = class {
    postMessage() {}
    close() {}
    unref() {}
  };
}
if (typeof globalThis.window === 'undefined') globalThis.window = { addEventListener() {} };
globalThis.location = { hash: '' };

const { initSync, loadFromCloud, loadShareFromCloud, isSharedProject, recordShare } =
  await import('../src/sync.js');

test('loadShareFromCloud — rejects oversized hash payload before decoding', async () => {
  const origWarn = console.warn;
  const origError = console.error;
  const warnings = [];
  console.warn = m => warnings.push(m);
  console.error = () => {};
  try {
    globalThis.location.hash = '#d=' + 'A'.repeat(400001);
    const result = await loadShareFromCloud('token');
    assert.equal(result, null);
    assert.ok(warnings.some(w => w.includes('exceeds size limit')));
  } finally {
    console.warn = origWarn;
    console.error = origError;
    globalThis.location.hash = '';
  }
});

test('loadFromCloud — clears stale share flags when reloading cloud projects', async () => {
  const ownerId = 'owner-1';
  const proj = { id: 7, name: 'P', tasks: [{ id: 1, type: 'group', parent: null }] };
  let user = { uid: 'user-1' };
  initSync({
    getCurrentUser: () => user,
    readUserData: async () => ({ projects: [proj], currentProjId: 7, nextProjId: 2 }),
    setProjects() {},
    setNextProjId() {},
    setCurrentProjId() {},
    getCurProj: () => proj,
    setTasks() {},
    setNextId() {},
    setChartStart() {},
    setChartEnd() {}
  });
  recordShare(ownerId, 7, 'edit');
  const sharedProj = { ...proj, ownerId };
  assert.equal(isSharedProject(sharedProj), true);
  assert.equal(await loadFromCloud(), true);
  assert.equal(isSharedProject(sharedProj), false, 'stale share flag should be cleared');
});
