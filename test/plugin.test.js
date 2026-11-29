const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const { JSDOM } = require('jsdom');

const files = Object.fromEntries(
  ['app', 'connection', 'dock', 'overlay'].map(name => [name, fs.readFileSync(`assets/${name}.js`, 'utf8')]),
);
const html = {
  dock: fs.readFileSync('index.html', 'utf8'),
  overlay: fs.readFileSync('overlay.html', 'utf8'),
};
const clone = value => JSON.parse(JSON.stringify(value));
const flush = () => new Promise(resolve => setImmediate(resolve));
const pathOf = url => new URL(url).pathname;
const ok = data => ({ ok: true, status: 200, json: async () => clone(data) });
const rows = (...numbers) => numbers.map(verse => ({ verse, text: `Fixture verse ${verse}.` }));
const books = [
  { bookid: 19, name: 'Psalms', chapters: 150 },
  { bookid: 29, name: 'Joël', chapters: 4 },
  { bookid: 43, name: 'John', chapters: 21 },
  { bookid: 44, name: 'Acts', chapters: 28 },
  { bookid: 46, name: '1 Corinthians', chapters: 16 },
  { bookid: 50, name: 'Philippians', chapters: 4 },
  { bookid: 58, name: 'Hebrews', chapters: 13 },
];

function fixtures(url) {
  const path = pathOf(url);
  if (path.startsWith('/get-books/')) return ok(books);
  if (path.startsWith('/v2/find/')) return ok({ total: 1, results: [
    { book: 43, chapter: 3, verse: 16, text: 'A &amp; B. <sup>note</sup><br>Second line.' },
  ] });
  if (path.endsWith('/43/2/')) return ok(rows(1, 23, 25));
  if (path.endsWith('/43/3/')) return ok(rows(1, 16, 17, 19, 36));
  if (path.endsWith('/43/4/')) return ok(rows(1, 52, 54));
  if (path.endsWith('/58/13/')) return ok(rows(1, 2, 17, 18));
  if (path.endsWith('/19/119/')) return ok(rows(1, 2, 8, 80, 81));
  return ok(rows(1, 2, 3, 20));
}

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function world(t, { fetch = fixtures, mode = 'broadcast', saved = {}, failure, canvasHeight = 360 } = {}) {
  const channels = new Set();
  const pages = new Set();
  const values = new Map();
  const sent = [];
  const clocks = [];
  let timestamp = 1800000000000;
  const key = 'obs-bible-verse:Users/Test/Bible Verse/:settings';
  values.set(key, JSON.stringify(saved));

  function open(role, folder = 'Bible%20Verse') {
    const filename = role === 'dock' ? 'index.html' : 'overlay.html';
    const dom = new JSDOM(html[role], {
      url: `http://absolute//Users/Test/${folder}/${filename}`,
      runScripts: 'outside-only',
      pretendToBeVisual: true,
    });
    const win = dom.window;
    const byId = id => win.document.getElementById(id);
    pages.add(win);
    t.after(() => {
      pages.delete(win);
      for (const channel of channels) if (channel.win === win) channels.delete(channel);
      win.close();
    });
    win.Date.now = () => timestamp;
    win.setInterval = fn => { clocks.push({ fn, win }); };
    win.fetch = async (url, options) => fetch(url, options);
    win.matchMedia = () => ({ matches: false });
    win.HTMLElement.prototype.animate = () => ({ cancel() {} });
    win.HTMLElement.prototype.scrollIntoView = () => {};
    Object.defineProperty(win, 'localStorage', { value: {
      getItem: key => values.get(key) ?? null,
      setItem: (key, value) => {
        if (failure?.(key, value)) throw new win.DOMException('Storage is full', 'QuotaExceededError');
        values.set(key, value);
        if (mode === 'storage') {
          for (const page of pages) if (page !== win) {
            queueMicrotask(() => page.dispatchEvent(new page.StorageEvent('storage', { key, newValue: value })));
          }
        }
      },
      removeItem: key => values.delete(key),
    } });
    if (mode === 'broadcast') {
      win.BroadcastChannel = class {
        constructor(name) {
          this.name = name;
          this.win = win;
          channels.add(this);
        }
        addEventListener(type, listener) { this.receive = listener; }
        postMessage(message) {
          sent.push({ win, channel: this.name, message: clone(message) });
          for (const channel of channels) if (channel !== this && channel.name === this.name) {
            queueMicrotask(() => channel.receive({ data: clone(message) }));
          }
        }
      };
    }
    if (role === 'overlay') {
      const inner = byId('verse-inner');
      const wrap = byId('verse-text-wrap');
      inner.style.padding = '0px';
      Object.defineProperty(inner, 'clientHeight', { value: canvasHeight });
      wrap.getBoundingClientRect = () => ({
        height: 60 + parseInt(byId('overlay-text').style.fontSize || '36', 10)
          * Math.ceil(byId('overlay-text').textContent.length / 80),
      });
    }
    win.eval(files.app + '\nwindow.app = BibleApp;\n' + files.connection + '\n' + files[role]);
    return {
      win, byId,
      click: id => byId(id).click(),
      type(id, text, event = 'input') {
        const input = byId(id);
        input.value = text;
        input.dispatchEvent(new win.Event(event, { bubbles: true }));
      },
      setAuto(checked) {
        const control = byId('auto-show-cb');
        control.checked = checked;
        control.dispatchEvent(new win.Event('change', { bubbles: true }));
      },
      close() {
        pages.delete(win);
        for (const channel of channels) if (channel.win === win) channels.delete(channel);
      },
    };
  }
  return {
    open, sent, key, values,
    tick(ms) {
      timestamp += ms;
      for (const clock of clocks) if (pages.has(clock.win)) clock.fn();
    },
    inject(page, message) {
      for (const channel of channels) if (channel.win === page.win) channel.receive({ data: clone(message) });
    },
  };
}

