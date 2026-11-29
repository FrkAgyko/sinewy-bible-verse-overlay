(() => {
  const bg = document.getElementById('bg-layer');
  const container = document.getElementById('verse-container');
  const inner = document.getElementById('verse-inner');
  const artwork = document.getElementById('verse-artwork');
  const wrap = document.getElementById('verse-text-wrap');
  const text = document.getElementById('overlay-text');
  const reference = document.getElementById('overlay-reference');
  const credit = document.getElementById('overlay-credit');
  const loadedFonts = new Set();
  const maxSizes = { sm: 36, md: 48, lg: 60, xl: 72 };
  const themeColors = { gold: '#080810', white: '#ffffff', dark: '#0a0e14' };
  let animation;
  let preferredSize = 48;
  let reportSize;
  let frame = 0;
  let layoutStatus = null;

  function fit() {
    const style = getComputedStyle(inner);
    const verticalPadding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const allowHeight = () => inner.clientHeight - verticalPadding + 1;
    let min = 1, max = preferredSize;
    while (min < max) {
      const size = Math.ceil((min + max) / 2);
      text.style.fontSize = size + 'px';
      if (wrap.getBoundingClientRect().height <= allowHeight()) min = size;
      else max = size - 1;
    }
    text.style.fontSize = min + 'px';
    const overflow = wrap.getBoundingClientRect().height > allowHeight();
    container.style.visibility = bg.style.visibility = overflow ? 'hidden' : '';
    return overflow ? 'overflow' : min < 24 ? 'small' : null;
  }

  function fitOnLayoutChange() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      if (container.hidden) return;
      const status = fit();
      if (status !== layoutStatus) {
        layoutStatus = status;
        reportSize?.(status);
      }
    });
  }

  function useFont(fontName) {
    if (!loadedFonts.has(fontName)) {
      loadedFonts.add(fontName);
      if (BibleApp.CHURCH_FONTS.find(font => font.value === fontName)?.google) {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family='
          + encodeURIComponent(fontName) + ':wght@400;600&display=swap';
        link.addEventListener('load', fitOnLayoutChange);
        document.head.append(link);
      }
    }
    inner.style.fontFamily = `"${fontName}", Georgia, serif`;
  }

  function applyAppearance(appearance) {
    const { theme, opacity, fontSize, position, bgImage, bgMode, customColors, showCard } = appearance;
    const custom = theme === 'custom';
    const sacredLight = theme === 'sacred-light';
    const image = custom && bgMode === 'image' ? bgImage : null;
    const card = !sacredLight && showCard;
    container.className = `theme-${theme} pos-${position} fs-${fontSize}${card ? '' : ' no-card'}`;
    artwork.hidden = !sacredLight || opacity === 0;
    artwork.style.opacity = opacity / 100;
    bg.hidden = !image || opacity === 0;
    const background = image ? `url("${image}")` : '';
    if (bg.dataset.image !== background) {
      bg.style.backgroundImage = background;
      bg.dataset.image = background;
    }
    bg.style.opacity = opacity / 100;

    const cardColor = custom ? customColors.bg : themeColors[theme];
    const alpha = Math.round((image ? 0.65 : opacity / 100) * 255).toString(16).padStart(2, '0');
    inner.style.backgroundColor = card ? cardColor + alpha : 'transparent';
    inner.style.setProperty('--accent-color', custom ? customColors.ref : '');
    text.style.color = custom ? customColors.text : '';
    reference.style.color = custom ? customColors.ref : '';
    credit.style.color = reference.style.color;
    text.style.fontStyle = appearance.italic ? 'italic' : '';
    useFont(appearance.font);
  }

  function render(state, onSize) {
    if (state.action !== 'show') {
      animation?.cancel();
      container.hidden = bg.hidden = artwork.hidden = true;
      text.textContent = reference.textContent = credit.textContent = '';
      bg.style.backgroundImage = bg.dataset.image = '';
      reportSize = null;
      return null;
    }
    const changed = container.hidden || text.textContent !== state.text || reference.textContent !== state.reference;
    text.textContent = state.text;
    reference.textContent = state.reference;
    reference.hidden = !state.reference;
    credit.textContent = state.credit;
    credit.hidden = !state.credit;
    applyAppearance(state.appearance);
    container.hidden = false;
    preferredSize = maxSizes[state.appearance.fontSize];
    layoutStatus = fit();
    reportSize = onSize;
    if (changed || state.appearance.animation === 'none') animation?.cancel();
    if (changed && state.appearance.animation !== 'none'
        && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const slide = state.appearance.animation === 'slide';
      const direction = state.appearance.position === 'top' ? -1 : 1;
      animation = wrap.animate([
        { opacity: 0, transform: slide ? `translateY(${direction * 22}px)` : 'none' },
        { opacity: 1, transform: 'none' },
      ], { duration: 250, easing: 'ease-out' });
    }
    return layoutStatus;
  }

  window.addEventListener('resize', fitOnLayoutChange);
  document.fonts?.addEventListener('loadingdone', fitOnLayoutChange);
  OverlayConnection.overlay(render);
})();
