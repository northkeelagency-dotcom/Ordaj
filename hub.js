// لوحة Orderji: لوحتك الكبيرة (كل العملاء) ولوحة صاحب البيزنس (كل فروعه)
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const money = v => `${Math.round(+v || 0).toLocaleString('en-US')} ج`;
const num = v => (+v || 0).toLocaleString('en-US');
const toast = t => { const el = $('#toast'); el.textContent = t; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2800); };
const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];
const dayName = d => DAYS[new Date(d + 'T12:00').getDay()];
const PLAN = { basic: 'أساسي', pro: 'برو', chain: 'سلاسل (فروع كتير)' };
const STATUS = { trial: 'تجربة', active: 'شغال', suspended: 'موقوف' };
const OB = { new: 'جديد', setup: 'بنجهزه', live: 'اشتغل', rejected: 'مرفوض' };
const ROLE = { owner: 'صاحب البيزنس (كل الفروع)', manager: 'مدير فرع', staff: 'موظف (الأوردرات بس)', kitchen: 'شاشة المطبخ' };
const plusDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
async function api(url, opts = {}) {
  const r = await fetch('/hub/api' + url, { ...opts, headers: opts.body ? { 'Content-Type': 'application/json' } : {}, body: opts.body ? JSON.stringify(opts.body) : undefined });
  if (r.status === 401) { location.href = '/login?next=/hub'; throw new Error('login'); }
  const j = await r.json();
  if (!r.ok) { toast(j.error || 'حصل خطأ'); throw new Error(j.error); }
  return j;
}
const subChip = c => {
  if (!c.sub_until) return '<span class="muted">مفيش</span>';
  const cls = c.days_left < 0 ? 'bad' : c.days_left <= 7 ? 'warn' : 'ok';
  return `<span class="chip ${cls}">${c.sub_until} · ${c.days_left < 0 ? `خلص من ${-c.days_left} يوم` : `فاضل ${c.days_left} يوم`}</span>`;
};
const waDot = b => !b.active ? '<span class="dot"></span>متوقف' : !b.up ? '<span class="dot off"></span>مش شغال' : b.wa?.status === 'connected' ? `<span class="dot on"></span>واتساب متربط` : '<span class="dot mid"></span>واتساب مش متربط';

let ME = null, VIEW = 'home', ARG = null, WIZ = null;
const SUPER_TABS = [['home', '🏠 الرئيسية'], ['clients', '👥 العملاء'], ['add', '➕ إضافة عميل'], ['onboarding', '📝 طلبات الانضمام'], ['account', '⚙️ حسابي']];
function nav(badge = 0) {
  const tabs = ME.user.role === 'super' ? SUPER_TABS : [['owner', '🏢 فروعي'], ['account', '⚙️ حسابي']];
  $('#nav').innerHTML = tabs.map(([k, t]) => `<button class="${VIEW === k || (k === 'clients' && VIEW === 'client') ? 'active' : ''}" onclick="go('${k}')">${t}${k === 'onboarding' && badge ? `<span class="badge">${badge}</span>` : ''}</button>`).join('');
}
window.go = (v, arg = null) => { VIEW = v; ARG = arg; history.replaceState(null, '', `#${v}${arg ? '/' + arg : ''}`); render(); window.scrollTo(0, 0); };
$('#logout').onclick = async () => { await fetch('/hub/api/logout', { method: 'POST' }); location.href = '/login'; };

async function render() {
  nav(window._ob || 0);
  const m = $('#main');
  try {
    if (VIEW === 'home') m.innerHTML = await viewHome();
    else if (VIEW === 'clients') m.innerHTML = await viewClients();
    else if (VIEW === 'client') m.innerHTML = await viewClient(+ARG);
    else if (VIEW === 'add') m.innerHTML = viewAdd();
    else if (VIEW === 'onboarding') m.innerHTML = await viewOnboarding();
    else if (VIEW === 'owner') m.innerHTML = await viewOwner(ARG);
    else if (VIEW === 'account') m.innerHTML = viewAccount();
  } catch (e) { if (e.message !== 'login') m.innerHTML = `<div class="card">حصل خطأ: ${esc(e.message)}</div>`; }
  nav(window._ob || 0);
  if (VIEW === 'add') bindWiz();
}

// ===== الرئيسية =====
async function viewHome() {
  const o = await api('/overview'); window._ob = o.kpis.onboarding_new; window._ov = o;
  const k = o.kpis;
  return `<h2>👋 أهلا ${esc(ME.user.name || ME.user.username)}</h2>
  <div class="kpis">
    <div class="kpi main"><small>الدخل الشهري (العملاء الشغالين)</small><b>${money(k.mrr)}</b></div>
    <div class="kpi"><small>اتدفع الشهر ده</small><b>${money(k.paid_month)}</b></div>
    <div class="kpi good"><small>عملاء شغالين</small><b>${k.active}</b></div>
    <div class="kpi warn"><small>في تجربة</small><b>${k.trial}</b></div>
    <div class="kpi"><small>كل الفروع</small><b>${k.branches}</b></div>
    <div class="kpi ${k.expiring ? 'warn' : ''}"><small>اشتراكات بتخلص خلال أسبوع</small><b>${k.expiring}</b></div>
    <div class="kpi ${k.wa_off ? 'warn' : ''}"><small>فروع الواتساب فيها مش متربط</small><b>${k.wa_off}</b></div>
    <div class="kpi ${k.down ? 'bad' : ''}"><small>فروع واقعة</small><b>${k.down}</b></div>
    <div class="kpi"><small>أوردرات النهارده (كل العملاء)</small><b>${num(k.today_orders)}</b></div>
    <div class="kpi"><small>مبيعات الشهر (كل العملاء)</small><b>${money(k.month_sales)}</b></div>
    <div class="kpi ${k.onboarding_new ? 'warn' : ''}" style="cursor:pointer" onclick="go('onboarding')"><small>طلبات انضمام جديدة</small><b>${k.onboarding_new}</b></div>
  </div>
  <div class="card alerts"><h3>🔔 محتاج تشوفه</h3>${o.alerts.map(a => `<div class="a ${a.level}" onclick="go('client',${a.client_id})">${esc(a.text)}</div>`).join('') || '<p class="muted">كله تمام ✅</p>'}</div>
  <div class="card"><h3>🏪 حالة كل الفروع</h3><div class="tbl-wrap"><table><tr><th>العميل</th><th>الفرع</th><th>الحالة</th><th>أوردرات النهارده</th><th>مبيعات النهارده</th><th>أوردرات شغالة دلوقتي</th><th>شكاوى</th><th></th></tr>
    ${o.branches.map(b => `<tr><td>${esc(o.clients.find(c => c.id === b.client_id)?.name)}</td><td><b>${esc(b.name)}</b>${b.is_main ? ' <span class="chip">الأساسي</span>' : ''}</td><td>${waDot(b)}</td>
      <td>${num(b.today?.n)}</td><td>${money(b.today?.sales)}</td><td>${num(b.live)}</td><td>${b.openTickets ? `<span class="chip bad">${b.openTickets}</span>` : '0'}</td>
      <td><a class="btn small ghost" href="${b.url}" target="_blank">افتح لوحته</a></td></tr>`).join('')}</table></div></div>`;
}

