/* ============================================================
   reminders.js — v3.2.0 سیستم یادآورها
   - یادآوری اقساط عقب‌افتادهٔ وام و نسیه (خودکار)
   - هشدار حقوق: اول ماه، اگر فیش‌های ماه قبل پرداخت نشده بود
   - یادآورهای دستی (یک‌بار، ماهانه، هفتگی) با نوتیف گوشی
   ============================================================ */

function remToday() { return todayStr(); }

/* تاریخ مؤثر رخداد فعلی یک یادآور (شمسی YYYY-MM-DD) */
function remOccDate(r) {
  const t = remToday();
  const [ty, tm, td] = t.split('-').map(Number);
  const base = (r.dueDate || t).split('-').map(Number);
  if (r.repeat === 'monthly') {
    let d = `${ty}-${String(tm).padStart(2,'0')}-${String(Math.min(base[2], jLen(ty, tm))).padStart(2,'0')}`;
    if (d < t) {
      const nm = mkShift(`${ty}-${String(tm).padStart(2,'0')}`, 1).split('-').map(Number);
      d = `${nm[0]}-${String(nm[1]).padStart(2,'0')}-${String(Math.min(base[2], jLen(nm[0], nm[1]))).padStart(2,'0')}`;
    }
    return d;
  }
  if (r.repeat === 'weekly') {
    try {
      const g0 = j2g(base[0], base[1], base[2]);
      const gt = j2g(ty, tm, td);
      const b = new Date(g0[0], g0[1] - 1, g0[2]);
      const td2 = new Date(gt[0], gt[1] - 1, gt[2]);
      const diff = Math.floor((td2 - b) / 86400000);
      const add = diff <= 0 ? 0 : Math.ceil(diff / 7) * 7;
      const g = new Date(b.getTime() + add * 86400000);
      const jj = g2j(g.getFullYear(), g.getMonth() + 1, g.getDate());
      return `${jj[0]}-${String(jj[1]).padStart(2,'0')}-${String(jj[2]).padStart(2,'0')}`;
    } catch (e) { return r.dueDate || t; }
  }
  return r.dueDate || t;
}

function remIsDone(r, occ) {
  if (r.repeat === 'none' && r.done) return true;
  return !!(r.doneDates && r.doneDates[occ]);
}

function remMarkDone(id) {
  const r = (state.reminders || []).find(x => x.id === id);
  if (!r) return;
  const occ = remOccDate(r);
  if (r.repeat === 'none') r.done = true;
  else { r.doneDates = r.doneDates || {}; r.doneDates[occ] = true; }
  save(); render(); toast('✔ انجام شد');
}

function remDelete(id) {
  if (!confirm('این یادآور حذف شود؟')) return;
  state.reminders = (state.reminders || []).filter(x => x.id !== id);
  save(); render(); toast('حذف شد');
}

/* ---------- اقساط عقب‌افتاده و سررسید این ماه (خودکار از وام/نسیه) ---------- */
function dueInstallments() {
  const cur = curMonth(); const out = [];
  for (const ln of (state.loans || []))
    (ln.installments || []).forEach((ins, i) => {
      if (!ins.paid && ins.month && ins.month <= cur)
        out.push({ kind: 'loan', src: ln, i, ins, overdue: ins.month < cur,
                   pid: ln.pid, title: ln.title || (ln.kind === 'mosavabed' ? 'مساعده' : 'وام'), amount: num(ins.amount) });
    });
  for (const inv of (state.invoices || []))
    (inv.installments || []).forEach((ins, i) => {
      if (!ins.paid && ins.month && ins.month <= cur)
        out.push({ kind: 'inv', src: inv, i, ins, overdue: ins.month < cur,
                   pid: inv.pid, title: 'نسیه ' + (inv.no || ''), amount: num(ins.amount) });
    });
  return out;
}

function personName(pid) {
  const p = (state.personnel || []).find(x => x.id === pid);
  return p ? p.name : '';
}

/* ---------- هشدار حقوق اول ماه ---------- */
function salaryAlertInfo() {
  const d = todayJ()[2];
  if (d > 7) return null; // فقط هفتهٔ اول ماه
  const prev = mkShift(curMonth(), -1);
  const rows = payrollRows(prev);
  const hasData = rows.some(r => r.h > 0 || r.net > 0);
  if (!hasData) return null;
  const paidMap = state.paidSlips && state.paidSlips[prev] ? state.paidSlips[prev] : {};
  const total = activeStaff().length;
  const paid = Object.keys(paidMap).length;
  if (total && paid >= total) return null;
  return { mk: prev, paid, total };
}

