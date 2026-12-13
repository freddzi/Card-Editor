'use strict';

// ── PocketBase ────────────────────────────────────────────────────────────────
let PB_URL = 'https://investors-sufficiently-invest-grammar.trycloudflare.com';
const pb = new PocketBase(PB_URL);

async function _initPbUrl() {
  try {
    const r = await fetch('pb_url.txt?_=' + Date.now());
    if (r.ok) {
      const url = (await r.text()).trim();
      if (url.startsWith('http')) {
        PB_URL = url;
        pb.baseUrl = url;
      }
    }
  } catch (_) {}
}

function imgUrl(record, field, index = 0, bust = false, thumb = '') {
  const val = record?.[field];
  if (!val) return null;
  const files = Array.isArray(val) ? val : [val];
  const filename = files[index];
  if (!filename) return null;
  const col = record.collectionId || record.collectionName || (field === 'image' ? 'skills' : 'cards');
  let url = `${PB_URL}/api/files/${col}/${record.id}/${encodeURIComponent(filename)}`;
  const params = [];
  if (thumb) params.push(`thumb=${thumb}`);
  if (bust)  params.push(`bust=${Date.now()}`);
  if (params.length) url += '?' + params.join('&');
  return url;
}

// ── Load cards ────────────────────────────────────────────────────────────────
async function loadCards() {
  try {
    return await pb.collection('cards').getFullList({ sort: 'id', requestKey: null });
  } catch (err) {
    console.error(err);
    return [];
  }
}

async function saveCard(base, extra, imageFile, imageFile2) {
  const formData = new FormData();
  const allData = { ...base, ...extra };
  delete allData.artwork;
  for (const [k, v] of Object.entries(allData)) {
    if (v !== undefined && v !== null) formData.append(k, v);
  }
  if (imageFile)  formData.append('artwork', imageFile);
  if (imageFile2) formData.append('artwork', imageFile2);
  try {
    await pb.collection('cards').create(formData);
    return true;
  } catch (err) {
    showToast('Fel: ' + err.message);
    return false;
  }
}

async function deleteCard(id) {
  try {
    await pb.collection('cards').delete(id);
    return true;
  } catch (err) {
    showToast('Fel: ' + err.message);
    return false;
  }
}

async function updateCard(id, base, extra, imageFile, imageFile2) {
  const formData = new FormData();
  const allData = { ...base, ...extra };
  delete allData.artwork;
  for (const [k, v] of Object.entries(allData)) {
    if (v !== undefined && v !== null) formData.append(k, v);
  }

  const oldArtwork = Array.isArray(editingCardArtwork) ? editingCardArtwork : [];

  const isSpell = base.card_type === 'spell';

  if (imageFile && imageFile2) {
    if (oldArtwork[0]) formData.append('artwork-', oldArtwork[0]);
    if (oldArtwork[1]) formData.append('artwork-', oldArtwork[1]);
    formData.append('artwork+', imageFile);
    formData.append('artwork+', imageFile2);
  } else if (imageFile) {
    if (oldArtwork[0]) formData.append('artwork-', oldArtwork[0]);
    if (isSpell && oldArtwork[1]) formData.append('artwork-', oldArtwork[1]);
    formData.append('artwork+', imageFile);
  } else if (imageFile2) {
    if (oldArtwork[1]) formData.append('artwork-', oldArtwork[1]);
    formData.append('artwork+', imageFile2);
  }

  try {
    await pb.collection('cards').update(id, formData);
    return true;
  } catch (err) {
    const saveErr = document.getElementById('form-save-error');
    if (saveErr) { saveErr.textContent = 'Fel vid sparning: ' + err.message; saveErr.style.display = ''; }
    showToast('Fel: ' + err.message);
    return false;
  }
}

async function toggleInlagd(id, currentValue) {
  const newValue = !currentValue;
  try {
    await pb.collection('cards').update(id, { inlagd: newValue });
    return newValue;
  } catch (err) {
    showToast('Fel: ' + err.message);
    return null;
  }
}

function displayId(id) {
  const num = parseInt((id || '').replace(/\D/g, ''), 10);
  return 'A' + String(num).padStart(5, '0');
}

async function nextId() {
  const cards = await loadCards();
  const nums  = cards.map(c => parseInt(c.id.replace(/\D/g, ''), 10)).filter(n => !isNaN(n));
  const max   = nums.length ? Math.max(...nums) : 0;
  return 'a' + String(max + 1).padStart(14, '0');
}

// ── Auth ──────────────────────────────────────────────────────────────────────
const loginScreen = document.getElementById('login-screen');
const appEl       = document.getElementById('app');

const DEV_MODE = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.protocol === 'file:';

async function initAuth() {
  await _initPbUrl();
  if (DEV_MODE) {
    // file://-protokoll: skippa inloggning direkt (ingen sparfunktion behövs för att kolla UI)
    if (window.location.protocol === 'file:' || pb.authStore.isValid) {
      showApp();
    } else {
      showLogin();
    }
    return;
  }
  if (pb.authStore.isValid && sessionStorage.getItem('ce-session')) {
    showApp();
  } else {
    pb.authStore.clear();
    showLogin();
  }
}

function showApp()   { loginScreen.style.display = 'none';  appEl.style.display = 'block'; }
function showLogin() { loginScreen.style.display = 'flex';  appEl.style.display = 'none'; }

document.getElementById('btn-login').addEventListener('click', async () => {
  const email    = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const errEl    = document.getElementById('login-error');
  errEl.style.display = 'none';

  await _initPbUrl();

  let loginErr = null;
  try {
    await pb.collection('users').authWithPassword(email, password);
  } catch (err) {
    loginErr = err;
  }
  if (loginErr) {
    errEl.textContent = 'Fel email eller lösenord.';
    errEl.style.display = 'block';
  } else {
    sessionStorage.setItem('ce-session', '1');
    showApp();
    showPage('page-overview');
    renderGrid();
  }
});

document.getElementById('login-password').addEventListener('keydown', e => {
  if (e.key === 'Enter') document.getElementById('btn-login').click();
});

document.getElementById('btn-logout').addEventListener('click', () => {
  sessionStorage.removeItem('ce-session');
  pb.authStore.clear();
  showLogin();
});

// ── Theme ─────────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  document.body.classList.remove('theme-dark', 'theme-light');
  if (theme === 'dark' || theme === 'light') document.body.classList.add(`theme-${theme}`);
  localStorage.setItem('ce-theme', theme);
  document.querySelectorAll('.theme-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.theme === theme);
  });
}

applyTheme(localStorage.getItem('ce-theme') || 'standard');

document.querySelectorAll('.theme-btn').forEach(btn => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.theme));
});

function applyFont(font) {
  document.body.style.fontFamily = font === 'default' ? '' : `'${font}', sans-serif`;
  localStorage.setItem('ce-font', font);
  document.querySelectorAll('.font-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.font === font);
  });
}

applyFont(localStorage.getItem('ce-font') || 'default');

document.querySelectorAll('.font-btn').forEach(btn => {
  btn.addEventListener('click', () => applyFont(btn.dataset.font));
});

// ── Navigation ────────────────────────────────────────────────────────────────
const pages   = document.querySelectorAll('.page');
const navBtns = document.querySelectorAll('nav button[data-page]');

const DROPDOWN_PARENTS = {
  'page-add':          'nav-btn-add',
  'page-add-skill':    'nav-btn-add',
  'page-create-card':  'nav-btn-add',
  'page-upload-zip':   'nav-btn-advanced',
  'page-design':       'nav-btn-design',
  'page-gameboard':    'nav-btn-design',
  'page-export':       'nav-btn-advanced',
  'page-zip-list':     'nav-btn-advanced',
  'page-patchnotes':   'nav-btn-patcher',
  'page-suggestions':  'nav-btn-patcher',
};

function showPage(id) {
  pages.forEach(p => p.classList.toggle('active', p.id === id));
  navBtns.forEach(b => b.classList.toggle('active', b.dataset.page === id));

  document.querySelectorAll('.nav-dropdown-btn').forEach(btn => btn.classList.remove('active'));
  const parentId = DROPDOWN_PARENTS[id];
  if (parentId) document.getElementById(parentId).classList.add('active');

  if (id === 'page-overview')        renderGrid();
  if (id === 'page-overview-skills') renderSkillsGrid();
  if (id === 'page-list')            renderCardList();
  if (id === 'page-export')          renderExport();
  if (id === 'page-patchnotes')      renderPatchNotes();
  if (id === 'page-suggestions')     renderSuggestions();
  if (id === 'page-create-card')     ccShow();
  if (id === 'page-add')             ccHide();
}

navBtns.forEach(b => b.addEventListener('click', () => {
  showPage(b.dataset.page);
  closeAllDropdowns();
  if (b.dataset.scroll) {
    setTimeout(() => {
      const el = document.getElementById(b.dataset.scroll);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }
}));

// ── Dropdown toggle ───────────────────────────────────────────────────────────
function closeAllDropdowns() {
  document.querySelectorAll('.nav-dropdown').forEach(d => d.classList.remove('open'));
}

// ── Submenu hover (JS-baserat för pålitlighet) ────────────────────────────────
document.querySelectorAll('.nav-submenu-item').forEach(item => {
  const sub = item.querySelector('.nav-submenu');
  if (!sub) return;
  let leaveTimer;
  item.addEventListener('mouseenter', () => {
    clearTimeout(leaveTimer);
    sub.style.display = 'block';
  });
  item.addEventListener('mouseleave', () => {
    leaveTimer = setTimeout(() => { sub.style.display = ''; }, 80);
  });
  sub.addEventListener('mouseenter', () => clearTimeout(leaveTimer));
  sub.addEventListener('mouseleave', () => {
    leaveTimer = setTimeout(() => { sub.style.display = ''; }, 80);
  });
});

// ── Toast ─────────────────────────────────────────────────────────────────────
const toast = document.getElementById('toast');
let toastTimer;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

// ── Overview ──────────────────────────────────────────────────────────────────
const grid       = document.getElementById('card-grid');
const cardCount      = document.getElementById('card-count');
const searchEl       = document.getElementById('search');
const filterKeywords = document.getElementById('filter-keywords');
const filterType     = document.getElementById('filter-type');
const filterClass    = document.getElementById('filter-class');
const filterRar      = document.getElementById('filter-rarity');
const filterEffect   = document.getElementById('filter-effect');
const filterMana     = document.getElementById('filter-mana');
const filterAttack   = document.getElementById('filter-attack');
const filterHealth   = document.getElementById('filter-health');
let filterInlagd = '';

const CLASS_ORDER = ['Dark', 'Wasteland', 'The Blue', 'Forest', 'Neutral'];

function cardTileHTML(c) {
  const imgSrc = c.artwork?.[0] ? imgUrl(c, 'artwork', 0, c.id === lastUpdatedId, '200x300') : null;

  const imgContent = imgSrc ? `<img src="${imgSrc}" alt="${c.name}">` : `<div class="no-img">🃏</div>`;

  let statsOverlay = '';
  if (c.card_type === 'minion') {
    statsOverlay = `<div class="card-overlay-stats">
      <span class="card-stat-atk">${c.attack ?? '?'}</span>
      <span class="card-stat-hp">${c.health ?? '?'}</span>
    </div>`;
  } else if (c.card_type === 'structure') {
    statsOverlay = `<div class="card-overlay-stats">
      <span class="card-stat-hp">${c.armor ?? '?'}</span>
    </div>`;
  }

  const keywords = (c.keywords || '').split(',').map(k => k.trim()).filter(Boolean);
  const kwHTML = keywords.length
    ? `<div class="card-tile-keywords">${keywords.map(k => `<span class="kw-badge">${k}</span>`).join('')}</div>`
    : '';

  const effectInfo = c.card_type === 'spell' && c.effect_id
    ? `<span style="font-size:10px;color:var(--muted)">${c.effect_id} ${c.effect_value > 0 ? c.effect_value : ''}</span>`
    : c.ability_id ? `<span style="font-size:10px;color:var(--muted)">${c.ability_id} ${c.ability_value > 0 ? c.ability_value : ''}</span>` : '';

  return `
  <div class="card-tile" data-id="${c.id}" title="${c.id}">
    <button class="tile-del" data-del="${c.id}">✕</button>
    <div class="card-tile-img-wrap">
      ${imgContent}
      <div class="card-overlay-mana">${c.mana ?? 0}</div>
      ${statsOverlay}
    </div>
    <div class="card-tile-info">
      <div class="card-tile-name">${c.name}</div>
        <div style="font-size:10px;color:var(--muted)">${displayId(c.id)}</div>
      <div class="card-tile-badges">
        <span class="badge badge-${c.card_type}">${c.card_type}</span>
        <span class="badge badge-${c.rarity}">${c.rarity}</span>
        ${effectInfo}
      </div>
      ${kwHTML}
    </div>
  </div>`;
}

async function renderGrid() {
  grid.innerHTML = `<div class="empty-state">⏳<p>Laddar kort…</p></div>`;
  let cards = await loadCards();

  const q      = searchEl.value.trim().toLowerCase();
  const kw     = filterKeywords.value.trim().toUpperCase();
  const typ    = filterType.value;
  const cls    = filterClass.value;
  const rar    = filterRar.value;
  const eff    = filterEffect.value;
  const mana   = filterMana.value !== '' ? parseInt(filterMana.value) : null;
  const attack = filterAttack.value !== '' ? parseInt(filterAttack.value) : null;
  const health = filterHealth.value !== '' ? parseInt(filterHealth.value) : null;

  if (q)      cards = cards.filter(c => c.name.toLowerCase().includes(q) || c.id.toLowerCase().includes(q) || displayId(c.id).toLowerCase().includes(q));
  if (kw)     cards = cards.filter(c => (c.keywords || '').toUpperCase().includes(kw));
  if (typ)    cards = cards.filter(c => c.card_type === typ);
  if (cls)    cards = cards.filter(c => c.card_class === cls);
  if (rar)    cards = cards.filter(c => c.rarity === rar);
  if (eff)    cards = cards.filter(c => c.effect_id === eff || c.ability_id === eff);
  if (mana   !== null) cards = cards.filter(c => (c.mana ?? 0) <= mana);
  if (attack !== null) cards = cards.filter(c => (c.attack ?? 0) >= attack);
  if (health !== null) cards = cards.filter(c => (c.health ?? 0) >= health);
  if (filterInlagd !== '') cards = cards.filter(c => (c.inlagd ?? false) === (filterInlagd === 'true'));

  cardCount.textContent = `${cards.length} kort`;

  if (!cards.length) {
    grid.innerHTML = `<div class="empty-state">🃏<p>Inga kort hittades.</p></div>`;
    return;
  }

  const TYPE_ORDER = ['minion', 'spell', 'structure'];

  function renderSection(label, sectionCards, anchorId) {
    return `
      <div class="class-section" id="${anchorId}">
        <div class="class-heading">${label} <span class="card-count-small">${sectionCards.length}</span></div>
        <div class="class-grid">${sectionCards.map(cardTileHTML).join('')}</div>
      </div>`;
  }

  if (cls) {
    // Vald klass → gruppera per typ
    grid.innerHTML = TYPE_ORDER
      .map(typ => ({ typ, group: cards.filter(c => c.card_type === typ) }))
      .filter(({ group }) => group.length > 0)
      .map(({ typ, group }) => renderSection(
        `${cls} — ${typ.charAt(0).toUpperCase() + typ.slice(1)}`,
        group,
        `class-${cls.replace(/\s/g,'-')}-${typ}`
      )).join('');
  } else {
    // Alla klasser → gruppera per klass + typ
    grid.innerHTML = CLASS_ORDER.flatMap(cl =>
      TYPE_ORDER
        .map(t => ({ t, group: cards.filter(c => c.card_class === cl && c.card_type === t) }))
        .filter(({ group }) => group.length > 0)
        .map(({ t, group }) => renderSection(
          `${cl} — ${t.charAt(0).toUpperCase() + t.slice(1)}`,
          group,
          `class-${cl.replace(/\s/g,'-')}-${t}`
        ))
    ).join('');
  }

  grid.querySelectorAll('.tile-del').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); confirmDelete(btn.dataset.del); });
  });

  grid.querySelectorAll('.card-tile').forEach(tile => {
    tile.addEventListener('click', () => {
      const card = cards.find(c => c.id === tile.dataset.id);
      if (card) openCardDetail(card);
    });
  });

  // Scrolla till vald klass
  if (cls) {
    const section = document.getElementById(`class-${cls.replace(/\s/g,'-')}`);
    if (section) section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

let searchTimer;
[searchEl, filterKeywords, filterType, filterClass, filterRar, filterEffect, filterMana, filterAttack, filterHealth].forEach(el => {
  el.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(renderGrid, 300); });
});

document.getElementById('inlagd-filter-group').querySelectorAll('.inlagd-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#inlagd-filter-group .inlagd-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    filterInlagd = btn.dataset.inlagd;
    renderGrid();
  });
});

// ── Card detail modal ─────────────────────────────────────────────────────────
const detailModal  = document.getElementById('card-detail-modal');
const detailImages = document.getElementById('detail-images');
const detailName   = document.getElementById('detail-name');
const detailId     = document.getElementById('detail-id');
const detailBadges = document.getElementById('detail-badges');
const detailDesc   = document.getElementById('detail-desc');
const detailStats  = document.getElementById('detail-stats');

document.getElementById('btn-detail-close').addEventListener('click', () => detailModal.classList.remove('open'));
detailModal.addEventListener('click', e => { if (e.target === detailModal) detailModal.classList.remove('open'); });

document.getElementById('btn-detail-edit').addEventListener('click', () => {
  if (!currentDetailCard) return;
  detailModal.classList.remove('open');
  openEditForm(currentDetailCard).catch(err => showToast('Fel vid öppning: ' + err.message));
});

document.getElementById('btn-detail-inlagd').addEventListener('click', async () => {
  if (!currentDetailCard) return;
  const btn = document.getElementById('btn-detail-inlagd');
  btn.disabled = true;
  const newVal = await toggleInlagd(currentDetailCard.id, currentDetailCard.inlagd ?? false);
  btn.disabled = false;
  if (newVal === null) return;
  currentDetailCard.inlagd = newVal;
  updateInlagdUI(newVal);
  showToast(newVal ? '✓ Kort markerat som inlagd' : '✗ Kort markerat som ej inlagd');
  renderGrid();
});

let currentDetailCard = null;

function updateInlagdUI(isInlagd) {
  const statusEl = document.getElementById('detail-inlagd-status');
  const btnEl    = document.getElementById('btn-detail-inlagd');
  if (isInlagd) {
    statusEl.textContent = '✓ Inlagd';
    statusEl.className   = 'inlagd-status-badge is-inlagd';
    btnEl.textContent    = 'Markera ej inlagd';
  } else {
    statusEl.textContent = '✗ Ej inlagd';
    statusEl.className   = 'inlagd-status-badge not-inlagd';
    btnEl.textContent    = 'Markera som inlagd';
  }
}

function openCardDetail(card) {
  currentDetailCard = card;
  // Images
  const artworks = Array.isArray(card.artwork) ? card.artwork : (card.artwork ? [card.artwork] : []);
  const bust  = card.id === lastUpdatedId;
  if (bust) lastUpdatedId = null;
  detailImages.innerHTML = artworks.length
    ? artworks.map((f, i) => `
        <img src="${imgUrl(card, 'artwork', i, bust)}" alt="Variant ${i+1}">
        ${artworks.length > 1 ? `<div class="img-label">Variant ${i+1}</div>` : ''}
      `).join('')
    : '<div style="color:var(--muted);text-align:center;padding:40px">Ingen bild</div>';

  detailName.textContent = card.name;
  detailId.textContent   = `${displayId(card.id)} · ${card.card_class || '-'} · Mana ${card.mana}`;

  detailBadges.innerHTML = `
    <span class="badge badge-${card.card_type}">${card.card_type}</span>
    <span class="badge badge-${card.rarity}">${card.rarity}</span>
    ${card.keywords ? card.keywords.split(',').map(k => `<span class="badge" style="background:#1a2a3a;color:#aac">${k.trim()}</span>`).join('') : ''}
  `;

  detailDesc.textContent = card.description || '—';

  const stats = [];
  if (card.card_type === 'minion') {
    stats.push(['Attack', card.attack ?? '-'], ['Health', card.health ?? '-'],
               ['Subtype', card.subtype || '-'], ['Ability', card.ability_id || '-'],
               ['Trigger', card.ability_trigger || '-'], ['Ability Cost', card.ability_cost ?? 0],
               ['Target Mode', card.ability_target_mode || '-'], ['Targeting', card.ability_targeting_mode || '-'],
               ['Ability Value', card.ability_value ?? 0], ['Draft Tag', card.draft_tag || '-']);
  } else if (card.card_type === 'spell') {
    stats.push(['Effect', card.effect_id || '-'], ['Value', card.effect_value ?? 0],
               ['Target Mode', card.target_mode || '-'], ['Targeting', card.targeting_mode || '-'],
               ['School', card.school || '-'], ['Repeat', `${card.repeat_count ?? 1}x ${card.repeat_mode || ''}`],
               ['Draft Tag', card.draft_tag || '-']);
  } else if (card.card_type === 'structure') {
    stats.push(['Armor', card.armor ?? '-'], ['Subtype', card.subtype || '-'],
               ['Maintenance', card.maintenance_cost ?? 0], ['Ability', card.ability_id || '-'],
               ['Repair Cost', card.repair_cost ?? 0], ['Repair Value', card.repair_value ?? 0],
               ['Trigger', card.trigger_id || '-'], ['Draft Tag', card.draft_tag || '-']);
  }

  detailStats.innerHTML = stats.map(([label, val]) => `
    <div class="stat-row">
      <div class="stat-label">${label}</div>
      <div class="stat-value">${val}</div>
    </div>`).join('');

  updateInlagdUI(card.inlagd ?? false);

  detailModal.classList.add('open');
}

// ── Delete modal ──────────────────────────────────────────────────────────────
const delModal    = document.getElementById('delete-modal');
const delCardName = document.getElementById('del-card-name');
const btnDelCancel = document.getElementById('btn-del-cancel');
const btnDelOk    = document.getElementById('btn-del-ok');
let pendingDelId   = null;
let pendingDelType = 'card';

async function confirmDelete(id) {
  const cards = await loadCards();
  const card  = cards.find(c => c.id === id);
  if (!card) return;
  pendingDelId   = id;
  pendingDelType = 'card';
  delCardName.textContent = `"${card.name}" (${id})`;
  delModal.classList.add('open');
}

function confirmDeleteSkill(id, description) {
  pendingDelId   = id;
  pendingDelType = 'skill';
  delCardName.textContent = description ? `"${description.slice(0, 40)}${description.length > 40 ? '…' : ''}"` : 'detta skill';
  delModal.classList.add('open');
}

btnDelCancel.addEventListener('click', () => delModal.classList.remove('open'));
btnDelOk.addEventListener('click', async () => {
  if (!pendingDelId) return;
  let ok;
  if (pendingDelType === 'skill') {
    ok = await deleteSkill(pendingDelId);
    delModal.classList.remove('open');
    pendingDelId = null;
    if (ok) { showToast('Skill borttaget.'); renderSkillsGrid(); }
  } else {
    ok = await deleteCard(pendingDelId);
    delModal.classList.remove('open');
    pendingDelId = null;
    if (ok) { listAllCards = []; showToast('Kort borttaget.'); renderGrid(); }
  }
});

// ── Keyword picker ────────────────────────────────────────────────────────────
const ALL_KEYWORDS = [
  'AIRBORNE','RANGE','REACH','FIRST_STRIKE','DOUBLE_ATTACK',
  'TWINSTRIKE','CANT_ATTACK','PARRY','IRON_SKIN','POISON','VAMPIRISM',
  'STUN','SCARE','GUARDIAN','STEALTH','CONSUME','RESURRECT','TRANSFORM','POSSESS','ENTHRALL',
  'DEVOUR','SPELL_DISCOUNT','DIES_AFTER_ATTACK','RECOVER','MAGE','MAGE_CHOICE','DODGE'
];
const ALL_KEYWORDS_SET = new Set(ALL_KEYWORDS);
const extraKeywords = new Set(JSON.parse(localStorage.getItem('extraKeywords') || '[]'));

// Alla effecter som spelet stödjer, med svensk förklaring. value = vad "Värde" betyder (null = används inte).
const EFFECT_INFO = {
  'Skada': {
    deal_damage:           ['Gör skada', 'Skada'],
    chain:                 ['Kedjeskada som hoppar vidare', 'Skada'],
    damage_and_cant_block: ['Skada + kan inte blocka', 'Skada'],
    damage_by_mana:        ['Skada lika med din kvarvarande mana', null],
    self_damage_by_attack: ['Minionen skadar sig själv med sitt anfall', null],
    wither:                ['Vissna (tappar styrka)', 'Mängd'],
  },
  'Ta bort': {
    destroy_minion:        ['Förstör en minion (dör som vanligt)', null],
    remove_minion:         ['Ta bort en minion', null],
    vanish:                ['Försvinn (vanish)', null],
    expire:                ['Försvinner efter några turer', 'Turer'],
    polymorph:             ['Förvandla en minion', null],
    destroy_structure:     ['Förstör en structure', null],
  },
  'Läka och förstärka': {
    heal:                  ['Läk', 'Hälsa'],
    buff_minion:           ['Förstärk (+anfall / +hälsa)', 'Bonus'],
    buff_attack_reduce_hp: ['+anfall men −hälsa', 'Mängd'],
    grant_keyword:         ['Ge ett nyckelord', null],
    remove_keyword:        ['Ta bort ett nyckelord', null],
    grant_ability:         ['Ge en förmåga', null],
    trigger_ability:       ['Trigger: utlös en minions förmåga X gånger', 'Gånger (1–9)'],
    clone_minion:          ['Klona en minion', null],
    set_structure_armor:   ['Sätt structurens rustning', 'Rustning'],
    sacrifice_minion_heal: ['Offra en minion och läk', 'Hälsa'],
  },
  'Styra striden': {
    stun:                  ['Bedöva (stun)', null],
    freeze:                ['Frys', null],
    cant_block:            ['Kan inte blocka', 'Turer'],
    interrupt:             ['Avbryt ett anfall', null],
    guard:                 ['Vakta en egen minion', null],
    move_row:              ['Flytta till andra raden', null],
    bounce_minion:         ['Skicka tillbaka till handen', null],
    bounce_after_attack:   ['Tillbaka till handen efter anfall', null],
    switch_sides:          ['Ta kontroll (byter sida)', null],
    vulnerable:            ['Structure tar mer skada (%)', 'Procent'],
    rally:                 ['Anfallare mot coren får +anfall', 'Anfall'],
  },
  'Kort och lek': {
    draw_card:             ['Dra kort', 'Antal'],
    draw_spell:            ['Dra en spell ur leken', 'Antal'],
    search_deck:           ['Sök i leken (välj 1 av 3)', null],
    draw_next_turn:        ['Dra kort nästa tur', 'Antal'],
    kill_draw:             ['Offra en minion och dra kort', 'Antal'],
    discard_random:        ['Kasta slumpade kort', 'Antal'],
    shuffle_to_deck:       ['Blanda in i leken', null],
    duplicate_in_deck:     ['Kopiera kort in i leken', 'Antal'],
    grave_to_deck:         ['Från graven till leken', 'Antal'],
    grave_summon:          ['Kalla fram från graven', null],
    summon_from_hand:      ['Kalla fram från handen', null],
    revive_turn_dead:      ['Återuppliva de som dog i turen', null],
    hand_cost:             ['Ändra kostnad på kort i handen', 'Ändring'],
    copy_cast_spell:       ['Kopiera en spell som kastas', null],
  },
  'Mana': {
    add_mana:              ['Få mana', 'Mana'],
    refund_mana:           ['Få tillbaka mana', null],
    drain_to_mana:         ['Dränera till mana', null],
  },
  'Övrigt': {
    turn_flag:             ['Specialregel för turen', 'Värde'],
    resurrect_as_token:    ['Återuppstå som token', null],
  },
};
const EFFECT_META = Object.fromEntries(Object.values(EFFECT_INFO).flatMap(g => Object.entries(g)));
const EFFECT_GROUPS = Object.entries(EFFECT_INFO).map(([group, items]) => ({ group, items: Object.keys(items) }));

function buildEffectOptions() {
  let html = '<option value="">— ingen —</option>';
  for (const { group, items } of EFFECT_GROUPS) {
    html += `<optgroup label="${group}">`;
    for (const id of items) html += `<option value="${id}">${EFFECT_META[id][0]} · ${id}</option>`;
    html += '</optgroup>';
  }
  return html;
}

['[name="ability_id"]','[name="effect_id"]','[name="s_ability_id"]','[name="trigger_id"]'].forEach(sel => {
  document.querySelectorAll(sel).forEach(el => { el.innerHTML = buildEffectOptions(); });
});

const NO_AUTO_EFFECTS = new Set(['remove_minion', 'chain']);

function syncTargetingModeOptions(effectSel, targetingSel) {
  const effect = effectSel.value;
  const autoOpt = targetingSel.querySelector('option[value="auto"]');
  if (NO_AUTO_EFFECTS.has(effect)) {
    if (autoOpt) {
      if (targetingSel.value === 'auto') targetingSel.value = 'explicit';
      autoOpt.remove();
    }
  } else if (!autoOpt) {
    const opt = document.createElement('option');
    opt.value = 'auto';
    opt.textContent = 'auto';
    targetingSel.appendChild(opt);
  }
}

[
  ['[name="effect_id"]',    '[name="targeting_mode"]'],
  ['[name="ability_id"]',   '[name="ability_targeting_mode"]'],
  ['[name="s_ability_id"]', '[name="s_ability_targeting_mode"]'],
].forEach(([effectSel, targetingSel]) => {
  const eff = document.querySelector(effectSel);
  const tgt = document.querySelector(targetingSel);
  if (!eff || !tgt) return;
  eff.addEventListener('change', () => syncTargetingModeOptions(eff, tgt));
});

// ── Vanish ability defaults ───────────────────────────────
{
  const abilityIdSel = document.querySelector('[name="ability_id"]');
  if (abilityIdSel) {
    abilityIdSel.addEventListener('change', () => {
      if (abilityIdSel.value !== 'vanish') return;
      const triggerSel  = document.querySelector('[name="ability_trigger"]');
      const targetSel   = document.querySelector('[name="ability_target_mode"]');
      const targModeSel = document.querySelector('[name="ability_targeting_mode"]');
      if (triggerSel)  triggerSel.value  = 'on_attack';
      if (targetSel)   targetSel.value   = 'self';
      if (targModeSel) targModeSel.value = 'auto';
    });
  }
}

// ── Passive arg UI (pack_buff) ────────────────────────────

