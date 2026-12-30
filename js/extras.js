/* Пазарски списък, режим „Готвя“ с таймери и офлайн работа (PWA).
   Зарежда се след app.js и ползва неговите помощни функции ($, esc, S, scaleLine, toast...). */

/* ---------- пазарски списък ---------- */
const LIST_KEY = 'recepti.list';      // [{id, f}]
const LIST_CHK = 'recepti.list.chk';  // {ключ: true}
const LIST_OWN = 'recepti.list.own';  // [{n, q, u}] ръчно добавени (в старите списъци: само текст)
const LIST_PROD = 'recepti.products'; // [{n, q, u, c, t}] запомнени продукти: последно количество, брой ползвания, време
const LIST_HID = 'recepti.list.hid';  // {id на рецепта: [ключове на махнатите ѝ продукти]}
S.list = loadJSON(LIST_KEY, []);

function inList(id) { return S.list.some(x => x.id === id); }
function addToList(id, f = 1) {
  const e = S.list.find(x => x.id === id);
  if (e) e.f = f; else S.list.push({ id, f });
  saveJSON(LIST_KEY, S.list); updateListCount();
}
function removeFromList(id) {
  const hid = loadJSON(LIST_HID, {}); delete hid[id]; saveJSON(LIST_HID, hid);
  S.list = S.list.filter(x => x.id !== id); saveJSON(LIST_KEY, S.list); updateListCount(); }
function updateListCount() { const el = $('#listCount'); if (el) el.textContent = S.list.length; }

const AISLES = [
  ['Плодове и зеленчуци', /домат|краставиц|чушк|пипер(?!.*черен)|лук|чесън|морков|тиквич|тиква|патладжан|картоф|батат|зеле|карфиол|броколи|спанак|салата|рукола|магданоз|копър|босилек|мента|кориандър|целина|праз|гъби|печурк|авокадо|лимон|лайм|портокал|ябълк|банан|ягод|малин|боровинк|къпин|череш|круш|грозде|мандарин|нар\b|киви|ананас|джинджифил|аспержи|репичк|цвекло|алабаш|лапад|коприва|зелен фасул|грах|царевица|розмарин|мащерка/],
  ['Месо и риба', /месо|кайма|пиле|пилешк|пуешк|телешк|говежд|свинск|агнешк|бекон|шунка|наденица|салам|кренвирш|риба|сьомга|пъстърва|скумрия|тон\b|скариди|миди|ципура|лаврак|панчета|дроб|бут\b|филе|пържол/],
  ['Млечни и яйца', /яйц|жълтък|белтък|мляко|кисело мляко|сирене|кашкавал|моцарела|пармезан|маскарпоне|рикота|извара|скир|крема сирене|сметана|масло(?! от)|краве масло|гхи|кефир|айран|чедър|фета|котидж|йогурт/],
  ['Брашна и печене', /брашно|нишесте|мая|бакпулвер|сода|еритритол|ксилитол|стевия|захар|мед\b|сироп|какао|шоколад|ванили|желатин|агар|псилиум|грис|овесен|овесени|кокосови стърготини|трици/],
  ['Ядки и семена', /бадем|орех|лешник|кашу|фъстък|шамфъстък|пекан|макадамия|семк|семе|сусам|чия|лен|тахан|кокосов чипс/],
  ['Зърнени, бобови и тестени', /ориз|киноа|булгур|леща|нахут|боб|фасул|паста|спагети|макарони|кори|хляб|тортил|елда/],
  ['Консерви, сосове и масла', /зехтин|олио|оцет|сос|кетчуп|горчица|майонеза|доматено пюре|пасата|консерв|бульон|маслини|каперси|кокосово мляко|кокосово масло/],
  ['Подправки', /сол\b|черен пипер|червен пипер|канела|кимион|куркума|риган|чубрица|бахар|карамфил|индийско орехче|чили|паприка|дафинов|подправк|кардамон|ким\b/],
];
function aisleFor(name) { const n = name.toLowerCase(); return (AISLES.find(([, rx]) => rx.test(n)) || ['Други'])[0]; }