const visible = overlay => !overlay.byId('verse-container').hidden;
const liveText = overlay => overlay.byId('overlay-text').textContent;
const reference = overlay => overlay.byId('overlay-reference').textContent;

for (const mode of ['broadcast', 'storage']) {
  test(`pairs, confirms and restores the overlay over ${mode}; dock reset clears it`, async t => {
    const app = world(t, { mode });
    const dock = app.open('dock');
    const overlay = app.open('overlay');
    await flush();
    assert.equal(dock.byId('status-label').textContent, 'Overlay ready');
    dock.type('verse-text', 'Manual draft');
    dock.click('btn-show');
    await flush();
    assert.equal(liveText(overlay), 'Manual draft');
    assert.equal(dock.byId('status-label').textContent, 'Overlay showing');

    overlay.close();
    const reloadedOverlay = app.open('overlay');
    await flush();
    assert.equal(liveText(reloadedOverlay), 'Manual draft');

    dock.close();
    app.tick(5);
    const reloadedDock = app.open('dock');
    await flush();
    assert.equal(visible(reloadedOverlay), false);
    assert.equal(reloadedDock.byId('status-label').textContent, 'Overlay ready');
  });
}

test('separate installations do not receive each other’s messages, and offline state is honest', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const other = app.open('overlay', 'Different%20Install');
  assert.equal(dock.win.app.installationKey('/C:/Users/A%20B/index.html'), dock.win.app.installationKey('/c:/Users/A B/overlay.html'));
  dock.type('verse-text', 'Only for this installation');
  dock.click('btn-show');
  await flush();
  assert.equal(visible(other), false);
  assert.equal(dock.byId('status-label').textContent, 'Overlay disconnected');
  const attached = app.open('overlay');
  await flush();
  assert.equal(visible(attached), true);
  attached.close();
  app.tick(10000);
  assert.equal(dock.byId('status-label').textContent, 'Overlay disconnected');
});

test('overlay ignores duplicate or stale commands, and Hide then Show displays the latest verse', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  await flush();
  dock.type('verse-text', 'First verse');
  dock.click('btn-show');
  await flush();
  const oldShow = app.sent.findLast(entry => entry.message.state?.action === 'show').message;
  dock.click('btn-hide');
  await flush();
  app.inject(overlay, oldShow);
  assert.equal(visible(overlay), false);
  dock.type('verse-text', 'The latest verse');
  dock.click('btn-show');
  await flush();
  assert.equal(liveText(overlay), 'The latest verse');
  app.inject(overlay, { ...oldShow, revision: 999, state: { ...oldShow.state, text: 1234 } });
  assert.equal(liveText(overlay), 'The latest verse');
});

