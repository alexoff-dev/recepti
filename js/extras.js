/* Пазарски списък, режим „Готвя“ с таймери и офлайн работа (PWA).
   Зарежда се след app.js и products.js и ползва техните помощни функции ($, esc, S, scaleLine, toast...). */

/* ---------- пазарски списък ---------- */
const LIST_KEY = 'recepti.list';      // [{id, f}]
const LIST_CHK = 'recepti.list.chk';  // {ключ: true}
const LIST_OWN = 'recepti.list.own';  // [{n, q, u}] ръчно добавени (в старите списъци: само текст)
const LIST_PROD = 'recepti.products'; // [{n, q, u, c, t}] запомнени продукти: последно количество, брой ползвания, време
const LIST_HID = 'recepti.list.hid';  // {id на рецепта: [ключове на махнатите ѝ продукти]}
const LIST_QTY = 'recepti.list.qty';  // {ключ: {q, u, ids}} променено количество вместо сбора от рецептите ids
const LIST_FOLD = 'recepti.list.fold'; // {група: true} сгънати групи
S.list = loadJSON(LIST_KEY, []);

function inList(id) { return S.list.some(x => x.id === id); }
/* sw: избраният подсладител ('x' или 'e', js/sweetener.js); без него остава предишният избор */
function addToList(id, f = 1, sw) {
  const e = S.list.find(x => x.id === id);
  if (e) {
    if (sw === undefined) sw = e.sw || null;
    if (e.f !== f || (e.sw || null) !== sw) dropQty(o => o.ids.includes(id));
    e.f = f; e.sw = sw;
  }
  else { // продукт, който вече е отметнат като взет, пак трябва да се купи за новата рецепта
    const chk = loadJSON(LIST_CHK, {});
    for (const it of recipeItems([{ id, f, sw }])) delete chk[it.key];
    saveJSON(LIST_CHK, chk);
    S.list.push({ id, f, sw });
  }
  saveJSON(LIST_KEY, S.list); updateListCount();
}
/* при смяна на порциите или махане на рецепта промененото количество вече не важи */
function dropQty(match) {
  const all = loadJSON(LIST_QTY, {});
  for (const k of Object.keys(all)) if (match(all[k], k)) delete all[k];
  saveJSON(LIST_QTY, all);
}
function removeFromList(id) {
  dropQty(o => o.ids.includes(id));
  const hid = loadJSON(LIST_HID, {}); delete hid[id]; saveJSON(LIST_HID, hid);
  S.list = S.list.filter(x => x.id !== id); saveJSON(LIST_KEY, S.list); updateListCount(); }
function updateListCount() { const el = $('#listCount'); if (el) el.textContent = S.list.length; }

/* части, които заместват друга („вариант 2“, „Или вместо терияки“): купува се само за основната */
const ALT_GROUP = /\(вариант(?: [2-9])?\)|^вариант [2-9](?!\d)|^или вместо /i;
/* „За блата“ → „за блата“, „Крем“ → „крем“ */
const partName = g => (/^[А-Я][а-я]/.test(g) ? g[0].toLowerCase() + g.slice(1) : g).replace(/\s*\(.*\)$/, '');
/* продуктите от рецептите, събрани по ключ; parts: за коя част от рецептата е продуктът */
function recipeItems(list) {
  const items = new Map(), hid = loadJSON(LIST_HID, {});
  for (const { id, f, sw } of list) {
    const r = S.byId.get(id); if (!r) continue;
    const juice = {}, zest = {}; // сокът и кората в една рецепта са от едни и същи плодове
    for (const g of r.ingredients || []) for (const line of ALT_GROUP.test(g.group || '') ? [] : g.items) {
      if (/^\s*$/.test(line) || line.trim().endsWith(':')) continue;
      for (const p of parseIngredients((sw && swapLine(line, sw)?.text) || line, f || 1)) {
        if (hid[id]?.includes(p.key)) continue;
        const it = items.get(p.key) || { name: p.name, key: p.key, amounts: {}, loose: [], from: new Set(), parts: new Map(), ids: new Set(), own: [] };
        if (p.name.length < it.name.length) it.name = p.name;
        if (p.part) { const t = p.part === 'кора' ? zest : juice; t[p.key] = (t[p.key] || 0) + p.qty; }
        else if (p.qty > 0) addAmount(it.amounts, p.qty, p.unit);
        else it.loose.push(p.raw);
        it.from.add(r.title); it.ids.add(id);
        if (g.group) it.parts.set(r.title, (it.parts.get(r.title) || new Set()).add(partName(g.group)));
        items.set(p.key, it);
      }
    }
    for (const k of new Set([...Object.keys(juice), ...Object.keys(zest)])) addAmount(items.get(k).amounts, Math.max(juice[k] || 0, zest[k] || 0), 'бр.');
  }
  return [...items.values()];
}
function addOwnAmount(amounts, o, key) {
  if (o.q > 0) { const [unit, k] = UNIT_BASE[o.u] || [plainUnit(o.u, key), 1]; addAmount(amounts, o.q * k, unit); }
}
/* целият списък: рецептите и ръчно добавените заедно. it.own = [{n, q, u, i}], i е мястото в LIST_OWN */
function buildList() {
  const items = new Map(recipeItems(S.list).map(it => [it.key, { ...it, recipe: { ...it.amounts } }]));
  for (const [key, o] of Object.entries(loadJSON(LIST_QTY, {}))) {
    const it = items.get(key); if (!it) continue;
    // рецепта, добавена след промяната, се прибавя към промененото количество
    const later = S.list.filter(x => !o.ids.includes(x.id));
    const extra = later.length ? recipeItems(later).find(x => x.key === key)?.amounts : null;
    it.original = it.recipe; it.recipe = { ...extra };
    addOwnAmount(it.recipe, o, key);
    it.amounts = { ...it.recipe };
  }
  loadOwn().forEach((o, i) => {
    const key = prodKey(o.n);
    const it = items.get(key) || { key, amounts: {}, recipe: {}, loose: [], from: new Set(), ids: new Set(), own: [] };
    if (!it.own.length) it.name = o.n;
    it.own.push({ ...o, i });
    addOwnAmount(it.amounts, o, key);
    items.set(key, it);
  });
  return [...items.values()].map(it => ({ ...it, aisle: groupOf(it.name) }));
}
/* маха продукта: ръчно добавеното и за рецептите, които са в списъка сега; нова рецепта със същия продукт пак го добавя */
function hideItem(it) {
  const hid = loadJSON(LIST_HID, {}), chk = loadJSON(LIST_CHK, {});
  for (const id of it.ids) hid[id] = [...(hid[id] || []), it.key];
  delete chk[it.key]; dropQty((o, k) => k === it.key);
  saveJSON(LIST_OWN, loadOwn().filter(o => prodKey(o.n) !== it.key));
  saveJSON(LIST_HID, hid); saveJSON(LIST_CHK, chk);
}
/* отметките на ръчно добавените бяха по име („own:Мляко“), сега са по продукт */
{
  const chk = loadJSON(LIST_CHK, {});
  for (const k of Object.keys(chk)) if (k.startsWith('own:')) { delete chk[k]; chk[prodKey(k.slice(4))] = true; saveJSON(LIST_CHK, chk); }
}