function buildPassiveArgUI(passiveId, container, hiddenInput, initialValue = '') {
  container.innerHTML = '';
  const argRow  = document.getElementById('passive-arg-row');
  const capWrap = document.getElementById('passive-cap-wrap');
  const valLabel = document.getElementById('passive-value-label');

  if (argRow)  argRow.style.display  = passiveId ? '' : 'none';
  if (capWrap) capWrap.style.display = passiveId === 'pack_buff' ? '' : 'none';
  if (valLabel) {
    valLabel.textContent = passiveId === 'spell_discount' ? 'Minskning (1–7)' : 'Per-Minion Bonus';
  }

  if (passiveId !== 'pack_buff') {
    // Övriga passiver (tribe_aura, full_health …) har sin inställning som text
    hiddenInput.value = initialValue;
    if (!passiveId) return;
    container.innerHTML = `<input class="pa-raw" spellcheck="false" placeholder="t.ex. atk:skeleton">`;
    const input = container.querySelector('.pa-raw');
    input.value = initialValue;
    input.addEventListener('input', () => { hiddenInput.value = input.value.trim(); });
    return;
  }

  // Parse initial: "stat" or "stat:subtype"
  let initStat = 'atk', initSub = '';
  if (initialValue) {
    const parts = initialValue.split(':');
    initStat = parts[0] || 'atk';
    initSub  = parts[1] || '';
  }

  const row = document.createElement('div');
  row.className = 'field-row';

  const statWrap = document.createElement('div');
  statWrap.className = 'field';
  statWrap.innerHTML = `<label>Stat</label>
    <select class="pa-stat">
      <option value="atk"${initStat==='atk'?' selected':''}>atk</option>
      <option value="hp"${initStat==='hp'?' selected':''}>hp</option>
      <option value="both"${initStat==='both'?' selected':''}>both</option>
    </select>`;

  const subWrap = document.createElement('div');
  subWrap.className = 'field';
  subWrap.innerHTML = `<label>Subtype filter (tom = alla)</label>
    <input class="pa-sub" type="text" placeholder="skeleton" value="${initSub}">`;

  row.appendChild(statWrap);
  row.appendChild(subWrap);
  container.appendChild(row);

  const compose = () => {
    const stat = container.querySelector('.pa-stat').value;
    const sub  = container.querySelector('.pa-sub').value.trim().toLowerCase();
    hiddenInput.value = sub ? `${stat}:${sub}` : stat;
  };
  container.querySelectorAll('.pa-stat,.pa-sub').forEach(el => {
    el.addEventListener('change', compose);
    el.addEventListener('input', compose);
  });
  compose();
}

function reloadPassiveArgUI() {
  const passiveSel = document.querySelector('#passive_id');
  const container  = document.querySelector('#passive-arg-ui');
  const hidden     = document.querySelector('#passive_arg_hidden');
  if (!passiveSel || !container || !hidden) return;
  buildPassiveArgUI(passiveSel.value, container, hidden, hidden.value);
}

{
  const passiveSel = document.querySelector('#passive_id');
  if (passiveSel) {
    passiveSel.addEventListener('change', () => {
      const container = document.querySelector('#passive-arg-ui');
      const hidden    = document.querySelector('#passive_arg_hidden');
      if (container && hidden) buildPassiveArgUI(passiveSel.value, container, hidden, '');
    });
    // initial render
    reloadPassiveArgUI();
  }
}

// ── Dynamic effect_arg UI ─────────────────────────────────

const ARG_SETUPS = [
  {
    effectSel:    '[name="effect_id"]',
    targetingSel: '[name="targeting_mode"]',
    argInput:     '#spell-effect-arg',
    uiContainer:  '#spell-arg-ui',
    filterInput:  '#spell-target-filter',
    filterUI:     '#spell-filter-ui',
    context:      'spell',
  },
  {
    effectSel:    '[name="ability_id"]',
    targetingSel: '[name="ability_targeting_mode"]',
    argInput:     '#minion-ability-arg',
    uiContainer:  '#minion-arg-ui',
    filterInput:  '#minion-target-filter',
    filterUI:     '#minion-filter-ui',
    context:      'ability',
  },
  {
    effectSel:    '[name="s_ability_id"]',
    targetingSel: '[name="s_ability_targeting_mode"]',
    argInput:     '#structure-ability-arg',
    uiContainer:  '#structure-arg-ui',
    filterInput:  '#structure-target-filter',
    filterUI:     '#structure-filter-ui',
    context:      'ability',
  },
];

const FX_OPTIONS = ['fire','void','poison','burst','ice','blood','holy','shadow','shock'];
const ABILITY_EFFECTS = new Set(['deal_damage','heal','remove_minion','draw_card','draw_spell','buff_minion']);

// context: 'spell' = effect_arg (FX direkt), 'ability' = ability_arg (discard-kostnad + FX)
function buildArgUI(effectId, targetingMode, container, argInput, initialValue = '', context = 'ability') {
  container.innerHTML = '';
  const raw = initialValue || '';

  // Restore value field visibility (may have been hidden by a previous vanish selection)
  const _valueWrapId = context === 'spell' ? 'effect-value-wrap'
                     : context === 'structure' ? 's-ability-value-wrap'
                     : 'ability-value-wrap';
  const _vWrap = document.getElementById(_valueWrapId);
  if (_vWrap) _vWrap.style.display = '';

  // ── grant_keyword ───────────────────────────────────────────────────────
  if (effectId === 'grant_keyword') {
    const ALL_KEYWORDS = ['AIRBORNE','DASH','RANGE','REACH','DOUBLE_ATTACK','FIRST_STRIKE','TWINSTRIKE',
      'PARRY','IRON_SKIN','POISON','VAMPIRISM','STEALTH','LURKER','INFEST','SCARE','CHAIN',
      'CONSUME','SURGE','MANA_LEECH','RESURRECT','TRANSFORM','POSSESS','ENTHRALL','DEVOUR',
      'SPELL_DISCOUNT','DIES_AFTER_ATTACK','RECOVER','CANT_ATTACK','MAGE','MAGE_CHOICE','DODGE'];
    const opts = ALL_KEYWORDS.map(k => `<option value="${k}">${k}</option>`).join('');
    container.innerHTML = `
      <div class="field" style="min-width:160px">
        <label style="font-size:12px">Keyword att ge</label>
        <select class="arg-kw">${opts}</select>
      </div>`;
    container.querySelector('.arg-kw').value = raw.trim().toUpperCase() || 'AIRBORNE';
    container.querySelector('.arg-kw').addEventListener('change', e => {
      argInput.value = e.target.value;
    });
    argInput.value = container.querySelector('.arg-kw').value;
    if (_vWrap) _vWrap.style.display = 'none';
    return;
  }

  // ── kill_draw ───────────────────────────────────────────────────────────
  if (effectId === 'kill_draw') {
    container.innerHTML = `
      <div class="field">
        <label style="font-size:12px">Subtype att offra <span style="color:var(--muted)">(lämna tomt = alla egna minions)</span></label>
        <input class="arg-subtype" placeholder="t.ex. skeleton">
      </div>`;
    container.querySelector('.arg-subtype').value = raw;
    container.querySelector('.arg-subtype').addEventListener('input', e => {
      argInput.value = e.target.value.trim().toLowerCase();
    });
    argInput.value = raw;
    return;
  }

  // ── buff_minion ──────────────────────────────────────────────────────────────
  if (effectId === 'buff_minion') {
    // Ability-context kan ha "cost:discard:N:stat[:temp[:sub]]"
    let hasCost = false, costCount = 1, statRaw = raw;
    if (context === 'ability' && raw.startsWith('cost:')) {
      hasCost = true;
      const p = raw.split(':');
      costCount = parseInt(p[2], 10) || 1;
      statRaw = p.slice(3).join(':');
    }
    const sp = statRaw.split(':');
    const isSplit = sp[0] === 'split';
    const initStat = ['atk','hp','both','split'].includes(sp[0]) ? sp[0] : 'atk';
    const initSplitAtk = isSplit ? (parseInt(sp[1], 10) || 0) : 0;
    const initSplitHp  = isSplit ? (parseInt(sp[2], 10) || 0) : 0;
    const initTemp = isSplit ? (sp[3] === 'temp') : (sp[1] === 'temp');
    const initSub  = isSplit
      ? (sp[3] === 'temp' ? (sp[4] || '') : (sp[3] || ''))
      : (initTemp ? (sp[2] || '') : (sp[1] || ''));

    const costBlock = context === 'ability' ? `
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px;align-items:flex-end">
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Kostnad (utöver mana)</label>
          <select class="arg-cost-type">
            <option value="mana">Ingen extra kostnad</option>
            <option value="discard">Kasta kort (discard)</option>
          </select>
        </div>
        <div class="field arg-discard-count-wrap" style="flex:0 0 auto;min-width:80px">
          <label style="font-size:12px">Antal kort</label>
          <input class="arg-discard-count" type="number" min="1" max="5" value="${costCount}">
        </div>
      </div>` : '';

    container.innerHTML = costBlock + `
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1;min-width:120px">
          <label style="font-size:12px">Stat att buffa</label>
          <select class="arg-stat">
            <option value="atk">atk (attack)</option>
            <option value="hp">hp (hälsa)</option>
            <option value="both">both (båda)</option>
            <option value="split">split (olika per stat)</option>
          </select>
        </div>
        <div class="field arg-split-wrap" style="flex:1;min-width:180px;display:none">
          <label style="font-size:12px">+atk &nbsp;/&nbsp; +hp</label>
          <div style="display:flex;gap:6px">
            <input class="arg-split-atk" type="number" placeholder="+atk" style="width:70px">
            <input class="arg-split-hp"  type="number" placeholder="+hp"  style="width:70px">
          </div>
        </div>
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Varaktighet</label>
          <select class="arg-duration">
            <option value="permanent">permanent</option>
            <option value="temp">till slut av tur</option>
          </select>
        </div>
        <div class="field" style="flex:2;min-width:140px">
          <label style="font-size:12px">Subtype filter <span style="color:var(--muted)">(valfritt, t.ex. goblin)</span></label>
          <input class="arg-subtype" placeholder="lämna tomt = alla">
        </div>
      </div>`;

    container.querySelector('.arg-stat').value     = initStat;
    container.querySelector('.arg-duration').value = initTemp ? 'temp' : 'permanent';
    container.querySelector('.arg-subtype').value  = initSub;
    if (isSplit) {
      container.querySelector('.arg-split-atk').value = initSplitAtk;
      container.querySelector('.arg-split-hp').value  = initSplitHp;
      container.querySelector('.arg-split-wrap').style.display = '';
    }

    if (context === 'ability') {
      const costSel   = container.querySelector('.arg-cost-type');
      const countWrap = container.querySelector('.arg-discard-count-wrap');
      costSel.value = hasCost ? 'discard' : 'mana';
      countWrap.style.display = hasCost ? '' : 'none';
    }

    const valueWrapId = context === 'spell' ? 'effect-value-wrap'
                      : context === 'structure' ? 's-ability-value-wrap'
                      : 'ability-value-wrap';
    const composeBuff = () => {
      const stat      = container.querySelector('.arg-stat').value;
      const dur       = container.querySelector('.arg-duration').value;
      const sub       = container.querySelector('.arg-subtype').value.trim().toLowerCase();
      const splitWrap = container.querySelector('.arg-split-wrap');
      splitWrap.style.display = stat === 'split' ? '' : 'none';
      const vWrap = document.getElementById(valueWrapId);
      if (vWrap) vWrap.style.display = stat === 'split' ? 'none' : '';

      let statStr;
      if (stat === 'split') {
        const a = parseInt(container.querySelector('.arg-split-atk').value, 10) || 0;
        const h = parseInt(container.querySelector('.arg-split-hp').value,  10) || 0;
        const sp2 = ['split', a, h];
        if (dur === 'temp') sp2.push('temp');
        if (sub) sp2.push(sub);
        statStr = sp2.join(':');
      } else {
        const sp2 = [stat];
        if (dur === 'temp') sp2.push('temp');
        if (sub) sp2.push(sub);
        statStr = sp2.join(':');
      }

      if (context === 'ability') {
        const costSel   = container.querySelector('.arg-cost-type');
        const countWrap = container.querySelector('.arg-discard-count-wrap');
        const countEl   = container.querySelector('.arg-discard-count');
        if (costSel.value === 'discard') {
          const n = Math.max(1, parseInt(countEl.value, 10) || 1);
          argInput.value = `cost:discard:${n}:${statStr}`;
          countWrap.style.display = '';
        } else {
          argInput.value = statStr;
          countWrap.style.display = 'none';
        }
      } else {
        argInput.value = statStr;
      }
    };
    container.querySelectorAll('.arg-stat,.arg-duration,.arg-subtype,.arg-cost-type,.arg-discard-count,.arg-split-atk,.arg-split-hp').forEach(el => {
      el.addEventListener('change', composeBuff);
      el.addEventListener('input',  composeBuff);
    });
    composeBuff();
    return;
  }

  // ── vanish ───────────────────────────────────────────────────────────────
  if (effectId === 'vanish') {
    // Format: "[cost:discard:N:]duration:X[:fx]"
    let hasCost = false, costCount = 1, initDur = '1', initFx = '';
    let remaining = raw;
    if (context === 'ability' && raw.startsWith('cost:')) {
      hasCost = true;
      const p = raw.split(':');
      costCount = parseInt(p[2], 10) || 1;
      remaining = p.slice(3).join(':');
    }
    if (remaining.startsWith('duration:')) {
      const p = remaining.split(':');
      initDur = p[1] || '1';
      initFx  = p[2] || '';
    }

    const valueWrapId = context === 'spell' ? 'effect-value-wrap'
                      : context === 'structure' ? 's-ability-value-wrap'
                      : 'ability-value-wrap';
    const vWrap = document.getElementById(valueWrapId);
    if (vWrap) vWrap.style.display = 'none';

    const fxOpts = FX_OPTIONS.map(f => `<option value="${f}">${f}</option>`).join('');
    const costBlock = context === 'ability' ? `
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px;align-items:flex-end">
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Kostnad (utöver mana)</label>
          <select class="arg-cost-type">
            <option value="mana">Ingen extra kostnad</option>
            <option value="discard">Kasta kort (discard)</option>
          </select>
        </div>
        <div class="field arg-discard-count-wrap" style="flex:0 0 auto;min-width:80px">
          <label style="font-size:12px">Antal kort</label>
          <input class="arg-discard-count" type="number" min="1" max="5" value="${costCount}">
        </div>
      </div>` : '';

    container.innerHTML = costBlock + `
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Varaktighet</label>
          <select class="arg-vanish-dur">
            <option value="1">1 tur</option>
            <option value="2">2 turer</option>
            <option value="permanent">permanent</option>
          </select>
        </div>
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Animering (FX)</label>
          <select class="arg-fx">
            <option value="">— ingen —</option>
            ${fxOpts}
          </select>
        </div>
      </div>`;

    container.querySelector('.arg-vanish-dur').value = initDur;
    container.querySelector('.arg-fx').value = initFx;

    if (context === 'ability') {
      const costSel   = container.querySelector('.arg-cost-type');
      const countWrap = container.querySelector('.arg-discard-count-wrap');
      costSel.value = hasCost ? 'discard' : 'mana';
      countWrap.style.display = hasCost ? '' : 'none';
    }

    const composeVanish = () => {
      const dur    = container.querySelector('.arg-vanish-dur').value;
      const fx     = container.querySelector('.arg-fx').value;
      const durStr = fx ? `duration:${dur}:${fx}` : `duration:${dur}`;
      if (context === 'ability') {
        const costSel   = container.querySelector('.arg-cost-type');
        const countWrap = container.querySelector('.arg-discard-count-wrap');
        const countEl   = container.querySelector('.arg-discard-count');
        if (costSel.value === 'discard') {
          const n = Math.max(1, parseInt(countEl.value, 10) || 1);
          argInput.value = `cost:discard:${n}:${durStr}`;
          countWrap.style.display = '';
        } else {
          argInput.value = durStr;
          countWrap.style.display = 'none';
        }
      } else {
        argInput.value = durStr;
      }
    };

    container.querySelectorAll('.arg-vanish-dur,.arg-fx,.arg-cost-type,.arg-discard-count').forEach(el => {
      el.addEventListener('change', composeVanish);
      el.addEventListener('input',  composeVanish);
    });
    composeVanish();
    return;
  }

  // ── Effekter med FX-animering ─────────────────────────────────────────────
  if (ABILITY_EFFECTS.has(effectId)) {
    // Spell: effect_arg = FX direkt
    // Ability: ability_arg = FX, eller "cost:discard:N[:fx]"
    let hasCost = false, costCount = 1, initFx = '';
    if (context === 'ability') {
      if (raw.startsWith('cost:')) {
        hasCost = true;
        const p = raw.split(':');
        costCount = parseInt(p[2], 10) || 1;
        initFx = p[3] || '';
      } else {
        initFx = raw;
      }
    } else {
      // spell: dela upp i FX-del och splash-del
      if (raw.includes('|')) {
        const [fxPart, splashPart] = raw.split('|');
        initFx = fxPart;
      } else if (raw.startsWith('splash:')) {
        initFx = '';
      } else {
        initFx = raw;
      }
    }

    // Parsa range, splash och push från raw
    const rangeMatch = raw.match(/range:(\d+):(\d+)/);
    const initRangeEnabled = !!rangeMatch;
    const initRangeMin = rangeMatch ? rangeMatch[1] : '1';
    const initRangeMax = rangeMatch ? rangeMatch[2] : '6';
    const splashMatch = raw.match(/splash:(\d+):([a-z_]+)/);
    const initSplashEnabled = !!splashMatch;
    const initSplashAmount  = splashMatch ? splashMatch[1] : '1';
    const initSplashTarget  = splashMatch ? splashMatch[2] : 'enemy_hero';
    const initPushEnabled   = raw.split('|').map(s => s.trim()).includes('push');

    // draw_card / draw_spell har ingen FX-animation → visa bara discard (abilities) eller inget (spell)
    const hasFx = !['draw_card','draw_spell'].includes(effectId);
    const fxOpts = FX_OPTIONS.map(f => `<option value="${f}">${f}</option>`).join('');
    const fxBlock = hasFx ? `
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Animering (FX)</label>
          <select class="arg-fx">
            <option value="">— ingen —</option>
            ${fxOpts}
          </select>
        </div>` : '';

    const costBlock = context === 'ability' ? `
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:8px;align-items:flex-end">
        <div class="field" style="flex:1;min-width:140px">
          <label style="font-size:12px">Kostnad (utöver mana)</label>
          <select class="arg-cost-type">
            <option value="mana">Ingen extra kostnad</option>
            <option value="discard">Kasta kort (discard)</option>
          </select>
        </div>
        <div class="field arg-discard-count-wrap" style="flex:0 0 auto;min-width:80px">
          <label style="font-size:12px">Antal kort</label>
          <input class="arg-discard-count" type="number" min="1" max="5" value="${costCount}">
        </div>
      </div>` : '';

    // Extra-block: bara för deal_damage
    const rangeBlock = effectId === 'deal_damage' ? `
      <div style="margin-top:10px;padding:8px;border:1px solid var(--border,#444);border-radius:6px;background:var(--bg2,#1a1a2e)">
        <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" class="arg-range-enable" ${initRangeEnabled ? 'checked' : ''}>
          <strong>Slumpad skada (range)</strong>
        </label>
        <div class="arg-range-fields" style="display:${initRangeEnabled ? 'flex' : 'none'};gap:10px;flex-wrap:wrap;margin-top:8px;align-items:flex-end">
          <div class="field" style="flex:0 0 auto;min-width:70px">
            <label style="font-size:12px">Min</label>
            <input class="arg-range-min" type="number" min="1" max="99" value="${initRangeMin}">
          </div>
          <div class="field" style="flex:0 0 auto;min-width:70px">
            <label style="font-size:12px">Max</label>
            <input class="arg-range-max" type="number" min="1" max="99" value="${initRangeMax}">
          </div>
          <span style="color:var(--muted,#888);font-size:12px;align-self:flex-end;padding-bottom:4px">effect_value ignoreras när range är aktivt</span>
        </div>
      </div>` : '';

    const splashTargetOpts = ['enemy_hero','friendly_hero','enemy_minion','friendly_minion','any_target']
      .map(t => `<option value="${t}">${t}</option>`).join('');
    const splashBlock = effectId === 'deal_damage' ? `
      <div style="margin-top:10px;padding:8px;border:1px solid var(--border,#444);border-radius:6px;background:var(--bg2,#1a1a2e)">
        <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer">
          <input type="checkbox" class="arg-splash-enable" ${initSplashEnabled ? 'checked' : ''}>
          <strong>Splash-skada</strong>
        </label>
        <div class="arg-splash-fields" style="display:${initSplashEnabled ? 'flex' : 'none'};gap:10px;flex-wrap:wrap;margin-top:8px;align-items:flex-end">
          <div class="field" style="flex:0 0 auto;min-width:70px">
            <label style="font-size:12px">Skada</label>
            <input class="arg-splash-amount" type="number" min="1" max="20" value="${initSplashAmount}">
          </div>
          <div class="field" style="flex:1;min-width:160px">
            <label style="font-size:12px">Mål</label>
            <select class="arg-splash-target">${splashTargetOpts}</select>
          </div>
        </div>
        <label style="font-size:12px;display:flex;align-items:center;gap:6px;cursor:pointer;margin-top:8px">
          <input type="checkbox" class="arg-push-enable" ${initPushEnabled ? 'checked' : ''}>
          <strong>Push to backline</strong>
          <span style="color:var(--muted,#888);font-weight:normal">— skjut tillbaka minion till backline</span>
        </label>
      </div>` : '';

    if (!costBlock && !hasFx && !splashBlock && !rangeBlock) { argInput.value = ''; return; }

    container.innerHTML = costBlock + (hasFx || fxBlock ? `
      <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
        ${fxBlock}
      </div>` : '') + (rangeBlock || '') + splashBlock;

    if (hasFx) container.querySelector('.arg-fx').value = initFx;
    if (splashBlock) container.querySelector('.arg-splash-target').value = initSplashTarget;

    if (context === 'ability') {
      const costSel   = container.querySelector('.arg-cost-type');
      const countWrap = container.querySelector('.arg-discard-count-wrap');
      costSel.value = hasCost ? 'discard' : 'mana';
      countWrap.style.display = hasCost ? '' : 'none';
    }

    const composeFx = () => {
      const fx = hasFx ? (container.querySelector('.arg-fx')?.value || '') : '';

      const parts = [fx];
      if (rangeBlock && container.querySelector('.arg-range-enable')?.checked) {
        const mn = parseInt(container.querySelector('.arg-range-min')?.value, 10) || 1;
        const mx = parseInt(container.querySelector('.arg-range-max')?.value, 10) || 6;
        parts.push(`range:${mn}:${mx}`);
      }
      if (splashBlock) {
        if (container.querySelector('.arg-splash-enable')?.checked) {
          const amt = parseInt(container.querySelector('.arg-splash-amount')?.value, 10) || 1;
          const tgt = container.querySelector('.arg-splash-target')?.value || 'enemy_hero';
          parts.push(`splash:${amt}:${tgt}`);
        }
        if (container.querySelector('.arg-push-enable')?.checked) {
          parts.push('push');
        }
      }
      const composed = parts.filter(Boolean).join('|');

      if (context === 'ability') {
        const costSel   = container.querySelector('.arg-cost-type');
        const countWrap = container.querySelector('.arg-discard-count-wrap');
        const countEl   = container.querySelector('.arg-discard-count');
        if (costSel.value === 'discard') {
          const n = Math.max(1, parseInt(countEl.value, 10) || 1);
          argInput.value = fx ? `cost:discard:${n}:${fx}${composed.slice(fx.length)}` : `cost:discard:${n}${composed ? '|' + composed : ''}`;
          countWrap.style.display = '';
        } else {
          argInput.value = composed;
          countWrap.style.display = 'none';
        }
      } else {
        argInput.value = composed;
      }
    };
    if (rangeBlock) {
      container.querySelector('.arg-range-enable').addEventListener('change', e => {
        container.querySelector('.arg-range-fields').style.display = e.target.checked ? 'flex' : 'none';
        composeFx();
      });
    }

    if (splashBlock) {
      container.querySelector('.arg-splash-enable').addEventListener('change', e => {
        container.querySelector('.arg-splash-fields').style.display = e.target.checked ? 'flex' : 'none';
        composeFx();
      });
      container.querySelector('.arg-push-enable').addEventListener('change', composeFx);
    }

    container.querySelectorAll('.arg-fx,.arg-cost-type,.arg-discard-count,.arg-range-min,.arg-range-max,.arg-splash-amount,.arg-splash-target').forEach(el => {
      el.addEventListener('change', composeFx);
      el.addEventListener('input',  composeFx);
    });
    composeFx();
    return;
  }

  argInput.value = initialValue;
}

function buildFilterUI(_targetingMode, filterContainer, filterInput, initialValue = '') {
  // Spelet förstår: atk/hp med jämförelse (atk<=2), attacking>0, blocked>0, frozen_turns>0,
  // cant_block_turns<1, kw:X / no_kw:X och "other"
  filterInput.value = initialValue;
  filterContainer.innerHTML = `
    <div class="field" style="margin-top:8px">
      <label style="font-size:12px">Bara mål som … <span style="color:var(--muted)">(valfritt)</span></label>
      <input class="fil-raw" spellcheck="false" placeholder="tomt = alla mål · t.ex. atk<=2 · attacking>0 · no_kw:AIRBORNE">
    </div>`;
  const input = filterContainer.querySelector('.fil-raw');
  input.value = initialValue;
  input.addEventListener('input', () => { filterInput.value = input.value.trim(); });
}

function setupArgUI({ effectSel, targetingSel, argInput: argInputSel, uiContainer: containerSel, filterInput: filterInputSel, filterUI: filterUISel, context = 'ability' }) {
  const eff         = document.querySelector(effectSel);
  const tgt         = document.querySelector(targetingSel);
  const argInput    = document.querySelector(argInputSel);
  const container   = document.querySelector(containerSel);
  const filterInput = document.querySelector(filterInputSel);
  const filterUI    = document.querySelector(filterUISel);
  if (!eff || !tgt || !argInput || !container) return;

  const refresh = () => {
    buildArgUI(eff.value, tgt.value, container, argInput, '', context);
    if (filterInput && filterUI) buildFilterUI(tgt.value, filterUI, filterInput, filterInput.value);
  };
  eff.addEventListener('change', refresh);
  refresh();
}

ARG_SETUPS.forEach(setupArgUI);

function reloadArgUI(effectSel, targetingSel, argInputSel, containerSel, filterInputSel, filterUISel, context = 'ability') {
  const eff         = document.querySelector(effectSel);
  const tgt         = document.querySelector(targetingSel);
  const argInput    = document.querySelector(argInputSel);
  const container   = document.querySelector(containerSel);
  const filterInput = filterInputSel ? document.querySelector(filterInputSel) : null;
  const filterUI    = filterUISel    ? document.querySelector(filterUISel)    : null;
  if (!eff || !tgt || !argInput || !container) return;
  const initial = argInput.value;
  buildArgUI(eff.value, tgt.value, container, argInput, initial, context);
  if (argInput.value !== initial || (initial && !container.innerHTML.trim())) showRawArgInput(container, argInput, initial);
  if (filterInput && filterUI) buildFilterUI(tgt.value, filterUI, filterInput, filterInput.value);
}

// Inställningar som reglagen inte kan visa redigeras som text, så att inget skrivs över
function showRawArgInput(container, argInput, value) {
  argInput.value = value;
  container.innerHTML = `
    <div class="field">
      <label style="font-size:12px">Extra inställning <span style="color:var(--muted)">(visas som text eftersom reglagen inte kan visa den)</span></label>
      <input class="arg-raw" spellcheck="false">
    </div>`;
  const input = container.querySelector('.arg-raw');
  input.value = value;
  input.addEventListener('input', () => { argInput.value = input.value.trim(); });
}

// ─────────────────────────────────────────────────────────

const kwPicker   = document.getElementById('keyword-picker');
const kwDropdown = document.getElementById('kw-dropdown');
const kwAddBtn   = document.getElementById('kw-add-btn');
const kwHidden   = document.getElementById('keywords-hidden');

const transformSection = document.getElementById('transform-section');

function syncKwHidden() {
  kwHidden.value = [...kwPicker.querySelectorAll('.kw-tag.active')]
    .map(t => t.dataset.kw.toUpperCase()).join(', ');
  kwHidden.dispatchEvent(new Event('change'));   // "Skapa kort" ritar om (MAGE → magikula)
  const hasTransform = [...kwPicker.querySelectorAll('.kw-tag.active')]
    .some(t => t.dataset.kwBase === 'TRANSFORM');
  if (transformSection) transformSection.style.display = hasTransform ? '' : 'none';
}

// Keywords som kräver ett numeriskt värde, t.ex. PARRY_50 eller IRON_SKIN_2
const VALUE_KEYWORDS = new Set(['PARRY', 'IRON_SKIN', 'MANA_LEECH', 'ENTHRALL', 'SPELL_DISCOUNT', 'RECOVER']);

function kwBase(kw) {
  return kw.replace(/_\d+$/, '');
}

function createKwPill(kw, active = false) {
  kw = kw.toUpperCase();
  const base = kwBase(kw);
  if (!ALL_KEYWORDS_SET.has(base)) {
    extraKeywords.add(base);
    localStorage.setItem('extraKeywords', JSON.stringify([...extraKeywords]));
  }

  // Hitta befintlig pill via base-keyword (hanterar PARRY_50 → matchar PARRY-pill)
  const existing = kwPicker.querySelector(`[data-kw-base="${CSS.escape(base)}"]`);
  if (existing) {
    if (kw !== base) {
      existing.dataset.kw = kw;
      existing.querySelector('.kw-tag-label').textContent = kw;
    }
    if (active) {
      existing.classList.add('active');
      syncKwHidden();
    }
    return;
  }

  const tag = document.createElement('span');
  tag.className = 'kw-tag' + (active ? ' active' : '');
  tag.dataset.kw = kw;
  tag.dataset.kwBase = base;

  const label = document.createElement('span');
  label.className = 'kw-tag-label';
  label.textContent = kw;
  label.addEventListener('click', () => {
    const isActive = tag.classList.contains('active');
    if (!isActive && base === 'MAGE') {
      // MAGE_N: varje anfall kostar N mana (det man väljer här)
      const raw = prompt('Hur mycket mana kostar varje anfall? (1–10)', '1');
      if (raw === null) return;
      const n = parseInt(raw, 10);
      if (isNaN(n) || n < 1 || n > 10) { alert('Ange ett heltal 1–10.'); return; }
      tag.dataset.kw = `MAGE_${n}`;
      label.textContent = tag.dataset.kw;
    } else if (!isActive && base === 'DODGE') {
      // DODGE_N: N % chans att undvika ett slag. MAGE har 50 % ändå; 0 = ingen dodge alls.
      const raw = prompt('Chans att undvika ett slag, i procent (0–100). MAGE har 50 som grund, 0 tar bort den.', '50');
      if (raw === null) return;
      const n = parseInt(raw, 10);
      if (isNaN(n) || n < 0 || n > 100) { alert('Ange ett heltal 0–100.'); return; }
      tag.dataset.kw = `DODGE_${n}`;
      label.textContent = tag.dataset.kw;
    } else if (isActive && base === 'DODGE') {
      tag.dataset.kw = base;
      label.textContent = base;
    } else if (isActive && base === 'MAGE') {
      tag.dataset.kw = base;
      label.textContent = base;
    } else if (!isActive && VALUE_KEYWORDS.has(base)) {
      const raw = prompt(`Ange värde för ${base} (heltal > 0, t.ex. 50):`);
      if (raw === null) return;
      const n = parseInt(raw, 10);
      if (isNaN(n) || n <= 0) { alert('Ange ett heltal > 0.'); return; }
      tag.dataset.kw = `${base}_${n}`;
      label.textContent = `${base}_${n}`;
    } else if (isActive && VALUE_KEYWORDS.has(base)) {
      tag.dataset.kw = base;
      label.textContent = base;
    }
    tag.classList.toggle('active');
    syncKwHidden();
  });

  const rm = document.createElement('button');
  rm.type = 'button';
  rm.className = 'kw-tag-remove';
  rm.textContent = '×';
  rm.addEventListener('click', () => {
    if (!confirm(`Ta bort "${base}" från listan?`)) return;
    tag.remove();
    syncKwHidden();
  });

  tag.appendChild(label);
  tag.appendChild(rm);
  kwPicker.appendChild(tag);
}