/* ---------- جمع‌بندی همهٔ هشدارها برای نوتیف و کارت داشبورد ---------- */
function collectAlerts() {
  const out = [];
  const t = remToday();
  const sal = salaryAlertInfo();
  if (sal) out.push({ key: 'salary-' + sal.mk, title: '💳 یادآور حقوق', body: `فیش‌های حقوق ${mkTitle(sal.mk)} پرداخت‌نشده است (${sal.paid} از ${sal.total} نفر). از تب فیش حقوقی بررسی کن.`, sal });
  const cur = curMonth();
  for (const it of dueInstallments())
    out.push({ key: `ins-${it.kind}-${it.src.id}-${it.i}-${cur}`,
      title: it.overdue ? '⚠ قسط عقب‌افتاده' : '📅 قسط سررسید این ماه',
      body: `${personName(it.pid) || 'پرسنل'} — ${it.title}: ${money(it.amount)} تومان (${mkTitle(it.ins.month)})`,
      ins: it });
  for (const r of (state.reminders || [])) {
    const occ = remOccDate(r);
    if (remIsDone(r, occ)) continue;
    const status = occ < t ? 'over' : occ === t ? 'today' : 'soon';
    out.push({ key: 'rem-' + r.id + '-' + occ, status,
      title: (r.repeat === 'monthly' ? '🔁 یادآور ماهانه: ' : r.repeat === 'weekly' ? '🔁 یادآور هفتگی: ' : '🔔 یادآور: ') + r.title,
      body: `${mkTitle(occ)}${num(r.amount) ? ' — ' + money(num(r.amount)) + ' تومان' : ''}${r.note ? ' · ' + r.note : ''}`,
      rem: r, occ });
  }
  return out;
}

/* ---------- ارسال نوتیف گوشی (هر هشدار فقط یک بار در روز) ---------- */
function checkReminders(verbose) {
  try {
    const alerts = collectAlerts();
    if (!state.notified || typeof state.notified !== 'object') state.notified = {};
    const t = remToday();
    let sent = 0;
    for (const a of alerts) {
      if (state.notified[a.key] === t) continue;
      state.notified[a.key] = t;
      if (window.Aramis && Aramis.notifyGeneric) {
        Aramis.notifyGeneric(a.title, a.body);
        sent++;
      }
    }
    // پاک‌سازی کلیدهای قدیمی
    if (Object.keys(state.notified).length > 200)
      for (const k of Object.keys(state.notified)) if (state.notified[k] !== t) delete state.notified[k];
    if (sent) save();
    if (verbose) {
      if (!alerts.length) toast('🔔 یادآور فعالی نداری — همه‌چیز مرتبه');
      else toast(`🔔 ${money(alerts.length)} یادآور فعال — جزئیات در داشبورد و تب یادآورها`);
    }
  } catch (e) { console.warn('reminders', e); }
}

/* ---------- کارت داشبورد ---------- */
function remindCardHtml() {
  const alerts = collectAlerts();
  if (!alerts.length) return '';
  const sal = alerts.filter(a => a.sal);
  const insA = alerts.filter(a => a.ins);
  const remA = alerts.filter(a => a.rem);
  const overdueAmt = dueInstallments().filter(x => x.overdue).reduce((s, x) => s + x.amount, 0);
  const rows = [];
  for (const a of sal.slice(0, 2))
    rows.push(`<div class="sline"><span>💳 فیش‌های ${mkTitle(a.sal.mk)} پرداخت‌نشده (${a.sal.paid}/${a.sal.total})</span><button class="btn sm sec" onclick="goTab('payslips')">فیش‌ها</button></div>`);
  for (const a of insA.slice(0, 4))
    rows.push(`<div class="sline"><span class="${a.ins.overdue ? 'rem-over' : ''}">${a.ins.overdue ? '⚠' : '📅'} ${esc(personName(a.ins.pid) || '—')} · ${esc(a.ins.title)} — <b class="num">${money(a.ins.amount)}</b> ت (${mkTitle(a.ins.ins.month)})</span><button class="btn sm sec" onclick="goTab('nesie')">اقساط</button></div>`);
  for (const a of remA.slice(0, 4))
    rows.push(`<div class="sline"><span class="${a.status === 'over' ? 'rem-over' : ''}">${a.status === 'over' ? '⚠' : a.status === 'today' ? '⏰' : '🔔'} ${esc(a.rem.title)} — ${mkTitle(a.occ)}${num(a.rem.amount) ? ' · <b class="num">' + money(num(a.rem.amount)) + '</b> ت' : ''}</span><button class="btn sm sec" onclick="goTab('remind')">یادآورها</button></div>`);
  if (!rows.length) return '';
  return `
  <div class="card rem-card">
    <h3>🔔 یادآورها <span class="pill warn">${money(alerts.length)}</span>${overdueAmt ? `<span class="pill" style="background:rgba(239,68,68,.18);color:#EF4444">عقب‌افتاده: ${money(overdueAmt)} ت</span>` : ''}</h3>
    ${rows.join('')}
    <div class="mt"><button class="btn sm sec block" onclick="goTab('remind')">مدیریت یادآورها →</button></div>
  </div>`;
}

