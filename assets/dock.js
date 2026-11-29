(() => {
  const byId = id => document.getElementById(id);
  const refInput = byId('ref-input');
  const bookInput = byId('book-input');
  const bookList = byId('autocomplete-list');
  const chapterSelect = byId('chapter-sel');
  const verseSelect = byId('verse-sel');
  const chapterRow = byId('cv-row');
  const translation = byId('translation');
  const language = byId('language');
  const translationOptions = [...translation.options];
  const workArea = byId('dock-work-area');
  const preview = byId('preview-reference');
  const editor = byId('verse-text');
  const smallerEditorText = byId('editor-size-down');
  const largerEditorText = byId('editor-size-up');
  const minEditorTextSize = 11;
  const maxEditorTextSize = 29;
  const credit = byId('translation-credit');
  const autoShow = byId('auto-show-cb');
  const show = byId('btn-show');
  const hide = byId('btn-hide');
  const clear = byId('btn-clear');
  const lookup = byId('btn-lookup');
  const previous = byId('btn-prev');
  const next = byId('btn-next');
  const random = byId('btn-random');
  const randomMenu = byId('random-menu');
  const searchInput = byId('search-input');
  const searchButton = byId('btn-search');
  const searchStatus = byId('search-status');
  const resultsList = byId('search-results');
  const searchToggle = byId('scripture-search-toggle');
  const searchBody = byId('scripture-search-body');
  const searchDelay = 350;
  const statusBar = byId('status-bar');
  const statusLabel = byId('status-label');
  const statusDot = byId('status-dot');
  const italic = byId('btn-italic');
  const opacity = byId('opacity-slider');
  const showCard = byId('show-card-checkbox');
  const bgMode = byId('bg-mode-toggle');
  const bgImageInput = byId('bg-image-input');
  const bgImageName = byId('bg-image-name');
  const colors = { bg: byId('color-bg'), text: byId('color-text'), ref: byId('color-ref') };
  const display = {
    theme: byId('theme'), position: byId('position'), fontSize: byId('font-size'),
    animation: byId('animation'), font: byId('font-sel'),
  };

  let settings = BibleApp.loadSettings();
  let passage = null;
  let displayed = null;
  let selectedBook = null;
  let bookOptions = [];
  let activeBookOption = -1;
  let verseLoad;
  let verseSource;
  let bookLoad;
  let chapterLoad;
  let searchLoad;
  let searchTimer;
  let selectingImage = 0;
  let styleTimer;

  const edition = () => BibleApp.translateCode(translation.value);
  const connection = OverlayConnection.dock(({ connected, pending, action, layout }) => {
    const label = !connected ? 'Overlay disconnected'
      : pending ? 'Waiting for overlay'
      : layout === 'overflow' ? 'Verse does not fit'
      : layout === 'small' ? 'Showing · small text'
      : action === 'show' ? 'Overlay showing'
      : action === 'hide' ? 'Overlay hidden' : 'Overlay ready';
    if (statusLabel.textContent !== label) statusLabel.textContent = label;
    statusDot.classList.toggle('live', connected && !pending && action === 'show' && layout !== 'overflow');
    statusDot.classList.toggle('pending', connected && pending);
    statusDot.classList.toggle('disconnected', !connected || layout === 'overflow');
  });

  function status(message, type = '') {
    statusBar.textContent = message;
    statusBar.className = type ? `is-${type}` : '';
  }

  function saveSettings() {
    if (!BibleApp.saveSettings(settings)) {
      status('Settings could not be saved. Changes apply to this session.', 'error');
    }
  }

  function setEditorTextSize(size) {
    settings.editorFontSize = Math.min(maxEditorTextSize, Math.max(minEditorTextSize, size));
    editor.style.fontSize = `${settings.editorFontSize}px`;
    smallerEditorText.disabled = settings.editorFontSize === minEditorTextSize;
    largerEditorText.disabled = settings.editorFontSize === maxEditorTextSize;
    resizeVerseEditor();
  }

  function resizeVerseEditor() {
    const scrollTop = workArea.scrollTop;
    editor.style.height = '0px';
    const borderHeight = editor.offsetHeight - editor.clientHeight;
    editor.style.height = (editor.scrollHeight + borderHeight) + 'px';
    workArea.scrollTop = scrollTop;
  }

  function filterTranslations(code) {
    const current = translationOptions.find(option => option.value === code);
    if (current) language.value = current.dataset.language;
    const options = translationOptions.filter(option => option.dataset.language === language.value);
    translation.replaceChildren(...options);
    translation.value = current?.value || options[0].value;
  }

  function syncCredit() {
    credit.value = settings.credits?.[edition()] || '';
    byId('credit-label').textContent = `${edition()} translation credit`;
  }

  function applyDisplaySettings() {
    const defaults = BibleApp.DEFAULTS;
    for (const [key, control] of Object.entries(display)) {
      control.value = settings[key];
      if (!control.value) control.value = settings[key] = defaults[key];
    }
    opacity.value = settings.opacity;
    byId('opacity-value').textContent = opacity.value + '%';
    italic.classList.toggle('active', settings.italic === true);
    italic.setAttribute('aria-pressed', String(settings.italic === true));
    showCard.checked = settings.showCard === true;
    for (const [key, control] of Object.entries(colors)) control.value = settings.customColors[key];
    const custom = display.theme.value === 'custom';
    byId('custom-colors-section').classList.toggle('visible', custom);
    byId('bg-mode-section').classList.toggle('visible', custom);
    byId('bg-image-section').hidden = !custom || settings.bgMode !== 'image';
    bgMode.querySelectorAll('button').forEach(button => {
      const active = button.dataset.mode === settings.bgMode;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function appearance() {
    const custom = display.theme.value === 'custom';
    return {
      theme: display.theme.value, position: display.position.value, fontSize: display.fontSize.value,
      animation: display.animation.value, font: display.font.value, opacity: Number(opacity.value),
      italic: settings.italic === true, showCard: custom ? showCard.checked : true,
      bgMode: custom && settings.bgMode === 'image' ? 'image' : 'color',
      bgImage: custom && settings.bgMode === 'image' && BibleApp.isBackgroundImage(settings.bgImage)
        ? settings.bgImage : null,
      customColors: Object.fromEntries(Object.entries(colors).map(([key, input]) => [key, input.value])),
    };
  }

  function draftState() {
    const text = editor.value.trim();
    const reference = refInput.value.trim();
    if (!text || text.length > BibleApp.MAX_TEXT_LENGTH) return null;
    if (passage && reference !== passage.reference && text === passage.text) return null;
    const attribution = draftPassage()?.edition;
    return {
      action: 'show', text,
      reference: attribution ? `${reference} — ${attribution}` : reference,
      credit: settings.credits?.[attribution || edition()] || '',
    };
  }

  function draftPassage() {
    return passage?.reference === refInput.value.trim() ? passage : null;
  }

  function refreshControls() {
    const draft = draftState();
    show.disabled = !draft;
    preview.textContent = draft?.reference || '';
    const nav = displayed?.passage || draftPassage();
    previous.disabled = next.disabled = !nav;
  }

  function sendDraft() {
    const draft = draftState();
    if (!draft || !connection.publish({ ...draft, appearance: appearance() })) return;
    displayed = { state: draft, passage: draftPassage() };
    refreshControls();
  }

  function resendAppearance() {
    if (displayed) connection.publish({ ...displayed.state, appearance: appearance() });
  }

  function cancelVerseLoad() {
    verseLoad?.abort();
    verseLoad = null;
    verseSource?.classList.remove('loading');
    verseSource = null;
  }

  async function loadVerse(source, loader, { focusEditor = false, showWhenLive = false } = {}) {
    cancelVerseLoad();
    const operation = verseLoad = new AbortController();
    verseSource = source;
    source.classList.add('loading');
    status('Loading passage…', 'loading');
    try {
      const result = await loader(operation.signal);
      if (operation.signal.aborted) return;
      passage = result;
      refInput.value = result.reference;
      editor.value = result.text;
      resizeVerseEditor();
      refreshControls();
      status(`Loaded ${preview.textContent}.`, 'success');
      if (showWhenLive || autoShow.checked) sendDraft();
      if (result.edition === edition()) void syncPassagePicker(result);
      if (focusEditor) editor.focus();
    } catch (error) {
      if (!operation.signal.aborted) status(error.message, 'error');
    } finally {
      if (verseLoad === operation) cancelVerseLoad();
    }
  }

  function lookupReference(input = refInput.value.trim() || pickedReference()) {
    const currentEdition = edition();
    closeBooks();
    if (!input) {
      status('Choose a verse or enter its reference.', 'error');
      refInput.focus();
      return;
    }
    void loadVerse(lookup, signal => BibleApp.lookup(currentEdition, input, signal));
  }

  function pickedReference() {
    if (!selectedBook || chapterRow.classList.contains('hidden') || verseSelect.disabled || !verseSelect.value) return '';
    return BibleApp.formatReference(selectedBook, Number(chapterSelect.value), Number(verseSelect.value));
  }

  function setChapterOptions(book) {
    chapterSelect.replaceChildren(...Array.from({ length: book.chapters }, (_, index) => new Option(index + 1)));
  }

  function bindNumberPicker(control, label, select) {
    const digitPause = 650;
    let digits = '';
    let previousValue;
    let firstOption;
    let timer;

    const hasNumber = value => Array.from(control.options).some(option => option.value === value && !option.disabled);

    function reset(restore = false) {
      clearTimeout(timer);
      if (restore && digits && control.options[0] === firstOption) control.value = previousValue;
      digits = '';
    }

    function commit() {
      const value = String(Number(digits));
      if (control.disabled || control.options[0] !== firstOption) {
        reset();
      } else if (hasNumber(value)) {
        reset();
        control.value = value;
        void select();
      } else {
        reset(true);
        status(`${label} ${value} is unavailable for this selection.`, 'error');
      }
    }

    function previewNumber() {
      clearTimeout(timer);
      const value = String(Number(digits));
      if (hasNumber(value)) control.value = value;
      timer = setTimeout(commit, digitPause);
    }

    control.addEventListener('blur', () => reset(true));
    control.addEventListener('change', () => {
      reset();
      void select();
    });
    control.addEventListener('keydown', event => {
      if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (/^\d$/.test(event.key)) {
        event.preventDefault();
        if (event.repeat) return;
        if (!digits || control.options[0] !== firstOption) {
          digits = '';
          previousValue = control.value;
          firstOption = control.options[0];
        }
        digits += event.key;
        previewNumber();
      } else if (digits && event.key === 'Enter') {
        event.preventDefault();
        commit();
      } else if (digits && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        reset(true);
      } else if (digits && event.key === 'Backspace') {
        event.preventDefault();
        if (digits.length === 1) reset(true);
        else {
          digits = digits.slice(0, -1);
          previewNumber();
        }
      } else if (digits && ['ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', ' '].includes(event.key)) {
        reset(true);
      }
    });
  }

  async function populateVerses(preferred, quiet = false) {
    chapterLoad?.abort();
    const operation = chapterLoad = new AbortController();
    const book = selectedBook;
    const chapter = Number(chapterSelect.value);
    const currentEdition = edition();
    verseSelect.replaceChildren(new Option('Loading…', ''));
    verseSelect.disabled = true;
    try {
      const verses = await BibleApp.getChapter(currentEdition, book, chapter, operation.signal);
      if (operation.signal.aborted) return;
      verseSelect.replaceChildren(new Option('Choose verse', ''),
        ...[...verses.keys()].map(number => new Option(number)));
      verseSelect.disabled = false;
      if (preferred !== undefined && verses.has(preferred)) verseSelect.value = preferred;
      return true;
    } catch (error) {
      if (operation.signal.aborted) return;
      verseSelect.replaceChildren(new Option('Unavailable', ''));
      if (!quiet) status(error.message, 'error');
    }
  }

  function selectBook(book, preferredChapter, preferredVerse, quiet = false) {
    selectedBook = book;
    bookInput.value = book.name;
    document.querySelectorAll('.btn-book').forEach(button =>
      button.classList.toggle('active', button.dataset.book === book.name));
    setChapterOptions(book);
    if (preferredChapter) chapterSelect.value = preferredChapter;
    chapterRow.classList.remove('hidden');
    return populateVerses(preferredVerse, quiet);
  }

  function syncPassagePicker(result) {
    bookLoad?.abort();
    return selectBook(result.book, result.chapter, result.verse, true);
  }

  function closeBooks() {
    bookList.replaceChildren();
    bookList.classList.add('hidden');
    bookInput.setAttribute('aria-expanded', 'false');
    bookInput.removeAttribute('aria-activedescendant');
    bookOptions = [];
    activeBookOption = -1;
  }

  function chooseBook(book) {
    cancelVerseLoad();
    closeBooks();
    void selectBook(book);
    chapterSelect.focus();
  }

  async function showBooks() {
    bookLoad?.abort();
    const operation = bookLoad = new AbortController();
    const query = BibleApp.normalizeBook(bookInput.value);
    closeBooks();
    try {
      const books = await BibleApp.getBooks(edition(), operation.signal);
      if (operation.signal.aborted || document.activeElement !== bookInput) return;
      bookOptions = books.filter(book => book.aliases.some(alias => alias.includes(query)));
      bookOptions.forEach((book, index) => {
        const item = document.createElement('li');
        item.id = `book-option-${index}`;
        item.className = 'autocomplete-item';
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', 'false');
        item.textContent = book.name === book.localName ? book.name : `${book.name} · ${book.localName}`;
        item.addEventListener('mousedown', event => event.preventDefault());
        item.addEventListener('click', () => chooseBook(book));
        bookList.append(item);
      });
      bookList.classList.toggle('hidden', !bookOptions.length);
      bookInput.setAttribute('aria-expanded', String(bookOptions.length > 0));
    } catch (error) {
      if (!operation.signal.aborted) status(error.message, 'error');
    }
  }

  function resetSearch() {
    clearTimeout(searchTimer);
    searchTimer = null;
    searchLoad?.abort();
    searchLoad = null;
    resultsList.replaceChildren();
    searchStatus.textContent = '';
    searchButton.classList.remove('loading');
  }

  function scheduleSearch() {
    resetSearch();
    const query = searchInput.value.trim();
    if (!query || searchBody.hidden) return;
    if (query.length < 2) {
      searchStatus.textContent = 'Enter at least two characters.';
      return;
    }
    searchTimer = setTimeout(searchScripture, searchDelay);
  }

  async function searchScripture() {
    resetSearch();
    const query = searchInput.value.trim();
    if (query.length < 2) {
      searchStatus.textContent = 'Enter at least two characters.';
      return;
    }
    const operation = searchLoad = new AbortController();
    const currentEdition = edition();
    searchStatus.textContent = 'Searching…';
    searchButton.classList.add('loading');
    try {
      const { results, total } = await BibleApp.search(currentEdition, query, operation.signal);
      if (operation.signal.aborted) return;
      searchStatus.textContent = results.length ? `Showing ${results.length} of ${total} results.` : 'No matching verses.';
      for (const result of results) {
        const item = document.createElement('li');
        const button = document.createElement('button');
        const label = document.createElement('span');
        const excerpt = document.createElement('span');
        button.type = 'button';
        button.className = 'search-result-item';
        label.className = 'search-result-ref';
        label.textContent = result.reference;
        excerpt.className = 'search-result-text';
        excerpt.dir = 'auto';
        excerpt.textContent = result.text.length > 120 ? result.text.slice(0, 120) + '…' : result.text;
        button.append(label, excerpt);
        button.addEventListener('click', () => {
          setSearchOpen(false);
          void loadVerse(searchButton, () => result, { focusEditor: true });
        });
        item.append(button);
        resultsList.append(item);
      }
    } catch (error) {
      if (!operation.signal.aborted) searchStatus.textContent = error.message;
    } finally {
      if (searchLoad === operation) {
        searchLoad = null;
        searchButton.classList.remove('loading');
      }
    }
  }

  function setSearchOpen(open, persist = true) {
    searchToggle.setAttribute('aria-expanded', String(open));
    searchBody.hidden = !open;
    scheduleSearch();
    if (persist) {
      settings.searchOpen = open;
      saveSettings();
    }
  }

  function changeEdition(code) {
    cancelVerseLoad();
    bookLoad?.abort();
    chapterLoad?.abort();
    closeBooks();
    filterTranslations(code);
    scheduleSearch();
    syncCredit();
    settings.translation = translation.value;
    status('');
    saveSettings();
    if (selectedBook) {
      const currentBook = selectedBook.name;
      const currentChapter = Number(chapterSelect.value);
      const operation = bookLoad = new AbortController();
      chapterRow.classList.add('hidden');
      BibleApp.getBooks(edition(), operation.signal).then(books => {
        if (operation.signal.aborted) return;
        const book = BibleApp.findBook(books, currentBook);
        if (book) void selectBook(book, Math.min(currentChapter, book.chapters));
        else selectedBook = null;
      }).catch(error => {
        if (!operation.signal.aborted) status(error.message, 'error');
      });
    }
  }

  function closeRandomMenu() {
    randomMenu.classList.add('hidden');
    random.setAttribute('aria-expanded', 'false');
  }

  function updateStyle(key, value, debounce = false) {
    settings[key] = value;
    clearTimeout(styleTimer);
    const apply = () => {
      saveSettings();
      resendAppearance();
    };
    if (debounce) styleTimer = setTimeout(apply, 120);
    else apply();
  }

  display.font.replaceChildren(...BibleApp.CHURCH_FONTS.map(font => new Option(font.label, font.value)));
  filterTranslations(translationOptions.some(option => option.value === settings.translation) ? settings.translation : 'kjv');
  autoShow.checked = settings.autoShow === true;
  if (BibleApp.isBackgroundImage(settings.bgImage)) bgImageName.textContent = 'Saved image';
  applyDisplaySettings();
  setEditorTextSize(Number.isInteger(settings.editorFontSize) ? settings.editorFontSize : 19);
  syncCredit();
  setSearchOpen(settings.searchOpen === true, false);
  refreshControls();

  window.addEventListener('resize', resizeVerseEditor);
  if (typeof ResizeObserver === 'function') {
    let editorWidth = editor.clientWidth;
    new ResizeObserver(() => {
      if (editor.clientWidth === editorWidth) return;
      editorWidth = editor.clientWidth;
      resizeVerseEditor();
    }).observe(editor);
  }

  translation.addEventListener('change', () => changeEdition(translation.value));
  language.addEventListener('change', () => changeEdition());
  autoShow.addEventListener('change', () => {
    settings.autoShow = autoShow.checked;
    saveSettings();
  });
  credit.addEventListener('change', () => {
    const currentEdition = edition();
    settings.credits = { ...settings.credits, [currentEdition]: credit.value.trim() };
    saveSettings();
  });

  for (const button of document.querySelectorAll('.btn-book')) {
    button.addEventListener('click', async () => {
      bookLoad?.abort();
      chapterLoad?.abort();
      cancelVerseLoad();
      closeBooks();
      const operation = bookLoad = new AbortController();
      status('Loading chapters…', 'loading');
      try {
        const books = await BibleApp.getBooks(edition(), operation.signal);
        if (operation.signal.aborted) return;
        const book = BibleApp.findBook(books, button.dataset.book);
        if (book) {
          status('');
          chooseBook(book);
        } else status('That book is unavailable in this edition.', 'error');
      } catch (error) {
        if (!operation.signal.aborted) status(error.message, 'error');
      }
    });
  }

  bookInput.addEventListener('input', showBooks);
  bookInput.addEventListener('focus', showBooks);
  bookInput.addEventListener('blur', closeBooks);
  bookInput.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      bookLoad?.abort();
      closeBooks();
    } else if (event.key === 'Enter' && activeBookOption >= 0) {
      event.preventDefault();
      chooseBook(bookOptions[activeBookOption]);
    } else if (bookOptions.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const direction = event.key === 'ArrowDown' ? 1 : -1;
      activeBookOption = Math.max(0, Math.min(bookOptions.length - 1, activeBookOption + direction));
      [...bookList.children].forEach((item, index) => {
        const active = index === activeBookOption;
        item.classList.toggle('active', active);
        item.setAttribute('aria-selected', String(active));
        if (active) {
          bookInput.setAttribute('aria-activedescendant', item.id);
          item.scrollIntoView({ block: 'nearest' });
        }
      });
    }
  });

  bindNumberPicker(chapterSelect, 'Chapter', async () => {
    cancelVerseLoad();
    if (await populateVerses() && document.activeElement === chapterSelect) verseSelect.focus();
  });
  bindNumberPicker(verseSelect, 'Verse', () => {
    const reference = pickedReference();
    if (reference) lookupReference(reference);
  });
  refInput.addEventListener('input', () => {
    cancelVerseLoad();
    if (statusBar.classList.contains('is-loading')) status('');
    refreshControls();
  });
  refInput.addEventListener('keydown', event => { if (event.key === 'Enter') lookupReference(); });
  lookup.addEventListener('click', () => lookupReference());
  searchInput.addEventListener('compositionstart', resetSearch);
  searchInput.addEventListener('compositionend', scheduleSearch);
  searchInput.addEventListener('input', event => {
    if (!event.isComposing) scheduleSearch();
  });
  searchInput.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) void searchScripture();
  });
  searchButton.addEventListener('click', searchScripture);
  searchToggle.addEventListener('click', () => {
    const open = searchBody.hidden;
    setSearchOpen(open);
    if (open) searchInput.focus();
  });

  random.addEventListener('click', event => {
    event.stopPropagation();
    const open = !randomMenu.classList.toggle('hidden');
    random.setAttribute('aria-expanded', String(open));
    if (open) randomMenu.querySelector('button').focus();
  });
  randomMenu.addEventListener('click', event => {
    const item = event.target.closest('[data-cat]');
    if (!item) return;
    const currentEdition = edition();
    closeRandomMenu();
    random.focus();
    void loadVerse(random, signal => BibleApp.randomPassage(currentEdition, item.dataset.cat, signal));
  });
  document.addEventListener('click', closeRandomMenu);

  function step(delta) {
    const livePassage = displayed?.passage;
    const target = livePassage || draftPassage();
    if (!target) return;
    void loadVerse(delta < 0 ? previous : next, signal => BibleApp.step(target, delta, signal), {
      showWhenLive: Boolean(livePassage),
    });
  }
  previous.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  smallerEditorText.addEventListener('click', () => {
    setEditorTextSize(settings.editorFontSize - 2);
    saveSettings();
  });
  largerEditorText.addEventListener('click', () => {
    setEditorTextSize(settings.editorFontSize + 2);
    saveSettings();
  });
  editor.addEventListener('input', () => {
    cancelVerseLoad();
    resizeVerseEditor();
    if (statusBar.classList.contains('is-loading')) status('');
    refreshControls();
  });
  editor.addEventListener('keydown', event => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      show.click();
    }
  });
  show.addEventListener('click', () => {
    cancelVerseLoad();
    if (statusBar.classList.contains('is-loading')) status('');
    sendDraft();
  });
  hide.addEventListener('click', () => {
    cancelVerseLoad();
    displayed = null;
    connection.publish({ action: 'hide' });
    status('Hide sent to the overlay.');
    refreshControls();
  });
  clear.addEventListener('click', () => {
    cancelVerseLoad();
    bookLoad?.abort();
    chapterLoad?.abort();
    resetSearch();
    closeBooks();
    displayed = passage = selectedBook = null;
    editor.value = refInput.value = bookInput.value = preview.textContent = '';
    resizeVerseEditor();
    chapterRow.classList.add('hidden');
    document.querySelectorAll('.btn-book.active').forEach(button => button.classList.remove('active'));
    connection.publish({ action: 'clear' });
    status('Draft cleared.');
    refreshControls();
  });

  for (const [key, element] of Object.entries(display)) {
    element.addEventListener('change', () => {
      settings[key] = element.value;
      if (key === 'theme') applyDisplaySettings();
      updateStyle(key, element.value);
    });
  }
  opacity.addEventListener('input', () => {
    byId('opacity-value').textContent = opacity.value + '%';
    updateStyle('opacity', Number(opacity.value), true);
  });
  italic.addEventListener('click', () => {
    const pressed = settings.italic !== true;
    italic.classList.toggle('active', pressed);
    italic.setAttribute('aria-pressed', String(pressed));
    updateStyle('italic', pressed);
  });
  Object.values(colors).forEach(input => input.addEventListener('input', () => updateStyle('customColors',
    Object.fromEntries(Object.entries(colors).map(([key, element]) => [key, element.value])), true)));
  showCard.addEventListener('change', () => updateStyle('showCard', showCard.checked));
  bgMode.addEventListener('click', event => {
    const button = event.target.closest('[data-mode]');
    if (!button) return;
    settings.bgMode = button.dataset.mode;
    applyDisplaySettings();
    updateStyle('bgMode', settings.bgMode);
  });
  bgImageInput.addEventListener('change', () => {
    const ticket = ++selectingImage;
    const file = bgImageInput.files[0];
    if (!file) return;
    bgImageInput.value = '';
    if (file.size > 20 * 1024 * 1024) {
      status('Choose an image under 20 MB.', 'error');
      return;
    }
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      if (ticket !== selectingImage) return;
      const ratio = Math.min(1, 1920 / image.width, 1080 / image.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.width * ratio));
      canvas.height = Math.max(1, Math.round(image.height * ratio));
      try {
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.8);
        if (!BibleApp.isBackgroundImage(data)) throw new Error('Image is too large after compression.');
        bgImageName.textContent = file.name;
        updateStyle('bgImage', data);
      } catch {
        status('Could not prepare this image. Try a smaller image.', 'error');
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      if (ticket === selectingImage) status('Could not load this image.', 'error');
    };
    image.src = url;
  });
  byId('bg-image-clear').addEventListener('click', () => {
    selectingImage += 1;
    bgImageName.textContent = 'No image selected';
    updateStyle('bgImage', null);
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !randomMenu.classList.contains('hidden')) {
      closeRandomMenu();
      random.focus();
    } else if (event.key === 'Escape' && bookList.classList.contains('hidden') && event.target !== bookInput) {
      hide.click();
    } else if (!['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'A', 'SUMMARY'].includes(event.target.tagName)
        && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault();
      step(event.key === 'ArrowRight' ? 1 : -1);
    }
  });
})();
