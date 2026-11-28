/* Книга с рецепти: статично приложение без сървър.
   Данни: data/recipes.json, data/gi.json, data/config.json */
const CATEGORY_ORDER = ['Закуски', 'Предястия и разядки', 'Салати', 'Супи', 'Основни ястия',
  'Тестени и хляб', 'Десерти', 'Сосове, дресинги и подправки', 'Напитки', 'Статии'];
const CATEGORY_ICON = { 'Закуски': '🥞', 'Предястия и разядки': '🧆', 'Салати': '🥗', 'Супи': '🍲',
  'Основни ястия': '🍗', 'Тестени и хляб': '🍞', 'Десерти': '🍰', 'Сосове, дресинги и подправки': '🫙',
  'Напитки': '🥤', 'Статии': '📖' };
const PAGE = 60;

const S = {
  recipes: [], byId: new Map(), gi: [], config: {},
  q: '', tags: new Set(), shown: PAGE,
  book: loadJSON('recepti.book', []),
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
  S.byId = new Map(S.recipes.map(r => [r.id, r]));
  for (const r of S.recipes) {
    r._search = norm([r.title, r.subcategory, (r.tags || []).join(' '),
      ...(r.ingredients || []).flatMap(g => g.items)].join(' '));
  }
}

async function init() {
  [S.recipes, S.gi, S.config] = await Promise.all([
    fetchJSON('data/recipes.json', []), fetchJSON('data/gi.json', []), fetchJSON('data/config.json', {})]);
  indexRecipes();
  S.book = S.book.filter(id => S.byId.has(id));
  updateBookCount();
  $('#search').addEventListener('input', (e) => {
    S.q = e.target.value; S.shown = PAGE;
    if (!location.hash.startsWith('#/c/') && location.hash !== '#/' && location.hash !== '') location.hash = '#/';
    else render();
  });
  $('#menuBtn').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
  window.addEventListener('hashchange', () => { $('#sidebar').classList.remove('open'); render(); window.scrollTo(0, 0); });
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
function img(r) { return (r.images || [])[0]; }
function inBook(id) { return S.book.includes(id); }
function toggleBook(id) {
  S.book = inBook(id) ? S.book.filter(x => x !== id) : [...S.book, id];
  saveJSON('recepti.book', S.book); updateBookCount();
}
function updateBookCount() { $('#bookCount').textContent = S.book.length; }

/* ---------- sidebar ---------- */
function renderSidebar(cat, sub) {
  const tree = categoryTree();
  let h = `<a class="cat ${!cat ? 'active' : ''}" href="#/">Всички рецепти <span class="n">${S.recipes.length}</span></a>`;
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
  h += `<h4>Още</h4><a class="cat" href="#/gi">📊 Гликемичен индекс</a><a class="cat" href="#/settings">⚙️ Настройки</a>`;
  const sb = $('#sidebar'); sb.innerHTML = h;
  sb.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
    const t = b.dataset.tag; S.tags.has(t) ? S.tags.delete(t) : S.tags.add(t); S.shown = PAGE; render();
  });
}

