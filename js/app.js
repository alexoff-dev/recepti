/* Книга с рецепти: статично приложение без сървър.
   Данни: data/recipes.json, data/gi.json, data/config.json */
const CATEGORY_ORDER = ['Закуски', 'Предястия и разядки', 'Салати', 'Супи', 'Основни ястия',
  'Тестени и хляб', 'Десерти', 'Сосове, дресинги и подправки', 'Напитки', 'Статии'];
const CATEGORY_ICON = { 'Закуски': '🥞', 'Предястия и разядки': '🧆', 'Салати': '🥗', 'Супи': '🍲',
  'Основни ястия': '🍗', 'Тестени и хляб': '🍞', 'Десерти': '🍰', 'Сосове, дресинги и подправки': '🫙',
  'Напитки': '🥤', 'Статии': '📖' };
const PAGE = 60;

const S = {
  recipes: [], byId: new Map(), gi: [], config: {}, products: [],
  q: '', tags: new Set(), shown: PAGE, giF: new Set(), glF: new Set(),
  book: loadJSON('recepti.book', []), fav: loadJSON('recepti.fav', []), favOnly: false,
};

function loadJSON(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
const $ = (sel, el = document) => el.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = (s) => String(s ?? '').toLowerCase().replace(/ѝ/g, 'и').normalize('NFD').replace(/[̀-ͯ]/g, '');
const enc = encodeURIComponent;

function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, ms);
}

async function fetchJSON(url, fallback) {
  try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw 0; return await r.json(); }
  catch { return fallback; }
}

function indexRecipes() {
  simIndex = null;
  S.byId = new Map(S.recipes.map(r => [r.id, r]));
  for (const r of S.recipes) {
    r._search = norm([r.title, r.subcategory, (r.tags || []).join(' '),
      ...(r.ingredients || []).flatMap(g => g.items)].join(' '));
  }
}

// Подобни рецепти: сравняват се думите в заглавието и продуктите (редките тежат повече),
// с предимство за същата категория и същия режим на хранене. Индексът се смята при първа нужда.
const SIM_N = 6;
const SIM_DIET = ['кето', 'без захар', 'без глутен', 'постно', 'веган'];
const SIM_STOP = new Set(('вкус желание около прясно пресен пресни прясна смлян смляна смлени ситно едро нарязан нарязана нарязани настърган настъргана ' +
  'стайна температура средно голям голяма големи малък малка малки супени супена лъжици лъжица чаена чаени чаша чаши щипка грама броя скилидки скилидка ' +
  'връзка пакет пакетче опция нужда сервиране гарнитура украса рецепта рецепти вариант домашен домашна домашно домашни лесен лесна лесно лесни бърз бърза бързо бързи ' +
  'вкусен вкусна вкусно вкусни или със без при като може още други друга друг foodi ninja баба кето нисковъглехидратна здравословна цветен цветенца обяд вечеря закуска').split(' ').map(simStem));
let simIndex = null;
function simStem(w) { return norm(w).slice(0, 5); }
function simWords(text) {
  return norm(text).split(/[^a-zа-я]+/).filter(w => w.length >= 3).map(simStem).filter(w => !SIM_STOP.has(w));
}
function buildSimIndex() {
  const df = new Map(), vecs = new Map();
  for (const r of S.recipes) {
    const v = new Map();
    for (const w of simWords((r.ingredients || []).flatMap(g => g.items).join(' '))) v.set(w, 1);
    for (const w of simWords(r.title)) v.set(w, 2.5);
    for (const w of v.keys()) df.set(w, (df.get(w) || 0) + 1);
    vecs.set(r.id, v);
  }
  for (const v of vecs.values()) {
    let len = 0;
    for (const [w, x] of v) { const y = x * Math.min(4.5, Math.log(S.recipes.length / df.get(w))); v.set(w, y); len += y * y; }
    len = Math.sqrt(len) || 1;
    for (const [w, x] of v) v.set(w, x / len);
  }
  return vecs;
}
function similarRecipes(r, n = SIM_N) {
  simIndex ||= buildSimIndex();
  const a = simIndex.get(r.id), diet = SIM_DIET.filter(t => (r.tags || []).includes(t));
  if (!a?.size) return [];
  const scored = [];
  for (const o of S.recipes) {
    if (o.id === r.id || (o.category === 'Статии') !== (r.category === 'Статии')) continue;
    const b = simIndex.get(o.id);
    let sc = 0;
    for (const [w, x] of a) sc += x * (b.get(w) || 0);
    if (sc < 0.05) continue;
    if (o.category === r.category) sc *= r.subcategory && o.subcategory === r.subcategory ? 2 : 1.4;
    for (const t of diet) if (!(o.tags || []).includes(t)) sc *= t === 'кето' ? 0.6 : 0.85;
    scored.push([sc, o]);
  }
  scored.sort((x, y) => y[0] - x[0]);
  const seen = new Set([norm(r.title)]), out = [];
  for (const [, o] of scored) {
    const t = norm(o.title);
    if (seen.has(t)) continue;
    seen.add(t); out.push(o);
    if (out.length === n) break;
  }
  return out;
}
function similarHTML(r) {
  const list = similarRecipes(r);
  return list.length ? `<section class="similar"><h2>Подобни рецепти</h2><div class="grid">${list.map(card).join('')}</div></section>` : '';
}