test('Auto Show preference saves; lookup, Random, and style changes respect the current live snapshot', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  await flush();
  assert.equal(dock.byId('auto-show-cb').checked, false);
  dock.setAuto(true);
  dock.setAuto(false);
  assert.equal(JSON.parse(app.values.get(app.key)).autoShow, false);
  dock.type('verse-text', 'On air');
  dock.click('btn-show');
  dock.type('ref-input', 'John 3:16');
  dock.click('btn-lookup');
  await flush();
  assert.equal(dock.byId('verse-text').value, 'Fixture verse 16.');
  dock.type('theme', 'white', 'change');
  await flush();
  assert.equal(liveText(overlay), 'On air');
  assert.match(overlay.byId('verse-container').className, /theme-white/);
  dock.click('btn-random');
  dock.win.document.querySelector('[data-cat=gospels]').click();
  await flush();
  assert.equal(liveText(overlay), 'On air');
  dock.type('verse-text', '');
  dock.click('btn-hide');
  await flush();
  assert.equal(visible(overlay), false);
});

test('Previous and Next follow the live Scripture with Auto Show off and stage a draft after Hide', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  await flush();

  dock.type('ref-input', 'John 3:16');
  dock.click('btn-lookup');
  await flush();
  dock.click('btn-show');
  await flush();
  assert.equal(reference(overlay), 'John 3:16 — KJV');

  dock.type('ref-input', 'John 4:52');
  dock.click('btn-lookup');
  await flush();
  assert.equal(reference(overlay), 'John 3:16 — KJV');

  dock.click('btn-next');
  await flush();
  assert.equal(reference(overlay), 'John 3:17 — KJV');
  dock.click('btn-prev');
  await flush();
  assert.equal(reference(overlay), 'John 3:16 — KJV');

  dock.click('btn-hide');
  dock.click('btn-next');
  await flush();
  assert.equal(visible(overlay), false);
  assert.equal(dock.byId('ref-input').value, 'John 3:17');
});

test('Hide cancels live Next when it is waiting for a new chapter', async t => {
  const chapter = deferred();
  const app = world(t, { fetch(url) {
    return pathOf(url).endsWith('/43/4/') ? chapter.promise : fixtures(url);
  } });
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('ref-input', 'John 3:36');
  dock.click('btn-lookup');
  await flush();
  dock.click('btn-show');
  await flush();
  assert.equal(reference(overlay), 'John 3:36 — KJV');

  dock.click('btn-next');
  await flush();
  assert.match(dock.byId('status-bar').textContent, /Loading passage/);
  dock.click('btn-hide');
  chapter.resolve(ok(rows(1, 52, 54)));
  await flush();
  assert.equal(visible(overlay), false);
  assert.equal(dock.byId('ref-input').value, 'John 3:36');
});

test('latest lookup wins and Clear and Hide invalidate in-flight Auto Show', async t => {
  const calls = [];
  const app = world(t, { fetch(url) {
    if (pathOf(url).startsWith('/get-books/')) return fixtures(url);
    const reply = deferred();
    calls.push(reply);
    return reply.promise;
  } });
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.setAuto(true);
  const lookup = async input => {
    dock.type('ref-input', input);
    dock.click('btn-lookup');
    await flush();
  };
  await lookup('John 3:16');
  await lookup('John 4:17');
  calls[1].resolve(ok(rows(17)));
  await flush();
  calls[0].resolve(ok(rows(16)));
  await flush();
  assert.equal(reference(overlay), 'John 4:17 — KJV');

  await lookup('John 5:16');
  dock.click('btn-clear');
  calls[2].resolve(ok(rows(16)));
  await flush();
  assert.equal(visible(overlay), false);
  assert.equal(dock.byId('verse-text').value, '');

  await lookup('John 6:16');
  dock.click('btn-hide');
  calls[3].resolve(ok(rows(16)));
  await flush();
  assert.equal(visible(overlay), false);
});

test('new manual text uses the new citation and saved credit, not the last fetched reference', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('ref-input', 'John 3:16');
  dock.click('btn-lookup');
  await flush();
  dock.type('ref-input', 'John 3:17');
  assert.equal(dock.byId('btn-show').disabled, true);
  dock.type('verse-text', 'Manually entered text');
  dock.type('translation-credit', 'Publisher credit', 'change');
  dock.click('btn-show');
  await flush();
  assert.equal(reference(overlay), 'John 3:17');
  assert.equal(overlay.byId('overlay-credit').textContent, 'Publisher credit');
});