/* ръчно добавени и запомнени продукти */
const OWN_UNITS = ['бр.', 'кг', 'г', 'л', 'мл', 'пакет', 'кутия', 'консерва', 'бутилка', 'буркан', 'връзка', 'глава', 'ролка'];
const LIST_GRP = 'recepti.list.groups';    // {ключ: група}, избрани от потребителя вместо автоматичната
const PROD_FOLD = 'recepti.products.fold'; // true: „Моите продукти“ е сгънато
const PROD_TOP = 12;
let prodAll = false, prodEdit = false;
let prodSearch = false; // true само докато се пише в полето; избран продукт или „Готово“ връщат целия списък

const sameName = (a, b) => norm(a).trim() === norm(b).trim();
function loadOwn() { return loadJSON(LIST_OWN, []).map(o => typeof o === 'string' ? { n: o, q: null, u: '' } : o); }
function loadProducts() {
  let ps = loadJSON(LIST_PROD, null);
  if (!ps) saveJSON(LIST_PROD, ps = loadOwn().map(o => ({ ...o, c: 1, t: 0 }))); // първи път: от вече добавените
  return ps;
}
function ownAmount(o) { return o.q > 0 ? String(o.q).replace('.', ',') + ' ' + (o.q === 1 ? o.u : UNIT_PLURAL[o.u] || o.u) : ''; }
function unitOptions(sel) { return (!sel || OWN_UNITS.includes(sel) ? OWN_UNITS : [sel, ...OWN_UNITS]).map(u => `<option ${u === (sel || 'бр.') ? 'selected' : ''}>${u}</option>`).join(''); }
/* избраната група важи за продукта навсякъде, и когато идва от рецепта */
function groupOf(name) {
  const g = loadJSON(LIST_GRP, {})[prodKey(name)], auto = aisleFor(name);
  if (!g || AISLE_ORDER.includes(g)) return g || auto;
  return auto === 'Други' ? 'Зърнени и бобови' : auto; // запазен избор от старата обща група „Зърнени, бобови и тестени“
}
function setGroup(name, g) {
  const all = loadJSON(LIST_GRP, {}), k = prodKey(name);
  if (g === aisleFor(name)) delete all[k]; else all[k] = g;
  saveJSON(LIST_GRP, all);
}
function groupOptions(sel) { return AISLE_ORDER.map(a => `<option ${a === sel ? 'selected' : ''}>${a}</option>`).join(''); }
/* следваща стойност за бутоните − и + */
function stepQty(q, unit, dir) {
  const st = unit === 'г' || unit === 'мл' ? ((q || 0) + dir > 100 ? 100 : 50) : unit === 'кг' || unit === 'л' ? 0.5 : 1;
  const v = Math.round(((q || 0) + dir * st) * 1000) / 1000;
  return v > 0 ? v : null;
}
/* празно → null, неразбираемо → NaN */
function readQty(v) {
  v = v.trim().replace(',', '.'); if (!v) return null;
  const n = /^\d*\.?\d+$|^\d+\.$|^(\d+ )?\d+\/\d+$/.test(v) ? Math.round(parseNum(v) * 1000) / 1000 : NaN;
  return n > 0 ? n : NaN;
}
function sumAmounts(a, b) {
  if (a.u === b.u) return { q: Math.round((a.q + b.q) * 1000) / 1000, u: a.u };
  const x = UNIT_BASE[a.u], y = UNIT_BASE[b.u];
  if (!x || !y || x[0] !== y[0]) return null;
  const v = a.q * x[1] + b.q * y[1];
  return v >= 1000 ? { q: Math.round(v) / 1000, u: x[0] === 'г' ? 'кг' : 'л' } : { q: v, u: x[0] };
}
function rememberProduct(n, q, u, used) {
  const ps = loadProducts();
  let p = ps.find(x => sameName(x.n, n));
  if (!p) ps.push(p = { n, q: null, u: '', c: 0, t: 0 });
  if (used) { p.c++; p.t = Date.now(); }
  if (q || !used) p.q = q;
  if (u) p.u = u;
  saveJSON(LIST_PROD, ps);
}
function addOwn(n, q, u) {
  rememberProduct(n, q, q ? u : '', true);
  const key = prodKey(n), had = buildList().find(i => i.key === key);
  if (had && loadJSON(LIST_CHK, {})[key]) hideItem(had); // вече взет: започва отначало само с новото
  const own = loadOwn(), mine = own.filter(o => prodKey(o.n) === key);
  const same = q && mine.find(o => !o.q || sumAmounts(o, { q, u }));
  if (same) Object.assign(same, same.q ? sumAmounts(same, { q, u }) : { q, u });
  else if (q || !mine.length) own.push({ n, q, u: q ? u : '' });
  saveJSON(LIST_OWN, own);
  const now = buildList().find(i => i.key === key), am = amountsStr(now.amounts);
  toast(!had ? `Добавено: ${now.name}${am ? ' – ' + am : ''}` : q ? `${now.name}: общо ${am}` : `${now.name} вече е в списъка`);
}
/* попълва формата, без да записва: количеството и групата могат да се сменят преди „Добави“ */
function pickProduct(p) {
  $('#ownIn').value = p.n; $('#ownQty').value = p.q ? String(p.q).replace('.', ',') : '';
  $('#ownUnit').value = p.u || 'бр.'; $('#ownGrp').value = groupOf(p.n);
  prodSearch = false; renderProducts();
}
function renderProducts() {
  const box = $('#ownProds'), q = prodSearch ? norm($('#ownIn').value).trim() : '', onKeys = new Set(loadOwn().map(o => prodKey(o.n)));
  const all = loadProducts().sort((a, b) => b.c - a.c || b.t - a.t || a.n.localeCompare(b.n, 'bg'));
  if (!all.length) prodEdit = false;
  const fold = !q && loadJSON(PROD_FOLD, false); // при търсене резултатите се виждат винаги
  const found = q ? all.filter(p => norm(p.n).includes(q)) : all;
  const show = q || prodAll || prodEdit ? found : found.slice(0, PROD_TOP);
  box.hidden = !all.length;
  box.innerHTML = `<div class="op-head"><button type="button" class="op-fold" data-fold aria-expanded="${!fold}">${fold ? '▸' : '▾'} ${q ? `Намерени продукти (${found.length})` : `Моите продукти (${all.length})`}</button>
      ${!q && !fold && !prodEdit && all.length > PROD_TOP ? `<button type="button" class="op-link" data-all>${prodAll ? 'Покажи по-малко' : 'Покажи всички'}</button>` : ''}
      ${fold ? '' : `<button type="button" class="op-link" data-edit>${prodEdit ? 'Готово' : 'Редактирай'}</button>`}</div>
    <div class="op-chips" ${fold ? 'hidden' : ''}>${show.map(p => {
      const on = !prodEdit && onKeys.has(prodKey(p.n)), am = ownAmount(p);
      return `<button type="button" class="op-chip${on ? ' on' : ''}" data-p="${esc(p.n)}" ${prodEdit ? `aria-label="Забрави ${esc(p.n)}"` : `title="${on ? 'Вече е в списъка' : 'Избери'}"`}>${prodEdit ? '✕ ' : on ? '✓ ' : ''}${esc(p.n)}${am && !prodEdit ? ` <small>${esc(am)}</small>` : ''}</button>`;
    }).join('')}</div>`;
  const all_ = box.querySelector('[data-all]');
  if (all_) all_.onclick = () => { prodAll = !prodAll; renderProducts(); };
  const foldBtn = box.querySelector('[data-fold]'), editBtn = box.querySelector('[data-edit]');
  foldBtn.onclick = () => { prodEdit = prodSearch = false; saveJSON(PROD_FOLD, !fold); renderProducts(); box.querySelector('[data-fold]').focus(); };
  if (editBtn) editBtn.onclick = () => { prodEdit = !prodEdit; if (!prodEdit) prodSearch = false; renderProducts(); };
  box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    const p = all.find(x => x.n === b.dataset.p);
    if (prodEdit) { saveJSON(LIST_PROD, all.filter(x => x !== p)); return renderProducts(); }
    pickProduct(p);
  });
}
/* отваря полета за количество, единица и група на мястото на бутона */
function editAmount(btn, name, { q, u }, save) {
  const f = document.createElement('form');
  f.className = 'own-edit';
  f.innerHTML = `<input inputmode="decimal" autocomplete="off" placeholder="Кол." aria-label="Количество" value="${q ? String(q).replace('.', ',') : ''}">
    <select aria-label="Мерна единица">${unitOptions(u)}</select><select aria-label="Група">${groupOptions(groupOf(name))}</select><button class="btn btn-small btn-primary">Запази</button>`;
  btn.replaceWith(f);
  const inp = f.querySelector('input'); inp.focus(); inp.select();
  f.onsubmit = e => {
    e.preventDefault();
    const nq = readQty(inp.value), [nu, g] = [...f.querySelectorAll('select')].map(x => x.value);
    if (Number.isNaN(nq)) return toast('Провери количеството');
    if (nq !== (q || null) || (nq && nu !== u)) save(nq, nu);
    setGroup(name, g);
    redrawList();
  };
}
function editOwnAmount(btn) {
  const i = +btn.dataset.am, o = loadOwn()[i], n = o.n, last = loadProducts().find(p => sameName(p.n, n));
  editAmount(btn, n, { q: o.q, u: o.u || last?.u || 'бр.' }, (q, u) => {
    saveJSON(LIST_OWN, loadOwn().map((x, j) => j === i ? { n, q, u: q ? u : '' } : x));
    rememberProduct(n, q, u, false);
  });
}
/* количеството от рецептите; празно поле връща сметнатото по рецепта */
function editRecipeAmount(btn, it) {
  let [u, q] = Object.entries(it.recipe).find(([, v]) => v > 0) || ['бр.', null];
  if ((u === 'г' || u === 'мл') && q >= 1000) { q /= 1000; u = u === 'г' ? 'кг' : 'л'; }
  if (q) q = Math.round(q * 100) / 100;
  editAmount(btn, it.name, { q, u }, (nq, nu) => {
    const all = loadJSON(LIST_QTY, {});
    if (nq) all[it.key] = { q: nq, u: nu, ids: [...it.ids] }; else delete all[it.key];
    saveJSON(LIST_QTY, all);
  });
}
function listText(items) {
  return [...groupByAisle(items)].map(([a, its]) => `${a}:\n` + its.map(i => { const am = amountsStr(i.amounts); return `☐ ${i.name}${am ? ' – ' + am : ''}`; }).join('\n')).join('\n\n');
}
function groupByAisle(items) {
  const m = new Map(AISLE_ORDER.map(a => [a, []]));
  items.sort((a, b) => a.name.localeCompare(b.name, 'bg')).forEach(i => m.get(i.aisle).push(i));
  return [...m].filter(([, v]) => v.length);
}