ALL_KEYWORDS.forEach(kw => createKwPill(kw));


function closeKwDropdown() {
  kwDropdown.hidden = true;
  kwAddBtn.textContent = '+ Lägg till';
  kwAddBtn.classList.remove('active');
}

async function openKwDropdown() {
  kwDropdown.hidden = false;
  kwAddBtn.textContent = '× Stäng';
  kwAddBtn.classList.add('active');
  kwDropdown.innerHTML = '<span class="kw-dropdown-empty">Laddar…</span>';
  const data = await pb.collection('game_docs').getFullList({ sort: 'title', filter: `category = "keyword"`, requestKey: null }).catch(() => []);
  const titles = data.map(d => d.title);
  kwDropdown.innerHTML = '';
  if (!titles.length) {
    const e = document.createElement('span');
    e.className = 'kw-dropdown-empty';
    e.textContent = 'Inga keywords i speldesign ännu';
    kwDropdown.appendChild(e);
    return;
  }
  titles.forEach(kw => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'kw-dropdown-item';
    item.textContent = kw;
    item.addEventListener('click', () => {
      // Valt i listan = valt på kortet direkt (MAGE byter då vapnet till magikulan).
      // Nyckelord som kräver en siffra väljs fortfarande genom att klicka på knappen.
      // MAGE och nyckelord med siffra: klicka på knappen så frågar den efter siffran
      const up = kw.toUpperCase().replace(/ /g, '_');
      const b = kwBase(up);
      if (b === 'MAGE' || VALUE_KEYWORDS.has(b)) {
        createKwPill(kw);
        kwPicker.querySelector(`[data-kw-base="${CSS.escape(b)}"] .kw-tag-label`)?.click();
      } else {
        createKwPill(kw, true);
      }
      closeKwDropdown();
    });
    kwDropdown.appendChild(item);
  });
}

kwAddBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!kwDropdown.hidden) { closeKwDropdown(); return; }
  openKwDropdown();
});

document.addEventListener('click', (e) => {
  if (!kwDropdown.hidden && !kwDropdown.contains(e.target) && e.target !== kwAddBtn) {
    closeKwDropdown();
  }
});

function resetKeywords() {
  kwPicker.innerHTML = '';
  ALL_KEYWORDS.forEach(kw => createKwPill(kw));
  extraKeywords.forEach(kw => createKwPill(kw));
  kwHidden.value = '';
  closeKwDropdown();
}

// ── Duplicate check ───────────────────────────────────────────────────────────
let allCards = [];

async function refreshAllCards() {
  allCards = await loadCards();
}

function setFieldError(inputEl, msg) {
  inputEl.style.borderColor = msg ? 'var(--danger)' : '';
  let hint = inputEl.nextElementSibling;
  if (hint && hint.classList.contains('field-error')) hint.remove();
  if (msg) {
    const el = document.createElement('span');
    el.className = 'field-error';
    el.textContent = msg;
    inputEl.after(el);
  }
}

function checkDuplicateId(val) {
  if (!val) return;
  const dup = allCards.find(c => c.id.toLowerCase() === val.toLowerCase());
  setFieldError(document.getElementById('field-id'), dup ? `ID "${val}" är redan taget` : null);
}

function checkDuplicateName(val) {
  if (!val) return;
  const dup = allCards.find(c => c.name.toLowerCase() === val.toLowerCase());
  const el  = document.querySelector('input[name="name"]');
  setFieldError(el, dup ? `Namn "${val}" är redan taget (${dup.id})` : null);
}

// ── Add Card form ─────────────────────────────────────────────────────────────
const form            = document.getElementById('card-form');
const typeSelect      = document.getElementById('field-card_type');
const artworkInput    = document.getElementById('artwork-input');
const artworkPreview  = document.getElementById('artwork-preview');
const artworkFilename = document.getElementById('artwork-filename');
const artworkInput2    = document.getElementById('artwork-input-2');
const artworkPreview2  = document.getElementById('artwork-preview-2');
const artworkFilename2 = document.getElementById('artwork-filename-2');
const artwork2Wrap     = document.getElementById('artwork2-wrap');
const artworkLabel1    = document.getElementById('artwork-label-1');

let selectedImageFile  = null;
let selectedImageFile2 = null;
let lastUpdatedId      = null;

function setupArtworkUpload(input, preview, filenameEl, slot) {
  preview.addEventListener('click', () => input.click());
  input.addEventListener('change', () => {
    const file = input.files[0];
    if (!file) return;
    if (slot === 1) selectedImageFile  = file;
    else            selectedImageFile2 = file;
    filenameEl.textContent = file.name;
    const reader = new FileReader();
    reader.onload = e => { preview.innerHTML = `<img src="${e.target.result}" alt="preview">`; };
    reader.readAsDataURL(file);
  });
}

setupArtworkUpload(artworkInput,  artworkPreview,  artworkFilename,  1);
setupArtworkUpload(artworkInput2, artworkPreview2, artworkFilename2, 2);

typeSelect.addEventListener('change', updateTypeSections);

function updateTypeSections() {
  const t = typeSelect.value;
  document.querySelectorAll('.type-section').forEach(s => {
    s.classList.toggle('visible', s.dataset.type === t);
  });
  const needsTwo = t === 'minion' || t === 'structure';
  artwork2Wrap.style.display  = needsTwo ? 'flex' : 'none';
  artworkLabel1.textContent   = needsTwo ? 'Variant 1' : 'Bild';
  document.getElementById('kw-field-row').style.display = t === 'spell' ? 'none' : '';
}

updateTypeSections();

async function resetForm() {
  editingId = null;
  editingCardArtwork = [];
  form.reset();
  selectedImageFile  = null;
  selectedImageFile2 = null;
  artworkPreview.innerHTML  = '🖼';
  artworkPreview2.innerHTML = '🖼';
  artworkFilename.textContent  = '';
  artworkFilename2.textContent = '';
  document.getElementById('field-id').readOnly = false;
  document.getElementById('field-id').value = await nextId();
  document.getElementById('form-title').textContent = 'Lägg till kort';
  form.querySelector('button[type="submit"]').textContent = 'Spara kort';
  document.getElementById('btn-cancel-edit').style.display = 'none';
  updateTypeSections();
  resetKeywords();
  simpleFormSync();
}

let editingId = null;
let editingCardArtwork = [];

function setFieldVal(name, val) {
  const el = form.querySelector(`[name="${name}"]`);
  if (!el || val === undefined || val === null) return;
  // Ett värde som saknas i listan får ett eget val, annars blir fältet tomt och sparas tomt
  if (el.tagName === 'SELECT' && val !== '' && ![...el.options].some(o => o.value === String(val))) {
    el.add(new Option(`${val} (saknas i listan)`, val));
  }
  el.value = val;
}

async function openEditForm(card) {
  editingId = card.id;
  editingCardArtwork = Array.isArray(card.artwork) ? card.artwork : (card.artwork ? [card.artwork] : []);
  await refreshAllCards();
  document.getElementById('form-title').textContent = `Redigera kort — ${card.name}`;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.textContent = 'Spara ändringar';
  submitBtn.disabled = false;
  document.getElementById('btn-cancel-edit').style.display = 'inline-block';

  setFieldVal('id',          card.id);
  setFieldVal('name',        card.name);
  setFieldVal('mana',        card.mana);
  setFieldVal('card_class',  card.card_class);
  setFieldVal('card_type',   card.card_type);
  setFieldVal('description', card.description);
  setFieldVal('rarity',      card.rarity);
  setFieldVal('draft_tag',   card.draft_tag);
  document.getElementById('field-id').readOnly = true;

  // Keywords
  resetKeywords();
  if (card.keywords) {
    card.keywords.split(',').map(k => k.trim()).filter(Boolean).forEach(kw => {
      createKwPill(kw);
      const pill = kwPicker.querySelector(`[data-kw="${kw}"]`);
      if (pill) pill.classList.add('active');
    });
    syncKwHidden();
  }

  updateTypeSections();

  if (card.card_type === 'minion') {
    setFieldVal('attack', card.attack); setFieldVal('health', card.health);
    setFieldVal('subtype', card.subtype); setFieldVal('ability_id', card.ability_id);
    setFieldVal('ability_trigger', card.ability_trigger); setFieldVal('ability_cost', card.ability_cost);
    setFieldVal('ability_target_mode', card.ability_target_mode);
    setFieldVal('ability_targeting_mode', card.ability_targeting_mode);
    setFieldVal('ability_value', card.ability_value);
    document.querySelector('#minion-ability-arg').value    = card.ability_arg    || '';
    document.querySelector('#minion-target-filter').value  = card.target_filter  || '';
    reloadArgUI('[name="ability_id"]','[name="ability_targeting_mode"]','#minion-ability-arg','#minion-arg-ui','#minion-target-filter','#minion-filter-ui');
    setFieldVal('passive_id', card.passive_id || '');
    setFieldVal('passive_value', card.passive_value || 0);
    setFieldVal('passive_cap', card.passive_cap || 0);
    document.querySelector('#passive_arg_hidden').value = card.passive_arg || '';
    reloadPassiveArgUI();
    setFieldVal('transform_attack', card.transform_attack || 0);
    setFieldVal('transform_health', card.transform_health || 0);
    setFieldVal('transform_keywords', card.transform_keywords || '');
  } else if (card.card_type === 'spell') {
    setFieldVal('effect_id', card.effect_id); setFieldVal('effect_value', card.effect_value);
    setFieldVal('target_mode', card.target_mode); setFieldVal('targeting_mode', card.targeting_mode);
    setFieldVal('school', card.school);
    document.querySelector('#spell-effect-arg').value    = card.effect_arg    || '';
    document.querySelector('#spell-target-filter').value = card.target_filter || '';
    reloadArgUI('[name="effect_id"]','[name="targeting_mode"]','#spell-effect-arg','#spell-arg-ui','#spell-target-filter','#spell-filter-ui','spell');
    setFieldVal('repeat_count', card.repeat_count); setFieldVal('repeat_mode', card.repeat_mode);
  } else if (card.card_type === 'structure') {
    setFieldVal('armor', card.armor); setFieldVal('s_attack', card.attack || 0); setFieldVal('s_subtype', card.subtype);
    setFieldVal('maintenance_cost', card.maintenance_cost); setFieldVal('s_ability_id', card.ability_id);
    setFieldVal('s_ability_trigger', card.ability_trigger);
    setFieldVal('s_ability_cost', card.ability_cost); setFieldVal('s_ability_target_mode', card.ability_target_mode);
    setFieldVal('s_ability_targeting_mode', card.ability_targeting_mode);
    setFieldVal('s_ability_value', card.ability_value);
    document.querySelector('#structure-ability-arg').value    = card.ability_arg    || '';
    document.querySelector('#structure-target-filter').value  = card.target_filter  || '';
    reloadArgUI('[name="s_ability_id"]','[name="s_ability_targeting_mode"]','#structure-ability-arg','#structure-arg-ui','#structure-target-filter','#structure-filter-ui');
    setFieldVal('repair_cost', card.repair_cost); setFieldVal('repair_value', card.repair_value);
    setFieldVal('trigger_id', card.trigger_id); setFieldVal('trigger_value', card.trigger_value);
    setFieldVal('trigger_target_mode', card.trigger_target_mode);
    setFieldVal('trigger_condition', card.trigger_condition || 'start_of_turn');
    setFieldVal('trigger_arg', card.trigger_arg || '');
  }
  simpleFormSync();

  // Visa befintliga bilder
  const artworkArr = Array.isArray(card.artwork) ? card.artwork : (card.artwork ? [card.artwork] : []);
  if (artworkArr[0]) {
    artworkPreview.innerHTML = `<img src="${imgUrl(card, 'artwork', 0)}" alt="">`;
    artworkFilename.textContent = artworkArr[0] + ' (befintlig)';
  }
  if (artworkArr[1]) {
    artworkPreview2.innerHTML = `<img src="${imgUrl(card, 'artwork', 1)}" alt="">`;
    artworkFilename2.textContent = artworkArr[1] + ' (befintlig)';
  }

  showPage('page-add');
}

document.querySelector('nav button[data-page="page-add"]').addEventListener('click', async () => {
  if (editingId) { editingId = null; await resetForm(); }
  await refreshAllCards();
  document.getElementById('field-id').value = await nextId();
});

document.getElementById('field-id').addEventListener('input', e => checkDuplicateId(e.target.value.trim()));
document.querySelector('input[name="name"]').addEventListener('input', e => checkDuplicateName(e.target.value.trim()));

form.addEventListener('submit', async e => {
  e.preventDefault();
  const submitBtn = form.querySelector('button[type="submit"]');
  const saveErr = document.getElementById('form-save-error');
  if (saveErr) saveErr.style.display = 'none';
  submitBtn.disabled = true;
  submitBtn.textContent = 'Sparar…';

  const fd  = new FormData(form);
  const get = k => fd.get(k)?.trim() ?? '';

  const base = {
    id:          get('id'),
    name:        get('name'),
    mana:        parseInt(get('mana')) || 0,
    card_class:  get('card_class'),
    card_type:   get('card_type'),
    description: get('description'),
    rarity:      get('rarity'),
    keywords:    get('keywords'),
    draft_tag:   get('draft_tag'),
  };

  if (!base.id || !base.name || !base.card_type) {
    if (saveErr) { saveErr.textContent = 'ID, Namn och Typ krävs.'; saveErr.style.display = ''; }
    showToast('ID, Namn och Typ krävs.');
    submitBtn.disabled = false;
    submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
    return;
  }

  if (!editingId) {
    await refreshAllCards();
    if (allCards.find(c => c.id.toLowerCase() === base.id.toLowerCase())) {
      showToast(`ID "${base.id}" är redan taget!`);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Spara kort';
      return;
    }
    if (allCards.find(c => c.name.toLowerCase() === base.name.toLowerCase())) {
      showToast(`Namn "${base.name}" är redan taget!`);
      submitBtn.disabled = false;
      submitBtn.textContent = 'Spara kort';
      return;
    }
  }

  let extra = {};
  if (base.card_type === 'minion') {
    const abilityId  = get('ability_id');
    const abilityTrg = get('ability_trigger');
    const abilityArg = get('ability_arg');
    if (abilityId && !abilityTrg) {
      showToast('Ability ID är satt — välj ett Trigger.');
      submitBtn.disabled = false;
      submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
      return;
    }
    if (abilityId === 'buff_minion' && !abilityArg) {
      showToast('buff_minion kräver Ability Arg (atk / hp / both).');
      submitBtn.disabled = false;
      submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
      return;
    }
    extra = {
      attack: parseInt(get('attack')) || 0,
      health: parseInt(get('health')) || 1,
      subtype: get('subtype'),
      ability_id: abilityId,
      ability_trigger: abilityTrg,
      ability_cost: parseInt(get('ability_cost')) || 0,
      ability_target_mode: get('ability_target_mode'),
      ability_targeting_mode: get('ability_targeting_mode') || 'explicit',
      ability_value: parseInt(get('ability_value')) || 0,
      ability_arg: abilityArg,
      passive_id: get('passive_id') || '',
      passive_arg: get('passive_arg') || '',
      passive_value: parseInt(get('passive_value')) || 0,
      passive_cap: parseInt(get('passive_cap')) || 0,
      transform_attack: parseInt(get('transform_attack')) || 0,
      transform_health: parseInt(get('transform_health')) || 0,
      transform_keywords: get('transform_keywords') || '',
      target_filter: document.getElementById('minion-target-filter').value.trim(),
    };
  } else if (base.card_type === 'spell') {
    const effectId  = get('effect_id');
    const effectArg = get('effect_arg');
    if (effectId === 'buff_minion' && !effectArg) {
      showToast('buff_minion kräver Effect Arg (atk / hp / both).');
      submitBtn.disabled = false;
      submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
      return;
    }
    extra = {
      effect_id: effectId,
      effect_value: parseInt(get('effect_value')) || 0,
      target_mode: get('target_mode'),
      targeting_mode: get('targeting_mode') || 'explicit',
      school: get('school'),
      effect_arg: effectArg,
      repeat_count: parseInt(get('repeat_count')) || 1,
      repeat_mode: get('repeat_mode') || 'same_target',
      target_filter: document.getElementById('spell-target-filter').value.trim(),
    };
  } else if (base.card_type === 'structure') {
    const sAbilityId  = get('s_ability_id');
    const sAbilityTrg = get('s_ability_trigger');
    const sAbilityArg = get('s_ability_arg');
    if (sAbilityId && !sAbilityTrg) {
      showToast('Ability ID är satt på strukturen — välj ett Trigger.');
      submitBtn.disabled = false;
      submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
      return;
    }
    if (sAbilityId === 'buff_minion' && !sAbilityArg) {
      showToast('buff_minion kräver Ability Arg (atk / hp / both).');
      submitBtn.disabled = false;
      submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';
      return;
    }
    extra = {
      armor: parseInt(get('armor')) || 1,
      attack: parseInt(get('s_attack')) || 0,
      subtype: get('s_subtype'),
      maintenance_cost: parseInt(get('maintenance_cost')) || 0,
      ability_id: sAbilityId,
      ability_trigger: sAbilityTrg,
      ability_cost: parseInt(get('s_ability_cost')) || 0,
      ability_target_mode: get('s_ability_target_mode'),
      ability_targeting_mode: get('s_ability_targeting_mode') || 'explicit',
      ability_value: parseInt(get('s_ability_value')) || 0,
      ability_arg: sAbilityArg,
      repair_cost: parseInt(get('repair_cost')) || 0,
      repair_value: parseInt(get('repair_value')) || 0,
      trigger_id: get('trigger_id'),
      trigger_value: parseInt(get('trigger_value')) || 0,
      trigger_target_mode: get('trigger_target_mode') || 'enemy_hero',
      trigger_condition: get('trigger_condition') || 'start_of_turn',
      trigger_arg: get('trigger_arg'),
      target_filter: document.getElementById('structure-target-filter').value.trim(),
    };
  }

  const ccMode = form.classList.contains('cc-mode');
  if (ccMode && cc.art) {
    [selectedImageFile, selectedImageFile2] = await ccExportFiles(base.id, base.card_type);
  }

  const ok = editingId
    ? await updateCard(editingId, base, extra, selectedImageFile, selectedImageFile2)
    : await saveCard(base, extra, selectedImageFile, selectedImageFile2);

  submitBtn.disabled = false;
  submitBtn.textContent = editingId ? 'Spara ändringar' : 'Spara kort';

  if (ok) {
    listAllCards = [];
    if (editingId) lastUpdatedId = editingId;
    showToast(editingId ? `"${base.name}" uppdaterat!` : `"${base.name}" sparat!`);
    await resetForm();
    if (ccMode) ccClearArt();
    showPage('page-overview');
  }
});

document.getElementById('btn-reset').addEventListener('click', resetForm);

document.getElementById('btn-cancel-edit').addEventListener('click', async () => {
  await resetForm();
  showPage('page-overview');
});

document.getElementById('btn-clear-filters').addEventListener('click', () => {
  searchEl.value = '';
  filterKeywords.value = '';
  filterType.value = '';
  filterClass.value = '';
  filterRar.value = '';
  filterEffect.value = '';
  filterMana.value = '';
  filterAttack.value = '';
  filterHealth.value = '';
  filterInlagd = '';
  document.querySelectorAll('#inlagd-filter-group .inlagd-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('#inlagd-filter-group .inlagd-btn[data-inlagd=""]').classList.add('active');
  renderGrid();
});

// ── Export ────────────────────────────────────────────────────────────────────
const sqlOutput = document.getElementById('sql-output');

function esc(v) { return String(v ?? '').replace(/'/g, "''"); }
function escHtml(v) {
  return String(v ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function convertCard(c) {
  const gid = displayId(c.id);
  const artworks = Array.isArray(c.artwork) ? c.artwork : (c.artwork ? [c.artwork] : []);
  const artwork_path = artworks.map((_, i) => `${gid}_v${i + 1}.png`).join(', ');
  return { ...c, id: gid, artwork_path };
}

function buildSQL(rawCards) {
  if (!rawCards.length) return '-- Inga kort att exportera.';
  const cards = rawCards.map(convertCard);

  const ids      = cards.map(c => `'${esc(c.id)}'`).join(', ');
  const range    = `card_id IN (${ids})`;
  const idRange  = `id IN (${ids})`;

  let sql = `PRAGMA foreign_keys = ON;\n\n`;
  sql += `DELETE FROM structure_cards WHERE ${range};\n`;
  sql += `DELETE FROM spell_cards     WHERE ${range};\n`;
  sql += `DELETE FROM minion_cards    WHERE ${range};\n`;
  sql += `DELETE FROM cards           WHERE ${idRange};\n\n`;

  sql += `INSERT INTO cards (\n    id, name, mana, card_class, card_type, description, artwork_path, rarity, keywords, draft_tag\n) VALUES\n`;
  sql += cards.map((c, i) => {
    const comma = i < cards.length - 1 ? ',' : ';';
    return `    ('${esc(c.id)}', '${esc(c.name)}', ${c.mana}, '${esc(c.card_class)}', '${esc(c.card_type)}', '${esc(c.description)}', '${esc(c.artwork_path)}', '${esc(c.rarity)}', '${esc(c.keywords)}', '${esc(c.draft_tag)}')${comma}`;
  }).join('\n');

  const minions    = cards.filter(c => c.card_type === 'minion');
  const spells     = cards.filter(c => c.card_type === 'spell');
  const structures = cards.filter(c => c.card_type === 'structure');

  if (minions.length) {
    sql += `\n\nINSERT INTO minion_cards (\n    card_id, attack, health, subtype, ability_id, ability_trigger, ability_cost, ability_target_mode, ability_targeting_mode, ability_value, ability_arg, target_filter, passive_id, passive_arg, passive_value, passive_cap, transform_attack, transform_health, transform_keywords\n) VALUES\n`;
    sql += minions.map((c, i) => {
      const comma = i < minions.length - 1 ? ',' : ';';
      return `    ('${esc(c.id)}', ${c.attack??0}, ${c.health??0}, '${esc(c.subtype)}', '${esc(c.ability_id)}', '${esc(c.ability_trigger)}', ${c.ability_cost??0}, '${esc(c.ability_target_mode)}', '${esc(c.ability_targeting_mode)||'explicit'}', ${c.ability_value??0}, '${esc(c.ability_arg)}', '${esc(c.target_filter)}', '${esc(c.passive_id||'')}', '${esc(c.passive_arg||'')}', ${c.passive_value??0}, ${c.passive_cap??0}, ${c.transform_attack??0}, ${c.transform_health??0}, '${esc(c.transform_keywords||'')}')${comma}`;
    }).join('\n');
  }

  if (spells.length) {
    sql += `\n\nINSERT INTO spell_cards (\n    card_id, effect_id, effect_value, target_mode, targeting_mode, school, effect_arg, repeat_count, repeat_mode, target_filter\n) VALUES\n`;
    sql += spells.map((c, i) => {
      const comma = i < spells.length - 1 ? ',' : ';';
      return `    ('${esc(c.id)}', '${esc(c.effect_id)}', ${c.effect_value??0}, '${esc(c.target_mode)}', '${esc(c.targeting_mode)||'explicit'}', '${esc(c.school)}', '${esc(c.effect_arg)}', ${c.repeat_count??1}, '${esc(c.repeat_mode)||'same_target'}', '${esc(c.target_filter)}')${comma}`;
    }).join('\n');
  }

  if (structures.length) {
    sql += `\n\nINSERT INTO structure_cards (\n    card_id, armor, subtype, maintenance_cost, ability_id, ability_trigger, ability_cost, ability_target_mode, ability_targeting_mode, ability_value, ability_arg, repair_cost, repair_value, trigger_id, trigger_value, trigger_target_mode, trigger_condition, trigger_arg, target_filter\n) VALUES\n`;
    sql += structures.map((c, i) => {
      const comma = i < structures.length - 1 ? ',' : ';';
      return `    ('${esc(c.id)}', ${c.armor??1}, '${esc(c.subtype)}', ${c.maintenance_cost??0}, '${esc(c.ability_id)}', '${esc(c.ability_trigger)}', ${c.ability_cost??0}, '${esc(c.ability_target_mode)}', '${esc(c.ability_targeting_mode)||'explicit'}', ${c.ability_value??0}, '${esc(c.ability_arg)}', ${c.repair_cost??0}, ${c.repair_value??0}, '${esc(c.trigger_id)}', ${c.trigger_value??0}, '${esc(c.trigger_target_mode)||'enemy_hero'}', '${esc(c.trigger_condition)||'start_of_turn'}', '${esc(c.trigger_arg)}', '${esc(c.target_filter)}')${comma}`;
    }).join('\n');
  }

  return sql;
}

let exportInlagdFilter = '';

document.getElementById('export-inlagd-filter').querySelectorAll('.inlagd-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#export-inlagd-filter .inlagd-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    exportInlagdFilter = btn.dataset.inlagd;
    renderExport();
  });
});

function filterExportCards(cards) {
  if (exportInlagdFilter === '') return cards;
  return cards.filter(c => (c.inlagd ?? false) === (exportInlagdFilter === 'true'));
}

async function renderExport() {
  sqlOutput.textContent = '-- Laddar…';
  const all   = await loadCards();
  const cards = filterExportCards(all);
  const countEl = document.getElementById('export-card-count');
  if (countEl) {
    const imgCount = cards.reduce((sum, c) => {
      const a = Array.isArray(c.artwork) ? c.artwork : (c.artwork ? [c.artwork] : []);
      return sum + a.length;
    }, 0);
    const kortLabel = exportInlagdFilter === 'true' ? 'inlagda kort' :
                      exportInlagdFilter === 'false' ? 'ej inlagda kort' : 'kort';
    countEl.textContent = `${cards.length} ${kortLabel} · ${imgCount} kortbilder`;
  }
  sqlOutput.textContent = buildSQL(cards);
}

document.getElementById('btn-copy-sql').addEventListener('click', () => {
  navigator.clipboard.writeText(sqlOutput.textContent).then(() => showToast('SQL kopierat!'));
});

document.getElementById('btn-download-sql').addEventListener('click', () => {
  const blob = new Blob([sqlOutput.textContent], { type: 'text/plain' });
  const suffix = exportInlagdFilter === 'true' ? '_inlagda' : exportInlagdFilter === 'false' ? '_ej_inlagda' : '';
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `cards_export${suffix}.sql`,
  });
  a.click();
  showToast('SQL nedladdat!');
});

document.getElementById('btn-download-db').addEventListener('click', async () => {
  const btn = document.getElementById('btn-download-db');
  btn.disabled = true;
  btn.textContent = 'Bygger .db…';
  try {
    const all   = await loadCards();
    const cards = filterExportCards(all);
    const suffix = exportInlagdFilter === 'true' ? '_inlagda' : exportInlagdFilter === 'false' ? '_ej_inlagda' : '';

    const SQL = await initSqlJs({
      locateFile: file => `https://cdn.jsdelivr.net/npm/sql.js@1.12.0/dist/${file}`,
    });
    const db = new SQL.Database();

    db.run(`
      CREATE TABLE IF NOT EXISTS cards (
        id TEXT PRIMARY KEY, name TEXT, mana INTEGER, card_class TEXT,
        card_type TEXT, description TEXT, artwork_path TEXT, rarity TEXT,
        keywords TEXT, draft_tag TEXT
      );
      CREATE TABLE IF NOT EXISTS minion_cards (
        card_id TEXT PRIMARY KEY, attack INTEGER, health INTEGER, subtype TEXT,
        ability_id TEXT, ability_trigger TEXT, ability_cost INTEGER,
        ability_target_mode TEXT, ability_targeting_mode TEXT, ability_value INTEGER,
        ability_arg TEXT, target_filter TEXT, passive_id TEXT, passive_arg TEXT,
        passive_value INTEGER, passive_cap INTEGER,
        transform_attack INTEGER DEFAULT 0, transform_health INTEGER DEFAULT 0,
        transform_keywords TEXT DEFAULT ''
      );
      CREATE TABLE IF NOT EXISTS spell_cards (
        card_id TEXT PRIMARY KEY, effect_id TEXT, effect_value INTEGER,
        target_mode TEXT, targeting_mode TEXT, school TEXT, effect_arg TEXT,
        repeat_count INTEGER, repeat_mode TEXT, target_filter TEXT
      );
      CREATE TABLE IF NOT EXISTS structure_cards (
        card_id TEXT PRIMARY KEY, armor INTEGER, subtype TEXT, maintenance_cost INTEGER,
        ability_id TEXT, ability_trigger TEXT, ability_cost INTEGER, ability_target_mode TEXT,
        ability_targeting_mode TEXT, ability_value INTEGER, ability_arg TEXT,
        repair_cost INTEGER, repair_value INTEGER, trigger_id TEXT, trigger_value INTEGER,
        trigger_target_mode TEXT, trigger_condition TEXT, trigger_arg TEXT, target_filter TEXT
      );
    `);

    if (cards.length) {
      const dataSql = buildSQL(cards).replace(/^PRAGMA[^\n]*\n/gm, '').replace(/^DELETE[^\n]*\n/gm, '');
      db.run(dataSql);
    }

    const bytes = db.export();
    db.close();
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `cards_export${suffix}.db`,
    });
    a.click();
    showToast('.db nedladdat!');
  } catch (err) {
    const msg = err?.message || String(err) || 'okänt fel';
    showToast('Fel: ' + msg);
    console.error(err);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Ladda ner .db';
  }
});

