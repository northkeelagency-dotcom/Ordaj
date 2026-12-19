// شاشة المطبخ: أوردرات بس، بخط كبير، من غير أسعار ولا أرقام عملاء. زرارين: "بدأت" و"جاهز".
// بتتحدث كل 3 ثواني، وبتعمل صوت مع كل أوردر جديد، وتقدر تطبع تذكرة لوحدها.
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// نفس مفتاح الرقم السري بتاع اللوحة في نفس الفولدر (/ أو /b/3/)
const base = location.pathname.replace(/kitchen(\.html)?$/, '');
const KEY = 'pass:' + base;
let PASS = localStorage.getItem(KEY) || '';
let known = null, data = null, soundOn = localStorage.getItem('k-sound') !== '0', busy = false;
const printed = new Set(JSON.parse(localStorage.getItem('k-printed:' + base) || '[]'));
$('#auto-print').checked = localStorage.getItem('k-print:' + base) === '1';
$('#auto-print').onchange = e => localStorage.setItem('k-print:' + base, e.target.checked ? '1' : '0');

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'x-pass': PASS, 'Content-Type': 'application/json' } });
  if (r.status === 401 || r.status === 403) { showLogin(); throw new Error('login'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'حصل خطأ');
  return j;
}
function showLogin() { $('#login').classList.remove('hidden'); setTimeout(() => $('#pin').focus(), 50); }
$('#login-form').onsubmit = e => { e.preventDefault(); PASS = $('#pin').value.trim(); localStorage.setItem(KEY, PASS); $('#login').classList.add('hidden'); load(); };
$('#out').onclick = async () => { localStorage.removeItem(KEY); PASS = ''; try { await fetch('/hub/api/logout', { method: 'POST' }); } catch { } location.reload(); };
$('#full').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
const setSound = () => { $('#sound').textContent = soundOn ? '🔔 الصوت' : '🔕 صامت'; };
$('#sound').onclick = () => { soundOn = !soundOn; localStorage.setItem('k-sound', soundOn ? '1' : '0'); setSound(); if (soundOn) ding(); }; setSound();
function ding() { if (!soundOn) return; try { const a = new AudioContext(); [0, 250, 500].forEach((t, i) => setTimeout(() => { const o = a.createOscillator(); o.frequency.value = i === 2 ? 1175 : 880; o.connect(a.destination); o.start(); setTimeout(() => o.stop(), 180); }, t)); setTimeout(() => a.close(), 1000); } catch { } }
function err(t) { $('#err').textContent = t; $('#err').classList.remove('hidden'); clearTimeout(err.t); err.t = setTimeout(() => $('#err').classList.add('hidden'), 3500); }