const PEN = '<svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" d="M4 20l1-5L16 4l4 4L9 19z"/></svg>';
const ownBtn = o => `<button class="own-am${o.q ? ' am' : ''}" data-am="${o.i}" title="Промени количеството и групата">${o.q ? esc(ownAmount(o)) : '+ кол.'}${PEN}</button>`;
const recBtn = (i, am) => `<button class="own-am${am ? ' am' : ''}" data-ram="${esc(i.key)}" title="Промени количеството и групата">${esc(am) || '+ кол.'}${PEN}</button>`;
function itemHTML(i, done) {
  const total = amountsStr(i.amounts), rec = amountsStr(i.recipe), byRecipe = i.ids.size > 0, both = byRecipe && i.own.length > 0;
  const single = !both && (byRecipe || i.own.length === 1); // едно количество: сменя се направо на реда
  const loose = [...new Set(i.loose)].filter(l => !sameName(l, i.name));
  const partsOf = t => [...(i.parts?.get(t) || [])].join(', ');
  const titles = esc([...i.from].map(t => t + (partsOf(t) ? ` (${partsOf(t)})` : '')).join(', '));
  const parts = i.from.size === 1 ? partsOf([...i.from][0]) : '';
  return `<li class="${done ? 'done' : ''}">
    <label><input type="checkbox" data-k="${esc(i.key)}" ${done ? 'checked' : ''}><span class="nm">${esc(i.name)}</span></label>${single ? '' : `<span class="am">${esc(total)}</span>`}${single ? (byRecipe ? recBtn(i, rec) : ownBtn(i.own[0])) : ''}
    <button class="btn btn-small" data-hide="${esc(i.key)}" aria-label="Премахни ${esc(i.name)}">✕</button>
    ${!total && loose.length ? `<div class="from">${esc(loose.slice(0, 2).join('; '))}</div>` : ''}
    ${both ? `<div class="from">за ${titles}: ${recBtn(i, rec)}</div>` : i.from.size > 1 ? `<div class="from">за ${titles}</div>` : parts ? `<div class="from">${esc(parts)}</div>` : ''}
    ${i.original ? `<div class="from">${amountsStr(i.original) ? `по рецепта: ${esc(amountsStr(i.original))}` : 'без количество в рецептата'} <button class="op-link" data-orig="${esc(i.key)}">↩︎ Върни</button></div>` : ''}
    ${!single && i.own.length ? `<div class="from">ръчно: ${i.own.map(ownBtn).join(' + ')}</div>` : ''}</li>`;
}