document.getElementById('btn-export-json').addEventListener('click', async () => {
  const all   = await loadCards();
  const cards = filterExportCards(all).map(convertCard);
  const suffix = exportInlagdFilter === 'true' ? '_inlagda' : exportInlagdFilter === 'false' ? '_ej_inlagda' : '';
  const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(blob),
    download: `cards_export${suffix}.json`,
  });
  a.click();
  showToast('JSON nedladdat!');
});

document.getElementById('btn-download-images').addEventListener('click', async () => {
  const btn      = document.getElementById('btn-download-images');
  const abortBtn = document.getElementById('btn-abort-images');
  const statusEl = document.getElementById('download-images-status');

  const controller = new AbortController();
  const { signal } = controller;

  btn.disabled = true;
  abortBtn.style.display = '';
  abortBtn.onclick = () => controller.abort();
  statusEl.textContent = 'Hämtar kortdata…';

  const [allCards, skills] = await Promise.all([loadCards(), loadSkills()]);
  const cards = filterExportCards(allCards);

  const cardPaths = cards.flatMap(c => {
    const artworks = Array.isArray(c.artwork) ? c.artwork : (c.artwork ? [c.artwork] : []);
    const type  = (c.card_type  || 'unknown').toLowerCase();
    const cls   = (c.card_class || 'unknown').toLowerCase().replace(/\s+/g, '_');
    const gid   = displayId(c.id);
    const limit = c.card_type === 'spell' ? 1 : artworks.length;
    return artworks.slice(0, limit).map((_, i) => ({ url: imgUrl(c, 'artwork', i), filename: `${gid}_v${i + 1}.png`, folder: `${type}/${cls}` }));
  });

  const skillPaths = skills.flatMap(s => {
    const paths = [];
    if (s.image?.[0] || (typeof s.image === 'string' && s.image))
      paths.push({ url: imgUrl(s, 'image'), filename: Array.isArray(s.image) ? s.image[0] : s.image, folder: 'skills' });
    if (s.icon?.[0] || (typeof s.icon === 'string' && s.icon))
      paths.push({ url: imgUrl(s, 'icon'), filename: Array.isArray(s.icon) ? s.icon[0] : s.icon, folder: 'skills/icons' });
    return paths;
  });

  const imagePaths = [...cardPaths, ...skillPaths];

  const zip = new JSZip();

  const TYPES   = ['minion', 'spell', 'structure'];
  const CLASSES = ['dark', 'wasteland', 'the_blue', 'forest'];
  for (const t of TYPES)
    for (const c of CLASSES)
      zip.folder(`${t}/${c}`);
  zip.folder('skills');

  let done = 0;
  let failed = 0;
  let aborted = false;
  const totalCards  = cardPaths.length;
  const totalSkills = skillPaths.length;

  const updateStatus = (idx) => {
    const kortDone  = Math.min(idx, totalCards);
    const skillDone = Math.max(0, idx - totalCards);
    statusEl.textContent = `Kortbilder: ${kortDone}/${totalCards} · Skillbilder: ${skillDone}/${totalSkills}`;
  };
  updateStatus(0);

  for (const { url, filename, folder } of imagePaths) {
    if (signal.aborted) { aborted = true; break; }
    try {
      const resp = await fetch(url, { signal });
      if (!resp.ok) throw new Error(resp.statusText);
      const buf = await resp.arrayBuffer();
      zip.folder(folder).file(filename, buf);
      done++;
    } catch (err) {
      if (err.name === 'AbortError') { aborted = true; break; }
      console.warn('Kunde inte ladda ner', url, err);
      failed++;
    }
    updateStatus(done + failed);
  }

  abortBtn.style.display = 'none';
  btn.disabled = false;

  if (aborted) {
    statusEl.textContent = `Avbruten — ${done} bilder nedladdade.`;
    showToast('Nedladdning avbruten');
    return;
  }

  statusEl.textContent = 'Packar zip...';
  const blob = await zip.generateAsync({ type: 'blob' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'card-images.zip';
  a.click();

  statusEl.textContent = failed > 0
    ? `Klart! ${done} bilder (${failed} misslyckades)`
    : `Klart! ${done} bilder i zip.`;
  showToast(failed > 0 ? `Zip klar — ${failed} bilder misslyckades` : 'Zip nedladdad!');
});

// ── Rarity migration ─────────────────────────────────────────────────────────
const RARITY_MAP = { common: 'Basic', uncommon: 'Superior', rare: 'Supreme', epic: 'Supreme', legendary: 'Legendary' };

document.getElementById('btn-migrate-rarity').addEventListener('click', async () => {
  const btn    = document.getElementById('btn-migrate-rarity');
  const status = document.getElementById('migrate-status');
  btn.disabled = true;
  status.textContent = 'Kör…';

  const cards = await loadCards();
  const toMigrate = cards.filter(c => RARITY_MAP[c.rarity]);

  if (!toMigrate.length) {
    status.textContent = 'Inga kort behöver migreras.';
    btn.disabled = false;
    return;
  }

  let updated = 0;
  for (const card of toMigrate) {
    try {
      await pb.collection('cards').update(card.id, { rarity: RARITY_MAP[card.rarity] });
      updated++;
    } catch (_) {}
  }

  status.textContent = `${updated} av ${toMigrate.length} kort uppdaterade.`;
  btn.disabled = false;
  showToast(`Migrering klar! ${updated} kort uppdaterade.`);
});

// ── Speldesign ────────────────────────────────────────────────────────────────
const CAT_LABELS = {
  keyword: 'Keywords', effect: 'Effects', ability: 'Abilities',
  rule: 'Regler', suggestion: 'Förslag', misc: 'Övrigt'
};
const CAT_ORDER = ['keyword', 'effect', 'ability', 'rule', 'suggestion', 'misc'];

let activeCat  = '';
let editingDoc = null;

const docList           = document.getElementById('doc-list');
const docEditorOverlay  = document.getElementById('doc-editor-overlay');
const docEditorTitle    = document.getElementById('doc-editor-title');
const docCategory       = document.getElementById('doc-category');
const docTitleEl        = document.getElementById('doc-title');
const docBodyEl         = document.getElementById('doc-body');
const docTagsEl         = document.getElementById('doc-tags');
const btnDocDelete      = document.getElementById('btn-doc-delete');
const docDetailOverlay  = document.getElementById('doc-detail-overlay');
const docDetailTitle    = document.getElementById('doc-detail-title');
const docDetailBadge    = document.getElementById('doc-detail-badge');
const docDetailBody     = document.getElementById('doc-detail-body');
const docDetailTags     = document.getElementById('doc-detail-tags');

const GODOT_CATS = new Set(['keyword', 'effect', 'ability']);

async function loadDocs() {
  try {
    const opts = { sort: 'category,title' };
    if (activeCat) opts.filter = `category = "${activeCat}"`;
    return await pb.collection('game_docs').getFullList({ ...opts, requestKey: null });
  } catch (err) {
    console.error(err);
    return [];
  }
}

// Tidsstämpel för poster som har ett skapat-datum (fältet "created" finns från 2026-10-16)
function docTimestamp(d) {
  if (!d.created) return '';
  const t = new Date(d.created.replace(' ', 'T'));
  if (isNaN(t)) return '';
  return t.toLocaleString('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function renderDocCard(d, showToggle) {
  const tagsHtml = d.tags
    ? `<div class="doc-card-tags">${d.tags.split(',').map(t => `<span class="doc-tag">${t.trim()}</span>`).join('')}</div>`
    : '';
  const toggleBtn = showToggle
    ? `<button class="doc-godot-toggle${d.in_godot ? ' is-inlagd' : ''}" data-id="${d.id}" title="${d.in_godot ? 'Markera som ej inlagd' : 'Markera som inlagd i Godot'}">
        ${d.in_godot ? '✓' : '○'}
       </button>`
    : '';
  return `
    <div class="doc-card${d.in_godot ? ' in-godot' : ''}" data-id="${d.id}">
      <div class="doc-card-left">
        <div class="doc-card-title">${d.title}</div>
        ${docTimestamp(d) ? `<div class="doc-card-time">${docTimestamp(d)}</div>` : ''}
        <div class="doc-card-body">${d.body || '<em style="color:var(--muted)">Ingen beskrivning</em>'}</div>
        ${tagsHtml}
      </div>
      <div class="doc-card-right">
        <span class="doc-cat-badge cat-${d.category}">${CAT_LABELS[d.category]}</span>
        ${toggleBtn}
      </div>
    </div>`;
}

function renderDocGroupHtml(title, items, showToggle) {
  return `
    <div class="doc-group">
      <div class="doc-group-title">${title}</div>
      ${items.map(d => renderDocCard(d, showToggle)).join('')}
    </div>`;
}

async function renderDocs() {
  docList.innerHTML = '<p style="color:var(--muted);padding:20px 0">Laddar…</p>';
  const docs = await loadDocs();
  if (!docs.length) {
    docList.innerHTML = '<p style="color:var(--muted);padding:20px 0">Inga poster hittades.</p>';
    return;
  }

  let html = '';

  if (!activeCat) {
    // Alla-vyn: Inlagda, Ej inlagda, sedan övriga kategorier
    const inlagda  = docs.filter(d => GODOT_CATS.has(d.category) && d.in_godot);
    const ejInlagda = docs.filter(d => GODOT_CATS.has(d.category) && !d.in_godot);
    if (inlagda.length)   html += renderDocGroupHtml('Inlagda', inlagda, true);
    if (ejInlagda.length) html += renderDocGroupHtml('Ej inlagda', ejInlagda, true);
    const restGroups = {};
    CAT_ORDER.filter(c => !GODOT_CATS.has(c)).forEach(c => { restGroups[c] = []; });
    docs.filter(d => !GODOT_CATS.has(d.category)).forEach(d => { if (restGroups[d.category]) restGroups[d.category].push(d); });
    CAT_ORDER.filter(c => !GODOT_CATS.has(c)).forEach(cat => {
      if (restGroups[cat].length) html += renderDocGroupHtml(CAT_LABELS[cat], restGroups[cat], false);
    });
  } else if (GODOT_CATS.has(activeCat)) {
    // Keyword / Effect / Ability: dela upp i Inlagda och Ej inlagda
    const inlagda   = docs.filter(d => d.in_godot);
    const ejInlagda = docs.filter(d => !d.in_godot);
    if (inlagda.length)   html += renderDocGroupHtml('Inlagda', inlagda, true);
    if (ejInlagda.length) html += renderDocGroupHtml('Ej inlagda', ejInlagda, true);
  } else {
    // Regler / Förslag / Övrigt: visa normalt
    const groups = {};
    CAT_ORDER.forEach(c => { groups[c] = []; });
    docs.forEach(d => { if (groups[d.category]) groups[d.category].push(d); });
    CAT_ORDER.filter(cat => groups[cat].length).forEach(cat => {
      html += renderDocGroupHtml(CAT_LABELS[cat], groups[cat], false);
    });
  }

  if (!html) html = '<p style="color:var(--muted);padding:20px 0">Inga poster hittades.</p>';
  docList.innerHTML = html;

  docList.querySelectorAll('.doc-card').forEach(card => {
    card.addEventListener('click', () => {
      const doc = docs.find(d => d.id == card.dataset.id);
      if (doc) openDocDetail(doc);
    });
  });

  docList.querySelectorAll('.doc-godot-toggle').forEach(btn => {
    btn.addEventListener('click', async e => {
      e.stopPropagation();
      // PocketBase-id är text (t.ex. "22h6n6w1whe3p59"), inte tal
      const doc = docs.find(d => d.id === btn.dataset.id);
      if (!doc) return;
      await pb.collection('game_docs').update(doc.id, { in_godot: !doc.in_godot });
      renderDocs();
    });
  });
}

function openDocEditor(doc = null) {
  editingDoc = doc;
  docEditorTitle.textContent = doc ? 'Redigera post' : 'Ny post';
  docCategory.value  = doc?.category  || 'keyword';
  docTitleEl.value   = doc?.title     || '';
  docBodyEl.value    = doc?.body      || '';
  docTagsEl.value    = doc?.tags      || '';
  document.getElementById('doc-in-godot').checked = doc?.in_godot || false;
  btnDocDelete.style.display = doc ? 'inline-block' : 'none';
  docEditorOverlay.classList.add('open');
}

function closeDocEditor() {
  docEditorOverlay.classList.remove('open');
  editingDoc = null;
}

let viewingDoc = null;

function openDocDetail(doc) {
  viewingDoc = doc;
  docDetailTitle.textContent = doc.title;
  docDetailBadge.textContent = CAT_LABELS[doc.category] || doc.category;
  docDetailBadge.className = `doc-cat-badge cat-${doc.category}`;
  docDetailBody.textContent = doc.body || '';
  const ts = docTimestamp(doc);
  if (ts) {
    const tEl = document.createElement('div');
    tEl.className = 'doc-card-time';
    tEl.style.marginBottom = '10px';
    tEl.textContent = `Skapad ${ts}`;
    docDetailBody.prepend(tEl);
  }
  docDetailTags.innerHTML = doc.tags
    ? doc.tags.split(',').map(t => `<span class="doc-tag">${t.trim()}</span>`).join('')
    : '';
  docDetailOverlay.classList.add('open');
}

function closeDocDetail() {
  docDetailOverlay.classList.remove('open');
  viewingDoc = null;
}

document.getElementById('btn-doc-detail-cancel').addEventListener('click', closeDocDetail);
document.getElementById('btn-doc-detail-close').addEventListener('click', closeDocDetail);
document.getElementById('btn-doc-detail-delete').addEventListener('click', async () => {
  if (!viewingDoc) return;
  await pb.collection('game_docs').delete(viewingDoc.id);
  showToast('Borttaget.');
  closeDocDetail();
  renderDocs();
});
document.getElementById('btn-doc-detail-edit').addEventListener('click', () => {
  const doc = viewingDoc;
  closeDocDetail();
  openDocEditor(doc);
});
docDetailOverlay.addEventListener('click', e => { if (e.target === docDetailOverlay) closeDocDetail(); });

document.getElementById('btn-new-doc').addEventListener('click', () => openDocEditor());
document.getElementById('btn-doc-cancel').addEventListener('click', closeDocEditor);
document.getElementById('btn-doc-close').addEventListener('click', closeDocEditor);
docEditorOverlay.addEventListener('click', e => { if (e.target === docEditorOverlay) closeDocEditor(); });

document.getElementById('btn-doc-save').addEventListener('click', async () => {
  const payload = {
    category: docCategory.value,
    title:    docTitleEl.value.trim(),
    body:     docBodyEl.value.trim(),
    tags:     docTagsEl.value.trim(),
    in_godot: document.getElementById('doc-in-godot').checked,
  };
  if (!payload.title) { showToast('Titel krävs.'); return; }

  if (editingDoc) {
    await pb.collection('game_docs').update(editingDoc.id, payload);
    showToast('Uppdaterat!');
  } else {
    await pb.collection('game_docs').create(payload);
    showToast('Sparat!');
  }
  closeDocEditor();
  renderDocs();
});

document.getElementById('btn-doc-delete').addEventListener('click', async () => {
  if (!editingDoc) return;
  await pb.collection('game_docs').delete(editingDoc.id);
  showToast('Borttaget.');
  closeDocEditor();
  renderDocs();
});

document.querySelectorAll('.doc-cat-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.doc-cat-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeCat = btn.dataset.cat;
    renderDocs();
  });
});

// Seed om databasen är tom
async function seedDocsIfEmpty() {
  const existing = await pb.collection('game_docs').getFullList({ requestKey: null }).catch(() => []);
  const existingTitles = new Set(existing.map(d => d.title));

  const seed = [
    // Keywords
    { category:'keyword', title:'AIRBORNE', body:'Minionen kan bara blockas av andra minions med AIRBORNE eller REACH.\nFlyande minions kan attackera fritt förbi marktrupper.', tags:'combat,movement' },
    { category:'keyword', title:'REACH', body:'Minionen kan blockera AIRBORNE-minions trots att den inte flyger själv.\nBra defensivt verktyg mot flygande hot.', tags:'combat,defense' },
    { category:'keyword', title:'RANGE', body:'Minionen kan attackera utan att ta motskada vid direkt attack.\nFienden svarar inte med skada.', tags:'combat,offense' },
    { category:'keyword', title:'MAGE', body:'Anfall kostar mana: MAGE_N = N mana per anfall (väljs på kortet). Kan inte anfalla utan råd.\nSlår aldrig tillbaka när den anfalls eller blockerar. Med FIRE_ATTACK blir skadan eld.\nKortet får magikulan i stället för vapen.', tags:'combat,mana' },
    { category:'keyword', title:'FIRST_STRIKE', body:'Minionen delar ut sin skada innan motståndaren i strid.\nOm motståndaren dör av first strike-skadan svarar den aldrig.', tags:'combat' },
    { category:'keyword', title:'DOUBLE_ATTACK', body:'I strid mot minion: båda slår, lever båda slår DOUBLE_ATTACK en gång till. Med RANGE: en andra pil om målet lever. Inte mot core.', tags:'combat,offense' },
    { category:'keyword', title:'TWINSTRIKE', body:'Minionen slår två separata måltavlor i en och samma attack.', tags:'combat,offense' },
    { category:'keyword', title:'CANT_ATTACK', body:'Minionen kan inte deklarera attacker. Kan fortfarande blockera och använda aktiverade förmågor.', tags:'combat,restriction' },
    { category:'keyword', title:'PARRY', body:'Minionen reducerar inkommande skada med sitt PARRY-värde. Ex: PARRY_2 reducerar all inkommande skada med 2.', tags:'defense,combat' },
    { category:'keyword', title:'DODGE', body:'DODGE_N: N % chans att undvika ett slag helt (anfall, block och RANGE-skott, inte spells). En skimrande bubbla blåses upp runt kortet när det lyckas.\nAlla MAGE har 50 % som grund om kortet inte säger något annat. DODGE_0 tar bort den.', tags:'defense,combat' },
    { category:'keyword', title:'IRON_SKIN', body:'Minionen är immun mot skada under 1 (eller definierat värde). Svår att ta bort med pytteskador.', tags:'defense' },
    { category:'keyword', title:'POISON', body:'Varje poäng skada den här minionen delar ut dödar målet direkt, oavsett hur mycket HP målet har kvar.', tags:'combat,removal' },
    { category:'keyword', title:'VAMPIRISM', body:'Minionen återfår HP lika med den skada den delar ut. Lifesteal.', tags:'combat,sustain' },
    { category:'keyword', title:'INSTANT', body:'Spellen med INSTANT kan spelas utanför din tur, som en reaktion.', tags:'timing,spell' },
    { category:'keyword', title:'STUN', body:'Minionen är bedövad och kan varken attackera eller blockera under sin bedövade tur.\nSTUN löser sig i slutet av ägarens tur.', tags:'combat,restriction' },
    { category:'keyword', title:'SCARE', body:'Minionen skrämmer fiender vid kontakt — det skrämda målet tvingas till BACK_LINE och kan inte attackera den turen.\nSCARE triggar vanligen on_attack eller passivt (first_attacker).', tags:'combat,control' },
    { category:'keyword', title:'GUARDIAN', body:'Minionen vaktar en annan egen minion. När fienden anfaller den med en minion eller kastar en spell på den, hoppar GUARDIAN emellan och tar träffen själv.\nVakten hoppar inte om den är frusen, stunnad eller inte får blocka, eller om spellen inte kan träffa den.', tags:'defense,combat' },
    { category:'keyword', title:'STEALTH', body:'Minionen kan inte väljas som mål av motspelaren tills den attackerar eller påverkar en fiende.\nSTEALTH bryts när minionen delar ut skada.', tags:'evasion,offense' },
    { category:'keyword', title:'CONSUME', body:'När minionen dödar en fiendeminion äter den upp den och får dess attack- och/eller HP-värden.\neffect_arg styr vilka stats som absorberas.', tags:'combat,sustain', in_godot:true },
    { category:'keyword', title:'LURKER', body:'Minionen kan inte väljas som mål av motståndarens spell-effekter.\nKan heller inte attackeras direkt av fiendens minions.\nStealth-liknande skydd men utan att brytas vid attack.', tags:'evasion,defense', in_godot:true },
    { category:'keyword', title:'MANA_LEECH', body:'När minionen delar ut skada direkt mot motståndarens hjälte får ägaren X temporär mana för den resterande turen.\nManan försvinner vid turens slut.\nFormatet är MANA_LEECH_X, t.ex. MANA_LEECH_1.', tags:'mana,tempo,offense', in_godot:true },
    { category:'keyword', title:'RESURRECT', body:'Minioner med RESURRECT kan återkallas från graven mot mana-kostnad istället för liv.\n\nNormalt kostar det LIV (HP) att återliva en minion från graven.\nEn RESURRECT-minion kan istället spelas ut på nytt mot sin normala mana-kostnad — precis som om du spelade den från handen.\n\nRegler:\n- Minionen måste vara i graven (ha dött under matchen).\n- Du betalar manakostnaden, inte liv.\n- Minionen återkommer med full HP och utan några buffs den haft.\n- RESURRECT-minionen kan återkallas hur många gånger som helst så länge du har mana.', tags:'resurrect,mana,graven' },
    { category:'keyword', title:'TRANSFORM', body:'Minionen växlar form beroende på vems tur det är.\n\nPå ägarens tur: minionen är i sin GRUNDFORM (de stats som är inlagda normalt på kortet).\nPå motståndarens tur: minionen transformeras till ALTERNATIVFORMEN — med nya attack-, HP- och keyword-värden.\nVid turstarten återgår/transformerar den automatiskt.\n\nAlt-formen definieras av fälten transform_attack, transform_health och transform_keywords på kortet.\n\nAnvändning:\n- En defensiv minion som blir offensiv under motståndarens tur.\n- En svag minion som tillfälligt får ett skrämmande keyword på motståndarsidan.\n- Skapar oförutsägbarhet och strategiska val kring när man attackerar/blockar.', tags:'transform,form,turn' },
    { category:'keyword', title:'ENTHRALL', body:'Om en ENTHRALL-minion skadar en fiendekreatur och det överlever → du tar kontroll av det.\n\nFormatet är ENTHRALL_N där N = max attack för att effekten ska trigga. T.ex. ENTHRALL_3 fungerar bara om minionens attack är ≤ 3.\nENTHRALL utan värde fungerar alltid oavsett attack.\n\nOffret hamnar på din BACK_LINE med attacks_left = 0.\n\nAnvändning:\n- Sno motståndarens minion utan att riskera din (behöver inte överleva).\n- Kombinera med låg attack och hög health för att maximera steals.', tags:'enthrall,control,steal,charm' },
    { category:'keyword', title:'POSSESS', body:'När en POSSESS-minion överlever ett anfall mot en fiendekreatur och BÅDA minioner överlever — byter de ägare.\n\nDin POSSESS-minion hamnar hos motståndaren, och fiendekreaturet hamnar hos dig.\nBåda minioner placeras på sin nya ägares BACK_LINE med attacks_left = 0.\n\nOm någon av miniaturerna dör i striden sker inget byte.\n\nMotståndaren kan använda den kapade minionen mot dig — och du kan göra likadant med din nyförvärvade.\n\nAnvändning:\n- Stjäl motståndarens starkaste minion mot kostnaden av din POSSESS-minion.\n- Skapa kaos med strategiska byten av nyckelminioner.', tags:'possess,swap,control,steal' },
    { category:'keyword', title:'RECOVER', body:'Om minionen är skadad vid slutet av ägarens tur läker den X HP.\n\nFormatet är RECOVER_X, t.ex. RECOVER_2 läker 2 HP per tur.\nMinionen kan aldrig läka över sitt max-HP.\n\nAnvändning:\n- Håller tåliga minioner vid liv längre utan stöd från spell.\n- Kombinera med hög HP för en självregenerande tank.', tags:'heal,sustain,endofturn' },

    // Effects — Skada & AOE
    { category:'effect', title:'deal_damage', body:'Delar ut X skada till ett mål.\nAnvänds av spells och minion-abilities.\neffect_value = mängd skada.\ntarget_mode avgör vad som kan träffas.', tags:'damage' },
    { category:'effect', title:'aoe_damage_wave', body:'Delar ut skada till flera grupper i en våg.\neffect_value = skada till primär grupp (ex attackerare).\neffect_arg kan ange extra grupper: friendly_value och core_value.\nEx: Magma Tsunami — 3 till alla attacker, 2 till egna, 1 till core.', tags:'damage,aoe' },
    { category:'effect', title:'damage_and_cant_block', body:'Delar ut X skada till ett mål och förhindrar det från att blockera den aktuella turen.\neffect_value = skada. target_mode = any_minion.', tags:'damage,control' },
    { category:'effect', title:'on_death_splash', body:'Fäster ett emblem på en minion. När den minionen dör delar effekten ut X skada till närmaste mål.\neffect_value = splash-skada. effect_arg = splash:closest.', tags:'damage,deathrattle' },

    // Effects — Kortdrag & Mana
    { category:'effect', title:'draw_card', body:'Drar X kort från ditt deck.\neffect_value = antal kort att dra.', tags:'card-draw' },
    { category:'effect', title:'draw_random_spell', body:'Lägger till ett slumpmässigt spell från ditt deck i handen utan att dra det normalt.\neffect_value = antal spells att lägga till.', tags:'card-draw,spell' },
    { category:'effect', title:'draw_next_turn', body:'Spelaren drar X extra kort i sin nästa DRAW-fas.\neffect_value = antal extra kort.', tags:'card-draw' },
    { category:'effect', title:'gain_mana', body:'Ger spelaren X extra mana direkt.\neffect_arg kan begränsa till "this_turn" eller "next_turn".', tags:'mana,resource' },
    { category:'effect', title:'pay_life_reduce_cost', body:'Spelaren förlorar X HP och alla kort kostar 1 mana mindre resten av turen.\neffect_value = HP-kostnad. effect_arg = cost_reduction:1,this_turn.', tags:'mana,life' },

    // Effects — Healing & Sustain
    { category:'effect', title:'heal', body:'Återställer X HP till ett mål.\neffect_value = mängd HP.\ntarget_mode avgör vad som kan läkas.', tags:'healing' },
    { category:'effect', title:'sacrifice_minion_heal', body:'Offrar en vänlig minion och ger spelaren X HP.\neffect_value = HP att återfå. target_mode = friendly_minion.', tags:'healing,sacrifice' },

    // Effects — Buffar & Debuffar
    { category:'effect', title:'buff_stats', body:'Ger en minion +X attack och +Y HP permanent.\neffect_value = attack-buff. effect_arg = +A/+H-format.', tags:'buff' },
    { category:'effect', title:'buff_attack_temporary', body:'Ger en minion +X attack som varar en begränsad tid.\neffect_arg kan ange "dies_after_turn" (minionen dör efter turen) eller "fire" (skadeflagg).', tags:'buff,temporary' },
    { category:'effect', title:'buff_attack_reduce_hp', body:'Ger en minion +X attack men sätter dess HP till 1.\neffect_value = attack-buff. effect_arg = set_hp:1.', tags:'buff,risk' },
    { category:'effect', title:'buff_attackers', body:'Ger alla egna attackerande minions +X attack denna tur.\neffect_value = attack-buff. target_mode = all_friendly_attackers.', tags:'buff,combat' },
    { category:'effect', title:'buff_tribe_attack', body:'Ger alla egna minions av en viss subtyp +X attack.\neffect_value = attack-buff. effect_arg = subtype:<typ>.', tags:'buff,tribal' },
    { category:'effect', title:'debuff_stats', body:'Ger en minion -X attack och -Y HP som en aura (permanent tills kortet försvinner).\neffect_value = attack-debuff. effect_arg = -A/-H,aura.', tags:'debuff' },
    { category:'effect', title:'recurring_debuff', body:'Ger en minion -X/-X i attack och HP i slutet av varje tur.\neffect_value = mängd per tur. effect_arg = per_turn.', tags:'debuff,dot' },

    // Effects — Vanish & Rörelse
    { category:'effect', title:'vanish', body:'Tar bort ett mål från fältet i X turer (eller permanent).\neffect_arg = duration:1 / duration:2 / duration:permanent.\ntarget_mode avgör vad som kan vanishas (friendly_minion, enemy_minion, any_minion).', tags:'vanish,evasion,control' },
    { category:'effect', title:'vanish_and_damage', body:'Tar bort en minion från fältet (den återkommer nästa tur) och delar ut X skada till ett annat mål.\neffect_value = skada. effect_arg anger skademålet.', tags:'vanish,damage' },
    { category:'effect', title:'vanish_cleanse', body:'Tar bort en vänlig minion från fältet tillfälligt. När den återvänder tas alla debuffar och curses bort.\neffect_value = antal turer borta.', tags:'vanish,cleanse' },
    { category:'effect', title:'vanish_to_lantern', body:'Tar bort en minion och spawnar en 0/4-struktur på FRONT_LINE i dess ställe.\nNär strukturen förstörs återkommer minionen.\ntarget_mode = any_minion.', tags:'vanish,structure' },
    { category:'effect', title:'skip_turn_vanish', body:'Spelaren hoppar över sin tur. Alla egna minions vanishar och återkommer nästa tur. Spelaren tar ingen skada under hoppad tur.\neffect_arg = immune_damage.', tags:'vanish,control' },
    { category:'effect', title:'bounce_attackers', body:'Skickar tillbaka alla fiendeattackerare till motståndarens hand.\ntarget_mode = all_enemy_attackers.', tags:'bounce,control' },

    // Effects — Spawn & Nekromans
    { category:'effect', title:'spawn_tokens', body:'Spawnar X tokens med specificerade stats på fältet.\neffect_value = antal tokens. effect_arg = attack/hp/namn/flaggor.', tags:'spawn,tokens' },
    { category:'effect', title:'resurrect_dead_this_turn', body:'Alla minions som dog under denna tur återkommer till ägarens BACK_LINE.\ntarget_mode = self (påverkar alla egna döda den turen).', tags:'resurrect,necro' },
    { category:'effect', title:'banish_grave_spawn', body:'Tar bort X slumpmässiga minions från fiendens gravhög permanent och spawnar ett Skeleton per borttagen minion.\neffect_value = antal. effect_arg = spawn:<stats/typ>.', tags:'grave,spawn' },
    { category:'effect', title:'mass_reanimate_as_spirit', body:'Tar bort X minions från den egna gravhögen och spawnar en kraftfull Spirit-minion. Ger dessutom +1 attack till alla egna minions.\neffect_value = antal från graven. effect_arg = spawn:<stats> och buff.', tags:'grave,spawn,buff' },
    { category:'effect', title:'on_death_spawn_spirit', body:'Fäster en deathrattle på en vänlig minion. När den dör spawnas en Spirit med angivna stats och DASH.\neffect_arg = spawn:<stats/typ>/DASH.', tags:'deathrattle,spawn' },
    { category:'effect', title:'sacrifice_tribe_buff_hp', body:'Offrar alla egna minions av en viss subtyp och ger en vänlig minion +HP lika med antal offrade (max X).\neffect_arg = subtype:<typ>,max:<X>.', tags:'sacrifice,buff,tribal' },
    { category:'effect', title:'sacrifice_tribe_draw', body:'Dödar alla egna minions av en viss subtyp och drar ett kort per dödad.\neffect_arg = subtype:<typ>.', tags:'sacrifice,card-draw,tribal' },
    { category:'effect', title:'shuffle_tribe_on_death', body:'Alla minions av en viss subtyp som dör denna tur blandas tillbaka i decket istället för att gå till graven.\neffect_arg = subtype:<typ>,this_turn.', tags:'grave,shuffle,tribal' },

    // Effects — Kontroll & Special
    { category:'effect', title:'clone_minion', body:'Kopierar en minion och lägger kopian på ditt fält. Kopians stats sätts till angivet värde.\neffect_arg = set_stats:A/H.', tags:'copy,spawn' },
    { category:'effect', title:'destroy_structure', body:'Förstör omedelbart en vald struktur.\ntarget_mode = any_structure.', tags:'removal,structure' },
    { category:'effect', title:'transform_minion', body:'Förvandlar en minion med X eller lägre attack till en ny minion med angivna stats.\neffect_arg = max_attack:<X>,into:<A>/<H>/<Namn>.', tags:'transform,removal' },
    { category:'effect', title:'force_attack_hero', body:'Tvingar en fiendeминion att attackera din hero nästa attackfas istället för att välja mål fritt.\ntarget_mode = enemy_minion.', tags:'control,combat' },
    { category:'effect', title:'cant_block', body:'Förhindrar en minion från att blockera under sin nästa blockfas.\neffect_value = antal turer. target_mode = enemy_minion.', tags:'control,combat' },
    { category:'effect', title:'trap_minion', body:'Låser en minion i en fälla i X turer. Om minionen dör i fällan spawnas en Spectre för dig.\neffect_value = turer. effect_arg = on_death_spawn:<stats/typ>/friendly.', tags:'trap,control' },
    { category:'effect', title:'lock_then_release', body:'Låser en minion i X turer, sedan får den +3/+3 och tvingas attackera din core.\neffect_value = låsturer. effect_arg = buff:3/3,force_attack_core.', tags:'control,buff' },
    { category:'effect', title:'give_stealth', body:'Ger en vänlig minion STEALTH i X turer — kan inte väljas som mål av motspelaren.\neffect_value = antal turer.', tags:'stealth,evasion' },
    { category:'effect', title:'give_spell_absorb', body:'Ger en vänlig minion SPELL_ABSORB — nästa spell som riktas mot minionen absorberas och nekas.\ntarget_mode = friendly_minion.', tags:'protection,magic' },
    { category:'effect', title:'punish_card_play', body:'Nästa tur tar fienden X skada för varje kort de spelar.\neffect_value = skada per kort. effect_arg = per_card,next_turn.', tags:'control,damage' },
    { category:'effect', title:'conditional_spawn', body:'Spawnar en kraftfull minion om ett villkor är uppfyllt (ex spelaren är under X HP).\neffect_arg = condition:<typ>:<värde>,spawn:<A>/<H>/<Namn>/<keyword>.', tags:'spawn,conditional' },
    { category:'effect', title:'absorb_convert_to_attack', body:'Absorberar all inkommande skada till en vänlig minion under en tur och ger den lika mycket i attackbuff nästa tur.\ntarget_mode = friendly_minion.', tags:'defense,buff' },
    { category:'effect', title:'stasis_minion', body:'Sätter en skadad minion till 1 HP och gör den omöjlig att attackera tills ägarens nästa tur.\neffect_value = HP att sätta. effect_arg = untargetable.', tags:'protection,stasis' },
    { category:'effect', title:'survive_lethal', body:'Om en vänlig minion tar exakt dödlig skada (skada = nuvarande HP) överlever den med 1 HP den turen.\neffect_arg = condition:exact_lethal.', tags:'protection,combat' },
    { category:'effect', title:'core_trap', body:'Din core tar max 1 skada per attacker denna tur. Dessutom tar alla attackerande fiender X skada som svar.\neffect_value = svarsskada. effect_arg = max_core_damage:1,retaliate_all_attackers.', tags:'defense,damage' },

    // Abilities
    { category:'ability', title:'activate', body:'Triggern "activate" innebär att spelaren manuellt aktiverar förmågan under sin tur mot en kostnad (ability_cost mana).\nMinionen måste vara i FRONT_LINE eller BACK_LINE — den kan inte ha attackerat samma tur.', tags:'trigger,active' },
    { category:'ability', title:'on_play', body:'Förmågan triggar automatiskt när minionen spelas från handen.\nIngen extra kostnad — effekten sker direkt.', tags:'trigger,passive' },
    { category:'ability', title:'on_death', body:'Förmågan triggar när minionen dör.\nDeathrattle-effekter löser sig efter striden.', tags:'trigger,deathrattle' },
    { category:'ability', title:'on_attack', body:'Förmågan triggar varje gång minionen attackerar.', tags:'trigger,passive' },
    { category:'ability', title:'on_damage', body:'Förmågan triggar när minionen tar skada (oavsett källa).', tags:'trigger,reactive' },
    { category:'ability', title:'on_kill', body:'Förmågan triggar när minionen dödar en annan minion i strid.', tags:'trigger,combat' },
    { category:'ability', title:'on_core_hit', body:'Förmågan triggar när minionen träffar motståndarens core direkt.', tags:'trigger,combat' },
    { category:'ability', title:'on_deal_damage', body:'Förmågan triggar varje gång minionen delar ut skada (inkl. ability-skada).', tags:'trigger,damage' },
    { category:'ability', title:'on_draw', body:'Förmågan triggar när kortens ägare drar ett kort.', tags:'trigger,card-draw' },
    { category:'ability', title:'on_tribe_death', body:'Förmågan triggar när en vänlig minion av en specifik subtyp dör.\nability_arg = subtype:<typ>.', tags:'trigger,tribal' },
    { category:'ability', title:'on_survive_turn', body:'Förmågan triggar om minionen överlever till slutet av ägarens tur (den var vid liv vid turstarten och levde kvar).', tags:'trigger,endurance' },
    { category:'ability', title:'passive', body:'Förmågan är alltid aktiv och kräver ingen trigger.\nGäller konstant så länge minionen/strukturen är på fältet.', tags:'trigger,passive' },
    { category:'ability', title:'return_to_hand', body:'Skickar minionen tillbaka till ägarens hand.\nAble_id används vanligen med trigger on_damage eller on_attack.\nAll buffar som applicerats på fältet försvinner.', tags:'bounce,defense' },
    { category:'ability', title:'vanish', body:'Minionen försvinner från fältet i X turer (eller permanent) när förmågan triggar.\nability_arg = duration:1 / duration:2 / duration:permanent.\nability_trigger avgör när det sker (on_play, on_attack, activate, osv.).', tags:'vanish,evasion,control' },
    { category:'ability', title:'vanish_after_attack', body:'Minionen försvinner från fältet efter sin attack och återkommer i BACK_LINE i nästa tur.\nability_arg = duration:1_turn.', tags:'vanish,evasion' },
    { category:'ability', title:'phantom_damage', body:'Minionen delar ut X skada som "phantom" — skadan beräknas separat och kan penetrera visst försvar.\nability_value = phantomskada.', tags:'damage,piercing' },
    { category:'ability', title:'swap_sides', body:'Om minionen överlever sin attack byter den och målet sida — de kontrolleras nu av respektive motståndare.\nability_arg = condition:self_survives.', tags:'control,combat' },
    { category:'ability', title:'consume', body:'När minionen dödar en fiende äter den upp dem och absorberar stats.\nability_arg styr vilka stats som tas (attack/health/both).', tags:'combat,growth' },
    { category:'ability', title:'tribe_buff_attack', body:'Passiv aura: minionen får +X attack per vänlig minion av viss subtyp på fältet.\nability_arg = subtype:<typ>,max:<X>.', tags:'passive,buff,tribal' },
    { category:'ability', title:'give_stealth', body:'Ger minionen STEALTH under en angiven period (ex denna attack).\nability_trigger = on_attack → aktiv under attackfasen.', tags:'stealth,evasion' },
    { category:'ability', title:'reduce_spell_cost', body:'Passiv aura: spells i ägarens hand kostar X mana mindre.\nability_value = kostnadsreduktion.', tags:'passive,mana,spell' },
    { category:'ability', title:'gain_mana', body:'Ger spelaren X extra mana.\nKan triggas av on_attack, on_core_hit, on_draw, on_tribe_death etc.\nability_arg kan ange "next_turn" eller "extra".', tags:'mana,resource' },
    { category:'ability', title:'heal_on_kill', body:'Minionen återfår X HP varje gång den dödar en fiende i strid.\nability_value = HP att återfå.', tags:'sustain,combat' },
    { category:'ability', title:'aoe_damage', body:'Delar ut X skada till alla måls i en grupp (ex all_enemy_minions).\nability_trigger anger när effekten utlöses.\nability_target_mode anger gruppen.', tags:'damage,aoe' },
    { category:'ability', title:'buff_attack_if_first', body:'Om minionen är den första att attackera denna tur får den +X attack under turen.\nability_arg = condition:first_attacker,duration:1_turn.', tags:'buff,combat,conditional' },
    { category:'ability', title:'dies_after_damage', body:'Minionen dör omedelbart efter att den delar ut skada (oavsett om den träffas tillbaka).\nability_trigger = on_deal_damage.', tags:'sacrifice,aggressive' },
    { category:'ability', title:'draw_card', body:'Drar X kort från decket.\nability_trigger anger när draget sker (ex on_tribe_death, on_core_hit).', tags:'card-draw' },
    { category:'ability', title:'spawn_mine', body:'Spawnar en 0/1-struktur (mina) i FRONT_LINE. Minan attackerar den första angriparen och delar ut X skada.\nability_value = skada. ability_arg = stats/typ/beteende.', tags:'spawn,trap,structure' },
    { category:'ability', title:'fear_to_backline', body:'Tvingar alla fiendeминions att dra sig tillbaka till BACK_LINE och förlora sin attackdeklaration.\nability_trigger = on_attack. ability_target_mode = all_enemy_minions.', tags:'control,fear' },
    { category:'ability', title:'block_cost', body:'Motspelaren måste betala X mana för att blockera den här minionen.\nOm motspelaren inte kan eller vill betala kan minionen inte blockas.\nability_value = manakostnad.', tags:'evasion,cost' },
    { category:'ability', title:'shock_aura', body:'Alla fiender som möter minionen i strid tar X skada innan slags löses.\nability_value = preshock-skada.', tags:'damage,aura,combat' },
    { category:'ability', title:'grab', body:'Om minionen delar ut skada till ett mål som överlever kan det målet inte blockera under resten av attackfasen.\nability_trigger = on_deal_damage. ability_arg = condition:target_survives.', tags:'control,combat' },

    // Passives
    { category:'passive', title:'pack_buff', body:'Passiv aura: minionen buffar sig själv baserat på antalet andra vänliga minions på fältet.\npassive_arg = stat[:subtype] — stat är atk/hp/both, subtype (valfri) begränsar till en subtyp, ex "atk:skeleton".\npassive_value = buff per matchande minion.\npassive_cap = maximalt antal minions som räknas (0 = obegränsat).\nBuffen spåras via pack_aura_atk/pack_aura_hp och räknas om varje gång brädet ändras.', tags:'passive,aura,tribal,buff' },

    // Regler
    { category:'rule', title:'Zoner — FRONT_LINE & BACK_LINE', body:'Alla minions börjar i BACK_LINE när de spelas (om de inte har DASH).\nFrån FRONT_LINE kan de attackera.\nFlytt sker automatiskt i slutet av ägarens tur.', tags:'zones,movement' },
    { category:'rule', title:'Faser per tur', body:'DRAW → MAIN → ATTACK → BLOCK → CLEANUP → END_TURN\n\nDRAW: Spelaren drar ett kort.\nMAIN: Spela kort, aktivera förmågor.\nATTACK: Deklarera attacker med FRONT_LINE-minions.\nBLOCK: Motspelaren tilldelar blockers.\nCLEANUP: Strid löses, döda minions tas bort.\nEND_TURN: Korteffekter med "efter tur"-villkor utlöses.', tags:'phases,turn' },
    { category:'rule', title:'Mana', body:'Varje spelare börjar med 1 mana och ökar med 1 per tur upp till max (10 eller konfigurerat).\nOanvänd mana försvinner i slutet av turen — den rullas inte över.', tags:'resources,mana' },
    { category:'rule', title:'Kortens UID-system', body:'Varje kortinstans får ett unikt runtime-ID (uid).\nSpelare 0 börjar på uid 1, spelare 1 börjar på 1 000 000.\nDetta förhindrar kollisioner mellan spelares kort.', tags:'technical,uid' },
    { category:'rule', title:'Blockfönster', body:'Efter att attackeraren deklarerats öppnar servern ett blockfönster.\nMotspelaren har BLOCK_TIME sekunder på sig att sätta blockers.\nOm ingen blockar går attacken igenom direkt mot hjälten.', tags:'combat,timing' },

    // Förslag
    { category:'suggestion', title:'Mall för nya förslag', body:'Använd den här posten som mall.\nBeskriv:\n1. Problemet / idén\n2. Föreslaget beteende\n3. Eventuella undantag eller interaktioner\n4. Prioritet (låg/medium/hög)', tags:'meta' },
  ];

  for (const item of seed) {
    if (!existingTitles.has(item.title)) {
      await pb.collection('game_docs').create(item);
    }
  }
}

