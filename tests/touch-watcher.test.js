'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  DRAG_THRESHOLD,
  FRICTION,
  isEligibleViewportFrame,
  exceedsDragThreshold,
  decayVelocity
} = require('../src/touch/subframe.js');
const {
  isWatchedFile,
  createWatcherServer
} = require('../dev-watcher.js');

test('AC-07: isEligibleViewportFrame hanya aktif pada iframe __mv_studio_viewport__', () => {
  const topWin = { name: '__mv_studio_viewport__' };
  topWin.top = topWin;
  assert.equal(isEligibleViewportFrame(topWin), false);

  const foreignIframe = { name: 'youtube-embed', top: topWin };
  assert.equal(isEligibleViewportFrame(foreignIframe), false);

  const unnamedIframe = { name: '', top: topWin };
  assert.equal(isEligibleViewportFrame(unnamedIframe), false);

  const mvIframe = { name: '__mv_studio_viewport__', top: topWin };
  assert.equal(isEligibleViewportFrame(mvIframe), true);
});

test('AC-07: ambang drag 4px dan peluruhan inersia FRICTION 0.92', () => {
  assert.equal(DRAG_THRESHOLD, 4);
  assert.equal(FRICTION, 0.92);
  assert.equal(exceedsDragThreshold(3, 2), false);
  assert.equal(exceedsDragThreshold(4, 0), false);
  assert.equal(exceedsDragThreshold(3, 3), true);

  const next = decayVelocity(10, -20);
  assert.equal(next.vx, 9.2);
  assert.equal(next.vy, -18.4);
  assert.equal(next.active, true);

  const stopped = decayVelocity(0.1, -0.1);
  assert.equal(stopped.active, false);
});

test('AC-09: dev-watcher hanya pantau manifest.json dan src/**/*.{js,css,html}', () => {
  assert.equal(isWatchedFile('manifest.json'), true);
  assert.equal(isWatchedFile('src/studio/studio.css'), true);
  assert.equal(isWatchedFile('src/pages/preview.html'), true);
  assert.equal(isWatchedFile('src/touch/subframe.js'), true);
  assert.equal(isWatchedFile('blueprint.md'), false);
  assert.equal(isWatchedFile('.git/HEAD'), false);
  assert.equal(isWatchedFile('tests/devices.test.js'), false);
  assert.equal(isWatchedFile('_metadata/rules'), false);
});

test('AC-09: kontrak HTTP dev-watcher (200 /ping, 405 POST, 404 unknown, 204 OPTIONS, long-poll reload)', async () => {
  const watcher = createWatcherServer({ attachFsWatch: false });
  await new Promise((r) => watcher.server.listen(0, '127.0.0.1', r));
  const { port } = watcher.server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const ping = await fetch(`${base}/ping`);
    assert.equal(ping.status, 200);
    const pingJson = await ping.json();
    assert.equal(pingJson.status, 'ok');
    assert.equal(pingJson.service, 'mobile-view-watcher');

    const postPing = await fetch(`${base}/ping`, { method: 'POST' });
    assert.equal(postPing.status, 405);
    assert.equal((await postPing.json()).error, 'METHOD_NOT_ALLOWED');

    const notFound = await fetch(`${base}/nope`);
    assert.equal(notFound.status, 404);
    assert.equal((await notFound.json()).error, 'NOT_FOUND');

    const opt = await fetch(`${base}/wait-reload`, { method: 'OPTIONS' });
    assert.equal(opt.status, 204);

    const pollPromise = fetch(`${base}/wait-reload`).then((r) => r.json());
    await new Promise((r) => setTimeout(r, 40));
    watcher.notifyReload('src/studio/controller.js');
    const pollData = await pollPromise;
    assert.deepEqual(pollData, { reload: true, file: 'src/studio/controller.js' });
  } finally {
    await watcher.close();
  }
});
