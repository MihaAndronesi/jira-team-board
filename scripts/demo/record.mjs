/* Regenerates the images in docs/examples by driving the real extension on a fake Jira board.
 *
 *   npm run demo                  all scenarios
 *   npm run demo -- setup-team    only the named scenarios
 *   npm run demo:headed           with visible browser windows
 *
 * Every step checks its result, and files are written only if all scenarios succeed. */
import { createHash } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { chromium } from 'playwright';
import gifenc from 'gifenc';
import { PNG } from 'pngjs';

const { GIFEncoder, quantize } = gifenc;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = await realpath(path.join(HERE, '../..'));
const OUT = path.join(ROOT, 'docs/examples');

// Must match the sizes in stage.html
const STAGE = { width: 1200, height: 760 };
const BOARD = { x: 0, y: 44, width: 1200, height: 668 };
const POPUP = { x: 468, y: 48, width: 720, height: 640 };

const ME = 'Nicolae Matei';
const TEAM = [
  'Ana-Maria Mihai', 'Anca Bâlc', 'Andrei Ille', 'Bianca Constantinescu', 'Bianca Crăciun',
  'Crina Berinde', 'Denisa Biriș', 'Mihaela Andronesi', 'Nicolae Matei', 'Viorel Culea'
];
const OTHERS = ['Ben Novak', 'Priya Shah', 'Tom Becker'];
const boardUrl = id => `https://demo.atlassian.net/jira/software/c/projects/DEMO/boards/${id}`;
const board = (id, name, members) => ({ name, enabled: true, members, removed: [], url: boardUrl(id) });

const sleep = ms => new Promise(res => setTimeout(res, ms));

async function until(what, check) {
  const end = Date.now() + 8000;
  while (Date.now() < end) {
    if (await check()) return;
    await sleep(50);
  }
  throw new Error(`Timed out waiting for: ${what}`);
}

/* ---------- browser ---------- */

// Chrome derives the id of an unpacked extension from its path: SHA-256, hex digits mapped to a-p.
const extensionId = dir => createHash('sha256').update(dir).digest('hex').slice(0, 32)
  .replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));

async function serve(route) {
  const url = new URL(route.request().url());
  const isJira = url.hostname === 'demo.atlassian.net';
  if (isJira && url.pathname === '/rest/api/3/myself') return route.fulfill({ json: { displayName: ME, accountId: 'user-4' } });
  if (isJira && url.pathname.includes('/boards/')) return route.fulfill({ path: path.join(HERE, 'board.html') });
  // Update check: answer with the local manifest, so the popup never shows "Update".
  if (url.hostname === 'raw.githubusercontent.com') {
    return route.fulfill({ path: path.join(ROOT, 'manifest.json'), headers: { 'access-control-allow-origin': '*' } });
  }
  return route.abort();
}

/* ---------- recorder ---------- */

function commonColors(rgba, max) {
  const counts = new Map();
  for (let i = 0; i < rgba.length; i += 4) {
    const c = rgba[i] << 16 | rgba[i + 1] << 8 | rgba[i + 2];
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, max).map(([c]) => [c >> 16, c >> 8 & 255, c & 255]);
}

// gifenc's applyPalette() treats similar colors as equal, which turns white into light gray.
function paletteMapper(palette) {
  const cache = new Map();
  const nearest = (r, g, b) => {
    let best = 0, min = Infinity;
    palette.forEach(([pr, pg, pb], i) => {
      const d = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
      if (d < min) { min = d; best = i; }
    });
    return best;
  };
  return rgba => {
    const out = new Uint8Array(rgba.length / 4);
    for (let i = 0; i < out.length; i++) {
      const [r, g, b] = [rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]];
      const key = r << 16 | g << 8 | b;
      if (!cache.has(key)) cache.set(key, nearest(r, g, b));
      out[i] = cache.get(key);
    }
    return out;
  };
}

class Recorder {
  frames = [];
  cursor = { x: 640, y: 420 };
  text = '';
  popup = null;

