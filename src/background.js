console.log('[QA Lens] background ready');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === 'CONTENT_EVENT') {
    chrome.storage.local.get({ session: null }, ({ session }) => {
      if (!session?.recording) return;
      chrome.storage.local.set({
        session: { ...session, events: [...(session.events || []), message.event].slice(-500) }
      });
    });
  }

  if (message.type === 'CAPTURE_VISIBLE') {
    chrome.tabs.captureVisibleTab(sender.tab?.windowId, { format: 'png' }, (dataUrl) => {
      sendResponse({ dataUrl });
    });
    return true;
  }

  if (message.type === 'GET_CONSOLE') {
    sendResponse({ ok: true });
  }
});