function indexProducts() {
  for (const p of S.products) {
    p.name = p.name.replace(/\s+/g, ' ').trim();
    const words = norm(p.name).split(/[^a-zа-я0-9]+/).filter(w => w.length >= 4);
    p._stems = words.length && words.length <= 3 ? words.map(w => w.slice(0, 5)) : null;
  }
}
// Режим редактор: бутоните за промяна се виждат само на устройство с GitHub ключ.
// Истинската защита е в GitHub: без ключ с права за запис никой не може да промени хранилището.
function isEditor() { return !!GH.settings(S.config).token; }
function setEditorMode() { document.body.classList.toggle('editor', isEditor()); }
function editorOnly() {
  return `<h1>Само за редактора</h1><p>Рецептите и списъците може да променя само собственикът на книгата.</p>
    <p class="muted">Ако ти си собственикът, въведи GitHub ключа в <a href="#/settings">Настройки → Режим редактор</a> (еднократно за това устройство).</p>`;
}
async function init() {
  [S.recipes, S.gi, S.config, S.products] = await Promise.all([
    fetchJSON('data/recipes.json', []), fetchJSON('data/gi.json', []), fetchJSON('data/config.json', {}), fetchJSON('data/products.json', [])]);
  indexProducts();
  setEditorMode();
  indexRecipes();
  S.book = S.book.filter(id => S.byId.has(id));
  updateBookCount();
  $('#search').addEventListener('input', (e) => {
    S.q = e.target.value; S.shown = PAGE;
    if (!location.hash.startsWith('#/c/') && location.hash !== '#/' && location.hash !== '') location.hash = '#/';
    else render();
  });
  $('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  // Повторно докосване на вече избраното в менюто: адресът не се сменя, затова тук само се затваря менюто.
  $('#sidebar').addEventListener('click', (e) => {
    const a = e.target.closest('a.cat');
    if (a && a.hash === location.hash) $('#sidebar').classList.remove('open');
  });
  window.addEventListener('hashchange', () => {
    const sb = $('#sidebar');
    render();
    // Категория с подкатегории: отвореното меню остава, за да се избере подкатегория.
    const subs = /^#\/c\/[^/]+$/.test(location.hash) && sb.querySelector('.subcats');
    if (!subs) sb.classList.remove('open');
    else if (sb.classList.contains('open')) {
      // предишната категория се е сгънала и редовете са се изместили
      const box = sb.getBoundingClientRect(), top = subs.previousElementSibling.getBoundingClientRect().top;
      if (top < box.top || subs.getBoundingClientRect().bottom > box.bottom) sb.scrollTop += top - box.top - 8;
    }
    window.scrollTo(0, 0);
  });
  render();
}

/* ---------- helpers ---------- */
const sortCats = (a, b) => {
  const ia = CATEGORY_ORDER.indexOf(a), ib = CATEGORY_ORDER.indexOf(b);
  return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b, 'bg');
};
function categoryTree() {
  const tree = new Map();
  for (const r of S.recipes) {
    const c = r.category || 'Други';
    if (!tree.has(c)) tree.set(c, { n: 0, subs: new Map() });
    const node = tree.get(c); node.n++;
    if (r.subcategory) node.subs.set(r.subcategory, (node.subs.get(r.subcategory) || 0) + 1);
  }
  return [...tree.entries()].sort((a, b) => sortCats(a[0], b[0]));
}
function allTags() {
  const m = new Map();
  for (const r of S.recipes) for (const t of r.tags || []) m.set(t, (m.get(t) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
/* Току-що качени снимки: GitHub Pages ги публикува след ~1 мин, дотогава показваме локалното копие. */
const pendingImgs = new Map();
function src(p) { return pendingImgs.get(p) || p; }
function img(r) { const i = (r.images || [])[0]; return i && src(i); }
function inBook(id) { return S.book.includes(id); }
function toggleBook(id) {
  S.book = inBook(id) ? S.book.filter(x => x !== id) : [...S.book, id];
  saveJSON('recepti.book', S.book); updateBookCount();
}
function isFav(id) { return S.fav.includes(id); }
function toggleFav(id) {
  S.fav = isFav(id) ? S.fav.filter(x => x !== id) : [id, ...S.fav]; saveJSON('recepti.fav', S.fav);
  const n = document.querySelector('#favN'); if (n) n.textContent = S.fav.length;
}
function updateBookCount() { $('#bookCount').textContent = S.book.length; }

/* ---------- sidebar ---------- */
function renderSidebar(cat, sub) {
  const tree = categoryTree();
  let h = `<a class="cat ${!cat && !S.favOnly ? 'active' : ''}" href="#/">Всички рецепти <span class="n">${S.recipes.length}</span></a>`;
  h += `<a class="cat ${S.favOnly ? 'active' : ''}" href="#/fav">❤️ Любими <span class="n" id="favN">${S.fav.length}</span></a>`;
  h += '<h4>Категории</h4>';
  for (const [c, node] of tree) {
    h += `<a class="cat ${cat === c && !sub ? 'active' : ''}" href="#/c/${enc(c)}">${CATEGORY_ICON[c] || '🍽️'} ${esc(c)} <span class="n">${node.n}</span></a>`;
    if (cat === c && node.subs.size) {
      h += '<div class="subcats">';
      for (const [s, n] of [...node.subs.entries()].sort((a, b) => a[0].localeCompare(b[0], 'bg')))
        h += `<a class="cat ${sub === s ? 'active' : ''}" href="#/c/${enc(c)}/${enc(s)}">${esc(s)} <span class="n">${n}</span></a>`;
      h += '</div>';
    }
  }
  const tags = allTags();
  if (tags.length) {
    h += '<h4>Етикети</h4><div class="tags">';
    for (const [t, n] of tags.slice(0, 20))
      h += `<button class="tag ${S.tags.has(t) ? 'on' : ''}" data-tag="${esc(t)}">${esc(t)} <span class="muted">${n}</span></button>`;
    h += '</div>';
  }
  h += `<h4>Още</h4><a class="cat" href="#/list">📝 Пазарски списък</a><a class="cat" href="#/gi">📊 Гликемичен индекс</a><a class="cat" href="#/shops">🛒 Къде да купя</a><a class="cat" href="#/settings">⚙️ Настройки и инсталиране</a>`;
  const sb = $('#sidebar'); sb.innerHTML = h;
  sb.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
    const t = b.dataset.tag; S.tags.has(t) ? S.tags.delete(t) : S.tags.add(t); S.shown = PAGE; render();
  });
}

/* ---------- list ---------- */
/* ниво на ГИ / ГН за филтри и карти: 'low' | 'mid' | 'high' | null */
function giLevel(r) { const g = r.nutrition?.gi; return g == null ? null : g <= 55 ? 'low' : g <= 69 ? 'mid' : 'high'; }
function glInfo(r) {
  const n = r.nutrition; if (!n) return null;
  const ps = n.per_serving?.gl != null, v = ps ? n.per_serving.gl : n.per_100g?.gl;
  if (v == null) return null;
  const [lo, hi] = ps ? [10, 19] : [5, 10];
  return { v, ps, level: v <= lo ? 'low' : v <= hi ? 'mid' : 'high' };
}
const LEVEL_WORD = { low: 'нисък', mid: 'среден', high: 'висок' };
const LEVEL_CLS = { low: 'gi-low', mid: 'gi-mid', high: 'gi-high' };
function filtered(cat, sub) {
  const words = norm(S.q).split(/\s+/).filter(Boolean);
  return S.recipes.filter(r =>
    (!S.favOnly || S.fav.includes(r.id)) && (!cat || r.category === cat) && (!sub || r.subcategory === sub) &&
    (!S.giF.size || S.giF.has(giLevel(r))) && (!S.glF.size || S.glF.has(glInfo(r)?.level)) &&
    [...S.tags].every(t => (r.tags || []).includes(t)) &&
    words.every(w => r._search.includes(w)));
}
function card(r) {
  const i = img(r);
  return `<article class="card">
    <a class="cover ${i ? '' : 'noimg'}" href="#/r/${enc(r.id)}" ${i ? `style="background-image:url('${esc(i)}')"` : ''}>${i ? '' : (CATEGORY_ICON[r.category] || '🍽️')}</a>
    <button class="fav ${isFav(r.id) ? 'on' : ''}" data-fav="${esc(r.id)}" title="Любима" aria-label="Любима">${isFav(r.id) ? '♥' : '♡'}</button>
    <button class="sel ${inBook(r.id) ? 'on' : ''}" data-book="${esc(r.id)}" title="Добави в моята книга">${inBook(r.id) ? '✓' : '+'}</button>
    <div class="body">
      <a class="title" href="#/r/${enc(r.id)}">${esc(r.title)}</a>
      <div class="meta">${esc(r.subcategory || r.category || '')}${r.variants?.length ? ` · ${r.variants.length + 1} варианта` : ''}</div>
      <div class="chips">${giChips(r)}${(r.tags || []).slice(0, 3).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
    </div></article>`;
}
function giChips(r) {
  const g = giLevel(r), l = glInfo(r);
  return (g ? `<span class="chip gi-chip ${LEVEL_CLS[g]}" title="Гликемичен индекс: ${LEVEL_WORD[g]}">ГИ ${r.nutrition.gi}</span>` : '') +
    (l ? `<span class="chip gi-chip ${LEVEL_CLS[l.level]}" title="Гликемичен товар ${l.ps ? 'на порция' : 'на 100 г'}: ${LEVEL_WORD[l.level]}">ГН ${String(l.v).replace('.', ',')}</span>` : '');
}
function bindBookButtons(root) {
  root.querySelectorAll('[data-fav]').forEach(b => b.onclick = (e) => {
    e.preventDefault(); toggleFav(b.dataset.fav);
    const on = isFav(b.dataset.fav); b.classList.toggle('on', on); b.textContent = on ? '♥' : '♡';
    if (S.favOnly && !on) b.closest('.card')?.remove();
  });
  root.querySelectorAll('[data-book]').forEach(b => b.onclick = (e) => {
    e.preventDefault(); toggleBook(b.dataset.book);
    const on = inBook(b.dataset.book); b.classList.toggle('on', on); b.textContent = on ? '✓' : '+';
  });
}
// Начална страница: случаен ред при всяко отваряне (рецептите със снимка първи); редът се пази до следващо разбъркване.
function shuffleHome() {
  S.rnd = new Map(S.recipes.map(r => [r.id, Math.random() + (r.images?.length ? 0 : 1)]));
}
function viewList(cat, sub) {
  renderSidebar(cat, sub);
  let list = filtered(cat, sub);
  const home = !cat && !sub && !S.q && !S.favOnly;
  if (home) {
    if (!S.rnd || S.rnd.size !== S.recipes.length) shuffleHome();
    list = [...list].sort((x, y) => (S.rnd.get(x.id) ?? 9) - (S.rnd.get(y.id) ?? 9));
  }
  const title = S.favOnly ? 'Любими рецепти' : sub || cat || (S.q ? 'Резултати' : 'Всички рецепти');
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>${esc(title)}</h1>
      <div><span class="muted">${list.length} рецепти</span>
      ${home ? `<button class="btn btn-small" id="shuf" title="Покажи други рецепти">🔀 Разбъркай</button>` : ''}
      ${list.length ? `<button class="btn btn-small" id="addAll">+ Всички в книгата</button>` : ''}</div></div>
    <div class="gi-filters">
      ${[['gi', 'ГИ', S.giF], ['gl', 'ГН', S.glF]].map(([k, label, set]) => `<div class="gf"><span class="gf-l" title="${k === 'gi' ? 'Гликемичен индекс' : 'Гликемичен товар (на порция или на 100 г)'}">${label}</span>${['low', 'mid', 'high'].map(lv =>
        `<button class="tag gf-b ${set.has(lv) ? 'on ' + LEVEL_CLS[lv] : ''}" data-gf="${k}" data-lv="${lv}">${LEVEL_WORD[lv]}</button>`).join('')}</div>`).join('')}
      ${S.giF.size || S.glF.size ? '<button class="linkbtn" id="gfClear">изчисти</button>' : ''}
    </div>
    ${list.length ? `<div class="grid">${list.slice(0, S.shown).map(card).join('')}</div>` :
      `<p class="muted">${S.favOnly && !S.fav.length ? 'Още нямаш любими. Натисни ♡ върху снимката на рецепта или „♡ Любима“ в самата рецепта.' : 'Няма намерени рецепти.'}</p>`}
    ${list.length > S.shown ? `<button class="btn more" id="more">Покажи още (${list.length - S.shown})</button>` : ''}`;
  bindBookButtons(m);
  m.querySelectorAll('[data-gf]').forEach(b => b.onclick = () => {
    const set = b.dataset.gf === 'gi' ? S.giF : S.glF, lv = b.dataset.lv;
    set.has(lv) ? set.delete(lv) : set.add(lv); S.shown = PAGE; viewList(cat, sub);
  });
  $('#gfClear')?.addEventListener('click', () => { S.giF.clear(); S.glF.clear(); viewList(cat, sub); });
  $('#shuf')?.addEventListener('click', () => { shuffleHome(); S.shown = PAGE; viewList(cat, sub); window.scrollTo(0, 0); });
  $('#more')?.addEventListener('click', () => { S.shown += PAGE * 2; viewList(cat, sub); });
  $('#addAll')?.addEventListener('click', () => {
    const add = list.map(r => r.id).filter(id => !inBook(id));
    S.book.push(...add); saveJSON('recepti.book', S.book); updateBookCount();
    toast(`Добавени ${add.length} рецепти в книгата`); viewList(cat, sub);
  });
}

/* ---------- recipe ---------- */
function productFor(line) {
  const words = norm(line).split(/[^a-zа-я0-9]+/);
  let best = null;
  for (const p of S.products) {
    if (p._stems && p._stems.every(st => words.some(w => w.startsWith(st))) && (!best || p._stems.length > best._stems.length)) best = p;
  }
  return best;
}
function groupsHTML(groups, ordered) {
  const tag = ordered ? 'ol' : 'ul';
  const li = (i) => {
    const p = !ordered && productFor(i);
    return `<li>${esc(i)}${p ? ` <a class="shop" href="#/shops/${enc(p.name)}" title="Къде да купя: ${esc(p.name)}">🛒</a>` : ''}</li>`;
  };
  return (groups || []).map(g => `${g.group ? `<h4>${esc(g.group)}</h4>` : ''}<${tag}>${g.items.map(li).join('')}</${tag}>`).join('');
}
/* ---------- мащабиране и пекарски проценти ---------- */
const FRAC = { '½': .5, '¼': .25, '¾': .75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': .125 };
function parseNum(t) {
  t = t.trim().replace(',', '.');
  let m = t.match(/^(\d+)\s+(\d+)\/(\d+)$/); if (m) return +m[1] + m[2] / m[3];
  m = t.match(/^(\d+)\/(\d+)$/); if (m) return m[1] / m[2];
  m = t.match(/^(\d*(?:\.\d+)?)\s*([½¼¾⅓⅔⅛])$/); if (m) return (+m[1] || 0) + FRAC[m[2]];
  return parseFloat(t);
}
function fmtNum(v, mass) {
  if (mass) { v = v >= 100 ? Math.round(v / 5) * 5 : v >= 10 ? Math.round(v) : Math.round(v * 2) / 2; return String(v).replace('.', ','); }
  const w = Math.floor(v + 1e-9), fr = Math.round((v - w) * 4) / 4;
  const fs = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾', 1: '' }[fr];
  const whole = fr === 1 ? w + 1 : w;
  return (whole ? String(whole) : '') + (fs || '') || '0';
}
const QTY_RX = /^(\s*)((?:\d+\s+\d\/\d)|(?:\d+\/\d+)|(?:\d*[.,]?\d+(?:\s*[½¼¾⅓⅔⅛])?)|[½¼¾⅓⅔⅛])(\s*[-–]\s*(\d+(?:[.,]\d+)?))?(\s*)(кг|г|гр|g|мл|ml|mL|л|l)?(?![а-яa-z\d.,/½¼¾⅓⅔⅛])/i;
const MASS_RX = /(\(\s*(?:≈|~|около)?\s*|≈\s*)(\d+(?:[.,]\d+)?)(\s*)(кг|г|гр|g|мл|ml|mL)(?![а-яa-z])/gi;
function scaleLine(line, f) {
  line = line.replace(/⁄/g, '/');
  if (f === 1) return line;
  line = line.replace(/\(≈\s*(\d+(?:[.,]\d+)?)\s*[–-]\s*(\d+(?:[.,]\d+)?)\s*(кг|г|мл)\)/g,
    (all, a, b, unit) => `(≈${fmtNum(parseNum(a) * f, true)}–${fmtNum(parseNum(b) * f, true)} ${unit})`);
  let out = line.replace(QTY_RX, (all, sp, a, rng, b, sp2, unit) => {
    const mass = !!unit, va = parseNum(a);
    if (isNaN(va)) return all;
    return sp + fmtNum(va * f, mass) + (b ? '–' + fmtNum(parseNum(b) * f, mass) : '') + sp2 + (unit || '');
  });
  return out.replace(MASS_RX, (all, pre, n, sp, unit) => pre + fmtNum(parseNum(n) * f, true) + sp + unit);
}
function ingredientsHTML(r, f = 1, pct = false, to = null) {
  const bp = r.bp;
  return (r.ingredients || []).map((g, gi) => `${g.group ? `<h4>${esc(g.group)}</h4>` : ''}<ul>${g.items.map((i, ii) => {
    const sw = to && swapLine(i, to, f), line = sw ? sw.text : scaleLine(i, f), p = productFor(line);
    const w = bp?.g?.[gi]?.[ii] * (sw?.main ? swapFactor(to) : 1), isF = bp?.f?.[gi]?.[ii];
    const pc = pct && bp && w ? `<span class="bp ${isF ? 'bp-f' : ''}">${String(Math.round(w / bp.flour * 1000) / 10).replace('.', ',')}%</span>` : '';
    const txt = esc(line).replace(/\s?\(≈[^)]*\)/g, m => `<span class="gw">${m}</span>`);
    return `<li>${pc}${txt}${sw ? ` <small class="swapped">вместо ${esc(scaleLine(i, f))}</small>` : ''}${p ? ` <a class="shop" href="#/shops/${enc(p.name)}" title="Къде да купя: ${esc(p.name)}">🛒</a>` : ''}</li>`;
  }).join('')}</ul>`).join('');
}
function scalerHTML(r) {
  return `<div class="scaler" id="scaler">
    <span class="sc-l">Количество</span>
    <button class="btn btn-small" data-sc="-">−</button><input id="scF" type="number" min="0.1" step="0.25" value="1" inputmode="decimal" aria-label="Множител"><span>×</span><button class="btn btn-small" data-sc="+">+</button>
    ${r.bp ? `<label class="sc-fl">брашно <input id="scFl" type="number" min="1" step="10" value="${r.bp.flour}" inputmode="numeric"> г</label>
      <label class="sc-pct"><input type="checkbox" id="scPct"> % от брашното</label>` : ''}
    ${JSON.stringify(r.ingredients || []).includes('(≈') ? `<label class="sc-pct" title="Показва грамажа до чашите"><input type="checkbox" id="scGw"${showGrams() ? ' checked' : ''}> грамаж</label>` : ''}
  </div>`;
}
function showGrams() {
  try { return localStorage.getItem('showGrams') !== '0'; } catch { return true; }
}
function bindScaler(r) {
  const box = $('#scaler'); if (!box) return;
  const ing = $('#ingList'), fI = $('#scF'), flI = $('#scFl'), pI = $('#scPct');
  let cur = 1;
  const apply = (f, from) => {
    f = Math.max(0.05, f); cur = f; S.curF = f;
    if (from !== 'f') fI.value = Math.round(f * 100) / 100;
    if (flI && from !== 'fl') flI.value = Math.round(r.bp.flour * f);
    ing.innerHTML = ingredientsHTML(r, f, pI?.checked, S.swap);
    $('#scNote').textContent = (f === 1 ? '' : `Количествата са умножени по ${String(Math.round(f * 100) / 100).replace('.', ',')}. Времената за печене може да се променят при друг размер на формата. `) +
      (pI?.checked ? `Пекарски проценти: цялото брашно (тъмните) е 100% = ${Math.round(r.bp.flour * f)} г, всяка съставка е процент от него.` : '');
  };
  bindSwap(r, () => {
    apply(cur, 'swap');
    $('#stepList').innerHTML = groupsHTML(swapSteps(r.steps, S.swap), true) || '<p class="muted">—</p>';
    $('#nutBox').innerHTML = nutritionHTML(swapNutrition(r, S.swap));
  });
  box.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => {
    const steps = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    const nx = b.dataset.sc === '+' ? steps.find(x => x > cur + 1e-9) || cur + 1 : [...steps].reverse().find(x => x < cur - 1e-9) || cur / 2;
    apply(nx);
  });
  fI.oninput = () => { const v = parseFloat(String(fI.value).replace(',', '.')); if (v > 0) apply(v, 'f'); };
  if (flI) flI.oninput = () => { const v = parseFloat(flI.value); if (v > 0) apply(v / r.bp.flour, 'fl'); };
  if (pI) pI.onchange = () => apply(cur, 'pct');
  const gI = $('#scGw');
  ing.classList.toggle('hide-gw', !!gI && !gI.checked);
  if (gI) gI.onchange = () => {
    try { localStorage.setItem('showGrams', gI.checked ? '1' : '0'); } catch {}
    ing.classList.toggle('hide-gw', !gI.checked);
  };
}
function recipeBody(r, main = false) {
  return `<div class="cols">
      <section class="ing"><h3>Продукти${r.servings ? ` <span class="muted">(${esc(r.servings)})</span>` : ''}</h3>
        ${main && r.ingredients?.length ? scalerHTML(r) + swapHTML(r) : ''}
        <div id="${main ? 'ingList' : ''}">${(main ? ingredientsHTML(r) : groupsHTML(r.ingredients)) || '<p class="muted">—</p>'}</div>
        ${main ? '<p class="hint" id="scNote"></p>' : ''}</section>
      <section class="steps"><h3>Приготвяне</h3><div${main ? ' id="stepList"' : ''}>${groupsHTML(r.steps, true) || '<p class="muted">—</p>'}</div></section>
    </div>
    ${r.notes ? `<div class="notes"><strong>Бележки и съвети.</strong> ${esc(r.notes).replace(/\n/g, '<br>')}</div>` : ''}`;
}
function viewRecipe(id) {
  const r = S.byId.get(id);
  if (!r) { $('#main').innerHTML = '<p>Рецептата не е намерена.</p>'; return; }
  renderSidebar(r.category, r.subcategory);
  const imgs = r.images || [];
  $('#main').innerHTML = `<article class="recipe">
    <div class="crumbs"><a href="#/c/${enc(r.category)}">${esc(r.category)}</a>${r.subcategory ? ` › <a href="#/c/${enc(r.category)}/${enc(r.subcategory)}">${esc(r.subcategory)}</a>` : ''}</div>
    <h1>${esc(r.title)}</h1>
    <div class="chips">${(r.tags || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}${r.time ? `<span class="chip">⏱ ${esc(r.time)}</span>` : ''}</div>
    <div class="actions">
      <button class="btn ${isFav(r.id) ? 'btn-fav' : ''}" id="favBtn">${isFav(r.id) ? '♥ Любима' : '♡ Любима'}</button>
      <button class="btn ${inBook(r.id) ? 'btn-primary' : ''}" id="bk">${inBook(r.id) ? '✓ В моята книга' : '+ Добави в книгата'}</button>
      <button class="btn" id="shareBtn">🔗 Сподели</button>
      <a class="btn" href="book.html?ids=${enc(r.id)}" target="_blank">🖨 PDF на рецептата</a>
      <a class="btn edit-only" href="#/edit/${enc(r.id)}">✏️ Редактирай</a>
    </div>
    ${imgs.length ? `<div class="hero"><img id="heroImg" src="${esc(src(imgs[0]))}" alt="${esc(r.title)}"></div>` : ''}
    ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((s, i) => `<img src="${esc(src(s))}" data-i="${i}" class="${i ? '' : 'on'}" loading="lazy" alt="">`).join('')}</div>` : ''}
    ${r.intro ? `<p>${esc(r.intro)}</p>` : ''}
    ${recipeBody(r, true)}
    <div id="nutBox">${nutritionHTML(r.nutrition)}</div>
    ${ninjaHTML(r.ninja)}
    ${r.variants?.length ? `<div class="variants"><h3>Други варианти (${r.variants.length})</h3>
      ${r.variants.map(v => `<details><summary>${esc(v.title || r.title)}${v.source ? ` <span class="muted">· ${esc(v.source)}</span>` : ''}</summary>
        ${v.images?.length ? `<div class="thumbs">${v.images.map(s => `<img src="${esc(s)}" loading="lazy" alt="">`).join('')}</div>` : ''}
        ${recipeBody(v)}</details>`).join('')}</div>` : ''}
    ${r.source ? `<div class="src">Източник: ${esc(r.source)}</div>` : ''}
  </article>
  ${similarHTML(r)}`;
  bindBookButtons($('.similar') || document.createElement('div'));
  S.curF = 1; S.swap = null;
  bindScaler(r);
  if (typeof recipeExtras === 'function') recipeExtras(r);
  $('#bk').onclick = () => { toggleBook(r.id); viewRecipe(id); };
  $('#shareBtn').onclick = () => shareRecipe(r);
  $('#favBtn').onclick = () => { toggleFav(r.id); const on = isFav(r.id); $('#favBtn').classList.toggle('btn-fav', on); $('#favBtn').textContent = on ? '♥ Любима' : '♡ Любима'; toast(on ? 'Добавена в любими' : 'Премахната от любими'); };
  document.querySelectorAll('.recipe > .thumbs img').forEach(t => t.onclick = () => {
    $('#heroImg').src = t.src; document.querySelectorAll('.recipe > .thumbs img').forEach(x => x.classList.toggle('on', x === t));
  });
}