/* ---------- list ---------- */
function filtered(cat, sub) {
  const words = norm(S.q).split(/\s+/).filter(Boolean);
  return S.recipes.filter(r =>
    (!cat || r.category === cat) && (!sub || r.subcategory === sub) &&
    [...S.tags].every(t => (r.tags || []).includes(t)) &&
    words.every(w => r._search.includes(w)));
}
function card(r) {
  const i = img(r);
  return `<article class="card">
    <a class="cover ${i ? '' : 'noimg'}" href="#/r/${enc(r.id)}" ${i ? `style="background-image:url('${esc(i)}')"` : ''}>${i ? '' : (CATEGORY_ICON[r.category] || '🍽️')}</a>
    <button class="sel ${inBook(r.id) ? 'on' : ''}" data-book="${esc(r.id)}" title="Добави в моята книга">${inBook(r.id) ? '✓' : '+'}</button>
    <div class="body">
      <a class="title" href="#/r/${enc(r.id)}">${esc(r.title)}</a>
      <div class="meta">${esc(r.subcategory || r.category || '')}${r.variants?.length ? ` · ${r.variants.length + 1} варианта` : ''}</div>
      <div class="chips">${(r.tags || []).slice(0, 3).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>
    </div></article>`;
}
function bindBookButtons(root) {
  root.querySelectorAll('[data-book]').forEach(b => b.onclick = (e) => {
    e.preventDefault(); toggleBook(b.dataset.book);
    const on = inBook(b.dataset.book); b.classList.toggle('on', on); b.textContent = on ? '✓' : '+';
  });
}
function viewList(cat, sub) {
  renderSidebar(cat, sub);
  const list = filtered(cat, sub);
  const title = sub || cat || (S.q ? 'Резултати' : 'Всички рецепти');
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>${esc(title)}</h1>
      <div><span class="muted">${list.length} рецепти</span>
      ${list.length ? `<button class="btn btn-small" id="addAll">+ Всички в книгата</button>` : ''}</div></div>
    ${list.length ? `<div class="grid">${list.slice(0, S.shown).map(card).join('')}</div>` :
      `<p class="muted">Няма намерени рецепти.</p>`}
    ${list.length > S.shown ? `<button class="btn more" id="more">Покажи още (${list.length - S.shown})</button>` : ''}`;
  bindBookButtons(m);
  $('#more')?.addEventListener('click', () => { S.shown += PAGE * 2; viewList(cat, sub); });
  $('#addAll')?.addEventListener('click', () => {
    const add = list.map(r => r.id).filter(id => !inBook(id));
    S.book.push(...add); saveJSON('recepti.book', S.book); updateBookCount();
    toast(`Добавени ${add.length} рецепти в книгата`); viewList(cat, sub);
  });
}

/* ---------- recipe ---------- */
function groupsHTML(groups, ordered) {
  const tag = ordered ? 'ol' : 'ul';
  return (groups || []).map(g => `${g.group ? `<h4>${esc(g.group)}</h4>` : ''}<${tag}>${g.items.map(i => `<li>${esc(i)}</li>`).join('')}</${tag}>`).join('');
}
function recipeBody(r) {
  return `<div class="cols">
      <section class="ing"><h3>Продукти${r.servings ? ` <span class="muted">(${esc(r.servings)})</span>` : ''}</h3>${groupsHTML(r.ingredients) || '<p class="muted">—</p>'}</section>
      <section class="steps"><h3>Приготвяне</h3>${groupsHTML(r.steps, true) || '<p class="muted">—</p>'}</section>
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
      <button class="btn ${inBook(r.id) ? 'btn-primary' : ''}" id="bk">${inBook(r.id) ? '✓ В моята книга' : '+ Добави в книгата'}</button>
      <a class="btn" href="book.html?ids=${enc(r.id)}" target="_blank">🖨 PDF на рецептата</a>
      <a class="btn" href="#/edit/${enc(r.id)}">✏️ Редактирай</a>
    </div>
    ${imgs.length ? `<div class="hero"><img id="heroImg" src="${esc(imgs[0])}" alt="${esc(r.title)}"></div>` : ''}
    ${imgs.length > 1 ? `<div class="thumbs">${imgs.map((s, i) => `<img src="${esc(s)}" data-i="${i}" class="${i ? '' : 'on'}" loading="lazy" alt="">`).join('')}</div>` : ''}
    ${r.intro ? `<p>${esc(r.intro)}</p>` : ''}
    ${recipeBody(r)}
    ${ninjaHTML(r.ninja)}
    ${r.variants?.length ? `<div class="variants"><h3>Други варианти (${r.variants.length})</h3>
      ${r.variants.map(v => `<details><summary>${esc(v.title || r.title)}${v.source ? ` <span class="muted">· ${esc(v.source)}</span>` : ''}</summary>
        ${v.images?.length ? `<div class="thumbs">${v.images.map(s => `<img src="${esc(s)}" loading="lazy" alt="">`).join('')}</div>` : ''}
        ${recipeBody(v)}</details>`).join('')}</div>` : ''}
    ${r.source ? `<div class="src">Източник: ${esc(r.source)}</div>` : ''}
  </article>`;
  $('#bk').onclick = () => { toggleBook(r.id); viewRecipe(id); };
  document.querySelectorAll('.recipe > .thumbs img').forEach(t => t.onclick = () => {
    $('#heroImg').src = t.src; document.querySelectorAll('.recipe > .thumbs img').forEach(x => x.classList.toggle('on', x === t));
  });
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
function giClass(v) { return v == null ? '' : v <= 55 ? 'gi-low' : v <= 69 ? 'gi-mid' : 'gi-high'; }
function viewGI() {
  renderSidebar();
  const groups = [...new Set(S.gi.map(g => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'bg'));
  const st = viewGI.st || (viewGI.st = { q: '', group: '', sort: 'name', dir: 1 });
  const m = $('#main');
  m.innerHTML = `<div class="list-head"><h1>Гликемичен индекс</h1><span class="muted">${S.gi.length} продукта</span></div>
    <div class="legend"><span><span class="gi-badge gi-low">≤55</span> нисък</span><span><span class="gi-badge gi-mid">56–69</span> среден</span><span><span class="gi-badge gi-high">≥70</span> висок</span>
    <span>ГН (гликемичен товар) на порция: ≤10 нисък, 11–19 среден, ≥20 висок</span></div>
    <p class="muted" style="font-size:.85em">Стойностите са проверени спрямо международните таблици (Atkinson и сътр., Diabetes Care 2008 и AJCN 2021) и базата на Университета в Сидни. Поправените и добавените са отбелязани в колоната „Бележка“. ГИ варира според сорта, зрелостта и начина на приготвяне.</p>
    <div class="gi-tools"><input id="giq" type="search" placeholder="Търси продукт…" value="${esc(st.q)}">
      <select id="gis" class="gi-sort-sel"><option value="name">Подреди: по име</option><option value="gi">по ГИ (нисък → висок)</option><option value="group">по група</option></select>
      <select id="gig"><option value="">Всички групи</option>${groups.map(g => `<option ${g === st.group ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <div style="overflow-x:auto"><table class="gi"><thead><tr>
      <th data-s="name">Продукт</th><th data-s="gi">ГИ</th><th data-s="gl">ГН / порция</th><th data-s="carbs_serving">Въглехидрати / порция</th><th data-s="group">Група</th><th>Бележка / източник</th>
    </tr></thead><tbody></tbody></table></div>`;
  const draw = () => {
    const w = norm(st.q);
    const rows = S.gi.filter(g => (!st.group || g.group === st.group) && (!w || norm(g.name + ' ' + (g.alt || '')).includes(w)))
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
      <td class="muted">${esc(g.note || '')}${g.source ? `${g.note ? '<br>' : ''}${esc(g.source)}` : ''}</td></tr>`).join('');
  };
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
  const saveOpts = () => saveJSON('recepti.bookopts', { title: $('#bt').value, subtitle: $('#bs').value, gi: $('#bgi').checked, group: $('#bg').checked });
  ['#bt', '#bs', '#bgi', '#bg'].forEach(s => $(s).onchange = saveOpts);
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
function viewEdit(id) {
  renderSidebar();
  const r = id ? S.byId.get(id) : null;
  const cats = [...new Set([...CATEGORY_ORDER, ...S.recipes.map(x => x.category)])].filter(Boolean);
  const subs = [...new Set(S.recipes.map(x => x.subcategory).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'bg'));
  const newImgs = [];
  const m = $('#main');
  m.innerHTML = `<h1>${r ? 'Редактиране' : 'Нова рецепта'}</h1>
    <form class="form" id="f">
      <label>Заглавие<input name="title" required value="${esc(r?.title)}"></label>
      <div class="row2">
        <label>Категория<select name="category">${cats.map(c => `<option ${c === (r?.category) ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label>Подкатегория<input name="subcategory" list="subs" value="${esc(r?.subcategory)}" placeholder="напр. Торти"><datalist id="subs">${subs.map(s => `<option>${esc(s)}</option>`).join('')}</datalist></label>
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
      <div class="preview-imgs" id="prev">${(r?.images || []).map(s => `<img src="${esc(s)}" alt="">`).join('')}</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary" type="submit" id="sv">💾 Запази в GitHub</button>
        <a class="btn" href="${r ? `#/r/${enc(r.id)}` : '#/'}">Отказ</a>
        ${r ? '<button class="btn btn-danger" type="button" id="del" style="margin-left:auto">Изтрий рецептата</button>' : ''}
      </div>
      <span class="hint" id="ghhint"></span>
    </form>`;
  const cfg = GH.settings(S.config);
  if (!cfg.token) $('#ghhint').innerHTML = 'За да се записва, въведи GitHub ключ в <a href="#/settings">Настройки</a> (еднократно за това устройство).';
  $('#imgs').onchange = async (e) => {
    for (const f of e.target.files) {
      const data = await resizeImage(f); newImgs.push(data);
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
      title: fd.get('title').trim(), category: fd.get('category'), subcategory: fd.get('subcategory').trim(),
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
    try {
      const savedId = await persist((list, files) => {
        if (!r) {
          let base = slugify(rec.title), sid = base, n = 2;
          while (list.some(x => x.id === sid)) sid = `${base}-${n++}`;
          rec.id = sid; rec.added = new Date().toISOString().slice(0, 10); rec.source = rec.source || 'Добавена в приложението';
        }
        rec.images = [...(rec.images || [])];
        newImgs.forEach((d, i) => {
          const p = `images/added/${rec.id}-${Date.now().toString(36)}-${i}.jpg`;
          files.push({ path: p, base64: d.split(',')[1] }); rec.images.push(p);
        });
        const i = list.findIndex(x => x.id === rec.id);
        if (i >= 0) list[i] = rec; else list.push(rec);
        return rec.id;
      }, `${r ? 'Редакция' : 'Нова рецепта'}: ${rec.title}`);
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

/* ---------- settings ---------- */
function viewSettings() {
  renderSidebar();
  const cfg = GH.settings(S.config);
  $('#main').innerHTML = `<h1>Настройки</h1>
    <form class="form panel" id="sf">
      <p style="margin:0">За да добавяш и редактираш рецепти, приложението записва промените директно в GitHub. Нужен е личен ключ (token), който се пази само в този браузър.</p>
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
      <div style="display:flex;gap:8px"><button class="btn btn-primary">Запази</button><button class="btn" type="button" id="tst">Провери връзката</button></div>
    </form>`;
  const read = () => Object.fromEntries(new FormData($('#sf')));
  $('#sf').onsubmit = (e) => { e.preventDefault(); GH.save(read()); toast('Запазено'); };
  $('#tst').onclick = async () => {
    try { const r = await GH.test(read()); toast(r.permissions?.push ? 'Връзката работи, имаш права за запис ✓' : 'Свързано, но без права за запис'); }
    catch (err) { toast('Грешка: ' + err.message, 6000); }
  };
}

/* ---------- router ---------- */
function render() {
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const [a, b, c] = h.split('/');
  if (a === 'r') return viewRecipe(b);
  if (a === 'gi') return viewGI();
  if (a === 'book') return viewBook();
  if (a === 'add') return viewEdit();
  if (a === 'edit') return viewEdit(b);
  if (a === 'settings') return viewSettings();
  if (a === 'c') return viewList(b, c);
  return viewList();
}
init();
