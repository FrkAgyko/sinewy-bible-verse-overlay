/* The dock owns the live state. The overlay requests a fresh snapshot after a reload. */
const OverlayConnection = (() => {
  const PROBE_INTERVAL = 2000;
  const ACK_TIMEOUT = 9000;
  const THEME = ['gold', 'white', 'dark', 'custom', 'sacred-light'];
  const POSITION = ['top', 'center', 'bottom'];
  const SIZE = ['sm', 'md', 'lg', 'xl'];
  const ANIMATION = ['none', 'fade', 'slide'];

  function validState(state) {
    if (state?.action === 'clear' || state?.action === 'hide') return true;
    if (state?.action !== 'show') return false;
    const { text, reference, credit, appearance } = state;
    return typeof text === 'string' && text.length > 0 && text.length <= BibleApp.MAX_TEXT_LENGTH
      && typeof reference === 'string' && reference.length <= 250
      && typeof credit === 'string' && credit.length <= 320
      && appearance && THEME.includes(appearance.theme) && POSITION.includes(appearance.position)
      && SIZE.includes(appearance.fontSize) && ANIMATION.includes(appearance.animation)
      && BibleApp.CHURCH_FONTS.some(font => font.value === appearance.font)
      && Number.isFinite(appearance.opacity) && appearance.opacity >= 0 && appearance.opacity <= 100
      && typeof appearance.italic === 'boolean' && typeof appearance.showCard === 'boolean'
      && ['color', 'image'].includes(appearance.bgMode)
      && (appearance.bgImage === null || BibleApp.isBackgroundImage(appearance.bgImage))
      && ['bg', 'text', 'ref'].every(key => /^#[a-f\d]{6}$/i.test(appearance.customColors?.[key]));
  }

  function open(receive) {
    const name = BibleApp.installationKey() + ':live-v2';
    try {
      const channel = new BroadcastChannel(name);
      channel.addEventListener('message', event => receive(event.data));
      return message => channel.postMessage(message);
    } catch {
      window.addEventListener('storage', event => {
        if (event.key !== name || !event.newValue) return;
        try { receive(JSON.parse(event.newValue)); } catch {}
      });
      return message => {
        try {
          localStorage.setItem(name, JSON.stringify(message));
          localStorage.removeItem(name);
          // Reads happen via storage events. Live content isn't restored from localStorage.
        } catch {}
      };
    }
  }

  function dock(onStatus) {
    const session = `${String(Date.now()).padStart(16, '0')}:${Math.random().toString(36).slice(2)}`;
    let revision = 0;
    let state = { action: 'clear' };
    let lastAck = null;

    function report() {
      const recent = lastAck && Date.now() - lastAck.at < ACK_TIMEOUT ? lastAck : null;
      onStatus(recent ? {
        connected: true, pending: recent.revision !== revision, layout: recent.layout, action: state.action,
      } : { connected: false, pending: revision > 0, layout: null, action: state.action });
    }

    const send = open(message => {
      if (message?.type === 'ready' && (message.session === undefined || message.session === session)) {
        send({ type: 'state', session, revision, state });
      } else if (message?.type === 'ack' && message.session === session && message.revision === revision) {
        lastAck = { at: Date.now(), revision, layout: ['small', 'overflow'].includes(message.layout) ? message.layout : null };
        report();
      }
    });

    function publish(next) {
      if (!validState(next)) return false;
      state = next;
      revision += 1;
      report();
      send({ type: 'state', session, revision, state });
      return true;
    }

    function probe() {
      report();
      send({ type: 'probe', session, revision });
    }

    probe();
    setInterval(probe, PROBE_INTERVAL);
    return { publish };
  }

  function overlay(render) {
    let activeSession = '';
    let revision = -1;
    let layout = null;
    const send = open(message => {
      if (!message || typeof message.session !== 'string' || !/^\d{16}:[a-z0-9]+$/.test(message.session)
          || !Number.isSafeInteger(message.revision) || message.revision < 0) return;
      if (message.session < activeSession) return;
      if (message.type === 'probe') {
        if (message.session !== activeSession || message.revision > revision) {
          send({ type: 'ready', session: message.session });
        } else if (message.revision === revision) {
          send({ type: 'ack', session: activeSession, revision, layout });
        }
        return;
      }
      if (message.type !== 'state' || !validState(message.state)) return;
      if (message.session === activeSession && message.revision <= revision) return;
      layout = render(message.state, state => {
        layout = state;
        send({ type: 'ack', session: activeSession, revision, layout });
      });
      activeSession = message.session;
      revision = message.revision;
      send({ type: 'ack', session: activeSession, revision, layout });
    });
    send({ type: 'ready' });
  }

  return { dock, overlay };
})();
