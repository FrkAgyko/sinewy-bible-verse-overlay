/**
 * OBS Bible Verse Plugin — Shared Communication Layer
 * Handles BroadcastChannel (OBS 28+) with localStorage polling fallback.
 */

const BibleApp = (() => {
  const API_BASE = 'https://bolls.life';
  const REQUEST_TIMEOUT = 8000;
  const MAX_TEXT_LENGTH = 6000;

  // ── Bible book data: [fullName, abbreviation, chapterCount] ──────────────
  const BIBLE_BOOKS = [
    ['Genesis','Gen',50],['Exodus','Exo',40],['Leviticus','Lev',27],
    ['Numbers','Num',36],['Deuteronomy','Deu',34],['Joshua','Jos',24],
    ['Judges','Jdg',21],['Ruth','Rut',4],['1 Samuel','1Sa',31],
    ['2 Samuel','2Sa',24],['1 Kings','1Ki',22],['2 Kings','2Ki',25],
    ['1 Chronicles','1Ch',29],['2 Chronicles','2Ch',36],['Ezra','Ezr',10],
    ['Nehemiah','Neh',13],['Esther','Est',10],['Job','Job',42],
    ['Psalms','Psa',150],['Proverbs','Pro',31],['Ecclesiastes','Ecc',12],
    ['Song of Solomon','Son',8],['Isaiah','Isa',66],['Jeremiah','Jer',52],
    ['Lamentations','Lam',5],['Ezekiel','Eze',48],['Daniel','Dan',12],
    ['Hosea','Hos',14],['Joel','Joe',3],['Amos','Amo',9],
    ['Obadiah','Oba',1],['Jonah','Jon',4],['Micah','Mic',7],
    ['Nahum','Nah',3],['Habakkuk','Hab',3],['Zephaniah','Zep',3],
    ['Haggai','Hag',2],['Zechariah','Zec',14],['Malachi','Mal',4],
    ['Matthew','Mat',28],['Mark','Mar',16],['Luke','Luk',24],
    ['John','Joh',21],['Acts','Act',28],['Romans','Rom',16],
    ['1 Corinthians','1Co',16],['2 Corinthians','2Co',13],['Galatians','Gal',6],
    ['Ephesians','Eph',6],['Philippians','Phi',4],['Colossians','Col',4],
    ['1 Thessalonians','1Th',5],['2 Thessalonians','2Th',3],['1 Timothy','1Ti',6],
    ['2 Timothy','2Ti',4],['Titus','Tit',3],['Philemon','Phm',1],
    ['Hebrews','Heb',13],['James','Jam',5],['1 Peter','1Pe',5],
    ['2 Peter','2Pe',3],['1 John','1Jo',5],['2 John','2Jo',1],
    ['3 John','3Jo',1],['Jude','Jud',1],['Revelation','Rev',22],
  ];

  // ── Church-appropriate Google Fonts ──────────────────────────────────────
  const CHURCH_FONTS = [
    { label: 'Open Sans (Default)',    value: 'Open Sans',               google: true  },
    { label: 'Atkinson Hyperlegible', value: 'Atkinson Hyperlegible',   google: true  },
    { label: 'Georgia',                value: 'Georgia',                 google: false },
    { label: 'EB Garamond',            value: 'EB Garamond',             google: true  },
    { label: 'Cinzel',                 value: 'Cinzel',                  google: true  },
    { label: 'Playfair Display',       value: 'Playfair Display',        google: true  },
    { label: 'Lora',                   value: 'Lora',                    google: true  },
    { label: 'Cormorant Garamond',     value: 'Cormorant Garamond',      google: true  },
    { label: 'Crimson Text',           value: 'Crimson Text',            google: true  },
  ];

  const DEFAULTS = Object.freeze({
    theme: 'gold',
    position: 'bottom',
    fontSize: 'md',
    animation: 'fade',
    opacity: 90,
    font: 'Open Sans',
    italic: false,
    bgMode: 'color',
    bgImage: null,
    showCard: false,
    autoShow: false,
    customColors: { bg: '#080810', text: '#f0e6c4', ref: '#c9a84c' },
  });

  const ALIASES = {
    ps: 19, psalm: 19, matt: 40, phil: 50, canticles: 22, 'song of songs': 22,
    prov: 20, deut: 5, josh: 6, judg: 7, ezek: 26, obad: 31, zech: 38,
    philem: 57, '1 cor': 46, '2 cor': 47, '1 thess': 52, '2 thess': 53,
    '1 tim': 54, '2 tim': 55, '1 pet': 60, '2 pet': 61,
  };
  const booksCache = new Map();
  const chapterCache = new Map();

  class LookupError extends Error {}

  function normalizeBook(name) {
    return name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
      .replace(/\./g, '').replace(/\s+/g, ' ').replace(/^([1-3])(?=[\p{L}])/u, '$1 ');
  }

  function readReference(input) {
    const match = input.trim().match(/^(.+?)\s+(\d+)\s*:\s*(\d+)(?:\s*[-–—]\s*(\d+))?$/);
    if (!match) throw new LookupError('Enter a reference such as John 3:16 or Ps 23:1–3.');
    const [, name, rawChapter, rawVerse, rawEnd] = match;
    const chapter = Number(rawChapter);
    const verse = Number(rawVerse);
    const end = rawEnd === undefined ? verse : Number(rawEnd);
    if (![chapter, verse, end].every(Number.isSafeInteger) || chapter < 1
        || verse < 0 || end < verse || end > 200) {
      throw new LookupError('Enter a valid chapter and an ascending verse or range.');
    }
    return { name, chapter, verse, end };
  }

  function formatReference(book, chapter, verse, end = verse) {
    return `${book.name} ${chapter}:${verse}${end === verse ? '' : '-' + end}`;
  }

  function findBook(books, name) {
    const key = normalizeBook(name);
    return books.find(book => book.aliases.includes(key));
  }

  async function request(path, signal) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if (signal?.aborted) cancel();
    else signal?.addEventListener('abort', cancel, { once: true });
    const timer = setTimeout(cancel, REQUEST_TIMEOUT);
    try {
      const response = await fetch(API_BASE + path, { signal: controller.signal });
      if (response.status === 429) throw new LookupError('Bolls is rate limiting requests. Wait and try again.');
      if (response.status === 404) throw new LookupError('That passage or edition was unavailable from Bolls.');
      if (!response.ok) throw new LookupError(`Bolls returned HTTP ${response.status}. Try again shortly.`);
      return await response.json();
    } catch (error) {
      if (signal?.aborted || error instanceof LookupError) throw error;
      if (controller.signal.aborted) throw new LookupError('Bolls took too long to respond. Try again or enter text manually.');
      throw new LookupError('Could not read the response from Bolls. Check your connection and try again.');
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }

  function translateCode(value) {
    return ({dra:'DRB', synodal:'SYNOD'})[value] || value.toUpperCase();
  }

  async function getBooks(edition, signal) {
    if (booksCache.has(edition)) return booksCache.get(edition);
    const rows = await request(`/get-books/${edition}/`, signal);
    if (!Array.isArray(rows)) throw new LookupError('Bolls did not return a book list.');
    const books = rows.filter(row => Number.isInteger(row?.bookid) && row.bookid > 0
      && Number.isInteger(row.chapters) && row.chapters > 0 && row.chapters <= 200
      && typeof row.name === 'string' && row.name.length > 0 && row.name.length <= 100)
      .map(row => {
        const standard = BIBLE_BOOKS[row.bookid - 1];
        const aliases = [row.name, ...(standard ? standard.slice(0, 2) : [])];
        for (const [alias, id] of Object.entries(ALIASES)) {
          if (id === row.bookid) aliases.push(alias);
        }
        return {
          id: row.bookid, name: standard?.[0] || row.name, localName: row.name,
          chapters: row.chapters, aliases: aliases.map(normalizeBook),
        };
      }).sort((a, b) => a.id - b.id);
    if (!books.length) throw new LookupError('No books were returned for this edition.');
    booksCache.set(edition, books);
    return books;
  }

  function buildDisplayText(raw) {
    // Parse in a detached template, then read only text. Template nodes are never inserted into the page.
    const template = document.createElement('template');
    template.innerHTML = raw;
    template.content.querySelectorAll('sup, s, script, style, iframe, object, template').forEach(node => {
      // Bolls uses <S> for Strong's numbers. Preserve ordinary struck text.
      if (node.tagName !== 'S' || /^\d+$/.test(node.textContent.trim())) node.remove();
    });
    template.content.querySelectorAll('br, p, div, li').forEach(node => node.after(' '));
    return template.content.textContent.replace(/\s+/g, ' ').trim();
  }

  async function getChapter(edition, book, chapter, signal) {
    if (chapter < 1 || chapter > book.chapters) {
      throw new LookupError(`${book.name} has ${book.chapters} chapter(s) in this edition.`);
    }
    const key = `${edition}/${book.id}/${chapter}`;
    if (chapterCache.has(key)) {
      const verses = chapterCache.get(key);
      chapterCache.delete(key);
      chapterCache.set(key, verses);
      return verses;
    }
    const rows = await request(`/get-text/${key}/`, signal);
    if (!Array.isArray(rows)) throw new LookupError('Bolls did not return a chapter.');
    const verses = new Map();
    for (const row of rows) {
      if (!Number.isInteger(row?.verse) || row.verse < 0 || typeof row.text !== 'string') continue;
      const text = buildDisplayText(row.text);
      if (text) verses.set(row.verse, [verses.get(row.verse), text].filter(Boolean).join(' '));
    }
    if (!verses.size) throw new LookupError('No verses were returned for this chapter.');
    const ordered = new Map([...verses].sort((a, b) => a[0] - b[0]));
    chapterCache.set(key, ordered);
    if (chapterCache.size > 48) chapterCache.delete(chapterCache.keys().next().value);
    return ordered;
  }

  function makePassage(edition, book, chapter, verse, end, verses) {
    const text = [];
    if (!verses.has(verse) || !verses.has(end)) throw new LookupError('That verse is unavailable in this edition.');
    for (const [number, line] of verses) {
      if (number >= verse && number <= end) text.push(line);
    }
    const joined = text.join(' ');
    if (joined.length > MAX_TEXT_LENGTH) throw new LookupError('That passage is too long. Try a shorter range.');
    return { edition, book, chapter, verse, end, text: joined, reference: formatReference(book, chapter, verse, end) };
  }

  async function lookup(edition, input, signal) {
    const { name, chapter, verse, end } = readReference(input);
    const books = await getBooks(edition, signal);
    const book = findBook(books, name);
    if (!book) throw new LookupError(`Book “${name}” is unavailable in this edition.`);
    return makePassage(edition, book, chapter, verse, end, await getChapter(edition, book, chapter, signal));
  }

  async function step(passage, delta, signal) {
    const { edition } = passage;
    let { book, chapter } = passage;
    let verses = await getChapter(edition, book, chapter, signal);
    let numbers = [...verses.keys()];
    let verse = delta > 0 ? numbers.find(n => n > passage.end) : numbers.reverse().find(n => n < passage.verse);
    if (verse === undefined) {
      chapter += delta;
      if (chapter < 1 || chapter > book.chapters) {
        const books = await getBooks(edition, signal);
        book = books[books.findIndex(candidate => candidate.id === book.id) + delta];
        if (!book) throw new LookupError('You have reached the end of navigation in this edition.');
        chapter = delta > 0 ? 1 : book.chapters;
      }
      verses = await getChapter(edition, book, chapter, signal);
      numbers = [...verses.keys()];
      verse = delta > 0 ? numbers[0] : numbers[numbers.length - 1];
    }
    return makePassage(edition, book, chapter, verse, verse, verses);
  }

  async function randomPassage(edition, category, signal) {
    const filters = {
      bible: () => true, ot: b => b.id <= 39 || b.id > 66, nt: b => b.id >= 40 && b.id <= 66,
      gospels: b => b.id >= 40 && b.id <= 43, poetry: b => b.id === 19 || b.id === 20,
    };
    const books = (await getBooks(edition, signal)).filter(filters[category]);
    if (!books.length) throw new LookupError('No books in this category are available in this edition.');
    const roll = size => Math.floor(Math.random() * size);
    const book = books[roll(books.length)];
    const chapter = roll(book.chapters) + 1;
    const verses = await getChapter(edition, book, chapter, signal);
    const numbers = [...verses.keys()];
    const verse = numbers[roll(numbers.length)];
    return makePassage(edition, book, chapter, verse, verse, verses);
  }

  async function search(edition, query, signal) {
    const params = new URLSearchParams({ search: query, match_whole: 'true', limit: '25', page: '1' });
    const data = await request(`/v2/find/${edition}?${params}`, signal);
    if (!Array.isArray(data?.results) || !Number.isInteger(data.total)) {
      throw new LookupError('Bolls did not return usable search results.');
    }
    const books = await getBooks(edition, signal);
    const results = [];
    for (const row of data.results.slice(0, 25)) {
      const book = books.find(candidate => candidate.id === row?.book);
      if (!book || !Number.isInteger(row.chapter) || row.chapter < 1 || row.chapter > book.chapters
          || !Number.isInteger(row.verse) || row.verse < 0 || typeof row.text !== 'string') continue;
      const text = buildDisplayText(row.text);
      if (text && text.length <= MAX_TEXT_LENGTH) results.push(makePassage(edition, book, row.chapter, row.verse, row.verse, new Map([[row.verse, text]])));
    }
    return { results, total: data.total };
  }

  function installationKey(pathname = location.pathname) {
    try { pathname = decodeURIComponent(pathname); } catch {}
    return 'obs-bible-verse:' + pathname.replace(/^\/+/, '').replace(/[^/]*$/, '')
      .replace(/^[A-Z]:/, drive => drive.toLowerCase());
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(installationKey() + ':settings'));
      return { ...DEFAULTS, ...saved, customColors: { ...DEFAULTS.customColors, ...saved?.customColors } };
    } catch {
      return { ...DEFAULTS, customColors: { ...DEFAULTS.customColors } };
    }
  }

  function saveSettings(settings) {
    try {
      localStorage.setItem(installationKey() + ':settings', JSON.stringify(settings));
      return true;
    } catch {
      return false;
    }
  }

  function isBackgroundImage(value) {
    return typeof value === 'string' && value.length <= 2500000
      && /^data:image\/jpeg;base64,[a-z0-9+/]+=*$/i.test(value);
  }

  return {
    CHURCH_FONTS, DEFAULTS, MAX_TEXT_LENGTH, normalizeBook, formatReference, findBook,
    translateCode, getBooks, getChapter, lookup, step, randomPassage, search,
    buildDisplayText, installationKey, isBackgroundImage, loadSettings, saveSettings,
  };
})();
