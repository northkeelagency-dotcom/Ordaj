const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = v => `${Math.round((+v || 0) * 100) / 100} ج`;
// كل فرع ليه رقمه السري لوحده (الفروع كلها على نفس الرابط: /b/2/ و /b/3/ ...)
const PASS_KEY = 'pass:' + location.pathname;
let PASS = localStorage.getItem(PASS_KEY) || (location.pathname === '/' ? localStorage.getItem('pass') : '') || '';
// الروابط نسبية عشان نفس اللوحة تشتغل للفرع الأساسي (/) ولأي فرع تاني (/b/3/)
const rel = u => u.startsWith('/') ? u.slice(1) : u;

async function api(url, opts = {}) {
  const r = await fetch(rel(url), { ...opts, headers: { 'x-pass': PASS, ...(opts.body && !(opts.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}), ...(opts.headers || {}) },
    body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body });
  if (r.status === 401) { showLogin(); throw new Error('login'); }
  const j = await r.json();
  if (!r.ok) { toast(j.error || 'حصل خطأ'); throw new Error(j.error); }
  return j;
}
function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); }
function beep() { try { const a = new AudioContext(); const o = a.createOscillator(); o.frequency.value = 880; o.connect(a.destination); o.start(); setTimeout(() => { o.frequency.value = 660; }, 180); setTimeout(() => { o.stop(); a.close(); }, 400); } catch { } }

// ===== التابات =====
let current = 'orders', SET = {};
const go = tab => document.querySelector(`#tabs button[data-tab="${tab}"]`)?.click();
document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#tabs button').forEach(x => x.classList.toggle('active', x === b));
  document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.id === b.dataset.tab));
  current = b.dataset.tab; refresh();
});

// ===== الأوردرات =====
const PAY = { cash: 'كاش', instapay: 'إنستاباي', vodafone_cash: 'فودافون كاش' };
let knownOrders = null;
// زرار واحد كبير للخطوة الجاية، والباقي صغير. الوقت بيتختار بزرار بدل ما نكتبه
const ST_AR = { awaiting_proof: 'مستني التحويل', payment_review: 'مراجعة الدفع', new: 'جديد', accepted: 'في المطبخ', cooking: 'في المطبخ', ready: 'جاهز للاستلام', out_for_delivery: 'مع الطيار', delivered: 'اتسلّم', cancelled: 'ملغي', refused: 'مرفوض' };
// تاريخ ويوم الأوردر: "النهارده · الثلاثاء 15/12/2026 · 5:57 م"
const DAYS_AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
function orderStamp(s) {
  const d = new Date(String(s).replace(' ', 'T'));
  if (isNaN(d)) return s;
  const h = d.getHours(), t = `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'ص' : 'م'}`;
  const day0 = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(new Date()) - day0(d)) / 864e5);
  const rel = diff === 0 ? 'النهارده · ' : diff === 1 ? 'امبارح · ' : '';
  return `${rel}${DAYS_AR[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} · ${t}`;
}
// كارت الطلب: رقم وحالة ووقت، العميل، الأصناف، الملاحظة، والزرار الجاي بلون المطعم
const ageMinOf = o => Math.max(0, Math.round((Date.now() - new Date(String(o.kitchen_at && ['accepted', 'cooking'].includes(o.status) ? o.kitchen_at : o.created_at).replace(' ', 'T'))) / 60000));
const LATE = { new: 8, payment_review: 8, accepted: 25, cooking: 25, ready: 15, out_for_delivery: 45 };
// أوردر قديم ناسيينه: نكتب ساعات أو أيام بدل 1500 دقيقة
const ageNum = m => m < 120 ? m : m < 2880 ? Math.round(m / 60) : Math.round(m / 1440);
const ageUnit = m => m < 120 ? 'دقيقة' : m < 2880 ? 'ساعة' : 'يوم';
const AGE_LBL = { accepted: 'في المطبخ', cooking: 'في المطبخ', out_for_delivery: 'في الطريق', ready: 'مستني' };
function orderCard(o) {
  const acts = [];
  const cancelBtn = `<button class="small ghost" onclick="if(confirm('تلغي طلب ${esc(o.code)}؟ العميل هيوصله رسالة.')) st(${o.id},'cancelled')">إلغاء</button>`;
  if (o.status === 'payment_review') acts.push(o.payment_status === 'problem'
    ? `<button class="big" onclick="pay(${o.id},true)">اتحلت، الفلوس وصلت</button><button class="small ghost" onclick="openChatFromTicket(${o.customer_id})">كلم العميل</button>${cancelBtn}`
    : `<button class="big" onclick="pay(${o.id},true)">تأكيد الدفع</button><button class="small ghost" onclick="pay(${o.id},false)">في مشكلة</button>`);
  if (o.status === 'awaiting_proof') acts.push(`<button class="big dark" onclick="openChatFromTicket(${o.customer_id})">كلم العميل على الواتساب</button>${cancelBtn}`);
  if (o.status === 'new') acts.push(`<button class="big" onclick="st(${o.id},'accepted')">قبول وابعت للمطبخ</button>${cancelBtn}`);
  if (['accepted', 'cooking'].includes(o.status)) acts.push(o.fulfillment === 'delivery'
    ? `<button class="big dark" onclick="st(${o.id},'out_for_delivery')">جاهز، سلّم للطيار</button>`
    : `<button class="big dark" onclick="st(${o.id},'ready')">جاهز للاستلام</button>`);
  if (o.status === 'ready' && o.fulfillment === 'delivery') acts.push(`<button class="big dark" onclick="st(${o.id},'out_for_delivery')">الطيار استلمه وخرج</button>`);
  if (o.status === 'ready' && o.fulfillment !== 'delivery') acts.push(`<button class="big dark" onclick="st(${o.id},'delivered')">العميل استلم</button>`);
  if (o.status === 'out_for_delivery') acts.push(`<button class="big dark" onclick="st(${o.id},'delivered')">اتسلّم</button><button class="small ghost" onclick="if(confirm('العميل رفض يستلم؟')) st(${o.id},'refused')">رفض الاستلام</button>`);
  const fresh = knownOrders && !knownOrders.has(o.id) ? ' fresh' : '';
  const age = ageMinOf(o), late = LATE[o.status] && age >= LATE[o.status];
  const live = !['delivered', 'cancelled', 'refused'].includes(o.status);
  const name = o.cust_name || o.cname || 'عميل';
  const ticket = TICKETS.find(t => t.order_id === o.id && t.status === 'open');
  return `<div class="order s-${o.status}${fresh}">
    <div class="o-head"><div><span class="o-code">${esc(o.code)}</span> <span class="st-pill st-${o.status}">${ST_AR[o.status] || 'مستني التحويل'}</span><div class="o-when">${orderStamp(o.created_at)}</div></div>
      ${live ? `<div class="age ${late ? 'late' : ''}"><b>${ageNum(age)}</b><small>${ageUnit(age)}${late ? ' · متأخر' : AGE_LBL[o.status] ? ' ' + AGE_LBL[o.status] : ''}</small></div>` : ''}</div>
    ${o.alert && !o.alert_seen ? `<div class="alert-line"><span>${esc(o.alert_text || '')}</span><button class="small ghost" onclick="seen(${o.id})">تمام، شفته</button></div>` : ''}
    ${o.payment_status === 'problem' && o.status === 'payment_review' ? `<div class="alert-line">مشكلة في التحويل: حد يكلم العميل</div>` : ''}
    ${o.status === 'cancelled' && o.cancel_reason ? `<div class="meta">السبب: ${esc(o.cancel_reason)}</div>` : ''}
    <div class="cust"><span class="ini">${esc(name.trim()[0] || 'ع')}</span><div><span class="nm">${esc(name)}</span> ${o.orders_count > 1 ? `<span class="tag gold">متكرر · ${o.orders_count}</span>` : ''} ${o.refused_count ? `<span class="tag warn">رفض قبل كده ${o.refused_count}</span>` : ''}${o.channel === 'sim' ? ' <span class="tag">تجربة</span>' : ''}
      <span class="ph">${esc(o.phone || '')}${o.alt_phone ? ` · ${esc(o.alt_phone)}` : ''}</span></div>${o.phone ? `<a class="call" href="tel:+${esc(String(o.phone).replace(/\D/g, ''))}" title="اتصل">📞</a>` : ''}</div>
    <ul class="items">${o.items.map(i => `<li${i.added ? ' class="added"' : ''}><span class="q">${i.qty}</span>${esc(i.name)}${i.added ? ' <span class="tagx">اتضاف</span>' : ''}${ROLE !== 'kitchen' ? `<span class="p">${Math.round(i.unit_price * i.qty)}</span>` : ''}</li>`).join('')}</ul>
    ${o.notes ? `<div class="notes">${esc(o.notes)}</div>` : ''}
    ${o.extra_due ? `<div class="info-line">يتحصل من العميل كاش: ${money(o.extra_due)} (الإضافة)</div>` : ''}
    ${ticket ? `<div class="info-line">العميل عنده ${KIND[ticket.kind]}، شوف الشكاوى</div>` : ''}
    <div class="o-foot"><div class="meta">${o.fulfillment === 'delivery' ? 'توصيل · ' + esc(o.address) : 'استلام من الفرع'}<br>${PAY[o.payment_method] || ''}${o.payment_status === 'paid' && o.payment_method !== 'cash' ? ' · اتأكد' : o.status === 'awaiting_proof' ? ' · لسه مبعتش الصورة' : ''}${o.discount ? ` · خصم رصيد ${o.discount} ج` : ''}</div><div class="amt">${money(o.total)}</div></div>
    ${o.proof_path && o.status === 'payment_review' ? `<img class="proof" src="proofs/${encodeURI(o.proof_path)}" onclick="window.open(this.src)" alt="صورة التحويل">` : ''}
    <div class="acts">${acts.join('')}<button class="small ghost" title="اطبع الريسيت" onclick="printOrder(${o.id})">🖨️ اطبع</button></div></div>`;
}
const GROUPS = [
  ['all', 'الكل', null], ['review', 'مراجعة الدفع', '--s-review'], ['new', 'جديد', '--s-new'], ['kitchen', 'في المطبخ', '--s-kitchen'], ['out', 'جاهز / الطيار', '--s-out'], ['done', 'خلص النهاردة', '--s-done'],
];
const groupOf = o => ['payment_review', 'awaiting_proof'].includes(o.status) ? 'review' : o.status === 'new' ? 'new' : ['accepted', 'cooking'].includes(o.status) ? 'kitchen' : ['ready', 'out_for_delivery'].includes(o.status) ? 'out' : 'done';
let ORDERS = [], FILTER = 'all';
window.setFilter = f => { FILTER = f; renderOrders(); };
window.printOrder = id => { const o = ORDERS.find(x => x.id === id) || window._found?.find(x => x.id === id); if (o) printReceipt(o, { restaurant: SET.restaurant_name, branch: SET.branch_name }); };
async function loadOrders() {
  const orders = await api('/api/orders');
  ORDERS = orders;
  const ids = new Set(orders.map(o => o.id));
  if (knownOrders && orders.some(o => !knownOrders.has(o.id) && ['new', 'payment_review', 'accepted'].includes(o.status))) beep();
  renderOrders();
  knownOrders = ids;
  const waiting = orders.filter(o => ['new', 'payment_review'].includes(o.status)).length;
  $('#b-bell').textContent = waiting + (TICKETS.filter(x => x.status === 'open').length) || '';
  $('#b-orders').textContent = orders.filter(o => !['delivered', 'cancelled', 'refused', 'awaiting_proof'].includes(o.status)).length || '';
  document.title = waiting ? `(${waiting}) طلبات مستنية` : 'لوحة الطلبات';
}
function renderOrders() {
  const g = { all: [], review: [], new: [], kitchen: [], out: [], done: [] };
  const today = new Date().toLocaleDateString('en-CA');
  for (const o of ORDERS) { const k = groupOf(o); g[k].push(o); if (k !== 'done') g.all.push(o); }
  const doneToday = g.done.filter(o => o.created_at.slice(0, 10) === today);
  const oldest = list => list.length ? Math.max(...list.map(ageMinOf)) : 0;
  const sub = {
    all: g.all.length ? `أقدم طلب من ${oldest(g.all)} د` : 'مفيش طلبات شغالة',
    review: g.review.some(o => o.payment_status === 'problem') ? ['واحد فيه مشكلة', 1] : g.review.filter(o => o.status === 'awaiting_proof').length ? `${g.review.filter(o => o.status === 'awaiting_proof').length} مستنيين التحويل` : '',
    new: g.new.length ? [`أقدم واحد ${oldest(g.new)} د`, oldest(g.new) >= LATE.new] : '',
    kitchen: g.kitchen.filter(o => ageMinOf(o) >= LATE.cooking).length ? [`${g.kitchen.filter(o => ageMinOf(o) >= LATE.cooking).length} متأخر`, 1] : '',
    out: g.out.filter(o => o.status === 'out_for_delivery').length ? `${g.out.filter(o => o.status === 'out_for_delivery').length} مع الطيار` : '',
    done: ROLE !== 'staff' ? `${money(doneToday.filter(o => o.status === 'delivered').reduce((s, o) => s + o.total, 0))} مبيعات` : '',
  };
  $('#status-chips').innerHTML = GROUPS.map(([k, l, c]) => { const s = sub[k], hot = Array.isArray(s) && s[1];
    return `<button type="button" class="schip ${FILTER === k ? 'active' : ''}" onclick="setFilter('${k}')"><span class="t">${c ? `<i style="background:var(${c})"></i>` : ''}${l}</span><b>${k === 'done' ? doneToday.length : g[k].length}</b><small class="${hot ? 'hot' : ''}">${esc(Array.isArray(s) ? s[0] : s)}</small></button>`; }).join('');
  // الأولوية: الدفع والجديد الأول، وبعدين المطبخ (الأقدم فوق)
  const PRI = { review: 0, new: 1, kitchen: 2, out: 3, done: 4 };
  const list = (FILTER === 'all' ? g.all : FILTER === 'done' ? g.done : g[FILTER]).slice().sort((a, b) => PRI[groupOf(a)] - PRI[groupOf(b)] || a.id - b.id);
  $('#orders-grid').innerHTML = FILTER === 'done' ? '' : list.map(orderCard).join('') || `<div class="card empty" style="grid-column:1/-1"><b style="font-size:20px;color:var(--ink)">مفيش طلبات مستنية</b><br>أول ما عميل يطلب من الواتساب هيظهر هنا وتسمع صوت.</div>`;
  $('#done-sub').textContent = `${g.done.filter(o => o.status === 'delivered').length} اتسلّم · ${g.done.filter(o => o.status === 'cancelled').length} اتلغوا · ${g.done.filter(o => o.status === 'refused').length} اترفض`;
  $('#done-table').innerHTML = g.done.length ? `<table class="done-table"><tr><th>الطلب</th><th>العميل</th><th>الحالة</th><th>الوقت</th><th>السبب</th><th>الإجمالي</th><th></th></tr>${g.done.map(o => `<tr><td><b>${esc(o.code)}</b></td><td>${esc(o.cust_name || o.cname || '')}</td><td><span class="st-pill st-${o.status}">${ST_AR[o.status]}</span></td><td>${orderStamp(o.updated_at || o.created_at).split(' · ').pop()}</td><td class="muted">${esc(o.cancel_reason || (o.status === 'delivered' ? (o.fulfillment === 'delivery' ? (o.payment_method === 'cash' ? 'الطيار حصّل كاش' : 'اتوصل') : 'استلام من الفرع') : ''))}</td><td><b>${money(o.total)}</b></td><td><button class="small ghost" onclick="printOrder(${o.id})">🖨️</button></td></tr>`).join('')}</table>` : '<p class="muted">لسه مفيش</p>';
}
async function st(id, status, eta_min) { await api(`/api/orders/${id}/status`, { method: 'POST', body: { status, eta_min } }); refresh(); }
async function pay(id, approve) {
  let reason = '';
  if (!approve) { reason = prompt('إيه المشكلة؟ (مثلاً: المبلغ ناقص، السكرين مش واضح). العميل هيوصله إن حد هيكلمه، والأوردر هيفضل عندك بعلامة حمرا.'); if (reason === null) return; }
  await api(`/api/orders/${id}/payment`, { method: 'POST', body: { approve, reason } }); refresh();
}
async function seen(id) { await api(`/api/orders/${id}/seen`, { method: 'POST' }); refresh(); }
// شريط التنبيهات فوق الأوردرات: إلغاء من العميل، مشكلة تحويل، إضافة على أوردر (بصوت أول ما تظهر)
let knownAlerts = null;
async function loadAlerts() {
  const al = await api('/api/order-alerts');
  const keys = new Set(al.map(a => `${a.id}:${a.alert}:${a.updated_at}`));
  if (knownAlerts && [...keys].some(k => !knownAlerts.has(k))) { beep(); setTimeout(beep, 500); }
  knownAlerts = keys;
  const ICON = { cancelled: '❌', payment_problem: '💳', added: '➕' };
  $('#hot-alerts').innerHTML = al.map(a => `<div class="hot-alert a-${a.alert}"><span>${ICON[a.alert] || '⚠️'} <b>${esc(a.code)}</b> · ${esc(a.cname || '')} · ${esc(a.alert_text || '')} <small>${esc(String(a.updated_at).slice(11, 16))}</small></span><button class="small ghost" onclick="seen(${a.id})">تمام، شفته</button></div>`).join('');
}