// Kör seed och rendera när sidan visas
const origShowPage = showPage;

// ── Mallar ────────────────────────────────────────────────────────────────────
let activeTplType  = '';
let editingTpl     = null;

const tplGrid          = document.getElementById('tpl-grid');
const tplEditorOverlay = document.getElementById('tpl-editor-overlay');

async function loadTemplates() {
  try {
    const opts = { sort: '-is_builtin' };
    if (activeTplType) opts.filter = `card_type = "${activeTplType}"`;
    return await pb.collection('card_templates').getFullList({ ...opts, requestKey: null });
  } catch (err) {
    console.error(err);
    return [];
  }
}

function renderTplCard(tpl) {
  const data  = tpl.card_data  || {};
  const notes = tpl.field_notes || {};

  const rows = Object.entries(data)
    .filter(([, v]) => v !== '' && v !== null && v !== undefined)
    .map(([k, v]) => `
      <tr>
        <td class="tpl-field-key">${k}</td>
        <td class="tpl-field-val"><code>${String(v).replace(/</g,'&lt;')}</code></td>
        <td class="tpl-field-note">${notes[k] ? String(notes[k]).replace(/</g,'&lt;') : ''}</td>
      </tr>`).join('');

  const badgeCls = `tpl-badge-${tpl.card_type}`;

  return `
    <div class="tpl-card" data-tpl-id="${tpl.id}">
      <div class="tpl-card-header">
        <div>
          <div class="tpl-card-title">${tpl.name}</div>
          ${tpl.description ? `<div class="tpl-card-desc">${tpl.description}</div>` : ''}
        </div>
        <span class="tpl-type-badge ${badgeCls}">${tpl.card_type}</span>
      </div>
      ${rows ? `
        <div class="tpl-field-guide">
          <table class="tpl-field-table">
            <thead><tr><th>Fält</th><th>Värde</th><th>Förklaring</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>` : ''}
      <div class="tpl-card-footer">
        ${tpl.is_builtin
          ? '<span class="tpl-builtin-label">Inbyggd mall</span>'
          : `<button class="btn btn-secondary tpl-edit-btn" data-tpl-id="${tpl.id}">Redigera</button>`}
        <button class="btn btn-secondary tpl-dl-btn" data-tpl-id="${tpl.id}" title="Ladda ner mall som JSON">Ladda ner</button>
        <button class="btn btn-primary tpl-use-btn" data-tpl-id="${tpl.id}" style="margin-left:auto">Använd mall →</button>
      </div>
    </div>`;
}

