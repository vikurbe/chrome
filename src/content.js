(() => {
  let recording = false;

  const state = () => chrome.storage.local.get({ session: null }).then(({ session }) => {
    recording = Boolean(session?.recording);
  });
  state();

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.session) recording = Boolean(changes.session.newValue?.recording);
  });

  const sensitive = (el) => {
    const type = (el.getAttribute('type') || '').toLowerValue?.() || (el.getAttribute('type') || '').toLowerCase();
    const name = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''}`.toLowerCase();
    return type === 'password' || /pass(word)?|otp|pin|token|secret|card|cvv|cvc|security.?code|ssn|iban|api.?key/.test(name);
  };

  const emit = (event) => {
    if (!recording) return;
    chrome.runtime.sendMessage({ type: 'CONTENT_EVENT', event: {
      ...event,
      timestamp: new Date().toISOString(),
      url: location.href
    } }).catch(() => {});
  };

  document.addEventListener('click', (event) => {
    const el = event.target.closest?.('button, a, input, select, textarea, [role="button"]');
    if (!el) return;
    const tag = el.tagName.toLowerCase();
    const label = (el.innerText || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 120);
    emit({ kind: 'click', target: tag, label: label || el.name || el.id || '[unnamed]' });
  }, true);

  document.addEventListener('change', (event) => {
    const el = event.target;
    if (!el?.matches?.('input, textarea, select')) return;
    if (sensitive(el)) {
      emit({ kind: 'input', target: el.tagName.toLowerCase(), value: '[REDACTED]' });
    } else {
      const value = el.value;
      emit({ kind: 'input', target: el.tagName.toLowerCase(), value: el.type === 'checkbox' || el.type === 'radio' ? String(el.checked) : (value || '').slice(0, 500) });
    }
  }, true);

  window.addEventListener('pushstate', () => emit({ kind: 'navigation', target: 'url', value: location.href }), true);

  const originalPush = history.pushState;
  history.pushState = function (...args) {
    const result = originalPush.apply(this, args);
    emit({ kind: 'navigation', target: 'url', value: location.href });
    return result;
  };

  const originalReplace = history.replaceState;
  history.replaceState = function (...args) {
    const result = originalReplace.apply(this, args);
    emit({ kind: 'navigation', target: 'url', value: location.href });
    return result;
  };

  window.addEventListener('popstate', () => emit({ kind: 'navigation', target: 'url', value: location.href }));

  // Capture failed requests in-page. Response status and URL are redacted below.
  const originalFetch = window.fetch;
  window.fetch = async (...args) => {
    const response = await originalFetch(...args);
    if (recording && (response.status >= 400)) {
      emit({ kind: 'network-error', status: response.status, target: 'request', value: safeUrl(response.url) });
    }
    return response;
  };

  function safeUrl(raw) {
    try {
      const u = new URL(raw, location.href);
      u.username = '';
      u.password = '';
      u.search = '';
      u.hash = '';
      return u.toString();
    } catch { return '[invalid URL]'; }
  }

  const errorConsole = console.error;
  console.error = (...args) => {
    if (recording) {
      const text = args.map(v => typeof v === 'string' ? v : '[object]').join(' ').slice(0, 1000);
      emit({ kind: 'console-error', target: 'console', value: redact(text) });
    }
    return errorConsole.apply(console, args);
  };

  function redact(text) {
    return text
      .replace(/(bearer\s+)\S+/gi, '$1[REDACTED]')
      .replace(/([?&](?:token|key|password|secret|api_key)=)[^&\s]+/gi, '$1[REDACTED]')
      .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED]');
  }
})();