test('aliases, localized names and edition chapter bounds work and ranges use a single chapter fetch', async t => {
  const requests = [];
  const app = world(t, { fetch(url) { requests.push(pathOf(url)); return fixtures(url); } });
  const { win } = app.open('dock');
  assert.equal((await win.app.lookup('KJV', 'Ps 23:1–3')).reference, 'Psalms 23:1-3');
  assert.equal(requests.filter(url => url === '/get-text/KJV/19/23/').length, 1);
  assert.equal((await win.app.lookup('KJV', '1 Cor 13:1')).book.id, 46);
  assert.equal((await win.app.lookup('KJV', 'Phil 1:1')).book.id, 50);
  assert.equal((await win.app.lookup('NBS', 'Joël 4:20')).chapter, 4);
  await assert.rejects(win.app.lookup('KJV', 'John 3:17-16'), /ascending/);
  await assert.rejects(win.app.lookup('NBS', 'Joël 5:1'), /4 chapter/);
});

test('navigation follows real verse numbers, crosses chapter boundaries, and surfaces rate limits', async t => {
  const app = world(t, { fetch(url) {
    if (pathOf(url) === '/get-text/NBS/43/4/') return { ok: false, status: 429 };
    return fixtures(url);
  } });
  const { win } = app.open('dock');
  const start = await win.app.lookup('KJV', 'John 3:1');
  assert.equal((await win.app.step(start, -1)).reference, 'John 2:25');
  const range = await win.app.lookup('KJV', 'John 3:16-17');
  assert.equal((await win.app.step(range, 1)).reference, 'John 3:19');
  const final = await win.app.lookup('NBS', 'John 3:36');
  await assert.rejects(win.app.step(final, 1), /rate limiting/);
});

test('random selection uses all verse numbers and picker preserves sparse numbers', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const rolls = [0.1, 0.16, 0.999];
  dock.win.Math.random = () => rolls.shift();
  assert.equal((await dock.win.app.randomPassage('KJV', 'gospels')).reference, 'John 4:54');
  dock.type('ref-input', 'John 3:16');
  dock.click('btn-lookup');
  await flush();
  assert.deepEqual([...dock.byId('verse-sel').options].map(option => option.value), ['', '1', '16', '17', '19', '36']);
});

test('search uses the bounded endpoint, displays plain text and provides keyboard-native results', async t => {
  const requests = [];
  const app = world(t, { fetch(url) { requests.push(url); return fixtures(url); } });
  const dock = app.open('dock');
  const toggle = dock.byId('scripture-search-toggle');
  toggle.click();
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(dock.win.document.activeElement, dock.byId('search-input'));
  dock.type('search-input', 'Fixture');
  dock.click('btn-search');
  await flush();
  const result = dock.byId('search-results').querySelector('button');
  assert.ok(result);
  assert.equal(result.querySelector('.search-result-text').textContent, 'A & B. Second line.');
  assert.equal(dock.byId('search-status').textContent, 'Showing 1 of 1 results.');
  assert.ok(requests.some(url => url.includes('/v2/find/KJV?') && url.includes('limit=25')));
  result.click();
  await flush();
  assert.equal(dock.byId('verse-text').value, 'A & B. Second line.');
  assert.equal(dock.win.document.activeElement, dock.byId('verse-text'));
});

test('typing searches only the latest query and ignores a stale reply', async t => {
  const requests = [];
  const reply = deferred();
  const waitForSearch = () => new Promise(resolve => setTimeout(resolve, 400));
  const app = world(t, { fetch(url, { signal }) {
    const parsed = new URL(url);
    if (!parsed.pathname.startsWith('/v2/find/')) return fixtures(url);
    const query = parsed.searchParams.get('search');
    requests.push({ query, signal });
    if (query === 'Jesus wept') return reply.promise;
    return ok({ total: 1, results: [{ book: 43, chapter: 3, verse: 16, text: query }] });
  } });
  const dock = app.open('dock');
  dock.click('scripture-search-toggle');
  dock.type('search-input', 'J');
  assert.match(dock.byId('search-status').textContent, /at least two/);
  await waitForSearch();
  assert.equal(requests.length, 0);

  dock.type('search-input', 'Je');
  dock.type('search-input', 'Jesus');
  dock.type('search-input', 'Jesus wept');
  assert.equal(requests.length, 0);
  await waitForSearch();
  assert.deepEqual(requests.map(request => request.query), ['Jesus wept']);

  dock.type('search-input', 'Jesus said');
  assert.equal(requests[0].signal.aborted, true);
  await waitForSearch();
  assert.deepEqual(requests.map(request => request.query), ['Jesus wept', 'Jesus said']);
  reply.resolve(ok({ total: 1, results: [{ book: 43, chapter: 3, verse: 16, text: 'Stale result' }] }));
  await flush();
  const results = dock.byId('search-results');
  assert.equal(results.querySelector('.search-result-text').textContent, 'Jesus said');
  assert.equal(results.children.length, 1);

  dock.type('search-input', '');
  assert.equal(results.children.length, 0);
  assert.equal(dock.byId('search-status').textContent, '');
});