/* задържа страницата на място, докато клавиатурата на телефона се скрива; докосване от потребителя го прекъсва */
let pinStop = null;
function pinScroll(y, ms = 700) {
  if (pinStop) pinStop();
  const end = performance.now() + ms, evs = ['touchstart', 'wheel', 'hashchange'];
  let on = true;
  const stop = pinStop = () => { on = false; pinStop = null; evs.forEach(e => window.removeEventListener(e, stop)); };
  evs.forEach(e => window.addEventListener(e, stop, { passive: true }));
  const tick = () => {
    if (!on) return;
    if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
    if (performance.now() < end) requestAnimationFrame(tick); else stop();
  };
  tick();
}
/* прерисува списъка след промяна. Полето се освобождава преди това: iPhone превърта страницата,
   ако поле с отворена клавиатура изчезне. toForm: полето за добавяне да остане на екрана */
function redrawList(toForm = false) {
  const y = window.scrollY;
  if ($('#main').contains(document.activeElement)) document.activeElement.blur();
  viewShopList();
  window.scrollTo(0, y);
  let to = y;
  if (toForm) {
    const top = $('#ownForm').getBoundingClientRect().top, bar = $('.topbar').getBoundingClientRect().height;
    if (top < bar || top > window.innerHeight * 0.7) to = Math.max(0, window.scrollY + top - bar - 12);
  }
  pinScroll(to);
}

