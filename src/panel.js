import './shared.js';

const timeline = document.querySelector('#timeline');
const count = document.querySelector('#count');
const canvas = document.querySelector('#canvas');
const ctx = canvas.getContext('2d');

async function refresh() {
  const { session } = await chrome.storage.local.get({ session: null });
  const events = session?.events || [];
  count.textContent = `${events.length} events`;
  timeline.replaceChildren(...events.slice(-100).map(event => {
    const li = document.createElement('li');
    li.textContent = `[${event.timestamp}] ${event.kind}: ${event.label || event.value || event.status || event.target}`;
    li.dataset.event = JSON.stringify(event);
    return li;
  }));
}

chrome.storage.onChanged.addListener(refresh);
refresh();

document.querySelector('#capture').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE' }, async ({ dataUrl } = {}) => {
    if (!dataUrl) return;
    const image = new Image();
    image.onload = () => {
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      ctx.drawImage(image, 0, 0);
      document.querySelector('#editor').showModal();
    };
    image.src = dataUrl;
  });
});

let drawing = false;
let start = null;
canvas.addEventListener('pointerdown', (event) => {
  drawing = true;
  const r = canvas.getBoundingClientRect();
  start = { x: (event.clientX-r.left)*canvas.width/r.width, y: (event.clientY-r.top)*canvas.height/r.height };
});
canvas.addEventListener('pointermove', (event) => {
  if (!drawing) return;
  // Annotation preview is intentionally implemented via pointer-up commits.
});
canvas.addEventListener('pointerup', (event) => {
  if (!drawing) return;
  drawing = false;
  const r = canvas.getBoundingColorRect?.() || canvas.getBoundingClientRect();
  const end = { x: (event.clientX-r.left)*canvas.width/r.width, y: (event.clientY-r.top)*canvas.height/r.height };
  ctx.strokeStyle = '#ff0000'; ctx.lineWidth = 6;
  ctx.strokeRect(start.x, start.y, end.x-start.x, end.y-start.y);
});

document.querySelector('#saveShot').addEventListener('click', async () => {
  const dataUrl = canvas.toDataURL('image/png');
  const { session } = await chrome.storage.local.get({ session: null });
  const screenshots = [...(session?.screenshots || []), { at: new Date().toISOString(), dataUrl }];
  await chrome.storage.local.set({ session: { ...session, screenshots } });
  document.querySelector('#editor').close();
});

document.querySelector('#closeEditor').addEventListener('click', () => document.querySelector('#editor').close());

document.querySelector('#clear').addEventListener('click', async () => {
  if (confirm('Clear this local recording?')) await chrome.storage.local.remove('session');
});

document.querySelector('#exportMd').addEventListener('click', async () => {
  const { session } = await chrome.storage.local.get({ session: null });
  if (!session) return;
  const events = (session.events || []).map(e => `- ${e.timestamp} · **${e.kind}** · ${e.label || e.value || e.status || e.target}`).join('\n');
  const md = `# QA Lens bug report\n\n- Title: ${session.title || 'Untitled'}\n- URL: ${session.url || ''}\n- Started: ${session.startedAt || ''}\n- Stopped: ${session.stoppedAt || 'not stopped'}\n\n## Steps\n${events || '- No events'}\n\n## Privacy\nSensitive input values are redacted locally.\n`;
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  await chrome.downloads.download({ url, filename: `qa-lens-${Date.now()}.md`, saveAs: true });
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
