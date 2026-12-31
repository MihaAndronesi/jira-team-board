const $ = id => document.getElementById(id);
const REPO = 'https://github.com/MihaAndronesi/jira-team-board';
const RAW_MANIFEST = 'https://raw.githubusercontent.com/MihaAndronesi/jira-team-board/main/manifest.json';
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
let tab, currentKey = null, currentName = '', active = null;
let boards = {};
let me = '';   // display name of the logged-in Jira user
let snap = '';   // JSON snapshot of the last saved state (to detect unsaved changes)
const filters = { members: '', removed: '' };

const ask = msg => new Promise(res => chrome.tabs.sendMessage(tab.id, msg, r => res(chrome.runtime.lastError ? null : r)));
const az = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' });
const isPseudo = n => n.trim().toLowerCase() === 'unassigned';   // not a real person
const has = (arr, v) => arr.some(x => x.toLowerCase() === v.toLowerCase());
const team = () => boards[active];
const blank = name => ({ name, enabled: true, members: [], removed: [] });
// board URL without the volatile "assignee" filter (it changes with the selected participant)
const cleanUrl = u => { try { const x = new URL(u); x.searchParams.delete('assignee'); return x.toString(); } catch { return ''; } };

/* ---------- tabs (one per team / board) ---------- */
const isMine = k => !!me && boards[k].members.some(n => n.toLowerCase() === me.toLowerCase());
// 0 = team of the logged-in user, 1 = board open in the browser, 2 = the rest
const rank = k => (isMine(k) ? 0 : k === currentKey ? 1 : 2);
function renderTabs() {
  const nav = $('tabs'); nav.innerHTML = '';
  Object.keys(boards).sort((a, b) => rank(a) - rank(b)).forEach(k => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tab' + (k === active ? ' active' : '');
    b.setAttribute('role', 'tab');
    b.title = `${boards[k].name || 'Board'} (#${k})` + (k === currentKey ? ' - board open in this tab' : '') + (isMine(k) ? ' - your team' : '');
    if (k === currentKey) { const d = document.createElement('span'); d.className = 'dot'; b.appendChild(d); }
    if (isMine(k)) { const s = document.createElement('span'); s.className = 'me'; s.textContent = '★'; s.title = 'Your team'; b.appendChild(s); }
    b.appendChild(document.createTextNode(boards[k].name || `Board #${k}`));
    const c = document.createElement('span'); c.className = 'count'; c.textContent = boards[k].members.length; b.appendChild(c);
    b.onclick = () => { active = k; renderAll(); };
    nav.appendChild(b);
  });
}

/* ---------- tag fields ---------- */
function renderField(name) {
  const field = $(name + 'Field'), input = $(name + 'Input');
  const dir = (team().sort && team().sort[name]) || 'asc';
  team()[name].sort((a, b) => (dir === 'desc' ? -1 : 1) * az(a, b));
  const sb = $(name === 'members' ? 'sortMembers' : 'sortRemoved');
  sb.textContent = dir === 'desc' ? 'Z → A' : 'A → Z';
  field.querySelectorAll('.tag').forEach(t => t.remove());
  const flt = $(name + 'Filter');
  flt.hidden = team()[name].length <= 10 && !filters[name];
  team()[name].forEach((val, i) => {
    if (filters[name] && !val.toLowerCase().includes(filters[name].toLowerCase())) return;
    const tag = document.createElement('span');
    tag.className = 'tag'; tag.title = val;
    const label = document.createElement('span');
    label.className = 'tag-label'; label.textContent = val;
    tag.appendChild(label);
    const x = document.createElement('button');
    x.type = 'button'; x.textContent = '×';
    x.title = name === 'members' ? 'Move to Hidden users' : 'Move back to Team members';
    x.onclick = () => {
      const other = name === 'members' ? 'removed' : 'members';
      const [moved] = team()[name].splice(i, 1);
      if (!has(team()[other], moved)) team()[other].push(moved);
      renderFields();
    };
    tag.appendChild(x);
    field.insertBefore(tag, input);
  });
}
const renderFields = () => { renderField('members'); renderField('removed'); renderTabs(); updateDirty(); };
function updateDirty() {
  const d = !!snap && JSON.stringify(boards) !== snap;
  $('dirty').hidden = !d;
}
['members', 'removed'].forEach(n => { $(n + 'Filter').oninput = e => { filters[n] = e.target.value.trim(); renderField(n); }; });

function renderAll() {
  $('enabled').checked = team().enabled !== false;
  const link = $('openBoard');
  link.hidden = active === currentKey;   // you are already on this board
  if (team().url) { link.href = team().url; link.classList.remove('disabled'); link.textContent = '↗ Open this board'; link.title = team().url; }
  else { link.removeAttribute('href'); link.classList.add('disabled'); link.textContent = 'Open this board once to save its link'; link.title = ''; }
  const isCurrent = active === currentKey;
  $('fromBoard').disabled = !isCurrent;
  $('fromBoard').title = isCurrent ? '' : 'Open this board in the browser tab to import its participants';
  $('subtitle').textContent = isCurrent ? 'Board open in this tab' : `Editing "${team().name || '#' + active}" (not the open board)`;
  renderFields();
}