// ===== المحادثات =====
let selCust = null, lastMsg = 0;
async function loadInbox() {
  const cs = await api('/api/customers');
  $('#b-inbox').textContent = cs.filter(c => c.needs_human).length || '';
  if (current !== 'inbox') return;
  $('#chat-list').innerHTML = cs.map(c => `<div class="chat-item ${c.id === selCust ? 'sel' : ''}" onclick="openChat(${c.id})">
    <b>${esc(c.name || c.phone || 'عميل')}</b> ${c.needs_human ? '<span class="badge red">محتاج موظف</span>' : ''} ${c.channel === 'sim' ? '<span class="tag">تجربة</span>' : ''}
    <small>${esc(c.last_msg || '')}</small></div>`).join('') || '<p class="muted" style="padding:10px">مفيش محادثات لسه</p>';
  if (selCust) { const c = cs.find(x => x.id === selCust); if (c) renderHead(c); await pullMsgs('#chat-body', selCust, false); }
}
function renderHead(c) {
  $('#chat-head').innerHTML = `<span><b>${esc(c.name || 'عميل')}</b> <small class="muted">${esc(c.phone)}</small></span>
    ${c.bot_paused ? `<button class="small" onclick="botOn(${c.id},true)">🤖 رجع البوت يرد</button>` : `<button class="small ghost" onclick="botOn(${c.id},false)">✋ وقف البوت وأرد أنا</button>`}`;
}
const pulled = {};
async function pullMsgs(sel, cid, simView) {
  const key = sel + cid;
  const msgs = await api(`/api/customers/${cid}/messages?after=${pulled[key] || 0}`);
  if (!msgs.length) return;
  const box = $(sel);
  for (const m of msgs) {
    const cls = m.direction + (m.author === 'staff' ? ' staff' : '');
    const media = m.media ? `<img src="proofs/${m.media}">` : '';
    box.insertAdjacentHTML('beforeend', `<div class="bubble ${cls}">${media}${m.media && m.body === '[صورة]' ? '' : esc(m.body)}<small>${m.author === 'staff' ? 'موظف · ' : m.author === 'bot' && !simView ? 'البوت · ' : ''}${m.created_at.slice(11, 16)}</small></div>`);
  }
  pulled[key] = msgs[msgs.length - 1].id;
  box.scrollTop = box.scrollHeight;
}
window.openChat = async id => { selCust = id; $('#chat-body').innerHTML = ''; delete pulled['#chat-body' + id]; $('#chat-form').classList.remove('hidden'); await loadInbox(); };
window.botOn = async (id, on) => { await api(`/api/customers/${id}/bot`, { method: 'POST', body: { on } }); toast(on ? 'البوت رجع يرد' : 'البوت وقف، إنت بترد دلوقتي'); loadInbox(); };
$('#chat-form').onsubmit = async e => { e.preventDefault(); const t = $('#chat-input').value.trim(); if (!t) return; $('#chat-input').value = ''; await api(`/api/customers/${selCust}/reply`, { method: 'POST', body: { text: t } }); loadInbox(); };