// ===== العملاء =====
async function viewClients() {
  const o = await api('/overview'); window._ob = o.kpis.onboarding_new;
  return `<div class="row"><h2>👥 العملاء (${o.clients.length})</h2><span class="spacer"></span><input id="q" placeholder="🔎 دور باسم العميل" style="max-width:260px" oninput="filterClients()"><button onclick="go('add')">➕ إضافة عميل</button></div>
  <div class="card tbl-wrap"><table id="ctbl"><tr><th>العميل</th><th>صاحبه</th><th>الباقة</th><th>الحالة</th><th>الاشتراك لحد</th><th>الفروع</th><th>واتساب</th><th>أوردرات الشهر</th><th>مبيعات الشهر</th></tr>
  ${o.clients.map(c => `<tr class="click" data-name="${esc(c.name)}" onclick="go('client',${c.id})"><td><b>${esc(c.name)}</b><br><small class="muted">${esc(c.category)}</small></td>
    <td>${esc(c.owner_name)}<br><small class="muted" dir="ltr">${esc(c.owner?.username || '')}</small></td><td>${PLAN[c.plan] || esc(c.plan)}<br><small class="muted">${money(c.price)} / شهر</small></td>
    <td><span class="chip ${c.status}">${STATUS[c.status] || c.status}</span></td><td>${subChip(c)}</td><td>${c.branches}</td><td>${c.wa_ok}/${c.branches}</td><td>${num(c.month_orders)}</td><td>${money(c.month_sales)}</td></tr>`).join('')}</table></div>`;
}
window.filterClients = () => { const q = $('#q').value.trim(); document.querySelectorAll('#ctbl tr[data-name]').forEach(r => r.classList.toggle('hidden', q && !r.dataset.name.includes(q))); };

