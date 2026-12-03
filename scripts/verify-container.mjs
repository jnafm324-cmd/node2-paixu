import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { createShop, newRun, scoreHand } from '../engine.js';

const origin = 'http://127.0.0.1:5173';
const project = 'paixu-check-' + crypto.randomUUID().slice(0, 8);

function compose(...args) {
  return execFileSync('docker', ['compose', '-p', project, '-f', 'compose.yaml', ...args], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'],
  }).trim();
}

async function eventually(check, description) {
  for (let i = 0; i < 100; i++) {
    const value = await check();
    if (value) return value;
    await delay(100);
  }
  assert.fail(description);
}

async function verifyHttp() {
  for (const path of ['/', '/app.js', '/engine.js', '/paixu2.js', '/style.css', '/favicon.svg']) {
    const response = await fetch(origin + path);
    assert.equal(response.status, 200, path);
    const contents = await response.text();
    assert.ok(contents.length > 100, path);
    if (path === '/') assert.match(contents, /牌序/);
    if (path === '/paixu2.js') assert.match(contents, /远日指挥台/);
  }
  for (const path of ['/data/paixu.sqlite', '/.dev.vars']) {
    assert.equal((await fetch(origin + path)).status, 404, path);
  }
  assert.deepEqual(await (await fetch(origin + '/api/health')).json(), { ok: true });
  console.log('HTTP: game page, static modules and health check passed.');
}

function seedPreviousConfig() {
  compose('exec', '-T', 'game', 'node', '--input-type=module', '-e', `
    import {openDatabase} from './backend/sqlite.mjs';
    const db = openDatabase();
    await db.prepare('UPDATE paixu_site_settings SET ranking_enabled=1').run();
    await db.prepare('INSERT INTO paixu_configs VALUES(?,?,?)').bind('container-v1',JSON.stringify({hands:5}),Date.now()).run();
    await db.prepare('INSERT INTO paixu_meta VALUES(?,?)').bind('current_config','container-v1').run();
    db.close();
  `);
}