async function renderTplGrid() {
  tplGrid.innerHTML = '<p style="color:var(--muted);padding:20px 0">Laddar…</p>';
  const tpls = await loadTemplates();
  if (!tpls.length) {
    tplGrid.innerHTML = '<p style="color:var(--muted);padding:20px 0">Inga mallar hittades.</p>';
    return;
  }
  tplGrid.innerHTML = tpls.map(renderTplCard).join('');

  tplGrid.querySelectorAll('.tpl-use-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const tpl = tpls.find(t => String(t.id) === btn.dataset.tplId);
      if (tpl) await applyTemplate(tpl);
    });
  });

  tplGrid.querySelectorAll('.tpl-edit-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tpl = tpls.find(t => String(t.id) === btn.dataset.tplId);
      if (tpl) openTplEditor(tpl);
    });
  });

  tplGrid.querySelectorAll('.tpl-dl-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tpl = tpls.find(t => String(t.id) === btn.dataset.tplId);
      if (!tpl) return;
      const payload = { name: tpl.name, card_type: tpl.card_type, description: tpl.description || '', card_data: tpl.card_data || {}, notes: tpl.notes || {} };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `mall_${(tpl.name || tpl.id).replace(/\s+/g, '_').toLowerCase()}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    });
  });
}

async function applyTemplate(tpl) {
  await resetForm();
  const data = tpl.card_data || {};

  const type = data.card_type || tpl.card_type;
  setFieldVal('card_type', type);
  updateTypeSections();

  Object.entries(data).forEach(([k, v]) => {
    if (k === 'keywords') {
      resetKeywords();
      if (v) {
        v.split(',').map(kw => kw.trim()).filter(Boolean).forEach(kw => {
          createKwPill(kw);
          const pill = kwPicker.querySelector(`[data-kw="${kw}"]`);
          if (pill) pill.classList.add('active');
        });
        syncKwHidden();
      }
    } else {
      setFieldVal(k, v);
    }
  });

  setFieldVal('card_type', type);
  updateTypeSections();
  showPage('page-add');
  showToast(`Mall "${tpl.name}" applicerad!`);
}

function openTplEditor(tpl = null) {
  editingTpl = tpl;
  document.getElementById('tpl-editor-title').textContent = tpl ? 'Redigera mall' : 'Ny mall';
  document.getElementById('tpl-card-type').value    = tpl?.card_type    || 'minion';
  document.getElementById('tpl-name').value         = tpl?.name         || '';
  document.getElementById('tpl-description').value  = tpl?.description  || '';
  document.getElementById('tpl-card-data').value    = tpl?.card_data    ? JSON.stringify(tpl.card_data,  null, 2) : '';
  document.getElementById('tpl-field-notes').value  = tpl?.field_notes  ? JSON.stringify(tpl.field_notes, null, 2) : '';
  document.getElementById('btn-tpl-delete').style.display = tpl && !tpl.is_builtin ? 'inline-block' : 'none';
  document.getElementById('tpl-json-error').style.display = 'none';
  tplEditorOverlay.classList.add('open');
}

function closeTplEditor() {
  tplEditorOverlay.classList.remove('open');
  editingTpl = null;
}

document.getElementById('btn-new-tpl').addEventListener('click', () => openTplEditor());
document.getElementById('btn-tpl-cancel').addEventListener('click', closeTplEditor);
document.getElementById('btn-tpl-close').addEventListener('click', closeTplEditor);
tplEditorOverlay.addEventListener('click', e => { if (e.target === tplEditorOverlay) closeTplEditor(); });

document.getElementById('btn-tpl-save').addEventListener('click', async () => {
  const errEl = document.getElementById('tpl-json-error');
  errEl.style.display = 'none';

  const name = document.getElementById('tpl-name').value.trim();
  if (!name) { showToast('Mallnamn krävs.'); return; }

  let card_data = {}, field_notes = {};
  try {
    const rawData = document.getElementById('tpl-card-data').value.trim();
    if (rawData) card_data = JSON.parse(rawData);
  } catch (e) {
    errEl.textContent = 'Ogiltig JSON i Kortdata: ' + e.message;
    errEl.style.display = 'block';
    return;
  }
  try {
    const rawNotes = document.getElementById('tpl-field-notes').value.trim();
    if (rawNotes) field_notes = JSON.parse(rawNotes);
  } catch (e) {
    errEl.textContent = 'Ogiltig JSON i Fältnoter: ' + e.message;
    errEl.style.display = 'block';
    return;
  }

  const payload = {
    name,
    description: document.getElementById('tpl-description').value.trim(),
    card_type:   document.getElementById('tpl-card-type').value,
    card_data,
    field_notes,
    is_builtin:  false,
  };

  if (editingTpl) {
    await pb.collection('card_templates').update(editingTpl.id, payload);
    showToast('Mall uppdaterad!');
  } else {
    await pb.collection('card_templates').create(payload);
    showToast('Mall sparad!');
  }
  closeTplEditor();
  renderTplGrid();
});

document.getElementById('btn-tpl-delete').addEventListener('click', async () => {
  if (!editingTpl || editingTpl.is_builtin) return;
  await pb.collection('card_templates').delete(editingTpl.id);
  showToast('Mall borttagen.');
  closeTplEditor();
  renderTplGrid();
});

// Tabb-logik för Mallar/Regelguide
document.querySelectorAll('.tpl-tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tpl-tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tpl-tab-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(`tpl-tab-${btn.dataset.tab}`).classList.add('active');
  });
});

document.querySelectorAll('.tpl-type-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tpl-type-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeTplType = btn.dataset.type;
    renderTplGrid();
  });
});

async function seedTemplatesIfEmpty() {
  const res = await pb.collection('card_templates').getList(1, 1).catch(() => ({ totalItems: 0 }));
  if (res.totalItems > 0) return;

  const seed = [
    // ── MINIONS ──────────────────────────────────────────────────────────
    {
      name: 'Enkel Minion — 2/2 utan förmåga',
      description: 'Den enklaste möjliga minionen. Bra startpunkt. Byt stats och klass efter behov.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:2, card_class:'Neutral', rarity:'common',
        description:'',
        attack:2, health:2, subtype:'',
      },
      field_notes: {
        mana: 'Kostnaden för att spela kortet. Tumregel: en "rättvis" 2/2 kostar 2 mana.',
        card_class: 'Neutral = alla klasser kan spela den. Dark, Wasteland, The Blue, Forest = klassspecifik.',
        rarity: 'common = dyker upp ofta i draft. legendary = max 1 kopia, designas som unika gamechangers.',
        attack: 'Skada minionen gör varje attack. 0 = kan inte anfalla effektivt.',
        health: 'HP-poäng. Minst 1. Noll = dör.',
        subtype: 'Undertyp visas under kortnamnet, t.ex. "Beast" eller "Undead". Lämna tomt om ingen.',
      },
    },
    {
      name: 'Minion med AIRBORNE',
      description: 'Flying-minion som bara kan blockas av andra AIRBORNE eller REACH. Bra aggro-hottar.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:2, card_class:'Dark', rarity:'common',
        description:'Flying.',
        keywords:'AIRBORNE',
        attack:2, health:1, subtype:'Beast',
      },
      field_notes: {
        keywords: 'AIRBORNE = kan bara blockas av AIRBORNE eller REACH. Skriv alltid VERSALER. Flera keywords: "AIRBORNE, RANGE".',
        description: 'Kortets regeltext. Skriv ut keywords här med stor bokstav för tydlighet: "Flying."',
        attack: '2 attack med 1 health = fragil men hotfull. Svårt att blocka utan AIRBORNE/REACH.',
        subtype: 'Beast = tematisk för flygande djur. Kan ge synergier med beastsynergikort.',
      },
    },
    {
      name: 'Tank-minion (hög health, låg attack)',
      description: 'Defensiv minion som är svår att ta bort. Blockerar hot och absorberar skada.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'Forest', rarity:'common',
        description:'',
        attack:1, health:6, subtype:'',
      },
      field_notes: {
        attack: '1 attack = minimal offensiv kraft. Designad för att blocka, inte anfalla.',
        health: '6 health för 3 mana = extremt defensivt. Kostar fienden mycket resurser att ta bort.',
        mana: '3 mana 1/6 är en klassisk "wall"-minion. Bra i defensiva decks.',
      },
    },
    {
      name: 'Activate — Gör 3 skada (Soul Weaver)',
      description: 'Aktiverbar förmåga: Spelaren klickar manuellt och betalar 1 mana för att göra 2 skada mot valfritt mål.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:4, card_class:'Dark', rarity:'rare',
        description:'Activate (1): Deal 2 damage to any target.',
        keywords:'VAMPIRISM',
        attack:3, health:4, subtype:'Specter',
        ability_id:'deal_damage', ability_trigger:'activate',
        ability_cost:1, ability_target_mode:'any_target',
        ability_targeting_mode:'explicit', ability_value:2,
      },
      field_notes: {
        ability_trigger: 'activate = spelaren klickar manuellt och betalar kostnaden. Kan bara aktiveras en gång per tur och INTE samma tur minionen anföll.',
        ability_cost: '1 = kostar 1 mana ATT AKTIVERA, utöver kortets spelkostnad på 4. Totalt: 4 mana att spela + 1 mana att aktivera.',
        ability_id: 'deal_damage = gör X skada mot ett mål.',
        ability_value: '2 = skadan som görs. Öka för kraftigare förmåga (och höj mana/cost).',
        ability_target_mode: 'any_target = spelaren väljer minion ELLER hjälte fritt.',
        ability_targeting_mode: 'explicit = spelaren klickar manuellt på målet.',
        keywords: 'VAMPIRISM = läker ägaren med lika mycket skada som minionen gör. Kombineras fint med activate.',
      },
    },
    {
      name: 'Activate — Läk hjälten (Discard-kostnad)',
      description: 'Aktiveras genom att kasta ett kort istället för mana. Kraftfull men riskabel.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'Dark', rarity:'uncommon',
        description:'Activate (discard 1): Restore 4 health to your hero.',
        attack:2, health:4, subtype:'Shaman',
        ability_id:'heal', ability_trigger:'activate',
        ability_cost:0, ability_target_mode:'friendly_hero',
        ability_targeting_mode:'auto', ability_value:4,
        ability_arg:'cost:discard:1',
      },
      field_notes: {
        ability_arg: 'cost:discard:1 = spelaren måste kasta 1 kort (väljer själv vilket) för att aktivera. Sätt ability_cost till 0 när du använder discard-kostnad.',
        ability_cost: '0 = ingen manakostnad. Kostnaden är istället ability_arg (discard 1).',
        ability_id: 'heal = återställer X HP till ett mål.',
        ability_value: '4 = mängden HP som läks.',
        ability_target_mode: 'friendly_hero = läker bara din hjälte.',
        ability_targeting_mode: 'auto = inget manuellt val behövs. Läker automatiskt rätt mål.',
      },
    },
    {
      name: 'Activate — Dra ett kort',
      description: 'Betala 1 mana för att dra ett kort. Ger kortdragning på en stabil minion.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'The Blue', rarity:'uncommon',
        description:'Activate (1): Draw a card.',
        attack:1, health:3, subtype:'Scholar',
        ability_id:'draw_card', ability_trigger:'activate',
        ability_cost:1, ability_target_mode:'self',
        ability_targeting_mode:'auto', ability_value:1,
      },
      field_notes: {
        ability_id: 'draw_card = drar X kort från ditt deck till handen.',
        ability_value: '1 = dra ett kort. Sätt till 2 för dubbeldragning (höj cost).',
        ability_target_mode: 'self = kortet drar till ägaren. Inget målval visas.',
        ability_targeting_mode: 'auto = ingen dialog. Drar direkt.',
        ability_cost: '1 = betala 1 mana extra per dragning. Balanserat.',
      },
    },
    {
      name: 'On_play — Slumpmässig skada (Battlecry)',
      description: 'Triggar automatiskt vid inläggning och gör 2 skada mot en slumpmässig fiendes minion.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'Wasteland', rarity:'uncommon',
        description:'Battlecry: Deal 2 damage to a random enemy minion.',
        attack:2, health:3,
        ability_id:'deal_damage', ability_trigger:'on_play',
        ability_cost:0, ability_target_mode:'enemy_minion',
        ability_targeting_mode:'random', ability_value:2,
      },
      field_notes: {
        ability_trigger: 'on_play = triggar direkt när kortet spelas. Inga extra kostnader — effekten ingår i grundkostnaden.',
        ability_targeting_mode: 'random = servern väljer ett slumpmässigt giltigt mål automatiskt. Spelaren klickar ingenting.',
        ability_target_mode: 'enemy_minion = bara fiendens minions är giltiga mål. Hjältar träffas inte.',
        ability_value: '2 = skada. Lagom mot 2-mana-minions. 3 dödar de flesta 3-hälsa-minions.',
      },
    },
    {
      name: 'On_death — Dra ett kort (Deathrattle)',
      description: 'Deathrattle: kortet drar ett kort när minionen dör. Belönar fienden för att ta bort den.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'Wasteland', rarity:'rare',
        description:'Deathrattle: Draw a card.',
        attack:2, health:2, subtype:'Specter',
        ability_id:'draw_card', ability_trigger:'on_death',
        ability_cost:0, ability_targeting_mode:'auto', ability_value:1,
      },
      field_notes: {
        ability_trigger: 'on_death = triggar när minionen dör. Löser sig efter stridsupplösning — minionen är redan borta.',
        ability_id: 'draw_card = drar kort till ägarens hand.',
        ability_value: '1 = ett kort. Sätt 2 för kraftig deathrattle (höj manakostnad).',
        ability_targeting_mode: 'auto = inget val. Kortet dras direkt.',
        mana: '3 mana 2/2 med deathrattle är fair — effekten kompenserar de svaga statsarna.',
      },
    },
    {
      name: 'On_attack — Vampirism-trigger',
      description: 'Varje gång minionen anfaller triggar förmågan. Här: läker ägaren för 1 per attack.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:3, card_class:'Dark', rarity:'rare',
        description:'On Attack: Restore 1 health to your hero.',
        attack:3, health:3,
        ability_id:'heal', ability_trigger:'on_attack',
        ability_cost:0, ability_target_mode:'friendly_hero',
        ability_targeting_mode:'auto', ability_value:1,
      },
      field_notes: {
        ability_trigger: 'on_attack = triggar VARJE GÅNG minionen anfaller — inte bara en gång. Kan stapla upp läkning.',
        ability_id: 'heal = läker målet.',
        ability_value: '1 = läker 1 HP per attack. Litet men konstant. Öka för starkare effekt.',
        ability_target_mode: 'friendly_hero = läker din hjälte varje gång minionen anfaller.',
      },
    },
    {
      name: 'POISON + FIRST_STRIKE (enkel removal)',
      description: 'POISON dödar allt den skadar. FIRST_STRIKE slår innan motståndaren. Dödlig kombination.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:4, card_class:'Dark', rarity:'rare',
        description:'First Strike. Poison.',
        keywords:'FIRST_STRIKE, POISON',
        attack:1, health:3, subtype:'Demon',
      },
      field_notes: {
        keywords: 'FIRST_STRIKE + POISON = slår sin 1-skada INNAN motståndaren och dödar den direkt oavsett health. Extremt effektiv removal.',
        attack: '1 attack räcker med POISON — varje poäng skada dödar. Håll attack låg och kompensera med health.',
        health: '3 health = överlever de flesta 2-mana-minions utan POISON/FIRST_STRIKE.',
        mana: '4 mana för dessa keywords är rätt balanserat — effekterna är starka.',
      },
    },
    {
      name: 'CANT_ATTACK + hög health (Pure Tank)',
      description: 'Kan aldrig anfalla men absorberar enormt mycket skada. Köper tid för din strategi.',
      card_type: 'minion', is_builtin: true,
      card_data: {
        mana:2, card_class:'Forest', rarity:'common',
        description:'Can\'t Attack.',
        keywords:'CANT_ATTACK',
        attack:0, health:8, subtype:'',
      },
      field_notes: {
        keywords: 'CANT_ATTACK = minionen kan ALDRIG deklarera attacker. Kan fortfarande blockera och använda activate-förmågor.',
        health: '8 health för 2 mana är extremt. Balansen = noll offensiv kraft. Bra för time-stalling.',
        attack: '0 attack = meningslöst att anfalla med. Håll alltid på 0 för CANT_ATTACK-minions.',
      },
    },

    // ── SPELLS ──────────────────────────────────────────────────────────
    {
      name: 'Enkel skadespell — 3 skada',
      description: 'Grundläggande skadespell. Spelaren väljer målet. Kan träffa minion eller hjälte.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:2, card_class:'Dark', rarity:'common',
        description:'Deal 3 damage to any target.',
        effect_id:'deal_damage', effect_value:3,
        target_mode:'any_target', targeting_mode:'explicit',
        school:'Shadow', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        effect_id: 'deal_damage = gör X skada.',
        effect_value: '3 = mängden skada. Tumregel: 3 för 2 mana, 4–5 för 3 mana, 6–7 för 4 mana.',
        target_mode: 'any_target = spelaren väljer minion eller hjälte fritt. Mest flexibelt.',
        targeting_mode: 'explicit = spelaren klickar på målet. Alltid explicit när spelaren ska välja.',
        school: 'Shadow = magiskola för flavortext. Påverkar inte gameplay direkt.',
        repeat_count: '1 = träffar en gång. Öka för multi-hit (kombinera med repeat_mode).',
      },
    },
    {
      name: 'Riktat mot minion — inte hjälte',
      description: 'Removal-spell som bara kan träffa minions. Bra för board clear utan face-skada.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:2, card_class:'Forest', rarity:'common',
        description:'Deal 4 damage to a minion.',
        effect_id:'deal_damage', effect_value:4,
        target_mode:'target_minion', targeting_mode:'explicit',
        school:'Nature', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        target_mode: 'target_minion = kan bara träffa minions (vän eller fiende), INTE hjältar. Bra removal.',
        effect_value: '4 skada för 2 mana när det bara kan träffa minions — mer värde per mana.',
        targeting_mode: 'explicit = spelaren klickar på vilken minion de vill ta bort.',
      },
    },
    {
      name: 'Slumpmässig fiendes minion',
      description: 'Träffar en slumpmässig fiendes minion automatiskt. Spelaren väljer inget mål.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:1, card_class:'Wasteland', rarity:'common',
        description:'Deal 2 damage to a random enemy minion.',
        effect_id:'deal_damage', effect_value:2,
        target_mode:'enemy_minion', targeting_mode:'random',
        school:'Dark', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        targeting_mode: 'random = servern slumpar ett mål automatiskt. Spelaren klickar ingenting.',
        target_mode: 'enemy_minion = slumpar BARA bland fiendens minions. Hjälten är aldrig mål.',
        mana: '1 mana för 2 slumpmässig skada = hög effektivitet men osäkert mål.',
      },
    },
    {
      name: 'AOE-spell — träffar 4 minions',
      description: 'Gör 1 skada mot 4 slumpmässiga fiendes minions (kan träffa samma igen). Bra mot wide boards.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:3, card_class:'The Blue', rarity:'uncommon',
        description:'Deal 1 damage to 4 random enemy minions.',
        effect_id:'deal_damage', effect_value:1,
        target_mode:'enemy_minion', targeting_mode:'random',
        school:'Storm', repeat_count:4, repeat_mode:'reroll_each_time',
      },
      field_notes: {
        repeat_count: '4 = träffar 4 gånger. Totalt 4 skada fördelat på 1–4 minions.',
        repeat_mode: 'reroll_each_time = nytt slumpmål för varje träff. En minion kan träffas flera gånger om det inte finns 4 stycken.',
        targeting_mode: 'random + reroll = klassisk AOE-spell. Ingen spelarkontroll på fördelning.',
        effect_value: '1 per träff. Dödar tokens och svaga minions. Öka för hårdare AOE (och höj mana).',
      },
    },
    {
      name: 'Kedjebolt — studsar 2 gånger (Chain Lightning)',
      description: 'Spelaren väljer originalmålet. Blixtbulten studsar sedan till 2 slumpmässiga extra mål.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:3, card_class:'The Blue', rarity:'rare',
        description:'Deal 2 damage. Bounces to 2 additional random targets.',
        effect_id:'chain', effect_value:2,
        target_mode:'any_target', targeting_mode:'explicit',
        school:'Storm', repeat_count:2, repeat_mode:'reroll_each_time',
      },
      field_notes: {
        effect_id: 'chain = effekten studsar till extra mål efter originalet.',
        repeat_count: '2 = studsar till 2 EXTRA mål. Totalt 3 träffar (1 original + 2 studsar).',
        repeat_mode: 'reroll_each_time = nytt slumpmål per studs. Kan träffa vänner eller fiender beroende på target_mode.',
        targeting_mode: 'explicit = spelaren väljer originalmålet. Studsarna är alltid slumpmässiga.',
        effect_value: '2 per träff inklusive studsar.',
      },
    },
    {
      name: 'Läkespell — återställ 5 HP',
      description: 'Läker ägarens hjälte för 5 HP. Enkel och pålitlig defensiv stavning.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:2, card_class:'Forest', rarity:'common',
        description:'Restore 5 health to your hero.',
        effect_id:'heal', effect_value:5,
        target_mode:'friendly_hero', targeting_mode:'auto',
        school:'Blood', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        effect_id: 'heal = återställer X HP till målet.',
        effect_value: '5 = mängden HP som läks. Mer än kortets manakostnad = bra deal.',
        target_mode: 'friendly_hero = läker bara din hjälte. Fienden kan inte väljas.',
        targeting_mode: 'auto = ingen dialog visas. Läker direkt vid cast.',
      },
    },
    {
      name: 'Läkespell — valfritt mål',
      description: 'Läker valfri minion eller hjälte. Spelaren väljer vad som ska läkas.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:2, card_class:'Forest', rarity:'common',
        description:'Restore 4 health to any target.',
        effect_id:'heal', effect_value:4,
        target_mode:'any_target', targeting_mode:'explicit',
        school:'Nature', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        target_mode: 'any_target = spelaren väljer vad som läks — hjälte, vänlig minion eller fiendens minion.',
        targeting_mode: 'explicit = spelaren klickar på målet.',
        effect_value: '4 = lagom för att hålla en tuff minion i livet.',
      },
    },
    {
      name: 'Kortdragning — dra 2 kort',
      description: 'Drar 2 kort direkt utan målval. Enkel och stark kortdragning.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:3, card_class:'The Blue', rarity:'uncommon',
        description:'Draw 2 cards.',
        effect_id:'draw_card', effect_value:2,
        target_mode:'self', targeting_mode:'auto',
        school:'Void', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        effect_id: 'draw_card = drar X kort till ägarens hand.',
        effect_value: '2 = dra 2 kort. Standard draw-spell.',
        target_mode: 'self = "målet" är spelaren själv. Inget val visas.',
        targeting_mode: 'auto = drar direkt utan klick.',
        school: 'Void = tematisk skola för mystisk/mörk magi.',
      },
    },
    {
      name: 'INSTANT-spell — spelas som reaktion',
      description: 'Kan spelas under blockfönstret (fiendens tur). Bra motåtgärd mot aggro.',
      card_type: 'spell', is_builtin: true,
      card_data: {
        mana:1, card_class:'The Blue', rarity:'uncommon',
        description:'Instant. Deal 2 damage to any target.',
        keywords:'INSTANT',
        effect_id:'deal_damage', effect_value:2,
        target_mode:'any_target', targeting_mode:'explicit',
        school:'Storm', repeat_count:1, repeat_mode:'same_target',
      },
      field_notes: {
        keywords: 'INSTANT = kan spelas UTANFÖR din tur, under blockfönstret. Enda keyword som gäller stavningar.',
        mana: '1 mana INSTANT är mycket starkt — kan döda en anfallande minion mitt i en attack.',
        effect_value: '2 skada för 1 mana är rättvist som INSTANT-kostnad.',
      },
    },

    // ── STRUCTURES ──────────────────────────────────────────────────────
    {
      name: 'Torn — skjuter varje tur (Tower)',
      description: 'Skjuter automatiskt 1 skada mot fiendens hjälte i slutet av varje dragskede. Klassiskt torn.',
      card_type: 'structure', is_builtin: true,
      card_data: {
        mana:3, card_class:'Dark', rarity:'uncommon',
        description:'At the start of your turn: deal 1 damage to the enemy hero.',
        armor:5, s_subtype:'Tower', maintenance_cost:1,
        repair_cost:1, repair_value:2,
        trigger_id:'deal_damage', trigger_value:1, trigger_target_mode:'enemy_hero',
      },
      field_notes: {
        armor: '5 armor = strukturens HP. Fienden måste lägga ned 5 skada för att förstöra tornet.',
        s_subtype: 'Tower = undertypens namn. Visas som "Structure — Tower" på kortet.',
        maintenance_cost: '1 = betala 1 mana per tur för att hålla tornet aktivt. 0 = gratis.',
        trigger_id: 'deal_damage = triggar automatiskt och gör X skada.',
        trigger_value: '1 = 1 skada per tur. Staplar upp — om fienden inte tar bort tornet förlorar de HP kontinuerligt.',
        trigger_target_mode: 'enemy_hero = tornet skjuter direkt på fiendens hjälte varje tur.',
        repair_cost: '1 mana för att reparera manuellt.',
        repair_value: '2 armor återfås per reparation.',
      },
    },
    {
      name: 'Verkstad med Activate (Workshop)',
      description: 'Kan aktiveras för att dra ett kort. Ger kontinuerlig kortdragning om den överlever.',
      card_type: 'structure', is_builtin: true,
      card_data: {
        mana:4, card_class:'The Blue', rarity:'rare',
        description:'Activate (2): Draw a card.',
        armor:6, s_subtype:'Workshop', maintenance_cost:2,
        s_ability_id:'draw_card', s_ability_cost:2,
        s_ability_target_mode:'self', s_ability_targeting_mode:'auto', s_ability_value:1,
        repair_cost:2, repair_value:3,
      },
      field_notes: {
        armor: '6 armor = robust. Svår att ta bort snabbt.',
        maintenance_cost: '2 = betala 2 mana per tur. Dyr underhållskostnad men stark effekt.',
        s_ability_id: 'draw_card = drar kort. Fälten för strukturens förmåga börjar med s_ för att skilja från trigger.',
        s_ability_cost: '2 = kosta 2 mana ATT AKTIVERA (utöver maintenance). Totalkostnad per tur: 2 maintenance + 2 activate = 4.',
        s_ability_target_mode: 'self = drar till ägaren. Inget mål väljs.',
        s_ability_targeting_mode: 'auto = inget klick. Drar direkt.',
        repair_cost: '2 mana för reparation.',
        repair_value: '3 armor per reparation.',
      },
    },
    {
      name: 'Totem — läker slumpmässig vänlig minion',
      description: 'Passiv trigger som läker en slumpmässig vänlig minion i slutet av varje tur.',
      card_type: 'structure', is_builtin: true,
      card_data: {
        mana:3, card_class:'Forest', rarity:'uncommon',
        description:'At end of turn: restore 1 health to a random friendly minion.',
        armor:4, s_subtype:'Totem', maintenance_cost:0,
        repair_cost:2, repair_value:2,
        trigger_id:'heal', trigger_value:1, trigger_target_mode:'friendly_minion',
      },
      field_notes: {
        s_subtype: 'Totem = undertypens namn.',
        maintenance_cost: '0 = gratis att hålla aktiv. Inget att betala per tur.',
        trigger_id: 'heal = läker ett mål varje gång triggern utlöses.',
        trigger_value: '1 HP per tur. Litet men konstant — håller minions vid liv längre.',
        trigger_target_mode: 'friendly_minion = läker en av dina egna minions, slumpmässigt vald.',
      },
    },
    {
      name: 'Fortification — skada mot fiendes minions',
      description: 'Trigger som gör 1 slumpmässig skada mot fiendes minions varje tur. Board control utan attack.',
      card_type: 'structure', is_builtin: true,
      card_data: {
        mana:4, card_class:'Wasteland', rarity:'rare',
        description:'At end of turn: deal 1 damage to a random enemy minion.',
        armor:5, s_subtype:'Fortification', maintenance_cost:1,
        repair_cost:2, repair_value:2,
        trigger_id:'deal_damage', trigger_value:1, trigger_target_mode:'enemy_minion',
      },
      field_notes: {
        trigger_target_mode: 'enemy_minion = skjuter mot fiendens minions, INTE hjälten. Jämför med Tower som skjuter mot enemy_hero.',
        trigger_value: '1 skada per tur. Dödar svaga tokens och pressar fienden att ta bort strukturen.',
        maintenance_cost: '1 mana per tur. Bör placeras tidigt så den ger värde under många turer.',
      },
    },
  ];

  for (const item of seed) await pb.collection('card_templates').create(item);
}

document.querySelector('nav button[data-page="page-templates"]').addEventListener('click', async () => {
  await seedTemplatesIfEmpty();
  renderTplGrid();
});

// ── Skills ────────────────────────────────────────────────────────────────────
const skillForm            = document.getElementById('skill-form');
const skillArtworkInput    = document.getElementById('skill-artwork-input');
const skillArtworkPreview  = document.getElementById('skill-artwork-preview');
const skillArtworkFilename = document.getElementById('skill-artwork-filename');
const skillIconInput       = document.getElementById('skill-icon-input');
const skillIconPreview     = document.getElementById('skill-icon-preview');
const skillIconFilename    = document.getElementById('skill-icon-filename');
const skillNameEl          = document.getElementById('skill-name');
const skillDescEl          = document.getElementById('skill-description');
const skillCountEl         = document.getElementById('skill-count');
const skillsGrid           = document.getElementById('skills-grid');

const skillTypeEl          = document.getElementById('skill-type');
let skillTypeFilter        = 'all';

// Skilltyp: 'basic' eller 'champion' (ulti). Saknas fältet räknas skillet som basic.
function skillTypeOf(s) { return s && s.skill_type === 'champion' ? 'champion' : 'basic'; }
function skillTypeLabel(t) { return t === 'champion' ? 'Champion' : 'Basic'; }
// PocketBase struntar tyst i okända fält — varna om skill_type-fältet inte finns i databasen.
function warnIfSkillTypeMissing(record) {
  if (record && !('skill_type' in record)) {
    showToast('Typen sparades inte: fältet skill_type saknas i databasen (kör pb_add_skill_type.sh).');
    return true;
  }
  return false;
}

document.querySelectorAll('#skill-type-filter button').forEach(btn => {
  btn.addEventListener('click', () => {
    skillTypeFilter = btn.dataset.skillFilter;
    document.querySelectorAll('#skill-type-filter button').forEach(b => b.classList.toggle('active', b === btn));
    renderSkillsGrid();
  });
});

let selectedSkillImageFile = null;
let selectedSkillIconFile  = null;

skillArtworkPreview.addEventListener('click', () => skillArtworkInput.click());
skillArtworkInput.addEventListener('change', () => {
  const file = skillArtworkInput.files[0];
  if (!file) return;
  selectedSkillImageFile = file;
  skillArtworkFilename.textContent = file.name;
  const reader = new FileReader();
  reader.onload = e => { skillArtworkPreview.innerHTML = `<img src="${e.target.result}" alt="preview">`; };
  reader.readAsDataURL(file);
});

skillIconPreview.addEventListener('click', () => skillIconInput.click());
skillIconInput.addEventListener('change', () => {
  const file = skillIconInput.files[0];
  if (!file) return;
  selectedSkillIconFile = file;
  skillIconFilename.textContent = file.name;
  const reader = new FileReader();
  reader.onload = e => { skillIconPreview.innerHTML = `<img src="${e.target.result}" alt="ikon">`; };
  reader.readAsDataURL(file);
});

function resetSkillForm() {
  skillForm.reset();
  selectedSkillImageFile = null;
  selectedSkillIconFile  = null;
  skillArtworkPreview.innerHTML = '🖼';
  skillArtworkFilename.textContent = '';
  skillIconPreview.innerHTML = '⭐';
  skillIconFilename.textContent = '';
  skillNameEl.value = '';
  skillDescEl.value = '';
  skillTypeEl.value = 'basic';
}

document.getElementById('btn-skill-reset').addEventListener('click', resetSkillForm);

async function loadSkills() {
  try {
    return await pb.collection('skills').getFullList({ requestKey: null });
  } catch (err) {
    console.error(err);
    return [];
  }
}

async function saveSkill(name, imageFile, iconFile, description, skillType) {
  try {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('skill_type', skillType);
    formData.append('description', description);
    formData.append('text', description);
    if (imageFile) formData.append('image', imageFile);
    if (iconFile)  formData.append('icon', iconFile);
    const created = await pb.collection('skills').create(formData);
    if (skillType === 'champion') warnIfSkillTypeMissing(created);
    return true;
  } catch (err) {
    showToast('Fel: ' + err.message);
    return false;
  }
}

async function deleteSkill(id) {
  try {
    await pb.collection('skills').delete(id);
    return true;
  } catch (err) {
    showToast('Fel: ' + err.message);
    return false;
  }
}

async function renderSkillsGrid() {
  const skills = await loadSkills();
  const nChamp = skills.filter(s => skillTypeOf(s) === 'champion').length;
  skillCountEl.textContent = `${skills.length} skill${skills.length !== 1 ? 's' : ''} · ${skills.length - nChamp} basic · ${nChamp} champion`;

  const shown = skillTypeFilter === 'all' ? skills : skills.filter(s => skillTypeOf(s) === skillTypeFilter);
  skillsGrid.classList.toggle('grouped', skillTypeFilter === 'all' && shown.length > 0);

  if (!shown.length) {
    const msg = skills.length ? `Inga ${skillTypeFilter === 'champion' ? 'champion' : 'basic'}-skills ännu.` : 'Inga skills ännu.';
    skillsGrid.innerHTML = `<div class="empty-state">🎯<p>${msg}</p></div>`;
    return;
  }

  const tileHtml = s => {
    const imgSrc = (s.image?.[0] || (typeof s.image === 'string' && s.image)) ? imgUrl(s, 'image', 0, false, '100x100') : null;
    const imgContent = imgSrc
      ? `<img src="${imgSrc}" alt="skill">`
      : `<div class="no-img" style="font-size:32px">🎯</div>`;
    const iconSrc = (s.icon?.[0] || (typeof s.icon === 'string' && s.icon)) ? imgUrl(s, 'icon', 0, false, '64x64') : null;
    const iconEl = iconSrc
      ? `<img src="${iconSrc}" alt="ikon">`
      : '⭐';
    return `
      <div class="skill-tile" data-skill-id="${s.id}">
        <span class="skill-type-badge ${skillTypeOf(s)}">${skillTypeLabel(skillTypeOf(s))}</span>
        <button class="tile-del skill-del-btn" data-skill-del="${s.id}">✕</button>
        <div class="skill-tile-img">${imgContent}</div>
        <div class="skill-tile-desc">
          <span class="skill-tile-icon">${iconEl}</span>
          ${s.name || '<em style="color:var(--muted)">Ingen titel</em>'}
        </div>
      </div>`;
  };

  if (skillTypeFilter === 'all') {
    skillsGrid.innerHTML = ['champion', 'basic'].map(t => {
      const list = skills.filter(s => skillTypeOf(s) === t);
      const title = t === 'champion' ? 'Champion skills (ulti)' : 'Basic skills';
      return `
        <div class="skill-group">
          <h3 class="skill-group-title">${title}<span>${list.length}</span></h3>
          <div class="skill-group-tiles">${list.length ? list.map(tileHtml).join('') : '<p style="color:var(--muted);font-size:13px">Inga ännu.</p>'}</div>
        </div>`;
    }).join('');
  } else {
    skillsGrid.innerHTML = shown.map(tileHtml).join('');
  }

  skillsGrid.querySelectorAll('.skill-del-btn').forEach(btn => {
    btn.addEventListener('click', e => {
      e.stopPropagation();
      const skill = skills.find(s => String(s.id) === btn.dataset.skillDel);
      confirmDeleteSkill(btn.dataset.skillDel, skill?.name || skill?.description || '');
    });
  });

  skillsGrid.querySelectorAll('.skill-tile').forEach(tile => {
    tile.addEventListener('click', () => {
      const skill = skills.find(s => String(s.id) === tile.dataset.skillId);
      if (skill) openSkillDetail(skill);
    });
  });

}

// ── Skill detail modal ────────────────────────────────────────────────────────
const skillDetailModal    = document.getElementById('skill-detail-modal');
const skillDetailImages   = document.getElementById('skill-detail-images');
const skillDetailName     = document.getElementById('skill-detail-name');
const skillDetailDesc     = document.getElementById('skill-detail-desc');
const skillEditForm       = document.getElementById('skill-edit-form');
const skillViewActions    = document.getElementById('skill-view-actions');
const skillEditName       = document.getElementById('skill-edit-name');
const skillEditDesc       = document.getElementById('skill-edit-desc');
const skillEditImgPreview  = document.getElementById('skill-edit-img-preview');
const skillEditImgInput    = document.getElementById('skill-edit-img-input');
const skillEditImgFilename = document.getElementById('skill-edit-img-filename');
const skillEditIconPreview = document.getElementById('skill-edit-icon-preview');
const skillEditIconInput   = document.getElementById('skill-edit-icon-input');
const skillEditIconFilename= document.getElementById('skill-edit-icon-filename');

let currentSkillId        = null;
let selectedEditImageFile = null;
let selectedEditIconFile  = null;

skillEditImgPreview.addEventListener('click', () => skillEditImgInput.click());
skillEditImgInput.addEventListener('change', () => {
  const file = skillEditImgInput.files[0];
  if (!file) return;
  selectedEditImageFile = file;
  skillEditImgFilename.textContent = file.name;
  const reader = new FileReader();
  reader.onload = e => { skillEditImgPreview.innerHTML = `<img src="${e.target.result}" alt="preview" style="width:100%;height:100%;object-fit:cover">`; };
  reader.readAsDataURL(file);
});

skillEditIconPreview.addEventListener('click', () => skillEditIconInput.click());
skillEditIconInput.addEventListener('change', () => {
  const file = skillEditIconInput.files[0];
  if (!file) return;
  selectedEditIconFile = file;
  skillEditIconFilename.textContent = file.name;
  const reader = new FileReader();
  reader.onload = e => { skillEditIconPreview.innerHTML = `<img src="${e.target.result}" alt="ikon">`; };
  reader.readAsDataURL(file);
});

document.getElementById('btn-skill-icon-fullscreen').addEventListener('click', () => {
  const url = document.getElementById('skill-view-icon').dataset.fullUrl;
  if (!url) return;
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;z-index:9999;cursor:zoom-out';
  const img = document.createElement('img');
  img.src = url;
  img.style.cssText = 'max-width:90vw;max-height:90vh;border-radius:50%;box-shadow:0 0 60px rgba(0,0,0,.8)';
  overlay.appendChild(img);
  overlay.addEventListener('click', () => overlay.remove());
  document.body.appendChild(overlay);
});

document.getElementById('btn-skill-detail-close').addEventListener('click', () => {
  skillDetailModal.classList.remove('open');
  closeSkillEditForm();
});
skillDetailModal.addEventListener('click', e => {
  if (e.target === skillDetailModal) {
    skillDetailModal.classList.remove('open');
    closeSkillEditForm();
  }
});

document.getElementById('btn-skill-edit-open').addEventListener('click', () => {
  skillEditName.value = skillDetailName.textContent === '—' ? '' : skillDetailName.textContent;
  skillEditDesc.value = skillDetailDesc.textContent;
  document.getElementById('skill-edit-type').value = skillTypeOf(window._currentSkillData);
  selectedEditImageFile = null;
  selectedEditIconFile  = null;
  skillEditImgInput.value = '';
  skillEditImgFilename.textContent = '';
  skillEditIconInput.value = '';
  skillEditIconFilename.textContent = '';
  const existingImg = skillDetailImages.querySelector('img');
  skillEditImgPreview.innerHTML = existingImg
    ? `<img src="${existingImg.src}" alt="preview" style="width:100%;height:100%;object-fit:cover">`
    : '🖼';
  const currentSkill = window._currentSkillData;
  const iconSrc = currentSkill && (currentSkill.icon?.[0] || (typeof currentSkill.icon === 'string' && currentSkill.icon))
    ? imgUrl(currentSkill, 'icon') : null;
  skillEditIconPreview.innerHTML = iconSrc ? `<img src="${iconSrc}" alt="ikon">` : '⭐';
  skillEditForm.style.display = 'block';
  skillViewActions.style.display = 'none';
});

document.getElementById('btn-skill-edit-cancel').addEventListener('click', closeSkillEditForm);

document.getElementById('btn-skill-edit-save').addEventListener('click', async () => {
  const saveBtn = document.getElementById('btn-skill-edit-save');
  const name = skillEditName.value.trim();
  const description = skillEditDesc.value.trim();
  const skillType = document.getElementById('skill-edit-type').value === 'champion' ? 'champion' : 'basic';
  if (!name) { showToast('Titel krävs.'); return; }
  saveBtn.disabled = true;
  saveBtn.textContent = 'Sparar…';
  let typeMissing = false;

  try {
    const formData = new FormData();
    formData.append('name', name);
    formData.append('description', description);
    formData.append('text', description);
    formData.append('skill_type', skillType);
    if (selectedEditImageFile) formData.append('image', selectedEditImageFile);
    if (selectedEditIconFile)  formData.append('icon', selectedEditIconFile);
    const updated = await pb.collection('skills').update(currentSkillId, formData);
    window._currentSkillData = updated;
    typeMissing = warnIfSkillTypeMissing(updated);
    setSkillDetailType(updated);
    saveBtn.disabled = false;
    saveBtn.textContent = 'Spara';
    skillDetailName.textContent = name || '—';
    skillDetailDesc.textContent = description;
    if (selectedEditImageFile) {
      skillDetailImages.innerHTML = `<img src="${imgUrl(updated, 'image')}" alt="skill">`;
    }
  } catch (err) {
    saveBtn.disabled = false;
    saveBtn.textContent = 'Spara';
    showToast('Fel: ' + err.message);
    return;
  }
  closeSkillEditForm();
  if (!typeMissing) showToast('Skill uppdaterat!');
  renderSkillsGrid();
});

function closeSkillEditForm() {
  skillEditForm.style.display = 'none';
  skillViewActions.style.display = 'block';
}

function setSkillDetailType(skill) {
  const el = document.getElementById('skill-detail-type');
  const t = skillTypeOf(skill);
  el.className = 'skill-type-badge ' + t;
  el.textContent = t === 'champion' ? 'Champion skill (ulti)' : 'Basic skill';
}

function openSkillDetail(skill) {
  currentSkillId = skill.id;
  window._currentSkillData = skill;
  skillDetailImages.innerHTML = (skill.image?.[0] || (typeof skill.image === 'string' && skill.image))
    ? `<img src="${imgUrl(skill, 'image')}" alt="skill">`
    : '<div style="color:var(--muted);text-align:center;padding:40px">Ingen bild</div>';
  skillDetailName.textContent = skill.name || '—';
  skillDetailDesc.textContent = skill.description || '';
  setSkillDetailType(skill);

  const iconWrap = document.getElementById('skill-view-icon-wrap');
  const iconEl   = document.getElementById('skill-view-icon');
  const hasIcon  = skill.icon?.[0] || (typeof skill.icon === 'string' && skill.icon);
  if (hasIcon) {
    const url = imgUrl(skill, 'icon');
    iconEl.innerHTML = `<img src="${url}" alt="ikon">`;
    iconEl.dataset.fullUrl = url;
    iconWrap.style.display = 'flex';
  } else {
    iconEl.innerHTML = '⭐';
    iconEl.dataset.fullUrl = '';
    iconWrap.style.display = 'none';
  }

  closeSkillEditForm();
  skillDetailModal.classList.add('open');
}

skillForm.addEventListener('submit', async e => {
  e.preventDefault();
  const submitBtn = skillForm.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  submitBtn.textContent = 'Sparar…';

  const name        = skillNameEl.value.trim();
  const description = skillDescEl.value.trim();

  if (!name) {
    showToast('Titel krävs.');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Spara skill';
    return;
  }

  const ok = await saveSkill(name, selectedSkillImageFile, selectedSkillIconFile, description,
                            skillTypeEl.value === 'champion' ? 'champion' : 'basic');

  submitBtn.disabled = false;
  submitBtn.textContent = 'Spara skill';

  if (ok) {
    showToast('Skill sparat!');
    resetSkillForm();
    showPage('page-overview');
  }
});

// ── Card list view ────────────────────────────────────────────────────────────
let listAllCards  = [];
let listSort      = { col: 'mana', dir: 'asc' };
let listSearchVal = '';

const listTbody   = document.getElementById('list-tbody');
const listCount   = document.getElementById('list-count');
const listSearch  = document.getElementById('list-search');

const LIST_COLS = ['id','name','mana','card_class','card_type','rarity','attack','health','armor','keywords','description','ability_id','draft_tag'];

async function renderCardList() {
  if (!listAllCards.length) {
    listAllCards = await loadCards();
  }
  applyListSort();
}

function applyListSort() {
  const q = listSearchVal.toLowerCase();
  let cards = listAllCards.filter(c =>
    !q ||
    c.name.toLowerCase().includes(q) ||
    c.id.toLowerCase().includes(q) ||
    (c.card_class || '').toLowerCase().includes(q) ||
    (c.card_type  || '').toLowerCase().includes(q) ||
    (c.rarity     || '').toLowerCase().includes(q) ||
    (c.keywords   || '').toLowerCase().includes(q)
  );

  const { col, dir } = listSort;
  cards = [...cards].sort((a, b) => {
    let va = a[col] ?? '';
    let vb = b[col] ?? '';
    if (typeof va === 'number' || typeof vb === 'number') {
      va = Number(va) || 0;
      vb = Number(vb) || 0;
      return dir === 'asc' ? va - vb : vb - va;
    }
    va = String(va).toLowerCase();
    vb = String(vb).toLowerCase();
    return dir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
  });

  listCount.textContent = `${cards.length} kort`;

  listTbody.innerHTML = cards.map(c => `
    <tr class="list-row" data-id="${c.id}">
      <td class="list-id">${c.id}</td>
      <td class="list-name">${c.name}</td>
      <td class="list-center">${c.mana ?? 0}</td>
      <td>${c.card_class || '—'}</td>
      <td><span class="badge badge-${c.card_type}">${c.card_type}</span></td>
      <td><span class="badge badge-${c.rarity}">${c.rarity}</span></td>
      <td class="list-center">${c.card_type === 'minion'     ? (c.attack ?? '—') : '—'}</td>
      <td class="list-center">${c.card_type === 'minion'     ? (c.health ?? '—') : '—'}</td>
      <td class="list-center">${c.card_type === 'structure'  ? (c.armor  ?? '—') : '—'}</td>
      <td class="list-keywords">${c.keywords || '—'}</td>
      <td class="list-desc">${c.description || '—'}</td>
      <td>${c.ability_id || c.effect_id || '—'}</td>
      <td>${c.draft_tag || '—'}</td>
    </tr>`).join('');

  listTbody.querySelectorAll('.list-row').forEach(row => {
    row.addEventListener('click', () => {
      const card = cards.find(c => c.id === row.dataset.id);
      if (card) openCardDetail(card);
    });
  });

  // Uppdatera sort-indikatorer i header
  document.querySelectorAll('#list-table thead th').forEach(th => {
    th.classList.remove('sort-asc', 'sort-desc');
    if (th.dataset.col === listSort.col) {
      th.classList.add(listSort.dir === 'asc' ? 'sort-asc' : 'sort-desc');
    }
  });
}

document.querySelectorAll('#list-table thead th').forEach(th => {
  th.addEventListener('click', () => {
    const col = th.dataset.col;
    if (listSort.col === col) {
      listSort.dir = listSort.dir === 'asc' ? 'desc' : 'asc';
    } else {
      listSort = { col, dir: 'asc' };
    }
    applyListSort();
  });
});

listSearch.addEventListener('input', () => {
  listSearchVal = listSearch.value.trim();
  applyListSort();
});

// Rensa cache när ett kort sparas/uppdateras så listan alltid är färsk
const _origRenderGrid = renderGrid;

// ── Smart Templates ───────────────────────────────────────────────────────────

const SMART_KW = [
  { id:'AIRBORNE',        label:'AIRBORNE',        tip:'Kan bara blockas av AIRBORNE/REACH' },
  { id:'RANGE',         label:'RANGE',         tip:'Ignorerar blockers helt' },
  { id:'FIRST_STRIKE',  label:'FIRST_STRIKE',  tip:'Slår före motståndaren' },
  { id:'DOUBLE_ATTACK', label:'DOUBLE_ATTACK', tip:'Slår en gång till i strid om båda lever' },
  { id:'VAMPIRISM',     label:'VAMPIRISM',     tip:'Läker ägaren med skada den gör' },
  { id:'POISON',         label:'POISON',         tip:'Dödar allt den skadar direkt' },
  { id:'CANT_ATTACK',   label:'CANT_ATTACK',   tip:'Kan inte anfalla' },
  { id:'MAGE',          label:'MAGE',          tip:'Anfall kostar mana, slår inte tillbaka' },
];

const SMART_AB = [
  { id:'act_dmg',   label:'Activate: Damage',   short:'Activate (1): Deal 2 damage to any target.',        d:{ ability_id:'deal_damage', ability_trigger:'activate',  ability_cost:1, ability_target_mode:'any_target',    ability_targeting_mode:'explicit', ability_value:2 } },
  { id:'act_heal',  label:'Activate: Heal',     short:'Activate (1): Restore 3 health to your hero.',      d:{ ability_id:'heal',        ability_trigger:'activate',  ability_cost:1, ability_target_mode:'friendly_hero', ability_targeting_mode:'auto',     ability_value:3 } },
  { id:'act_draw',  label:'Activate: Draw',     short:'Activate (1): Draw a card.',                        d:{ ability_id:'draw_card',   ability_trigger:'activate',  ability_cost:1, ability_target_mode:'self',          ability_targeting_mode:'auto',     ability_value:1 } },
  { id:'play_dmg',  label:'Battlecry: Damage',  short:'Battlecry: Deal 2 damage to a random enemy minion.',d:{ ability_id:'deal_damage', ability_trigger:'on_play',   ability_cost:0, ability_target_mode:'enemy_minion',  ability_targeting_mode:'random',   ability_value:2 } },
  { id:'play_heal', label:'Battlecry: Heal',    short:'Battlecry: Restore 2 health to your hero.',         d:{ ability_id:'heal',        ability_trigger:'on_play',   ability_cost:0, ability_target_mode:'friendly_hero', ability_targeting_mode:'auto',     ability_value:2 } },
  { id:'death_draw',label:'Deathrattle: Draw',  short:'Deathrattle: Draw a card.',                         d:{ ability_id:'draw_card',   ability_trigger:'on_death',  ability_cost:0, ability_target_mode:'self',          ability_targeting_mode:'auto',     ability_value:1 } },
  { id:'atk_heal',  label:'On Attack: Heal',    short:'On Attack: Restore 1 health to your hero.',         d:{ ability_id:'heal',        ability_trigger:'on_attack', ability_cost:0, ability_target_mode:'friendly_hero', ability_targeting_mode:'auto',     ability_value:1 } },
  { id:'atk_dmg',   label:'On Attack: Damage',  short:'On Attack: Deal 1 damage to a random enemy minion.',d:{ ability_id:'deal_damage', ability_trigger:'on_attack', ability_cost:0, ability_target_mode:'enemy_minion',  ability_targeting_mode:'random',   ability_value:1 } },
];

const SMART_SAB = [
  { id:'sact_dmg',  label:'Activate: Damage',  short:'Activate (1): Deal 2 damage to any target.',   d:{ s_ability_id:'deal_damage', s_ability_cost:1, s_ability_target_mode:'any_target',    s_ability_targeting_mode:'explicit', s_ability_value:2 } },
  { id:'sact_heal', label:'Activate: Heal',    short:'Activate (1): Restore 3 health to your hero.', d:{ s_ability_id:'heal',        s_ability_cost:1, s_ability_target_mode:'friendly_hero', s_ability_targeting_mode:'auto',     s_ability_value:3 } },
  { id:'sact_draw', label:'Activate: Draw',    short:'Activate (2): Draw a card.',                   d:{ s_ability_id:'draw_card',   s_ability_cost:2, s_ability_target_mode:'self',          s_ability_targeting_mode:'auto',     s_ability_value:1 } },
];

const SMART_TRIG = [
  { id:'trig_dmg_hero', label:'EoT: Damage Hero',   short:'End of turn: deal 1 damage to enemy hero.',       d:{ trigger_id:'deal_damage', trigger_value:1, trigger_target_mode:'enemy_hero' } },
  { id:'trig_dmg_min',  label:'EoT: Damage Minion', short:'End of turn: deal 1 damage (random enemy minion).',d:{ trigger_id:'deal_damage', trigger_value:1, trigger_target_mode:'enemy_minion' } },
  { id:'trig_heal',     label:'EoT: Heal Hero',     short:'End of turn: restore 1 health to your hero.',     d:{ trigger_id:'heal',        trigger_value:1, trigger_target_mode:'friendly_hero' } },
  { id:'trig_draw',     label:'EoT: Draw',          short:'End of turn: draw a card.',                       d:{ trigger_id:'draw_card',   trigger_value:1, trigger_target_mode:'self' } },
];

const SMART_EFFECTS = [
  { id:'eff_dmg_hero',  label:'Damage: Hero',      short:'Deal 3 damage to the enemy hero.',            d:{ effect_id:'deal_damage', effect_value:3, target_mode:'enemy_hero',   targeting_mode:'explicit', repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_dmg_any',   label:'Damage: Any',       short:'Deal 2 damage to any target.',                d:{ effect_id:'deal_damage', effect_value:2, target_mode:'any_target',   targeting_mode:'explicit', repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_dmg_rand',  label:'Damage: Random',    short:'Deal 2 damage to a random enemy.',            d:{ effect_id:'deal_damage', effect_value:2, target_mode:'enemy_minion', targeting_mode:'random',   repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_dmg_aoe',   label:'Damage: AOE x3',    short:'Deal 1 damage to 3 random enemies.',          d:{ effect_id:'deal_damage', effect_value:1, target_mode:'enemy_minion', targeting_mode:'random',   repeat_count:3, repeat_mode:'reroll_each_time' } },
  { id:'eff_heal',      label:'Heal: Hero',        short:'Restore 4 health to your hero.',              d:{ effect_id:'heal',        effect_value:4, target_mode:'friendly_hero',targeting_mode:'auto',     repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_heal_any',  label:'Heal: Any',         short:'Restore 3 health to any target.',             d:{ effect_id:'heal',        effect_value:3, target_mode:'any_target',   targeting_mode:'explicit', repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_draw1',     label:'Draw 1',            short:'Draw 1 card.',                                d:{ effect_id:'draw_card',   effect_value:1, target_mode:'',             targeting_mode:'auto',     repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_draw2',     label:'Draw 2',            short:'Draw 2 cards.',                               d:{ effect_id:'draw_card',   effect_value:2, target_mode:'',             targeting_mode:'auto',     repeat_count:1, repeat_mode:'same_target' } },
  { id:'eff_chain',     label:'Chain x3',          short:'Deal 2 damage, bouncing to 3 targets.',       d:{ effect_id:'chain',       effect_value:2, target_mode:'any_target',   targeting_mode:'explicit', repeat_count:3, repeat_mode:'reroll_each_time' } },
];

const SMART_MINION_STATS = [
  { id:'s11', label:'1/1',  tip:'Mana 1', d:{ attack:1, health:1, mana:1 } },
  { id:'s21', label:'2/1',  tip:'Mana 1', d:{ attack:2, health:1, mana:1 } },
  { id:'s12', label:'1/2',  tip:'Mana 1', d:{ attack:1, health:2, mana:1 } },
  { id:'s22', label:'2/2',  tip:'Mana 2', d:{ attack:2, health:2, mana:2 } },
  { id:'s23', label:'2/3',  tip:'Mana 3', d:{ attack:2, health:3, mana:3 } },
  { id:'s32', label:'3/2',  tip:'Mana 3', d:{ attack:3, health:2, mana:3 } },
];

const SMART_COMBO_STATS = [
  { id:'c22', label:'2/2',  tip:'Mana 3', d:{ attack:2, health:2, mana:3 } },
  { id:'c23', label:'2/3',  tip:'Mana 4', d:{ attack:2, health:3, mana:4 } },
  { id:'c33', label:'3/3',  tip:'Mana 4', d:{ attack:3, health:3, mana:4 } },
  { id:'c34', label:'3/4',  tip:'Mana 5', d:{ attack:3, health:4, mana:5 } },
  { id:'c43', label:'4/3',  tip:'Mana 5', d:{ attack:4, health:3, mana:5 } },
];

const SMART_STRUCT_STATS = [
  { id:'a3', label:'Armor 3', tip:'Mana 2', d:{ armor:3, mana:2 } },
  { id:'a5', label:'Armor 5', tip:'Mana 3', d:{ armor:5, mana:3 } },
  { id:'a7', label:'Armor 7', tip:'Mana 4', d:{ armor:7, mana:4 } },
];

const SMART_SPELL_MANA = [
  { id:'m1', label:'1', d:{ mana:1 } },
  { id:'m2', label:'2', d:{ mana:2 } },
  { id:'m3', label:'3', d:{ mana:3 } },
  { id:'m4', label:'4', d:{ mana:4 } },
  { id:'m5', label:'5', d:{ mana:5 } },
];

function kwDesc(kw) {
  const map = { AIRBORNE:'Flying.', RANGE:'Range.', FIRST_STRIKE:'First Strike.',
    DOUBLE_ATTACK:'Double Attack.', VAMPIRISM:'Vampirism.', POISON:'Poison.', CANT_ATTACK:"Can't Attack." };
  return map[kw] || '';
}

function buildSmartSection(sectionCfg, state, onchange) {
  const wrap = document.createElement('div');
  wrap.className = 'smart-section';

  const labelRow = document.createElement('div');
  labelRow.className = 'smart-section-label';
  labelRow.innerHTML = `${sectionCfg.label}${sectionCfg.required
    ? ' <span class="smart-req">obligatorisk</span>'
    : ' <span class="smart-limit">max 1</span>'}`;
  wrap.appendChild(labelRow);

  const opts = document.createElement('div');
  opts.className = 'smart-opts';
  wrap.appendChild(opts);

  const preview = document.createElement('div');
  preview.className = 'smart-preview';
  wrap.appendChild(preview);

  sectionCfg.options.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'smart-opt-btn';
    btn.textContent = opt.label;
    if (opt.tip) btn.title = opt.tip;

    btn.addEventListener('click', () => {
      const wasActive = btn.classList.contains('active');
      opts.querySelectorAll('.smart-opt-btn').forEach(b => b.classList.remove('active'));
      if (!wasActive) {
        btn.classList.add('active');
        state[sectionCfg.key] = opt.id;
        preview.textContent = opt.short || opt.tip || '';
      } else {
        state[sectionCfg.key] = null;
        preview.textContent = '';
      }
      onchange();
    });
    opts.appendChild(btn);
  });

  return wrap;
}

function buildSmartCard(cfg) {
  const state = {};
  cfg.sections.forEach(s => { state[s.key] = s.default || null; });

  const card = document.createElement('div');
  card.className = 'smart-tpl-card';
  card.innerHTML = `
    <div class="smart-tpl-header">
      <span class="smart-tpl-icon">${cfg.icon}</span>
      <div>
        <div class="smart-tpl-title">${cfg.title}</div>
        <div class="smart-tpl-subtitle">${cfg.subtitle}</div>
      </div>
    </div>`;

  cfg.sections.forEach(secCfg => {
    card.appendChild(buildSmartSection(secCfg, state, updateBtn));
  });

  const footer = document.createElement('div');
  footer.className = 'smart-tpl-footer';

  const comboPreview = document.createElement('div');
  comboPreview.className = 'smart-combo-label';
  footer.appendChild(comboPreview);

  const applyBtn = document.createElement('button');
  applyBtn.className = 'btn btn-primary';
  applyBtn.textContent = 'Använd mall →';
  footer.appendChild(applyBtn);
  card.appendChild(footer);

  function updateBtn() {
    const requiredMet = cfg.sections.filter(s => s.required).every(s => state[s.key]);
    applyBtn.disabled = !requiredMet;

    if (cfg.showCombo) {
      const parts = cfg.sections
        .map(s => { const o = s.options.find(o => o.id === state[s.key]); return o?.label || null; })
        .filter(Boolean);
      comboPreview.textContent = parts.length > 1 ? `Combo: ${parts.join(' + ')}` : '';
    }
  }

  applyBtn.addEventListener('click', async () => {
    const data = cfg.buildData(state);
    await applyTemplate({ name: cfg.title, card_type: data.card_type, card_data: data });
  });

  updateBtn();
  return card;
}

function initSmartTemplates() {
  const grid = document.getElementById('smart-tpl-grid');
  grid.innerHTML = '';

  // ── Minion Basic ──────────────────────────────────────────────────────────
  grid.appendChild(buildSmartCard({
    icon: '⚔️', title: 'Minion Basic', subtitle: 'Välj stats, valfritt keyword och/eller ability',
    showCombo: false,
    sections: [
      { key:'stats',   label:'Stats',   required:true,  options: SMART_MINION_STATS },
      { key:'keyword', label:'Keyword', required:false, options: SMART_KW },
      { key:'ability', label:'Ability', required:false, options: SMART_AB },
    ],
    buildData(state) {
      const stats  = SMART_MINION_STATS.find(s => s.id === state.stats) || SMART_MINION_STATS[3];
      const ab     = SMART_AB.find(a => a.id === state.ability);
      const kwStr  = state.keyword || '';
      const desc   = [kwStr ? kwDesc(kwStr) : '', ab?.short || ''].filter(Boolean).join(' ');
      return {
        card_type:'minion', card_class:'Neutral', rarity:'Basic',
        ...stats.d,
        keywords: kwStr,
        description: desc,
        ...(ab ? ab.d : {}),
      };
    },
  }));

  // ── Minion Combo ──────────────────────────────────────────────────────────
  grid.appendChild(buildSmartCard({
    icon: '⚡', title: 'Minion Combo', subtitle: 'Välj stats + 1 keyword + 1 ability (båda obligatoriska)',
    showCombo: true,
    sections: [
      { key:'stats',   label:'Stats',   required:true,  options: SMART_COMBO_STATS },
      { key:'keyword', label:'Keyword', required:true,  options: SMART_KW },
      { key:'ability', label:'Ability', required:true,  options: SMART_AB },
    ],
    buildData(state) {
      const stats = SMART_COMBO_STATS.find(s => s.id === state.stats) || SMART_COMBO_STATS[2];
      const ab    = SMART_AB.find(a => a.id === state.ability);
      const kwStr = state.keyword || '';
      const desc  = [kwStr ? kwDesc(kwStr) : '', ab?.short || ''].filter(Boolean).join(' ');
      return {
        card_type:'minion', card_class:'Neutral', rarity:'Superior',
        ...stats.d,
        keywords: kwStr,
        description: desc,
        ...(ab ? ab.d : {}),
      };
    },
  }));

  // ── Structure ─────────────────────────────────────────────────────────────
  grid.appendChild(buildSmartCard({
    icon: '🏰', title: 'Structure', subtitle: 'Välj armor, valfri activate-ability och/eller trigger',
    showCombo: false,
    sections: [
      { key:'stats',   label:'Armor',   required:true,  options: SMART_STRUCT_STATS },
      { key:'ability', label:'Ability (Activate)', required:false, options: SMART_SAB },
      { key:'trigger', label:'Trigger (End of Turn)', required:false, options: SMART_TRIG },
    ],
    buildData(state) {
      const stats = SMART_STRUCT_STATS.find(s => s.id === state.stats) || SMART_STRUCT_STATS[1];
      const ab    = SMART_SAB.find(a => a.id === state.ability);
      const trig  = SMART_TRIG.find(t => t.id === state.trigger);
      const descParts = [ab?.short || '', trig?.short || ''].filter(Boolean);
      return {
        card_type:'structure', card_class:'Neutral', rarity:'Basic',
        ...stats.d,
        description: descParts.join(' '),
        maintenance_cost: 0,
        repair_cost: 0, repair_value: 0,
        ...(ab ? ab.d : {}),
        ...(trig ? trig.d : {}),
      };
    },
  }));

  // ── Spell ─────────────────────────────────────────────────────────────────
  grid.appendChild(buildSmartCard({
    icon: '✨', title: 'Spell', subtitle: 'Välj manakostnad och effekt',
    showCombo: false,
    sections: [
      { key:'mana',   label:'Mana',    required:true,  options: SMART_SPELL_MANA },
      { key:'effect', label:'Effekt',  required:true,  options: SMART_EFFECTS },
    ],
    buildData(state) {
      const mana = SMART_SPELL_MANA.find(m => m.id === state.mana) || SMART_SPELL_MANA[1];
      const eff  = SMART_EFFECTS.find(e => e.id === state.effect);
      return {
        card_type:'spell', card_class:'Neutral', rarity:'Basic',
        mana: mana.d.mana,
        description: eff?.short || '',
        school: '',
        ...(eff ? eff.d : {}),
      };
    },
  }));
}

document.querySelector('.tpl-tab-btn[data-tab="smart"]').addEventListener('click', initSmartTemplates);

// ── Zip Upload ────────────────────────────────────────────────────────────────
(function () {
  const zipForm     = document.getElementById('zip-upload-form');
  const zipFileInput = document.getElementById('zip-file-input');
  const zipFilename  = document.getElementById('zip-filename');
  const zipName      = document.getElementById('zip-name');
  const zipDesc      = document.getElementById('zip-description');
  const zipStatus    = document.getElementById('zip-status');
  const zipList      = document.getElementById('zip-list');
  const zipSubmit    = document.getElementById('btn-zip-submit');

  let selectedZipFile = null;

  zipFileInput.addEventListener('change', () => {
    selectedZipFile = zipFileInput.files[0] || null;
    zipFilename.textContent = selectedZipFile ? selectedZipFile.name : 'Ingen fil vald';
  });

  document.getElementById('btn-zip-reset').addEventListener('click', () => {
    zipForm.reset();
    selectedZipFile = null;
    zipFilename.textContent = 'Ingen fil vald';
    zipStatus.textContent = '';
  });

  zipForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (!selectedZipFile) { zipStatus.textContent = 'Välj en zip-fil.'; return; }
    zipSubmit.disabled = true;
    zipSubmit.textContent = 'Laddar upp…';
    zipStatus.textContent = '';
    try {
      const fd = new FormData();
      fd.append('name', zipName.value.trim());
      fd.append('description', zipDesc.value.trim());
      fd.append('field', selectedZipFile);
      await pb.collection('zip_uploads').create(fd);
      zipStatus.textContent = 'Uppladdning klar!';
      zipForm.reset();
      selectedZipFile = null;
      zipFilename.textContent = 'Ingen fil vald';
      await renderZipList();
    } catch (err) {
      zipStatus.textContent = 'Fel: ' + (err.message || err);
    } finally {
      zipSubmit.disabled = false;
      zipSubmit.textContent = 'Ladda upp';
    }
  });

  async function renderZipList() {
    zipList.textContent = 'Laddar…';
    try {
      const items = await pb.collection('zip_uploads').getFullList({ sort: '-created', requestKey: null });
      if (!items.length) { zipList.textContent = 'Inga zippar uppladdade ännu.'; return; }
      zipList.innerHTML = items.map(item => {
        const fileUrl = item.field ? pb.files.getURL(item, item.field) : null;
        return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
          <div style="flex:1">
            <strong>${item.name}</strong>
            ${item.description ? `<div style="font-size:12px;color:var(--muted)">${item.description}</div>` : ''}
            <div style="font-size:11px;color:var(--muted)">${new Date(item.created).toLocaleString('sv')}</div>
          </div>
          ${fileUrl ? `<a href="${fileUrl}" download class="btn btn-secondary" style="font-size:12px">Ladda ner</a>` : ''}
          <button class="btn btn-secondary" style="font-size:12px;color:var(--danger)" data-zip-delete="${item.id}">Ta bort</button>
        </div>`;
      }).join('');
      zipList.querySelectorAll('[data-zip-delete]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!confirm('Ta bort denna zip?')) return;
          await pb.collection('zip_uploads').delete(btn.dataset.zipDelete);
          await renderZipList();
        });
      });
    } catch (err) {
      zipList.textContent = 'Kunde inte hämta lista: ' + (err.message || err);
    }
  }

  document.querySelector('nav button[data-page="page-upload-zip"]').addEventListener('click', renderZipList);
})();