const groupCount = (n, done) => done ? `${done} от ${n} взети` : String(n);

function viewShopList() {
  renderSidebar();
  const chk = loadJSON(LIST_CHK, {}), items = buildList(), folded = loadJSON(LIST_FOLD, {});
  const hidden = new Set(Object.values(loadJSON(LIST_HID, {})).flat()).size;
  const done = items.filter(i => chk[i.key]).length;
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>Пазарски списък</h1><span class="muted">${items.length} ${items.length === 1 ? 'продукт' : 'продукта'}${done ? ` · ${done} взети` : ''}</span></div>
    ${S.list.length ? '' : '<p class="muted">Добави рецепти с бутона „🛒 В списъка“ в рецептата. Количествата се смятат по избрания брой порции.</p>'}
    ${S.list.length ? `<div class="panel shop-recipes">${S.list.map(({ id, f, sw }) => { const r = S.byId.get(id); return r ? `<div class="sr" data-id="${esc(id)}">
      <a href="#/r/${enc(id)}">${esc(r.title)}${sw ? ` <small class="swapped">с ${SWEET[sw].name}</small>` : ''}</a>
      <span class="sr-f"><button class="btn btn-small" data-d="-">−</button><input type="number" min="0.25" step="0.25" value="${f}" inputmode="decimal" aria-label="Множител">×<button class="btn btn-small" data-d="+">+</button></span>
      <button class="btn btn-small btn-danger" data-rm aria-label="Премахни">✕</button></div>` : ''; }).join('')}</div>` : ''}
    <form id="ownForm" class="own-add"><input id="ownIn" placeholder="Търси или добави продукт" aria-label="Продукт" autocomplete="off" enterkeyhint="next">
      <span class="own-q"><button type="button" class="btn" data-q="-1" aria-label="По-малко">−</button><input id="ownQty" inputmode="decimal" placeholder="Кол." aria-label="Количество" autocomplete="off" enterkeyhint="done"><button type="button" class="btn" data-q="1" aria-label="Повече">+</button></span>
      <select id="ownUnit" aria-label="Мерна единица">${unitOptions()}</select>
      <select id="ownGrp" aria-label="Група">${groupOptions('Други')}</select>
      <button class="btn btn-primary">Добави</button></form>
    <div id="ownProds" class="own-prods"></div>
    ${items.length || S.list.length ? `<div class="shop-actions">
      <button class="op-link" id="shareList" ${items.length ? '' : 'disabled'}>📤 Сподели</button>
      <button class="op-link" id="unchk" ${done ? '' : 'disabled'}>Махни отметките</button>
      <button class="op-link op-danger" id="clrList">Изчисти</button>
    </div>` : ''}
    <div class="shop-list">
      ${groupByAisle(items).map(([a, its]) => `<section><h3><button type="button" class="grp" data-grp="${esc(a)}" aria-expanded="${!folded[a]}"><span class="g-name">${esc(a)}</span><span class="g-n">${groupCount(its.length, its.filter(i => chk[i.key]).length)}</span></button></h3><ul ${folded[a] ? 'hidden' : ''}>${its.map(i => itemHTML(i, chk[i.key])).join('')}</ul></section>`).join('')}
    </div>
    ${hidden ? `<button class="op-link" id="unhide">↩︎ Върни махнатите продукти (${hidden})</button>` : ''}
    <p class="hint">Докосни количеството, за да го промениш. Еднаквите продукти от рецептите и ръчно добавените са събрани заедно; когато мерните единици са различни (напр. г и с.л.), се показват отделно.</p>`;
  m.querySelectorAll('.sr').forEach(row => {
    const id = row.dataset.id, inp = row.querySelector('input');
    const set = v => { addToList(id, Math.max(0.25, Math.round(v * 4) / 4)); redrawList(); };
    row.querySelector('[data-rm]').onclick = () => { removeFromList(id); redrawList(); };
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => set(parseFloat(inp.value) + (b.dataset.d === '+' ? 0.5 : -0.5)));
    inp.onchange = () => { const v = parseFloat(String(inp.value).replace(',', '.')); if (v > 0) set(v); };
  });
  m.querySelectorAll('.shop-list input[type=checkbox]').forEach(c => c.onchange = () => {
    const k = loadJSON(LIST_CHK, {}); if (c.checked) k[c.dataset.k] = true; else delete k[c.dataset.k];
    saveJSON(LIST_CHK, k); c.closest('li').classList.toggle('done', c.checked);
    const sec = c.closest('section'), all = sec.querySelectorAll('li');
    sec.querySelector('.g-n').textContent = groupCount(all.length, sec.querySelectorAll('li.done').length);
  });
  m.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => {
    const all = loadJSON(LIST_FOLD, {}), g = b.dataset.grp, ul = b.closest('section').querySelector('ul');
    if (all[g]) delete all[g]; else all[g] = true;
    saveJSON(LIST_FOLD, all); ul.hidden = !!all[g]; b.setAttribute('aria-expanded', !all[g]);
  });
  m.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => { hideItem(items.find(i => i.key === b.dataset.hide)); redrawList(); });
  if (hidden) $('#unhide').onclick = () => { saveJSON(LIST_HID, {}); redrawList(); };
  m.querySelectorAll('[data-am]').forEach(b => b.onclick = () => editOwnAmount(b));
  m.querySelectorAll('[data-ram]').forEach(b => b.onclick = () => editRecipeAmount(b, items.find(i => i.key === b.dataset.ram)));
  m.querySelectorAll('[data-orig]').forEach(b => b.onclick = () => { dropQty((o, k) => k === b.dataset.orig); redrawList(); });
  let unitTouched = false, grpTouched = false;
  $('#ownUnit').onchange = () => { unitTouched = true; };
  $('#ownGrp').onchange = () => { grpTouched = true; };
  $('#ownIn').oninput = () => {
    const v = $('#ownIn').value, p = loadProducts().find(x => sameName(x.n, v));
    if (!unitTouched) $('#ownUnit').value = p?.u || 'бр.';
    if (!grpTouched) $('#ownGrp').value = v.trim() ? groupOf(v) : 'Други';
    prodSearch = true; renderProducts();
  };
  // Enter (✓ на телефона) след името води към количеството, а не добавя веднага
  $('#ownIn').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing && $('#ownIn').value.trim()) { e.preventDefault(); const y = window.scrollY; $('#ownQty').focus({ preventScroll: true }); pinScroll(y); } };
  $('#ownQty').onfocus = () => { if ($('#ownQty').value) $('#ownQty').select(); };
  m.querySelectorAll('[data-q]').forEach(b => b.onclick = () => {
    const q = stepQty(readQty($('#ownQty').value) || 0, $('#ownUnit').value, +b.dataset.q);
    $('#ownQty').value = q ? String(q).replace('.', ',') : '';
  });
  $('#ownForm').onsubmit = e => {
    e.preventDefault();
    const v = $('#ownIn').value.trim().replace(/\s+/g, ' '), q = readQty($('#ownQty').value);
    if (!v) return $('#ownIn').focus();
    if (Number.isNaN(q)) { toast('Провери количеството'); return $('#ownQty').focus(); }
    const saved = loadProducts().find(p => sameName(p.n, v)), n = saved ? saved.n : v[0].toUpperCase() + v.slice(1);
    setGroup(n, $('#ownGrp').value);
    addOwn(n, q, $('#ownUnit').value);
    const open = loadJSON(LIST_FOLD, {}); delete open[groupOf(n)]; saveJSON(LIST_FOLD, open); // добавеното да се вижда
    redrawList(true);
  };
  renderProducts();
  if ($('#shareList')) $('#shareList').onclick = async () => {
    const txt = 'Пазарски списък\n\n' + listText(items);
    try { if (navigator.share) { await navigator.share({ title: 'Пазарски списък', text: txt }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(txt); toast('Списъкът е копиран'); } catch { toast('Не успях да копирам списъка'); }
  };
  if ($('#unchk')) $('#unchk').onclick = () => { saveJSON(LIST_CHK, {}); redrawList(); };
  if ($('#clrList')) $('#clrList').onclick = () => { if (confirm('Да изчистя ли пазарския списък?')) { S.list = []; saveJSON(LIST_KEY, []); saveJSON(LIST_CHK, {}); saveJSON(LIST_OWN, []); saveJSON(LIST_HID, {}); saveJSON(LIST_QTY, {}); updateListCount(); redrawList(); } };
}

/* ---------- режим „Готвя“ ---------- */
const TIME_RX = /(\d+(?:[.,]\d+)?)(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*(минути|минута|минутки|мин\.?|часа|час|ч\.(?=\s)|секунди|сек\.?)(?![а-я])/gi;
const timers = [];
let wakeLock = null, cookState = null, timerTick = null;

function secondsFor(n, unit) {
  const v = parseFloat(String(n).replace(',', '.'));
  return /^ч/i.test(unit) ? v * 3600 : /^сек/i.test(unit) ? v : v * 60;
}
function stepWithTimers(text) {
  let out = '', last = 0;
  text.replace(TIME_RX, (all, a, b, unit, off) => {
    out += esc(text.slice(last, off));
    out += `<button class="tm-btn" data-sec="${secondsFor(a, unit)}" data-label="${esc(all)}">⏱ ${esc(all)}</button>`;
    last = off + all.length; return all;
  });
  return out + esc(text.slice(last));
}
function fmtClock(s) {
  s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0');
}
function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, .35, .7, 1.4, 1.75, 2.1].forEach(t => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = 880; o.connect(g); g.connect(ctx.destination);
      g.gain.setValueAtTime(.0001, ctx.currentTime + t); g.gain.exponentialRampToValueAtTime(.4, ctx.currentTime + t + .02);
      g.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + t + .3); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + .32);
    });
  } catch {}
  try { navigator.vibrate?.([400, 200, 400, 200, 800]); } catch {}
}
function startTimer(sec, label) {
  timers.push({ id: Date.now() + Math.random(), end: Date.now() + sec * 1000, label, total: sec, done: false });
  try { if (window.Notification && Notification.permission === 'default') Notification.requestPermission(); } catch {}
  if (!timerTick) timerTick = setInterval(tickTimers, 500);
  renderTimers(); toast('Таймер: ' + label);
}
function tickTimers() {
  const now = Date.now();
  for (const t of timers) if (!t.done && t.end <= now) {
    t.done = true; beep();
    try { if (window.Notification && Notification.permission === 'granted') new Notification('Времето изтече', { body: t.label + (cookState ? ' · ' + cookState.r.title : ''), tag: 'timer' + t.id }); } catch {}
  }
  if (!timers.length) { clearInterval(timerTick); timerTick = null; }
  renderTimers();
}
function renderTimers() {
  const box = $('#cookTimers'); const fab = $('#timerFab');
  const html = timers.map(t => `<div class="tm ${t.done ? 'tm-done' : ''}"><span class="tm-l">${esc(t.label)}</span>
    <span class="tm-c">${t.done ? 'Готово!' : fmtClock((t.end - Date.now()) / 1000)}</span><button class="btn btn-small" data-tx="${t.id}" aria-label="Спри">✕</button></div>`).join('');
  if (box) { box.innerHTML = html; box.hidden = !timers.length; }
  if (fab) { fab.hidden = !timers.length || !!cookState; const next = timers.filter(t => !t.done).sort((a, b) => a.end - b.end)[0];
    fab.textContent = timers.some(t => t.done) ? '⏰ Готово!' : next ? '⏱ ' + fmtClock((next.end - Date.now()) / 1000) : ''; fab.classList.toggle('tm-done', timers.some(t => t.done)); }
  document.querySelectorAll('[data-tx]').forEach(b => b.onclick = () => { const i = timers.findIndex(t => String(t.id) === b.dataset.tx); if (i >= 0) timers.splice(i, 1); renderTimers(); });
}
async function keepAwake(on) {
  try {
    if (on && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); }
    else if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch {}
}
document.addEventListener('visibilitychange', () => { if (cookState && document.visibilityState === 'visible') keepAwake(true); });

function cookSteps(r) {
  const out = [];
  for (const g of r.steps || []) g.items.forEach(t => out.push({ group: g.group, text: t }));
  return out;
}
function openCook(r) {
  const steps = cookSteps(r);
  if (!steps.length) { toast('Рецептата няма стъпки'); return; }
  cookState = { r, steps, i: 0, f: S.curF || 1, sw: S.swap };
  let ov = $('#cook');
  if (!ov) { ov = document.createElement('div'); ov.id = 'cook'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="cook-top"><button class="btn btn-small" id="ckClose">✕ Изход</button><span class="cook-title">${esc(r.title)}</span>
      <button class="btn btn-small" id="ckIng">Продукти</button></div>
    <div id="cookTimers" class="cook-timers" hidden></div>
    <div class="cook-ing" id="ckIngBox" hidden><h3>Продукти${cookState.f !== 1 ? ` <span class="muted">(×${String(cookState.f).replace('.', ',')})</span>` : ''}</h3>${ingredientsHTML(r, cookState.f, false, cookState.sw)}</div>
    <div class="cook-body"><div class="cook-n" id="ckN"></div><div class="cook-g" id="ckG"></div><div class="cook-step" id="ckStep"></div></div>
    <div class="cook-nav"><button class="btn" id="ckPrev">← Назад</button><div class="cook-dots" id="ckDots"></div><button class="btn btn-primary" id="ckNext">Напред →</button></div>`;
  ov.hidden = false; document.body.classList.add('cooking');
  const show = () => {
    const { i } = cookState, s = steps[i];
    $('#ckN').textContent = `Стъпка ${i + 1} от ${steps.length}`;
    $('#ckG').textContent = s.group || '';
    $('#ckStep').innerHTML = stepWithTimers(swapStep(s.text, cookState.sw));
    $('#ckPrev').disabled = i === 0;
    $('#ckNext').textContent = i === steps.length - 1 ? 'Готово ✓' : 'Напред →';
    $('#ckDots').innerHTML = steps.length <= 24 ? steps.map((_, k) => `<span class="${k === i ? 'on' : k < i ? 'past' : ''}"></span>`).join('') : '';
    ov.querySelectorAll('.tm-btn').forEach(b => b.onclick = () => startTimer(+b.dataset.sec, b.dataset.label));
  };
  const go = d => { const n = cookState.i + d; if (n >= steps.length) { closeCook(); toast('Добър апетит!'); return; } if (n >= 0) { cookState.i = n; show(); } };
  $('#ckPrev').onclick = () => go(-1); $('#ckNext').onclick = () => go(1);
  $('#ckClose').onclick = closeCook;
  $('#ckIng').onclick = () => { const b = $('#ckIngBox'); b.hidden = !b.hidden; };
  let x0 = null;
  ov.ontouchstart = e => { x0 = e.touches[0].clientX; };
  ov.ontouchend = e => { if (x0 == null) return; const dx = e.changedTouches[0].clientX - x0; if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1); x0 = null; };
  show(); renderTimers(); keepAwake(true);
}
function closeCook() {
  const ov = $('#cook'); if (ov) ov.hidden = true;
  document.body.classList.remove('cooking'); cookState = null; keepAwake(false); renderTimers();
}
document.addEventListener('keydown', e => {
  if (!cookState) return;
  if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); $('#ckNext').click(); }
  else if (e.key === 'ArrowLeft') $('#ckPrev').click();
  else if (e.key === 'Escape') closeCook();
});