async function verifyRanked() {
  let cookie;
  async function api(path, body, status = 200) {
    const response = await fetch(origin + path, {
      ...(body ? { method: 'POST', body: JSON.stringify(body) } : {}),
      // Each assertion opens a fresh connection, including after the container is replaced.
      headers: { connection: 'close', 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    });
    const newCookie = response.headers.get('set-cookie');
    if (newCookie) cookie = newCookie.split(';', 1)[0];
    assert.equal(response.status, status, path);
    return response.json();
  }
  const config = await api('/api/config');
  assert.equal(config.id, 'paixu2-container-v1');
  assert.equal(config.rules.hands, 5);
  const profile = await api('/api/profile', { displayName: 'Container CI' });
  const { run } = await api('/api/runs', {}, 201);
  const path = '/api/runs/' + run.id;
  const { run: started } = await api(path + '/actions', { action: 'start', revision: run.revision });
  assert.equal(started.state.hands, 5);
  const card = started.state.deck.find(card => card.id === started.state.hand[0]);
  const expected = scoreHand(started.state, [card]).total;
  const { run: played } = await api(path + '/actions', {
    action: 'play', revision: started.revision, cards: [card.id], total: Number.MAX_SAFE_INTEGER,
  });
  assert.equal(played.state.score, expected);
  assert.equal(played.state.lastPlay.total, expected);
  compose('rm', '-sf', 'game');
  compose('up', '-d', '--wait', '--wait-timeout', '75');
  assert.deepEqual((await api('/api/me')).profile, profile.profile);
  assert.deepEqual((await api(path)).run.state, played.state);
  assert.equal((await api('/api/config')).id, config.id);
  console.log('SQLite: old rule version carried forward, server scoring checked, and named-volume state survived container replacement.');
}

async function verifyBrowser() {
  const profile = await mkdtemp(join(tmpdir(), 'paixu-chrome-'));
  const chrome = spawn(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0',
    // GitHub-hosted Ubuntu blocks Chromium's unprivileged sandbox for this browser session.
    ...(process.env.GITHUB_ACTIONS === 'true' ? ['--no-sandbox', '--disable-dev-shm-usage'] : []),
    '--user-data-dir=' + profile, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'inherit'] });
  const closed = new Promise(resolve => chrome.on('close', resolve));
  let launchError, socket;
  chrome.on('error', error => { launchError = error; });
  try {
    const port = await eventually(async () => {
      if (launchError) throw launchError;
      if (chrome.exitCode !== null || chrome.signalCode) throw new Error('Chrome exited before opening its debugging port');
      return readFile(join(profile, 'DevToolsActivePort'), 'utf8').then(text => text.split('\n')[0], () => null);
    }, 'Chrome debugging port did not start');
    const [tab] = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
    socket = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve, { once: true });
      socket.addEventListener('error', reject, { once: true });
    });
    const pending = new Map(), errors = [];
    let sequence = 0;
    socket.addEventListener('message', ({ data }) => {
      const reply = JSON.parse(data);
      if (reply.method === 'Runtime.exceptionThrown') errors.push(reply.params.exceptionDetails.text);
      if (reply.id) {
        pending.get(reply.id)(reply);
        pending.delete(reply.id);
      }
    });
    async function call(method, params = {}) {
      const id = ++sequence;
      const reply = await new Promise(resolve => { pending.set(id, resolve); socket.send(JSON.stringify({ id, method, params })); });
      assert.ok(!reply.error, JSON.stringify(reply.error));
      return reply.result;
    }
    async function evaluate(expression) {
      const reply = await call('Runtime.evaluate', { expression, returnByValue: true });
      assert.ok(!reply.exceptionDetails, JSON.stringify(reply.exceptionDetails));
      return reply.result.value;
    }
    function click(selector) {
      return evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
    }
    const save = newRun('CONTAINER-V1', undefined, 'medium', 'classic', { legacy: true });
    save.phase = 'shop';
    save.money = 40;
    save.levels.pair = 2;
    save.deck[0].enhancement = 'bonus';
    createShop(save);
    const serialized = JSON.stringify(JSON.stringify(save));
    await call('Page.enable');
    await call('Runtime.enable');
    await call('Page.addScriptToEvaluateOnNewDocument', {
      source: `localStorage.setItem('paixu-web.language','zh');
        if (!localStorage.getItem('paixu-web.run.v1')) localStorage.setItem('paixu-web.run.v1',${serialized});`,
    });
    await call('Page.navigate', { url: origin });
    await eventually(() => evaluate("!!document.querySelector('#planet-focus')"), 'Migrated shop did not load');
    await evaluate("const focus = document.querySelector('#planet-focus'); focus.value = '8'; focus.dispatchEvent(new Event('change', {bubbles:true}));");
    await click('[data-action=booster][data-kind=planet]');
    await click('[data-action=pack-pick][data-index="0"]');
    await call('Page.reload');
    await eventually(() => evaluate("!!document.querySelector('#planet-focus')"), 'Shop did not reload');
    const restored = await evaluate("JSON.parse(localStorage.getItem('paixu-web.run.v1'))");
    assert.equal(restored.version, 2);
    assert.equal(restored.levels.pair, 2);
    assert.equal(restored.levels.straightFlush, 2);
    assert.equal(restored.deck[0].enhancement, 'bonus');
    assert.deepEqual(errors, []);
    console.log('Chrome: v1 browser save migrated, planet pack purchased, and progress survived reload.');
  } finally {
    socket?.close();
    chrome.kill();
    await closed;
    await rm(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  }
}

try {
  compose('config', '--quiet');
  console.log(compose('build'));
  console.log(compose('up', '-d', '--wait', '--wait-timeout', '75'));
  await verifyHttp();
  seedPreviousConfig();
  await verifyRanked();
  await verifyBrowser();
} catch (error) {
  try { console.error(compose('ps', '-a'), compose('logs', '--no-color')); } catch { /* Docker may be unavailable. */ }
  throw error;
} finally {
  // Only remove the randomly named verification project and its temporary volume.
  try { compose('down', '--volumes'); } catch { /* Preserve the original verification error. */ }
}
