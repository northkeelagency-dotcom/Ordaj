// طباعة الريسيت على طابعة حرارية 80 مم (أو أي طابعة).
// بتطبع من جوه الصفحة نفسها (iframe مخفي) فمش محتاجة تفتح نافذة جديدة.
// عشان الطباعة تطلع على طول من غير ما تسأل: شغّل كروم على جهاز الكاشير/المطبخ بـ --kiosk-printing
(function () {
  const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PAYS = { cash: 'كاش عند الاستلام', instapay: 'إنستاباي', vodafone_cash: 'فودافون كاش' };
  const n = v => Math.round((+v || 0) * 100) / 100;
  function html(o, opt) {
    const k = opt.kitchen;
    const when = String(o.created_at || '').replace('T', ' ').slice(0, 16);
    const items = (o.items || []).map(i => `<tr><td class="q">${+i.qty || 1}×</td><td>${e(i.name)}${i.added ? ' <b>(اتضاف)</b>' : ''}${i.components && !/^\s*\[/.test(i.components) ? `<div class="c">${e(i.components)}</div>` : ''}</td>${k ? '' : `<td class="p">${n(i.unit_price * i.qty)}</td>`}</tr>`).join('');
    return `<!doctype html><html dir="rtl"><head><meta charset="utf-8"><style>
      @page { size: 80mm auto; margin: 3mm; }
      body { font-family: Tahoma, Arial, sans-serif; width: 72mm; margin: 0; color: #000; font-size: ${k ? 15 : 12.5}px; }
      h1 { font-size: 18px; text-align: center; margin: 0; } .sub { text-align: center; font-size: 11.5px; margin: 2px 0 6px; }
      .code { font-size: ${k ? 30 : 22}px; font-weight: 900; text-align: center; border: 2px solid #000; border-radius: 6px; margin: 4px 0; padding: 2px; direction: ltr; }
      .row { display: flex; justify-content: space-between; } table { width: 100%; border-collapse: collapse; margin: 6px 0; }
      td { padding: 3px 0; vertical-align: top; border-bottom: 1px dashed #999; } td.q { width: 34px; font-weight: 900; font-size: ${k ? 18 : 13}px; } td.p { text-align: left; white-space: nowrap; }
      .c { font-size: 11px; } .note { border: 2px solid #000; padding: 4px; font-weight: 900; margin: 6px 0; font-size: ${k ? 17 : 13}px; }
      .tot { font-size: 16px; font-weight: 900; border-top: 2px solid #000; padding-top: 4px; } .ft { text-align: center; font-size: 11px; margin-top: 8px; }
    </style></head><body>
      <h1>${e(opt.restaurant || '')}</h1><div class="sub">${opt.branch ? 'فرع ' + e(opt.branch) + ' · ' : ''}${k ? 'تذكرة المطبخ' : 'فاتورة'}</div>
      <div class="code">${e(o.code)}</div>
      <div class="row"><span>${e(when)}</span><b>${o.fulfillment === 'delivery' ? 'توصيل 🛵' : 'استلام من الفرع'}</b></div>
      ${k ? '' : `<div>${e(o.cust_name || o.cname || '')} ${o.phone ? '· ' + e(o.phone) : ''}${o.alt_phone ? ' · ' + e(o.alt_phone) : ''}</div>${o.fulfillment === 'delivery' ? `<div>📍 ${e(o.address)}</div>` : ''}`}
      <table>${items}</table>
      ${o.notes ? `<div class="note">ملاحظة: ${e(o.notes)}</div>` : ''}
      ${k ? '' : `
        <div class="row"><span>الأصناف</span><span>${n(o.subtotal)} ج</span></div>
        ${o.delivery_fee ? `<div class="row"><span>التوصيل</span><span>${n(o.delivery_fee)} ج</span></div>` : ''}
        ${o.discount ? `<div class="row"><span>خصم</span><span>-${n(o.discount)} ج</span></div>` : ''}
        <div class="row tot"><span>الإجمالي</span><span>${n(o.total)} ج</span></div>
        <div class="row"><span>الدفع</span><span>${PAYS[o.payment_method] || ''}${o.payment_status === 'paid' && o.payment_method !== 'cash' ? ' (مدفوع)' : ''}</span></div>
        ${o.extra_due ? `<div class="row"><b>يتحصل كاش</b><b>${n(o.extra_due)} ج</b></div>` : ''}
        <div class="ft">شكراً لطلبك 🙏</div>`}
    </body></html>`;
  }
  window.printReceipt = function (o, opt = {}) {
    let f = document.getElementById('print-frame');
    if (!f) { f = document.createElement('iframe'); f.id = 'print-frame'; f.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px'; document.body.appendChild(f); }
    f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (err) { console.error(err); } };
    f.srcdoc = html(o, opt);
  };
})();
