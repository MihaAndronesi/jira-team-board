const $ = id => document.getElementById(id);
let tab, currentKey = null, currentName = '', active = null;
let boards = {};

const ask = msg => new Promise(res => chrome.tabs.sendMessage(tab.id, msg, r => res(chrome.runtime.lastError ? null : r)));
const has = (arr, v) => arr.some(x => x.toLowerCase() === v.toLowerCase());
const team = () => boards[active];
const blank = name => ({ name, enabled: true, members: [], removed: [] });

/* ---------- tabs (one per team / board) ---------- */
function renderTabs() {
  const nav = $('tabs'); nav.innerHTML = '';
  Object.keys(boards).sort((a, b) => (a === currentKey ? -1 : b === currentKey ? 1 : 0)).forEach(k => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tab' + (k === active ? ' active' : '');
    b.setAttribute('role', 'tab');
    b.title = `${boards[k].name || 'Board'} (#${k})` + (k === currentKey ? ' - board open in this tab' : '');
    if (k === currentKey) { const d = document.createElement('span'); d.className = 'dot'; b.appendChild(d); }
    b.appendChild(document.createTextNode(boards[k].name || `Board #${k}`));
    const c = document.createElement('span'); c.className = 'count'; c.textContent = boards[k].members.length; b.appendChild(c);
    b.onclick = () => { active = k; renderAll(); };
    nav.appendChild(b);
  });
}

/* ---------- tag fields ---------- */
function renderField(name, draggable) {
  const field = $(name + 'Field'), input = $(name + 'Input');
  field.querySelectorAll('.tag').forEach(t => t.remove());
  team()[name].forEach((val, i) => {
    const tag = document.createElement('span');
    tag.className = 'tag'; tag.textContent = val;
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
    if (draggable) {
      tag.draggable = true;
      tag.ondragstart = e => e.dataTransfer.setData('text/plain', String(i));
      tag.ondragover = e => { e.preventDefault(); tag.classList.add('over'); };
      tag.ondragleave = () => tag.classList.remove('over');
      tag.ondrop = e => {
        e.preventDefault();
        const from = Number(e.dataTransfer.getData('text/plain'));
        const [m] = team()[name].splice(from, 1);
        team()[name].splice(i, 0, m);
        renderFields();
      };
    }
    field.insertBefore(tag, input);
  });
}
const renderFields = () => { renderField('members', true); renderField('removed', false); renderTabs(); };

function renderAll() {
  $('enabled').checked = team().enabled !== false;
  const isCurrent = active === currentKey;
  $('fromBoard').disabled = !isCurrent;
  $('fromBoard').title = isCurrent ? '' : 'Open this board in the browser tab to import its participants';
  $('subtitle').textContent = isCurrent ? 'Board open in this tab' : `Editing "${team().name || '#' + active}" (not the open board)`;
  renderFields();
}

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
$('enabled').onchange = () => { if (team()) team().enabled = $('enabled').checked; };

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
    const info = await ask({ type: 'jtb-info' });
    currentName = (info && info.name) || '';
    if (!boards[currentKey]) boards[currentKey] = blank(currentName);
    else if (currentName) boards[currentKey].name = currentName;
    active = currentKey;
  } else {
    active = Object.keys(boards)[0] || null;
  }
  if (!active) { $('subtitle').textContent = 'Open a Jira board first'; $('save').disabled = true; $('fromBoard').disabled = true; return; }
  renderAll();
})();

/* ---------- actions ---------- */
$('fromBoard').onclick = async () => {
  const r = await ask({ type: 'jtb-names' });
  if (!r || !r.names.length) { $('status').textContent = 'No participants found. Open the Standup panel and try again.'; return; }
  const fresh = [...new Set(r.names.filter(n => n && !has(team().members, n) && !has(team().removed, n)))];
  fresh.forEach(n => team().members.push(n));
  renderFields();
  $('status').textContent = fresh.length ? `Imported ${fresh.length} new user(s). Click × to hide non-team users.` : 'No new users to import.';
};

$('save').onclick = async () => {
  await chrome.storage.sync.set({ boards });
  $('status').textContent = 'Saved ✔';
};

$('debug').onclick = async () => {
  const r = await ask({ type: 'jtb-debug' });
  $('out').hidden = false;
  $('out').textContent = r ? JSON.stringify(r, null, 2) : 'Content script unavailable. Reload the Jira page.';
};
