/* Jira Team Board Organizer
 * Reorders the Standup participant list so team members come first and everyone else last.
 * Non-team users can be hidden (stored locally; nothing is deleted in Jira). */
(() => {
  const DEFAULT_SELECTORS = {
    // Orice element cu testid care conține "swimlane" și "header" = antet de lane
    header: '[data-testid*="standups"][data-testid*="header"]',
    // Numele userului în antet (se ia textul antetului dacă nu se potrivește nimic)
    name: ''
  };

  let cfg = null;
  let running = false;

  // Board id from the URL, e.g. .../projects/LTLC/boards/692 or .../people/<id>/boards/7140
  const boardKey = () => {
    const m = location.pathname.match(/\/boards\/(\d+)/);
    return m ? m[1] : null;
  };

  const load = () => new Promise(res => { if (!alive()) return res({}); chrome.storage.sync.get(['boards'], r => {
    const boards = (r && r.boards) || {};
    // migrate legacy keys like "LTLC-692" -> "692"
    for (const k of Object.keys(boards)) {
      const mm = k.match(/^.+-(\d+)$/);
      if (mm && !boards[mm[1]]) { boards[mm[1]] = boards[k]; delete boards[k]; }
    }
    res(boards);
  }); });
  const save = boards => new Promise(res => { if (!alive()) return res(); chrome.storage.sync.set({ boards }, () => res()); });

  // After the extension is reloaded/updated, old content scripts lose access to chrome.* APIs.
  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id); } catch (_) { return false; } };

  const norm = s => (s || '').replace(/\s+/g, ' ').trim().toLowerCase();

  async function getCfg() {
    const boards = await load();
    const k = boardKey();
    if (!k) return null;
    const c = boards[k] || { enabled: false, members: [], removed: [], selectors: {} };
    c.selectors = { ...DEFAULT_SELECTORS, ...(c.selectors || {}) };
    return c;
  }

  const ITEM_RE = /^rituals\.standups\.participant\.item\.[^.]+$/;

  // Standup participants: each one has data-testid="rituals.standups.participant.item.<accountId>"
  function findLanes() {
    const items = [...document.querySelectorAll('[data-testid^="rituals.standups.participant.item."]')]
      .filter(e => ITEM_RE.test(e.dataset.testid));
    return items.map(el => {
      const btn = el.querySelector('button[aria-label]');
      const name = ((btn && btn.getAttribute('aria-label')) || el.textContent || '').replace(/\s+/g, ' ').trim();
      return { header: el, lane: el, name };
    });
  }

  const clearMarks = el => el.querySelectorAll('.jtb-extra-badge, .jtb-remove-btn').forEach(e => e.remove());

  // Undo everything apply() did, when the board is disabled or has no configuration.
  let applied = false;
  function restore() {
    if (!applied) return;
    applied = false;
    findLanes().forEach(({ lane }) => { lane.style.order = ''; lane.style.display = ''; clearMarks(lane); });
    document.querySelectorAll('[data-jtb-flex]').forEach(p => {
      p.style.display = ''; p.style.flexDirection = ''; delete p.dataset.jtbFlex;
    });
    renderRestore(0);
  }

  function apply() {
    if (running) return;
    if (!cfg || !cfg.enabled) return restore();
    running = true;
    try {
      const lanes = findLanes();
      if (!lanes.length) return;
      applied = true;
      const members = cfg.members.map(norm);
      const removed = new Set((cfg.removed || []).map(norm));
      const parent = lanes[0].lane.parentElement;
      if (parent && lanes.every(l => l.lane.parentElement === parent)) {
        const cs = getComputedStyle(parent);
        if (cs.display !== 'flex' && cs.display !== 'grid') { parent.style.display = 'flex'; parent.style.flexDirection = 'column'; parent.dataset.jtbFlex = ''; }
      }

      let hiddenCount = 0;
      lanes.forEach(({ header, lane, name }) => {
        const n = norm(name);
        const idx = members.findIndex(m => n.includes(m));
        const isMember = idx !== -1;
        const isRemoved = !isMember && (n === 'unassigned' || [...removed].some(r => n.includes(r)));
        lane.style.order = String(isMember ? idx : 1000);
        lane.style.display = isRemoved ? 'none' : '';
        if (isRemoved) hiddenCount++;
        if (isMember || isRemoved) clearMarks(header);   // e.g. added to the team after being marked
        else if (!header.querySelector('.jtb-remove-btn')) {
          const badge = document.createElement('span');
          badge.className = 'jtb-extra-badge'; badge.textContent = 'not in team';
          const btn = document.createElement('button');
          btn.className = 'jtb-remove-btn'; btn.type = 'button'; btn.textContent = '✕ Remove';
          btn.title = 'Hide this user from the Standup list (local only)';
          btn.addEventListener('click', async ev => {
            ev.stopPropagation(); ev.preventDefault();
            const boards = await load(); const k = boardKey();
            const c = boards[k] || cfg;
            c.removed = [...new Set([...(c.removed || []), name])];
            boards[k] = c; await save(boards);
          });
          (header.querySelector('button') || header).insertAdjacentElement('afterend', btn); btn.insertAdjacentElement('beforebegin', badge);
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
      bar.innerHTML = '<span></span><button type="button">Show again</button>';
      bar.querySelector('button').addEventListener('click', async () => {
        const boards = await load(); const k = boardKey();
        if (boards[k]) { boards[k].removed = []; await save(boards); }
      });
      document.body.appendChild(bar);
    }
    const text = `${count} hidden user(s)`, label = bar.querySelector('span');
    if (label.textContent !== text) label.textContent = text;   // an unneeded write would trigger the MutationObserver forever
  }

  let timer = null;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(apply, 250); };

  async function init() {
    cfg = await getCfg();
    apply();
  }

  chrome.runtime.onMessage.addListener((msg, _sender, send) => {
    if (!msg || typeof msg.type !== 'string' || !alive()) return false;
    switch (msg.type) {
      case 'jtb-me':
        fetch('/rest/api/3/myself', { credentials: 'include', headers: { Accept: 'application/json' } })
          .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
          .then(j => send({ displayName: j.displayName || '', accountId: j.accountId || '' }))
          .catch(() => send(null));
        return true;                       // async response: keep the port open
      case 'jtb-info': {
        const h = document.querySelector('h1');
        send({ name: ((h && h.textContent) || document.title || '').replace(/\s+/g, ' ').trim() });
        return false;
      }
      case 'jtb-names':
        send({ names: findLanes().map(l => l.name) });
        return false;
      case 'jtb-debug': {
        const testids = [...new Set([...document.querySelectorAll('[data-testid*="standups"]')].map(e => e.dataset.testid))];
        send({ boardKey: boardKey(), lanes: findLanes().map(l => l.name), testids });
        return false;
      }
      default:
        return false;
    }
  });

  let observer = null, urlTimer = null;
  const shutdown = () => { clearTimeout(timer); clearInterval(urlTimer); if (observer) observer.disconnect(); };

  chrome.storage.onChanged.addListener(() => { if (alive()) init().catch(() => {}); else shutdown(); });
  observer = new MutationObserver(() => { if (alive()) schedule(); else shutdown(); });
  observer.observe(document.body, { childList: true, subtree: true });
  let lastUrl = location.href;
  urlTimer = setInterval(() => {
    if (!alive()) return shutdown();
    if (location.href !== lastUrl) { lastUrl = location.href; init().catch(() => {}); }
  }, 1000);
  init().catch(() => {});
})();