// Връзка за споделяне: r/<id> е малка страница със снимка и заглавие за картичката във Viber,
// WhatsApp и др. (tools/share_pages.py), която отваря рецептата. От локално копие се дава адресът на сайта.
function shareURL(id) {
  const { owner, repo } = S.config;
  const local = location.protocol === 'file:' || /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  const base = local && owner && repo ? `https://${owner}.github.io/${repo}/` : location.href.split(/[?#]/)[0].replace(/[^/]*$/, '');
  return `${base}r/${enc(id)}`;
}
async function shareRecipe(r) {
  const url = shareURL(r.id);
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: r.title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Връзката е копирана'); }
  catch { prompt('Копирай връзката:', url); }
}

const NUT_ROWS = [['kcal', 'Енергия', 'kcal'], ['protein', 'Белтъчини', 'г'], ['fat', 'Мазнини', 'г'], ['carbs', 'Въглехидрати', 'г'],
  ['fiber', 'Фибри', 'г'], ['net_carbs', 'Нетни въглехидрати', 'г']];
function nutritionHTML(n) {
  if (!n?.total) return '';
  const part = n.per_serving || n.per_100g;
  const head = n.per_serving ? `на порция<small>1/${n.servings} от рецептата</small>` : 'на 100 г<small>&nbsp;</small>';
  const fmt = (v) => v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('bg');
  return `<div class="nutri"><h3>Хранителни стойности <span class="muted">(ориентировъчно)</span></h3>
    <table><thead><tr><th></th><th>${head}</th><th>общо<small>≈${fmt(n.total.weight)} г</small></th></tr></thead><tbody>
    ${NUT_ROWS.map(([k, l, u]) => `<tr><td>${l}</td><td>${fmt(part[k])} ${u}</td><td>${fmt(n.total[k])} ${u}</td></tr>`).join('')}
    ${n.gi != null ? `<tr class="gi-row"><td>Гликемичен индекс (ГИ)</td><td><span class="gi-badge ${giClass(n.gi)}">${n.gi}</span></td><td>${giWord(n.gi)}</td></tr>` : `<tr class="gi-row"><td>Гликемичен индекс (ГИ)</td><td>—</td><td>почти без въглехидрати</td></tr>`}
    ${part.gl != null ? `<tr><td>Гликемичен товар (ГН)</td><td><span class="gi-badge ${glClass(part.gl, !!n.per_serving)}">${fmt(part.gl)}</span></td><td>${fmt(n.gl_total)}</td></tr>` : ''}
    </tbody></table>
    <p class="hint">Изчислено от продуктите и количествата по данни на USDA. ГИ на ястието е среднопретеглен по усвоимите въглехидрати на продуктите (Atkinson 2021, Sydney GI database). Мазнините, белтъчините и фибрите обикновено го понижават още, а при малко въглехидрати по-показателен е гликемичният товар (ГН ≤ 10 нисък, 11–19 среден, ≥ 20 висок на порция). Подсладители като еритритол не се броят към нетните въглехидрати.${n.unknown?.length ? ` Не са включени: ${n.unknown.map(esc).join('; ')}.` : ''}</p></div>`;
}
function ninjaHTML(n) {
  if (!n || !(n.steps?.length || n.program)) return '';
  const facts = [['Програма', n.program], ['Температура', n.temp], ['Време', n.time], ['Налягане', n.pressure], ['Аксесоар', n.accessory]].filter(x => x[1]);
  return `<section class="ninja"><h3>🥘 Вариант за Ninja Foodi</h3>
    ${facts.length ? `<div class="chips">${facts.map(([k, v]) => `<span class="chip"><strong>${k}:</strong> ${esc(v)}</span>`).join('')}</div>` : ''}
    ${n.steps?.length ? `<ol>${n.steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${n.notes ? `<p class="muted">${esc(n.notes)}</p>` : ''}</section>`;
}

/* ---------- glycemic index ---------- */
function giWord(v) { return v <= 55 ? 'нисък' : v <= 69 ? 'среден' : 'висок'; }
function glClass(v, perServing) { const [lo, hi] = perServing ? [10, 19] : [5, 10]; return v <= lo ? 'gi-low' : v <= hi ? 'gi-mid' : 'gi-high'; }
function giClass(v) { return v == null ? '' : v <= 55 ? 'gi-low' : v <= 69 ? 'gi-mid' : 'gi-high'; }
function viewGI() {
  renderSidebar();
  const groups = [...new Set(S.gi.map(g => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'bg'));
  const st = viewGI.st || (viewGI.st = { q: '', group: '', sort: 'name', dir: 1, gi: '', gl: '' });
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>Гликемичен индекс</h1><span class="muted">${S.gi.length} продукта</span></div>
    <div class="legend"><span><span class="gi-badge gi-low">≤55</span> нисък</span><span><span class="gi-badge gi-mid">56–69</span> среден</span><span><span class="gi-badge gi-high">≥70</span> висок</span>
    <span>ГН (гликемичен товар) на порция: ≤10 нисък, 11–19 среден, ≥20 висок</span></div>
    <p class="muted" style="font-size:.85em">Стойностите са проверени спрямо международните таблици (Atkinson и сътр., Diabetes Care 2008 и AJCN 2021) и базата на Университета в Сидни. Поправените и добавените са отбелязани в колоната „Бележка“. ГИ варира според сорта, зрелостта и начина на приготвяне.</p>
    <div class="gi-tools"><input id="giq" type="search" placeholder="Търси продукт…" value="${esc(st.q)}">
      <select id="gis" class="gi-sort-sel"><option value="name">Подреди: по име</option><option value="gi">по ГИ (нисък → висок)</option><option value="group">по група</option></select>
      <select id="gig"><option value="">Всички групи</option>${groups.map(g => `<option ${g === st.group ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <div class="gi-filters"><span class="fgrp"><span class="muted">ГИ:</span>${['low:нисък', 'mid:среден', 'high:висок'].map(x => { const [k, t] = x.split(':'); return `<button class="fchip gi-${k}" data-f="gi" data-v="${k}">${t}</button>`; }).join('')}</span>
      <span class="fgrp"><span class="muted">ГН:</span>${['low:нисък', 'mid:среден', 'high:висок'].map(x => { const [k, t] = x.split(':'); return `<button class="fchip gi-${k}" data-f="gl" data-v="${k}">${t}</button>`; }).join('')}</span>
      <button class="fchip clear" data-f="clear">Всички</button><span class="muted" id="gicnt"></span></div>
    <div style="overflow-x:auto"><table class="gi"><thead><tr>
      <th data-s="name">Продукт</th><th data-s="gi">ГИ</th><th data-s="gl">ГН / порция</th><th data-s="carbs_serving">Въглехидрати / порция</th><th data-s="group">Група</th><th>Бележка / източник</th>
    </tr></thead><tbody></tbody></table></div>`;
  const draw = () => {
    const w = norm(st.q);
    const lvl = (v, lo, hi) => v == null ? '' : v <= lo ? 'low' : v <= hi ? 'mid' : 'high';
    const rows = S.gi.filter(g => (!st.group || g.group === st.group) && (!w || norm(g.name + ' ' + (g.alt || '')).includes(w))
        && (!st.gi || lvl(g.gi, 55, 69) === st.gi) && (!st.gl || lvl(g.gl, 10, 19) === st.gl))
      .sort((a, b) => {
        const x = a[st.sort], y = b[st.sort];
        if (typeof x === 'number' || typeof y === 'number') return ((x ?? 999) - (y ?? 999)) * st.dir;
        return String(x ?? '').localeCompare(String(y ?? ''), 'bg') * st.dir;
      });
    m.querySelector('tbody').innerHTML = rows.map(g => `<tr>
      <td><strong>${esc(g.name)}</strong>${g.alt ? `<br><span class="muted">${esc(g.alt)}</span>` : ''}</td>
      <td><span class="gi-badge ${giClass(g.gi)}">${g.gi ?? '—'}</span>${g.range ? ` <span class="muted">(${esc(g.range)})</span>` : ''}</td>
      <td>${g.gl ?? '—'}${g.serving ? ` <span class="muted">/ ${esc(g.serving)}</span>` : ''}</td>
      <td>${g.carbs_serving != null ? g.carbs_serving + ' г' : '—'}</td><td>${esc(g.group || '')}</td>
      <td class="muted">${esc(g.note || '')}${g.source ? `${g.note ? '<br>' : ''}${esc(g.source)}` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">Няма продукти с тези филтри.</td></tr>';
    m.querySelectorAll('.fchip[data-v]').forEach(b => b.classList.toggle('on', st[b.dataset.f] === b.dataset.v));
    $('#gicnt').textContent = (st.gi || st.gl || st.q || st.group) ? `${rows.length} от ${S.gi.length}` : '';
  };
  m.querySelectorAll('.fchip').forEach(b => b.onclick = () => {
    if (b.dataset.f === 'clear') { st.gi = st.gl = ''; }
    else st[b.dataset.f] = st[b.dataset.f] === b.dataset.v ? '' : b.dataset.v;
    draw();
  });
  draw();
  $('#giq').oninput = (e) => { st.q = e.target.value; draw(); };
  $('#gig').onchange = (e) => { st.group = e.target.value; draw(); };
  $('#gis').value = st.sort; $('#gis').onchange = (e) => { st.sort = e.target.value; st.dir = 1; draw(); };
  m.querySelectorAll('th[data-s]').forEach(th => th.onclick = () => {
    st.dir = st.sort === th.dataset.s ? -st.dir : 1; st.sort = th.dataset.s; draw();
  });
}

/* ---------- book builder ---------- */
function viewBook() {
  renderSidebar();
  const opts = loadJSON('recepti.bookopts', { title: 'Моите рецепти', subtitle: '', gi: false, group: true });
  const items = S.book.map(id => S.byId.get(id)).filter(Boolean);
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>Моята книга</h1><span class="muted">${items.length} рецепти</span></div>
    ${items.length ? '' : '<p class="muted">Добави рецепти с бутона <strong>+</strong> върху снимките или „+ Всички в книгата“ в категория.</p>'}
    <div class="form panel">
      <div class="row2"><label>Заглавие на книгата<input id="bt" value="${esc(opts.title)}"></label>
      <label>Подзаглавие<input id="bs" value="${esc(opts.subtitle)}" placeholder="напр. Кето десерти"></label></div>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="bg" ${opts.group ? 'checked' : ''} style="width:auto"> Подреди по категории (глави)</label>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="bnp" ${opts.compact === false ? 'checked' : ''} style="width:auto"> Всяка рецепта на нова страница (иначе кратките рецепти се събират по две на страница)</label>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="bgi" ${opts.gi ? 'checked' : ''} style="width:auto"> Добави таблицата за гликемичен индекс в края</label>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" id="mk" ${items.length ? '' : 'disabled'}>📕 Създай PDF книга</button>
        <button class="btn btn-danger" id="clr" ${items.length ? '' : 'disabled'}>Изчисти избора</button>
      </div>
      <span class="hint">Отваря се страница за печат. Избери „Запиши като PDF“ (Save as PDF) като принтер.</span>
    </div>
    <ul class="book-list" style="margin-top:16px">${items.map((r, i) => `<li data-id="${esc(r.id)}">
      ${img(r) ? `<img src="${esc(img(r))}" alt="" loading="lazy">` : '<span style="width:52px;text-align:center">' + (CATEGORY_ICON[r.category] || '🍽️') + '</span>'}
      <span class="t"><a href="#/r/${enc(r.id)}">${esc(r.title)}</a><br><span class="c">${esc(r.category)}${r.subcategory ? ' › ' + esc(r.subcategory) : ''}</span></span>
      <button class="btn btn-small" data-mv="-1" ${i ? '' : 'disabled'}>↑</button><button class="btn btn-small" data-mv="1" ${i < items.length - 1 ? '' : 'disabled'}>↓</button>
      <button class="btn btn-small btn-danger" data-rm>✕</button></li>`).join('')}</ul>`;
  const saveOpts = () => saveJSON('recepti.bookopts', { title: $('#bt').value, subtitle: $('#bs').value, gi: $('#bgi').checked, group: $('#bg').checked, compact: !$('#bnp').checked });
  ['#bt', '#bs', '#bgi', '#bg', '#bnp'].forEach(s => $(s).onchange = saveOpts);
  $('#mk').onclick = () => { saveOpts(); window.open('book.html', '_blank'); };
  $('#clr').onclick = () => { if (confirm('Да изчистя ли всички избрани рецепти?')) { S.book = []; saveJSON('recepti.book', []); updateBookCount(); viewBook(); } };
  m.querySelectorAll('.book-list li').forEach(li => {
    const id = li.dataset.id;
    li.querySelector('[data-rm]').onclick = () => { toggleBook(id); viewBook(); };
    li.querySelectorAll('[data-mv]').forEach(b => b.onclick = () => {
      const i = S.book.indexOf(id), j = i + Number(b.dataset.mv);
      [S.book[i], S.book[j]] = [S.book[j], S.book[i]]; saveJSON('recepti.book', S.book); viewBook();
    });
  });
}

/* ---------- add / edit ---------- */
const groupsToText = (groups) => (groups || []).map(g => (g.group ? `## ${g.group}\n` : '') + g.items.join('\n')).join('\n\n');
function textToGroups(text) {
  const out = []; let cur = { group: '', items: [] };
  for (let line of text.split('\n')) {
    line = line.trim(); if (!line) continue;
    if (line.startsWith('##')) { if (cur.items.length || cur.group) out.push(cur); cur = { group: line.replace(/^#+\s*/, '').replace(/:$/, ''), items: [] }; }
    else cur.items.push(line.replace(/^([-•*]|\d+[.)])\s*/, ''));
  }
  if (cur.items.length) out.push(cur);
  return out;
}
function slugify(s) {
  const map = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht', ъ: 'a', ь: 'y', ю: 'yu', я: 'ya' };
  return s.toLowerCase().split('').map(c => map[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'recepta';
}
function resizeImage(file, max = 1000, q = 0.8) {
  return new Promise((ok, fail) => {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.width, im.height));
      const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      ok(c.toDataURL('image/jpeg', q)); URL.revokeObjectURL(im.src);
    };
    im.onerror = fail; im.src = URL.createObjectURL(file);
  });
}
/* Избор на категория/подкатегория от списък, с нова стойност и преименуване на съществуваща
   (преименуването се прилага към всички рецепти при запис). */
function categoryPickers(r) {
  const st = { cat: r?.category || '', sub: r?.subcategory || '', ren: [] }; // ren: [{kind, cat, from, to}]
  const renamed = (kind, cat, v) => { for (const x of st.ren) if (x.kind === kind && x.from === v && (kind === 'cat' || x.cat === cat)) v = x.to; return v; };
  const catList = () => [...new Set([...CATEGORY_ORDER, ...S.recipes.map(x => x.category)].filter(Boolean).map(c => renamed('cat', '', c)))];
  const origCat = (c) => { for (const x of st.ren) if (x.kind === 'cat' && x.to === c) return x.from; return c; };
  const subList = (cat) => [...new Set(S.recipes.filter(x => x.category === origCat(cat) && x.subcategory)
    .map(x => renamed('sub', origCat(cat), x.subcategory)))].sort((a, b) => a.localeCompare(b, 'bg'));
  const count = (kind, cat, v) => S.recipes.filter(x => kind === 'cat' ? x.category === v : x.category === cat && x.subcategory === v).length;

  function draw(kind) {
    const el = $(kind === 'cat' ? '#pkCat' : '#pkSub');
    const cur = kind === 'cat' ? st.cat : st.sub;
    const list = kind === 'cat' ? catList() : subList(st.cat);
    if (cur && !list.includes(cur)) list.push(cur);
    const label = kind === 'cat' ? 'Категория' : 'Подкатегория';
    el.innerHTML = `<label>${label}<select>
        ${kind === 'sub' ? `<option value="" ${!cur ? 'selected' : ''}>— без подкатегория —</option>` : ''}
        ${list.map(v => `<option ${v === cur ? 'selected' : ''}>${esc(v)}</option>`).join('')}
        <option value="__new">➕ Нова ${kind === 'cat' ? 'категория' : 'подкатегория'}…</option></select></label>
      <div class="pk-row" hidden><input placeholder="Ново име"><button type="button" class="btn ok">OK</button><button type="button" class="btn no">Отказ</button></div>
      ${cur ? `<button type="button" class="linkbtn ren">✏️ Преименувай „${esc(cur)}“</button>` : ''}`;
    const sel = $('select', el), row = $('.pk-row', el), inp = $('input', row);
    let mode = '';
    const open = (m) => { mode = m; row.hidden = false; inp.value = m === 'ren' ? cur : ''; inp.placeholder = m === 'ren' ? 'Поправено име' : `Име на новата ${kind === 'cat' ? 'категория' : 'подкатегория'}`; inp.focus(); };
    sel.onchange = () => {
      if (sel.value === '__new') return open('new');
      if (kind === 'cat') { st.cat = sel.value; st.sub = ''; draw('cat'); draw('sub'); } else { st.sub = sel.value; draw('sub'); }
    };
    $('.ren', el)?.addEventListener('click', () => open('ren'));
    $('.no', row).onclick = () => draw(kind);
    inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); $('.ok', row).click(); } };
    $('.ok', row).onclick = () => {
      const v = inp.value.trim().replace(/\s+/g, ' ');
      if (!v) return;
      if (mode === 'ren' && v !== cur) {
        const from = kind === 'cat' ? origCat(cur) : cur;
        const cat = origCat(st.cat);
        const prev = st.ren.find(x => x.kind === kind && x.to === cur && (kind === 'cat' || x.cat === cat));
        if (prev) prev.to = v; else st.ren.push({ kind, cat, from, to: v });
        const n = count(kind, cat, from);
        toast(`„${cur}“ → „${v}“ в ${n} ${n === 1 ? 'рецепта' : 'рецепти'} при запис`, 4000);
      }
      if (kind === 'cat') { st.cat = v; if (mode === 'new') st.sub = ''; } else st.sub = v;
      draw('cat'); draw('sub');
    };
  }
  draw('cat'); draw('sub');
  return {
    value: () => ({ category: st.cat, subcategory: st.sub }),
    applyRenames(list) {
      for (const x of st.ren) for (const rec of list) {
        const day = new Date().toISOString().slice(0, 10);
        if (x.kind === 'cat' && rec.category === x.from) { rec.category = x.to; rec.edited = rec.edited || day; }
        if (x.kind === 'sub' && rec.category === x.cat && rec.subcategory === x.from) { rec.subcategory = x.to; rec.edited = rec.edited || day; }
      }
      // подкатегориите с преименувана категория
      for (const x of st.ren.filter(x => x.kind === 'sub')) {
        const c = st.ren.find(y => y.kind === 'cat' && y.from === x.cat);
        if (c) for (const rec of list) if (rec.category === c.to && rec.subcategory === x.from) { rec.subcategory = x.to; rec.edited = rec.edited || new Date().toISOString().slice(0, 10); }
      }
    },
    renameNote: () => st.ren.length ? ' (преименувано: ' + st.ren.map(x => `${x.from} → ${x.to}`).join(', ') + ')' : '',
  };
}

function viewEdit(id) {
  renderSidebar();
  const r = id ? S.byId.get(id) : null;
  const newImgs = [];
  const m = $('#main');
  if (!isEditor()) { m.innerHTML = editorOnly(); return; }
  m.innerHTML = `<h1>${r ? 'Редактиране' : 'Нова рецепта'}</h1>
    <form class="form" id="f">
      <label>Заглавие<input name="title" required value="${esc(r?.title)}"></label>
      <div class="row2">
        <div class="picker" id="pkCat"></div>
        <div class="picker" id="pkSub"></div>
      </div>
      <div class="row2">
        <label>Порции<input name="servings" value="${esc(r?.servings)}" placeholder="напр. 8 парчета"></label>
        <label>Време<input name="time" value="${esc(r?.time)}" placeholder="напр. 45 мин"></label>
      </div>
      <label>Етикети <span class="hint">разделени със запетая: кето, без глутен, постно, веган, без захар</span><input name="tags" value="${esc((r?.tags || []).join(', '))}"></label>
      <label>Продукти <span class="hint">по един на ред; група започва с „## “, напр. „## За крема“</span><textarea name="ingredients">${esc(groupsToText(r?.ingredients))}</textarea></label>
      <label>Приготвяне <span class="hint">по една стъпка на ред; групи с „## “</span><textarea name="steps" style="min-height:200px">${esc(groupsToText(r?.steps))}</textarea></label>
      <label>Бележки и съвети<textarea name="notes" style="min-height:80px">${esc(r?.notes)}</textarea></label>
      <details class="panel" ${r?.ninja ? 'open' : ''}><summary><strong>🥘 Вариант за Ninja Foodi</strong> <span class="hint">(по желание)</span></summary>
        <div class="form" style="margin-top:10px">
        <div class="row2"><label>Програма<input name="n_program" list="nprog" value="${esc(r?.ninja?.program)}" placeholder="Air Crisp, Pressure, Bake/Roast…">
          <datalist id="nprog"><option>Pressure</option><option>Air Crisp</option><option>Bake/Roast</option><option>Steam</option><option>Slow Cook</option><option>Sear/Sauté</option><option>Grill</option><option>Dehydrate</option><option>Pressure + Air Crisp (TenderCrisp)</option></datalist></label>
        <label>Температура<input name="n_temp" value="${esc(r?.ninja?.temp)}" placeholder="напр. 180 °C"></label></div>
        <div class="row2"><label>Време<input name="n_time" value="${esc(r?.ninja?.time)}" placeholder="напр. 25 мин"></label>
        <label>Аксесоар<input name="n_accessory" value="${esc(r?.ninja?.accessory)}" placeholder="кошница, решетка, тава…"></label></div>
        <label>Налягане / освобождаване<input name="n_pressure" value="${esc(r?.ninja?.pressure)}" placeholder="High, естествено освобождаване 10 мин"></label>
        <label>Стъпки<textarea name="n_steps" style="min-height:100px">${esc((r?.ninja?.steps || []).join('\n'))}</textarea></label>
        <label>Бележка<input name="n_notes" value="${esc(r?.ninja?.notes)}"></label>
        </div></details>
      <label>Снимки<input type="file" id="imgs" accept="image/*" multiple></label>
      <div class="preview-imgs" id="prev">${(r?.images || []).map(s => `<img src="${esc(src(s))}" alt="">`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" type="submit" id="sv">💾 Запази в GitHub</button>
        <a class="btn" href="${r ? `#/r/${enc(r.id)}` : '#/'}">Отказ</a>
        ${r ? '<button class="btn btn-danger" type="button" id="del" style="margin-left:auto">Изтрий рецептата</button>' : ''}
      </div>
      <span class="hint" id="ghhint"></span>
    </form>`;
  const cfg = GH.settings(S.config);
  if (!cfg.token) $('#ghhint').innerHTML = 'За да се записва, въведи GitHub ключ в <a href="#/settings">Настройки</a> (еднократно за това устройство).';
  const pick = categoryPickers(r);
  $('#imgs').onchange = async (e) => {
    for (const f of e.target.files) {
      let data;
      try { data = await resizeImage(f); } catch { toast(`Снимката „${f.name}“ не може да се отвори от браузъра.`, 6000); continue; }
      newImgs.push(data);
      $('#prev').insertAdjacentHTML('beforeend', `<img src="${data}" alt="">`);
    }
  };
  const persist = async (mutate, message) => {
    const cfg = GH.settings(S.config);
    const btns = m.querySelectorAll('button'); btns.forEach(b => b.disabled = true);
    try {
      toast('Записване…', 60000);
      const latest = JSON.parse(await GH.readText(cfg, 'data/recipes.json'));
      const files = [];
      const result = mutate(latest, files);
      files.unshift({ path: 'data/recipes.json', text: JSON.stringify(latest, null, 1) });
      await GH.commit(cfg, files, message);
      S.recipes = latest; indexRecipes();
      toast('Записано в GitHub ✓ Сайтът се обновява до минута.');
      return result;
    } catch (err) { toast('Грешка: ' + err.message, 8000); btns.forEach(b => b.disabled = false); throw err; }
  };
  $('#f').onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const rec = {
      ...(r || {}),
      title: fd.get('title').trim(), category: pick.value().category, subcategory: pick.value().subcategory,
      servings: fd.get('servings').trim(), time: fd.get('time').trim(),
      tags: fd.get('tags').split(',').map(s => s.trim().toLowerCase()).filter(Boolean),
      ingredients: textToGroups(fd.get('ingredients')), steps: textToGroups(fd.get('steps')), notes: fd.get('notes').trim(),
    };
    const ninja = { program: fd.get('n_program').trim(), temp: fd.get('n_temp').trim(), time: fd.get('n_time').trim(),
      accessory: fd.get('n_accessory').trim(), pressure: fd.get('n_pressure').trim(),
      steps: fd.get('n_steps').split('\n').map(x => x.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean), notes: fd.get('n_notes').trim() };
    if (ninja.program || ninja.steps.length) {
      rec.ninja = ninja;
      if (!rec.tags.includes('ninja foodi')) rec.tags.push('ninja foodi');
    } else { delete rec.ninja; rec.tags = rec.tags.filter(t => t !== 'ninja foodi'); }
    delete rec._search;
    if (!rec.category) { toast('Избери или въведи категория'); return; }
    const uploaded = [];
    try {
      const savedId = await persist((list, files) => {
        if (!r) {
          let base = slugify(rec.title), sid = base, n = 2;
          while (list.some(x => x.id === sid)) sid = `${base}-${n++}`;
          rec.id = sid; rec.added = new Date().toISOString().slice(0, 10); rec.source = rec.source || 'Добавена в приложението';
        } else rec.edited = new Date().toISOString().slice(0, 10);
        delete rec.nutrition; // старите стойности не важат след промяна на продуктите
        rec.images = [...(rec.images || [])];
        newImgs.forEach((d, i) => {
          const p = `images/added/${rec.id}-${Date.now().toString(36)}-${i}.jpg`;
          files.push({ path: p, base64: d.split(',')[1] }); rec.images.push(p); uploaded.push([p, d]);
        });
        const i = list.findIndex(x => x.id === rec.id);
        if (i >= 0) list[i] = rec; else list.push(rec);
        pick.applyRenames(list);
        return rec.id;
      }, `${r ? 'Редакция' : 'Нова рецепта'}: ${rec.title}${pick.renameNote()}`);
      uploaded.forEach(([p, d]) => pendingImgs.set(p, d));
      location.hash = `#/r/${enc(savedId)}`;
    } catch {}
  };
  $('#del')?.addEventListener('click', async () => {
    if (!confirm(`Да изтрия ли „${r.title}“? (Остава в историята на GitHub)`)) return;
    try {
      await persist((list) => { const i = list.findIndex(x => x.id === r.id); if (i >= 0) list.splice(i, 1); }, `Изтрита рецепта: ${r.title}`);
      S.book = S.book.filter(x => x !== r.id); saveJSON('recepti.book', S.book); updateBookCount();
      location.hash = '#/';
    } catch {}
  });
}

/* ---------- магазини ---------- */
function viewShops(focus) {
  renderSidebar();
  const m = $('#main');
  const ed = isEditor();
  m.innerHTML = `<div class="list-head"><h1>Къде да купя</h1><span class="muted">${S.products.length} продукта</span></div>
    <p class="muted">Продукти за кето и безглутенови рецепти и магазините, в които се продават.</p>
    <div class="gi-tools"><input id="shq" type="search" placeholder="Търси продукт или магазин…" value="${esc(focus || '')}">
      ${ed ? '<button class="btn btn-primary" id="shAdd">+ Нов продукт</button>' : ''}</div>
    <div id="shForm"></div>
    <div id="shl" class="shops"></div>`;
  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };
  const draw = () => {
    const q = norm($('#shq').value.trim());
    const list = S.products.filter(p => !q || norm(p.name + ' ' + p.links.map(l => l.shop).join(' ')).includes(q));
    $('#shl').innerHTML = list.length ? list.map(p => `<div class="shop-item">
        <strong>${esc(p.name)}</strong>${ed ? ` <button class="linkbtn" data-ed="${esc(p.name)}" title="Редактирай">✏️</button>` : ''}
        <div class="shop-links">${p.links.map(l => `<a class="tag" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.shop || host(l.url))} ↗</a>`).join('')}</div>
      </div>`).join('') : '<p class="muted">Няма такъв продукт в списъка.</p>';
    $('#shl').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => openForm(S.products.find(p => p.name === b.dataset.ed)));
  };
  const linkRow = (l = {}) => `<div class="row2 sh-link"><input class="sh-url" type="url" placeholder="https://… линк към продукта" value="${esc(l.url)}">
      <div style="display:flex;gap:6px"><input class="sh-shop" placeholder="магазин (по желание)" value="${esc(l.shop)}"><button type="button" class="btn sh-rm" title="Махни линка">✕</button></div></div>`;
  const openForm = (p) => {
    const f = $('#shForm');
    f.innerHTML = `<form class="form panel" id="shf"><h3 style="margin:0">${p ? 'Редактиране на продукт' : 'Нов продукт'}</h3>
      <label>Име на продукта<input name="name" required value="${esc(p?.name)}" placeholder="напр. Бадемово брашно"></label>
      <div class="hint">Линкове към магазини. Ако не попълниш името на магазина, взима се от адреса.</div>
      <div id="shLinks">${(p?.links?.length ? p.links : [{}]).map(linkRow).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="shMore">+ Още линк</button>
        <button class="btn btn-primary" id="shSave">💾 Запази в GitHub</button><button type="button" class="btn" id="shCancel">Отказ</button>
        ${p ? '<button type="button" class="btn btn-danger" id="shDel" style="margin-left:auto">Изтрий продукта</button>' : ''}</div></form>`;
    f.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const bindRm = () => f.querySelectorAll('.sh-rm').forEach(b => b.onclick = () => b.closest('.sh-link').remove());
    bindRm();
    $('#shMore').onclick = () => { $('#shLinks').insertAdjacentHTML('beforeend', linkRow()); bindRm(); };
    $('#shCancel').onclick = () => { f.innerHTML = ''; };
    const save = async (mutate, msg) => {
      f.querySelectorAll('button').forEach(b => b.disabled = true);
      try {
        const cfg = GH.settings(S.config);
        toast('Записване…', 60000);
        const latest = JSON.parse(await GH.readText(cfg, 'data/products.json'));
        mutate(latest);
        latest.sort((x, y) => x.name.localeCompare(y.name, 'bg'));
        await GH.commit(cfg, [{ path: 'data/products.json', text: JSON.stringify(latest, null, 1) + '\n' }], msg);
        S.products = latest; indexProducts();
        toast('Записано в GitHub ✓ Сайтът се обновява до минута.');
        f.innerHTML = ''; draw();
      } catch (err) { toast('Грешка: ' + err.message, 8000); f.querySelectorAll('button').forEach(b => b.disabled = false); }
    };
    $('#shf').onsubmit = (e) => {
      e.preventDefault();
      const name = e.target.name.value.replace(/\s+/g, ' ').trim();
      const links = [...f.querySelectorAll('.sh-link')].map(r => {
        const url = r.querySelector('.sh-url').value.trim();
        return { shop: r.querySelector('.sh-shop').value.trim() || host(url), url };
      }).filter(l => l.url);
      if (!name) return;
      if (!p && S.products.some(x => norm(x.name) === norm(name))) { toast('Вече има продукт с това име'); return; }
      save(list => {
        const i = p ? list.findIndex(x => x.name.replace(/\s+/g, ' ').trim() === p.name) : -1;
        const rec = { name, links };
        if (i >= 0) list[i] = rec; else list.push(rec);
      }, `${p ? 'Редакция' : 'Нов продукт'} в „Къде да купя“: ${name}`);
    };
    $('#shDel')?.addEventListener('click', () => {
      if (!confirm(`Да изтрия ли „${p.name}“ от списъка?`)) return;
      save(list => { const i = list.findIndex(x => x.name.replace(/\s+/g, ' ').trim() === p.name); if (i >= 0) list.splice(i, 1); }, `Изтрит продукт от „Къде да купя“: ${p.name}`);
    });
  };
  if (ed) $('#shAdd').onclick = () => openForm(null);
  $('#shq').oninput = draw; draw();
}