/* бутони в рецептата и плаващ таймер */
function recipeExtras(r) {
  const act = $('.recipe .actions'); if (!act) return;
  const b1 = document.createElement('button'); b1.className = 'btn'; b1.id = 'cookBtn'; b1.textContent = '👩‍🍳 Готвя';
  b1.onclick = () => openCook(r);
  const b2 = document.createElement('button'); b2.id = 'listBtn';
  const lbl = () => { b2.className = 'btn' + (inList(r.id) ? ' btn-primary' : ''); b2.textContent = inList(r.id) ? '✓ В списъка' : '🛒 В списъка'; };
  b2.onclick = () => {
    const e = S.list.find(x => x.id === r.id), sw = S.swap || null;
    if (e && e.f === (S.curF || 1) && (e.sw || null) === sw) { removeFromList(r.id); toast('Премахната от пазарския списък'); }
    else { addToList(r.id, S.curF || 1, sw); toast((S.curF || 1) !== 1 ? `Добавена в списъка (×${String(S.curF).replace('.', ',')})` : 'Добавена в пазарския списък'); }
    lbl();
  };
  lbl(); act.prepend(b2); act.prepend(b1);
}
(function initExtras() {
  const fab = document.createElement('button'); fab.id = 'timerFab'; fab.className = 'timer-fab'; fab.hidden = true;
  fab.onclick = () => { if (timers.some(t => t.done)) { for (let i = timers.length - 1; i >= 0; i--) if (timers[i].done) timers.splice(i, 1); renderTimers(); } else toast(timers.map(t => `${t.label}: ${fmtClock((t.end - Date.now()) / 1000)}`).join(' · ')); };
  document.body.appendChild(fab);
  updateListCount();
})();