test('collapsing search cancels the typing timer and reopening uses the selected edition', async t => {
  const editions = [];
  const waitForSearch = () => new Promise(resolve => setTimeout(resolve, 400));
  const app = world(t, { fetch(url) {
    if (pathOf(url).startsWith('/v2/find/')) editions.push(pathOf(url).split('/').at(-1));
    return fixtures(url);
  } });
  const dock = app.open('dock');
  dock.click('scripture-search-toggle');
  dock.type('search-input', 'Jesus wept');
  dock.click('scripture-search-toggle');
  await waitForSearch();
  assert.deepEqual(editions, []);

  dock.click('scripture-search-toggle');
  dock.type('translation', 'esv', 'change');
  await waitForSearch();
  assert.deepEqual(editions, ['ESV']);
  assert.equal(dock.byId('search-results').children.length, 1);
});

test('chapter picker never invents verse numbers when a chapter request fails', async t => {
  const app = world(t, { fetch(url) {
    if (pathOf(url).startsWith('/get-text/')) return { ok: false, status: 503 };
    return fixtures(url);
  } });
  const dock = app.open('dock');
  dock.win.document.querySelector('[data-book=John]').click();
  await flush();
  assert.equal(dock.byId('verse-sel').disabled, true);
  assert.equal(dock.byId('verse-sel').options.length, 1);
  assert.match(dock.byId('status-bar').textContent, /503/);
});

test('selecting Hebrews 13:17 loads the editor and enables Show with Auto Show off', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.win.document.querySelector('[data-book=Hebrews]').click();
  await flush();
  dock.type('chapter-sel', '13', 'change');
  await flush();
  dock.type('verse-sel', '17', 'change');
  await flush();

  assert.equal(dock.byId('ref-input').value, 'Hebrews 13:17');
  assert.equal(dock.byId('verse-text').value, 'Fixture verse 17.');
  assert.equal(dock.byId('btn-show').disabled, false);
  assert.equal(visible(overlay), false);
  dock.click('btn-show');
  await flush();
  assert.equal(reference(overlay), 'Hebrews 13:17 — KJV');

  dock.setAuto(true);
  dock.type('verse-sel', '18', 'change');
  await flush();
  assert.equal(reference(overlay), 'Hebrews 13:18 — KJV');
});

test('Lookup with a blank Quick reference uses the selected book, chapter, and verse', async t => {
  const app = world(t);
  const dock = app.open('dock');
  dock.win.document.querySelector('[data-book=Hebrews]').click();
  await flush();
  dock.type('chapter-sel', '13', 'change');
  await flush();
  dock.byId('verse-sel').value = '17';
  assert.equal(dock.byId('ref-input').value, '');
  dock.click('btn-lookup');
  await flush();
  assert.equal(dock.byId('verse-text').value, 'Fixture verse 17.');
  assert.equal(dock.byId('btn-show').disabled, false);
});

function pressKeys(dock, ...keys) {
  for (const key of keys) {
    dock.win.document.activeElement.dispatchEvent(new dock.win.KeyboardEvent('keydown', {
      key, bubbles: true, cancelable: true,
    }));
  }
}

test('book selection focuses Chapter, and typing 13 then 2 loads the selected verse', async t => {
  const app = world(t);
  const dock = app.open('dock');
  dock.win.document.querySelector('[data-book=Hebrews]').click();
  await flush();
  const chapter = dock.byId('chapter-sel');
  const verse = dock.byId('verse-sel');
  assert.equal(dock.win.document.activeElement, chapter);

  pressKeys(dock, '1', '3', 'Enter');
  await flush();
  assert.equal(chapter.value, '13');
  assert.equal(dock.win.document.activeElement, verse);

  pressKeys(dock, '8', '0', 'Enter');
  assert.match(dock.byId('status-bar').textContent, /Verse 80 is unavailable/);
  assert.equal(verse.value, '');
  pressKeys(dock, '2');
  await new Promise(resolve => setTimeout(resolve, 700));
  assert.equal(dock.byId('ref-input').value, 'Hebrews 13:2');
  assert.equal(dock.byId('verse-text').value, 'Fixture verse 2.');
  assert.equal(dock.byId('btn-show').disabled, false);
});

