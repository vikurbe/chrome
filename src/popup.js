import './shared.js';

const recordButton = document.querySelector('#record');
const stopButton = document.querySelector('#stop');
const status = document.querySelector('#status');

async function refresh() {
  const { session } = await chrome.storage.local.get({ session: null });
  const recording = Boolean(session?.recording);
  recordButton.disabled = recording;
  stopButton.disabled = !recording;
  status.textContent = recording ? 'Recording…' : 'Idle';
}

recordButton.addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.storage.local.set({ session: {
    recording: true,
    startedAt: new Date().toISOString(),
    title: tab.title,
    url: tab.url,
    events: [],
    screenshots: []
  } });
  await refresh();
});

stopButton.addEventListener('click', async () => {
  const { session } = await chrome.storage.local.get({ session: null });
  await chrome.storage.local.set({ session: { ...session, recording: false, stoppedAt: new Date().toISOString() } });
  await refresh();
});

document.querySelector('#panel').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await chrome.sidePanel.open({ windowId: tab.windowId });
  window.close();
});

chrome.storage.onChanged.addListener(refresh);
refresh();