function setupSort(name, id) {
  $(id).onclick = () => {
    if (!team()) return;
    team().sort = team().sort || { members: 'asc', removed: 'asc' };
    team().sort[name] = team().sort[name] === 'desc' ? 'asc' : 'desc';
    renderFields();
  };
}
setupSort('members', 'sortMembers'); setupSort('removed', 'sortRemoved');

function setupField(name) {
  const input = $(name + 'Input');
  const add = () => {
    const v = input.value.replace(/,/g, '').trim();
    input.value = '';
    if (!v || !team()) return;
    const other = name === 'members' ? 'removed' : 'members';
    team()[other] = team()[other].filter(x => x.toLowerCase() !== v.toLowerCase());
    if (!has(team()[name], v)) team()[name].push(v);
    renderFields();
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); }
    else if (e.key === 'Backspace' && !input.value && team() && team()[name].length) { team()[name].pop(); renderFields(); }
  });
  input.addEventListener('blur', add);
  $(name + 'Field').addEventListener('click', () => input.focus());
}
setupField('members'); setupField('removed');
$('enabled').onchange = () => { if (team()) { team().enabled = $('enabled').checked; updateDirty(); } };

/* ---------- init ---------- */
(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const m = (tab.url || '').match(/\/boards\/(\d+)/);
  currentKey = m ? m[1] : null;
  ({ boards = {} } = await chrome.storage.sync.get('boards'));
  for (const k of Object.keys(boards)) {            // migrate legacy keys like "LTLC-692"
    const mm = k.match(/^.+-(\d+)$/);
    if (mm && !boards[mm[1]]) { boards[mm[1]] = boards[k]; delete boards[k]; }
  }
  Object.values(boards).forEach(b => { b.members = b.members || []; b.removed = b.removed || []; });
  if (currentKey) {
    const who = await ask({ type: 'jtb-me' });
    if (who && who.displayName) { me = who.displayName; chrome.storage.local.set({ me }); }
    else ({ me = '' } = await chrome.storage.local.get('me'));   // fallback: last known user
    const info = await ask({ type: 'jtb-info' });
    currentName = (info && info.name) || '';
    const existed = !!boards[currentKey];
    if (!existed) boards[currentKey] = blank(currentName);
    else if (currentName) boards[currentKey].name = currentName;
    const url = cleanUrl(tab.url);
    if (url && boards[currentKey].url !== url) {
      boards[currentKey].url = url;
      if (existed) await chrome.storage.sync.set({ boards });   // keep the link up to date for saved boards
    }
    active = currentKey;
  } else {
    ({ me = '' } = await chrome.storage.local.get('me'));
    active = Object.keys(boards).sort((a, b) => rank(a) - rank(b))[0] || null;
  }
  if (!active) { $('subtitle').textContent = 'Open a Jira board first'; $('save').disabled = true; $('fromBoard').disabled = true; return; }
  snap = JSON.stringify(boards);
  renderAll();
})();

/* ---------- actions ---------- */
$('openBoard').onclick = e => {
  e.preventDefault();
  const u = team() && team().url;
  if (u) chrome.tabs.create({ url: u });
};

$('fromBoard').onclick = async () => {
  $('status').className = '';
  const r = await ask({ type: 'jtb-names' });
  if (!r || !r.names.length) { $('status').textContent = 'No participants found. Open the Standup panel and try again.'; return; }
  const fresh = [...new Set(r.names.filter(n => n && !isPseudo(n) && !has(team().members, n) && !has(team().removed, n)))];
  fresh.forEach(n => team().members.push(n));
  renderFields();
  $('status').textContent = fresh.length ? `Imported ${fresh.length} new user(s). Click × to hide non-team users.` : 'No new users to import.';
};

$('save').onclick = async () => {
  await chrome.storage.sync.set({ boards });
  snap = JSON.stringify(boards);
  updateDirty();
  $('status').className = 'ok';
  $('status').textContent = 'Saved ✔';
};

$('cancel').onclick = () => {
  if (!$('dirty').hidden && !confirm('Discard unsaved changes?')) return;
  window.close();
};

/* ---------- info button: source code + update check ---------- */
const localVersion = chrome.runtime.getManifest().version;
$('version').textContent = 'v' + localVersion;
$('info').onclick = e => { e.preventDefault(); chrome.tabs.create({ url: REPO }); };
fetch(RAW_MANIFEST, { cache: 'no-store' })
  .then(r => r.ok ? r.json() : Promise.reject())
  .then(remote => {
    if (remote.version && newer(remote.version, localVersion)) {
      $('updateBadge').hidden = false;
      $('version').textContent = `v${localVersion} → v${remote.version}`;
    }
  })
  .catch(() => {});   // offline or private repo: just keep the plain link