  static async start(headed) {
    const r = new Recorder();
    r.context = await chromium.launchPersistentContext('', {
      channel: 'chromium',
      headless: !headed,
      viewport: { width: BOARD.width, height: BOARD.height },
      locale: 'en-US',
      // The resolver rule keeps everything offline, even requests that bypass serve().
      // The rendering flags keep antialiasing the same between runs, so unchanged GIFs give no git diff.
      args: ['--host-resolver-rules=MAP * ~NOTFOUND',
        '--disable-gpu', '--disable-lcd-text', '--disable-partial-raster', '--num-raster-threads=1', '--force-color-profile=srgb',
        `--disable-extensions-except=${ROOT}`, `--load-extension=${ROOT}`]
    });
    await r.context.route(/^https?:/, serve);
    // The popup runs in its own tab here, so tell it that the active tab is the board.
    await r.context.addInitScript(() => {
      if (location.protocol !== 'chrome-extension:') return;
      const query = chrome.tabs.query.bind(chrome.tabs);
      chrome.tabs.query = () => query({ url: 'https://demo.atlassian.net/*' });
    });
    r.stage = await r.context.newPage();
    await r.stage.setViewportSize(STAGE);
    await r.stage.goto(pathToFileURL(path.join(HERE, 'stage.html')).href);
    return r;
  }

  async openBoard(id, saved) {
    if (saved) {
      const page = await this.newPopupPage();
      await page.evaluate(boards => chrome.storage.sync.set({ boards }), saved);
      await page.close();
    }
    this.board = await this.context.newPage();
    await this.board.goto(boardUrl(id));
  }

  async newPopupPage() {
    const page = await this.context.newPage();
    await page.setViewportSize({ width: POPUP.width, height: POPUP.height });
    await page.goto(`chrome-extension://${extensionId(ROOT)}/popup.html`);
    return page;
  }

  /** Names shown in the Standup list, top to bottom. */
  visibleNames() {
    return this.board.locator('.participant').evaluateAll(els => els
      .filter(el => el.offsetParent)
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)
      .map(el => el.querySelector('button').getAttribute('aria-label')));
  }

  expectNames(names) {
    return until(`Standup list = ${names.join(', ')}`, async () => isDeepStrictEqual(await this.visibleNames(), names));
  }

  async frame(delay, ring = false) {
    await this.stage.evaluate(({ cursor, text, ring }) => {
      const $ = id => document.getElementById(id);
      $('cursor').style.transform = `translate(${cursor.x}px, ${cursor.y}px)`;
      $('caption').textContent = text;
      $('ring').hidden = !ring;
      $('ring').style.left = cursor.x + 'px';
      $('ring').style.top = cursor.y + 'px';
    }, { cursor: this.cursor, text: this.text, ring });
    this.frames.push({ png: await this.stage.screenshot(), delay });
  }

  /** Takes new screenshots of the board and popup, then shows them for `delay` ms. */
  async show(text, delay = 1500) {
    this.text = text;
    const shot = async (page, clip) => 'data:image/png;base64,' + (await page.screenshot({ animations: 'disabled', clip })).toString('base64');
    const popupHeight = this.popup && Math.ceil((await this.popup.locator('body').boundingBox()).height);
    const popup = this.popup && await shot(this.popup, { x: 0, y: 0, width: POPUP.width, height: popupHeight });
    await this.stage.evaluate(async ({ board, popup, url }) => {
      const $ = id => document.getElementById(id);
      $('url').textContent = url;
      $('board').src = board;
      $('popup').hidden = !popup;
      $('icon').classList.toggle('open', !!popup);
      if (popup) $('popup').src = popup;
      await Promise.all([$('board').decode(), popup && $('popup').decode()]);
    }, { board: await shot(this.board), popup, url: this.board.url() });
    await this.frame(delay);
  }

  async moveTo(x, y) {
    const from = this.cursor, steps = 7;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, ease = t * t * (3 - 2 * t);
      this.cursor = { x: Math.round(from.x + (x - from.x) * ease), y: Math.round(from.y + (y - from.y) * ease) };
      await this.frame(50);
    }
    await this.frame(250, true);
  }

  async click(locator) {
    const area = locator.page() === this.popup ? POPUP : BOARD;
    const box = await locator.boundingBox();
    await this.moveTo(area.x + box.x + box.width / 2, area.y + box.y + box.height / 2);
    await locator.click();
  }

  async openPopup() {
    await this.moveTo(1170, 24);   // the extension icon in stage.html
    this.popup = await this.newPopupPage();
    await until('popup shows the logged-in user\'s boards', () => this.popup.locator('.tab.active').count());
  }

  async closePopup() {
    await this.popup.close();
    this.popup = null;
  }

  async save() {
    await this.click(this.popup.locator('#save'));
    await until('saved', async () => (await this.popup.locator('#status').textContent()).startsWith('Saved'));
  }

  gif() {
    const images = this.frames.map(f => PNG.sync.read(f.png));
    // One palette for the whole GIF, taken from evenly spread frames; the last slot means "unchanged pixel".
    const sample = images.filter((_, i) => i % Math.ceil(images.length / 8) === 0 || i === images.length - 1);
    const pixels = Buffer.concat(sample.map(i => i.data));
    // Keep the most common colors exact (white stays white); quantize only the rest.
    const exact = commonColors(pixels, 64);
    const palette = [...exact, ...quantize(pixels, 255 - exact.length)];
    const toIndexes = paletteMapper(palette);
    const same = palette.length;
    const { width, height } = STAGE;
    const gif = GIFEncoder();
    let prev = null;
    images.forEach((image, n) => {
      const next = toIndexes(image.data);
      const delay = this.frames[n].delay;
      if (prev) gif.writeFrame(next.map((c, i) => (c === prev[i] ? same : c)), width, height, { delay, transparent: true, transparentIndex: same, dispose: 1 });
      else gif.writeFrame(next, width, height, { palette: [...palette, [0, 0, 0]], delay, dispose: 1 });
      prev = next;
    });
    gif.finish();
    return Buffer.from(gif.bytes());
  }
}

