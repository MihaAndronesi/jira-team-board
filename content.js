/* Jira Team Board Organizer
 * Reordonează swimlane-urile (Group by Assignee) astfel încât membrii echipei să fie primii,
 * iar ceilalți useri la final; userii "extra" pot fi ascunși (stocat local, nu se șterge nimic din Jira). */
(() => {
  const DEFAULT_SELECTORS = {
    // Orice element cu testid care conține "swimlane" și "header" = antet de lane
    header: '[data-testid*="swimlane"][data-testid*="header"]',
    // Numele userului în antet (se ia textul antetului dacă nu se potrivește nimic)
    name: ''
  };

  let cfg = null;
  let running = false;

  const boardKey = () => {
    const m = location.pathname.match(/\/projects\/([^/]+)\/boards\/(\d+)/) || location.pathname.match(/\/boards\/(\d+)/);
    return m ? (m[2] ? `${m[1]}-${m[2]}` : m[1]) : null;
  };

  const load = () => new Promise(res => chrome.storage.sync.get(['boards'], r => res(r.boards || {})));
  const save = boards => new Promise(res => chrome.storage.sync.set({ boards }, res));

  const norm = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  async function getCfg() {
    const boards = await load();
    const k = boardKey();
    if (!k) return null;
    const c = boards[k] || { enabled: false, members: [], removed: [], selectors: {} };
    c.selectors = { ...DEFAULT_SELECTORS, ...(c.selectors || {}) };
    return c;
  }

  function findLanes(sel) {
    let headers = [];
    try { headers = [...document.querySelectorAll(sel.header)]; } catch (e) { return []; }
    // păstrăm doar antetele "de top" (fără alt antet în interior)
    headers = headers.filter(h => !h.querySelector(sel.header));
    return headers.map(h => {
      const nameEl = sel.name ? h.querySelector(sel.name) : null;
      const name = (nameEl || h).textContent.replace(/\d+\s*(issues?|work items?)?.*$/i, '').trim();
      // lane = cel mai înalt strămoș care nu conține alte headere
      let lane = h;
      while (lane.parentElement && lane.parentElement !== document.body &&
             lane.parentElement.querySelectorAll(sel.header).length === 1) lane = lane.parentElement;
      return { header: h, lane, name };
    });
  }

  function apply() {
    if (!cfg || !cfg.enabled || running) return;
    running = true;
    try {
      const lanes = findLanes(cfg.selectors);
      if (!lanes.length) return;
      const members = cfg.members.map(norm);
      const removed = new Set((cfg.removed || []).map(norm));
      const parent = lanes[0].lane.parentElement;
      if (parent && lanes.every(l => l.lane.parentElement === parent)) {
        const cs = getComputedStyle(parent);
        if (cs.display !== 'flex' && cs.display !== 'grid') { parent.style.display = 'flex'; parent.style.flexDirection = 'column'; }
      }
      let hiddenCount = 0;
      lanes.forEach(({ header, lane, name }) => {
        const n = norm(name);
        const idx = members.findIndex(m => n.includes(m));
        const isMember = idx !== -1;
        const isRemoved = !isMember && [...removed].some(r => n.includes(r));
        lane.style.order = String(isMember ? idx : 1000);
        lane.style.display = isRemoved ? 'none' : '';
        if (isRemoved) hiddenCount++;
        if (!isMember && !isRemoved && !header.querySelector('.jtb-remove-btn')) {
          const badge = document.createElement('span');
          badge.className = 'jtb-extra-badge'; badge.textContent = 'în afara echipei';
          const btn = document.createElement('button');
          btn.className = 'jtb-remove-btn'; btn.type = 'button'; btn.textContent = '✕ Elimină';
          btn.title = 'Ascunde acest user de pe board (doar local)';
          btn.addEventListener('click', async ev => {
            ev.stopPropagation(); ev.preventDefault();
            const boards = await load(); const k = boardKey();
            const c = boards[k] || cfg;
            c.removed = [...new Set([...(c.removed || []), name])];
            boards[k] = c; await save(boards);
          });
          header.append(badge, btn);
        }
      });
      renderRestore(hiddenCount);
    } finally { running = false; }
  }

  function renderRestore(count) {
    let bar = document.querySelector('.jtb-restore-bar');
    if (!count) { bar && bar.remove(); return; }
    if (!bar) {
      bar = document.createElement('div'); bar.className = 'jtb-restore-bar';
      bar.innerHTML = '<span></span><button type="button">Arată din nou</button>';
      bar.querySelector('button').addEventListener('click', async () => {
        const boards = await load(); const k = boardKey();
        if (boards[k]) { boards[k].removed = []; await save(boards); }
      });
      document.body.appendChild(bar);
    }
    bar.querySelector('span').textContent = `${count} user(i) ascunși`;
  }

  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(apply, 250); };

  async function init() {
    cfg = await getCfg();
    apply();
  }

  chrome.runtime.onMessage.addListener((msg, _s, send) => {
    if (msg && msg.type === 'jtb-debug') {
      const c = cfg || { selectors: DEFAULT_SELECTORS };
      const lanes = findLanes(c.selectors);
      const testids = [...new Set([...document.querySelectorAll('[data-testid*="swimlane"]')].map(e => e.dataset.testid))];
      send({ boardKey: boardKey(), lanes: lanes.map(l => l.name), testids });
    }
    if (msg && msg.type === 'jtb-names') {
      send({ names: findLanes((cfg || { selectors: DEFAULT_SELECTORS }).selectors).map(l => l.name) });
    }
    return true;
  });

  chrome.storage.onChanged.addListener(init);
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  let lastUrl = location.href;
  setInterval(() => { if (location.href !== lastUrl) { lastUrl = location.href; init(); } }, 1000);
  init();
})();