test('multidigit entry picks chapter 18 or 119 and publishes verse 80 only after confirmation', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.win.document.querySelector('[data-book=Psalms]').click();
  await flush();
  const chapter = dock.byId('chapter-sel');
  const verse = dock.byId('verse-sel');
  pressKeys(dock, '1', '8', 'Enter');
  await flush();
  assert.equal(chapter.value, '18');
  assert.equal(dock.win.document.activeElement, verse);

  chapter.focus();
  pressKeys(dock, '1', '1', '9');
  await new Promise(resolve => setTimeout(resolve, 700));
  assert.equal(chapter.value, '119');
  assert.equal(dock.win.document.activeElement, verse);

  dock.setAuto(true);
  pressKeys(dock, '8');
  await flush();
  assert.equal(visible(overlay), false);
  pressKeys(dock, '0', 'Enter');
  await flush();
  assert.equal(reference(overlay), 'Psalms 119:80 — KJV');
});

test('the request timeout remains active while the response body is being read', async t => {
  const app = world(t, { fetch(url, { signal }) {
    return {
      ok: true, status: 200,
      json: () => new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))),
    };
  } });
  const { win } = app.open('dock');
  const setTimer = win.setTimeout;
  win.setTimeout = fn => setTimer.call(win, fn, 10);
  await assert.rejects(win.app.getBooks('KJV'), /too long/);
});

test('language and translation persist together and detect the correct Luther edition', t => {
  const app = world(t, { saved: { translation: 'frlsg' } });
  const dock = app.open('dock');
  assert.equal(dock.byId('language').value, 'french');
  assert.equal(dock.byId('translation').value, 'frlsg');
  dock.type('language', 'german', 'change');
  assert.equal(JSON.parse(app.values.get(app.key)).translation, 'elb');
  assert.match(dock.byId('translation').querySelector('[value=lut]').textContent, /1912/);
});

test('the dock shows its version in the footer and starts with Display Settings collapsed', t => {
  const app = world(t, { saved: { theme: 'white' } });
  const dock = app.open('dock');
  const settings = dock.byId('display-settings');
  const summary = settings.querySelector('summary');
  const footer = dock.win.document.querySelector('footer');

  assert.match(footer.querySelector('.dock-version').textContent.trim(), /^v\d+\.\d+\.\d+$/);
  assert.equal(footer.previousElementSibling, dock.byId('status-bar'));
  assert.equal(settings.open, false);
  summary.click();
  assert.equal(settings.open, true);
  assert.equal(dock.byId('theme').value, 'white');
  dock.type('theme', 'dark', 'change');
  assert.equal(settings.open, true);
  summary.click();
  assert.equal(settings.open, false);
  const reloadedDock = app.open('dock');
  assert.equal(reloadedDock.byId('display-settings').open, false);
  assert.equal(reloadedDock.byId('theme').value, 'dark');
});

test('editor size is saved independently of the live font, and long text grows above the stream controls', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  const editor = dock.byId('verse-text');
  let contentHeight = 86;
  Object.defineProperties(editor, {
    scrollHeight: { get: () => contentHeight },
    clientHeight: { value: 86 },
    offsetHeight: { value: 88 },
  });
  assert.equal(editor.style.fontSize, '19px');
  assert.ok(dock.byId('dock-work-area').contains(editor));
  assert.ok(!dock.byId('dock-work-area').contains(dock.byId('btn-hide')));

  contentHeight = 250;
  dock.type('verse-text', 'Long manual passage '.repeat(26));
  const published = editor.value.trim();
  assert.equal(editor.style.height, '252px');
  dock.click('btn-show');
  await flush();
  const overlayFont = overlay.byId('overlay-text').style.fontSize;
  const publishedCommands = app.sent.length;

  dock.click('editor-size-down');
  assert.equal(editor.style.fontSize, '17px');
  dock.click('editor-size-up');
  dock.click('editor-size-up');
  await flush();
  assert.equal(editor.style.fontSize, '21px');
  assert.equal(liveText(overlay), published);
  assert.equal(overlay.byId('overlay-text').style.fontSize, overlayFont);
  assert.equal(app.sent.length, publishedCommands);
  assert.equal(app.open('dock').byId('verse-text').style.fontSize, '21px');

  contentHeight = 86;
  dock.click('btn-clear');
  assert.equal(editor.style.height, '88px');
});