const UNIT_MAP = [[/^(кг|килограм[а-яё]*)$/, 'г', 1000], [/^(г|гр|грама?|g)$/, 'г', 1], [/^(л|литра?)$/, 'мл', 1000], [/^(мл|ml)$/, 'мл', 1],
  [/^(с\.?\s?л\.?|супен[а-яё]*\s+лъжиц[а-яё]*)$/, 'с.л.', 1], [/^(ч\.?\s?л\.?|чаен[а-яё]*\s+лъжиц[а-яё]*|к\.?\s?л\.?)$/, 'ч.л.', 1],
  [/^(ч\.?\s?ч\.?|чаен[а-яё]*\s+чаш[а-яё]*|чаш[а-яё]*)$/, 'ч.ч.', 1], [/^(бр\.?|броя?)$/, 'бр.', 1], [/^(скилидк[а-яё]*)$/, 'скилидки', 1],
  [/^(глав[а-яё]*)$/, 'глави', 1], [/^(стрък[а-яё]*|стръка)$/, 'стръка', 1], [/^(щипк[а-яё]*)$/, 'щипка', 1], [/^(пакетче|пакет[а-яё]*)$/, 'пакет', 1],
  [/^(консерв[а-яё]*|кутия|кутии)$/, 'консерва', 1], [/^(връзк[а-яё]*)$/, 'връзка', 1], [/^(шеп[а-яё]*)$/, 'шепа', 1]];