/* ---------- تب یادآورها ---------- */
let remForm = false;
function renderReminders(v) {
  const t = remToday();
  const persons = state.personnel || [];
  const all = (state.reminders || []).map(r => {
    const occ = remOccDate(r);
    return { r, occ, done: remIsDone(r, occ), status: occ < t ? 'over' : occ === t ? 'today' : 'soon' };
  }).sort((a, b) => (a.done - b.done) || (a.occ < b.occ ? -1 : 1));
  const ins = dueInstallments();
  const insOver = ins.filter(x => x.overdue);
  const sal = salaryAlertInfo();
  const badge = (s) => s === 'over' ? '<span class="pill" style="background:rgba(239,68,68,.18);color:#EF4444">گذشته</span>'
    : s === 'today' ? '<span class="pill acc">امروز</span>' : '<span class="pill" style="background:rgba(14,165,233,.15);color:#0EA5E9">در پیش</span>';
  const list = all.length ? all.map(({ r, occ, done, status }) => `
    <div class="sline rem-item ${done ? 'rem-done' : ''}">
      <span>${done ? '✔' : status === 'over' ? '⚠' : status === 'today' ? '⏰' : '🔔'} <b>${esc(r.title)}</b>
        ${r.repeat !== 'none' ? `<small class="muted">(${r.repeat === 'monthly' ? 'ماهانه' : 'هفتگی'})</small>` : ''}
        ${num(r.amount) ? ` · <b class="num">${money(num(r.amount))}</b> ت` : ''}${r.note ? `<br><small class="muted">${esc(r.note)}</small>` : ''}
        <br><small class="muted">سررسید: ${mkTitle(occ)}</small></span>
      <span style="display:flex;gap:.4rem;align-items:center">${done ? '' : badge(status)}
        ${done ? '' : `<button class="btn sm sec" onclick="remMarkDone('${r.id}')">انجام شد</button>`}
        <button class="btn sm sec" onclick="remDelete('${r.id}')">🗑</button></span>
    </div>`).join('') : '<div class="muted" style="text-align:center;padding:1rem">یادآوری ثبت نشده — از فرم زیر اضافه کن</div>';
  const insRows = ins.length ? ins.slice(0, 8).map(it => `
    <div class="sline"><span class="${it.overdue ? 'rem-over' : ''}">${it.overdue ? '⚠' : '📅'} ${esc(personName(it.pid) || '—')} · ${esc(it.title)} — <b class="num">${money(it.amount)}</b> ت <small class="muted">(${mkTitle(it.ins.month)})</small></span>
      <button class="btn sm sec" onclick="payInsQuick('${it.kind}','${it.src.id}',${it.i})">پرداخت شد</button></div>`).join('')
    : '<div class="muted" style="text-align:center;padding:.6rem">قسط عقب‌افتاده یا سررسید فعالی نداری ✅</div>';

  v.innerHTML = `
  <div class="stats">
    <div class="stat ${insOver.length ? '' : 'accent'}"><div class="l">اقساط عقب‌افتاده</div><div class="v num" style="color:${insOver.length ? 'var(--warn)' : 'var(--ok)'}">${money(insOver.length)}</div></div>
    <div class="stat"><div class="l">سررسید این ماه</div><div class="v num">${money(ins.length - insOver.length)}</div></div>
    <div class="stat"><div class="l">یادآور فعال</div><div class="v num">${money(all.filter(x => !x.done).length)}</div></div>
    ${sal ? `<div class="stat"><div class="l">حقوق ${mkTitle(sal.mk)}</div><div class="v num" style="color:var(--warn)">${sal.paid}/${sal.total}</div></div>` : ''}
  </div>
  <div class="card">
    <h3>💳 اقساط وام و نسیه <small class="muted">(خودکار از وام‌ها و نسیه‌ها)</small></h3>
    ${insRows}
    ${ins.length ? `<div class="mt"><button class="btn sm sec block" onclick="goTab('nesie')">مدیریت اقساط در بخش نسیه →</button></div>` : ''}
  </div>
  <div class="card">
    <h3>🔔 یادآورهای من</h3>
    ${list}
    ${remForm ? `
    <div class="rem-form mt">
      <label class="fl">عنوان یادآور *</label>
      <input id="rmTitle" placeholder="مثلاً: قسط چک بانک، اجارهٔ محل...">
      <div class="frow">
        <div><label class="fl">پرسنل (اختیاری)</label><select id="rmPerson"><option value="">— بدون فرد —</option>${persons.map(p => `<option value="${p.id}">${esc(p.code)} — ${esc(p.name)}</option>`).join('')}</select></div>
        <div><label class="fl">مبلغ (تومان — اختیاری)</label><input id="rmAmount" inputmode="numeric" placeholder="0"></div>
      </div>
      <div class="frow">
        <div><label class="fl">تاریخ سررسید (شمسی) ${H('تاریخ اولین یادآوری')}</label><input id="rmDate" value="${t}" placeholder="${t}"></div>
        <div><label class="fl">تکرار ${H('ماهانه: هر ماه همین روز — هفتگی: هر ۷ روز — بدون تکرار: فقط همین تاریخ')}</label>
          <select id="rmRepeat"><option value="none">بدون تکرار</option><option value="monthly">ماهانه</option><option value="weekly">هفتگی</option></select></div>
      </div>
      <label class="fl">یادداشت (اختیاری)</label>
      <input id="rmNote" placeholder="مثلاً: چک شمارهٔ ۱۲۳ بانک ملی">
      <div class="mt row">
        <button class="btn block" onclick="saveReminder()">💾 ذخیرهٔ یادآور</button>
        <button class="btn sec block" onclick="remForm=false;render()">انصراف</button>
      </div>
    </div>` : `<div class="mt"><button class="btn block" onclick="remForm=true;render()">➕ یادآور جدید</button></div>`}
  </div>
  <div class="card">
    <h3>ℹ یادآورها چطور کار می‌کنند؟</h3>
    <div class="muted" style="font-size:.82rem;line-height:1.9">
      · اقساط وام و نسیه که سررسیدشان رسیده باشد، خودکار اینجا و در نوتیف گوشی می‌آیند.<br>
      · در هفتهٔ اول هر ماه، اگر فیش‌های حقوق ماه قبل پرداخت نشده باشند هشدار می‌گیری.<br>
      · نوتیف هر یادآور فقط یک بار در روز ارسال می‌شود تا مزاحم نباشد.<br>
      · با زدن «انجام شد»، یادآورهای تکراری تا دورهٔ بعد خاموش می‌شوند.
    </div>
  </div>`;
}