test('Sacred Light artwork stays inside the verse card and long Arabic text still fits', async t => {
  const app = world(t);
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('theme', 'sacred-light', 'change');
  dock.type('verse-text', 'نص طويل '.repeat(700));
  dock.click('btn-show');
  await flush();
  assert.equal(overlay.byId('overlay-text').dir, 'auto');
  assert.ok(Number.parseInt(overlay.byId('overlay-text').style.fontSize, 10) < 24);
  const artwork = overlay.byId('verse-artwork');
  assert.equal(artwork.parentElement, overlay.byId('verse-inner'));
  assert.equal(artwork.hidden, false);
  assert.equal(artwork.style.opacity, '0.9');
  assert.equal(overlay.byId('bg-layer').hidden, true);
  assert.equal(overlay.byId('bg-layer').style.backgroundImage, '');
  assert.equal(dock.byId('status-label').textContent, 'Showing · small text');
  dock.type('opacity-slider', '0');
  await new Promise(resolve => setTimeout(resolve, 150));
  assert.equal(artwork.hidden, true);
  assert.equal(visible(overlay), true);
  assert.ok(liveText(overlay));
});

test('Custom image fills the canvas, with no artwork left behind when switching themes', async t => {
  const image = 'data:image/jpeg;base64,/9j/2Q==';
  const app = world(t, { saved: { theme: 'custom', bgMode: 'image', bgImage: image } });
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('verse-text', 'Test verse');
  dock.click('btn-show');
  await flush();
  assert.equal(overlay.byId('bg-layer').hidden, false);
  assert.match(overlay.byId('bg-layer').style.backgroundImage, /data:image\/jpeg/);
  assert.equal(overlay.byId('verse-artwork').hidden, true);

  dock.type('theme', 'sacred-light', 'change');
  await flush();
  assert.equal(overlay.byId('bg-layer').hidden, true);
  assert.equal(overlay.byId('verse-artwork').hidden, false);

  dock.type('theme', 'gold', 'change');
  await flush();
  assert.equal(overlay.byId('bg-layer').hidden, true);
  assert.equal(overlay.byId('verse-artwork').hidden, true);
});

test('an older chapter response cannot replace the current chapter’s picker options', async t => {
  const first = deferred();
  const second = deferred();
  const app = world(t, { fetch(url) {
    if (pathOf(url).endsWith('/43/1/')) return first.promise;
    if (pathOf(url).endsWith('/43/2/')) return second.promise;
    return fixtures(url);
  } });
  const dock = app.open('dock');
  dock.win.document.querySelector('[data-book=John]').click();
  await flush();
  dock.type('chapter-sel', '2', 'change');
  second.resolve(ok(rows(1, 7, 25)));
  await flush();
  first.resolve(ok(rows(1, 2, 3)));
  await flush();
  assert.deepEqual([...dock.byId('verse-sel').options].map(option => option.value), ['', '1', '7', '25']);
});

test('storage errors are reported and session settings can still affect the live overlay', async t => {
  const app = world(t, { failure: key => key.endsWith(':settings') });
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('verse-text', 'Live now');
  dock.click('btn-show');
  dock.type('theme', 'white', 'change');
  await flush();
  assert.match(dock.byId('status-bar').textContent, /could not be saved/);
  assert.match(overlay.byId('verse-container').className, /theme-white/);
});

test('a passage that cannot fit is reported and suppressed instead of being clipped', async t => {
  const app = world(t, { canvasHeight: 68 });
  const dock = app.open('dock');
  const overlay = app.open('overlay');
  dock.type('verse-text', 'Reading '.repeat(300));
  dock.click('btn-show');
  await flush();
  assert.equal(dock.byId('status-label').textContent, 'Verse does not fit');
  assert.equal(overlay.byId('verse-container').style.visibility, 'hidden');
  dock.type('verse-text', 'Shorter');
  dock.click('btn-show');
  await flush();
  assert.equal(dock.byId('status-label').textContent, 'Showing · small text');
  assert.equal(overlay.byId('verse-container').style.visibility, '');
});