const UNIT_WORD = /^(кг|килограм[а-яё]*|г|гр|грама?|g|л|литра?|мл|ml|с\.?\s?л\.?|супен[а-яё]*\s+лъжиц[а-яё]*|ч\.?\s?л\.?|чаен[а-яё]*\s+лъжиц[а-яё]*|к\.?\s?л\.?|ч\.?\s?ч\.?(?:\s*чаша)?|чаен[а-яё]*\s+чаш[а-яё]*|чаш[а-яё]*|бр\.?|броя?|скилидк[а-яё]*|глав[а-яё]*|стрък[а-яё]*|стръка|щипк[а-яё]*|пакетче|пакет[а-яё]*|консерв[а-яё]*|кутия|кутии|връзк[а-яё]*|шеп[а-яё]*)(?=\s|$|[,.(])/i;
const DESCR = /(?<![а-яa-z])(ситно|едро|фино|нарязан[а-яё]*|настърган[а-яё]*|смлян[а-яё]*|пресн[а-яё]*|пресован[а-яё]*|разтопен[а-яё]*|меко|мек|стайна температура|на стайна температура|сварен[а-яё]*|печен[а-яё]*|обелен[а-яё]*|накиснат[а-яё]*|около|по желание|на вкус|за поръсване|за украса|за сервиране|голям[а-яё]*|малк[а-яё]*|средн[а-яё]*|зрял[а-яё]*|био|органичн[а-яё]*)(?![а-яa-z])/gi;

function parseIngredient(line, f) {
  let s = scaleLine(line.replace(/⁄/g, '/'), f).replace(/^[\s•▢*-]+/, '');
  const metric = s.match(/\(≈\s*(\d+(?:[.,]\d+)?)(?:\s*[–-]\s*(\d+(?:[.,]\d+)?))?\s*(г|мл)\)/);
  s = s.replace(/\s?\(≈[^)]*\)/, '');
  const m = s.match(/^((?:\d+\s+\d\/\d)|(?:\d+\/\d+)|(?:\d*[.,]?\d+(?:\s*[½¼¾⅓⅔⅛])?)|[½¼¾⅓⅔⅛])(?:\s*[-–]\s*(\d+(?:[.,]\d+)?))?\s*/);
  let qty = null, unit = '', rest = s;
  if (m) {
    qty = parseNum(m[1]); if (m[2]) qty = Math.max(qty, parseNum(m[2]));
    rest = s.slice(m[0].length);
    const u = rest.match(UNIT_WORD);
    if (u) {
      const map = UNIT_MAP.find(([rx]) => rx.test(u[1].toLowerCase().replace(/\s*чаша$/, '')));
      if (map) { unit = map[1]; qty *= map[2]; }
      rest = rest.slice(u[0].length).trim();
    }
  }
  else { const u = rest.match(UNIT_WORD); if (u && /^(щипк|шеп|връзк)/i.test(u[1])) rest = rest.slice(u[0].length).trim(); }
  if (metric) { qty = parseNum(metric[2] || metric[1]); unit = metric[3]; }
  let name = rest.replace(/^(от|на)\s+/, '').split(/[,(;]| или | за /)[0].replace(DESCR, ' ').replace(/\s+/g, ' ').trim();
  if (!name) name = rest.trim() || s;
  const key = norm(name).replace(/[^a-zа-я0-9 ]/g, '').split(' ').filter(Boolean).slice(0, 3).map(w => w.length > 3 ? w.replace(/[аяиеоуъ]+$/, '') : w).join(' ');
  return { qty, unit, name: name[0].toUpperCase() + name.slice(1), key, raw: s };
}

function buildList() {
  const items = new Map(), hid = loadJSON(LIST_HID, {});
  for (const { id, f } of S.list) {
    const r = S.byId.get(id); if (!r) continue;
    for (const g of r.ingredients || []) for (const line of g.items) {
      if (/^\s*$/.test(line) || line.trim().endsWith(':')) continue;
      const p = parseIngredient(line, f || 1);
      if (!p.key || hid[id]?.includes(p.key)) continue;
      const it = items.get(p.key) || { name: p.name, key: p.key, amounts: {}, loose: [], from: new Set(), ids: new Set(), aisle: aisleFor(p.name) };
      if (p.qty > 0) it.amounts[p.unit] = (it.amounts[p.unit] || 0) + p.qty;
      else it.loose.push(p.raw);
      it.from.add(r.title); it.ids.add(id);
      items.set(p.key, it);
    }
  }
  return [...items.values()];
}
/* маха продукта само за рецептите, които са в списъка сега; нова рецепта със същия продукт пак го добавя */
function hideItem(it) {
  const hid = loadJSON(LIST_HID, {}), chk = loadJSON(LIST_CHK, {});
  for (const id of it.ids) hid[id] = [...(hid[id] || []), it.key];
  delete chk[it.key];
  saveJSON(LIST_HID, hid); saveJSON(LIST_CHK, chk);
}
function fmtAmount(v, unit) {
  if (unit === 'г' || unit === 'мл') {
    if (v >= 1000) return String(Math.round(v / 100) / 10).replace('.', ',') + (unit === 'г' ? ' кг' : ' л');
    return fmtNum(v, true) + ' ' + unit;
  }
  return fmtNum(v, false) + (unit ? ' ' + unit : '');
}

/* ръчно добавени и запомнени продукти */
const OWN_UNITS = { 'бр.': 'бр.', 'кг': 'кг', 'г': 'г', 'л': 'л', 'мл': 'мл', 'пакет': 'пакета', 'кутия': 'кутии', 'консерва': 'консерви',
  'бутилка': 'бутилки', 'буркан': 'буркана', 'връзка': 'връзки', 'глава': 'глави', 'ролка': 'ролки' }; // единствено: множествено
const UNIT_BASE = { 'кг': ['г', 1000], 'г': ['г', 1], 'л': ['мл', 1000], 'мл': ['мл', 1] };
const PROD_FOLD = 'recepti.products.fold'; // true: „Моите продукти“ е сгънато
const PROD_TOP = 12;
let prodAll = false, prodEdit = false;

const sameName = (a, b) => norm(a).trim() === norm(b).trim();
const ownKey = o => 'own:' + o.n;
function loadOwn() { return loadJSON(LIST_OWN, []).map(o => typeof o === 'string' ? { n: o, q: null, u: '' } : o); }
function loadProducts() {
  let ps = loadJSON(LIST_PROD, null);
  if (!ps) saveJSON(LIST_PROD, ps = loadOwn().map(o => ({ ...o, c: 1, t: 0 }))); // първи път: от вече добавените
  return ps;
}
function ownAmount(o) { return o.q > 0 ? String(o.q).replace('.', ',') + ' ' + (o.q === 1 ? o.u : OWN_UNITS[o.u] || o.u) : ''; }
function unitOptions(sel) { return Object.keys(OWN_UNITS).map(u => `<option ${u === (sel || 'бр.') ? 'selected' : ''}>${u}</option>`).join(''); }
/* празно → null, неразбираемо → NaN */
function readQty(v) {
  v = v.trim().replace(',', '.'); if (!v) return null;
  const n = /^\d*\.?\d+$|^\d+\.$/.test(v) ? Math.round(parseFloat(v) * 1000) / 1000 : NaN;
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
  const own = loadOwn(), chk = loadJSON(LIST_CHK, {});
  const o = own.find(x => sameName(x.n, n));
  if (!o) own.push({ n, q, u: q ? u : '' });
  else if (chk[ownKey(o)]) { // вече взет: започва отначало
    delete chk[ownKey(o)]; saveJSON(LIST_CHK, chk);
    o.q = q; o.u = q ? u : '';
  } else if (q) Object.assign(o, (o.q && sumAmounts(o, { q, u })) || { q, u });
  saveJSON(LIST_OWN, own);
  if (o) toast(`${o.n}${o.q ? ': ' + ownAmount(o) : ' вече е в списъка'}`);
}
function removeOwn(n) {
  const chk = loadJSON(LIST_CHK, {});
  saveJSON(LIST_OWN, loadOwn().filter(o => { if (!sameName(o.n, n)) return true; delete chk[ownKey(o)]; return false; }));
  saveJSON(LIST_CHK, chk);
}
function renderProducts() {
  const box = $('#ownProds'), q = norm($('#ownIn').value).trim(), own = loadOwn();
  const all = loadProducts().sort((a, b) => b.c - a.c || b.t - a.t || a.n.localeCompare(b.n, 'bg'));
  if (!all.length) prodEdit = false;
  const fold = !q && loadJSON(PROD_FOLD, false); // при търсене резултатите се виждат винаги
  const found = q ? all.filter(p => norm(p.n).includes(q)) : all;
  const show = q || prodAll || prodEdit ? found : found.slice(0, PROD_TOP);
  box.hidden = !show.length;
  box.innerHTML = `<div class="op-head">${q ? '<span class="muted">Намерени продукти</span>'
      : `<button type="button" class="op-fold" data-fold aria-expanded="${!fold}">${fold ? '▸' : '▾'} Моите продукти (${all.length})</button>`}
      ${!q && !fold && !prodEdit && all.length > PROD_TOP ? `<button type="button" class="op-link" data-all>${prodAll ? 'Покажи по-малко' : 'Покажи всички'}</button>` : ''}
      ${fold ? '' : `<button type="button" class="op-link" data-edit>${prodEdit ? 'Готово' : 'Редактирай'}</button>`}</div>
    <div class="op-chips" ${fold ? 'hidden' : ''}>${show.map(p => {
      const on = !prodEdit && own.some(o => sameName(o.n, p.n)), am = ownAmount(p);
      return `<button type="button" class="op-chip${on ? ' on' : ''}" data-p="${esc(p.n)}" ${prodEdit ? `aria-label="Забрави ${esc(p.n)}"` : `aria-pressed="${on}"`}>${prodEdit ? '✕ ' : on ? '✓ ' : '+ '}${esc(p.n)}${am && !prodEdit ? ` <small>${esc(am)}</small>` : ''}</button>`;
    }).join('')}</div>`;
  const all_ = box.querySelector('[data-all]');
  if (all_) all_.onclick = () => { prodAll = !prodAll; renderProducts(); };
  const foldBtn = box.querySelector('[data-fold]'), editBtn = box.querySelector('[data-edit]');
  if (foldBtn) foldBtn.onclick = () => { prodEdit = false; saveJSON(PROD_FOLD, !fold); renderProducts(); box.querySelector('[data-fold]').focus(); };
  if (editBtn) editBtn.onclick = () => { prodEdit = !prodEdit; renderProducts(); };
  box.querySelectorAll('[data-p]').forEach(b => b.onclick = () => {
    const p = all.find(x => x.n === b.dataset.p);
    if (prodEdit) { saveJSON(LIST_PROD, all.filter(x => x !== p)); return renderProducts(); }
    const typed = readQty($('#ownQty').value);
    if (Number.isNaN(typed)) return toast('Провери количеството');
    if (typed) addOwn(p.n, typed, $('#ownUnit').value);
    else if (b.classList.contains('on')) removeOwn(p.n);
    else addOwn(p.n, p.q, p.u);
    viewShopList();
  });
}
function editOwnAmount(btn) {
  const n = btn.dataset.am, o = loadOwn().find(x => x.n === n), last = loadProducts().find(p => sameName(p.n, n));
  const f = document.createElement('form');
  f.className = 'own-edit';
  f.innerHTML = `<input inputmode="decimal" autocomplete="off" placeholder="Кол." aria-label="Количество" value="${o.q ? String(o.q).replace('.', ',') : ''}">
    <select aria-label="Мерна единица">${unitOptions(o.u || last?.u)}</select><button class="btn btn-small btn-primary">Запази</button>`;
  btn.replaceWith(f);
  const inp = f.querySelector('input'); inp.focus(); inp.select();
  f.onsubmit = e => {
    e.preventDefault();
    const q = readQty(inp.value), u = f.querySelector('select').value;
    if (Number.isNaN(q)) return toast('Провери количеството');
    saveJSON(LIST_OWN, loadOwn().map(x => x.n === n ? { n, q, u: q ? u : '' } : x));
    rememberProduct(n, q, u, false);
    viewShopList();
  };
}
function listText(items) {
  const own = loadOwn();
  const by = groupByAisle(items);
  return [...by].map(([a, its]) => `${a}:\n` + its.map(i => `☐ ${i.name}${amountStr(i) ? ' – ' + amountStr(i) : ''}`).join('\n')).join('\n\n') +
    (own.length ? '\n\nДруги:\n' + own.map(o => `☐ ${o.n}${o.q ? ' – ' + ownAmount(o) : ''}`).join('\n') : '');
}
function amountStr(i) { return Object.entries(i.amounts).filter(([, v]) => v > 0).map(([u, v]) => fmtAmount(v, u)).join(' + '); }
function groupByAisle(items) {
  const order = AISLES.map(a => a[0]).concat('Други');
  const m = new Map(order.map(a => [a, []]));
  items.sort((a, b) => a.name.localeCompare(b.name, 'bg')).forEach(i => m.get(i.aisle).push(i));
  return [...m].filter(([, v]) => v.length);
}

function viewShopList() {
  renderSidebar();
  const chk = loadJSON(LIST_CHK, {}), own = loadOwn();
  const items = buildList();
  const hidden = new Set(Object.values(loadJSON(LIST_HID, {})).flat()).size;
  const done = items.filter(i => chk[i.key]).length + own.filter(o => chk[ownKey(o)]).length;
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>Пазарски списък</h1><span class="muted">${items.length + own.length} ${items.length + own.length === 1 ? 'продукт' : 'продукта'}${done ? ` · ${done} взети` : ''}</span></div>
    ${S.list.length ? '' : '<p class="muted">Добави рецепти с бутона „🛒 В списъка“ в рецептата. Количествата се смятат по избрания брой порции.</p>'}
    ${S.list.length ? `<div class="panel shop-recipes">${S.list.map(({ id, f }) => { const r = S.byId.get(id); return r ? `<div class="sr" data-id="${esc(id)}">
      <a href="#/r/${enc(id)}">${esc(r.title)}</a>
      <span class="sr-f"><button class="btn btn-small" data-d="-">−</button><input type="number" min="0.25" step="0.25" value="${f}" inputmode="decimal" aria-label="Множител">×<button class="btn btn-small" data-d="+">+</button></span>
      <button class="btn btn-small btn-danger" data-rm aria-label="Премахни">✕</button></div>` : ''; }).join('')}</div>` : ''}
    <form id="ownForm" class="own-add"><input id="ownIn" placeholder="Търси или добави продукт" aria-label="Продукт" autocomplete="off" enterkeyhint="done">
      <input id="ownQty" inputmode="decimal" placeholder="Кол." aria-label="Количество" autocomplete="off"><select id="ownUnit" aria-label="Мерна единица">${unitOptions()}</select>
      <button class="btn btn-primary">Добави</button></form>
    <div id="ownProds" class="own-prods"></div>
    <div class="shop-actions">
      <button class="btn" id="shareList" ${items.length + own.length ? '' : 'disabled'}>📤 Сподели / копирай</button>
      <button class="btn" id="unchk" ${done ? '' : 'disabled'}>Махни отметките</button>
      <button class="btn btn-danger" id="clrList" ${S.list.length + own.length ? '' : 'disabled'}>Изчисти списъка</button>
    </div>
    <div class="shop-list">
      ${groupByAisle(items).map(([a, its]) => `<section><h3>${esc(a)}</h3><ul>${its.map(i => `<li class="${chk[i.key] ? 'done' : ''}">
        <label><input type="checkbox" data-k="${esc(i.key)}" ${chk[i.key] ? 'checked' : ''}><span class="nm">${esc(i.name)}</span>
        <span class="am">${esc(amountStr(i))}${i.loose.length && !Object.keys(i.amounts).length ? '' : ''}</span></label>
        <button class="btn btn-small" data-hide="${esc(i.key)}" aria-label="Премахни ${esc(i.name)}">✕</button>
        ${i.loose.length && !Object.keys(i.amounts).length ? `<div class="from">${esc([...new Set(i.loose)].slice(0, 2).join('; '))}</div>` : ''}
        ${i.from.size > 1 ? `<div class="from">за ${esc([...i.from].join(', '))}</div>` : ''}</li>`).join('')}</ul></section>`).join('')}
      ${own.length ? `<section><h3>Други</h3><ul>${own.map(o => `<li class="${chk[ownKey(o)] ? 'done' : ''}"><label><input type="checkbox" data-k="${esc(ownKey(o))}" ${chk[ownKey(o)] ? 'checked' : ''}><span class="nm">${esc(o.n)}</span></label>
        <button class="own-am${o.q ? ' am' : ''}" data-am="${esc(o.n)}" title="Промени количеството">${o.q ? esc(ownAmount(o)) : '+ кол.'}</button>
        <button class="btn btn-small" data-own="${esc(o.n)}" aria-label="Премахни">✕</button></li>`).join('')}</ul></section>` : ''}
    </div>
    ${hidden ? `<button class="op-link" id="unhide">↩ Върни махнатите продукти (${hidden})</button>` : ''}
    <p class="hint">Количествата са събрани от всички рецепти; когато мерните единици са различни (напр. г и с.л.), се показват отделно.</p>`;
  m.querySelectorAll('.sr').forEach(row => {
    const id = row.dataset.id, inp = row.querySelector('input');
    const set = v => { addToList(id, Math.max(0.25, Math.round(v * 4) / 4)); viewShopList(); };
    row.querySelector('[data-rm]').onclick = () => { removeFromList(id); viewShopList(); };
    row.querySelectorAll('[data-d]').forEach(b => b.onclick = () => set(parseFloat(inp.value) + (b.dataset.d === '+' ? 0.5 : -0.5)));
    inp.onchange = () => { const v = parseFloat(String(inp.value).replace(',', '.')); if (v > 0) set(v); };
  });
  m.querySelectorAll('.shop-list input[type=checkbox]').forEach(c => c.onchange = () => {
    const k = loadJSON(LIST_CHK, {}); if (c.checked) k[c.dataset.k] = true; else delete k[c.dataset.k];
    saveJSON(LIST_CHK, k); c.closest('li').classList.toggle('done', c.checked);
  });
  m.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => { hideItem(items.find(i => i.key === b.dataset.hide)); viewShopList(); });
  if (hidden) $('#unhide').onclick = () => { saveJSON(LIST_HID, {}); viewShopList(); };
  m.querySelectorAll('[data-own]').forEach(b => b.onclick = () => { removeOwn(b.dataset.own); viewShopList(); });
  m.querySelectorAll('[data-am]').forEach(b => b.onclick = () => editOwnAmount(b));
  let unitTouched = false;
  $('#ownUnit').onchange = () => { unitTouched = true; };
  $('#ownIn').oninput = () => {
    const p = loadProducts().find(x => sameName(x.n, $('#ownIn').value));
    if (!unitTouched) $('#ownUnit').value = p?.u || 'бр.';
    renderProducts();
  };
  $('#ownForm').onsubmit = e => {
    e.preventDefault();
    const v = $('#ownIn').value.trim().replace(/\s+/g, ' '), q = readQty($('#ownQty').value);
    if (!v) return $('#ownIn').focus();
    if (Number.isNaN(q)) { toast('Провери количеството'); return $('#ownQty').focus(); }
    const saved = loadProducts().find(p => sameName(p.n, v));
    addOwn(saved ? saved.n : v[0].toUpperCase() + v.slice(1), q, $('#ownUnit').value);
    viewShopList(); $('#ownIn').focus();
  };
  renderProducts();
  $('#shareList').onclick = async () => {
    const txt = 'Пазарски списък\n\n' + listText(items);
    try { if (navigator.share) { await navigator.share({ title: 'Пазарски списък', text: txt }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(txt); toast('Списъкът е копиран'); } catch { toast('Не успях да копирам списъка'); }
  };
  $('#unchk').onclick = () => { saveJSON(LIST_CHK, {}); viewShopList(); };
  $('#clrList').onclick = () => { if (confirm('Да изчистя ли пазарския списък?')) { S.list = []; saveJSON(LIST_KEY, []); saveJSON(LIST_CHK, {}); saveJSON(LIST_OWN, []); saveJSON(LIST_HID, {}); updateListCount(); viewShopList(); } };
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
  cookState = { r, steps, i: 0, f: S.curF || 1 };
  let ov = $('#cook');
  if (!ov) { ov = document.createElement('div'); ov.id = 'cook'; document.body.appendChild(ov); }
  ov.innerHTML = `<div class="cook-top"><button class="btn btn-small" id="ckClose">✕ Изход</button><span class="cook-title">${esc(r.title)}</span>
      <button class="btn btn-small" id="ckIng">Продукти</button></div>
    <div id="cookTimers" class="cook-timers" hidden></div>
    <div class="cook-ing" id="ckIngBox" hidden><h3>Продукти${cookState.f !== 1 ? ` <span class="muted">(×${String(cookState.f).replace('.', ',')})</span>` : ''}</h3>${ingredientsHTML(r, cookState.f)}</div>
    <div class="cook-body"><div class="cook-n" id="ckN"></div><div class="cook-g" id="ckG"></div><div class="cook-step" id="ckStep"></div></div>
    <div class="cook-nav"><button class="btn" id="ckPrev">← Назад</button><div class="cook-dots" id="ckDots"></div><button class="btn btn-primary" id="ckNext">Напред →</button></div>`;
  ov.hidden = false; document.body.classList.add('cooking');
  const show = () => {
    const { i } = cookState, s = steps[i];
    $('#ckN').textContent = `Стъпка ${i + 1} от ${steps.length}`;
    $('#ckG').textContent = s.group || '';
    $('#ckStep').innerHTML = stepWithTimers(s.text);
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
    if (inList(r.id) && (S.list.find(x => x.id === r.id).f === (S.curF || 1))) { removeFromList(r.id); toast('Премахната от пазарския списък'); }
    else { addToList(r.id, S.curF || 1); toast((S.curF || 1) !== 1 ? `Добавена в списъка (×${String(S.curF).replace('.', ',')})` : 'Добавена в пазарския списък'); }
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
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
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