// ===== المنيو =====
let MENU = { categories: [], items: [] };
async function loadMenu() {
  MENU = await api('/api/menu');
  if (document.activeElement !== $('#glossary')) $('#glossary').value = MENU.glossary || '';
  $('#img-count').textContent = `(${MENU.items.filter(i => i.image).length} من ${MENU.items.length} صنف ليهم صورة)`;
  $('#menu-list').innerHTML = MENU.categories.map(c => {
    const its = MENU.items.filter(i => i.category_id === c.id);
    return `<div class="cat-block"><h3><span>${c.emoji} ${esc(c.name)}</span><span><button class="small ghost" onclick="editCat(${c.id})">تعديل</button></span></h3>
    <table><tr><th>الصنف</th><th>السعر</th><th>التكلفة</th><th>هامش الربح</th><th>متاح</th><th>عرض أب سيل</th><th></th></tr>
    ${its.map(i => `<tr><td><div class="item-cell"><label class="thumb-up" title="دوس هنا عشان ترفع أو تغير صورة الصنف">${i.image ? `<img class="thumb" src="proofs/${i.image}">` : '<span class="thumb none">📷<small>ارفع صورة</small></span>'}<input type="file" accept="image/*" hidden onchange="upImg(${i.id},this)"></label><div><b>${esc(i.name)}</b><br><small class="muted">${esc(i.description)}</small></div></div></td><td>${money(i.price)}</td><td>${money(i.cost)}</td>
      <td>${money(i.price - i.cost)} (${i.price ? Math.round((i.price - i.cost) / i.price * 100) : 0}%)</td><td>${i.available ? '✅' : '❌'}</td><td>${i.is_upsell ? '⭐' : ''}</td>
      <td><button class="small ghost" onclick="editItem(${i.id})">تعديل</button></td></tr>`).join('')}</table></div>`;
  }).join('');
}
// رفع صورة الصنف بضغطة واحدة من جدول المنيو
window.upImg = async (id, input) => {
  const f = input.files[0]; if (!f) return;
  const fd = new FormData(); fd.append('image', f);
  await api(`/api/items/${id}/image`, { method: 'POST', body: fd });
  toast('الصورة اترفعت ✅ البوت هيبعتها لما حد يطلب الصنف ده'); loadMenu();
};
function modal(html, onOk) {
  $('#modal-body').innerHTML = html; $('#modal').classList.remove('hidden');
  $('#modal-ok').onclick = async () => { await onOk(); $('#modal').classList.add('hidden'); loadMenu(); };
  $('#modal-cancel').onclick = () => $('#modal').classList.add('hidden');
}
const val = id => document.getElementById(id).value;
window.editCat = id => {
  const c = MENU.categories.find(x => x.id === id) || { name: '', emoji: '', sort: MENU.categories.length + 1, active: 1 };
  modal(`<h3>${id ? 'تعديل قسم' : 'قسم جديد'}</h3><label>الاسم<input id="f-name" value="${esc(c.name)}"></label><label>إيموجي<input id="f-emoji" value="${esc(c.emoji)}"></label><label>الترتيب<input id="f-sort" type="number" value="${c.sort}"></label>
    ${id ? `<button type="button" class="danger small" onclick="if(confirm('تمسح القسم وكل أصنافه؟')) api('/api/categories/${id}',{method:'DELETE'}).then(()=>{$('#modal').classList.add('hidden');loadMenu()})">مسح القسم</button>` : ''}`,
    () => api('/api/categories', { method: 'POST', body: { id, name: val('f-name'), emoji: val('f-emoji'), sort: +val('f-sort'), active: 1 } }));
};
window.editItem = id => {
  const i = MENU.items.find(x => x.id === id) || { category_id: MENU.categories[0]?.id, name: '', description: '', price: 0, cost: 0, available: 1, is_upsell: 0, sort: 0 };
  modal(`<h3>${id ? 'تعديل صنف' : 'صنف جديد'}</h3>
    <label>القسم<select id="f-cat">${MENU.categories.map(c => `<option value="${c.id}" ${c.id === i.category_id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
    <label>الاسم<input id="f-name" value="${esc(i.name)}"></label><label>الوصف<input id="f-desc" value="${esc(i.description)}"></label>
    <label>📷 صورة الصنف (البوت بيبعتها للعميل أول ما يختاره)
      <div class="img-pick">${i.image ? `<img class="thumb big" src="proofs/${i.image}">` : ''}<input type="file" id="f-img" accept="image/*">
      ${i.image ? `<button type="button" class="small ghost" onclick="api('/api/items/${id}/image',{method:'DELETE'}).then(()=>{$('#modal').classList.add('hidden');loadMenu()})">شيل الصورة</button>` : ''}</div></label>
    <label>سعر البيع<input id="f-price" type="number" value="${i.price}"></label><label>التكلفة عليك (عشان صافي الربح)<input id="f-cost" type="number" value="${i.cost}"></label>
    <label><span><input type="checkbox" id="f-av" ${i.available ? 'checked' : ''}> متاح</span></label>
    <label><span><input type="checkbox" id="f-up" ${i.is_upsell ? 'checked' : ''}> البوت يرشحه الأول (قبل الأكتر مبيعا) في الحلو والإضافات</span></label>
    <h4>المكونات (بتتخصم من المخزون مع كل أوردر)</h4><div id="recipe-rows"></div>
    <button type="button" class="small ghost" onclick="addRecipeRow()">+ مكون</button><br><br>
    ${id ? `<button type="button" class="danger small" onclick="if(confirm('تمسح الصنف؟')) api('/api/items/${id}',{method:'DELETE'}).then(()=>{$('#modal').classList.add('hidden');loadMenu()})">مسح الصنف</button>` : ''}`,
    async () => { const saved = await api('/api/items', { method: 'POST', body: { id, category_id: +val('f-cat'), name: val('f-name'), description: val('f-desc'), price: +val('f-price'), cost: +val('f-cost'), available: $('#f-av').checked, is_upsell: $('#f-up').checked, sort: i.sort } });
      const rows = [...document.querySelectorAll('#recipe-rows .recipe-row')].map(r => ({ ingredient_id: +r.querySelector('select').value, qty: +r.querySelector('input').value }));
      if (id) await api(`/api/items/${id}/recipe`, { method: 'POST', body: { recipe: rows } });
      const file = $('#f-img').files[0];
      const itemId = id || saved?.id || (await api('/api/menu')).items.filter(x => x.name === val('f-name')).pop()?.id;
      if (file && itemId) { const fd = new FormData(); fd.append('image', file); await api(`/api/items/${itemId}/image`, { method: 'POST', body: fd }); } });
  (async () => { if (!ING.length) ING = (await api('/api/inventory')).ingredients; const rec = id ? await api(`/api/items/${id}/recipe`) : []; rec.forEach(r => addRecipeRow(r.ingredient_id, r.qty)); })();
};
window.addRecipeRow = (ing, qty = '') => document.getElementById('recipe-rows').insertAdjacentHTML('beforeend',
  `<div class="recipe-row"><select>${ING.map(i => `<option value="${i.id}" ${i.id === ing ? 'selected' : ''}>${esc(i.name)} (${esc(i.unit)})</option>`).join('')}</select><input type="number" step="0.01" value="${qty}"></div>`);
$('#add-cat').onclick = () => editCat(0);
$('#save-glossary').onclick = async () => { await api('/api/settings', { method: 'POST', body: { bot_glossary: $('#glossary').value } }); toast('اتحفظ ✅ البوت هيرد بيها'); };
$('#add-item').onclick = () => editItem(0);


// ===== المخزون =====
let ING = [];
async function loadStock() {
  const r = await api('/api/inventory');
  ING = r.ingredients;
  $('#b-stock').textContent = ING.filter(i => ['low', 'out'].includes(i.status)).length || '';
  if (current !== 'stock') return;
  const ST = { ok: ['تمام', 'st-ok'], low: ['قرب يخلص', 'st-low'], out: ['خلص', 'st-out'], over: ['زيادة عن اللزوم', 'st-over'] };
  $('#stock-table').innerHTML = `<table><tr><th>المكون</th><th>الرصيد</th><th></th><th>استهلاك اليوم</th><th>متوسط/يوم</th><th>يكفي</th><th>الحالة</th><th>اطلب</th><th>أكتر أصناف بتستخدمه</th><th></th></tr>
  ${ING.map(i => { const pct = Math.min(100, i.perDay ? i.stock / (i.perDay * 14) * 100 : 60);
    return `<tr><td><b>${esc(i.name)}</b></td><td>${i.stock} ${esc(i.unit)}</td><td><div class="bar"><i class="${i.status}" style="width:${pct}%"></i></div></td>
    <td>${i.today}</td><td>${i.perDay}</td><td>${i.daysLeft === null ? '-' : i.daysLeft + ' يوم'}</td><td class="${ST[i.status][1]}">${ST[i.status][0]}</td>
    <td>${i.reorder ? i.reorder + ' ' + esc(i.unit) : ''}</td><td><small>${i.topItems.map(t => esc(t.name)).join('، ')}</small></td>
    <td><button class="small" onclick="restock(${i.id},'restock')">+ توريد</button> <button class="small ghost" onclick="restock(${i.id},'count')">جرد</button> <button class="small ghost" onclick="editIng(${i.id})">✏️</button></td></tr>`; }).join('')}</table>`;
  const al = await api('/api/alerts');
  $('#alerts').innerHTML = al.map(a => `<div class="tip"><span class="svc">${a.created_at.slice(5, 16)} ${a.sent ? '· اتبعت ✅' : '· متبعتش (اربط واتساب واكتب رقم المالك)'}</span><div style="white-space:pre-wrap">${esc(a.text)}</div></div>`).join('') || '<p class="muted">مفيش تنبيهات</p>';
  $('#moves').innerHTML = r.moves.length ? `<table>${r.moves.map(m => `<tr><td>${m.created_at.slice(5, 16)}</td><td>${esc(m.name)}</td><td>${m.qty > 0 ? '+' : ''}${Math.round(m.qty * 100) / 100} ${esc(m.unit)}</td><td>${m.reason === 'count' ? 'جرد' : 'توريد'}</td></tr>`).join('')}</table>` : '<p class="muted">لسه مفيش</p>';
}
window.restock = async (id, mode) => {
  const i = ING.find(x => x.id === id);
  const q = prompt(mode === 'count' ? `الرصيد الفعلي لـ ${i.name} بعد الجرد (${i.unit})` : `الكمية اللي وصلت من ${i.name} (${i.unit})`);
  if (q === null || q === '') return;
  await api(`/api/ingredients/${id}/stock`, { method: 'POST', body: { qty: +q, mode } }); toast('اتسجل ✅'); loadStock();
};
window.editIng = id => {
  const i = ING.find(x => x.id === id) || { name: '', unit: 'كجم', stock: 0, low_threshold: 0, unit_cost: 0 };
  modal(`<h3>${id ? 'تعديل مكون' : 'مكون جديد'}</h3><label>الاسم<input id="f-name" value="${esc(i.name)}"></label><label>الوحدة<input id="f-unit" value="${esc(i.unit)}"></label>
    ${id ? '' : `<label>الرصيد الحالي<input id="f-stock" type="number" value="0"></label>`}<label>نبهني لما يوصل لـ<input id="f-low" type="number" value="${i.low_threshold}"></label>
    <label>تكلفة الوحدة (ج)<input id="f-cost" type="number" value="${i.unit_cost}"></label>
    ${id ? `<button type="button" class="danger small" onclick="if(confirm('تمسح المكون؟')) api('/api/ingredients/${id}',{method:'DELETE'}).then(()=>{$('#modal').classList.add('hidden');loadStock()})">مسح</button>` : ''}`,
    () => api('/api/ingredients', { method: 'POST', body: { id, name: val('f-name'), unit: val('f-unit'), stock: id ? 0 : +val('f-stock'), low_threshold: +val('f-low'), unit_cost: +val('f-cost') } }).then(loadStock));
};
$('#add-ing').onclick = () => editIng(0);

// ===== العروض =====
async function loadOffers() {
  if (!MENU.items.length) MENU = await api('/api/menu');
  const offs = await api('/api/offers');
  $('#offers-list').innerHTML = offs.map(o => {
    const full = o.kind === 'combo' ? o.comps.reduce((s, c) => s + (c.price || 0) * c.qty, 0) : o.item?.price;
    const price = o.kind === 'combo' ? o.price : Math.round(o.item?.price * (1 - o.discount_pct / 100));
    const cost = o.kind === 'combo' ? o.comps.reduce((s, c) => s + (c.cost || 0) * c.qty, 0) : o.item?.cost;
    return `<div class="offer ${o.active ? '' : 'off'}"><div><b>${o.kind === 'combo' ? '🎁' : '🏷️'} ${esc(o.name)}</b> ${o.active ? '' : '<span class="tag">متوقف</span>'}<br>
      <small class="muted">${o.kind === 'combo' ? o.comps.map(c => `${c.qty}× ${esc(c.name)}`).join(' + ') : `خصم ${o.discount_pct}% على ${esc(o.item?.name)}`}</small><br>
      <small>السعر <b>${price} ج</b> بدل ${full} ج · ربحك في الواحد ${Math.round(price - cost)} ج · اتباع ${o.sold} مرة</small></div>
      <div><button class="small ghost" onclick="toggleOffer(${o.id},${o.active ? 0 : 1})">${o.active ? 'إيقاف' : 'تشغيل'}</button> <button class="small danger" onclick="delOffer(${o.id})">مسح</button></div></div>`;
  }).join('') || '<p class="muted">مفيش عروض لسه</p>';
  window._offers = offs;
}
window.toggleOffer = async (id, active) => { const o = _offers.find(x => x.id === id); await api('/api/offers', { method: 'POST', body: { ...o, components: JSON.parse(o.components), active: !!active } }); loadOffers(); };
window.delOffer = async id => { if (confirm('تمسح العرض؟')) { await api(`/api/offers/${id}`, { method: 'DELETE' }); loadOffers(); } };
const itemOptions = sel => MENU.items.map(i => `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(i.name)} (${i.price})</option>`).join('');
window.newCombo = (preset = {}) => {
  const comps = preset.components || [{ item_id: MENU.items[0].id, qty: 1 }, { item_id: MENU.items[1].id, qty: 1 }];
  modal(`<h3>كومبو جديد</h3><label>اسم الكومبو<input id="f-name" value="${esc(preset.name || '')}"></label>
    <div id="combo-rows">${comps.map(c => `<div class="recipe-row"><select class="c-item">${itemOptions(c.item_id)}</select><input class="c-qty" type="number" value="${c.qty}"></div>`).join('')}</div>
    <button type="button" class="small ghost" onclick="document.getElementById('combo-rows').insertAdjacentHTML('beforeend', '<div class=&quot;recipe-row&quot;><select class=&quot;c-item&quot;>'+itemOptions()+'</select><input class=&quot;c-qty&quot; type=&quot;number&quot; value=&quot;1&quot;></div>')">+ صنف</button>
    <label>سعر الكومبو<input id="f-price" type="number" value="${preset.price || ''}"></label><label>وصف قصير<input id="f-desc" value="${esc(preset.description || '')}"></label>`,
    () => api('/api/offers', { method: 'POST', body: { name: val('f-name'), kind: 'combo', price: +val('f-price'), description: val('f-desc'),
      components: [...document.querySelectorAll('#combo-rows .recipe-row')].map(r => ({ item_id: +r.querySelector('.c-item').value, qty: +r.querySelector('.c-qty').value })) } }).then(loadOffers));
};
window.newDiscount = (preset = {}) => modal(`<h3>خصم على صنف</h3><label>الصنف<select id="f-item">${itemOptions(preset.item_id)}</select></label>
  <label>نسبة الخصم %<input id="f-pct" type="number" value="${preset.pct || 10}"></label><label>اسم العرض<input id="f-name" value="${esc(preset.name || 'عرض النهارده')}"></label>`,
  () => api('/api/offers', { method: 'POST', body: { name: val('f-name'), kind: 'discount', item_id: +val('f-item'), discount_pct: +val('f-pct') } }).then(loadOffers));
$('#add-combo').onclick = () => newCombo();
$('#add-disc').onclick = () => newDiscount();

// ===== التوصيات =====
async function loadRecs() {
  if (!MENU.items.length) MENU = await api('/api/menu');
  const r = await api('/api/recommendations');
  window._recs = r;
  const tr = t => t === null ? '<span class="tag">جديد</span>' : t > 0 ? `<span class="st-ok">▲ ${t}%</span>` : t < 0 ? `<span class="st-out">▼ ${-t}%</span>` : '';
  const card = (title, html) => `<div class="rec-card"><h3>${title}</h3>${html}</div>`;
  const b = r.basis || {};
  $('#recs-body').innerHTML = `<div class="basis"><span class="pill dark">من الداتا الحقيقية</span> الاقتراحات دي محسوبة من <b>${b.n30 || 0}</b> طلب في آخر 30 يوم (${b.n7 || 0} منهم الأسبوع ده) لـ <b>${b.customers || 0}</b> عميل. كل ما الطلبات تزيد، الاقتراحات بتبقى أدق.</div><div class="kpis">
      <div class="kpi main">ترشيحات البوت اتقبلت<b>${r.ups.shown ? Math.round(r.ups.acc / r.ups.shown * 100) : 0}%</b><small>${r.ups.acc} من ${r.ups.shown} · زودت ${Math.round(r.ups.revenue)} ج</small></div>
      <div class="kpi">عملاء رجعوا تاني<b>${r.repeat.t ? Math.round(r.repeat.r / r.repeat.t * 100) : 0}%</b></div>
      <div class="kpi">عملاء مطلبوش من شهر<b>${r.inactive}</b></div>
      <div class="kpi">أضعف يوم<b>${r.weakDay ? r.weakDay.day : '-'}</b></div>
      <div class="kpi">ساعات الذروة<b>${r.hours.map(h => h.h + ':00').join(' / ') || '-'}</b></div></div>
    <div class="recs">
    ${card('🏆 الأكتر طلبا الأسبوع ده', `<table><tr><th>الصنف</th><th>العدد</th><th>عن الأسبوع اللي فات</th><th>ربح</th></tr>${r.top.map(t => `<tr><td>${esc(t.name)}</td><td>${t.qty}</td><td>${tr(t.trend)}</td><td>${Math.round(t.profit)} ج</td></tr>`).join('')}</table>`)}
    ${card('⚠️ لازم تطلبه قبل ما يخلص', r.low.length ? r.low.map(l => `<div class="tip"><b>${esc(l.name)}: فاضل ${l.stock} ${esc(l.unit)}</b>${l.daysLeft !== null ? `يكفي حوالي ${l.daysLeft} يوم. ` : ''}${l.reorder ? `اطلب ${l.reorder} ${esc(l.unit)} تغطي أسبوع.` : ''}<br><small>بيستخدمه: ${l.topItems.map(t => esc(t.name)).join('، ')}</small></div>`).join('') : '<p class="muted">المخزون تمام 👌</p>')}
    ${card('🎁 كومبوهات مقترحة (أصناف الناس بتطلبها مع بعض)', r.pairs.length ? r.pairs.map((p, i) => `<div class="tip"><b>${esc(p.nx)} + ${esc(p.ny)}</b>اتطلبوا مع بعض ${p.n} مرة${p.pct ? ` (${p.pct}% من اللي طلبوا ${esc(p.nx)} طلبوا ${esc(p.ny)} معاه)` : ''}. كومبو بـ <b style="display:inline">${p.price} ج</b> بدل ${p.full} (ربحك ${Math.round(p.profit)} ج).
      <br><button class="small" onclick="newCombo({name:'كومبو ${esc(p.nx)} + ${esc(p.ny)}',price:${p.price},components:[{item_id:${p.x},qty:1},{item_id:${p.y},qty:1}]})">اعمل الكومبو ده</button></div>`).join('') : '<p class="muted">محتاجين أوردرات أكتر عشان نطلع أنماط</p>')}
    ${card('🔥 أصناف طالعة', r.rising.length ? r.rising.map(t => `<div class="tip"><b>${esc(t.name)}</b>من ${t.prev} لـ ${t.qty} في أسبوع. زود مكوناته، وخليه البوت يرشحه.</div>`).join('') : '<p class="muted">مفيش تغيير كبير</p>')}
    ${card('💤 أصناف واقفة', r.slow.length ? `<p class="muted">اتباعت مرة أو أقل في الأسبوع. اعمل عليها عرض، أو دخلها في كومبو، أو شيلها من المنيو.</p>` + r.slow.map(t => `<div class="tip"><b>${esc(t.name)} (${t.qty})</b><button class="small ghost" onclick="newDiscount({item_id:${t.id},pct:15,name:'عرض ${esc(t.name)}'})">خصم 15%</button></div>`).join('') : '<p class="muted">كله ماشي</p>')}
    ${card('📦 مكونات زيادة عن اللزوم', r.over.length ? r.over.map(o => `<div class="tip"><b>${esc(o.name)}: ${o.stock} ${esc(o.unit)} (يكفي ${o.daysLeft} يوم)</b>اعمل عرض على أصناف بتستخدمه عشان يتصرف قبل ما يبوظ.</div>`).join('') + (r.overItems.length ? `<small>أصناف ممكن تعمل عليها عرض: ${r.overItems.map(i => esc(i.name)).join('، ')}</small>` : '') : '<p class="muted">مفيش</p>')}
    ${card('💰 أعلى هامش ربح (ادفع فيها)', `<table><tr><th>الصنف</th><th>هامش</th><th>اتباع</th></tr>${r.margin.map(t => `<tr><td>${esc(t.name)}</td><td>${Math.round((t.price - t.cost) / t.price * 100)}%</td><td>${t.qty}</td></tr>`).join('')}</table><p class="muted">دي أصناف كل ما تبيع منها أكتر تكسب أكتر: حطها أول المنيو وفي الإعلانات.</p>`)}
    ${card('🎬 نصايح تسويق (خدمات الوكالة)', r.marketing.map((m, i) => `<div class="tip"><span class="svc">${esc(m.service)}</span><b>${esc(m.title)}</b>${esc(m.body)}<br><button class="small" onclick="agency(${i})">اطلبها من الوكالة</button></div>`).join(''))}
    </div>`;
}
window.agency = async i => {
  const m = _recs.marketing[i];
  const r = await api('/api/agency/request', { method: 'POST', body: m });
  if (r.sent) toast('الطلب وصل للوكالة ✅'); else if (r.link) window.open(r.link); else toast('اكتب رقم الوكالة في الإعدادات');
};
$('#send-weekly').onclick = async () => { const r = await api('/api/report/weekly', { method: 'POST' }); toast(r.sent ? 'اتبعت ✅' : 'اتسجل، بس متبعتش: اربط واتساب واكتب رقم المالك'); };

// ===== الشكاوى =====
const KIND = { complaint: '🚨 شكوى', cancel_request: '❌ طلب إلغاء', low_rating: '⭐ تقييم وحش', change_request: '✏️ طلب تعديل', refund_needed: '💸 رجوع فلوس تحويل', payment_problem: '💳 مشكلة في التحويل' };
let TICKETS = [];
const OST = { awaiting_proof: 'مستني الإيصال', payment_review: 'بنراجع الدفع', new: 'جديد', accepted: 'المطبخ استلمه', cooking: 'بيتجهز', ready: 'جاهز', out_for_delivery: 'مع الطيار', delivered: 'اتسلم', cancelled: 'ملغي', refused: 'اترفض' };
const RES = { cancel_order: 'اتلغى', refund: 'اتلغى ورجعناله فلوسه', credit: 'خصم على الجاي', redeliver: 'إعادة توصيل', keep: 'الأوردر مكمل', resolved: 'اتحلت' };
async function loadTickets() {
  TICKETS = await api('/api/complaints');
  $('#b-tickets').textContent = TICKETS.filter(t => t.status === 'open').length || '';
  if (current !== 'tickets') return;
  $('#tickets-list').innerHTML = TICKETS.map(t => `<div class="offer ${t.status === 'open' ? '' : 'off'}"><div>
    <b>${KIND[t.kind] || t.kind}</b> · ${esc(t.cname || '')} ${esc(t.phone)} ${t.code ? `· أوردر ${t.code} (${t.total} ج، ${PAY[t.payment_method] || ''}${t.payment_status === 'paid' ? ' مدفوع' : ''}، حالته ${OST[t.ostatus] || t.ostatus})` : ''}<br>
    ${t.text ? `<div class="notes" style="display:inline-block">${esc(t.text)}</div>` : ''} ${t.image ? `<a href="proofs/${t.image}" target="_blank">📷 الصورة</a>` : ''}
    <small class="muted"> ${t.created_at.slice(5, 16)}${t.status !== 'open' ? ` · اتحلت: ${esc(t.resolution.replace(/^(\w+)/, m => RES[m] || m))}` : ''}</small></div>
    ${t.status === 'open' ? `<div class="acts" style="display:flex;gap:5px;flex-wrap:wrap;max-width:420px">
      <button class="small ghost" onclick="openChatFromTicket(${t.customer_id})">💬 المحادثة</button>
      ${t.kind === 'payment_problem' && t.ostatus === 'payment_review' ? `<button class="small" onclick="pay(${t.order_id},true)">✅ اتحلت، الفلوس وصلت</button>` : ''}
      ${t.code ? `<button class="small danger" onclick="resolveT(${t.id},'cancel_order')">إلغاء الأوردر</button>` : ''}
      ${t.code && ['paid', 'review'].includes(t.payment_status) ? `<button class="small danger" onclick="resolveT(${t.id},'refund')">إلغاء + رد الفلوس</button>` : ''}
      ${t.kind === 'cancel_request' ? `<button class="small ghost" onclick="resolveT(${t.id},'keep')">الأوردر مكمل</button>` : ''}
      <button class="small" onclick="resolveT(${t.id},'credit')">🎁 خصم على الجاي</button>
      <button class="small" onclick="resolveT(${t.id},'redeliver')">🛵 إعادة توصيل</button>
      <button class="small ghost" onclick="resolveT(${t.id},'resolved')">اتحلت (رسالة مني)</button></div>` : ''}</div>`).join('') || '<p class="muted">مفيش شكاوى 🎉</p>';
}
window.resolveT = async (id, action) => {
  let amount = 0, message = '';
  if (action === 'credit') { amount = prompt('قيمة الخصم على الأوردر الجاي (ج)', '30'); if (!amount) return; }
  if (action === 'refund') { const t = TICKETS.find(x => x.id === id); amount = prompt('المبلغ اللي هيرجع (ج)', t.total); if (!amount) return; }
  message = prompt('رسالة إضافية للعميل (اختياري)') || '';
  if (action === 'resolved' && !message) return toast('اكتب الرسالة اللي هتروح للعميل');
  await api(`/api/complaints/${id}/resolve`, { method: 'POST', body: { action, amount: +amount, message } }); toast('اتحلت ✅ والبوت رجع يرد على العميل'); refresh();
};
window.openChatFromTicket = cid => { document.querySelector('#tabs button[data-tab="inbox"]').click(); openChat(cid); };

// ===== العملاء: مجموعات (بطلوا يطلبوا، دايمين، ...) + رسالة لمجموعة =====
let SEG = 'lapsed', CUST = null;
const SEG_ORDER = ['all', 'lapsed', 'loyal', 'recent', 'never'];
async function loadCustomers() {
  const d = $('#seg-days').value;
  CUST = await api(`/api/customers/segments?seg=${SEG}&days=${d}`);
  const c = CUST.counts;
  $('#cust-kpis').innerHTML = [
    ['كل اللي طلبوا', c.all.n, '', 'main'], [`بطلوا يطلبوا (${d} يوم)`, c.lapsed.n, 'دول اللي تبعتلهم "وحشتنا"'], ['دايمين (3 طلبات +)', c.loyal.n],
    ['كلمونا وماطلبوش', c.never.n], ['قالوا "وقف"', c.opted_out, 'مش هيوصلهم رسايل جماعية'],
  ].map(([l, v, s, cls]) => `<div class="kpi ${cls || ''}">${l}<b>${v}</b>${s ? `<small>${s}</small>` : ''}</div>`).join('');
  $('#seg-chips').innerHTML = SEG_ORDER.map(k => `<button type="button" class="${SEG === k ? 'active' : ''}" onclick="setSeg('${k}')">${c[k].label}<b>${c[k].n}</b></button>`).join('');
  const q = $('#cust-q').value.trim().toLowerCase();
  const rows = CUST.rows.filter(r => !q || String(r.name || '').toLowerCase().includes(q) || String(r.phone || '').includes(q));
  const ago = s => { if (!s) return '-'; const n = Math.round((Date.now() - new Date(s.replace(' ', 'T'))) / 864e5); return n <= 0 ? 'النهارده' : n === 1 ? 'امبارح' : `من ${n} يوم`; };
  $('#cust-table').innerHTML = rows.length ? `<table><tr><th>العميل</th><th>الموبايل</th><th>طلبات</th><th>دفع</th><th>آخر طلب</th><th>رسايل</th></tr>${rows.map(r => `<tr><td><b>${esc(r.name || 'عميل')}</b> ${r.orders_count >= 3 ? '<span class="tag gold">دايم</span>' : ''}</td><td class="num">${esc(r.phone)}</td><td>${r.orders_count}</td><td>${money(r.total_spent)}</td><td>${ago(r.last_at)}</td>
    <td>${r.no_marketing ? `<span class="tag warn">قال وقف</span> <button class="small ghost" onclick="mkt(${r.id},1)">رجّع</button>` : r.last_promo_at && (Date.now() - new Date(r.last_promo_at.replace(' ', 'T'))) < 3 * 864e5 ? '<span class="tag">اتبعتله قريب</span>' : '<span class="tag blue">ينفع</span>'}</td></tr>`).join('')}</table>`
    : '<p class="empty">مفيش عملاء في المجموعة دي</p>';
  // تبعت لمين
  const cur = $('#bc-seg').value || 'lapsed';
  $('#bc-seg').innerHTML = SEG_ORDER.map(k => `<option value="${k}" ${k === cur ? 'selected' : ''}>${c[k].label} (${c[k].sendable} ينفع نبعتلهم)</option>`).join('');
  $('#bc-cap').textContent = CUST.cap;
  bcPreview();
  const ST = { queued: ['مستنية', ''], sending: ['بتتبعت', 'blue'], done: ['خلصت', 'green'], cancelled: ['اتوقفت', 'red'] };
  $('#bc-list').innerHTML = CUST.broadcasts.map(b => `<div class="bc-row"><div class="tx"><b>${b.kind === 'winback' ? 'وحشتنا (أوتوماتيك)' : esc(c[b.segment]?.label || b.segment)}</b> <span class="pill ${ST[b.status]?.[1] || ''}">${ST[b.status]?.[0] || b.status}</span><br>
    <small class="muted">${esc(b.created_at.slice(5, 16))} · اتبعت ${b.sent} من ${b.total}${b.failed ? ` · فشل ${b.failed}` : ''}</small>${b.note ? `<br><small class="st-low">${esc(b.note)}</small>` : ''}
    <div class="muted" style="white-space:pre-wrap;font-size:13.5px">${esc(b.text.slice(0, 120))}${b.text.length > 120 ? '…' : ''}</div></div>
    ${['queued', 'sending'].includes(b.status) ? `<button class="small danger" onclick="bcCancel(${b.id})">وقفها</button>` : ''}</div>`).join('') || '<p class="muted">لسه مبعتش رسايل جماعية</p>';
  if (document.activeElement?.closest?.('#wb-text,#wb-days,#wb-daily') == null && !loadCustomers.wbDirty) {
    $('#wb-on').checked = CUST.winback.on; $('#wb-days').value = CUST.winback.days; $('#wb-daily').value = CUST.winback.daily; $('#wb-text').value = CUST.winback.text;
  }
}
window.setSeg = s => { SEG = s; if (CUST?.counts[s]) $('#bc-seg').value = s; loadCustomers(); };
window.mkt = async (id, on) => { await api(`/api/customers/${id}/marketing`, { method: 'POST', body: { on: !!on } }); loadCustomers(); };
window.bcCancel = async id => { if (confirm('توقف الرسالة؟ اللي اتبعت اتبعت، والباقي مش هيتبعت.')) { await api(`/api/broadcasts/${id}/cancel`, { method: 'POST' }); loadCustomers(); } };
function bcPreview() {
  const k = $('#bc-seg').value, n = CUST?.counts[k]?.sendable || 0, cap = CUST?.cap || 150;
  const t = $('#bc-text').value.trim();
  $('#bc-preview').innerHTML = !n ? 'مفيش حد في المجموعة دي ينفع نبعتله دلوقتي.' : `هتروح لـ <b>${n}</b> عميل. ${n > cap ? `أول ${cap} النهارده والباقي بكرة.` : ''} هتاخد حوالي <b>${Math.ceil(Math.min(n, cap) * 11.5 / 60)}</b> دقيقة.`
    + (t ? `<div class="tip" style="white-space:pre-wrap;margin-top:8px">${esc(t.replace(/\{name\}|\{الاسم\}/g, 'أحمد'))}\n\n<small class="muted">لو مش عايز رسايل زي دي تاني ابعت وقف</small></div>` : '');
}
$('#bc-seg').onchange = bcPreview; $('#bc-text').oninput = bcPreview;
$('#seg-days').onchange = () => loadCustomers();
$('#cust-q').oninput = () => loadCustomers();
['#wb-text', '#wb-days', '#wb-daily', '#wb-on'].forEach(s => $(s).addEventListener('input', () => { loadCustomers.wbDirty = true; }));
$('#bc-send').onclick = async () => {
  const k = $('#bc-seg').value, n = CUST?.counts[k]?.sendable || 0, text = $('#bc-text').value.trim();
  if (text.length < 5) return toast('اكتب الرسالة الأول');
  if (!confirm(`هتتبعت لـ ${n} عميل، واحدة واحدة. متأكد؟`)) return;
  const r = await api('/api/broadcasts', { method: 'POST', body: { segment: k, days: +$('#seg-days').value, text } });
  toast(`بدأت ✅ ${r.total} رسالة`); $('#bc-text').value = ''; loadCustomers();
};
$('#wb-save').onclick = async () => {
  await api('/api/settings', { method: 'POST', body: { winback_on: $('#wb-on').checked ? '1' : '0', winback_days: $('#wb-days').value, winback_daily: $('#wb-daily').value, winback_text: $('#wb-text').value } });
  loadCustomers.wbDirty = false; toast($('#wb-on').checked ? 'اتحفظ ✅ هتتبعت كل يوم الساعة 1' : 'اتحفظ ✅ (مقفولة)'); loadCustomers();
};

// ===== النهاردة =====
const fmt = v => Math.round(+v || 0).toLocaleString('en-US');
async function loadToday() {
  const d = new Date().toLocaleDateString('en-CA');
  const [r, orders] = await Promise.all([api('/api/reports/day?date=' + d), ORDERS.length ? ORDERS : api('/api/orders')]);
  const t = r.totals, p = r.prev || { sales: 0, orders: 0 };
  const pct = (a, b) => b ? Math.round((a - b) / b * 100) : null;
  const dSales = pct(t.sales, p.sales), now = new Date();
  $('#today-sub').textContent = `${DAYS_AR[now.getDay()]} ${now.getDate()}/${now.getMonth() + 1} · آخر تحديث ${now.toLocaleTimeString('ar-EG', { hour: 'numeric', minute: '2-digit' })}`;
  const live = { review: 0, new: 0, kitchen: 0, out: 0, ready: 0 };
  for (const o of orders) { const k = ['payment_review', 'awaiting_proof'].includes(o.status) ? 'review' : o.status === 'new' ? 'new' : ['accepted', 'cooking'].includes(o.status) ? 'kitchen' : o.status === 'out_for_delivery' ? 'out' : o.status === 'ready' ? 'ready' : null; if (k) live[k]++; }
  const liveN = Object.values(live).reduce((a, b) => a + b, 0);
  // محتاج منك دلوقتي
  const need = [];
  for (const o of orders) {
    const age = ageMinOf(o);
    if (o.status === 'payment_review') need.push({ cls: 'red', m: age, t: `${o.code} مستني تأكيد التحويل`, s: `${esc(o.cust_name || o.cname || '')} · ${money(o.total)}`, tab: 'orders' });
    else if (o.status === 'new' && age >= 3) need.push({ cls: 'red', m: age, t: `${o.code} محدش قبله`, s: esc(o.cust_name || o.cname || ''), tab: 'orders' });
    else if (['accepted', 'cooking'].includes(o.status) && age >= LATE.cooking) need.push({ cls: 'amber', m: age, t: `${o.code} متأخر في المطبخ`, s: 'العميل ممكن يسأل', tab: 'orders' });
  }
  const openT = TICKETS.filter(x => x.status === 'open');
  if (openT.length) need.push({ cls: 'amber', m: openT.length, unit: 'شكوى', t: `${openT.length} شكوى مفتوحة`, s: KIND[openT[0].kind] || '', tab: 'tickets' });
  const low = ING.filter(i => ['low', 'out'].includes(i.status));
  if (low.length) need.push({ cls: '', m: low.length, unit: 'صنف', t: `${low.map(i => i.name).slice(0, 3).join('، ')} قرب يخلص`, s: 'اطلب من المورد', tab: 'stock' });
  // الساعات
  const hrs = {}; r.hours.forEach(h => hrs[+h.h] = h.n); const ph = {}; (r.prevHours || []).forEach(h => ph[+h.h] = h.n);
  const open = +(SET.opening_hour || 12), close = +(SET.closing_hour || 24) || 24;
  const span = []; for (let h = open; h !== close % 24 && span.length < 24; h = (h + 1) % 24) span.push(h);
  if (!span.length) for (let h = 0; h < 24; h++) span.push(h);
  const maxH = Math.max(1, ...span.map(h => Math.max(hrs[h] || 0, ph[h] || 0)));
  const peak = span.reduce((a, h) => (hrs[h] || 0) > (hrs[a] || 0) ? h : a, span[0]);
  const hl = h => `${h % 12 || 12}${h < 12 ? 'ص' : 'م'}`;
  // الدفع
  const PC = { cash: '#111827', instapay: '#8b5cf6', vodafone_cash: '#ef4444' };
  const payTot = r.pay.reduce((s, x) => s + x.n, 0);
  let acc = 0; const grad = r.pay.map(x => { const a = acc; acc += x.n / payTot * 360; return `${PC[x.payment_method] || '#9ca3af'} ${a}deg ${acc}deg`; }).join(',');
  const target = r.target, prep = r.kitchen?.prep;
  const late = orders.filter(o => ['accepted', 'cooking'].includes(o.status) && ageMinOf(o) >= LATE.cooking).length;
  const recs = window._recs || (window._recs = await api('/api/recommendations').catch(() => null));
  const tip = recs?.pairs?.[0] ? `<b>${esc(recs.pairs[0].nx)} + ${esc(recs.pairs[0].ny)}</b> اتطلبوا مع بعض ${recs.pairs[0].n} مرة الشهر ده. اعملهم كومبو بـ ${recs.pairs[0].price} ج.`
    : recs?.slow?.[0] ? `<b>${esc(recs.slow[0].name)}</b> واقف الأسبوع ده. جرب خصم 15% عليه.` : 'لسه بنجمع داتا. أول ما الطلبات تزيد هتظهر اقتراحات هنا.';
  $('#today-body').innerHTML = `
    <div class="card span-5"><div class="lbl">مبيعات النهارده</div><div class="big-num">${fmt(t.sales)}<small>ج</small></div>
      <div style="margin:6px 0 14px">${dSales === null ? '<span class="muted">مفيش مقارنة لسه</span>' : `<span class="${dSales >= 0 ? 'up' : 'down'}"><b>${dSales >= 0 ? '▲' : '▼'} ${Math.abs(dSales)}%</b></span> <span class="muted">عن ${DAYS_AR[now.getDay()]} اللي فات (${fmt(p.sales)} ج)</span>`}</div>
      ${target ? `<div class="lbl" style="display:flex;justify-content:space-between"><span>هدف اليوم ${fmt(target)} ج</span><b>${Math.min(999, Math.round(t.sales / target * 100))}%</b></div><div class="progress"><i style="width:${Math.min(100, t.sales / target * 100)}%"></i></div>` : `<div class="muted">حط هدف يومي من الإعدادات وهيظهر هنا قد إيه وصلت.</div>`}</div>
    <div class="card span-7"><div class="kpis" style="margin:0;grid-template-columns:repeat(3,1fr)">
      <div><div class="lbl">طلبات</div><div class="mid-num">${t.orders}</div><div class="muted">${p.orders ? `${pct(t.orders, p.orders) >= 0 ? '▲' : '▼'} ${Math.abs(pct(t.orders, p.orders))}% عن الأسبوع اللي فات` : ''}</div></div>
      <div><div class="lbl">متوسط الطلب</div><div class="mid-num">${fmt(t.orders ? t.sales / t.orders : 0)}<small> ج</small></div></div>
      <div><div class="lbl">ربح متوقع</div><div class="mid-num">${fmt(t.net_profit)}<small> ج</small></div><div class="muted">بعد تكلفة الأكل والطيارين</div></div></div></div>
    <div class="card span-4"><h3>الطلبات دلوقتي <span class="muted">${liveN} شغال</span></h3>
      <div class="seg">${[['review', '--s-review'], ['new', '--s-new'], ['kitchen', '--s-kitchen'], ['ready', '--s-ready'], ['out', '--s-out']].filter(([k]) => live[k]).map(([k, c]) => `<i style="flex:${live[k]};background:var(${c})"></i>`).join('') || '<i style="flex:1;background:var(--soft)"></i>'}</div>
      <div class="legend" style="margin-top:12px">${[['مراجعة الدفع', 'review', '--s-review'], ['جديد', 'new', '--s-new'], ['في المطبخ', 'kitchen', '--s-kitchen'], ['جاهز للاستلام', 'ready', '--s-ready'], ['مع الطيار', 'out', '--s-out']].map(([l, k, c]) => `<div><span><i style="background:var(${c})"></i>${l}</span><b>${live[k]}</b></div>`).join('')}</div>
      <br><button class="primary" style="width:100%" onclick="go('orders')">افتح الطلبات</button></div>
    <div class="card span-4"><h3>سرعة المطبخ</h3><div class="gauge"><svg viewBox="0 0 100 55"><path d="M8 50 A42 42 0 0 1 92 50" fill="none" stroke="#eef0f3" stroke-width="9" stroke-linecap="round"/>
      <path d="M8 50 A42 42 0 0 1 92 50" fill="none" stroke="${prep && prep > 15 ? '#ef4444' : '#22c55e'}" stroke-width="9" stroke-linecap="round" pathLength="100" stroke-dasharray="${Math.min(100, (prep || 0) / 30 * 100)} 100"/></svg><b>${prep ?? '-'}</b></div>
      <p class="muted" style="text-align:center;margin:4px 0 10px">متوسط دقايق التجهيز · الهدف 15</p>
      <div class="legend"><div><span>اتجهز النهارده</span><b>${r.kitchen?.n || 0}</b></div><div><span>متأخر دلوقتي</span><b class="${late ? 'down' : ''}">${late}</b></div></div></div>
    <div class="card span-4"><h3>محتاج منك دلوقتي <span class="muted">${need.length}</span></h3>${need.slice(0, 5).map(n => `<div class="need-row ${n.cls}" onclick="go('${n.tab}')" style="cursor:pointer"><div class="m">${n.unit ? n.m : ageNum(n.m)}<br><small>${n.unit || ageUnit(n.m)}</small></div><div class="tx"><b>${esc(n.t)}</b><small>${n.s}</small></div></div>`).join('') || '<p class="empty">كله تمام 👌</p>'}</div>
    <div class="card span-8"><h3>الطلبات كل ساعة <span class="muted">${(hrs[peak] || 0) ? `الذروة ${hl(peak)}` : ''}</span></h3><div class="hours">${span.map(h => `<div class="h ${h === peak && hrs[h] ? 'peak' : ''}"><b>${hrs[h] || ''}</b><i style="height:${(hrs[h] || 0) / maxH * 100}%"></i><small>${hl(h)}</small></div>`).join('')}</div></div>
    <div class="card span-4"><h3>الدفع</h3>${payTot ? `<div class="donut" style="background:conic-gradient(${grad})"><div><span><b>${payTot}</b><br><small>طلب</small></span></div></div><div class="legend">${r.pay.map(x => `<div><span><i style="background:${PC[x.payment_method] || '#9ca3af'}"></i>${PAY[x.payment_method] || x.payment_method}</span><b>${Math.round(x.n / payTot * 100)}%</b></div>`).join('')}</div>` : '<p class="empty">لسه مفيش</p>'}</div>
    <div class="card span-4"><h3>الأكتر طلبًا النهاردة</h3>${r.top.slice(0, 5).map((x, i) => `<div class="rank"><span class="n">${i + 1}</span><span class="nm">${esc(x.name)}</span><span class="v">${fmt(x.sales)} ج</span><span class="q">${x.qty}</span></div>`).join('') || '<p class="empty">لسه مفيش</p>'}</div>
    <div class="card span-4"><h3>عملاء النهاردة</h3><div class="mid-num">${r.cust?.n || 0}</div><div class="legend" style="margin-top:10px"><div><span><i style="background:var(--accent)"></i>رجعوا تاني</span><b>${(r.cust?.n || 0) - (r.cust?.fresh || 0)}</b></div><div><span><i style="background:var(--accent-2)"></i>جداد</span><b>${r.cust?.fresh || 0}</b></div></div>
      ${r.rating?.n ? `<p class="muted" style="margin:12px 0 0">تقييم البوت آخر 30 يوم: <b style="color:var(--ink)">${r.rating.avg} ★</b> من ${r.rating.n} تقييم</p>` : ''}</div>
    <div class="card span-4 accent"><h3 style="color:#fff">اقتراح النهاردة</h3><p style="margin:0 0 12px;font-size:17px">${tip}</p><button class="chip" onclick="go('recs')">كل الاقتراحات</button></div>`;
}

// ===== التقارير =====
$('#rep-month').value = new Date().toLocaleDateString('en-CA').slice(0, 7);
$('#rep-month').onchange = () => loadReports();
async function loadReports() {
  const r = await api('/api/reports?month=' + $('#rep-month').value);
  const t = r.totals;
  const dl = (t.delivery_fees || 0) - (t.delivery_costs || 0);
  $('#kpis').innerHTML = [
    ['صافي الربح', money(t.net_profit), 'main', 'المبيعات ناقص تكلفة الأكل ناقص اللي اتدفع للطيارين'], ['عدد الأوردرات', t.orders], ['مبيعات الأصناف', money(t.revenue)], ['تكلفة الأكل', money(t.cost), '', 'من وصفة كل صنف'],
    ['رسوم التوصيل اتحصلت', money(t.delivery_fees), '', 'اللي العملاء دفعوه للتوصيل'], ['تكلفة الطيارين', money(t.delivery_costs), dl < 0 ? 'red' : '', 'اللي إنت دفعته للطيارين'],
    [dl < 0 ? 'خسارة التوصيل' : 'مكسب التوصيل', money(Math.abs(dl)), dl < 0 ? 'red' : 'green', dl < 0 ? 'الطيارين بيكلفوك أكتر من اللي العميل بيدفعه' : 'رسوم التوصيل غطت الطيارين'],
    ['متوسط الأوردر', money(t.orders ? (t.revenue + t.delivery_fees) / t.orders : 0)],
  ].map(([k, v, cls, ex]) => `<div class="kpi ${cls || ''}">${k}<b>${v}</b>${ex ? `<div class="explain">${ex}</div>` : ''}</div>`).join('')
    + r.bad.map(b => `<div class="kpi">${b.status === 'refused' ? 'رفض استلام' : 'ملغي'}<b>${b.n}</b></div>`).join('');
  $('#daily').innerHTML = `<p class="muted">دوس على أي يوم تشوف تفاصيله لوحده.</p><table><tr><th>اليوم</th><th>أوردرات</th><th>مبيعات</th><th>ربح</th></tr>${r.daily.map(d => `<tr class="clickable" onclick="showDay('${d.day}')"><td>${DAYS_AR[new Date(d.day + 'T12:00').getDay()]} ${d.day}</td><td>${d.orders}</td><td>${money(d.sales)}</td><td>${money(d.profit)}</td></tr>`).join('')}</table>`;
  $('#top').innerHTML = `<table><tr><th>الصنف</th><th>الكمية</th><th>الربح</th></tr>${r.top.map(d => `<tr><td>${esc(d.name)}</td><td>${d.qty}</td><td>${money(d.profit)}</td></tr>`).join('')}</table>`;
  $('#rep-zones').innerHTML = r.zones?.length ? `<table><tr><th>المنطقة</th><th>أوردرات</th><th>رسوم اتحصلت</th><th>للطيارين</th><th>مكسب/خسارة</th></tr>${r.zones.map(z => `<tr><td>${esc(z.zone)}</td><td>${z.n}</td><td>${money(z.fees)}</td><td>${money(z.costs)}</td><td class="${z.net < 0 ? 'red' : 'green'}"><b>${money(z.net)}</b></td></tr>`).join('')}</table>${r.menu?.n ? `<p class="muted">📲 ${r.menu.n} أوردر جه من منيو الـ QR (${money(r.menu.sales)})</p>` : ''}` : '<p class="muted">مفيش أوردرات توصيل في الشهر ده. حط مناطق التوصيل من الإعدادات.</p>';
  const rv = r.reviews || {};
  $('#rep-reviews').innerHTML = rv.n ? `<div class="kpis"><div class="kpi">متوسط التقييم<b>${rv.avg} ⭐</b><small>${rv.n} تقييم</small></div><div class="kpi green">راضيين (4-5)<b>${rv.happy}</b></div><div class="kpi">اتبعتلهم لينك جوجل<b>${rv.google || 0}</b></div><div class="kpi ${rv.bad ? 'red' : ''}">تقييم وحش (1-2)<b>${rv.bad}</b><small>اتفتحلهم شكوى</small></div></div>${!SET.google_review_link && !rv.google ? '<div class="warn">لينك تقييم جوجل مش متحط في الإعدادات، فالعملاء الراضيين مش بيتبعتلهم.</div>' : ''}` : '<p class="muted">مفيش تقييمات في الشهر ده لسه.</p>';
  $('#archive').innerHTML = r.archive.length ? `<table><tr><th>الشهر</th><th>أوردرات</th><th>صافي الربح</th><th>الملف</th></tr>${r.archive.map(a => `<tr><td>${a.month}</td><td>${a.orders}</td><td>${money(a.net_profit)}</td><td><a href="#" onclick="downloadFile('/api/export/file/orders_${a.month}.xlsx');return false">تحميل</a></td></tr>`).join('')}</table>` : '<p class="muted">مفيش شهور متأرشفة لسه</p>';
}
// التحميل لازم يبعت الرقم السري، فبنجيب الملف بـ fetch وبعدين ننزله
async function downloadFile(url) {
  const r = await fetch(rel(url), { headers: { 'x-pass': PASS } });
  if (!r.ok) return toast('التحميل فشل');
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = decodeURIComponent(url.split('/').pop()); a.click();
}
window.downloadFile = downloadFile;
async function doExport(send, archive) {
  const month = $('#rep-month').value;
  if (archive && !confirm(`هيتعمل شيت إكسل لشهر ${month} وبعدين تتمسح تفاصيل أوردراته الخلصانة والرسايل والإيصالات. ملخص الشهر وبيانات العملاء هيفضلوا. متأكد؟`)) return;
  const r = await api('/api/export', { method: 'POST', body: { month, send, archive } });
  if (!send) downloadFile(r.url);
  toast(send ? 'اتبعت لصاحب المطعم ✅' : archive ? 'اتأرشف ✅' : 'الشيت جاهز');
  loadReports();
}
$('#exp-dl').onclick = () => doExport(false, false);
$('#exp-send').onclick = () => doExport(true, false);
$('#exp-archive').onclick = () => doExport(false, true);

// ===== الشات التجريبي =====
let simCid = null;
async function simInit() {
  const r = await api('/api/sim/customer?phone=' + $('#sim-phone').value);
  if (r.id !== simCid) { simCid = r.id || null; $('#sim-body').innerHTML = ''; }
  if (simCid) await pullMsgs('#sim-body', simCid, true);
}
async function simSend(fd) {
  fd.append('phone', $('#sim-phone').value); fd.append('name', $('#sim-name').value);
  const r = await api('/api/sim/message', { method: 'POST', body: fd });
  simCid = r.customerId; await pullMsgs('#sim-body', simCid, true);
}
$('#sim-form').onsubmit = e => { e.preventDefault(); const t = $('#sim-input').value.trim(); if (!t) return; $('#sim-input').value = ''; const fd = new FormData(); fd.append('text', t); simSend(fd); };
$('#sim-file').onchange = () => { const f = $('#sim-file').files[0]; if (!f) return; const fd = new FormData(); fd.append('image', f); simSend(fd); $('#sim-file').value = ''; };
$('#sim-loc').onclick = () => { const fd = new FormData(); fd.append('lat', '30.0444'); fd.append('lng', '31.2357'); simSend(fd); };
$('#sim-voice').onclick = () => { const t = $('#sim-input').value.trim(); if (!t) return toast('اكتب الكلام اللي في الفويس الأول، ودوس 🎤'); $('#sim-input').value = ''; const fd = new FormData(); fd.append('text', t); fd.append('voice', '1'); simSend(fd); };
$('#sim-reset').onclick = () => { $('#sim-phone').value = '2010' + Math.floor(10000000 + Math.random() * 89999999); simCid = null; $('#sim-body').innerHTML = ''; };

// ===== واتساب =====
// صاحب المطعم بيشوف الرقم المتوصل بس. الربط والفصل والـ QR للأدمن (فريق Orderji) بس
async function loadWA() {
  const w = await api('/api/wa');
  $('#wa-dot').classList.toggle('on', w.status === 'connected');
  if (current !== 'wa') return;
  const on = w.status === 'connected';
  const ar = { connected: 'البوت شغال على الرقم', connecting: 'بيتوصل...', waiting_scan: w.admin ? 'مستني تمسح الـ QR أو تكتب الكود' : 'بيتجهز من فريق Orderji', disconnected: 'الرقم مش متوصل' };
  $('#wa-hero').classList.toggle('off', !on);
  $('#wa-card').classList.toggle('wa-ok', on);
  $('#wa-status').textContent = ar[w.status] || w.status;
  $('#wa-num').textContent = on && w.me ? '+' + String(w.me).replace(/\D/g, '') : '';
  $('#wa-client-note').innerHTML = on ? 'ربط الرقم وفصله من عند فريق Orderji، عشان الرقم ميتغيرش بالغلط والبوت يفضل شغال. لو عايز تغير الرقم كلمنا.'
    : 'الرقم مش متوصل دلوقتي، فريق Orderji اتبلغ وهيرجعه. لو الموبايل اللي عليه الرقم مقفول أو مفيش نت، شغله.';
  $('#wa-admin').classList.toggle('hidden', !w.admin);
  if (!w.admin) return;
  $('#wa-err').textContent = w.error || ''; $('#wa-err').classList.toggle('hidden', !w.error);
  $('#wa-connect').classList.toggle('hidden', on);
  $('#wa-logout').classList.toggle('hidden', !on);
  $('#wa-code').textContent = w.pairingCode ? w.pairingCode.replace(/(.{4})/, '$1-') : '';
  $('#wa-qr').classList.toggle('hidden', !w.qr);
  if (w.qr) $('#wa-qr').src = w.qr;
}
$('#wa-go').onclick = async () => { await api('/api/wa/connect', { method: 'POST', body: { phone: $('#wa-phone').value } }); toast('بنجهز كود الربط...'); setTimeout(loadWA, 2500); };
$('#wa-logout').onclick = async () => { if (confirm('تفصل الرقم؟ البوت هيقف يرد لحد ما تربطه تاني.')) { await api('/api/wa/logout', { method: 'POST' }); loadWA(); } };
// ===== الإعدادات =====
// [مفتاح، الاسم، شرح، نوع]. "sec" = عنوان قسم
const SETTINGS = [
  ['sec', 'بيانات المطعم'], ['restaurant_name', 'اسم المطعم'], ['restaurant_tagline', 'جملة تحت الاسم في الترحيب'], ['brand_color', 'لون المطعم', 'بيتغير في كل اللوحة', 'color'], ['owner_phone', 'رقم صاحب المطعم', 'التقارير والتنبيهات بتتبعتله'],
  ['sec', 'الدفع'], ['instapay_handle', 'حساب إنستاباي'], ['vodafone_cash', 'رقم فودافون كاش'],
  ['sec', 'التوصيل'], ['delivery_fee', 'رسوم التوصيل على العميل', 'لو مفيش مناطق، أو للعنوان اللي ملوش منطقة', 'number'], ['delivery_cost', 'تكلفة الطيار عليك', 'اللي بتدفعه للطيار في الأوردر (لو مفيش مناطق)', 'number'], ['eta_text', 'وقت التوصيل اللي بيتقال للعميل', 'مثلاً: من 40 لـ 90'],
  ['sec', 'منيو QR والطيار'], ['order_whatsapp', 'رقم واتساب الطلبات', 'صفحة المنيو والـ QR بيبعتوا عليه. سيبه فاضي = الرقم المتربط'], ['public_url', 'رابط السيستم على النت', 'مثلاً https://orderji.example.com. محتاجينه عشان QR صفحة المنيو'],
  ['sec', 'المطبخ'], ['auto_kitchen', 'الأوردر يدخل المطبخ على طول', 'أول ما العميل يأكد (أو التحويل يتأكد) من غير ما حد يدوس قبول', 'bool1'], ['daily_target', 'هدف المبيعات اليومي (ج)', 'بيظهر في صفحة النهاردة', 'number'],
  ['sec', 'المواعيد'], ['opening_hour', 'ساعة الفتح (0-23)', '', 'number'], ['closing_hour', 'ساعة القفل (0-23)', '', 'number'],
  ['sec', 'العميل'], ['loyalty_on', 'هدية العميل الدايم', '', 'bool'], ['loyalty_days', 'الهدية لما يطلب كام يوم ورا بعض', '', 'number'], ['loyalty_valid_days', 'الهدية صالحة كام يوم', '', 'number'],
  ['points_on', 'كارت النقاط 🎟️', 'كل كام أوردر العميل ياخد خصم على اللي بعده', 'bool'], ['points_every', 'الخصم كل كام أوردر', '', 'number'], ['points_reward', 'قيمة الخصم (ج)', 'بيتحط رصيد ويتخصم لوحده من الأوردر الجاي', 'number'],
  ['ask_rating', 'اطلب تقييم بعد الاستلام', '', 'bool1'], ['bot_emojis', 'إيموجي في رسايل البوت', '', 'bool1'], ['google_review_link', 'لينك تقييم جوجل', 'اللينك كامل أو الـ Place ID (بيبدأ بـ ChIJ)'], ['review_min', 'نبعت لجوجل اللي قيّم من كام نجمة', '4 أو 5. اللي أقل بنسأله نحسن إيه', 'number'],
  ['sec', 'المخزون والتقارير'], ['stock_alert_days', 'نبهني لما المكون يكفي أقل من (أيام)', '', 'number'], ['auto_archive', 'أرشفة تلقائية أول كل شهر', '', 'bool'], ['agency_name', 'اسم الوكالة'], ['agency_phone', 'رقم واتساب الوكالة'],
  ['sec', 'الأرقام السرية'], ['owner_pin', 'صاحب المطعم', 'بيشوف كل حاجة', 'pin'], ['staff_pin', 'الكاشير / الموظف', 'الطلبات والمحادثات والشكاوى بس', 'pin'], ['kitchen_pin', 'شاشة المطبخ', 'بتشوف الأوردرات اللي بتتعمل بس، من غير أسعار', 'pin'], ['driver_pin', 'صفحة الطيار', 'بيفتح driver.html من موبايله ويشوف أوردرات التوصيل بس', 'pin'],
];
// ===== مناطق التوصيل =====
let ZONES = [];
async function loadZones() {
  const r = await api('/api/zones'); ZONES = r.zones;
  const loss = ZONES.filter(z => z.active && +z.cost > +z.fee);
  $('#zones-card').innerHTML = `<h3>🛵 مناطق التوصيل</h3>
    <p class="muted">كل منطقة ليها رسوم على العميل وتكلفة الطيار والحد الأدنى للطلب. البوت بيعرف المنطقة من العنوان (من اسمها أو الكلمات اللي جنبها)، ولو معرفهاش بيسأل العميل يختار. ${ZONES.length ? '' : '<b>لو مفيش مناطق، البوت بيستخدم رسوم التوصيل الواحدة اللي تحت.</b>'}</p>
    ${ZONES.length ? `<div class="table-wrap"><table><tr><th>المنطقة</th><th>رسوم على العميل</th><th>تكلفة الطيار</th><th>المكسب</th><th>حد أدنى</th><th></th></tr>${ZONES.map(z => `<tr class="${z.active ? '' : 'muted'}"><td><b>${esc(z.name)}</b>${z.keywords ? `<br><small class="muted">${esc(z.keywords)}</small>` : ''}${z.active ? '' : ' <small>(موقفة)</small>'}</td><td>${money(z.fee)}</td><td>${money(z.cost)}</td><td class="${z.fee - z.cost < 0 ? 'red' : ''}">${money(z.fee - z.cost)}</td><td>${z.min_order ? money(z.min_order) : '-'}</td><td><button class="small ghost" onclick="editZone(${z.id})">تعديل</button></td></tr>`).join('')}</table></div>` : ''}
    ${loss.length ? `<div class="warn">بتخسر في التوصيل لـ: ${loss.map(z => `${esc(z.name)} (${z.cost - z.fee} ج في كل أوردر)`).join('، ')}</div>` : ''}
    <br><button type="button" class="primary" onclick="editZone()">+ منطقة جديدة</button>`;
}
window.editZone = id => {
  const z = ZONES.find(x => x.id === id) || { name: '', keywords: '', fee: SET.delivery_fee || 20, cost: SET.delivery_cost || 15, min_order: 0, active: 1 };
  $('#modal-body').innerHTML = `<h3>${id ? 'تعديل منطقة' : 'منطقة جديدة'}</h3>
    <label>اسم المنطقة<input id="z-name" value="${esc(z.name)}" placeholder="مثلاً: عين شمس الشرقية"></label>
    <label>كلمات تانية للمنطقة <span class="hint">شوارع أو علامات، بينهم فاصلة. مثلاً: أحمد عصمت، الألف مسكن</span><input id="z-kw" value="${esc(z.keywords)}"></label>
    <div class="grid2"><label>رسوم على العميل (ج)<input id="z-fee" type="number" value="${z.fee}"></label><label>تكلفة الطيار عليك (ج)<input id="z-cost" type="number" value="${z.cost}"></label></div>
    <label>الحد الأدنى للطلب (ج) <span class="hint">0 = مفيش</span><input id="z-min" type="number" value="${z.min_order || 0}"></label>
    <label class="toggle"><input type="checkbox" id="z-on" ${z.active ? 'checked' : ''}> المنطقة شغالة</label>
    ${id ? `<button type="button" class="small danger" id="z-del">امسح المنطقة</button>` : ''}`;
  $('#modal').classList.remove('hidden');
  $('#modal-cancel').onclick = () => $('#modal').classList.add('hidden');
  if (id) $('#z-del').onclick = async () => { if (!confirm('تمسح المنطقة دي؟')) return; await api('/api/zones/' + id, { method: 'DELETE' }); $('#modal').classList.add('hidden'); loadZones(); };
  $('#modal-ok').onclick = async () => {
    await api('/api/zones', { method: 'POST', body: { id, name: $('#z-name').value, keywords: $('#z-kw').value, fee: $('#z-fee').value, cost: $('#z-cost').value, min_order: $('#z-min').value, active: $('#z-on').checked ? 1 : 0, sort: z.sort || 0 } });
    $('#modal').classList.add('hidden'); toast('اتحفظ ✅'); loadZones();
  };
};
// ===== منيو QR =====
async function showQR() {
  const r = await api('/api/menu-qr?origin=' + encodeURIComponent(location.origin + location.pathname.replace(/[^/]*$/, '').replace(/\/$/, '')));
  const local = ['localhost', '127.0.0.1'].includes(location.hostname) && !r.publicSet;
  const card = (title, sub, qr, url) => qr ? `<div class="qr-card"><b>${title}</b><small class="muted">${sub}</small><img src="${qr}" alt="QR"><div class="share-url"><input readonly value="${esc(url)}"><button type="button" onclick="navigator.clipboard.writeText('${esc(url)}');toast('اتنسخ ✅')">نسخ</button></div><button type="button" class="small" onclick="printQR('${qr}','${esc(title)}')">🖨️ اطبعه</button></div>` : '';
  $('#modal-body').innerHTML = `<h3>📲 منيو QR</h3>
    <p class="muted">اطبع الـ QR وحطه على الترابيزات والكاشير وكيس التوصيل والفلاير. العميل يمسحه بالموبايل ويطلب.</p>
    ${r.stats?.n ? `<p>📈 آخر 30 يوم: <b>${r.stats.n}</b> أوردر جه من صفحة المنيو (${money(r.stats.sales)})</p>` : ''}
    <div class="qr-grid">
      ${card('صفحة المنيو', 'العميل يشوف المنيو بالصور ويختار، والطلب يروح واتساب جاهز', r.menuQr, r.menuUrl)}
      ${card('واتساب على طول', 'يفتح شات المطعم برسالة "عايز أطلب" والبوت يبعتله المنيو', r.waQr, r.waUrl)}
    </div>
    ${local ? `<div class="warn">⚠️ السيستم شغال على اللابتوب (${esc(location.host)})، فـ QR صفحة المنيو مش هيفتح من موبايل العميل. لحد ما السيستم يترفع على النت ونحط الرابط في الإعدادات (رابط السيستم على النت)، استخدم QR الواتساب.</div>` : ''}
    ${!r.number ? '<div class="warn">مفيش رقم واتساب: اكتبه في الإعدادات (رقم واتساب الطلبات) أو اربط الواتساب.</div>' : ''}`;
  $('#modal').classList.remove('hidden');
  $('#modal-ok').onclick = $('#modal-cancel').onclick = () => $('#modal').classList.add('hidden');
}
window.printQR = (src, title) => {
  const w = window.open('', '_blank', 'width=600,height=800');
  w.document.write(`<html dir="rtl"><head><meta charset="utf-8"><title>QR</title><style>body{font-family:Tahoma,sans-serif;text-align:center;padding:30px}h1{margin:0 0 6px;font-size:34px}p{font-size:20px;margin:6px 0 18px}img{width:340px}</style></head><body><h1>${esc(SET.restaurant_name || '')}</h1><p>امسح الكود واطلب على واتساب 📲</p><img src="${src}"><p style="font-size:14px;color:#666">${esc(title)}</p><script>onload=()=>setTimeout(()=>print(),300)<\/script></body></html>`);
  w.document.close();
};
$('#qr-btn').onclick = showQR;
async function loadSettings() {
  const s = await api('/api/settings'); SET = s;
  $('.logo').textContent = s.restaurant_name || 'المطعم'; $('#mark').textContent = $('#login-mark').textContent = (s.restaurant_name || 'م').trim()[0];
  if (!$('#rname').dataset.hub) $('#rname').textContent = s.branch_name ? `فرع ${s.branch_name}` : 'لوحة المطعم';
  $('#sim-title').textContent = s.restaurant_name || '';
  if (/^#[0-9a-f]{6}$/i.test(s.brand_color || '')) document.documentElement.style.setProperty('--accent', s.brand_color);
  if (current !== 'settings') return;
  loadZones().catch(() => { });
  const fee = +s.delivery_fee || 0, cost = +s.delivery_cost || 0;
  $('#settings-form').innerHTML = '<div class="set-grid">' + SETTINGS.map(([k, l, h = '', type = 'text']) => {
    if (k === 'sec') return `<div class="set-section">${l}</div>`;
    const v = s[k] ?? '';
    if (type === 'bool' || type === 'bool1') return `<label class="toggle"><input type="checkbox" name="${k}" ${(v === '' ? type === 'bool1' : v !== '0') ? 'checked' : ''}> ${l}${h ? ` <span class="hint">${h}</span>` : ''}</label>`;
    return `<label>${l}${h ? ` <span class="hint">${h}</span>` : ''}<input name="${k}" type="${type === 'pin' ? 'text' : type}" ${type === 'pin' ? 'inputmode="numeric" autocomplete="off" minlength="4"' : ''} value="${esc(type === 'color' && !v ? '#a3152b' : v)}"></label>`;
  }).join('') + '</div>'
    + (cost > fee ? `<div class="warn">الطيار بيكلفك ${cost} ج والعميل بيدفع ${fee} ج: بتخسر ${cost - fee} ج في كل أوردر توصيل. فكر ترفع رسوم التوصيل أو تحط حد أدنى للطلب.</div>` : '')
    + '<br><button class="primary">حفظ</button>';
}
$('#settings-form').onsubmit = async e => {
  e.preventDefault();
  const body = Object.fromEntries(new FormData(e.target));
  for (const [k, , , type] of SETTINGS) if (type === 'bool' || type === 'bool1') body[k] = e.target.elements[k]?.checked ? '1' : '0';
  await api('/api/settings', { method: 'POST', body }); toast('اتحفظ ✅'); loadSettings();
};
// ===== الدخول والصلاحيات =====
// الموظف بيشوف الأوردرات والمحادثات والشكاوى بس. صاحب المطعم بيشوف كل حاجة.
let ROLE = null;
const STAFF_TABS = ['orders', 'inbox', 'tickets', 'wa'];
function showLogin() { $('#login').classList.remove('hidden'); setTimeout(() => $('#login-pin').focus(), 50); }
$('#login-form').onsubmit = async e => {
  e.preventDefault(); PASS = $('#login-pin').value.trim(); localStorage.setItem(PASS_KEY, PASS);
  $('#login').classList.add('hidden'); ROLE = null; await boot();
};
// ===== رابط من برا: صاحب المطعم يدوس زرار، يطلعله رابط يبعته للمطعم يفتح منه من أي مكان =====
async function showShare() {
  const t = await api('/api/tunnel');
  const body = t.status === 'on'
    ? `<p>✅ الرابط شغال. ابعته للمطعم، يفتحوه من أي موبايل أو لابتوب ويدخلوا بالرقم السري:</p>
       <div class="share-url"><input id="share-url" readonly value="${t.url}"><button type="button" onclick="navigator.clipboard.writeText('${t.url}');toast('اتنسخ ✅')">نسخ</button></div>
       <p class="muted">لو الرابط مفتحش على طول، استنى دقيقة وجرب تاني (الرابط الجديد بياخد دقيقة لحد ما يشتغل على كل الأجهزة).<br>خلي اللابتوب ده شغال والسيستم مفتوح طول ما هم بيجربوا. الرابط بيتغير لو قفلته وفتحته تاني.</p>
       <button type="button" class="small ghost" onclick="api('/api/tunnel/stop',{method:'POST'}).then(showShare)">وقف الرابط</button>`
    : t.status === 'starting' ? `<p>⏳ بنجهز الرابط... ثواني.</p>${t.error ? `<p class="warn">${esc(t.error)}</p>` : ''}`
    : `<p>الزرار ده بيعمل رابط مجاني يفتح اللوحة دي من أي مكان، حتى لو المطعم مش على نفس الواي فاي.</p>
       <p class="warn">⚠️ قبل ما تبعت الرابط لحد، غير الأرقام السرية من الإعدادات لأرقام صعبة، لأن الرابط مفتوح على النت.</p>
       ${t.error ? `<p class="warn">${esc(t.error)}</p>` : ''}
       <button type="button" onclick="api('/api/tunnel/start',{method:'POST'}).then(showShare)">🌍 اعمل الرابط</button>`;
  $('#modal-body').innerHTML = `<h3>🌍 رابط للعميل من أي مكان</h3>${body}`;
  $('#modal').classList.remove('hidden');
  $('#modal-ok').onclick = () => $('#modal').classList.add('hidden');
  $('#modal-cancel').onclick = () => $('#modal').classList.add('hidden');
  if (t.status === 'starting') setTimeout(() => { if (!$('#modal').classList.contains('hidden')) showShare(); }, 2000);
}
window.showShare = showShare;
$('#share-btn').onclick = showShare;
$('#logout').onclick = async () => { localStorage.removeItem(PASS_KEY); localStorage.removeItem('pass'); PASS = '';
  if (HUB?.user) { await fetch('/hub/api/logout', { method: 'POST' }); location.href = '/login'; } else location.reload(); };
async function boot() {
  let me; try { me = await api('/api/me'); ROLE = me.role; } catch { return; }
  // شاشة المطبخ ليها صفحة لوحدها
  if (ROLE === 'kitchen') { location.replace('kitchen.html'); return; }
  if (ROLE === 'driver') { location.replace('driver.html'); return; }
  hubBar(me);
  document.body.dataset.role = ROLE;
  const WHO = { admin: 'فريق Orderji (أدمن)', owner: 'صاحب المطعم', staff: 'الكاشير', driver: 'الطيار' };
  $('#who').textContent = WHO[ROLE] || ROLE; $('#avatar').textContent = ROLE === 'admin' ? 'O' : ROLE === 'owner' ? 'م' : 'ك';
  $('#admin-group').classList.toggle('hidden', ROLE !== 'admin');
  serviceBanner();
  $('#share-btn').classList.toggle('hidden', ROLE === 'staff' || me.child || !['localhost', '127.0.0.1'].includes(location.hostname));
  // شات التجربة ولوحة الأدمن ليك إنت بس
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('hidden', (ROLE === 'staff' && !STAFF_TABS.includes(b.dataset.tab)) || (['admin', 'sim'].includes(b.dataset.tab) && ROLE !== 'admin')));
  document.querySelectorAll('.nav-group').forEach(g => g.classList.toggle('hidden', ![...g.querySelectorAll('button')].some(b => !b.classList.contains('hidden'))));
  if (ROLE === 'staff') { if (!STAFF_TABS.includes(current)) go('orders'); else refresh(); }
  else if (!location.hash) go('today'); else refresh();
}
$('#avatar').onclick = e => { e.stopPropagation(); $('#user-menu').classList.toggle('hidden'); };
document.addEventListener('click', e => { if (!e.target.closest('#user-menu')) $('#user-menu').classList.add('hidden'); });
$('#bell').onclick = () => go(ROLE === 'staff' ? 'orders' : 'today');

// ===== البحث برقم الأوردر =====
$('#find-form').onsubmit = async e => {
  e.preventDefault();
  const q = $('#find-q').value.trim(); if (!q) return;
  const res = await api('/api/orders/search?q=' + encodeURIComponent(q));
  $('#find-res').innerHTML = res.length ? `<div class="find-grid">${res.map(orderCard).join('')}</div><button class="small ghost" onclick="$('#find-res').innerHTML='';$('#find-q').value=''">قفل النتايج</button>`
    : '<p class="muted">مفيش أوردر بالرقم ده.</p>';
};
// كل أوردرات يوم معين (أي أوردر قديم يتلاقي هنا، مفيش حاجة بتتمسح)
$('#find-day').onchange = async () => {
  const d = $('#find-day').value; if (!d) return;
  const res = await api('/api/orders?date=' + d);
  const ok = res.filter(o => !['cancelled', 'refused', 'awaiting_proof'].includes(o.status));
  $('#find-res').innerHTML = `<p><b>${orderStamp(d + ' 12:00').replace(/ · 12:00 م$/, '')}</b>: ${res.length} أوردر${ROLE !== 'staff' ? ` · مبيعات ${money(ok.reduce((s, o) => s + o.total, 0))}` : ''}</p>`
    + (res.length ? `<div class="find-grid">${res.map(orderCard).join('')}</div>` : '<p class="muted">مفيش أوردرات في اليوم ده.</p>')
    + `<button class="small ghost" onclick="$('#find-res').innerHTML='';$('#find-day').value=''">قفل</button>`;
};

// ===== تحديث دوري =====
async function refresh() {
  if (!ROLE) return;
  if (ROLE === 'staff') {
    try { if (!refresh.once) { refresh.once = true; await loadSettings().catch(() => { }); } await loadOrders(); await loadAlerts(); await loadInbox(); await loadTickets(); await loadWA(); } catch (e) { console.error(e); }
    return;
  }
  try {
    if (!refresh.once) { refresh.once = true; await loadSettings(); }
    await loadOrders();
    await loadAlerts();
    await loadInbox();
    await loadWA();
    if (current === 'today') await loadToday();
    if (current === 'menu') await loadMenu();
    if (current === 'customers' && !refresh.custBusy) { refresh.custBusy = true; try { await loadCustomers(); } finally { refresh.custBusy = false; } }
    await loadStock();
    await loadTickets();
    if (current === 'offers') await loadOffers();
    if (current === 'recs') await loadRecs();
    if (current === 'reports') await loadReports();
    if (current === 'sim') await simInit();
    if (current === 'admin') await loadAdmin();
    if (current === 'settings') await loadSettings();
  } catch (e) { console.error(e); }
}
boot().then(() => { const h = location.hash.slice(1); if (h && ROLE !== 'staff') document.querySelector(`#tabs button[data-tab="${h}"]`)?.click(); });
setInterval(() => { if (!['menu', 'settings', 'offers', 'recs', 'admin', 'customers'].includes(current) && $('#modal').classList.contains('hidden')) refresh(); }, 3000);
setInterval(() => { if (current === 'customers' && $('#modal').classList.contains('hidden') && document.activeElement?.tagName !== 'TEXTAREA') refresh(); }, 15000);

// ===== لوحة الأدمن (عبدالله): تتحكم في كل حاجة في السيستم =====
// شريط تحذير لصاحب المطعم والموظفين لو الخدمة واقفة أو الاشتراك قرب يخلص
async function serviceBanner() {
  const me = await api('/api/me');
  const days = me.service_until ? Math.ceil((new Date(me.service_until) - new Date()) / 864e5) : null;
  const msg = !me.service_active ? '⛔ البوت واقف دلوقتي (الخدمة متوقفة). العملاء مش هيقدروا يطلبوا من الواتساب. كلم الدعم الفني.'
    : days !== null && days <= 3 ? `⏳ الاشتراك ${days < 0 ? 'خلص' : `هيخلص بعد ${days} يوم`} (${me.service_until}). جدد عشان البوت ميقفش.` : '';
  let b = document.getElementById('svc-banner');
  if (!b) { b = document.createElement('div'); b.id = 'svc-banner'; b.className = 'svc-banner'; document.querySelector('main').prepend(b); }
  b.textContent = msg; b.classList.toggle('hidden', !msg);
}
const kb = n => n > 1048576 ? `${(n / 1048576).toFixed(1)} ميجا` : `${Math.round(n / 1024)} كيلو`;
const ADMIN_TOGGLES = [['service_active', '🟢 الخدمة شغالة (لو قفلتها البوت يوقف يستقبل طلبات)'], ['ask_name', 'البوت يسأل اسم العميل ورقم تاني'], ['loyalty_on', 'هدية العميل الدايم'], ['ask_rating', 'طلب تقييم بعد الاستلام'], ['bot_emojis', 'إيموجي في رسايل البوت'], ['auto_archive', 'أرشفة تلقائية أول كل شهر']];
const ADMIN_FIELDS = [['service_until', 'الاشتراك لحد (تاريخ)', 'date'], ['service_off_msg', 'رسالة العميل لما الخدمة تقف', 'text'], ['eta_text', 'وقت التوصيل اللي بيتقال للعميل', 'text'],
  ['cancel_window_min', 'الإلغاء متاح أول (دقايق)', 'number'], ['add_window_min', 'الإضافة على الأوردر أول (دقايق)', 'number'], ['idle_nudge_min', 'تذكير العميل اللي سكت بعد (دقايق)', 'number'], ['idle_close_min', 'قفل المحادثة بعد التذكير بـ (دقايق)', 'number'],
  ['owner_pin', '🔒 الرقم السري لصاحب المطعم', 'text'], ['staff_pin', '🔒 الرقم السري للموظف', 'text'], ['kitchen_pin', '🔒 الرقم السري لشاشة المطبخ', 'text'], ['admin_pin', '🔒 الرقم السري بتاعك (الأدمن)', 'text'], ['broadcast_daily_cap', 'أقصى رسايل جماعية في اليوم (عشان الرقم ميتقفلش)', 'number'], ['backup_dir', 'فولدر النسخ الاحتياطي على Google Drive (سيبه فاضي يتلاقى لوحده)', 'text'],
  ['driver_pin', '🔒 الرقم السري لصفحة الطيار', 'text'],
  ['stt_provider', '🎤 فهم الفويس نوت (مين بيحول الصوت لكلام)', 'select:off=مقفول|groq=Groq (مجاني، الأحسن)|gemini=Gemini|openai=OpenAI'], ['stt_key', '🔑 مفتاح الخدمة (API key)', 'password'], ['stt_model', 'الموديل (سيبه فاضي = الافتراضي)', 'text']];
const ADMIN_DEF = { broadcast_daily_cap: '150', eta_text: 'من 40 لـ 90', cancel_window_min: '10', add_window_min: '20', idle_nudge_min: '5', idle_close_min: '5' };
async function loadAdmin() {
  const a = await api('/api/admin/overview'), s = a.settings;
  const WA = { connected: `✅ متوصل (${a.wa.me})`, connecting: '⏳ بيتوصل', waiting_scan: '📱 مستني ربط', disconnected: '🔴 مش متوصل' };
  const dot = (good, t) => `<span class="${good ? 'st-ok' : 'st-out'}">${t}</span>`;
  const backupOk = a.backup.last_at && a.backup.last_at.slice(0, 10) === new Date().toLocaleDateString('en-CA');
  $('#admin-body').innerHTML = `
    <div class="kpis">
      <div class="kpi main">أوردرات الشهر (${a.month})<b>${a.monthStats.n}</b><small>مبيعات ${money(a.monthStats.sales)} · ربح ${money(a.monthStats.profit)}</small></div>
      <div class="kpi">الشهر اللي فات (${a.prevMonth.month})<b>${a.prevMonth.n}</b><small>مبيعات ${money(a.prevMonth.sales)}</small></div>
      <div class="kpi">النهارده<b>${a.today.n}</b><small>${money(a.today.sales)}</small></div>
      <div class="kpi">عملاء واتساب<b>${a.customers}</b></div>
      <div class="kpi">شكاوى مفتوحة<b>${a.openTickets}</b><small>${a.needsHuman} محتاجين موظف</small></div>
    </div>
    <div class="grid2">
      <div class="card"><h3>🩺 حالة السيستم</h3><table>
        <tr><td>البوت / الخدمة</td><td>${dot(s.service_active !== '0', s.service_active !== '0' ? '✅ شغال' : '⛔ واقف')}</td></tr>
        <tr><td>واتساب</td><td>${dot(a.wa.status === 'connected', WA[a.wa.status] || a.wa.status)}${a.wa.error ? `<br><small>${esc(a.wa.error)}</small>` : ''}</td></tr>
        <tr><td>رابط من برا</td><td>${a.tunnel.status === 'on' ? `✅ <small>${esc(a.tunnel.url)}</small>` : '⚪ مقفول'}</td></tr>
        <tr><td>آخر نسخة احتياطية</td><td>${dot(backupOk, a.backup.last_at || 'لسه')}</td></tr>
        <tr><td>Google Drive</td><td>${a.backup.driveDir ? dot(true, `✅ ${esc(a.backup.driveDir)}`) + (a.backup.last_drive_at ? `<br><small>آخر رفع: ${a.backup.last_drive_at}</small>` : '') : dot(false, '❌ برنامج Google Drive مش متسطب أو مش عامل تسجيل دخول')}</td></tr>
        <tr><td>حجم البيانات</td><td>${kb(a.disk.data)} (قاعدة البيانات ${kb(a.disk.db)})</td></tr>
        <tr><td>السيستم شغال من</td><td>${a.uptimeMin < 60 ? a.uptimeMin + ' دقيقة' : Math.round(a.uptimeMin / 60) + ' ساعة'}</td></tr>
        <tr><td>الاشتراك لحد</td><td>${esc(s.service_until || 'مش محدد')}</td></tr></table>
        <div class="row-actions"><button id="adm-backup">💾 اعمل نسخة احتياطية دلوقتي</button></div>
        ${a.backup.error ? `<p class="warn">${esc(a.backup.error)}</p>` : ''}
        <details><summary>النسخ المحفوظة على اللابتوب (${a.backup.files.length})</summary>${a.backup.files.map(f => `<div><a href="#" onclick="downloadFile('/api/admin/backups/${encodeURIComponent(f.name)}');return false">${esc(f.name)}</a> <small class="muted">${kb(f.size)}</small></div>`).join('') || '<p class="muted">لسه</p>'}</details>
      </div>
      <div class="card"><h3>⚠️ آخر الأخطاء</h3>${a.errors.length ? a.errors.map(e => `<div class="tip"><span class="svc">${e.at}</span><small style="white-space:pre-wrap">${esc(e.text)}</small></div>`).join('') : '<p class="muted">مفيش أخطاء من ساعة ما السيستم اشتغل 👌</p>'}
        <h3>📩 طلبات خدمات من المطعم</h3>${a.agency.length ? a.agency.map(x => `<div class="tip"><span class="svc">${x.created_at.slice(0, 16)}</span><small style="white-space:pre-wrap">${esc(x.text)}</small></div>`).join('') : '<p class="muted">مفيش</p>'}</div>
    </div>
    <form id="admin-form" class="card"><h3>🎛️ التحكم</h3>
      ${ADMIN_TOGGLES.map(([k, l]) => `<label class="toggle"><input type="checkbox" name="${k}" ${(s[k] ?? (k === 'auto_archive' ? '0' : '1')) !== '0' ? 'checked' : ''}> ${l}</label>`).join('')}
      <div class="grid2">${ADMIN_FIELDS.map(([k, l, type]) => type.startsWith('select:') ? `<label>${l}<select name="${k}">${type.slice(7).split('|').map(o => { const [v, t] = o.split('='); return `<option value="${v === 'off' ? '' : v}" ${(s[k] || '') === (v === 'off' ? '' : v) ? 'selected' : ''}>${t}</option>`; }).join('')}</select></label>` : `<label>${l}<input name="${k}" type="${type}" value="${esc(s[k] || ADMIN_DEF[k] || '')}" ${type === 'password' ? 'autocomplete="off"' : ''}></label>`).join('')}</div>
      <p class="muted">🎤 الفويس نوت: اعمل مفتاح مجاني من console.groq.com (API Keys) والصقه هنا واختار Groq. من غيره البوت بيقول للعميل يكتب طلبه.</p>
      <button>حفظ</button> <span class="muted">كل الإعدادات التانية (الأسعار، المنيو، الدفع) في التابات العادية، وإنت شايفها كلها.</span></form>`;
  $('#adm-backup').onclick = async () => { toast('بنعمل النسخة...'); const r = await api('/api/admin/backup', { method: 'POST' }); toast(r.error ? 'فشلت: ' + r.error : r.drive ? 'اتعملت ✅ واترفعت على Google Drive' : 'اتعملت على اللابتوب ✅ (Google Drive مش متوصل)'); loadAdmin(); };
  $('#admin-form').onsubmit = async e => {
    e.preventDefault();
    const fd = new FormData(e.target), body = {};
    for (const [k] of ADMIN_TOGGLES) body[k] = fd.get(k) ? '1' : '0';
    for (const [k] of ADMIN_FIELDS) body[k] = fd.get(k) || '';
    if (body.service_active === '0' && s.service_active !== '0' && !confirm('هتوقف البوت: العملاء مش هيقدروا يطلبوا من الواتساب لحد ما ترجعه. متأكد؟')) return;
    await api('/api/settings', { method: 'POST', body }); toast('اتحفظ ✅');
    if (body.admin_pin && body.admin_pin !== PASS) { PASS = body.admin_pin; localStorage.setItem('pass', PASS); }
    loadAdmin(); serviceBanner();
  };
}
// ===== تقرير يوم واحد بتاريخه =====
async function showDay(d) {
  $('#rep-day').value = d;
  const r = await api('/api/reports/day?date=' + d), t = r.totals;
  $('#day-report').innerHTML = `<div class="card day-card"><h3>📅 ${orderStamp(d + ' 12:00').replace(/ · 12:00 م$/, '')} <button class="small ghost" onclick="$('#day-report').innerHTML='';$('#rep-day').value=''">قفل</button></h3>
    <div class="kpis">${[['صافي الربح', money(t.net_profit), 'main'], ['أوردرات', t.orders], ['المبيعات', money(t.sales)], ['تكلفة الأصناف', money(t.cost)], ['رسوم التوصيل', money(t.delivery_fees)], ['تكلفة التوصيل', money(t.delivery_costs)], ['متوسط الأوردر', money(t.orders ? t.sales / t.orders : 0)]]
      .map(([k, v, c]) => `<div class="kpi ${c || ''}">${k}<b>${v}</b></div>`).join('')}${r.bad.map(b => `<div class="kpi">${b.status === 'refused' ? 'رفض استلام' : 'ملغي'}<b>${b.n}</b></div>`).join('')}</div>
    <div class="grid2">
      <div><h4>أكتر الأصناف في اليوم ده</h4><table><tr><th>الصنف</th><th>الكمية</th><th>مبيعات</th><th>ربح</th></tr>${r.top.map(x => `<tr><td>${esc(x.name)}</td><td>${x.qty}</td><td>${money(x.sales)}</td><td>${money(x.profit)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">مفيش</td></tr>'}</table>
        <h4>حسب الساعة</h4><table><tr><th>الساعة</th><th>أوردرات</th><th>مبيعات</th></tr>${r.hours.map(h => `<tr><td>${+h.h % 12 || 12} ${+h.h < 12 ? 'ص' : 'م'}</td><td>${h.n}</td><td>${money(h.sales)}</td></tr>`).join('')}</table>
        <h4>طرق الدفع</h4>${r.pay.map(p => `<span class="tag">${PAY[p.payment_method] || p.payment_method}: ${p.n} (${money(p.total)})</span>`).join(' ') || '<span class="muted">مفيش</span>'}</div>
      <div><h4>أوردرات اليوم (${r.orders.length})</h4><table><tr><th>رقم</th><th>الوقت</th><th>العميل</th><th>الحالة</th><th>الإجمالي</th></tr>${r.orders.map(o => `<tr><td>${esc(o.code)}</td><td>${o.created_at.slice(11, 16)}</td><td>${esc(o.cname || '')}</td><td>${ST_AR[o.status] || 'مستني الإيصال'}</td><td>${money(o.total)}</td></tr>`).join('')}</table></div>
    </div></div>`;
  $('#day-report').scrollIntoView({ behavior: 'smooth', block: 'start' });
}
window.showDay = showDay;
$('#rep-day').onchange = () => { if ($('#rep-day').value) showDay($('#rep-day').value); };
// ===== شريط الفروع: لو داخل بيوزر وباسورد وعندك كذا فرع، تنقل بينهم من هنا =====
let HUB = null;
async function hubBar(me) {
  if (me.branch) $('#rname').textContent = `فرع ${me.branch}`;
  try { HUB = await (await fetch('/hub/api/me')).json(); } catch { HUB = null; }
  const bar = $('#hub-bar');
  if (!HUB?.user) return bar.classList.add('hidden');
  const here = location.pathname.match(/^\/b\/(\d+)\//)?.[1];
  const cur = here ? +here : HUB.branches.find(b => b.is_main)?.id;
  const opts = HUB.branches.map(b => `<option value="${b.url}" ${b.id === cur ? 'selected' : ''}>${esc(HUB.user.role === 'super' ? `${b.client} · ${b.name}` : `فرع ${b.name}`)}</option>`).join('');
  bar.innerHTML = `${HUB.branches.length > 1 ? `<select id="branch-sw" title="غير الفرع">${opts}</select>` : ''}
    ${['super', 'owner'].includes(HUB.user.role) ? `<a class="hub-link" href="/hub">${HUB.user.role === 'super' ? '🛠️ لوحتي الكبيرة' : '🏢 كل الفروع'}</a>` : ''}
    <span class="muted">👤 ${esc(HUB.user.name || HUB.user.username)}</span>`;
  bar.classList.remove('hidden');
  const sw = $('#branch-sw'); if (sw) sw.onchange = () => { location.href = sw.value; };
}