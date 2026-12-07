import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseBounds,
  parseUiXml,
  findMatchingNodes,
  pickBestNodeAtPoint
} from '../server/adb/uiParser.js';

const SAMPLE_XML = `UI hierchary dumped to: /dev/tty
<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy rotation="0">
  <node index="0" text="" resource-id="" class="android.widget.FrameLayout" package="com.google.android.youtube" content-desc="" checkable="false" checked="false" clickable="false" enabled="true" focusable="false" focused="false" scrollable="false" long-clickable="false" password="false" selected="false" bounds="[0,0][1080,1920]">
    <node index="0" text="" resource-id="com.google.android.youtube:id/toolbar" class="android.view.ViewGroup" package="com.google.android.youtube" content-desc="" clickable="false" enabled="true" scrollable="false" bounds="[0,60][1080,210]">
      <node index="0" text="" resource-id="com.google.android.youtube:id/menu_item_1" class="android.widget.ImageView" package="com.google.android.youtube" content-desc="Search" clickable="true" enabled="true" scrollable="false" bounds="[860,80][960,190]" />
    </node>
    <node index="1" text="Subscribe" resource-id="com.google.android.youtube:id/subscribe_button" class="android.widget.Button" package="com.google.android.youtube" content-desc="Subscribe to channel" clickable="true" enabled="true" scrollable="false" bounds="[700,500][1020,600]" />
    <node index="2" text="" resource-id="com.google.android.youtube:id/results" class="androidx.recyclerview.widget.RecyclerView" package="com.google.android.youtube" content-desc="" clickable="false" enabled="true" scrollable="true" bounds="[0,210][1080,1920]" />
  </node>
</hierarchy>`;

test('parseBounds parses valid bounds and computes center', () => {
  const geom = parseBounds('[100,200][300,600]');
  assert.deepEqual(geom.bounds, [100, 200, 300, 600]);
  assert.deepEqual(geom.rect, { x: 100, y: 200, width: 200, height: 400 });
  assert.deepEqual(geom.center, { x: 200, y: 400 });
  assert.equal(parseBounds('invalid'), null);
});

test('parseUiXml strips uiautomator header noise and builds tree + stats', () => {
  const parsed = parseUiXml(SAMPLE_XML);
  assert.equal(parsed.rotation, 0);
  assert.equal(parsed.stats.total, 5);
  assert.equal(parsed.stats.clickable, 2);
  assert.equal(parsed.stats.scrollable, 1);
  assert.equal(parsed.tree.length, 1);
  assert.equal(parsed.tree[0].children.length, 3);
});

test('findMatchingNodes matches by text, contentDesc, short resourceId, and clickableOnly', () => {
  const { flatNodes } = parseUiXml(SAMPLE_XML);

  const searchBtn = findMatchingNodes(flatNodes, { descContains: 'search', clickableOnly: true });
  assert.equal(searchBtn.length, 1);
  assert.deepEqual(searchBtn[0].center, { x: 910, y: 135 });

  const subByShortId = findMatchingNodes(flatNodes, { resourceId: 'subscribe_button' });
  assert.equal(subByShortId.length, 1);
  assert.equal(subByShortId[0].text, 'Subscribe');

  const scrollables = findMatchingNodes(flatNodes, { scrollableOnly: true });
  assert.equal(scrollables.length, 1);
  assert.equal(scrollables[0].shortClass, 'RecyclerView');
});

test('pickBestNodeAtPoint selects deepest smallest node containing coordinates', () => {
  const { flatNodes } = parseUiXml(SAMPLE_XML);
  const hit = pickBestNodeAtPoint(flatNodes, 910, 135);
  assert.ok(hit);
  assert.equal(hit.contentDesc, 'Search');
});