const minsSince = s => Math.max(0, Math.floor((Date.now() - new Date(String(s).replace(' ', 'T'))) / 60000));
function ticket(o) {
  const startAt = o.kitchen_at || o.created_at, m = minsSince(startAt);
  const live = ['new', 'accepted', 'cooking'].includes(o.status), late = live && m >= 20;
  const fresh = known && !known.has(o.id) ? ' fresh' : '';
  const btn = o.status === 'cancelled' ? `<div class="cancel-msg">⛔ الأوردر ده اتلغى. متعملوش</div>`
    : o.status === 'ready' ? `<div class="act"><button class="prn" onclick="pr(${o.id})">🖨️</button><button class="done" disabled style="opacity:.6">✓ جاهز ${o.fulfillment === 'delivery' ? '· مستني الطيار' : '· مستني العميل'}</button></div>`
    : o.status === 'cooking' ? `<div class="act"><button class="prn" onclick="pr(${o.id})">🖨️</button><button class="done" onclick="act(${o.id},'ready')">✓ جاهز</button></div>`
    : `<div class="act"><button class="prn" onclick="pr(${o.id})">🖨️</button><button class="go" onclick="act(${o.id},'start')">بدأت فيه</button><button class="done" onclick="act(${o.id},'ready')">✓ جاهز</button></div>`;
  return `<div class="t ${o.status}${late ? ' late' : ''}${fresh}">
    <div class="bar"><div><div class="code">${esc(o.code)}</div><div class="kind">${o.fulfillment === 'delivery' ? '🛵 توصيل' : '🏪 استلام من الفرع'} · ${o.status === 'cooking' ? 'بيتعمل' : o.status === 'ready' ? 'جاهز' : o.status === 'cancelled' ? 'ملغي' : 'جديد'}</div></div>
      ${live ? `<div class="timer"><b>${m < 120 ? m : m < 2880 ? Math.round(m / 60) : Math.round(m / 1440)}</b><small>${m < 120 ? 'دقيقة' : m < 2880 ? 'ساعة' : 'يوم'}${late ? ' · متأخر' : ''}</small></div>` : ''}</div>
    <ul>${o.items.map(i => `<li${i.added ? ' class="added"' : ''}><span class="q">${i.qty}</span><span>${esc(i.name)} ${i.added ? '<span class="new">اتضاف</span>' : ''}${i.components ? `<small>${esc(i.components)}</small>` : ''}</span></li>`).join('')}</ul>
    ${o.notes ? `<div class="note">📝 ${esc(o.notes)}</div>` : ''}
    <div class="cname">${esc(o.cname || '')}</div>${btn}</div>`;
}
function render() {
  const o = data.orders;
  const PRI = { new: 0, accepted: 0, cooking: 1, ready: 2, cancelled: 3 };
  const list = o.slice().sort((a, b) => PRI[a.status] - PRI[b.status] || a.id - b.id);
  $('#board').innerHTML = list.map(ticket).join('') || '<div class="empty">مفيش أوردرات دلوقتي 👌<br><small>أول ما أوردر يتأكد هيظهر هنا ويعمل صوت</small></div>';
  const waiting = o.filter(x => ['new', 'accepted'].includes(x.status)).length, cooking = o.filter(x => x.status === 'cooking').length;
  const late = o.filter(x => ['new', 'accepted', 'cooking'].includes(x.status) && minsSince(x.kitchen_at || x.created_at) >= 20).length;
  $('#stats').innerHTML = `<div class="stat"><b>${waiting}</b><span>مستني</span></div><div class="stat"><b>${cooking}</b><span>بيتعمل</span></div><div class="stat ${late ? 'hot' : ''}"><b>${late}</b><span>متأخر</span></div><div class="stat"><b>${data.stats?.avg_min ?? '-'}</b><span>متوسط دقايق</span></div><div class="stat"><b>${data.stats?.n || 0}</b><span>خلص النهاردة</span></div>`;
  document.title = waiting ? `(${waiting}) المطبخ` : 'شاشة المطبخ';
}
async function load() {
  if (busy) return; busy = true;
  try {
    data = await api(base + 'api/kitchen');
    $('#rname').textContent = data.name || 'المطبخ'; $('#mark').textContent = (data.name || 'م').trim()[0]; $('#branch').textContent = data.branch ? `فرع ${data.branch} · شاشة المطبخ` : 'شاشة المطبخ';
    const ids = new Set(data.orders.map(o => o.id));
    const fresh = known ? data.orders.filter(o => !known.has(o.id) && o.status !== 'cancelled') : [];
    const nowCancelled = known && data.orders.some(o => o.status === 'cancelled' && !load.cancelSeen?.has(o.id));
    if (fresh.length || nowCancelled) ding();
    load.cancelSeen = new Set(data.orders.filter(o => o.status === 'cancelled').map(o => o.id));
    render(); known = ids;
    // طباعة تلقائية لكل أوردر جديد مرة واحدة بس
    if ($('#auto-print').checked) for (const o of data.orders) if (['new', 'accepted'].includes(o.status) && !printed.has(o.id)) { pr(o.id); break; }
  } catch (e) { if (e.message !== 'login') err('مفيش اتصال بالسيستم… بنحاول تاني'); }
  finally { busy = false; }
}
window.pr = id => {
  const o = data?.orders.find(x => x.id === id); if (!o) return;
  printed.add(id); localStorage.setItem('k-printed:' + base, JSON.stringify([...printed].slice(-300)));
  printReceipt(o, { kitchen: true, restaurant: data.name, branch: data.branch });
};
window.act = async (id, action) => {
  try { await api(base + `api/orders/${id}/kitchen`, { method: 'POST', body: JSON.stringify({ action }) }); } catch (e) { if (e.message !== 'login') err(e.message); }
  load();
};
load(); setInterval(load, 3000); setInterval(() => data && render(), 30000);