/* ---------- scenarios: each returns { file name: contents }, empty if it only checks ---------- */

const standupPanel = r => r.board.locator('.standup').screenshot();

const scenarios = {
  async 'setup-team'(r) {
    await r.openBoard(102);
    const before = await standupPanel(r);
    await r.show('The Standup list mixes your team with everyone else', 2000);

    await r.openPopup();
    await r.show('Open the extension on your board');
    await r.click(r.popup.locator('#fromBoard'));
    await until('all participants imported', async () => await r.popup.locator('#membersField .tag').count() === TEAM.length + OTHERS.length);
    await r.show('Import the Standup participants');

    for (const name of OTHERS) {
      await r.click(r.popup.locator('#membersField .tag', { hasText: name }).locator('button'));
      await until(`${name} in Hidden users`, () => r.popup.locator('#removedField .tag', { hasText: name }).count());
      await r.show('Click × to hide people who are not in your team', 600);
    }

    await r.save();
    await r.expectNames(TEAM);
    await r.show('Save: the list is updated immediately');
    await r.closePopup();
    await r.show('Only your team, in alphabetical order', 3000);
    return { 'setup-team.gif': r.gif(), 'standup-before.png': before };
  },

  async 'hide-and-restore'(r) {
    await r.openBoard(102, { 102: board(102, 'Tyke', TEAM) });
    const everyone = [...TEAM, 'Tom Becker', 'Ben Novak', 'Priya Shah'];
    await r.expectNames(everyone);
    await until('3 "not in team" badges', async () => await r.board.locator('.jtb-extra-badge:visible').count() === 3);
    const after = await standupPanel(r);
    await r.show('Team members first, everyone else last', 2000);

    const ben = r.board.locator('.participant', { hasText: 'Ben Novak' });
    await r.click(ben.locator('.jtb-remove-btn'));
    await r.expectNames(everyone.filter(n => n !== 'Ben Novak'));
    await r.show('Remove hides a person only in your browser', 2000);

    await r.click(r.board.locator('.jtb-restore-bar button'));
    await r.expectNames(everyone);
    await r.show('Show again brings them back', 3000);
    return { 'hide-and-restore.gif': r.gif(), 'standup-after.png': after };
  },

  async 'multiple-boards'(r) {
    await r.openBoard(101, {
      101: board(101, 'Phoenix Board', OTHERS),
      102: { ...board(102, 'Tyke', TEAM), removed: OTHERS },
      103: board(103, 'Orion Board', ['Ines Marin', 'Karl Weber'])
    });
    await until('board organized', async () => (await r.visibleNames())[0] === 'Ben Novak');
    await r.show('Each board has its own team');

    await r.openPopup();
    await until('own team first', async () => (await r.popup.locator('.tab').first().textContent()).startsWith('★Tyke'));
    await r.show('★ is your team, the green dot is the open board', 2200);
    await r.click(r.popup.locator('.tab', { hasText: 'Tyke' }));
    await r.show('Click a tab to edit that team');
    const popup = await r.popup.locator('body').screenshot({ animations: 'disabled' });

    await r.click(r.popup.locator('#sortMembers'));
    await until('Z → A', async () => await r.popup.locator('#sortMembers').textContent() === 'Z → A');
    await r.show('Change the sort order');
    await r.save();
    await r.show('Save');

    const opened = r.context.waitForEvent('page');
    await r.click(r.popup.locator('#openBoard'));
    r.board = await opened;
    await until('Tyke board opened in a new tab', () => r.board.url() === boardUrl(102));
    // A tab created by the extension starts loading before serve() is attached, so load it again.
    await r.board.goto(boardUrl(102));
    await r.board.setViewportSize({ width: BOARD.width, height: BOARD.height });
    await r.closePopup();
    await r.expectNames([...TEAM].reverse());
    await r.show('Open another board directly from the popup', 3000);
    return { 'multiple-boards.gif': r.gif(), 'popup.png': popup };
  },

  async regressions(r) {
    await r.openBoard(102);
    const jiraOrder = await r.visibleNames();
    const marks = r.board.locator('.jtb-extra-badge, .jtb-remove-btn, .jtb-restore-bar');
    const popup = await r.newPopupPage();
    const save = (members, enabled = true) => popup.evaluate(boards => chrome.storage.sync.set({ boards }),
      { 102: { ...board(102, 'Tyke', members), enabled } });

    await save(TEAM);
    await until('the hidden users bar', () => r.board.locator('.jtb-restore-bar').count());
    await sleep(600);   // let the 250 ms debounce settle
    const changes = await r.board.evaluate(() => new Promise(res => {
      let n = 0;
      new MutationObserver(list => { n += list.length; }).observe(document.body, { childList: true, subtree: true });
      setTimeout(() => res(n), 1000);
    }));
    if (changes) throw new Error(`content.js keeps changing an idle page (${changes} changes in 1 s)`);
    await until('3 people marked "not in team"', async () => await r.board.locator('.jtb-extra-badge').count() === 3);
    await save([...TEAM, 'Ben Novak']);
    await until('no badge on a person added to the team', async () => await r.board.locator('.jtb-extra-badge').count() === 2);
    await save(TEAM, false);
    await r.expectNames(jiraOrder);
    await until('a disabled board has no marks', async () => await marks.count() === 0);
    await save(TEAM);
    await until('enabling the board marks people again', async () => await r.board.locator('.jtb-extra-badge').count() === 3);

    await popup.reload();
    await until('popup loaded', () => popup.locator('.tag').count());
    await until('no link to the board that is already open', () => popup.locator('#openBoard').isHidden());
    await until('× is inside its tag, even for long names', () => popup.locator('.tag').evaluateAll(tags => tags.every(t =>
      t.querySelector('button').getBoundingClientRect().right <= t.getBoundingClientRect().right)));
    return {};
  }
};

/* ---------- main ---------- */

const args = process.argv.slice(2);
const headed = args.includes('--headed');
const wanted = args.filter(a => a !== '--headed');
const unknown = wanted.filter(n => !Object.hasOwn(scenarios, n));
if (unknown.length) {
  console.error(`Unknown scenario: ${unknown.join(', ')}. Available: ${Object.keys(scenarios).join(', ')}`);
  process.exit(1);
}

async function run(name) {
  const recorder = await Recorder.start(headed);
  try {
    return await scenarios[name](recorder);
  } catch (e) {
    throw new Error(`${name}: ${e.message}`);
  } finally {
    await recorder.context.close();
  }
}

const results = await Promise.allSettled((wanted.length ? wanted : Object.keys(scenarios)).map(run));
const failed = results.filter(r => r.status === 'rejected');
if (failed.length) {
  failed.forEach(r => console.error(`✗ ${r.reason.message}`));
  console.error('No images were changed.');
  process.exit(1);
}
await mkdir(OUT, { recursive: true });
for (const [file, data] of results.flatMap(r => Object.entries(r.value))) {
  await writeFile(path.join(OUT, file), data);
  console.log(`✓ docs/examples/${file} (${Math.round(data.length / 1024)} KB)`);
}