function payInsQuick(kind, id, i) {
  if (kind === 'loan') { const ln = (state.loans || []).find(x => x.id === id); if (ln && ln.installments[i]) { ln.installments[i].paid = true; save(); render(); toast('✔ قسط پرداخت شد'); } }
  else { const inv = (state.invoices || []).find(x => x.id === id); if (inv && inv.installments[i]) { inv.installments[i].paid = true; save(); render(); toast('✔ قسط پرداخت شد'); } }
}

function saveReminder() {
  const title = document.getElementById('rmTitle').value.trim();
  if (!title) { toast('⚠ عنوان یادآور را بنویس'); return; }
  let date = document.getElementById('rmDate').value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(faDig(date))) { toast('⚠ تاریخ را مثل ' + todayStr() + ' وارد کن'); return; }
  state.reminders = state.reminders || [];
  state.reminders.push({
    id: uid(), title,
    pid: document.getElementById('rmPerson').value || '',
    amount: num(document.getElementById('rmAmount').value),
    dueDate: date,
    repeat: document.getElementById('rmRepeat').value,
    note: document.getElementById('rmNote').value.trim(),
    done: false, doneDates: {}
  });
  remForm = false; save(); render();
  toast('🔔 یادآور ذخیره شد — سررسیدش نوتیف می‌گیری');
  checkReminders(false);
}

/* ---------- چک یادآور در باز شدن برنامه ---------- */
setTimeout(() => checkReminders(false), 9000);
setInterval(() => checkReminders(false), 60 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkReminders(false); });
