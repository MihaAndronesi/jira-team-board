const $ = id => document.getElementById(id);
const lines = s => s.split('\n').map(x => x.trim()).filter(Boolean);
let tab, key;

const ask = msg => new Promise(res => chrome.tabs.sendMessage(tab.id, msg, r => res(chrome.runtime.lastError ? null : r)));

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const m = (tab.url || '').match(/\/projects\/([^/]+)\/boards\/(\d+)/) || (tab.url || '').match(/\/boards\/(\d+)/);
  key = m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]) : null;
  $('boardKey').textContent = key || 'deschide un board Jira';
  if (!key) return;
  const { boards = {} } = await chrome.storage.sync.get('boards');
  const c = boards[key] || { enabled: true, members: [], removed: [] };
  $('enabled').checked = c.enabled !== false && (c.enabled || !boards[key]);
  $('members').value = (c.members || []).join('\n');
  $('removed').value = (c.removed || []).join('\n');
})();

$('fromBoard').onclick = async () => {
  const r = await ask({ type: 'jtb-names' });
  if (!r || !r.names.length) { $('status').textContent = 'Nu am găsit lane-uri. Setează Group → Assignee pe board și rulează Diagnostic.'; return; }
  const cur = new Set(lines($('members').value).map(x => x.toLowerCase()));
  r.names.filter(n => n && !cur.has(n.toLowerCase())).forEach(n => $('members').value += ($('members').value ? '\n' : '') + n);
  $('status').textContent = 'Importat. Șterge din listă userii care nu sunt în echipă.';
};

$('save').onclick = async () => {
  if (!key) return;
  const { boards = {} } = await chrome.storage.sync.get('boards');
  boards[key] = { ...(boards[key] || {}), enabled: $('enabled').checked, members: lines($('members').value), removed: lines($('removed').value) };
  await chrome.storage.sync.set({ boards });
  $('status').textContent = 'Salvat ✔';
};

$('debug').onclick = async () => {
  const r = await ask({ type: 'jtb-debug' });
  $('out').hidden = false;
  $('out').textContent = r ? JSON.stringify(r, null, 2) : 'Content script indisponibil. Reîncarcă pagina Jira.';
};
