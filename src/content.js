(() => {
  let recording = false;

  chrome.storage.local.get({ session: null }).then(({ session }) => {
    recording = Boolean(session?.recording);
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.session) {
      recording = Boolean(changes.session.newValue?.recording);
    }
  });

  const sensitive = (el) => {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const name = `${el.name || ''} ${el.id || ''} ${el.placeholder || ''}`.toLowerCase();
    return type === 'password' || /pass(word)?|otp|pin|token|secret|card|cvv|cvc|security.?code|ssn|iban|api.?key/.test(name);
  };

  const safeUrl = (raw) => {
    try {
      const u = new URL(raw, location.href);
      u.username = '';
      u.password = '';
      u.search = '';
      u.hash = '';
      return u.toString();
    } catch {
      return '[invalid URL]';
    }
  };

  const redact = (text) => String(text)
    .replace(/(bearer\s+)\S+/gi, '$1[REDACTED]')
    .replace(/([?&](?:token|key|password|secret|api_key)=)[^&\s]+/gi, '$1[REDACTED]')
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED]')
    .replace(/(authorization\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .slice(0, 1000);

  const emit = (event) => {
    if (!recording) return;
    chrome.runtime.sendMessage({
      type: 'CONTENT_EVENT',
      event: { ...event, timestamp: new Date().toISOString(), url: safeUrl(location.href) }
    }).catch(() => {});
  };

  document.addEventListener('click', (event) => {
    const el = event.target.closest?.('button, a, input, select, textarea, [role="button"]');
    if (!el) return;
    const tag = el.tagName.toLowerCase();
    const label = (el.innerText || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 120);
    emit({ kind: 'click', target: tag, label: sensitive(el) ? '[REDACTED]' : (label || el.name || el.id || '[unnamed]') });
  }, true);

  document.addEventListener('change', (event) => {
    const el = event.target;
    if (!el?.matches?.('input, textarea, select')) return;
    if (sensitive(el)) {
      emit({ kind: 'input', target: el.tagName.toLowerCase(), value: '[REDACTED]' });
    } else {
      const value = el.value;
      emit({
        kind: 'input',
        target: el.tagName.toLowerCase(),
        value: el.type === 'checkbox' || el.type === 'radio'
          ? String(el.checked)
          : redact(value).slice(0, 500)
      });
    }
  }, true);

  const originalPush = history.pushState;
  history.pushState = function (...args) {
    const result = originalPush.apply(this, args);
    emit({ kind: 'navigation', target: 'url', value: safeUrl(location.href) });
    return result;
  };

  const originalReplace = history.replaceState;
  history.replaceState = function (...args) {
    const result = originalReplace.apply(this, args);
    emit({ kind: 'navigation', target: 'url', value: safeUrl(location.href) });
    return result;
  };

  window.addEventListener('popstate', () => {
    emit({ kind: 'navigation', target: 'url', value: safeUrl(location.href) });
  });

  const originalFetch = window.fetch;
  window.fetch = async (...args) => {
    let response;
    try {
      response = await originalFetch(...args);
      if (recording && response.status >= 400) {
        emit({ kind: 'network-error', status: response.status, target: 'request', value: safeUrl(response.url) });
      }
      return response;
    } catch (error) {
      if (recording) {
        emit({ kind: 'network-error', status: 'failed', target: 'request', value: redact(error?.message || 'fetch failed') });
      }
      throw error;
    }
  };

  const OriginalXMLHttpRequest = window.XMLHttpRequest;
  if (OriginalXMLHttpRequest) {
    const originalOpen = OriginalXMLHttpRequest.prototype.open;
    OriginalXMLHttpRequest.prototype.open = function(method, url, ...rest) {
      this.__qaLensUrl = typeof url === 'string' ? url : String(url);
      this.__qaLensMethod = method;
      return originalOpen.call(this, method, url, ...rest);
    };

    const originalSend = OriginalXMLHttpRequest.prototype.send;
    OriginalXMLHttpRequest.prototype.send = function(...args) {
      if (recording) {
        this.addEventListener('load', () => {
          if (this.status >= 400) {
            emit({ kind: 'network-error', status: this.status, target: `${this.__qaLensMethod || 'XHR'} request`, value: safeUrl(this.__qaLensUrl) });
          }
        });
        this.addEventListener('error', () => {
          emit({ kind: 'network-error', status: 'failed', target: `${this.__qaLensMethod || 'XHR'} request`, value: safeUrl(this.__qaLensUrl) });
        });
        this.addEventListener('abort', () => {
          emit({ kind: 'network-error', status: 'aborted', target: `${this.__qaLensMethod || 'XHR'} request`, value: safeUrl(this.__qaLensUrl) });
        });
      }
      return originalSend.apply(this, args);
    };
  }

  const errorConsole = console.error;
  console.error = (...args) => {
    if (recording) {
      const text = args.map((value) => {
        if (typeof value === 'string') return value;
        if (value instanceof Error) return `${value.name}: ${value.message}`;
        return '[object]';
      }).join(' ');
      emit({ kind: 'console-error', target: 'console', value: redact(text) });
    }
    return errorConsole.apply(console, args);
  };
})();
