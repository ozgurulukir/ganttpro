import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteVersion, renderVersionList, restoreVersion } from '../src/ui/settings.js';
import { D } from '../src/render/deps.js';

function createMockElement(id) {
  const children = [];
  let _innerHTML = '';
  return {
    id,
    className: '',
    classList: { add() {}, remove() {} },
    get innerHTML() {
      return _innerHTML;
    },
    set innerHTML(val) {
      _innerHTML = val;
      children.length = 0;
    },
    appendChild(child) {
      children.push(child);
      _innerHTML += child.innerHTML || '';
    }
  };
}

test('renderVersionList - escapes HTML in version name, date, taskCount, and id', () => {
  const elements = {};
  const verListEl = createMockElement('verList');
  elements['verList'] = verListEl;

  global.document = {
    getElementById(id) {
      if (!elements[id]) {
        elements[id] = createMockElement(id);
      }
      return elements[id];
    },
    createElement(tag) {
      return createMockElement(tag);
    }
  };

  const mockVersion = {
    id: '<script>alert("id")</script>',
    name: '<img src=x onerror=alert("name")>',
    createdAt: '2023-01-01T00:00:00Z',
    taskCount: '<b onmouseover=alert("taskCount")>5</b>'
  };

  D.curProj = () => ({
    versions: [mockVersion]
  });

  renderVersionList();

  const html = verListEl.innerHTML;

  assert.ok(!html.includes('<script>alert("id")</script>'));
  assert.ok(!html.includes('<img src=x onerror=alert("name")>'));
  assert.ok(!html.includes('<b onmouseover=alert("taskCount")>5</b>'));

  assert.ok(html.includes('&lt;script&gt;alert(&quot;id&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(&quot;name&quot;)&gt;'));
  assert.ok(html.includes('&lt;b onmouseover=alert(&quot;taskCount&quot;)&gt;5&lt;/b&gt;'));
});

test('restoreVersion and deleteVersion match UUID and legacy numeric IDs from dataset strings', () => {
  const elements = {};
  const uuid = '550e8400-e29b-41d4-a716-446655440000';
  const versions = [
    { id: uuid, name: 'uuid', snapshot: [] },
    { id: 1714800000000, name: 'legacy', snapshot: [] }
  ];
  let restored = null;
  let persisted = 0;
  global.confirm = () => true;
  global.document = {
    getElementById(id) {
      if (!elements[id]) elements[id] = createMockElement(id);
      return elements[id];
    },
    createElement(tag) {
      return createMockElement(tag);
    }
  };
  const proj = { versions };
  D.curProj = () => proj;
  D.loadTasksFromSnapshot = snapshot => {
    restored = snapshot;
  };
  D.render = () => {};
  D.persist = () => {
    persisted++;
  };
  D.showStatus = () => {};

  restoreVersion(uuid);
  assert.equal(restored, versions[0].snapshot);
  restoreVersion('1714800000000');
  assert.equal(restored, versions[1].snapshot);

  deleteVersion('1714800000000');
  assert.deepStrictEqual(
    proj.versions.map(v => v.id),
    [uuid]
  );
  deleteVersion(uuid);
  assert.deepStrictEqual(proj.versions, []);
  assert.equal(persisted, 4);
});