/* ---------- settings ---------- */
function viewSettings() {
  renderSidebar();
  const cfg = GH.settings(S.config);
  $('#main').innerHTML = `<h1>Настройки</h1>
    ${typeof installHTML === 'function' ? installHTML() : ''}
    <details class="panel" ${cfg.token ? 'open' : ''}><summary><strong>🔒 Режим редактор</strong> <span class="hint">само за собственика</span></summary>
    <form class="form" id="sf" style="margin-top:10px">
      <p style="margin:0">Който отвори сайта, може само да чете, да си прави списъци и любими. Промените се записват директно в GitHub, затова за тях е нужен личен ключ (token) с права за запис. Той се пази само в този браузър. Без ключ бутоните за редакция са скрити и запис е невъзможен.</p>
      <ol class="hint" style="margin:0;padding-left:1.2em;line-height:1.6">
        <li>Отвори <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">github.com → Fine-grained token</a>.</li>
        <li>Repository access: <em>Only select repositories</em> → избери хранилището с рецептите.</li>
        <li>Permissions → Repository → <em>Contents: Read and write</em>. Expiration: по избор (напр. 1 година).</li>
        <li>Копирай ключа и го постави тук.</li>
      </ol>
      <div class="row2"><label>Собственик (owner)<input name="owner" value="${esc(cfg.owner)}"></label>
      <label>Хранилище (repo)<input name="repo" value="${esc(cfg.repo)}"></label></div>
      <div class="row2"><label>Клон (branch)<input name="branch" value="${esc(cfg.branch)}"></label>
      <label>GitHub ключ<input name="token" type="password" value="${esc(cfg.token)}" placeholder="github_pat_…"></label></div>
      <div style="display:flex;gap:8px"><button class="btn btn-primary">Запази</button><button class="btn" type="button" id="tst">Провери връзката</button>${cfg.token ? '<button class="btn btn-danger" type="button" id="out" style="margin-left:auto">Изход (махни ключа)</button>' : ''}</div>
    </form></details>`;
  const read = () => Object.fromEntries(new FormData($('#sf')));
  $('#sf').onsubmit = (e) => { e.preventDefault(); GH.save(read()); setEditorMode(); toast(isEditor() ? 'Запазено. Режим редактор е включен.' : 'Запазено'); viewSettings(); };
  $('#out')?.addEventListener('click', () => { GH.save({ ...read(), token: '' }); setEditorMode(); toast('Ключът е премахнат от това устройство'); viewSettings(); });
  $('#tst').onclick = async () => {
    try { const r = await GH.test(read()); toast(r.permissions?.push ? 'Връзката работи, имаш права за запис ✓' : 'Свързано, но без права за запис'); }
    catch (err) { toast('Грешка: ' + err.message, 6000); }
  };
}

/* ---------- router ---------- */
function render() {
  S.favOnly = false;
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [a, b, c] = h.split('/');
  if (a === 'r') return viewRecipe(b);
  if (a === 'gi') return viewGI();
  if (a === 'shops') return viewShops(b);
  if (a === 'book') return viewBook();
  if (a === 'list') return viewShopList();
  if (a === 'fav') { S.favOnly = true; return viewList(); }
  if (a === 'add') return viewEdit();
  if (a === 'edit') return viewEdit(b);
  if (a === 'settings') return viewSettings();
  if (a === 'c') return viewList(b, c);
  return viewList();
}
init();