// ── Gameboard ─────────────────────────────────────────────────────────────────
(function () {
  const gbFormWrap = document.getElementById('gb-form-wrap');
  const gbForm     = document.getElementById('gameboard-form');
  const gbInput    = document.getElementById('gb-input');
  const gbPreview  = document.getElementById('gb-preview');
  const gbFilename = document.getElementById('gb-filename');
  const gbName     = document.getElementById('gb-name');
  const gbDesc     = document.getElementById('gb-description');
  const gbStatus   = document.getElementById('gb-status');
  const gbList     = document.getElementById('gb-list');
  const gbSubmit   = document.getElementById('btn-gb-submit');

  let selectedFile = null;

  function openForm() { gbFormWrap.style.display = 'block'; }
  function closeForm() {
    gbFormWrap.style.display = 'none';
    gbForm.reset();
    selectedFile = null;
    gbPreview.innerHTML = '🖼';
    gbFilename.textContent = 'Ingen fil vald';
    gbStatus.textContent = '';
  }

  document.getElementById('btn-gb-new').addEventListener('click', openForm);
  document.getElementById('btn-gb-cancel').addEventListener('click', closeForm);

  gbInput.addEventListener('change', () => {
    selectedFile = gbInput.files[0] || null;
    gbFilename.textContent = selectedFile ? selectedFile.name : 'Ingen fil vald';
    if (selectedFile) {
      const reader = new FileReader();
      reader.onload = e => { gbPreview.innerHTML = `<img src="${e.target.result}" alt="" style="max-width:100%;max-height:100%;object-fit:contain">`; };
      reader.readAsDataURL(selectedFile);
    } else {
      gbPreview.innerHTML = '🖼';
    }
  });

  gbForm.addEventListener('submit', async e => {
    e.preventDefault();
    gbSubmit.disabled = true;
    gbSubmit.textContent = 'Sparar…';
    gbStatus.textContent = '';
    try {
      const fd = new FormData();
      fd.append('name', gbName.value.trim());
      fd.append('description', gbDesc.value.trim());
      if (selectedFile) fd.append('image', selectedFile);
      await pb.collection('gameboards').create(fd);
      closeForm();
      await renderGbList();
    } catch (err) {
      gbStatus.textContent = 'Fel: ' + (err.message || err);
    } finally {
      gbSubmit.disabled = false;
      gbSubmit.textContent = 'Spara detalj';
    }
  });

  async function renderGbList() {
    gbList.textContent = 'Laddar…';
    try {
      const items = await pb.collection('gameboards').getFullList({ sort: '-created', requestKey: null });
      if (!items.length) { gbList.innerHTML = '<p style="color:var(--muted);font-size:13px">Inga speldetaljer uppladdade än.</p>'; return; }
      gbList.innerHTML = items.map(item => {
        const url = item.image ? pb.files.getURL(item, item.image) : null;
        return `<div style="border:1px solid var(--border);border-radius:8px;padding:16px;margin-bottom:16px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px">
            <div>
              <strong style="font-size:15px">${item.name}</strong>
              ${item.description ? `<p style="font-size:13px;color:var(--muted);margin:4px 0 0">${item.description}</p>` : ''}
            </div>
            <button class="btn btn-secondary" style="font-size:12px;color:var(--danger)" data-gb-delete="${item.id}">Ta bort</button>
          </div>
          ${url ? `<div style="margin-top:8px">
            <img src="${url}" style="max-width:100%;border-radius:6px;border:1px solid var(--border);display:block;margin-bottom:8px">
            <button class="btn btn-secondary" style="font-size:12px" data-gb-download-url="${url}" data-gb-download-name="${item.image}">Ladda ner</button>
            <button class="btn btn-secondary" style="font-size:12px;margin-left:6px" data-gb-preview-url="${url}">Förhandsvisning</button>
          </div>` : ''}
        </div>`;
      }).join('');
      gbList.querySelectorAll('[data-gb-delete]').forEach(btn => {
        btn.addEventListener('click', async () => {
          if (!confirm('Ta bort denna detalj?')) return;
          await pb.collection('gameboards').delete(btn.dataset.gbDelete);
          await renderGbList();
        });
      });
      gbList.querySelectorAll('[data-gb-download-url]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const url  = btn.dataset.gbDownloadUrl;
          const name = btn.dataset.gbDownloadName;
          const blob = await fetch(url).then(r => r.blob());
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = name;
          a.click();
          URL.revokeObjectURL(a.href);
        });
      });
      gbList.querySelectorAll('[data-gb-preview-url]').forEach(btn => {
        btn.addEventListener('click', () => {
          const overlay = document.createElement('div');
          overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.9);display:flex;align-items:center;justify-content:center;z-index:9999;cursor:zoom-out';
          overlay.innerHTML = `<img src="${btn.dataset.gbPreviewUrl}" style="max-width:95vw;max-height:95vh;object-fit:contain">`;
          overlay.addEventListener('click', () => overlay.remove());
          document.body.appendChild(overlay);
        });
      });
    } catch (err) {
      gbList.textContent = 'Kunde inte hämta lista: ' + (err.message || err);
    }
  }

  document.querySelector('nav button[data-page="page-gameboard"]').addEventListener('click', renderGbList);
})();

// ── Zip List ──────────────────────────────────────────────────────────────────
(function () {
  const listEl = document.getElementById('ziplist-list');

  async function renderZipListPage() {
    listEl.textContent = 'Laddar…';
    try {
      const items = await pb.collection('zip_uploads').getFullList({ sort: '-created', requestKey: null });
      if (!items.length) { listEl.innerHTML = '<p style="color:var(--muted);font-size:13px">Inga zip-filer uppladdade än.</p>'; return; }
      listEl.innerHTML = items.map(item => {
        const filename = Array.isArray(item.field) ? item.field[0] : item.field;
        const url = filename ? `${PB_URL}/api/files/zip_uploads/${item.id}/${encodeURIComponent(filename)}` : null;
        return `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
          <div style="flex:1">
            <strong>${item.name}</strong>
            ${item.description ? `<div style="font-size:12px;color:var(--muted)">${item.description}</div>` : ''}
            <div style="font-size:11px;color:var(--muted)">${new Date(item.created).toLocaleString('sv')}</div>
          </div>
          ${url ? `<button class="btn btn-secondary" style="font-size:12px" data-zl-url="${url}" data-zl-name="${filename}">Ladda ner</button>` : '<span style="font-size:12px;color:var(--muted)">Ingen fil</span>'}
        </div>`;
      }).join('');
      listEl.querySelectorAll('[data-zl-url]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const blob = await fetch(btn.dataset.zlUrl).then(r => r.blob());
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = btn.dataset.zlName;
          a.click();
          URL.revokeObjectURL(a.href);
        });
      });
    } catch (err) {
      listEl.textContent = 'Kunde inte hämta lista: ' + (err.message || err);
    }
  }

  document.querySelector('nav button[data-page="page-zip-list"]').addEventListener('click', renderZipListPage);
})();

// Ctrl+Shift+R → logga ut och visa inloggning (ingen reload)
document.addEventListener('keydown', e => {
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyR') {
    e.preventDefault();
    sessionStorage.removeItem('ce-session');
    pb.authStore.clear();
    showLogin();
  }
});

// ── Init ──────────────────────────────────────────────────────────────────────
initAuth();

// Lyssna på design-fliken
document.querySelector('nav button[data-page="page-design"]').addEventListener('click', async () => {
  await seedDocsIfEmpty();
  renderDocs();
});

// ── Patcher ───────────────────────────────────────────────────────────────────

function _fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('sv-SE', { year: 'numeric', month: 'short', day: 'numeric' });
}

// ── Patch notes ──────────────────────────────────────────────────────────────