async function viewClient(id) {
  const d = await api(`/clients/${id}`); const c = d.client; window._cl = d;
  const f = (k, label, type = 'text', extra = '') => `<div><label>${label}</label><input id="c-${k}" type="${type}" value="${esc(c[k])}" ${extra}></div>`;
  return `<div class="back"><a href="#" onclick="go('clients');return false">→ كل العملاء</a></div>
  <div class="row"><h2>${esc(c.name)}</h2><span class="chip ${c.status}">${STATUS[c.status]}</span>${subChip(c)}<span class="spacer"></span>
    <button class="ghost" onclick="go('owner',${c.id})">👁️ شوف لوحة صاحب البيزنس</button>
    ${c.status === 'suspended' ? `<button class="green" onclick="setStatus(${c.id},'active')">▶️ رجع الخدمة</button>` : `<button class="red" onclick="setStatus(${c.id},'suspended')">⏸️ وقف الخدمة</button>`}</div>
  <div class="card"><h3>🏪 الفروع (${d.branches.length})</h3><div class="branch-cards">
    ${d.branches.map(b => { const s = b.stats; return `<div class="bcard"><h4>${esc(b.name)} ${b.is_main ? '<span class="chip">الأساسي</span>' : ''}</h4><small class="muted">${esc(b.address || b.area)}</small><div style="margin-top:6px">${waDot(s)} ${s.wa?.me ? `<small class="muted" dir="ltr">${esc(String(s.wa.me).split(/[:@]/)[0])}</small>` : ''}</div>
      <div class="nums"><div><small>أوردرات النهارده</small><b>${num(s.today?.n)}</b></div><div><small>مبيعات النهارده</small><b>${money(s.today?.sales)}</b></div><div><small>أوردرات الشهر</small><b>${num(s.monthStats?.n)}</b></div><div><small>ربح الشهر</small><b>${money(s.monthStats?.profit)}</b></div></div>
      <div class="row"><a class="btn small" href="/b/${b.id}/" target="_blank">افتح لوحته</a>${ME.user.role === 'super' && b.active ? `<button class="small ${s.wa?.status === 'connected' ? 'ghost' : 'green'}" onclick="waBranch(${b.id})">${s.wa?.status === 'connected' ? 'الواتساب' : 'اربط الواتساب'}</button>` : ''}${b.is_main ? '' : b.active ? `<button class="small ghost" onclick="branchActive(${b.id},false)">⏸️ وقف الفرع</button>` : `<button class="small green" onclick="branchActive(${b.id},true)">▶️ شغله</button>`}</div></div>`; }).join('')}
    <div class="bcard" style="border-style:dashed"><h4>➕ فرع جديد</h4>
      <label>اسم الفرع</label><input id="nb-name" placeholder="مثلا: المعادي"><label>العنوان</label><input id="nb-address">
      <label>المنيو</label><select id="nb-tpl"><option value="empty">فاضي (يتملى من اللوحة)</option><option value="khaltabeta">نسخة من منيو خلطبيطة</option></select>
      <button style="margin-top:10px" onclick="addBranch(${c.id})">ضيف الفرع</button></div>
  </div></div>
  <div class="grid2">
    <div class="card"><h3>📇 بيانات العميل</h3>
      <div class="grid2">${f('name', 'اسم البيزنس')}${f('category', 'نوع الأكل')}${f('owner_name', 'صاحب البيزنس')}${f('phone', 'موبايله', 'tel', 'dir="ltr"')}${f('email', 'الإيميل', 'email', 'dir="ltr"')}
      <div><label>الباقة</label><select id="c-plan">${Object.entries(PLAN).map(([k, t]) => `<option value="${k}" ${c.plan === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${f('price', 'سعر الاشتراك الشهري', 'number')}
      <div><label>الحالة</label><select id="c-status">${Object.entries(STATUS).map(([k, t]) => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${f('sub_until', 'الاشتراك لحد', 'date')}${f('instapay', 'إنستاباي', 'text', 'dir="ltr"')}${f('vodafone', 'فودافون كاش', 'tel', 'dir="ltr"')}</div>
      <label>ملاحظات</label><textarea id="c-notes" rows="3">${esc(c.notes)}</textarea>
      <button style="margin-top:12px" onclick="saveClient(${c.id})">💾 حفظ</button></div>
    <div>
      <div class="card"><h3>💰 الاشتراك والمدفوعات</h3>
        <div class="grid3"><div><label>المبلغ</label><input id="p-amount" type="number" value="${esc(c.price)}"></div><div><label>كام شهر</label><input id="p-months" type="number" value="1" min="1"></div><div><label>ملاحظة</label><input id="p-note" placeholder="إنستاباي مثلا"></div></div>
        <button style="margin-top:10px" class="green" onclick="addPayment(${c.id})">✅ سجل دفعة ومد الاشتراك</button>
        <table style="margin-top:12px"><tr><th>التاريخ</th><th>المبلغ</th><th>شهور</th><th>ملاحظة</th></tr>${d.payments.map(p => `<tr><td>${p.created_at.slice(0, 10)}</td><td>${money(p.amount)}</td><td>${p.months}</td><td>${esc(p.note)}</td></tr>`).join('') || '<tr><td colspan="4" class="muted">لسه مفيش</td></tr>'}</table></div>
      <div class="card"><h3>🔑 الحسابات (يوزر وباسورد)</h3>
        <table><tr><th>اليوزر</th><th>الصلاحية</th><th>آخر دخول</th><th></th></tr>${d.users.map(u => `<tr class="${u.active ? '' : 'muted'}"><td dir="ltr" style="text-align:right"><b>${esc(u.username)}</b><br><small>${esc(u.name)}</small></td>
          <td>${ROLE[u.role]}${u.branch_id ? `<br><small class="muted">فرع ${esc(d.branches.find(b => b.id === u.branch_id)?.name || '')}</small>` : ''}</td><td><small>${esc(u.last_login || 'لسه')}</small></td>
          <td><button class="small ghost" onclick="resetPw(${u.id})">باسورد جديد</button> <button class="small ghost" onclick="userActive(${u.id},${!u.active})">${u.active ? 'اقفله' : 'فعله'}</button></td></tr>`).join('')}</table>
        <h4 style="margin:14px 0 0">➕ حساب جديد</h4>
        <div class="grid2"><div><label>اليوزر (إنجليزي)</label><input id="u-username" dir="ltr" placeholder="nasr.cashier"></div><div><label>الاسم</label><input id="u-name"></div>
        <div><label>الصلاحية</label><select id="u-role">${Object.entries(ROLE).map(([k, t]) => `<option value="${k}" ${k === 'staff' ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
        <div><label>الفرع</label><select id="u-branch">${d.branches.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('')}</select></div></div>
        <button style="margin-top:10px" onclick="addUser(${c.id})">اعمل الحساب</button><div id="u-out"></div></div>
    </div>
  </div>`;
}
const credBox = (title, x) => `<div class="cred">${title}<br>🔗 الرابط: <code>${location.origin}/login</code><br>👤 اليوزر: <code>${esc(x.username)}</code><br>🔒 الباسورد: <code>${esc(x.password)}</code><br><small class="muted">الباسورد ده بيظهر مرة واحدة بس، انسخه دلوقتي.</small></div>`;
// ===== ربط واتساب الفرع: من هنا بس (صاحب المطعم بيشوف الرقم المتوصل بس) =====
let WA_T = null;
window.waBranch = async id => {
  const b = window._cl?.branches.find(x => x.id === id);
  const box = document.createElement('div'); box.className = 'wa-modal'; box.id = 'wa-modal';
  box.innerHTML = `<div class="wa-box"><div class="row"><h3 style="margin:0">واتساب فرع ${esc(b?.name || '')}</h3><span class="spacer"></span><button class="small ghost" onclick="waClose()">قفل</button></div><div id="wa-in">بنجيب الحالة...</div></div>`;
  document.body.appendChild(box); box.onclick = e => { if (e.target === box) waClose(); };
  const draw = async () => {
    let w; try { w = await api(`/branches/${id}/wa`); } catch { return; }
    const el = document.getElementById('wa-in'); if (!el) return;
    if (w.status === 'connected') el.innerHTML = `<p class="chip ok" style="font-size:16px">متربط على +${esc(String(w.me || '').split(/[:@]/)[0])}</p><p class="muted">صاحب المطعم بيشوف الرقم ده بس، ومش هيقدر يفصله.</p><button class="red" onclick="waLogout(${id})">افصل الرقم</button>`;
    else el.innerHTML = `<p class="muted">${w.status === 'down' ? 'الفرع مش شغال دلوقتي.' : w.status === 'waiting_scan' ? 'على موبايل المطعم: واتساب ← الأجهزة المرتبطة ← ربط جهاز.' : 'اكتب رقم المطعم واطلب كود، أو سيبه فاضي وامسح الـ QR.'}</p>
      ${w.pairingCode ? `<div class="pair">${esc(w.pairingCode.replace(/(.{4})/, '$1-'))}</div><p class="muted" style="text-align:center">اختار "الربط برقم الهاتف" واكتب الكود ده. تقدر تبعته لصاحب المطعم على الواتساب.</p>` : ''}
      ${w.qr ? `<img class="qr" src="${w.qr}" alt="QR">` : ''}
      ${w.error ? `<p class="chip bad">${esc(w.error)}</p>` : ''}
      <div class="row"><input id="wa-ph" dir="ltr" placeholder="01012345678" style="flex:1"><button onclick="waConnect(${id})">${w.qr || w.pairingCode ? 'كود جديد' : 'اربط'}</button></div>`;
  };
  await draw(); clearInterval(WA_T); WA_T = setInterval(draw, 3000);
};
window.waClose = () => { clearInterval(WA_T); document.getElementById('wa-modal')?.remove(); render(); };
window.waConnect = async id => { await api(`/branches/${id}/wa/connect`, { method: 'POST', body: { phone: document.getElementById('wa-ph').value } }); toast('بنجهز الكود...'); };
window.waLogout = async id => { if (!confirm('تفصل رقم الواتساب من الفرع ده؟ البوت هيقف يرد لحد ما تربطه تاني.')) return; await api(`/branches/${id}/wa/logout`, { method: 'POST' }); toast('اتفصل'); };
window.setStatus = async (id, status) => { if (status === 'suspended' && !confirm('البوت هيقف في كل فروعه ويقول للعملاء إن الطلب واقف مؤقتاً. متأكد؟')) return; await api(`/clients/${id}`, { method: 'POST', body: { status } }); toast(status === 'suspended' ? 'الخدمة اتوقفت ⏸️' : 'الخدمة رجعت ✅'); render(); };
window.saveClient = async id => { const b = {}; for (const k of ['name', 'category', 'owner_name', 'phone', 'email', 'plan', 'price', 'status', 'sub_until', 'instapay', 'vodafone', 'notes']) b[k] = $(`#c-${k}`).value; await api(`/clients/${id}`, { method: 'POST', body: b }); toast('اتحفظ ✅'); render(); };
window.addPayment = async id => { const r = await api(`/clients/${id}/payments`, { method: 'POST', body: { amount: $('#p-amount').value, months: $('#p-months').value, note: $('#p-note').value } }); toast(`اتسجلت ✅ الاشتراك بقى لحد ${r.sub_until}`); render(); };
window.addBranch = async id => { if (!$('#nb-name').value.trim()) return toast('اكتب اسم الفرع'); toast('⏳ بنجهز الفرع...'); await api(`/clients/${id}/branches`, { method: 'POST', body: { name: $('#nb-name').value, address: $('#nb-address').value, template: $('#nb-tpl').value } }); toast('الفرع اتعمل ✅'); render(); };
window.branchActive = async (id, active) => { if (!active && !confirm('الفرع ده هيقف خالص (البوت واللوحة). متأكد؟')) return; await api(`/branches/${id}`, { method: 'POST', body: { active } }); toast(active ? 'الفرع اشتغل ✅' : 'الفرع وقف ⏸️'); render(); };
window.resetPw = async id => { if (!confirm('هنعمل باسورد جديد والقديم هيبطل. تمام؟')) return; const r = await api(`/users/${id}`, { method: 'POST', body: { reset: true } }); $('#u-out').innerHTML = credBox('🔑 الباسورد الجديد:', r); };
window.userActive = async (id, active) => { await api(`/users/${id}`, { method: 'POST', body: { active } }); render(); };
window.addUser = async id => { const r = await api(`/clients/${id}/users`, { method: 'POST', body: { username: $('#u-username').value, name: $('#u-name').value, role: $('#u-role').value, branch_id: $('#u-branch').value } }); await render(); $('#u-out').innerHTML = credBox('✅ الحساب اتعمل:', r); };

// ===== إضافة عميل (خطوة بخطوة) =====
const WSTEPS = ['البيزنس', 'الفروع', 'المنيو والدفع', 'الباقة', 'حساب الدخول', 'مراجعة'];
const newWiz = () => ({ step: 0, onboarding_id: null, template: 'empty',
  client: { name: '', category: '', owner_name: '', phone: '', email: '', plan: 'basic', price: 900, status: 'trial', sub_until: plusDays(14), notes: '', instapay: '', vodafone: '' },
  branches: [{ name: 'الفرع الرئيسي', area: '', address: '', maps: '', wa_number: '', hours: '', delivery_fee: 20, delivery_areas: '' }], owner: { username: '', password: '' } });
function viewAdd() {
  if (!WIZ) WIZ = newWiz();
  const W = WIZ, C = W.client;
  const cin = (k, label, type = 'text', extra = '') => `<div><label>${label}</label><input data-c="${k}" type="${type}" value="${esc(C[k])}" ${extra}></div>`;
  const head = `<h2>➕ إضافة عميل جديد</h2>${W.onboarding_id ? `<p class="chip new">من طلب انضمام رقم ${W.onboarding_id}</p>` : ''}<div class="steps">${WSTEPS.map((s, i) => `<span class="${i === W.step ? 'on' : i < W.step ? 'done' : ''}">${i + 1}. ${s}</span>`).join('')}</div>`;
  let body = '';
  if (W.step === 0) body = `<h3>🍽️ بيانات البيزنس</h3><div class="grid2">${cin('name', 'اسم البيزنس *')}${cin('category', 'نوع الأكل')}${cin('owner_name', 'اسم صاحب البيزنس')}${cin('phone', 'موبايله', 'tel', 'dir="ltr"')}${cin('email', 'الإيميل', 'email', 'dir="ltr"')}</div><label>ملاحظات</label><textarea data-c="notes" rows="3">${esc(C.notes)}</textarea>`;
  if (W.step === 1) body = `<h3>🏪 الفروع</h3><p class="muted">كل فرع بيبقى سيستم لوحده: رقم واتساب وبوت ولوحة أوردرات ومخزون منفصلين. صاحب البيزنس بيشوفهم كلهم من حسابه.</p>
    ${W.branches.map((b, i) => `<div class="brow"><div class="row"><h4>فرع ${i + 1}</h4><span class="spacer"></span>${W.branches.length > 1 ? `<button class="small ghost" onclick="wizDelBranch(${i})">مسح</button>` : ''}</div>
      <div class="grid3"><div><label>اسم الفرع *</label><input data-b="${i}" data-f="name" value="${esc(b.name)}"></div><div><label>المنطقة</label><input data-b="${i}" data-f="area" value="${esc(b.area)}"></div><div><label>رقم واتساب الأوردرات</label><input data-b="${i}" data-f="wa_number" value="${esc(b.wa_number)}" dir="ltr"></div></div>
      <div class="grid2"><div><label>العنوان</label><input data-b="${i}" data-f="address" value="${esc(b.address)}"></div><div><label>لينك جوجل مابس (للتقييمات)</label><input data-b="${i}" data-f="maps" value="${esc(b.maps)}" dir="ltr"></div></div>
      <div class="grid3"><div><label>المواعيد</label><input data-b="${i}" data-f="hours" value="${esc(b.hours)}"></div><div><label>سعر التوصيل</label><input data-b="${i}" data-f="delivery_fee" type="number" value="${esc(b.delivery_fee)}"></div><div><label>مناطق التوصيل</label><input data-b="${i}" data-f="delivery_areas" value="${esc(b.delivery_areas)}"></div></div></div>`).join('')}
    <button class="ghost" onclick="wizAddBranch()">➕ فرع كمان</button>`;
  if (W.step === 2) body = `<h3>📋 المنيو والدفع</h3><label>المنيو بيبدأ إزاي؟</label>
    <div class="checks"><label><input type="radio" name="tpl" value="empty" ${W.template === 'empty' ? 'checked' : ''}> منيو فاضي، وتدخل الأصناف من تاب المنيو في لوحة الفرع</label>
    <label><input type="radio" name="tpl" value="khaltabeta" ${W.template === 'khaltabeta' ? 'checked' : ''}> نسخة من منيو خلطبيطة (للتجربة أو لو نفس المنيو)</label></div>
    <div class="grid2">${cin('instapay', 'حساب إنستاباي', 'text', 'dir="ltr"')}${cin('vodafone', 'رقم فودافون كاش', 'tel', 'dir="ltr"')}</div>`;
  if (W.step === 3) body = `<h3>💳 الباقة والاشتراك</h3><div class="grid2">
    <div><label>الباقة</label><select data-c="plan">${Object.entries(PLAN).map(([k, t]) => `<option value="${k}" ${C.plan === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    ${cin('price', 'سعر الاشتراك الشهري (جنيه)', 'number')}
    <div><label>الحالة</label><select data-c="status"><option value="trial" ${C.status === 'trial' ? 'selected' : ''}>تجربة مجانية</option><option value="active" ${C.status === 'active' ? 'selected' : ''}>شغال (بيدفع)</option></select></div>
    ${cin('sub_until', 'الاشتراك / التجربة لحد', 'date')}</div>`;
  if (W.step === 4) { if (!W.owner.username) W.owner.username = suggestUser(C.name);
    body = `<h3>🔑 حساب صاحب البيزنس</h3><p class="muted">بالحساب ده هيدخل يشوف كل فروعه. بعد كده تقدر تعمل حسابات لمديرين الفروع والموظفين من صفحة العميل.</p>
    <div class="grid2"><div><label>اليوزر (إنجليزي)</label><input id="w-user" dir="ltr" value="${esc(W.owner.username)}"></div>
    <div><label>الباسورد <small>(سيبه فاضي ويتعمل لوحده)</small></label><input id="w-pass" dir="ltr" value="${esc(W.owner.password)}" placeholder="أوتوماتيك"></div></div>`; }
  if (W.step === 5) body = `<h3>✅ راجع قبل ما تعمل العميل</h3><dl class="qa">
    <dt>البيزنس</dt><dd>${esc(C.name)} ${C.category ? `(${esc(C.category)})` : ''}</dd><dt>صاحبه</dt><dd>${esc(C.owner_name)} <span dir="ltr">${esc(C.phone)}</span></dd>
    <dt>الفروع</dt><dd>${W.branches.map(b => esc(b.name)).join('، ')}</dd><dt>المنيو</dt><dd>${W.template === 'khaltabeta' ? 'نسخة من منيو خلطبيطة' : 'فاضي'}</dd>
    <dt>الباقة</dt><dd>${PLAN[C.plan]} · ${money(C.price)} / شهر · ${C.status === 'trial' ? 'تجربة' : 'شغال'} لحد ${esc(C.sub_until)}</dd><dt>اليوزر</dt><dd dir="ltr" style="text-align:right">${esc(W.owner.username)}</dd></dl>`;
  if (W.step === 6) return head.replace(/<div class="steps">[\s\S]*<\/div>$/, '') + W.result;
  return head + `<div class="card">${body}<div class="row" style="margin-top:16px">${W.step ? '<button class="ghost" onclick="wizGo(-1)">→ رجوع</button>' : ''}<span class="spacer"></span><button onclick="wizGo(1)">${W.step === 5 ? '🚀 اعمل العميل وشغل فروعه' : 'التالي ←'}</button></div></div>`;
}
const suggestUser = n => (String(n).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 20)) || `client${Date.now() % 10000}`;
function bindWiz() {
  document.querySelectorAll('[data-c]').forEach(el => el.oninput = el.onchange = () => { WIZ.client[el.dataset.c] = el.value; });
  document.querySelectorAll('[data-b]').forEach(el => el.oninput = () => { WIZ.branches[+el.dataset.b][el.dataset.f] = el.value; });
  document.querySelectorAll('[name=tpl]').forEach(el => el.onchange = () => { WIZ.template = el.value; });
  const u = $('#w-user'), p = $('#w-pass'); if (u) u.oninput = () => { WIZ.owner.username = u.value; }; if (p) p.oninput = () => { WIZ.owner.password = p.value; };
}
window.wizAddBranch = () => { WIZ.branches.push({ name: '', area: '', address: '', maps: '', wa_number: '', hours: '', delivery_fee: 20, delivery_areas: '' }); render(); };
window.wizDelBranch = i => { WIZ.branches.splice(i, 1); render(); };
window.wizGo = async d => {
  const W = WIZ;
  if (d > 0) {
    if (W.step === 0 && !W.client.name.trim()) return toast('اكتب اسم البيزنس');
    if (W.step === 1 && W.branches.some(b => !String(b.name).trim())) return toast('اكتب اسم كل فرع');
    if (W.step === 4 && !/^[a-z0-9._-]{3,30}$/i.test(W.owner.username.trim())) return toast('اليوزر لازم يكون إنجليزي (حروف وأرقام) من 3 حروف على الأقل');
    if (W.step === 4 && W.owner.password && W.owner.password.length < 6) return toast('الباسورد لازم 6 حروف على الأقل');
    if (W.step === 5) {
      toast('⏳ بنعمل العميل ونشغل فروعه...');
      const r = await api('/clients', { method: 'POST', body: { client: W.client, branches: W.branches, owner: W.owner, template: W.template, onboarding_id: W.onboarding_id } });
      const msg = `أهلا ${W.client.owner_name || ''} 👋\nحسابك على Orderji جاهز ✅\n🔗 ${location.origin}/login\n👤 اليوزر: ${r.login.username}\n🔒 الباسورد: ${r.login.password}\nمن حسابك هتشوف كل فروعك وأوردراتها وأرباحها.`;
      W.result = `<div class="card"><h2>🎉 ${esc(W.client.name)} اتضاف</h2>${credBox('حساب صاحب البيزنس:', r.login)}
        <h3 style="margin-top:16px">الفروع</h3><div class="row">${r.branches.map(b => `<a class="btn ghost" href="${b.url}" target="_blank">افتح لوحة ${esc(b.name)}</a>`).join('')}</div>
        <p class="muted">الخطوة الجاية في كل فرع: تاب "📱 ربط واتساب" وتربط رقم الأوردرات بتاع الفرع، وبعدين تدخل المنيو والأسعار.</p>
        <h3>رسالة جاهزة تبعتها لصاحب البيزنس</h3><textarea id="w-msg" rows="7">${esc(msg)}</textarea>
        <div class="row" style="margin-top:10px"><button onclick="navigator.clipboard.writeText($('#w-msg').value).then(()=>toast('اتنسخت ✅'))">📋 انسخ الرسالة</button><button class="ghost" onclick="go('client',${r.id})">افتح صفحة العميل</button><button class="ghost" onclick="WIZ=null;go('add')">➕ عميل تاني</button></div></div>`;
      W.step = 6; WIZ = W; render(); WIZ = null; window._wizDone = W; return;
    }
  }
  W.step = Math.max(0, W.step + d); render();
};

// ===== طلبات الانضمام =====
async function viewOnboarding() {
  const list = await api('/onboarding'); window._obl = list; window._ob = list.filter(o => o.status === 'new').length;
  const open = ARG ? list.find(o => o.id === +ARG) : null;
  const link = `${location.origin}/join`;
  if (open) {
    const d = open.data;
    return `<div class="back"><a href="#" onclick="go('onboarding');return false">→ كل الطلبات</a></div>
    <div class="row"><h2>${esc(d.restaurant)}</h2><span class="chip ${open.status}">${OB[open.status]}</span><span class="spacer"></span>
      ${open.client_id ? `<button class="ghost" onclick="go('client',${open.client_id})">صفحة العميل</button>` : `<button onclick="convertOb(${open.id})">🚀 حوله لعميل</button>`}
      <select onchange="obStatus(${open.id},this.value)">${Object.entries(OB).map(([k, t]) => `<option value="${k}" ${open.status === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="card"><dl class="qa">
      <dt>نوع الأكل</dt><dd>${esc(d.category)}</dd><dt>صاحب المطعم</dt><dd>${esc(d.owner_name)}</dd><dt>موبايله</dt><dd dir="ltr" style="text-align:right">${esc(d.owner_phone)} <a href="https://wa.me/${esc(String(d.owner_phone || '').replace(/\D/g, '').replace(/^0/, '20'))}" target="_blank">واتساب</a></dd>
      <dt>الإيميل</dt><dd>${esc(d.email)}</dd><dt>رقم الأوردرات</dt><dd dir="ltr" style="text-align:right">${esc(d.wa_number)}</dd>
      <dt>الدفع</dt><dd>${(d.payments || []).map(p => ({ cash: 'كاش', instapay: 'إنستاباي', vodafone: 'فودافون كاش' }[p])).join('، ')} ${d.instapay ? `· إنستاباي: ${esc(d.instapay)}` : ''} ${d.vodafone ? `· فودافون: ${esc(d.vodafone)}` : ''}</dd>
      <dt>التوصيل</dt><dd>${{ delivery_pickup: 'توصيل واستلام', delivery: 'توصيل بس', pickup: 'استلام بس' }[d.delivery] || ''}</dd><dt>الموظفين</dt><dd>${esc(d.staff)}</dd><dt>عرفنا منين</dt><dd>${esc(d.source)}</dd><dt>ملاحظات</dt><dd>${esc(d.notes)}</dd>
      <dt>اتبعت</dt><dd>${esc(open.created_at)}</dd></dl></div>
    <div class="card"><h3>🏪 الفروع (${(d.branches || []).length})</h3><table><tr><th>الفرع</th><th>العنوان</th><th>المواعيد</th><th>مناطق التوصيل</th><th>التوصيل</th><th>الخريطة</th></tr>
      ${(d.branches || []).map(b => `<tr><td><b>${esc(b.name)}</b></td><td>${esc(b.address)}</td><td>${esc(b.hours)}</td><td>${esc(b.areas)}</td><td>${esc(b.fee)}</td><td>${b.maps ? `<a href="${esc(b.maps)}" target="_blank" rel="noopener">فتح</a>` : ''}</td></tr>`).join('')}</table></div>
    <div class="card"><h3>📋 المنيو واللوجو</h3><div class="files">${open.files.map(f => /\.pdf$/.test(f.name) ? `<a href="/hub/files/${encodeURIComponent(f.name)}" target="_blank">📄<br>${esc(f.original)}</a>` : `<a href="/hub/files/${encodeURIComponent(f.name)}" target="_blank"><img src="/hub/files/${encodeURIComponent(f.name)}"><br>${f.field === 'logo' ? 'اللوجو' : esc(f.original)}</a>`).join('') || '<p class="muted">مفيش ملفات</p>'}</div>
      ${d.menu_text ? `<pre style="white-space:pre-wrap;background:var(--bg);padding:12px;border-radius:12px">${esc(d.menu_text)}</pre>` : ''}</div>
    <div class="card"><h3>📝 ملاحظاتك</h3><textarea id="ob-note" rows="3">${esc(open.note)}</textarea><button style="margin-top:8px" class="small" onclick="obNote(${open.id})">حفظ</button></div>`;
  }
  return `<h2>📝 طلبات الانضمام</h2>
  <div class="card"><h3>🔗 لينك الفورم اللي تبعته للمطاعم</h3><div class="row"><input value="${link}" readonly dir="ltr" style="max-width:420px"><button class="small" onclick="navigator.clipboard.writeText('${link}').then(()=>toast('اتنسخ ✅'))">انسخ</button><a class="btn small ghost" href="/join" target="_blank">شوف الفورم</a></div>
    <p class="muted">⚠️ اللينك ده شغال على اللابتوب بس دلوقتي. عشان المطاعم تفتحه من موبايلاتها لازم السيستم يترفع على الدومين.</p></div>
  <div class="card tbl-wrap"><table><tr><th>المطعم</th><th>صاحبه</th><th>الموبايل</th><th>الفروع</th><th>اتبعت</th><th>الحالة</th></tr>
    ${list.map(o => `<tr class="click" onclick="go('onboarding',${o.id})"><td><b>${esc(o.data.restaurant)}</b><br><small class="muted">${esc(o.data.category)}</small></td><td>${esc(o.data.owner_name)}</td><td dir="ltr" style="text-align:right">${esc(o.data.owner_phone)}</td><td>${(o.data.branches || []).length}</td><td>${o.created_at.slice(0, 16)}</td><td><span class="chip ${o.status}">${OB[o.status]}</span></td></tr>`).join('') || '<tr><td colspan="6" class="muted">لسه مفيش طلبات</td></tr>'}</table></div>`;
}
window.obStatus = async (id, status) => { await api(`/onboarding/${id}`, { method: 'POST', body: { status } }); toast('اتحفظ ✅'); render(); };
window.obNote = async id => { await api(`/onboarding/${id}`, { method: 'POST', body: { note: $('#ob-note').value } }); toast('اتحفظ ✅'); };
window.convertOb = id => {
  const o = window._obl.find(x => x.id === id), d = o.data; WIZ = newWiz(); WIZ.onboarding_id = id;
  Object.assign(WIZ.client, { name: d.restaurant || '', category: d.category || '', owner_name: d.owner_name || '', phone: d.owner_phone || '', email: d.email || '', instapay: d.instapay || '', vodafone: d.vodafone || '', notes: d.notes || '' });
  WIZ.branches = (d.branches || []).map(b => ({ name: b.name || 'فرع', area: '', address: b.address || '', maps: b.maps || '', wa_number: d.wa_number || '', hours: b.hours || '', delivery_fee: +b.fee || 20, delivery_areas: b.areas || '' }));
  if (!WIZ.branches.length) WIZ.branches = newWiz().branches;
  go('add');
};

// ===== لوحة صاحب البيزنس =====
async function viewOwner(cid) {
  const month = window._month || new Date().toLocaleDateString('en-CA').slice(0, 7);
  const o = await api(`/owner?month=${month}${cid ? `&client=${cid}` : ''}`);
  const bs = o.branches, T = k => bs.reduce((s, b) => s + (+b.monthStats?.[k] || 0), 0), TD = k => bs.reduce((s, b) => s + (+b.today?.[k] || 0), 0);
  // كل يوم لوحده: مجموع الفروع + كل فرع
  const days = [...new Set(bs.flatMap(b => (b.daily || []).map(d => d.day)))].sort().reverse();
  const at = (b, day) => (b.daily || []).find(d => d.day === day) || { n: 0, sales: 0, profit: 0 };
  const max = Math.max(1, ...days.map(day => bs.reduce((s, b) => s + at(b, day).sales, 0)));
  window._own = { o, days, at };
  return `${ME.user.role === 'super' ? `<div class="back"><a href="#" onclick="go('client',${o.client.id});return false">→ صفحة العميل</a> · <small class="muted">إنت شايف اللي صاحب البيزنس بيشوفه</small></div>` : ''}
  <div class="row"><h2>🏢 ${esc(o.client.name)}: كل الفروع</h2><span class="spacer"></span><label style="margin:0">الشهر</label><input type="month" value="${o.month}" style="max-width:170px" onchange="window._month=this.value;render()"></div>
  <div class="kpis">
    <div class="kpi main"><small>صافي ربح الشهر (كل الفروع)</small><b>${money(T('profit'))}</b></div>
    <div class="kpi"><small>مبيعات الشهر</small><b>${money(T('sales'))}</b></div><div class="kpi"><small>أوردرات الشهر</small><b>${num(T('n'))}</b></div>
    <div class="kpi"><small>أوردرات النهارده</small><b>${num(TD('n'))}</b></div><div class="kpi"><small>مبيعات النهارده</small><b>${money(TD('sales'))}</b></div>
    <div class="kpi"><small>أوردرات شغالة دلوقتي</small><b>${num(bs.reduce((s, b) => s + (b.live || 0), 0))}</b></div>
  </div>
  <div class="branch-cards" style="margin-bottom:16px">${bs.map(b => `<div class="bcard"><h4>📍 ${esc(b.name)}</h4><small class="muted">${esc(b.area)}</small><div style="margin-top:6px">${waDot(b)}</div>
    <div class="nums"><div><small>النهارده</small><b>${num(b.today?.n)} أوردر</b></div><div><small>مبيعات النهارده</small><b>${money(b.today?.sales)}</b></div>
    <div><small>مبيعات الشهر</small><b>${money(b.monthStats?.sales)}</b></div><div><small>ربح الشهر</small><b>${money(b.monthStats?.profit)}</b></div>
    <div><small>شغال دلوقتي</small><b>${num(b.live)}</b></div><div><small>شكاوى مفتوحة</small><b>${num(b.openTickets)}</b></div></div>
    <a class="btn small" href="${b.url}" target="_blank">افتح لوحة الفرع ←</a></div>`).join('')}</div>
  <div class="card"><h3>📊 مقارنة الفروع (${o.month})</h3><div class="tbl-wrap"><table><tr><th>الفرع</th><th>أوردرات</th><th>مبيعات</th><th>صافي ربح</th><th>متوسط الأوردر</th><th>نصيبه من المبيعات</th></tr>
    ${bs.map(b => { const m = b.monthStats || {}; const share = T('sales') ? Math.round(100 * (m.sales || 0) / T('sales')) : 0; return `<tr><td><b>${esc(b.name)}</b></td><td>${num(m.n)}</td><td>${money(m.sales)}</td><td>${money(m.profit)}</td><td>${money(m.n ? m.sales / m.n : 0)}</td>
      <td><div style="background:var(--bg);border-radius:8px;overflow:hidden;min-width:120px"><div style="width:${share}%;background:linear-gradient(90deg,var(--orange),var(--brand));color:#fff;font-size:12px;padding:2px 6px;white-space:nowrap">${share}%</div></div></td></tr>`; }).join('')}</table></div></div>
  <div class="card"><h3>📅 كل يوم لوحده</h3><p class="muted">دوس على أي يوم تشوف كل فرع عمل كام فيه.</p>
    <div class="bars">${[...days].reverse().map(day => { const s = bs.reduce((x, b) => x + at(b, day).sales, 0); return `<div class="b" style="height:${Math.max(2, 100 * s / max)}%" title="${dayName(day)} ${day}: ${money(s)}" onclick="ownerDay('${day}')"></div>`; }).join('')}</div>
    <div id="own-day"></div>
    <div class="tbl-wrap" style="margin-top:12px"><table><tr><th>اليوم</th>${bs.map(b => `<th>${esc(b.name)}</th>`).join('')}<th>الإجمالي</th><th>الربح</th></tr>
    ${days.map(day => `<tr class="click" onclick="ownerDay('${day}')"><td><b>${dayName(day)}</b> ${day}</td>${bs.map(b => `<td>${money(at(b, day).sales)}<br><small class="muted">${at(b, day).n} أوردر</small></td>`).join('')}
      <td><b>${money(bs.reduce((s, b) => s + at(b, day).sales, 0))}</b></td><td>${money(bs.reduce((s, b) => s + at(b, day).profit, 0))}</td></tr>`).join('') || `<tr><td colspan="${bs.length + 3}" class="muted">مفيش أوردرات في الشهر ده</td></tr>`}</table></div></div>`;
}
window.ownerDay = day => {
  const { o, at } = window._own, bs = o.branches;
  $('#own-day').innerHTML = `<div class="card" style="margin-top:12px;background:var(--bg)"><div class="row"><h3>📅 ${dayName(day)} ${day}</h3><span class="spacer"></span><button class="small ghost" onclick="$('#own-day').innerHTML=''">قفل</button></div>
    <div class="branch-cards">${bs.map(b => { const x = at(b, day); return `<div class="bcard"><h4>${esc(b.name)}</h4><div class="nums"><div><small>أوردرات</small><b>${x.n}</b></div><div><small>مبيعات</small><b>${money(x.sales)}</b></div><div><small>صافي ربح</small><b>${money(x.profit)}</b></div><div><small>متوسط الأوردر</small><b>${money(x.n ? x.sales / x.n : 0)}</b></div></div>
      <a class="small" href="${b.url}#reports" target="_blank">تفاصيل اليوم ده في لوحة الفرع ←</a></div>`; }).join('')}</div></div>`;
  $('#own-day').scrollIntoView({ behavior: 'smooth', block: 'center' });
};

// ===== حسابي =====
function viewAccount() {
  return `<h2>⚙️ حسابي</h2><div class="card" style="max-width:480px"><p>👤 <b dir="ltr">${esc(ME.user.username)}</b> · ${esc(ME.user.name)}</p>
    <label>الباسورد الحالي</label><input id="pw-old" type="password" dir="ltr"><label>الباسورد الجديد</label><input id="pw-new" type="password" dir="ltr"><label>اكتبه تاني</label><input id="pw-new2" type="password" dir="ltr">
    <button style="margin-top:12px" onclick="changePw()">غير الباسورد</button></div>`;
}
window.changePw = async () => { if ($('#pw-new').value !== $('#pw-new2').value) return toast('الباسورد الجديد مش زي بعضه'); await api('/password', { method: 'POST', body: { old: $('#pw-old').value, new: $('#pw-new').value } }); toast('الباسورد اتغير ✅'); go(ME.user.role === 'super' ? 'home' : 'owner'); };

(async () => {
  ME = await (await fetch('/hub/api/me')).json();
  if (!ME.user) return location.href = '/login?next=/hub';
  $('#who').textContent = ME.user.role === 'super' ? '🛠️ لوحة الإدارة' : `🏢 ${ME.user.client?.name || ''}`;
  const [v, a] = location.hash.slice(1).split('/');
  if (ME.user.role === 'super') go(v && v !== 'add' ? v : 'home', a || null);
  else go(v === 'account' ? 'account' : 'owner');
})();