/* ---------- офлайн / инсталиране ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').then(reg => {
    // инсталираното приложение остава отворено с дни: при връщане в него се проверява за нова версия
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
  }).catch(() => {}));
  let hadWorker = !!navigator.serviceWorker.controller; // при първо инсталиране няма какво да се обновява
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker) { hadWorker = true; return; }
    if ($('#newVer')) return;
    const b = document.createElement('button');
    b.id = 'newVer'; b.className = 'btn btn-primary'; b.textContent = 'Има нова версия. Обнови';
    b.onclick = () => location.reload();
    document.body.appendChild(b);
  });
}
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; document.querySelectorAll('.install-btn').forEach(b => b.hidden = false); });
function installHTML() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return '<p class="hint">✓ Приложението е инсталирано и работи и без интернет за отворените вече рецепти.</p>';
  return `<div class="panel install">
    <h3>📱 Инсталирай на телефона</h3>
    ${ios ? '<p>В Safari натисни бутона <strong>Сподели</strong> (квадратчето със стрелка) и избери <strong>„Добави към началния екран“</strong>.</p>'
      : '<p>Натисни бутона по-долу или от менюто на браузъра избери <strong>„Инсталирай приложението“</strong> / <strong>„Добави към началния екран“</strong>.</p>'}
    <button class="btn btn-primary install-btn" ${installEvt ? '' : 'hidden'}>Инсталирай</button>
    <p class="hint">Рецептите, снимките, които вече си отварял, пазарският списък и таймерите работят и без интернет.</p></div>`;
}
document.addEventListener('click', async e => {
  if (!e.target.closest('.install-btn') || !installEvt) return;
  installEvt.prompt(); await installEvt.userChoice.catch(() => {}); installEvt = null;
  document.querySelectorAll('.install-btn').forEach(b => b.hidden = true);
});