async function renderPatchNotes() {
  const listEl = document.getElementById('patchnotes-list');
  if (!listEl) return;

  listEl.innerHTML = '<p style="color:var(--muted)">Laddar...</p>';
  let notes = [];
  try {
    notes = await pb.collection('patch_notes').getFullList({ sort: '-created', requestKey: null });
  } catch (e) {
    listEl.innerHTML = '<p style="color:var(--red)">Kunde inte ladda patch notes.</p>';
    return;
  }

  if (notes.length === 0) {
    listEl.innerHTML = '<p style="color:var(--muted)">Inga patch notes ännu.</p>';
    return;
  }

  listEl.innerHTML = notes.map(n => `
    <div class="pn-entry" data-pn-id="${n.id}">
      <div class="pn-meta">
        <span class="pn-title">${escHtml(n.title)}</span>
        <span class="pn-date">${_fmtDate(n.created)}</span>
        ${pb.authStore.isValid ? `<button class="btn-icon pn-delete" data-pn-id="${n.id}" title="Ta bort">🗑</button>` : ''}
      </div>
      <textarea class="pn-textarea" readonly>${escHtml(n.body)}</textarea>
    </div>
  `).join('');

  listEl.querySelectorAll('.pn-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Ta bort denna patch note?')) return;
      await pb.collection('patch_notes').delete(btn.dataset.pnId);
      renderPatchNotes();
    });
  });
}

async function addPatchNote(title, body) {
  await pb.collection('patch_notes').create({ title, body });
}

document.getElementById('btn-pn-submit').addEventListener('click', async () => {
  const title  = document.getElementById('pn-title').value.trim();
  const body   = document.getElementById('pn-body').value.trim();
  const errEl  = document.getElementById('pn-form-err');
  errEl.style.display = 'none';
  if (!title || !body) {
    errEl.textContent = 'Fyll i både titel och innehåll.';
    errEl.style.display = 'block';
    return;
  }
  try {
    await addPatchNote(title, body);
    document.getElementById('pn-title').value = '';
    document.getElementById('pn-body').value  = '';
    renderPatchNotes();
    showToast('Patch note publicerad!');
  } catch (e) {
    errEl.textContent = 'Fel: ' + e.message;
    errEl.style.display = 'block';
  }
});


// ── Förbättringsförslag ──────────────────────────────────────────────────────

async function renderSuggestions() {
  const listEl = document.getElementById('suggestions-list');
  if (!listEl) return;

  listEl.innerHTML = '<p style="color:var(--muted)">Laddar...</p>';
  let items = [];
  try {
    items = await pb.collection('suggestions').getFullList({ sort: '-created', requestKey: null });
  } catch (e) {
    listEl.innerHTML = '<p style="color:var(--red)">Kunde inte ladda förslag.</p>';
    return;
  }

  if (items.length === 0) {
    listEl.innerHTML = '<p style="color:var(--muted)">Inga förslag ännu.</p>';
    return;
  }

  listEl.innerHTML = items.map(s => `
    <div class="pn-card" data-sug-id="${s.id}">
      <div class="pn-header">
        <span class="pn-title">${escHtml(s.title)}</span>
        <span class="pn-date">${_fmtDate(s.created)}${s.author ? ' · ' + escHtml(s.author) : ''}</span>
        ${pb.authStore.isValid ? `<button class="btn-icon pn-delete" data-sug-id="${s.id}" title="Ta bort">🗑</button>` : ''}
      </div>
      <pre class="pn-body">${escHtml(s.body)}</pre>
    </div>
  `).join('');

  listEl.querySelectorAll('.pn-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('Ta bort detta förslag?')) return;
      await pb.collection('suggestions').delete(btn.dataset.sugId);
      renderSuggestions();
    });
  });
}

(function initSuggestions() {
  const submitBtn = document.getElementById('btn-sug-submit');
  const errEl     = document.getElementById('sug-form-err');
  if (!submitBtn) return;

  submitBtn.addEventListener('click', async () => {
    const title  = document.getElementById('sug-title').value.trim();
    const body   = document.getElementById('sug-body').value.trim();
    const author = document.getElementById('sug-author').value.trim();
    errEl.style.display = 'none';
    if (!title) { errEl.textContent = 'Titel krävs.'; errEl.style.display = 'block'; return; }
    if (!body)  { errEl.textContent = 'Beskrivning krävs.'; errEl.style.display = 'block'; return; }
    try {
      await pb.collection('suggestions').create({ title, body, author });
      document.getElementById('sug-title').value  = '';
      document.getElementById('sug-body').value   = '';
      document.getElementById('sug-author').value = '';
      renderSuggestions();
      showToast('Förslag skickat!');
    } catch (err) {
      errEl.textContent = err?.message || String(err);
      errEl.style.display = 'block';
    }
  });
})();


// ── Skapa kort ────────────────────────────────────────────────────────────────
// Ramarna i frames/ har en genomskinlig bildruta. Den uppladdade bilden ritas
// bakom ramen, klipps till bildrutan och tonas mot kanten.
const CC_CLASSES = [
  { key: 'dark',      label: 'Dark' },
  { key: 'wasteland', label: 'Wasteland' },
  { key: 'the_blue',  label: 'The Blue' },
  { key: 'forest',    label: 'Forest' },
  { key: 'neutral',   label: 'Neutral' },
];
const CC_KINDS = ['hand', 'ute'];
const cc = {
  cls: 'dark',
  art: null,
  artName: '',
  active: 'hand',
  views: { hand: null, ute: null },   // { dx, dy, zoom }: förskjutning i andelar av bildrutan
  frames: {},                          // 'dark_hand' -> { img, mask, box, overlay, overlayKey }
};

function ccLoadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Kunde inte ladda ${src}`));
    img.src = src;
  });
}

async function ccFrame(cls, kind) {
  const key = `${cls}_${kind}`;
  if (cc.frames[key]) return cc.frames[key];
  // Ute-korten byggs av en naken ram plus delar (se ccParts)
  const img = await ccLoadImage(kind === 'ute' ? `frames/bare/${key}.png` : `frames/${key}.png`);
  const w = img.naturalWidth, h = img.naturalHeight;
  const tmp = document.createElement('canvas');
  tmp.width = w; tmp.height = h;
  const tctx = tmp.getContext('2d');
  tctx.drawImage(img, 0, 0);
  const px = tctx.getImageData(0, 0, w, h).data;

  // Fyll bildrutan från mitten: alla genomskinliga pixlar som hänger ihop
  const inside = new Uint8Array(w * h);
  const stack = [Math.floor(h * 0.3) * w + (w >> 1)];
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  while (stack.length) {
    const i = stack.pop();
    if (inside[i] || px[i * 4 + 3] > 200) continue;
    inside[i] = 1;
    const x = i % w, y = (i / w) | 0;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (x > 0) stack.push(i - 1);
    if (x < w - 1) stack.push(i + 1);
    if (y > 0) stack.push(i - w);
    if (y < h - 1) stack.push(i + w);
  }
  const maskData = tctx.createImageData(w, h);
  for (let i = 0; i < inside.length; i++) if (inside[i]) maskData.data[i * 4 + 3] = 255;
  const mask = document.createElement('canvas');
  mask.width = w; mask.height = h;
  mask.getContext('2d').putImageData(maskData, 0, 0);

  return cc.frames[key] = { img, mask, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }, overlay: null, overlayKey: '' };
}

// Kantfärgen som tonar in från bildrutans kant. Beror bara på ram, bredd och färg.
function ccOverlay(frame, edge, color) {
  const key = `${edge}|${color}`;
  if (frame.overlayKey === key) return frame.overlay;
  const { width: w, height: h } = frame.mask;
  const c = frame.overlay || document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  if (edge > 0) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.filter = `blur(${edge}px)`;
    ctx.drawImage(frame.mask, 0, 0);
    ctx.filter = 'none';
    ctx.globalCompositeOperation = 'source-over';
  }
  frame.overlay = c;
  frame.overlayKey = key;
  return c;
}

// Delarna som läggs på ramarna. Lägen i pixlar på en ram som är `base` bred,
// w = bredden delen ritas i. Ute: uppmätt på 21.png. Hand: mindre, i nederhörnen.
const CC_PART_POS = {
  ute: { base: 1122,
    plate:        { x: 24,  y: 995, w: 369 },   // vänster: attack
    potion:       { x: 729, y: 999, w: 369 },   // höger: liv
    shield:       { x: 774, y: 920, w: 339 },   // höger: rustning (structure)
    banner_long:  { x: 420, y: 985, w: 285 },
    banner_short: { x: 420, y: 985, w: 285 },
    flag:         { cx: 562, y: 988 },   // klassflaggan, storlek per klass i CC_FLAG_SIZE
    weapon_spear: { x: 12,  y: 767, w: 140 },   // ovanför attackplattan
    weapon_mouth: { x: 18,  y: 867, w: 210 },
    weapon_mage:  { x: 24,  y: 995, w: 369 },   // magikulan (MAGE) ersätter attackplattan
  },
  hand: { base: 1024,
    plate:        { x: 25,  y: 1300, w: 210 },
    potion:       { x: 789, y: 1300, w: 210 },
    shield:       { x: 815, y: 1240, w: 193 },
    weapon_spear: { x: 18,  y: 1170, w: 80 },
    weapon_mouth: { x: 22,  y: 1227, w: 120 },
    weapon_mage:  { x: 25,  y: 1300, w: 210 },
  },
};
// Valen i "Skapa kort". En ny bild i frames/parts/ blir ett nytt val här + ett läge ovan.
// Klassflaggornas storlek på ute (1122-bas), uppmätt mot de gamla färdiga ute-ramarnas flaggor.
// Alla lika breda som Wasteland. Både w och h = sträcks till den storleken; bara den ena = den andra
// följer bildens proportioner. Samma som FLAGS i flag_ute.py.
const CC_FLAG_SIZE = { dark: { w: 385, h: 385 }, forest: { w: 385, h: 385 }, neutral: { w: 385, h: 380 },
                       the_blue: { w: 385, h: 385 }, wasteland: { w: 385 } };
const CC_WEAPONS = [['weapon_spear', 'Spjutspets'], ['weapon_mouth', 'Mun'], ['weapon_mage', 'Magikula']];
const CC_BANNERS = [['flag', 'Klassflagga'], ['banner_long', 'Lång flagga'], ['banner_short', 'Kort flagga']];
const ccPartImgs = {};

function ccPartImg(name) {
  if (name === 'flag') name = `flag_${cc.cls}`;
  return ccPartImgs[name] || (ccPartImgs[name] = ccLoadImage(`frames/parts/${name}.png`));
}

// Vilka delar kortet ska ha, utifrån korttypen i formuläret. Ritas i ordning,
// så vapnet hamnar under attackplattan. Hand-korten har platta och kula/sköld men ingen flagga.
function ccParts(kind) {
  const type = typeSelect.value;
  if (kind === 'hand' && type === 'spell') return [];
  const hasPlate = type === 'minion' || type === 'structure';
  let weapon = document.getElementById('cc-weapon').value;
  // MAGE-minions får magikulan i stället för vapen; structures har inget vapen
  if (weapon === 'auto') weapon = type !== 'minion' ? 'none' : ccIsMage() ? 'weapon_mage' : 'weapon_spear';
  let banner = document.getElementById('cc-banner').value;
  if (banner === 'auto') banner = 'flag';   // klassens egen flagga på både minions och structures

  // Magikulan är inget vapen ovanpå: den ersätter attackplattan (vänstra cirkeln)
  const mage = weapon === 'weapon_mage';
  const parts = [];
  if (weapon !== 'none' && !mage) parts.push(weapon);
  if (banner !== 'none' && kind === 'ute') parts.push(banner);
  if (hasPlate) parts.push(mage && type === 'minion' ? 'weapon_mage' : 'plate');
  if (type === 'minion') parts.push('potion');
  if (type === 'structure') parts.push('shield');
  return parts;
}

// Har kortet nyckelordet MAGE (eller MAGE_N)?
function ccIsMage() {
  return (kwHidden.value || '').split(',').some(k => /^MAGE(_\d+)?$/.test(k.trim().toUpperCase()));
}

async function ccLoadParts(kind) {
  const names = ccParts(kind);
  const imgs = await Promise.all(names.map(ccPartImg));
  return names.map((name, i) => ({ name, img: imgs[i] }));
}

function ccDrawParts(ctx, kind, w, parts) {
  const pos = CC_PART_POS[kind];
  const scale = w / pos.base;
  parts.forEach(({ name, img }) => {
    if (!pos[name]) return;
    if (name === 'flag') {   // centrerad runt cx, storleken efter klassen
      const { cx, y } = pos.flag;
      const size = CC_FLAG_SIZE[cc.cls] || { w: 285 };
      const dw = (size.w || img.naturalWidth * size.h / img.naturalHeight) * scale;
      const dh = (size.h || img.naturalHeight * size.w / img.naturalWidth) * scale;
      ctx.drawImage(img, cx * scale - dw / 2, y * scale, dw, dh);
      return;
    }
    const { x, y, w: pw } = pos[name];
    const dw = pw * scale, dh = img.naturalHeight * dw / img.naturalWidth;
    ctx.drawImage(img, x * scale, y * scale, dw, dh);
  });
}

function ccCoverScale(frame) {
  return Math.max(frame.box.w / cc.art.naturalWidth, frame.box.h / cc.art.naturalHeight);
}

function ccDefaultView() {
  return { dx: 0, dy: 0, zoom: 1 };
}

// Bildens mittpunkt i ramens pixlar
function ccCenter(frame, v) {
  return { x: frame.box.x + frame.box.w * (0.5 + v.dx), y: frame.box.y + frame.box.h * (0.5 + v.dy) };
}

async function ccRender(kind) {
  const canvas = document.getElementById(`cc-canvas-${kind}`);
  let frame;
  let parts = [];
  try {
    frame = await ccFrame(cc.cls, kind);
    parts = await ccLoadParts(kind);
  } catch (err) { showToast(err.message); return; }
  const { naturalWidth: w, naturalHeight: h } = frame.img;
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, w, h);

  if (cc.art) {
    const v = cc.views[kind] || (cc.views[kind] = ccDefaultView());
    const s = ccCoverScale(frame) * v.zoom;
    const aw = cc.art.naturalWidth * s, ah = cc.art.naturalHeight * s;
    const c = ccCenter(frame, v);
    ctx.drawImage(cc.art, c.x - aw / 2, c.y - ah / 2, aw, ah);
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(frame.mask, 0, 0);
    ctx.globalCompositeOperation = 'source-atop';
    ctx.drawImage(ccOverlay(frame, +document.getElementById('cc-edge').value,
                            document.getElementById('cc-edge-color').value), 0, 0);
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.drawImage(frame.img, 0, 0);
  ccDrawParts(ctx, kind, w, parts);
}

function ccRenderAll() {
  CC_KINDS.forEach(ccRender);
}

function ccSyncZoomSlider() {
  const v = cc.views[cc.active];
  const zoom = Math.round((v ? v.zoom : 1) * 100);
  document.getElementById('cc-zoom').value = zoom;
  document.getElementById('cc-zoom-val').textContent = `${zoom} %`;
}

function ccSetActive(kind) {
  cc.active = kind;
  document.querySelectorAll('.cc-preview').forEach(f => f.classList.toggle('active', f.dataset.kind === kind));
  ccSyncZoomSlider();
}

async function ccSetArt(file) {
  if (!file || !file.type.startsWith('image/')) return;
  const url = URL.createObjectURL(file);
  try {
    const img = await ccLoadImage(url);
    if (cc.art) URL.revokeObjectURL(cc.art.src);
    cc.art = img;
    cc.artName = file.name.replace(/\.[^.]+$/, '');
    cc.views = { hand: null, ute: null };
    document.getElementById('cc-art-filename').textContent = file.name;
    ccSyncZoomSlider();
    ccRenderAll();
  } catch (err) {
    URL.revokeObjectURL(url);
    showToast('Kunde inte läsa bilden.');
  }
}

function ccNeedsUte() {
  const t = typeSelect.value;
  return t === 'minion' || t === 'structure';
}

// Klass och typ i formuläret styr vilka ramar som visas
function ccSyncFromForm() {
  const label = form.querySelector('[name="card_class"]').value;
  cc.cls = (CC_CLASSES.find(c => c.label === label) || CC_CLASSES[0]).key;
  document.querySelectorAll('#cc-class-pills .cc-pill').forEach(b => b.classList.toggle('active', b.dataset.cls === cc.cls));
  document.querySelector('.cc-preview[data-kind="ute"]').style.display = ccNeedsUte() ? '' : 'none';
  if (!ccNeedsUte() && cc.active === 'ute') ccSetActive('hand');
}

async function ccShow() {
  document.getElementById('cc-form-slot').appendChild(form);
  form.classList.add('cc-mode');
  if (editingId) await resetForm();
  await refreshAllCards();
  document.getElementById('field-id').value = await nextId();
  ccSyncFromForm();
  ccRenderAll();
}

function ccHide() {
  document.querySelector('#page-add .form-wrap').appendChild(form);
  form.classList.remove('cc-mode');
}

function ccClearArt() {
  if (cc.art) URL.revokeObjectURL(cc.art.src);
  cc.art = null;
  cc.artName = '';
  cc.views = { hand: null, ute: null };
  document.getElementById('cc-art-input').value = '';
  document.getElementById('cc-art-filename').textContent = 'eller släpp en bild på korten';
  ccSyncFromForm();
  ccSyncZoomSlider();
  ccRenderAll();
}

// De färdiga korten som filer: v1 = hand, v2 = ute (bara minion/structure)
async function ccExportFiles(id, type) {
  await Promise.all(CC_KINDS.map(ccRender));
  const toFile = (kind, suffix) => new Promise(resolve =>
    document.getElementById(`cc-canvas-${kind}`).toBlob(blob =>
      resolve(new File([blob], `${id}_${suffix}.png`, { type: 'image/png' })), 'image/png'));
  const hand = await toFile('hand', 'v1');
  const ute  = (type === 'minion' || type === 'structure') ? await toFile('ute', 'v2') : null;
  return [hand, ute];
}

(function initCreateCard() {
  const pills = document.getElementById('cc-class-pills');
  if (!pills) return;

  pills.innerHTML = CC_CLASSES.map(c =>
    `<button type="button" class="cc-pill${c.key === cc.cls ? ' active' : ''}" data-cls="${c.key}">${c.label}</button>`
  ).join('');
  pills.addEventListener('click', e => {
    const btn = e.target.closest('.cc-pill');
    if (!btn) return;
    cc.cls = btn.dataset.cls;
    pills.querySelectorAll('.cc-pill').forEach(b => b.classList.toggle('active', b === btn));
    form.querySelector('[name="card_class"]').value = CC_CLASSES.find(c => c.key === cc.cls).label;
    ccRenderAll();
  });

  const onFormChange = () => {
    if (!form.classList.contains('cc-mode')) return;
    ccSyncFromForm();
    ccRenderAll();
  };
  form.querySelector('[name="card_class"]').addEventListener('change', onFormChange);
  typeSelect.addEventListener('change', onFormChange);
  // MAGE väljer magikulan direkt (oavsett vad Vapen stod på); tas MAGE bort går vapnet tillbaka till förvalet
  kwHidden.addEventListener('change', () => {
    const wSel = document.getElementById('cc-weapon');
    if (ccIsMage()) wSel.value = 'weapon_mage';
    else if (wSel.value === 'weapon_mage') wSel.value = 'auto';
    onFormChange();
  });
  // Flaggan har klassflaggan som förval (inget "Efter korttyp"); vapnet väljs fortfarande efter korttyp
  [['cc-weapon', CC_WEAPONS, 'Inget', true], ['cc-banner', CC_BANNERS, 'Ingen', false]].forEach(([id, items, none, auto]) => {
    const sel = document.getElementById(id);
    sel.innerHTML = (auto ? '<option value="auto">Efter korttyp</option>' : '')
      + items.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')
      + `<option value="none">${none}</option>`;
    sel.addEventListener('change', ccRenderAll);
  });

  document.getElementById('cc-art-input').addEventListener('change', e => ccSetArt(e.target.files[0]));

  document.getElementById('cc-zoom').addEventListener('input', e => {
    const v = cc.views[cc.active];
    if (!v) return;
    v.zoom = e.target.value / 100;
    document.getElementById('cc-zoom-val').textContent = `${e.target.value} %`;
    ccRender(cc.active);
  });
  document.getElementById('cc-edge').addEventListener('input', ccRenderAll);
  document.getElementById('cc-edge-color').addEventListener('input', ccRenderAll);

  document.getElementById('cc-reset').addEventListener('click', () => {
    cc.views = { hand: null, ute: null };
    ccSyncZoomSlider();
    ccRenderAll();
  });

  document.getElementById('cc-download').addEventListener('click', () => {
    if (!cc.art) { showToast('Välj en bild först.'); return; }
    const base = (cc.artName || 'kort').replace(/\s+/g, '_').toLowerCase();
    CC_KINDS.filter(kind => kind === 'hand' || ccNeedsUte()).forEach(kind => {
      document.getElementById(`cc-canvas-${kind}`).toBlob(blob => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `${base}_${cc.cls}_${kind}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      }, 'image/png');
    });
  });

  document.querySelectorAll('.cc-preview').forEach(fig => {
    const kind = fig.dataset.kind;
    const canvas = fig.querySelector('canvas');
    // Skärmpixlar -> ramens pixlar
    const toFrame = (clientX, clientY) => {
      const r = canvas.getBoundingClientRect();
      return { x: (clientX - r.left) * canvas.width / r.width, y: (clientY - r.top) * canvas.height / r.height };
    };
    let drag = null;

    canvas.addEventListener('pointerdown', e => {
      ccSetActive(kind);
      const v = cc.views[kind];
      if (!v) return;
      canvas.setPointerCapture(e.pointerId);
      const p = toFrame(e.clientX, e.clientY);
      drag = { px: p.x, py: p.y, dx: v.dx, dy: v.dy };
    });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const p = toFrame(e.clientX, e.clientY);
      const v = cc.views[kind];
      const { box } = cc.frames[`${cc.cls}_${kind}`];
      v.dx = drag.dx + (p.x - drag.px) / box.w;
      v.dy = drag.dy + (p.y - drag.py) / box.h;
      ccRender(kind);
    });
    const endDrag = () => { drag = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', e => {
      const v = cc.views[kind];
      if (!v) return;
      e.preventDefault();
      ccSetActive(kind);
      const zoom = Math.min(4, Math.max(0.3, v.zoom * Math.exp(-e.deltaY * 0.0015)));
      // Zooma runt muspekaren
      const p = toFrame(e.clientX, e.clientY);
      const frame = cc.frames[`${cc.cls}_${kind}`];
      const c = ccCenter(frame, v);
      const k = zoom / v.zoom;
      v.dx += (p.x - c.x) * (1 - k) / frame.box.w;
      v.dy += (p.y - c.y) * (1 - k) / frame.box.h;
      v.zoom = zoom;
      ccSyncZoomSlider();
      ccRender(kind);
    }, { passive: false });

    fig.addEventListener('dragover', e => { e.preventDefault(); fig.classList.add('drop'); });
    fig.addEventListener('dragleave', () => fig.classList.remove('drop'));
    fig.addEventListener('drop', e => {
      e.preventDefault();
      fig.classList.remove('drop');
      ccSetArt(e.dataTransfer.files[0]);
    });
  });

  ccSetActive('hand');
})();

// ── Enklare kortformulär ──────────────────────────────────────────────────────
// Målet väljs i ett enda val ("En fiendeminion", "Alla egna minions" …) som fyller i
// target mode + targeting mode. De råa fälten finns kvar under "Avancerat".
const TARGET_PRESETS = [
  ['Välj själv', [
    ['any_target|explicit',         'Valfritt mål'],
    ['target_minion|explicit',      'En minion'],
    ['enemy_minion|explicit',       'En fiendeminion'],
    ['friendly_minion|explicit',    'En egen minion'],
    ['any_enemy|explicit',          'En fiende (minion eller hjälte)'],
    ['target_structure|explicit',   'En structure'],
    ['friendly_structure|explicit', 'En egen structure'],
    ['structure_or_hero|explicit',  'En structure eller hjälte'],
  ]],
  ['Slumpat', [
    ['enemy_minion|random',    'Slumpad fiendeminion'],
    ['friendly_minion|random', 'Slumpad egen minion'],
    ['target_minion|random',   'Slumpad minion'],
    ['any_enemy|random',       'Slumpad fiende (minion eller hjälte)'],
  ]],
  ['Alla', [
    ['enemy_minion|all',    'Alla fiendeminions'],
    ['friendly_minion|all', 'Alla egna minions'],
    ['target_minion|all',   'Alla minions'],
    ['any_enemy|all',       'Alla fiender (minions + fiendens core)'],
    ['any_target|all',      'Allt (minions, structures och båda corerna)'],
  ]],
  ['Spelare', [
    ['friendly_hero|auto', 'Du (din hjälte)'],
    ['enemy_hero|auto',    'Motståndaren (hjälten)'],
  ]],
];
const sourcePresets = context => ['Källan', [
  ['self|auto',          context === 'structure' ? 'Den här structuren' : 'Den här minionen'],
  ['damage_source|auto', 'Den som gjorde skadan'],
]];
// Effecter där "målet" egentligen betyder hur kortet väljs
const EFFECT_PRESETS = {
  draw_spell:  [['Hur', [['self|random', 'Slumpad spell ur leken'], ['self|explicit', 'Välj 1 av 3 spells ur leken']]]],
  search_deck: [['Hur', [['self|explicit', 'Välj 1 av 3 kort ur leken']]]],
};

const TRIGGERS = [
  ['activate',             'Aktiveras av dig (kostar mana)'],
  ['on_play',              'När den spelas'],
  ['on_death',             'När den dör'],
  ['on_attack',            'När den anfaller'],
  ['after_attack_survive', 'Efter anfall, om den överlever'],
  ['on_kill',              'När den dödar en minion'],
  ['on_damaged',           'När den tar skada'],
  ['on_deal_damage',       'När den gör skada'],
  ['on_blocked',           'När den blir blockad'],
  ['on_hero_damage',       'När hjälten tar skada'],
  ['start_of_turn',        'I början av din tur'],
  ['on_draw',              'När du drar ett kort'],
  ['on_enemy_draw',        'När motståndaren drar ett kort'],
  ['on_spell_cast',        'När du kastar en spell'],
  ['on_card_played',       'När ett kort spelas'],
  ['on_consume',           'När den äter (consume)'],
];

// Värden som betyder samma sak i spelet visas som samma val
function simplePresetKey(tm, tg, context) {
  tm = tm || '';
  tg = tg || 'explicit';
  if (tm === 'any_minion') tm = 'target_minion';
  if (tm === 'friendly_player') tm = 'friendly_hero';
  if (tm === 'enemy_player') tm = 'enemy_hero';
  if (context === 'spell' && tm === 'self' && tg === 'auto') tm = 'friendly_hero';   // en spell har ingen källa: self = du
  if (context !== 'spell' && tm === 'source') tm = 'self';
  return `${tm}|${tg}`;
}

function simpleSetSelect(sel, value) {
  if (![...sel.options].some(o => o.value === value)) sel.add(new Option(value, value));
  sel.value = value;
}

const SIMPLE_SETUPS = [
  { context: 'spell',     effect: 'effect_id',    tm: 'target_mode',           tg: 'targeting_mode',           valueWrap: 'effect-value-wrap',
    advanced: ['school', 'repeat_count', 'repeat_mode'] },
  { context: 'minion',    effect: 'ability_id',   tm: 'ability_target_mode',   tg: 'ability_targeting_mode',   valueWrap: 'ability-value-wrap' },
  { context: 'structure', effect: 's_ability_id', tm: 's_ability_target_mode', tg: 's_ability_targeting_mode', valueWrap: 's-ability-value-wrap' },
];

function simpleSync(setup) {
  const { eff, tmSel, tgSel, preset, details, valueLabel } = setup.el;
  const meta = EFFECT_META[eff.value];
  if (valueLabel) valueLabel.textContent = meta ? (meta[1] ?? 'Värde (används inte)') : 'Värde';

  const groups = EFFECT_PRESETS[eff.value]
    || (setup.context === 'spell' ? TARGET_PRESETS : [...TARGET_PRESETS, sourcePresets(setup.context)]);
  preset.innerHTML = '<option value="">— välj mål —</option>'
    + groups.map(([label, items]) =>
        `<optgroup label="${label}">${items.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</optgroup>`).join('')
    + '<option value="custom">Eget (se Avancerat)</option>';

  const key = simplePresetKey(tmSel.value, tgSel.value, setup.context);
  if ([...preset.options].some(o => o.value === key)) {
    preset.value = key;
  } else if (!tmSel.value) {
    preset.value = '';
  } else {
    preset.value = 'custom';
    details.open = true;
  }
}

function simpleFormSync() {
  SIMPLE_SETUPS.forEach(s => s.el && simpleSync(s));
}

(function initSimpleForm() {
  // Triggers med svenska förklaringar (värden som saknas läggs till av setFieldVal)
  ['ability_trigger', 's_ability_trigger'].forEach(name => {
    const sel = form.querySelector(`[name="${name}"]`);
    if (!sel) return;
    sel.innerHTML = '<option value="">— ingen —</option>'
      + TRIGGERS.map(([v, t]) => `<option value="${v}">${t} · ${v}</option>`).join('');
  });

  SIMPLE_SETUPS.forEach(setup => {
    const eff   = form.querySelector(`[name="${setup.effect}"]`);
    const tmSel = form.querySelector(`[name="${setup.tm}"]`);
    const tgSel = form.querySelector(`[name="${setup.tg}"]`);
    if (!eff || !tmSel || !tgSel) return;
    const tmField = tmSel.closest('.field');
    const tgField = tgSel.closest('.field');

    const presetField = document.createElement('div');
    presetField.className = 'field';
    presetField.innerHTML = '<label>Mål</label><select class="simple-target"></select>';
    tmField.before(presetField);
    const preset = presetField.querySelector('select');

    const details = document.createElement('details');
    details.className = 'simple-advanced';
    details.innerHTML = '<summary>Avancerat</summary><div class="field-row"></div>';
    presetField.closest('.field-row').after(details);
    const advRow = details.querySelector('.field-row');
    advRow.append(tmField, tgField);
    (setup.advanced || []).forEach(name => {
      const f = form.querySelector(`[name="${name}"]`)?.closest('.field');
      if (f) advRow.append(f);
    });

    const valueLabel = document.getElementById(setup.valueWrap)?.querySelector('label');
    setup.el = { eff, tmSel, tgSel, preset, details, valueLabel };

    preset.addEventListener('change', () => {
      if (preset.value === 'custom') { details.open = true; return; }
      if (!preset.value) return;
      const [tm, tg] = preset.value.split('|');
      simpleSetSelect(tmSel, tm);
      simpleSetSelect(tgSel, tg);
    });
    tmSel.addEventListener('change', () => simpleSync(setup));
    tgSel.addEventListener('change', () => simpleSync(setup));
    eff.addEventListener('change', () => {
      simpleSync(setup);
      // Effecter med egna val ("Välj 1 av 3 …") får det första valet direkt
      if (EFFECT_PRESETS[eff.value] && (preset.value === '' || preset.value === 'custom')) {
        preset.value = EFFECT_PRESETS[eff.value][0][1][0][0];
        preset.dispatchEvent(new Event('change'));
        details.open = false;
      }
    });
    simpleSync(setup);
  });
})();
