/* Замяна между ксилитол и еритритол: в продуктите, стъпките, хранителните стойности и пазарския списък.
   Сладостта е почти 1:1 със захарта при ксилитола и около 60–80% при еритритола. Ползва се 1 : 1,3,
   както е в таблицата за ГИ и в бележките на рецептите. Записаната рецепта не се променя. */
const SWEET_RATIO = 1.3; // толкова грама еритритол заместват 1 г ксилитол
const SWEET = {
  x: { name: 'ксилитол', def: 'ксилитола', rx: /ксилитол/i, kcal: 2.4, net: 0.5, gi: 13 }, // net: усвоими въглехидрати в 1 г (като в tools/nutrition.py)
  e: { name: 'еритритол', def: 'еритритола', rx: /еритр(?:ит|и)?ол/i, kcal: 0, net: 0, gi: 0 },
};
const otherSweet = k => (k === 'x' ? 'e' : 'x');
const swapFactor = to => (to === 'e' ? SWEET_RATIO : 1 / SWEET_RATIO);

const SW_NUM = '(?:\\d+\\s+\\d\\/\\d|\\d+\\/\\d+|\\d*[.,]?\\d+(?:\\s*[½¼¾⅓⅔⅛])?|[½¼¾⅓⅔⅛])';
const SW_MASS = '(?:кг|грама?|гр|г|g)(?![а-яa-z])';
const SW_VOL = '(?:(?:пълни|непълни|равни)\\s+)?(?:(?:супен[а-я]*|суп\\.?|чаен[а-я]*)\\s*(?:лъж[а-я]*|чаш[а-я]*)|чаш[а-я]*|с\\.?\\s?л|ч\\.?\\s?л|ч\\.?\\s?ч|ч(?![а-я]))';
/* количество или диапазон: „60 г“, „1–2 с.л.“, „4+1 с.л.“, „150 (125) г“ */
const SW_QTY = `${SW_NUM}(?:\\s*[-–+]\\s*${SW_NUM}|,\\s+${SW_NUM}|\\s*\\(${SW_NUM}\\))?\\s*(?:${SW_MASS}|${SW_VOL})`;
const SW_QTY_RX = new RegExp(`(?<![\\d.,/])${SW_QTY}`, 'gi');
/* друг подсладител преди името: количеството може да е за него; „бленд“ вече е сладък колкото захарта */
const SW_OTHER = /захар|(?<![а-я])мед(?![а-я])|стеви|алулоз|бленд|сироп/i;
/* „или друг подсладител“, „/стевия“, „(или 75 г захар…)“ отпадат след замяната; „или 45 г“ остава */
const SW_ALT = /\s*[(,/]*\s*(?:или(?!\s+\d+\s*гр?\.?\s*$)(?![а-я])|може и друг|разбира се|ако не спазвате|стевия).*$/i;
const SW_BRAND = /\s+(?:vikinuts|кето бг)(?![а-я])/gi;

function fmtSwap(v, unit) {
  if (/^кг/i.test(unit)) return String(Math.round(v * 100) / 100).replace('.', ',');
  if (new RegExp(`^${SW_MASS}`, 'i').test(unit)) return fmtNum(v, true);
  const w = Math.floor(v), fr = [[0, ''], [.25, '¼'], [1 / 3, '⅓'], [.5, '½'], [2 / 3, '⅔'], [.75, '¾'], [1, '']]
    .reduce((a, b) => (Math.abs(b[0] - (v - w)) < Math.abs(a[0] - (v - w)) ? b : a));
  const whole = fr[0] === 1 ? w + 1 : w;
  return (whole || '') + fr[1] || '¼';
}
function convertQty(text, f) {
  return text.replace(SW_QTY_RX, q => {
    const unit = q.match(new RegExp(`(?:${SW_MASS}|${SW_VOL})$`, 'i'))[0], nums = q.slice(0, -unit.length);
    const one = nums.match(new RegExp(`^${SW_NUM}\\s*$`)) && parseNum(nums) * f;
    if (one && one < .3 && /^(ч\.?\s?ч|чаш|чаен[а-я]* чаш)/i.test(unit)) return `${fmtSwap(one * 16, 'с.л')} с.л`; // малка част от чаша → лъжици
    return nums.replace(new RegExp(SW_NUM, 'g'), n => fmtSwap(parseNum(n) * f, unit)) + unit;
  });
}
function renameSweet(text, to) {
  return text.replace(new RegExp(SWEET[otherSweet(to)].rx.source, 'gi'), m => (/^[А-Я]/.test(m) ? SWEET[to].name[0].toUpperCase() + SWEET[to].name.slice(1) : SWEET[to].name));
}
/* само количеството точно до името: „разбийте 4 белтъка с 20 г еритритол“ → сменя се 20 г */
function swapNear(text, to, f) {
  const name = SWEET[otherSweet(to)].rx.source;
  return renameSweet(text
    .replace(new RegExp(`${SW_QTY}\\.?\\s*(?:пудра\\s+)?(?=${name})`, 'gi'), m => convertQty(m, f))
    .replace(new RegExp(`(${name}[а-я]*\\s*\\((?:около\\s+|≈\\s*)?)(${SW_QTY})(?=\\.?\\))`, 'gi'), (m, a, q) => a + convertQty(q, f)), to);
}
/* Ред от продуктите с другия подсладител, или null, ако няма какво да се заменя.
   main: целият ред е за подсладителя (за хранителните стойности). f: множител на рецептата. */
function swapLine(line, to, f = 1) {
  line = line.replace(/⁄/g, '/').replace(new RegExp(`(${SWEET[otherSweet(to)].rx.source})\\s*\\(${SWEET[to].rx.source}[^)\\d]*\\)`, 'i'), '$1'); // „160 г ксилитол (еритритол или стевиола)“
  const m = line.match(SWEET[otherSweet(to)].rx), k = f * swapFactor(to);
  if (!m || SWEET[to].rx.test(line) || line.search(SW_QTY_RX) < 0) return null; // без количество няма какво да се преизчисли; редове с двата подсладителя вече дават избор
  const head = line.slice(0, m.index), tail = line.slice(m.index);
  if (SW_OTHER.test(head)) {
    const near = !/бленд/i.test(head) && new RegExp(`${SW_QTY}\\.?\\s*$`, 'i').test(head);
    return near ? { text: scaleLine(head.replace(new RegExp(`${SW_QTY}\\.?\\s*$`, 'i'), ''), f) + renameSweet(convertQty(line.slice(head.search(new RegExp(`${SW_QTY}\\.?\\s*$`, 'i'))), k), to), main: false } : null;
  }
  const kept = head + tail.replace(SW_ALT, '').replace(SW_BRAND, '');
  // скобата, отворена преди името („на вкус (използвахме 30 г еритритол)“), остава затворена
  const text = kept + (kept.split('(').length > kept.split(')').length ? ')' : '');
  return { text: renameSweet(convertQty(text, k), to), main: true };
}
function swapStep(text, to) { return to ? swapNear(text, to, swapFactor(to)) : text; }
function swapSteps(groups, to) { return to ? (groups || []).map(g => ({ ...g, items: g.items.map(t => swapStep(t, to)) })) : groups; }
/* към кой подсладител може да се мине в тази рецепта */
function swapTargets(r) {
  return ['x', 'e'].filter(to => (r.ingredients || []).some(g => g.items.some(i => swapLine(i, to))));
}

/* грамове подсладител в реда, както ги брои tools/nutrition.py */
function sweetGrams(line) {
  const num = t => parseNum(t);
  const p = line.match(new RegExp(`\\((?:≈|~|около)?\\s*(?:\\d+\\s*[-–]\\s*)?(\\d+(?:[.,]\\d+)?)\\s*${SW_MASS}`, 'i'));
  if (p) return num(p[1]);
  if (/на вкус|по желание|за поръсване|за украса/i.test(line)) return 0;
  const m = line.match(new RegExp(`(${SW_NUM})(?:\\s*[-–]\\s*(${SW_NUM}))?\\s*(?:\\(\\d+\\)\\s*)?(${SW_MASS}|${SW_VOL})`, 'i'));
  if (!m) return 0;
  const q = m[2] ? (num(m[1]) + num(m[2])) / 2 : num(m[1]), u = m[3].toLowerCase();
  return q * (/^кг/.test(u) ? 1000 : new RegExp(`^${SW_MASS}`).test(u) ? 1 : /^(ч\.?\s?л|чаен[а-я]*\s*лъж)/.test(u) ? 4 : /ч\.?\s?ч|чаш|^ч$/.test(u) ? 192 : 12);
}
function swapNutrition(r, to) {
  const n = r.nutrition;
  if (!to || !n?.total) return n;
  let g = 0;
  for (const gr of r.ingredients) if (!ALT_GROUP.test(gr.group || '')) for (const i of gr.items) {
    // ред, който споменава и еритритол или стевия, в nutrition.py вече е сметнат без калории
    if (swapLine(i, to)?.main && !n.unknown?.includes(i) && !(to === 'e' && /еритрит|еритрол|стеви/i.test(i))) g += sweetGrams(i);
  }
  if (!g) return n;
  const a = SWEET[otherSweet(to)], b = SWEET[to], g2 = g * swapFactor(to), t = n.total;
  const d = { kcal: g2 * b.kcal - g * a.kcal, carbs: g2 - g, net_carbs: g2 * b.net - g * a.net, weight: g2 - g };
  const total = { ...t };
  for (const k in d) total[k] = Math.max(0, Math.round(t[k] + d[k]));
  // ГИ и ГН са закръглени, затова усвоимите въглехидрати се вземат от тях само при истинска разлика с нетните
  const byGi = n.gi ? n.gl_total * 100 / n.gi : 0;
  const avail = Math.max(0, (byGi > t.net_carbs * 1.05 + 1 ? byGi : t.net_carbs) + d.net_carbs);
  const giSum = Math.max(0, n.gl_total * 100 + g2 * b.net * b.gi - g * a.net * a.gi);
  const out = { ...n, total, gi: avail >= 1 ? Math.round(giSum / avail) : null, gl_total: Math.round(giSum / 10) / 10 };
  const per = (div, gl) => Object.fromEntries([...Object.entries(total).map(([k, v]) => [k, v / div]), ['gl', gl]]);
  if (n.per_serving) out.per_serving = per(n.servings, giSum / 100 / n.servings);
  else out.per_100g = per(total.weight / 100, giSum / total.weight);
  return out;
}

function swapHTML(r) {
  return swapTargets(r).length ? '<div class="swap" id="swapBox"></div>' : '';
}
/* redraw() се вика след всяка смяна; S.swap е избраният подсладител или null за оригинала */
function bindSwap(r, redraw) {
  const box = $('#swapBox'); if (!box) return;
  const targets = swapTargets(r);
  const draw = () => {
    box.innerHTML = targets.map(to => `<button class="btn btn-small${S.swap === to ? ' btn-primary' : ''}" data-swap="${to}" aria-pressed="${S.swap === to}">${S.swap === to
      ? `↺ Върни ${SWEET[otherSweet(to)].def}` : `⇄ Замени ${SWEET[otherSweet(to)].def} с ${SWEET[to].name}`}</button>`).join('')
      + (S.swap ? `<p class="hint">Преизчислено за същата сладост: 10 г ксилитол = 13 г еритритол. ${S.swap === 'x'
        ? 'Ксилитолът има калории (2,4 kcal/г) и повишава леко кръвната захар.' : 'Еритритолът е почти без калории, но оставя усещане за хлад и може да кристализира при охлаждане.'} Бележките към рецептата са за оригинала.</p>` : '');
    box.querySelectorAll('[data-swap]').forEach(b => b.onclick = () => {
      S.swap = S.swap === b.dataset.swap ? null : b.dataset.swap;
      draw(); redraw();
    });
  };
  draw();
}
