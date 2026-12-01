'use strict';
/* برنامه حضور غیاب — طراح: عباس صدیق */
const REPO = 'arani2020-lgtm/aramis-attendance';
const APP_VERSION = '3.2.0';
const LS_KEY = 'aramis_state_v1';
const JMONTHS = ['فروردین','اردیبهشت','خرداد','تیر','مرداد','شهریور','مهر','آبان','آذر','دی','بهمن','اسفند'];
const JWEEK = ['یکشنبه','دوشنبه','سه‌شنبه','چهارشنبه','پنجشنبه','جمعه','شنبه'];

/* ---------- utils ---------- */
const faDig = s => String(s).replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const num = s => { const v = parseFloat(faDig(String(s)).replace(/[,\s٬]/g, '')); return isNaN(v) ? 0 : v; };
const money = n => Math.round(n).toLocaleString('fa-IR');
const hrs = n => (Math.round(n * 100) / 100).toLocaleString('fa-IR', { maximumFractionDigits: 2 });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
function parseHM(v) {
  const s = faDig(String(v ?? '')).trim();
  if (!s) return 0;
  // الگوی ساعت در هر جای متن (مثل «مرخصی ۸:۰۰» یا «8») پیدا شود
  const tm = s.match(/(\d{1,3}):(\d{2})/);
  if (tm) return num(tm[1]) + num(tm[2]) / 60;
  const nm = s.match(/[\d.]+/);
  return nm ? num(nm[0]) : 0;
}
function b64of(str) { return btoa(unescape(encodeURIComponent(str))); }
function cmpVer(a, b) {
  const p = s => String(s).replace(/^v/, '').split('.').map(x => parseInt(x) || 0);
  const A = p(a), B = p(b);
  for (let i = 0; i < 3; i++) { if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) - (B[i] || 0); }
  return 0;
}

/* ---------- Jalali ---------- */
function g2j(gy, gm, gd) {
  const gdm = [0,31,59,90,120,151,181,212,243,273,304,334];
  let jy = (gy <= 1600) ? 0 : 979;
  let g = gy - ((gy <= 1600) ? 621 : 1600);
  const gy2 = (gm > 2) ? (g + 1) : g;
  let days = 365 * g + Math.floor((gy2 + 3) / 4) - Math.floor((gy2 + 99) / 100) + Math.floor((gy2 + 399) / 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * Math.floor(days / 12053); days %= 12053;
  jy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { jy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  const jm = (days < 186) ? 1 + Math.floor(days / 31) : 7 + Math.floor((days - 186) / 30);
  const jd = 1 + ((days < 186) ? (days % 31) : ((days - 186) % 30));
  return [jy, jm, jd];
}
function j2g(jy, jm, jd) {
  let gy = (jy <= 979) ? 621 : 1600;
  jy -= (jy <= 979) ? 0 : 979;
  let days = 365 * jy + Math.floor(jy / 33) * 8 + Math.floor(((jy % 33) + 3) / 4) + 78 + jd + ((jm < 7) ? (jm - 1) * 31 : ((jm - 7) * 30) + 186);
  gy += 400 * Math.floor(days / 146097); days %= 146097;
  if (days > 36524) { gy += 100 * Math.floor(--days / 36524); days %= 36524; if (days >= 365) days++; }
  gy += 4 * Math.floor(days / 1461); days %= 1461;
  if (days > 365) { gy += Math.floor((days - 1) / 365); days = (days - 1) % 365; }
  let gd = days + 1;
  const ml = [0,31,((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0) ? 29 : 28,31,30,31,30,31,31,30,31,30,31];
  let gm; for (gm = 0; gm < 13; gm++) { if (gd <= ml[gm]) break; gd -= ml[gm]; }
  return [gy, gm, gd];
}
const jIsLeap = jy => [1,5,9,13,17,22,26,30].includes(((jy % 33) + 33) % 33);
const jLen = (jy, jm) => jm <= 6 ? 31 : (jm <= 11 ? 30 : (jIsLeap(jy) ? 30 : 29));
function todayJ() { const d = new Date(); return g2j(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
function todayStr() { const [y, m, d] = todayJ(); return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`; }
function curMonth() { const [y, m] = todayJ(); return `${y}-${String(m).padStart(2,'0')}`; }
function mkTitle(mk) { const [y, m] = mk.split('-').map(Number); return `${JMONTHS[m-1]} ${y}`; }
function mkShift(mk, delta) {
  let [y, m] = mk.split('-').map(Number); m += delta;
  while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; }
  return `${y}-${String(m).padStart(2,'0')}`;
}
function nextMonths(mk, n) { const out = []; for (let i = 0; i < n; i++) out.push(mkShift(mk, i)); return out; }
function jWeekday(dateStr) { const [jy, jm, jd] = dateStr.split('-').map(Number); const [gy, gm, gd] = j2g(jy, jm, jd); const w = new Date(gy, gm - 1, gd).getDay(); return JWEEK[w]; }
function mkOfDate(dateStr) { const p = faDig(dateStr).trim().split(/[-\/]/); return `${p[0]}-${String(parseInt(p[1])).padStart(2,'0')}`; }

/* ---------- state ---------- */
let state = load();
function blank() {
  return { org: 'برنامه حضور غیاب', defaultRate: 0, includeNesie: true, versionData: 1,
    personnel: [], hours: {}, punches: {}, bonuses: {}, invoices: [], exclusions: {},
    loans: [],            // v2.1: وام و مساعده
    paidSlips: {},        // v2.7: فیش‌های پرداخت‌شده {mk: {pid: {date, by}}}
    updateAvail: null,    // v3.1: آپدیت در دسترس {ver, url, notes}
    taxExempt: 0, taxCap1: 0, taxRate1: 0, taxRate2: 0, insWorker: 0, insEmployer: 0, insUnemp: 0,
    extraLines: {},       // v2.1: ردیف‌های دستی فیش {mk: {pid: [{id,label,amount,dir}]}}
    theme: 'light' };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY));
    if (!s) return blank();
    // migration نسخه‌ها: فیلدهای جدید اضافه می‌شوند، داده‌های قدیمی دست‌نخورده می‌مانند
    const st = Object.assign(blank(), s);
    if (!Array.isArray(st.loans)) st.loans = [];
    if (!st.extraLines || typeof st.extraLines !== 'object') st.extraLines = {};
    st.personnel.forEach(p => {
      if (p.phone === undefined) p.phone = '';
      if (p.accountNo === undefined) p.accountNo = '';
      if (p.accountBank === undefined) p.accountBank = '';
      if (p.nationalId === undefined) p.nationalId = '';
      if (p.baseSalary === undefined) p.baseSalary = 0;
      if (p.housingAid === undefined) p.housingAid = 0;
      if (p.foodAid === undefined) p.foodAid = 0;
      if (p.childAid === undefined) p.childAid = 0;
      if (p.insurancePct === undefined) p.insurancePct = 0;
      if (p.taxPct === undefined) p.taxPct = 0;
      if (p.loanInstallment === undefined) p.loanInstallment = 0;
    });
    return st;
  } catch (e) { return blank(); }
}
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { toast('خطا در ذخیره‌سازی: ' + e.message); } }
const personById = id => state.personnel.find(p => p.id === id);
const personByCode = code => state.personnel.find(p => String(p.code) === String(code));
const activeStaff = () => state.personnel.filter(p => p.active !== false);

/* ---------- hours / payroll math ---------- */
function hoursRec(m, pid) { return (state.hours[m] && state.hours[m][pid]) || {}; }

/* ---------- v1.2: punches (رفت‌وبرگشت‌های روزانه) ---------- */
const MAX_PAIRS = 4; // حداکثر رفت‌وبرگشت در روز
const t2min = t => {
  // پشتیبانی: HH:MM / HH:MM:SS / ارقام فارسی / پسوند صبح‌وعصر (ص/ب/AM/PM/ق.ظ/ب.ظ)
  let s = faDig(String(t || '')).trim().toUpperCase();
  if (!s) return null;
  let pm = false, am = false;
  if (/(PM|ب\.?ظ|عصر)/.test(s)) { pm = true; s = s.replace(/(PM|ب\.?ظ|عصر)/g, '').trim(); }
  else if (/(AM|ص\.?ظ|صبح)/.test(s)) { am = true; s = s.replace(/(AM|ص\.?ظ|صبح)/g, '').trim(); }
  const m = s.match(/^(\d{1,2})[:.](\d{1,2})(?::(\d{1,2}))?$/);
  if (!m) return null;
  let h = +m[1], mm = +m[2];
  if (h > 23 || mm > 59) return null;
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  return h * 60 + mm;
};
const min2t = x => `${String(Math.floor(x / 60)).padStart(2,'0')}:${String(Math.round(x % 60)).padStart(2,'0')}`;
// استخراج همهٔ ترددهای داخل یک سلول — حتی چسبیده مثل "17:2022:22" یا چندخطی
function timesInCell(v) {
  const s = faDig(String(v ?? ''));
  const out = [];
  const re = /(\d{1,2})[:.](\d{2})(?::(\d{2}))?/g;
  let m;
  while ((m = re.exec(s)) !== null) {
    const h = +m[1], mm = +m[2];
    if (h <= 23 && mm <= 59) out.push(`${String(h).padStart(2,'0')}:${m[2]}`);
  }
  return out;
}
function pairPunches(times) {
  // ترددها به ترتیب ورود → جفت‌های (ورود، خروج)؛ تردد بی‌جفت به‌صورت ورودِ بدون خروج (ناقص) می‌ماند
  const ts = (times || []).map(t2min).filter(v => v !== null);
  const pairs = [];
  for (let i = 0; i + 1 < ts.length; i += 2) pairs.push({ i: min2t(ts[i]), o: min2t(ts[i + 1]) });
  let incomplete = 0;
  if (ts.length % 2) { pairs.push({ i: min2t(ts[ts.length - 1]), o: '' }); incomplete = 1; }
  return { pairs, incomplete };
}
function dayHours(day) {
  let s = num(day && day.dh);
  for (const p of ((day && day.pairs) || [])) {
    const a = t2min(p.i), b = t2min(p.o);
    if (a !== null && b !== null && b > a) s += (b - a) / 60;
  }
  return Math.round(s * 100) / 100;
}
function dayIssues(day) {
  const out = [], ps = (day && day.pairs) || [];
  ps.forEach((p, idx) => {
    const hasI = !!(p.i && String(p.i).trim()), hasO = !!(p.o && String(p.o).trim());
    const a = t2min(p.i), b = t2min(p.o);
    if (hasI && !hasO) out.push({ type: 'noout', idx });
    else if (!hasI && hasO) out.push({ type: 'noin', idx });
    else if ((hasI || hasO) && (a === null || b === null)) out.push({ type: 'badtime', idx });
    else if (a !== null && b !== null && b <= a) out.push({ type: 'zero', idx });
  });
  if (!ps.length && !num(day && day.dh) && !(day && day.lv)) out.push({ type: 'empty' });
  return out;
}
function punchesOf(mk, pid) { return (state.punches[mk] && state.punches[mk][pid]) || null; }
function ensurePunchRec(mk, pid) {
  if (!state.punches[mk]) state.punches[mk] = {};
  if (!state.punches[mk][pid]) state.punches[mk][pid] = {};
  return state.punches[mk][pid];
}
function monthPunchTotals(mk, pid) {
  const rec = punchesOf(mk, pid);
  let total = 0, days = 0, incomplete = 0, trips = 0, leaves = 0;
  if (rec) for (const dd of Object.keys(rec)) {
    const day = rec[dd];
    const iss = dayIssues(day);
    const real = iss.some(x => x.type !== 'empty');
    if (real) incomplete++;
    trips += (day.pairs || []).length;
    total += dayHours(day);
    if (day.lv) leaves++;
    days++;
  }
  return { total: Math.round(total * 100) / 100, days, incomplete, trips, leaves };
}
function effHours(m, pid) {
  const h = hoursRec(m, pid);
  const man = num(h.manual);
  if (man > 0) return man;
  const rec = punchesOf(m, pid);
  if (rec && Object.keys(rec).length) return monthPunchTotals(m, pid).total;
  return num(h.excel) || 0;
}
function extraHrs(m, pid) { return num(hoursRec(m, pid).extra); }
function bonusSum(m, pid) {
  return (state.bonuses[m] || []).filter(b => b.pid === pid).reduce((s, b) => s + num(b.amount), 0);
}
function nesieDue(m, pid) {
  let s = 0;
  for (const inv of state.invoices) {
    if (inv.pid !== pid) continue;
    for (const ins of (inv.installments || [])) if (ins.month === m && !ins.paid) s += num(ins.amount);
  }
  return s;
}
function nesieExcluded(m, pid) { return !!(state.exclusions[m] && state.exclusions[m][pid]); }
function payrollRows(m) {
  return activeStaff().map(p => {
    const h = effHours(m, p.id), x = extraHrs(m, p.id);
    const base = Math.round(h * num(p.rate)), ex = Math.round(x * num(p.rate));
    const bo = bonusSum(m, p.id);
    const ne = nesieExcluded(m, p.id) ? 0 : nesieDue(m, p.id);
    return { p, h, x, base, ex, bo, ne, net: base + ex + bo - ne };
  });
}

/* ---------- nav / render ---------- */
let curTab = 'dash';
document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('nav button').forEach(x => x.classList.remove('on'));
  b.classList.add('on'); curTab = b.dataset.t; render();
}));
let payrollMonth = curMonth();
let hoursMonth = curMonth();
let nesieFilter = 'all';
function render() {
  const v = document.getElementById('view');
  ({ dash: renderDash, staff: renderStaff, hours: renderHours, nesie: renderNesie, payroll: renderPayroll, payslips: renderPayslips, chat: renderChat }[curTab] || renderDash)(v);
}

/* ---------- dashboard ---------- */
function monthCalendarHtml(mk) {
  const [jy, jm] = mk.split('-').map(Number);
  const len = jLen(jy, jm);
  const t = todayStr();
  const firstDow = (() => { const s = `${jy}-${String(jm).padStart(2,'0')}-01`; const w = jWeekday(s); return JWEEK.indexOf(w); })();
  // پرسنل فعال با تردد/ساعت در این ماه
  const worked = {}, incomplete = {};
  for (const p of activeStaff()) {
    const rec = punchesOf(mk, p.id) || {};
    for (const dd of Object.keys(rec)) {
      const day = rec[dd];
      const h = dayHours(day);
      const iss = dayIssues(day).filter(x => x.type !== 'empty').length;
      if (h > 0 || iss) {
        worked[dd] = (worked[dd] || 0) + 1;
        if (iss) incomplete[dd] = (incomplete[dd] || 0) + 1;
      }
    }
  }
  let cells = JWEEK.map(w => `<div class="wd">${w.slice(0, 2)}</div>`).join('');
  for (let i = 0; i < firstDow; i++) cells += '<div></div>';
  for (let d = 1; d <= len; d++) {
    const dd = String(d).padStart(2, '0');
    const ds = `${jy}-${String(jm).padStart(2,'0')}-${dd}`;
    const isToday = ds === t;
    const dow = jWeekday(ds);
    const w = worked[dd] || 0, inc = incomplete[dd] || 0;
    let cls = 'cal-d', tip = '';
    if (isToday) cls += ' today';
    if (w) { cls += ' worked'; tip = `${money(w)} نفر حاضر`; }
    if (inc) { cls += ' incomplete'; tip = `${money(inc)} ناقص`; }
    if (dow === 'جمعه') cls += ' holiday';
    cells += `<div class="${cls}" title="${tip}">${money(d)}${w ? '<span class="dot"></span>' : ''}</div>`;
  }
  return `
  <div class="cal">
    <div class="cal-head">
      <button class="btn sm sec" onclick="dashShift(-1)">‹</button>
      <b>📅 ${mkTitle(mk)}</b>
      <button class="btn sm sec" onclick="dashShift(1)">›</button>
    </div>
    <div class="cal-grid">${cells}</div>
    <div class="cal-legend">
      <span><i style="background:color-mix(in srgb,var(--ok) 35%,transparent)"></i>روزهای دارای حضور</span>
      <span><i style="border:1.5px dashed var(--bad);background:none"></i>تردد ناقص</span>
      <span><i style="background:var(--acc)"></i>امروز</span>
    </div>
  </div>`;
}
let dashMonth = null;
function dashShift(d) { dashMonth = mkShift(dashMonth || curMonth(), d); render(); }
function renderDash(v) {
  const m = dashMonth || latestDataMonth() || curMonth();
  const rows = payrollRows(m);
  const totH = rows.reduce((s, r) => s + r.h, 0);
  const totNet = rows.reduce((s, r) => s + r.net, 0);
  const totNe = rows.reduce((s, r) => s + r.ne, 0);
  const openIns = state.invoices.reduce((s, inv) => s + (inv.installments || []).filter(i => !i.paid).length, 0);
  const incTotal = activeStaff().reduce((s, p) => s + monthPunchTotals(m, p.id).incomplete, 0);
  const zeroRate = activeStaff().filter(p => num(p.rate) <= 0);
  const t = todayStr();
  const hr = new Date().getHours();
  const greet = hr < 12 ? 'صبح بخیر' : hr < 18 ? 'ظهر بخیر' : 'شب بخیر';
  const updB = (state.updateAvail && cmpVer(state.updateAvail.ver, APP_VERSION) > 0) ? `
  <button class="upd-banner" onclick="installUpdateBanner()">
    🔄 نسخهٔ جدید ${esc(state.updateAvail.ver)} آماده است — لمس کن تا دانلود و نصب شود
  </button>` : '';
  const hero = `
  ${updB}
  <div class="dash-hero">
    <div class="hi">${greet} — ${t} · ${jWeekday(t)}</div>
    <h2>${esc(state.org)}</h2>
    <div class="rowline">
      <div class="chipbox">👥 <b>${money(activeStaff().length)}</b> نفر پرسنل</div>
      <div class="chipbox">🕒 <b>${hrs(totH)}</b> ساعت ${mkTitle(m)}</div>
      ${incTotal ? `<div class="chipbox" style="background:rgba(239,68,68,.3);border-color:rgba(239,68,68,.45)">❌ <b>${money(incTotal)}</b> روز ناقص</div>`
                 : `<div class="chipbox" style="background:rgba(34,197,94,.28);border-color:rgba(34,197,94,.45)">✅ کارتکس کامل</div>`}
    </div>
  </div>`;
  const alerts = (incTotal || zeroRate.length) ? `
  <div class="card" style="border-color:color-mix(in srgb,var(--warn) 45%,var(--line))">
    <h3>نیاز به توجه ⚠</h3>
    ${incTotal ? `<div class="sline"><span>❌ ${money(incTotal)} روز ناقص در ${mkTitle(m)}</span><button class="btn sm sec" onclick="goTab('hours')">اصلاح</button></div>` : ''}
    ${zeroRate.length ? `<div class="sline"><span>💰 ${money(zeroRate.length)} نفر بدون نرخ ساعتی (${esc(zeroRate.slice(0,3).map(p=>p.name).join('، '))}${zeroRate.length>3?'…':''})</span><button class="btn sm sec" onclick="goTab('staff')">ثبت نرخ</button></div>` : ''}
  </div>` : '';
  v.innerHTML = `
  ${hero}
  ${monthCalendarHtml(m)}
  <div class="card">
    <h3>${mkTitle(m)}${(m === curMonth()) ? ' <span class="pill acc">ماه جاری</span>' : ''}</h3>
    <div class="stats">
      <div class="stat accent"><div class="l">خالص پرداختی</div><div class="v num" style="color:var(--ok)">${money(totNet)} <span style="font-size:.7rem;color:var(--mut)">تومان</span></div></div>
      <div class="stat"><div class="l">مجموع ساعت ثبت‌شده</div><div class="v">${hrs(totH)} <span style="font-size:.7rem;color:var(--mut)">ساعت</span></div></div>
      <div class="stat"><div class="l">پرسنل فعال</div><div class="v">${money(activeStaff().length)} <span style="font-size:.7rem;color:var(--mut)">نفر</span></div></div>
      <div class="stat"><div class="l">کسر نسیه این ماه</div><div class="v num">${money(totNe)} ت</div></div>
    </div>
  </div>
  ${alerts}
  ${(typeof remindCardHtml === 'function') ? remindCardHtml() : ''}
  <div class="card">
    <h3>اقدامات سریع</h3>
    <div class="row">
      <button class="btn block" onclick="goTab('hours')">📥 اکسل ساعت‌ها</button>
      <button class="btn sec block" onclick="goTab('payslips')">🧾 فیش حقوق</button>
    </div>
    <div class="row mt">
      <button class="btn sec block" onclick="goTab('payroll')">💰 حقوق ماه</button>
      <button class="btn sec block" onclick="goTab('nesie')">📋 نسیه و وام</button>
    </div>
  </div>
  <div class="card">
    <h3>نسیه‌های در جریان</h3>
    ${openIns ? `<div class="sline"><span>${money(openIns)} قسط پرداخت‌نشده</span><button class="btn sm sec" onclick="goTab('nesie')">مشاهده</button></div>`
      : `<div class="empty">قسط پرداخت‌نشده‌ای وجود ندارد ✔</div>`}
  </div>
  ${activeStaff().length === 0 ? `<div class="card"><div class="empty">هنوز پرسنلی ثبت نشده است.<br>از تب «پرسنل» اضافه کن یا مستقیم فایل اکسل ساعت‌ها را وارد کن — پرسنل خودکار ساخته می‌شوند.</div></div>` : ''}`;
}

function installUpdateBanner() {
  const u = state.updateAvail;
  if (!u) return;
  if (window.Aramis && Aramis.startUpdate) { Aramis.startUpdate(u.url, u.ver); return; }
  if (window.Aramis && Aramis.notifyUpdate) { Aramis.notifyUpdate(u.ver, u.url, 'به‌روزرسانی — نسخهٔ ' + u.ver, u.notes || 'با لمس، دانلود و نصب خودکار انجام می‌شود.'); return; }
  openSheet(`<h3>🔄 نسخهٔ ${esc(u.ver)}</h3><div class="mt"><a href="${u.url}" style="color:var(--acc2);word-break:break-all">${u.url}</a></div>`);
}
function goTab(t) {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  curTab = t; render();
}

/* ---------- staff ---------- */
function renderStaff(v) {
  v.innerHTML = `
  <div class="card">
    <h3>➕ افزودن پرسنل</h3>
    <label class="fl">نام و نام خانوادگی</label>
    <input id="stName" placeholder="مثلاً علی محمدی" style="font-size:1rem;padding:.7rem .8rem">
    <div class="frow mt">
      <div><label class="fl">کد پرسنلی (اختیاری)</label><input id="stCode" inputmode="numeric" placeholder="خودکار"></div>
      <div><label class="fl">نرخ ساعتی (تومان)</label><input id="stRate" inputmode="numeric" placeholder="پیش‌فرض"></div>
    </div>
    <div class="mt"><button class="btn block" onclick="addStaff()">➕ افزودن به فهرست</button></div>
  </div>
  <div class="card">
    <h3>فهرست پرسنل <span class="pill">${money(state.personnel.length)} نفر</span></h3>
    ${state.personnel.length === 0 ? `<div class="empty">فهرست خالی است. کد و نام‌ها دقیقاً مثل اکسل باشد تا هنگام import خودکار وصل شوند.</div>` :
    `<div class="scroll"><table><tr><th>کد</th><th>نام</th><th>نرخ ساعتی</th><th>وضعیت</th><th></th></tr>
    ${state.personnel.map(p => `
      <tr>
        <td>${esc(p.code)}</td>
        <td>${esc(p.name)}</td>
        <td><span class="num">${money(num(p.rate))}</span></td>
        <td>${p.active !== false ? '<span class="pill ok">فعال</span>' : '<span class="pill bad">غیرفعال</span>'}</td>
        <td>
          <button class="btn sm sec" onclick="editStaff('${p.id}')">✏️</button>
          <button class="btn sm bad" onclick="delStaff('${p.id}')">🗑</button>
        </td>
      </tr>`).join('')}</table></div>`}
  </div>`;
}
function addStaff() {
  const name = document.getElementById('stName').value.trim();
  let code = faDig(document.getElementById('stCode').value.trim());
  const rateIn = num(document.getElementById('stRate').value);
  if (!name) return toast('نام پرسنل را وارد کن');
  // کد اختیاری: خودکار بزرگ‌ترین کد + ۱
  if (!code) {
    let mx = 0;
    for (const p of state.personnel) { const c = parseInt(faDig(String(p.code))); if (!isNaN(c) && c > mx) mx = c; }
    code = String(mx + 1);
  }
  if (personByCode(code)) return toast('این کد پرسنلی قبلاً ثبت شده — کد دیگری وارد کن');
  state.personnel.push({ id: uid(), code, name, rate: rateIn || num(state.defaultRate), active: true });
  save(); render(); toast('«' + name + '» افزوده شد ✔');
}
function editStaff(id) {
  const p = personById(id); if (!p) return;
  const ini = esc(p.name).trim().charAt(0);
  openSheet(`
    <div class="form-hero">
      <div class="fh-av">${ini}</div>
      <div><div class="fh-t">${esc(p.name)}</div><div class="fh-s">کد ${esc(p.code)} · ${num(p.rate) > 0 ? money(num(p.rate)) + ' ت/ساعت' : 'بدون نرخ'}</div></div>
    </div>
    <div class="fsec">👤 هویت</div>
    <label class="fl">نام و نام خانوادگی</label><input id="eName" value="${esc(p.name)}">
    <div class="frow">
      <div><label class="fl">کد پرسنلی</label><input id="eCode" value="${esc(p.code)}"></div>
      <div><label class="fl">کد ملی</label><input id="eNid" value="${esc(p.nationalId || '')}" inputmode="numeric"></div>
    </div>
    <div class="fsec">💰 نرخ و نوع محاسبه</div>
    <div class="frow">
      <div><label class="fl">نوع محاسبه ${H('ساعتی = ساعت کارکرد × نرخ ساعتی. قانون کار = روزمزد + اضافه‌کاری ۴۰٪ + بیمه و مالیات و لیست بیمه')}</label>
        <select id="eMode"><option value="hourly" ${p.payMode !== 'legal' ? 'selected' : ''}>⏱ ساعتی</option><option value="legal" ${p.payMode === 'legal' ? 'selected' : ''}>⚖ قانون کار</option></select></div>
    </div>
    <div class="frow">
      <div><label class="fl">نرخ ساعتی (تومان) — برای حالت ساعتی</label><input id="eRate" value="${faDig(String(p.rate))}" inputmode="numeric"></div>
      <div><label class="fl">حقوق ماهانه پایه — برای قانون کار</label><input id="eBase2" inputmode="numeric" value="${faDig(String(p.baseSalary || 0))}"></div>
    </div>
    <div class="frow">
      <div><label class="fl">تعداد فرزند (حق اولاد) ${H('۳٪ حقوق پایه به‌ازای هر فرزند، حداکثر ۲ فرزند — فقط در حالت قانون کار')}</label><input id="eChildren" inputmode="numeric" value="${faDig(String(p.children || 0))}"></div>
      <div><label class="fl">عیدی ماهانه (تومان) ${H('مادهٔ ۷۹ قانون کار: ۲ روز آخرین دستمزد در ماه')}</label><input id="eEid" inputmode="numeric" value="${faDig(String(p.eidtiMah || 0))}"></div>
    </div>
    <div class="frow">
      <div><label class="fl">سابقهٔ کار (سال) ${H('برای نمایش در فیش')}</label><input id="eServ" inputmode="numeric" value="${faDig(String(p.serviceYears || 0))}"></div>
      <div><label class="fl">ذخیرهٔ سنوات ${H('پایان هر سال سرویس = یک ماه حقوق (مادهٔ ۲۴). فعال کن تا ماهانه = حقوق ÷ ۱۲ در فیش بیاید — مشمول بیمه است')}</label>
        <select id="eSev"><option value="no" ${!p.paySeverance ? 'selected' : ''}>خیر</option><option value="yes" ${p.paySeverance ? 'selected' : ''}>بله — ماهانه در فیش</option></select></div>
    </div>
    <div class="frow">
      <div><label class="fl">حقوق پایه (تومان)</label><input id="eBase" inputmode="numeric" value="${faDig(String(p.baseSalary || 0))}"></div>
      <div><label class="fl">حق مسکن</label><input id="eHouse" inputmode="numeric" value="${faDig(String(p.housingAid || 0))}"></div>
    </div>
    <div class="frow">
      <div><label class="fl">حق خواروبار</label><input id="eFood" inputmode="numeric" value="${faDig(String(p.foodAid || 0))}"></div>
      <div><label class="fl">حق اولاد</label><input id="eChild" inputmode="numeric" value="${faDig(String(p.childAid || 0))}"></div>
    </div>
    <div class="frow">
      <div><label class="fl">بیمه (٪ از حقوق پایه)</label><input id="eIns" inputmode="decimal" value="${faDig(String(p.insurancePct || 0))}"></div>
      <div><label class="fl">مالیات (٪)</label><input id="eTax" inputmode="decimal" value="${faDig(String(p.taxPct || 0))}"></div>
    </div>
    <div class="fsec">🏦 تماس و بانک</div>
    <div class="frow">
      <div><label class="fl">شماره موبایل</label><input id="ePhone" value="${esc(p.phone || '')}" inputmode="tel" placeholder="09xx..."></div>
    </div>
    <div class="frow">
      <div><label class="fl">شماره حساب</label><input id="eAcc" value="${esc(p.accountNo || '')}" inputmode="numeric"></div>
      <div><label class="fl">بانک</label><input id="eBank" value="${esc(p.accountBank || '')}" placeholder="مثلاً ملت"></div>
    </div>
    <div class="mt row">
      <button class="btn block" onclick="saveStaff('${id}')">💾 ذخیره</button>
      <button class="btn sec block" onclick="toggleStaff('${id}')">${p.active !== false ? 'غیرفعال‌کردن' : 'فعال‌کردن'}</button>
    </div>`);
}
function saveStaff(id) {
  const p = personById(id); if (!p) return;
  const code = faDig(document.getElementById('eCode').value.trim());
  const other = personByCode(code);
  if (other && other.id !== id) return toast('این کد برای پرسنل دیگری ثبت شده');
  p.code = code || p.code; p.name = document.getElementById('eName').value.trim() || p.name;
  p.rate = num(document.getElementById('eRate').value);
  p.phone = document.getElementById('ePhone').value.trim();
  p.nationalId = faDig(document.getElementById('eNid').value.trim());
  p.accountNo = faDig(document.getElementById('eAcc').value.trim());
  p.accountBank = document.getElementById('eBank').value.trim();
  p.payMode = document.getElementById('eMode').value;
  p.baseSalary = num(document.getElementById('eBase2') ? document.getElementById('eBase2').value : document.getElementById('eBase').value);
  p.children = num(document.getElementById('eChildren').value);
  p.serviceYears = num(document.getElementById('eServ').value);
  p.paySeverance = document.getElementById('eSev').value === 'yes';
  p.eidtiMah = num(document.getElementById('eEid').value);
  p.housingAid = num(document.getElementById('eHouse').value);
  p.foodAid = num(document.getElementById('eFood').value);
  p.childAid = num(document.getElementById('eChild').value);
  p.insurancePct = num(document.getElementById('eIns').value);
  p.taxPct = num(document.getElementById('eTax').value);
  save(); closeModal(); render(); toast('ذخیره شد ✔');
}
function toggleStaff(id) { const p = personById(id); p.active = p.active === false; save(); closeModal(); render(); }
function delStaff(id) {
  const p = personById(id); if (!p) return;
  if (!confirm(`حذف «${p.name}»؟ سوابق ساعت‌ها و نسیه او در آرشیو می‌ماند ولی از لیست‌ها حذف می‌شود.`)) return;
  state.personnel = state.personnel.filter(x => x.id !== id);
  save(); render(); toast('حذف شد');
}

/* ---------- hours: لیست کارکرد ماهانه + نمای فرد ---------- */
let personPid = null;
function renderHours(v) {
  if (personPid && personById(personPid)) return renderPersonMonth(v, personPid);
  personPid = null;
  renderMonthList(v);
}
let plFilter = '';
function renderMonthList(v) {
  const m = hoursMonth;
  const staff = activeStaff();
  const rows = staff.map(p => {
    const t = monthPunchTotals(m, p.id);
    return { p, t, excel: num(hoursRec(m, p.id).excel), manual: num(hoursRec(m, p.id).manual) };
  });
  const withData = rows.filter(r => punchesOf(m, r.p.id) || r.excel > 0 || r.manual > 0);
  const base = withData.length ? withData : rows;
  const shown = plFilter
    ? base.filter(r => String(r.p.name).includes(plFilter) || String(r.p.code).includes(faDig(plFilter)))
    : base;
  const totH = rows.reduce((s, r) => s + effHours(m, r.p.id), 0);
  const totInc = rows.reduce((s, r) => s + r.t.incomplete, 0);
  const totDays = rows.reduce((s, r) => s + r.t.days, 0);
  const totTrips = rows.reduce((s, r) => s + r.t.trips, 0);
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="hmShift(-1)">‹</button>
      <span>کارکرد ${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="hmShift(1)">›</button>
    </h3>
    <div class="stats">
      <div class="stat accent"><div class="l">جمع ساعت کاری ماه</div><div class="v">${hrs(totH)} <span style="font-size:.7rem;color:var(--mut)">ساعت</span></div></div>
      <div class="stat"><div class="l">پرسنل با ثبت</div><div class="v">${money(withData.length)} <span style="font-size:.7rem;color:var(--mut)">نفر</span></div></div>
      <div class="stat"><div class="l">مجموع روزهای حضور</div><div class="v">${money(totDays)} <span style="font-size:.7rem;color:var(--mut)">روز</span></div></div>
      <div class="stat"><div class="l">رفت‌وبرگشت‌های ناقص</div><div class="v" style="color:${totInc ? 'var(--warn)' : 'var(--ok)'}">${money(totInc)} <span style="font-size:.7rem;color:var(--mut)">روز</span></div></div>
    </div>
    <div class="mt row">
      <button class="btn block" onclick="pickExcel()">📥 اکسل</button>
      <button class="btn sec block" onclick="printMonthList()">🖨 چاپ</button>
      <button class="btn sec block" onclick="pdfMonthList(true)">📤 PDF</button>
    </div>
    <div class="muted mt" style="text-align:center">${money(totTrips)} رفت‌وبرگشت ثبت‌شده در این ماه — روی هر نفر بزن تا کارتکس ترددش باز شود</div>
  </div>
  ${base.length === 0 ? `<div class="card"><div class="empty">هیچ پرسنلی ثبت نشده.<br>فایل اکسل گزارش تردد را وارد کن یا از تب «پرسنل» اضافه کن.</div></div>` : `
  <div class="card">
    <h3>لیست ماهانهٔ پرسنل <span class="pill">${money(base.length)} نفر</span></h3>
    ${base.length > 6 ? `<input class="search-in" placeholder="🔍 جست‌وجوی نام یا کد..." value="${esc(plFilter)}" oninput="plFilter=this.value;render()">` : ''}
    ${shown.length === 0 ? `<div class="empty">کسی با این نام/کد پیدا نشد.</div>` : shown.map(r => {
      const eff = effHours(m, r.p.id);
      const bad = r.t.incomplete > 0;
      const hasData = r.t.days > 0 || eff > 0;
      const cls = !hasData ? '' : (bad ? 'row-bad' : 'row-ok');
      const ic = !hasData ? '' : (bad ? '<span class="st-ic">\u274c</span>' : '<span class="st-ic">\u2705</span>');
      return `<div class="plrow ${cls}" onclick="openPerson('${r.p.id}')">
        ${ic}
        <div class="nm"><b>${esc(r.p.name)}</b><span>کد ${esc(r.p.code)} · ${money(r.t.trips)} رفت‌وبرگشت</span></div>
        ${r.t.incomplete ? `<span class="badge-warn">${money(r.t.incomplete)} ناقص</span>` : ''}
        ${(r.t.leaves || 0) ? `<span class="badge-leave">${money(r.t.leaves)} مرخصی</span>` : ''}
        <div class="tot">${hrs(eff)}<small>ساعت · ${money(r.t.days)} روز</small></div>
        <span style="color:var(--mut)">‹</span>
      </div>`;
    }).join('')}
    <div class="muted mt">جمع ساعت مؤثر (مبنای حقوق): <b class="num">${hrs(totH)}</b> ساعت — «ساعت مؤثر» = ترددهای روزانه، مگر آنکه ساعت دستی وارد شده باشد.</div>
  </div>`}`;
}
function openPerson(pid) { personPid = pid; render(); }
function backToMonthList() { personPid = null; render(); }
const ISS_TXT = { noout: 'خروج ثبت نشده', noin: 'ورود ثبت نشده', badtime: 'ساعت نامعتبر', zero: 'خروج قبل از ورود' };
function renderPersonMonth(v, pid) {
  const m = hoursMonth;
  const p = personById(pid);
  const rec = punchesOf(m, pid) || {};
  const T = monthPunchTotals(m, pid);
  const hr = hoursRec(m, pid);
  const [jy, jm] = m.split('-').map(Number);
  const dlen = jLen(jy, jm);
  const dds = Object.keys(rec).sort();
  const dayRows = dds.map(dd => cardexRow(pid, dd, rec[dd], jy, jm)).join('');
  const missingDays = [];
  for (let d = 1; d <= dlen; d++) { const dd = String(d).padStart(2, '0'); if (!rec[dd]) missingDays.push(dd); }
  v.innerHTML = `
  <div class="card">
    <div class="sline">
      <button class="btn sm sec" onclick="backToMonthList()">↰ لیست ماه</button>
      <b style="flex:1;text-align:center">${esc(p.name)} — ${mkTitle(m)}</b>
    </div>
    <div class="stats mt">
      <div class="stat accent"><div class="l">جمع ساعت کاری</div><div class="v" id="liveTotal">${hrs(T.total)} <span style="font-size:.7rem;color:var(--mut)">ساعت</span></div></div>
      <div class="stat"><div class="l">روزهای حضور</div><div class="v" id="liveDays">${money(T.days)}</div></div>
      <div class="stat"><div class="l">رفت‌وبرگشت‌ها</div><div class="v" id="liveTrips">${money(T.trips)}</div></div>
      <div class="stat"><div class="l">روزهای ناقص</div><div class="v" id="liveInc" style="color:${T.incomplete ? 'var(--warn)' : 'var(--ok)'}">${money(T.incomplete)}</div></div>
      <div class="stat"><div class="l">روزهای مرخصی</div><div class="v" id="liveLv" style="color:#3b82f6">${money(T.leaves || 0)}</div></div>
    </div>
    <div class="mt row">
      <button class="btn sec block" onclick="printPersonMonth()">🖨 چاپ این فرد</button>
      <button class="btn sec block" onclick="pdfPersonMonth(true)">📤 PDF</button>
    </div>
  </div>
  <div class="card">
    <h3>کارتکس تردد ${mkTitle(m)} <span class="pill">تا ${money(MAX_PAIRS)} رفت‌وبرگشت در روز</span></h3>
    ${dayRows ? `<div class="scroll cardex-wrap"><table class="cardex">
      <thead><tr><th>روز</th><th style="min-width:9rem">ترددها (ورود ← خروج)</th><th>جمع روز</th><th>وضعیت</th></tr></thead>
      <tbody id="cardexBody">${dayRows}</tbody>
    </table></div>` : `<div class="empty">هنوز ترددی برای این ماه ثبت نشده.<br>از اکسل وارد کن یا روزی را اضافه کن.</div>`}
    ${missingDays.length ? `<div class="row mt">
      <select id="addDaySel">${missingDays.map(dd => `<option value="${dd}">روز ${parseInt(dd)} ${JMONTHS[jm - 1]}</option>`).join('')}</select>
      <button class="btn block" onclick="addDay('${pid}')">➕ افزودن روز</button>
    </div>` : ''}
    <div class="muted mt">با تغییر هر ساعت، «جمع روز» و «جمع ساعت کاری» همان لحظه به‌روز می‌شود؛ روزهای ناقص قرمزاند.</div>
  </div>
  <div class="card">
    <h3>ساعت ماه برای حقوق</h3>
    <div class="row">
      <div><label class="fl">ساعت کل دستی (بازنویسی روزها)</label>
        <input inputmode="decimal" value="${faDig(String(hr.manual ?? ''))}" onchange="setManual('${pid}','manual',this.value)" placeholder="دستی"></div>
      <div><label class="fl">اضافه‌کاری (ساعت)</label>
        <input inputmode="decimal" value="${faDig(String(hr.extra ?? ''))}" onchange="setManual('${pid}','extra',this.value)" placeholder="0"></div>
    </div>
    <div class="muted mt">ساعت مؤثر در حقوق: <b class="num">${hrs(effHours(m, pid))}</b> × نرخ ساعتی <span class="num">${money(num(p.rate))}</span> تومان</div>
  </div>`;
}
function dayStatusHtml(iss, lv, lvh) {
  const lvBadge = ` <span class="badge-leave">🌴 مرخصی${num(lvh) ? ' ' + hrs(lvh) : ''}</span>`;
  if (iss.length) return `<span class="badge-warn">${iss.map(x => ISS_TXT[x.type]).join(' · ')}</span>` + (lv ? lvBadge : '');
  if (lv) return `<span class="badge-leave">🌴 مرخصی${num(lvh) ? ' ' + hrs(lvh) : ''}</span>`;
  return `<span class="badge-ok">✔ کامل</span>`;
}
function setLvLive(pid, dd, inp) {
  const rec = punchesOf(hoursMonth, pid); if (!rec || !rec[dd]) return;
  const v = num(inp.value);
  rec[dd].lvh = v > 0 ? v : 0;
  rec[dd].lv = v > 0;
  save(); liveRefresh(pid, dd);
}
function cardexRow(pid, dd, day, jy, jm) {
  const d = parseInt(dd);
  const iss = dayIssues(day).filter(x => x.type !== 'empty');
  const h = dayHours(day);
  const dateStr = `${jy}-${String(jm).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  const pairsHtml = (day.pairs && day.pairs.length ? day.pairs : [{ i: '', o: '' }]).map((pr, idx) => `
    <div class="pairline">
      <input type="time" value="${esc(pr.i || '')}" class="${iss.some(x => x.type === 'noin' && x.idx === idx) ? 'miss' : ''}" oninput="setPairLive('${pid}','${dd}',${idx},'i',this.value)" title="ورود">
      <span class="arrow">←</span>
      <input type="time" value="${esc(pr.o || '')}" class="${iss.some(x => (x.type === 'noout' || x.type === 'badtime' || x.type === 'zero') && x.idx === idx) ? 'miss' : ''}" oninput="setPairLive('${pid}','${dd}',${idx},'o',this.value)" title="خروج">
      <button class="delbtn" onclick="delPair('${pid}','${dd}',${idx})" title="حذف">✕</button>
    </div>`).join('');
  const lv = !!day.lv;
  const okCls = (!iss.length && (h > 0 || lv)) ? (lv ? 'lv-row' : 'ok-row') : '';
  return `<tr class="${iss.length ? 'inc' : okCls}" id="cr-${dd}">
    <td class="cday">${d}<small>${JMONTHS[jm - 1]}</small><small class="muted">${jWeekday(dateStr)}</small>
      <button class="delbtn" onclick="delDay('${pid}','${dd}')" title="حذف روز">🗑</button></td>
    <td class="cpairs">
      ${pairsHtml}
      ${(day.pairs || []).length < MAX_PAIRS ? `<button class="btn sm sec" onclick="addPair('${pid}','${dd}')">➕ رفت‌وبرگشت</button>` : ''}
      <div class="pairline"><span class="muted" style="font-size:.68rem">بدون تردد:</span>
        <input class="dh-in" inputmode="decimal" value="${faDig(String(day.dh ?? ''))}" oninput="setDhLive('${pid}','${dd}',this.value)" placeholder="۸"></div>
      <div class=\"pairline\"><span class=\"muted\" style=\"font-size:.68rem\">مرخصی:</span>
        <input class=\"dh-in\" inputmode=\"decimal\" value=\"${faDig(String(day.lvh ?? ''))}\" oninput=\"setLvLive('${pid}','${dd}',this)\" placeholder=\"—\"></div>
    </td>
    <td class="chrs" id="crh-${dd}">${hrs(h)}</td>
    <td class="cst" id="crs-${dd}">${dayStatusHtml(iss, lv, day.lvh)}</td>
  </tr>`;
}
/* جمع زنده: بدون رندر مجدد — فقط به‌روزرسانی هدفمند سلول‌ها */
function liveRefresh(pid, dd) {
  const m = hoursMonth;
  const rec = punchesOf(m, pid) || {};
  const day = rec[dd] || { pairs: [], dh: 0 };
  const iss = dayIssues(day).filter(x => x.type !== 'empty');
  const hEl = document.getElementById('crh-' + dd);
  const sEl = document.getElementById('crs-' + dd);
  if (hEl) hEl.textContent = hrs(dayHours(day));
  if (sEl) sEl.innerHTML = dayStatusHtml(iss, !!day.lv, day.lvh);
  const tr = document.getElementById('cr-' + dd);
  if (tr) {
    const hh2 = dayHours(day);
    tr.classList.toggle('inc', iss.length > 0);
    tr.classList.toggle('ok-row', iss.length === 0 && !day.lv && hh2 > 0);
    tr.classList.toggle('lv-row', iss.length === 0 && !!day.lv);
  }
  liveRefreshInputs(pid, dd, iss);
  const T = monthPunchTotals(m, pid);
  const tEl = document.getElementById('liveTotal');
  if (tEl) tEl.innerHTML = `${hrs(T.total)} <span style="font-size:.7rem;color:var(--mut)">ساعت</span>`;
  const dEl = document.getElementById('liveDays'); if (dEl) dEl.textContent = money(T.days);
  const trEl = document.getElementById('liveTrips'); if (trEl) trEl.textContent = money(T.trips);
  const iEl = document.getElementById('liveInc');
  if (iEl) { iEl.textContent = money(T.incomplete); iEl.style.color = T.incomplete ? 'var(--warn)' : 'var(--ok)'; }
  const lEl = document.getElementById('liveLv'); if (lEl) lEl.textContent = money(T.leaves || 0);
}
function liveRefreshInputs(pid, dd, iss) {
  const tr = document.getElementById('cr-' + dd);
  if (!tr) return;
  const lines = tr.querySelectorAll('.pairline');
  const rec = punchesOf(hoursMonth, pid) || {};
  const day = rec[dd] || { pairs: [] };
  const timeInputs = [];
  lines.forEach(l => l.querySelectorAll('input[type=time]').forEach(i => timeInputs.push(i)));
  timeInputs.forEach((inp, idx) => {
    const pairIdx = Math.floor(idx / 2);
    const isOut = idx % 2 === 1;
    const bad = iss.some(x => x.idx === pairIdx && (isOut ? (x.type === 'noout' || x.type === 'badtime' || x.type === 'zero') : x.type === 'noin'));
    inp.classList.toggle('miss', bad);
  });
}
function setPairLive(pid, dd, idx, field, val) {
  const rec = punchesOf(hoursMonth, pid); if (!rec || !rec[dd] || !rec[dd].pairs[idx]) return;
  const v = faDig(String(val || '')).trim();
  rec[dd].pairs[idx][field] = (v && t2min(v) !== null) ? v : '';
  save(); liveRefresh(pid, dd);
}
function setDhLive(pid, dd, val) {
  const rec = ensurePunchRec(hoursMonth, pid);
  const day = rec[dd] || (rec[dd] = { pairs: [], dh: 0 });
  day.dh = num(val) > 0 ? num(val) : 0;
  save(); liveRefresh(pid, dd);
}
function addPair(pid, dd) {
  const rec = ensurePunchRec(hoursMonth, pid);
  const day = rec[dd] || (rec[dd] = { pairs: [], dh: 0 });
  if ((day.pairs || []).length >= MAX_PAIRS) return toast('بیشتر از ' + MAX_PAIRS + ' رفت‌وبرگشت در روز نه');
  day.pairs.push({ i: '', o: '' });
  save(); render();
}
function delPair(pid, dd, idx) {
  const rec = punchesOf(hoursMonth, pid); if (!rec || !rec[dd]) return;
  rec[dd].pairs.splice(idx, 1);
  save(); render();
}
function addDay(pid) {
  const sel = document.getElementById('addDaySel');
  if (!sel) return;
  const dd = sel.value;
  ensurePunchRec(hoursMonth, pid)[dd] = { pairs: [{ i: '', o: '' }], dh: 0 };
  save(); render(); toast('روز ' + parseInt(dd) + ' اضافه شد — ساعت‌ها را ثبت کن');
}
function delDay(pid, dd) {
  const rec = punchesOf(hoursMonth, pid); if (!rec) return;
  delete rec[dd];
  save(); render();
}
function hmShift(d) { hoursMonth = mkShift(hoursMonth, d); render(); }
function setManual(pid, field, val) {
  if (!state.hours[hoursMonth]) state.hours[hoursMonth] = {};
  if (!state.hours[hoursMonth][pid]) state.hours[hoursMonth][pid] = {};
  state.hours[hoursMonth][pid][field] = field === 'manual' ? (num(val) > 0 ? num(val) : '') : num(val);
  save(); toast('ثبت شد ✔');
}

/* ---------- excel import ---------- */
function pickExcel() {
  pendingImport = null;
  const fi = document.getElementById('fileInput');
  fi.value = '';            // انتخاب دوبارهٔ همان فایل هم event change بدهد
  fi.click();
}
window.__onFilePicked = function (name, b64) {
  const lower = String(name || '').toLowerCase();
  if (lower.endsWith('.json')) return restoreBackupB64(b64);
  if (lower.endsWith('.xls') || lower.endsWith('.xlsx')) return importExcelB64(b64);
  toast('فقط فایل xls / xlsx یا json پشتیبانی می‌شود');
};
function importExcelB64(b64) {
  let wb;
  try {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    wb = XLSX.read(arr, { type: 'array', codepage: 65001 });
  } catch (e) { return toast('فایل اکسل قابل خواندن نبود: ' + e.message); }
  const rec = parseAttendance(wb);
  const det = parseDetailRows(wb);
  if (det && Object.keys(det.byCode).length) {
    rec.details = det;
    if (det.mk) rec.mk = det.mk;
    const codes = new Set(rec.rows.map(r => r.code));
    for (const code of Object.keys(det.byCode)) {
      const d = det.byCode[code];
      const row = rec.rows.find(x => x.code === code);
      if (!row) rec.rows.push({ code, name: d.name || '', hours: d.total, extra: 0, leaves: d.leaves || 0, detailOnly: true });
      else if (!r_num(row.hours)) row.hours = d.total;
      if (row) { row.days = d.days; row.trips = d.trips; row.inc = d.inc; row.leaves = d.leaves || 0; }
    }
  }
  if (!rec.rows.length) return toast('هیچ ردیف پرسنلی پیدا نشد — شیت گزارش تردد (کد/نام/ساعت یا تاریخ/ورود/خروج) را چک کن');
  showImportPreview(rec);
}
const r_num = v => num(v) > 0;
function looksLikeTime(v) { return t2min(v) !== null; }
function looksLikeDate(v) {
  const s = faDig(String(v ?? '')).trim();
  if (!s) return null;
  let m = s.match(/(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
  if (m) {
    const y = +m[1];
    if (y >= 1300 && y <= 1500) return { kind: 'j', y, m: +m[2], d: +m[3] };
    if (y >= 1900) { const j = g2j(y, +m[2], +m[3]); return { kind: 'g', y: j[0], m: j[1], d: j[2] }; }
    return null;
  }
  m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})$/);
  if (m) { const y = +m[3]; if (y >= 1900) { const j = g2j(y, +m[2], +m[1]); return { kind: 'g', y: j[0], m: j[1], d: j[2] }; } }
  // سریال تاریخ اکسل (مثل 45962 یا 45962.334) — پایهٔ 1899-12-30
  m = s.match(/^(\d{5})(?:\.(\d{1,6}))?$/);
  if (m) {
    const n = parseInt(m[1]);
    if (n >= 40000 && n <= 60000) {
      const ms = Date.UTC(1899, 11, 30) + n * 86400000;
      const dt = new Date(ms);
      const j = g2j(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
      const out = { kind: 'g', y: j[0], m: j[1], d: j[2] };
      if (m[2]) { const mins = Math.round(parseFloat('0.' + m[2]) * 1440); if (mins > 0 && mins < 1440) out.time = min2t(mins); }
      return out;
    }
  }
  if (/^\d{1,2}$/.test(s)) { const d = +s; if (d >= 1 && d <= 31) return { kind: 'dd', d }; }
  return null;
}
/* ---------- پارسر جزئیات تردد ----------
   دو فرمت پشتیبانی می‌شود:
   ۱) «شبکه‌ای» (گزارش فارسی ZKTeco — شیت Att.log report): ستون‌ها = روزهای ماه از تاریخ شروع بازه؛
      بلوک هر نفر با ردیف «کد | نام» و سلول‌های ترددِ چسبیده مثل 17:2022:22 در ردیف(های) بعدی
   ۲) «ستونی»: ستون تاریخ + ستون(های) ورود/خروج/زمان (یک تردد در هر ردیف یا جفت در ردیف) */
function parseDetailRows(wb) {
  const byCode = {};
  let monthCount = {};
  let fmt = '';
  let found = 0;
  const ingest = (code, name, jdt, times, dh, lv, lvh) => {
    if (!code || !jdt) return false;
    let jy, jm, jd;
    if (jdt.kind === 'dd') { jy = 0; jm = 0; jd = jdt.d; }
    else { jy = jdt.y; jm = jdt.m; jd = jdt.d; const mk = `${jdt.y}-${String(jdt.m).padStart(2,'0')}`; monthCount[mk] = (monthCount[mk] || 0) + 1; }
    if (!byCode[code]) byCode[code] = { name: name || '', ddays: {}, total: 0, days: 0, trips: 0, inc: 0 };
    if (name && !byCode[code].name) byCode[code].name = name;
    const jkey = jdt.kind === 'dd' ? `0-${String(jd).padStart(2,'0')}` : `${jy}-${String(jm).padStart(2,'0')}-${String(jd).padStart(2,'0')}`;
    const day = byCode[code].ddays[jkey] || (byCode[code].ddays[jkey] = { times: [], pairs: [], dh: 0 });
    for (const t of times) if (t && !day.times.some(x => t2min(x) === t2min(t))) day.times.push(t);
    day.dh = Math.max(day.dh, dh || 0);
    if (lv) day.lv = true;
    day.lvh = Math.max(day.lvh || 0, num(lvh) || 0);
    return true;
  };
  const norm = x => normFa(String(x ?? '').trim());
  for (const sname of wb.SheetNames) {
    const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sname], { header: 1, raw: false, defval: '' });
    if (!aoa.length) continue;
    /* --- تشخیص فرمت شبکه‌ای: ردیف اعداد روز (۱..۳۱ صعودی) --- */
    let dayRowIdx = -1, dayCols = null;
    for (let i = 0; i < Math.min(aoa.length, 15); i++) {
      const nums = [];
      let c0 = -1;
      for (let c = 0; c < aoa[i].length; c++) {
        const v = aoa[i][c];
        if (v !== '' && /^\d{1,2}$/.test(faDig(String(v)).trim())) { if (c0 === -1) c0 = c; nums.push({ c, n: +faDig(String(v)).trim() }); }
      }
      if (nums.length >= 7) {
        // صعودی متوالی یا بازگشت به ۱ (روزهای ماه بعد)
        let ok = true;
        for (let k = 1; k < nums.length; k++) {
          const gap = nums[k].n - nums[k - 1].n;
          if (gap !== 1 && !(nums[k].n === 1 && nums[k - 1].n >= 28)) { ok = false; break; }
        }
        if (ok && nums[0].n <= 3) { dayRowIdx = i; dayCols = nums; break; }
      }
    }
    if (dayRowIdx > -1) {
      /* ---------- فرمت شبکه‌ای ---------- */
      fmt = fmt || 'network-grid';
      // تاریخ شروع بازه: سلول «تاریخ محاسبه» یا الگوی YYYY-MM-DD ~ YYYY-MM-DD
      let start = null;
      for (let i = 0; i < dayRowIdx; i++) {
        for (const cell of aoa[i]) {
          const m = faDig(String(cell ?? '')).match(/(\d{4}-\d{2}-\d{2})\s*~/);
          if (m) { start = m[1]; break; }
        }
        if (start) break;
      }
      if (!start) { // فقط ماهِ ابتدای بازه در ستون‌ها معلوم نیست — از ردیف روزها با ماهِ غالبِ شیت‌های دیگر یا ماه جاری استفاده می‌شود
        start = null;
      }
      let startDate = null;
      if (start) {
        const p = start.split('-').map(Number);
        if (p[0] >= 1300 && p[0] <= 1500) startDate = { jy: p[0], jm: p[1], jd: p[2] };
        else { const j = g2j(p[0], p[1], p[2]); startDate = { jy: j[0], jm: j[1], jd: j[2] }; }
      }
      let curCode = '', curName = '';
      for (let i = dayRowIdx + 1; i < aoa.length; i++) {
        const row = aoa[i];
        const codeIdx = row.findIndex(x => norm(x) === 'کد');
        if (codeIdx > -1) {
          curCode = ''; curName = '';
          for (let c = codeIdx + 1; c < row.length; c++) { const v = faDig(String(row[c] ?? '')).trim(); if (/^\d{1,6}$/.test(v)) { curCode = v; break; } }
          const nameIdx = row.findIndex(x => norm(x) === 'نام');
          if (nameIdx > -1) {
            for (let c = nameIdx + 1; c < Math.min(row.length, nameIdx + 4); c++) {
              const v = String(row[c] ?? '').trim();
              if (v && norm(v) !== 'بخش') { curName = v; break; }
            }
          }
          continue;
        }
        if (!curCode) continue;
        // ردیف تردد: هر سلول با محتوا = ترددهای آن روز
        let hasTimes = false;
        for (let c = 0; c < row.length; c++) {
          const raw = row[c];
          if (raw === '' || raw === null) continue;
          const cellTxt = normFa(String(raw ?? ''));
          const isLvCell = /مرخصی|استحقاق|جبران|leave/i.test(cellTxt);
          const times = isLvCell ? [] : timesInCell(raw);
          if (!times.length) {
            const dc = dayCols.find(x => x.c === c);
            if (dc && isLvCell) {
              let jdt2;
              if (startDate) {
                let jy2 = startDate.jy, jm2 = startDate.jm, jd2 = startDate.jd + dc.n;
                while (jd2 > jLen(jy2, jm2)) { jd2 -= jLen(jy2, jm2); jm2++; if (jm2 > 12) { jm2 = 1; jy2++; } }
                jdt2 = { kind: 'j', y: jy2, m: jm2, d: jd2 };
              } else {
                jdt2 = { kind: 'dd', d: dc.n };
              }
              ingest(curCode, curName, jdt2, [], 0, true, parseHM(String(raw)));
              hasTimes = true;
            }
            continue;
          }
          hasTimes = true;
          const num = dayCols.find(x => x.c === c);
          if (!num) continue;
          let jdt;
          if (startDate) {
            // ستون k = تاریخ شروع + k روز
            let jy = startDate.jy, jm = startDate.jm, jd = startDate.jd + num.c;
            while (jd > jLen(jy, jm)) { jd -= jLen(jy, jm); jm++; if (jm > 12) { jm = 1; jy++; } }
            jdt = { kind: 'j', y: jy, m: jm, d: jd };
          } else {
            jdt = { kind: 'dd', d: num.n };
          }
          ingest(curCode, curName, jdt, times, 0);
        }
        if (!hasTimes && i === dayRowIdx + 1) { /* ردیف اول خالی — بلوک بعدی شخص */ }
      }
    }
    /* --- فرمت ستونی: سرستون تاریخ + ورود/خروج/زمان --- */
    let H = -1, cols = null;
    for (let i = 0; i < Math.min(aoa.length, 30); i++) {
      const c = aoa[i].map(x => norm(x));
      const find = re => c.findIndex(x => re.test(x));
      const ciCode = find(/کد|code|شناسه/);
      const ciDate = find(/تاریخ|date/);
      const ciIn = find(/ورود|check.?in|شروع/);
      const ciOut = find(/خروج|check.?out|پایان/);
      const ciTime = find(/^زمان$|^ساعت$|^time$|تردد/);
      const ciDh = find(/ساعت.?کاری|جمع.?ساعت|کارکرد/);
      if (ciDate > -1 && (ciIn > -1 || ciOut > -1 || ciTime > -1)) {
        const ciName = find(/نام|name/);
        cols = { ciCode: ciCode > -1 ? ciCode : 0, ciName, ciDate, ciIn, ciOut, ciTime, ciDh };
        cols.ciLv = c.findIndex(x => /مرخصی|leave/i.test(x));
        H = i; break;
      }
    }
    if (H > -1) {
      fmt = fmt ? fmt + '+column' : 'column';
      for (let i = H + 1; i < aoa.length; i++) {
        const r = aoa[i];
        const code = faDig(String(r[cols.ciCode] ?? r[0] ?? '')).trim();
        if (!code || !/^\d+$/.test(code)) continue;
        const name = cols.ciName > -1 ? String(r[cols.ciName] ?? '').trim() : '';
        const rawDate = String(r[cols.ciDate] ?? '').trim();
        const dtpart = rawDate.split(/\s+/);
        const dt = looksLikeDate(dtpart[0]);
        if (!dt || dt.kind === 'dd') continue; // در فرمت ستونی، تاریخ واقعی لازم است (عدد روزِ تنها = تاریخ نیست)
        // روز مرخصی؟ (قبل از استخراج تردد — سلول مرخصی تردد حساب نمی‌شود)
        let isLv = false, lvH = 0;
        if (cols.ciLv > -1) {
          const lvRaw = String(r[cols.ciLv] ?? '').trim();
          if (/مرخصی|استحقاق|جبران|leave/i.test(normFa(lvRaw))) { isLv = true; lvH = parseHM(lvRaw); }
          else { const h2 = parseHM(lvRaw); if (h2 > 0) { isLv = true; lvH = h2; } }
        }
        // زمان‌ها فقط از ستون‌های نقشه‌شده (ورود/خروج/زمان) به ترتیب؛ پشتیبان: اولین سلول زمان‌دار
        let times = [];
        const pushTimes = arr => { for (const t of arr) if (t && !times.some(x => t2min(x) === t2min(t))) times.push(t); };
        if (cols.ciIn > -1) pushTimes(timesInCell(r[cols.ciIn]));
        if (cols.ciOut > -1) pushTimes(timesInCell(r[cols.ciOut]));
        if (!times.length && cols.ciTime > -1) pushTimes(timesInCell(r[cols.ciTime]));
        if (!times.length && !isLv) {
          for (let c = 0; c < r.length; c++) {
            if (c === cols.ciDate || (cols.ciDh > -1 && c === cols.ciDh) || c === cols.ciLv) continue;
            const ts = timesInCell(r[c]);
            if (ts.length) { pushTimes(ts); break; }
          }
        }
        if (!times.length && dt.time && !isLv) times.push(dt.time);
        const dh = (cols.ciDh > -1 && !times.length) ? parseHM(r[cols.ciDh]) : 0;
        if (ingest(code, name, dt, times, dh, isLv, lvH)) found++;
      }
    }
  }
  if (!Object.keys(byCode).length) return null;
  const mks = Object.keys(monthCount);
  const mk = mks.length ? mks.sort((a, b) => monthCount[b] - monthCount[a])[0] : null;
  for (const code of Object.keys(byCode)) {
    const d = byCode[code];
    let total = 0, days = 0, trips = 0, inc = 0, leaves = 0;
    for (const jkey of Object.keys(d.ddays)) {
      const day = d.ddays[jkey];
      if (day.times.length) day.pairs = pairPunches(day.times).pairs;
      const dayObj = { pairs: day.pairs, dh: day.dh };
      const hh = dayHours(dayObj);
      total += hh;
      if (hh > 0 || dayIssues(dayObj).some(x => x.type !== 'empty')) days++;
      trips += (day.pairs || []).filter(p => p.i && p.o).length;
      if (dayIssues(dayObj).some(x => x.type !== 'empty')) inc++;
      if (day.lv) leaves++;
    }
    d.leaves = leaves;
    d.total = Math.round(total * 100) / 100;
    d.days = days; d.trips = trips; d.inc = inc;
  }
  return { byCode, mk, fmt };
}
function normFa(s) { return faDig(String(s ?? '')).replace(/[\u200c\s]/g, '').trim(); }
function parseAttendance(wb) {
  let best = null;
  for (const sname of wb.SheetNames) {
    const sh = wb.Sheets[sname];
    const aoa = XLSX.utils.sheet_to_json(sh, { header: 1, raw: false, defval: '' });
    const hRow = aoa.findIndex(r => normFa(r[0]) === 'کد' && r.some(c => String(c).includes('ساعت')));
    if (hRow === -1) continue;
    const head = aoa[hRow];
    const sub = aoa[hRow + 1] || [];
    const colSa = head.findIndex(c => String(c).includes('ساعت'));
    const iAdi = sub.findIndex((c, i) => i >= colSa && normFa(c) === 'عادی');
    const colH = (iAdi > -1) ? iAdi : colSa;
    const colEx = head.findIndex(c => String(c).includes('اضافه'));
    const iEx = (colEx > -1) ? sub.findIndex((c, i) => i >= colEx && (normFa(c) === 'روزکاری' || normFa(c) === 'روزی')) : -1;
    const colExtra = (colEx > -1 && iEx > -1) ? iEx : colEx;
    const colName = head.findIndex(c => String(c).includes('نام'));
    const rows = [];
    for (let i = hRow + (iAdi > -1 ? 2 : 1); i < aoa.length; i++) {
      const r = aoa[i];
      const code = normFa(r[0]);
      if (!code || !/^\d+$/.test(code)) continue;
      rows.push({ code, name: String(r[colName] ?? '').trim(), hours: parseHM(r[colH]), extra: colExtra > -1 ? parseHM(r[colExtra]) : 0 });
    }
    let mk = curMonth();
    for (const r of aoa.slice(0, hRow)) for (const c of r) {
      const mm = faDig(String(c)).match(/(1[2-6]\d\d)[-\/](\d{1,2})/);
      if (mm) { mk = `${mm[1]}-${String(parseInt(mm[2])).padStart(2,'0')}`; break; }
    }
    if (rows.length && (!best || rows.length > best.rows.length)) best = { rows, mk, sheet: sname };
  }
  return best || { rows: [], mk: curMonth() };
}

/* وضعیت هر ردیف import نسبت به داده‌های موجود: same | diff | new */
function rowImportStatus(r, mk) {
  const p = personByCode(r.code);
  if (!p) return { st: 'new' };
  const h = hoursRec(mk, p.id);
  const oldExcel = num(h.excel), oldExtra = num(h.extra);
  const rec = punchesOf(mk, p.id);
  const hasPunch = !!(rec && Object.keys(rec).length);
  if (!hasPunch && oldExcel === 0) return { st: 'new' };
  const oldH = hasPunch ? monthPunchTotals(mk, p.id).total : oldExcel;
  if (Math.abs(oldH - r.hours) < 0.02 && (!hasPunch ? Math.abs(oldExtra - (r.extra || 0)) < 0.02 : true)) return { st: 'same', old: oldH };
  return { st: 'diff', old: oldH };
}
let pendingImport = null;
function showImportPreview(rec) {
  pendingImport = rec;
  const mk = rec.mk || curMonth();
  const hasDet = !!rec.details;
  let sameCount = 0, diffCount = 0, newCount = 0;
  const body = rec.rows.map((r, idx) => {
    const st = rowImportStatus(r, mk);
    if (st.st === 'same') sameCount++; else if (st.st === 'diff') diffCount++; else newCount++;
    const known = personByCode(r.code);
    const stCell = st.st === 'same' ? '<span class="pill ok">تکراری — همان ساعت قبلی</span>'
      : st.st === 'diff' ? `<span class="pill bad">متفاوت — قبلی: ${hrs(st.old || 0)}</span>`
      : '<span class="pill acc">جدید</span>';
    const detCell = hasDet
      ? `<td class="num">${money(r.days || 0)} روز${r.trips ? ' · ' + money(r.trips) + ' رفت‌وبرگشت' : ''}${r.inc ? ` <span class="badge-warn">${money(r.inc)} ناقص</span>` : ''}</td>`
      : '';
    return `<tr>
      <td><input type="checkbox" class="impChk" data-idx="${idx}" ${st.st === 'same' ? '' : 'checked'} style="width:auto"></td>
      <td>${esc(r.code)}</td><td>${esc(r.name)}</td><td class="num">${hrs(r.hours)}</td>${detCell}<td>${stCell}</td></tr>`;
  }).join('');
  let banner = '';
  if (sameCount && !diffCount && !newCount) banner = `<div class="mt" style="background:rgba(34,197,94,.12);border:1px solid #14532D;color:#86EFAC;border-radius:10px;padding:.5rem .7rem;font-size:.8rem">⚠ این فایل <b>تکراری</b> است — همهٔ ${money(sameCount)} ردیف قبلاً با همین ساعت‌ها ثبت شده‌اند. اگر بخواهی دوباره ثبت می‌شوند (بدون تغییر).</div>`;
  else if (sameCount || diffCount) {
    const parts = [];
    if (newCount) parts.push(money(newCount) + ' ردیف جدید');
    if (diffCount) parts.push('<b style="color:var(--warn)">' + money(diffCount) + ' ردیف با ساعت متفاوت</b>');
    if (sameCount) parts.push(money(sameCount) + ' ردیف تکراری');
    banner = `<div class="mt" style="background:rgba(245,158,11,.1);border:1px solid #78350F;color:#FCD34D;border-radius:10px;padding:.5rem .7rem;font-size:.8rem">مقایسه با داده‌های موجود: ${parts.join(' · ')}</div>`;
  }
  openSheet(`
    <h3>پیش‌نمایش import ${rec.sheet ? '— شیت ' + esc(rec.sheet) : ''} <span class="pill">${money(rec.rows.length)} نفر</span></h3>
    <label class="fl">ماه محاسبه (شمسی)</label>
    <input id="impMonth" value="${rec.mk}" inputmode="numeric" placeholder="1405-08">
    ${banner}
    ${hasDet ? `<div class="mt ok-note">📎 تردد روزانه پیدا شد — ورود/خروج ثبت می‌شود.</div>` : ''}
    <label class="fl" style="display:flex;align-items:center;gap:.4rem"><input type="checkbox" id="impAll" checked onchange="document.querySelectorAll('.impChk').forEach(c=>c.checked=this.checked)" style="width:auto"> انتخاب همه</label>
    <div class="scroll mt"><table><tr><th></th><th>کد</th><th>نام</th><th>ساعت</th>${hasDet ? '<th>روزها</th>' : ''}<th>وضعیت</th></tr>${body}</table></div>
    <div class="muted mt">✔ فقط افراد تیک‌خورده ثبت می‌شوند.</div>
    <div class="mt row">
      <button class="btn block" onclick="applyImport()">✔ ثبت ساعت‌های انتخاب‌شده</button>
      <button class="btn sec block" onclick="closeModal()">انصراف</button>
    </div>`);
}
function ensurePerson(code, name) {
  let p = personByCode(code);
  if (!p) {
    p = { id: uid(), code, name: name || ('پرسنل ' + code), rate: num(state.defaultRate), active: true };
    state.personnel.push(p);
  } else if (name && name !== p.name) { p.name = name; }
  return p;
}
function applyImport() {
  if (!pendingImport) return;
  const mkRaw = faDig(document.getElementById('impMonth').value.trim());
  const mk = /^\d{4}-\d{1,2}$/.test(mkRaw) ? `${mkRaw.split('-')[0]}-${String(parseInt(mkRaw.split('-')[1])).padStart(2,'0')}` : pendingImport.mk;
  const checked = new Set([...document.querySelectorAll('.impChk')].filter(c => c.checked).map(c => +c.dataset.idx));
  const chosen = pendingImport.rows.filter((r, i) => checked.has(i));
  if (!chosen.length) return toast('حداقل یک نفر را انتخاب کن');
  if (!state.hours[mk]) state.hours[mk] = {};
  let created = 0, skipped = 0, punched = 0;
  const targetM = parseInt(mk.split('-')[1]);
  for (const r of chosen) {
    const isNew = !personByCode(r.code);
    const p = ensurePerson(r.code, r.name);
    if (isNew) created++;
    state.hours[mk][p.id] = Object.assign(state.hours[mk][p.id] || {}, { excel: r.hours, extra: r.extra || 0 });
    if (pendingImport.details && pendingImport.details.byCode[r.code]) {
      const d = pendingImport.details.byCode[r.code];
      const pre = state.punches[mk] && state.punches[mk][p.id] ? state.punches[mk][p.id] : {};
      const imp = {};
      let tsum = 0;
      // روزهای با تاریخ کامل (j) اولویت دارند؛ کلیدهای «0-XX» (بدون ماه) فقط وقتی استفاده می‌شوند که هیچ تاریخ کاملی نباشد
      const hasJ = Object.keys(d.ddays).some(k => k.length === 10);
      for (const jkey of Object.keys(d.ddays)) {
        const parts = jkey.split('-');
        if (parts.length === 3) {
          if (+parts[1] !== targetM) { skipped++; continue; }
        } else {
          if (hasJ) continue;
        }
        const dd = parts[parts.length - 1];
        const day = d.ddays[jkey];
        if (day.times && day.times.length) imp[dd] = { pairs: pairPunches(day.times).pairs, dh: 0 };
        else if (day.pairs && day.pairs.length) imp[dd] = { pairs: day.pairs, dh: 0 };
        else if (day.dh) imp[dd] = { pairs: [], dh: day.dh };
        else if (day.lv) imp[dd] = { pairs: [], dh: 0, lv: true, lvh: day.lvh || 0 };
        else continue;
        if (day.lv) { imp[dd].lv = true; imp[dd].lvh = day.lvh || 0; }
        tsum += dayHours(imp[dd]);
      }
      state.punches[mk] = state.punches[mk] || {};
      if (Object.keys(imp).length || Object.keys(pre).length) {
        state.punches[mk][p.id] = Object.assign(pre, imp); // رکورد خالی نساز که ساعت اکسل را بپوشاند
      }
      if (tsum > 0) { punched++; state.hours[mk][p.id].excel = Math.round(tsum * 100) / 100; }
    }
  }
  hoursMonth = mk; personPid = null; pendingImport = null; save(); closeModal(); goTab('hours');
  toast(`ثبت شد ✔${created ? ' · ' + money(created) + ' نفر جدید' : ''}${punched ? ' · تردد روزانهٔ ' + money(punched) + ' نفر' : ''}${skipped ? ' · ' + money(skipped) + ' روز خارج از ماه نادیده ماند' : ''}`);
}

/* ---------- nesie ---------- */
function renderNesie(v) {
  const persons = state.personnel;
  const loansHtml = loanListHtml();
  const chips = `<div class="chips">
    <button class="chip ${nesieFilter === 'all' ? 'on' : ''}" onclick="nesieFilter='all';render()">همه</button>
    ${persons.map(p => `<button class="chip ${nesieFilter === p.id ? 'on' : ''}" onclick="nesieFilter='${p.id}';render()">${esc(p.name)}</button>`).join('')}
  </div>`;
  const invs = state.invoices.filter(i => nesieFilter === 'all' || i.pid === nesieFilter);
  v.innerHTML = `
  ${loansHtml}
  <div class="card">
    <h3>فاکتور نسیه جدید</h3>
    <label class="fl">پرسنل</label>
    <select id="nsPerson">${persons.map(p => `<option value="${p.id}">${esc(p.code)} — ${esc(p.name)}</option>`).join('')}</select>
    <div class="frow mt">
      <div><label class="fl">تاریخ (شمسی)</label><input id="nsDate" value="${todayStr()}" placeholder="1405-08-15"></div>
      <div><label class="fl">شماره فاکتور</label><input id="nsNo" placeholder="1234"></div>
    </div>
    <div class="frow">
      <div><label class="fl">مبلغ کل (تومان)</label><input id="nsAmount" inputmode="numeric" placeholder="۲٬۰۰۰٬۰۰۰"></div>
      <div><label class="fl">نوع</label>
        <select id="nsMode" onchange="document.getElementById('nsN').style.display=this.value==='install'?'block':'none'">
          <option value="lump">کسر یک‌جا در ماه فاکتور</option>
          <option value="install">قسط‌بندی</option>
        </select></div>
    </div>
    <div id="nsN" style="display:none"><label class="fl">تعداد اقساط</label><input id="nsCount" inputmode="numeric" value="4"></div>
    <label class="fl">توضیح</label><input id="nsNote" placeholder="اختیاری">
    <div class="mt"><button class="btn block" onclick="addInvoice()">🧾 ثبت فاکتور نسیه</button></div>
  </div>
  <div class="card">${persons.length ? chips : ''}
    ${invs.length === 0 ? `<div class="empty">فاکتور نسیه‌ای ثبت نشده است.</div>` :
      invs.map(inv => {
        const p = personById(inv.pid) || { name: 'حذف‌شده' };
        const paid = (inv.installments || []).filter(i => i.paid).reduce((s, i) => s + num(i.amount), 0);
        const left = num(inv.amount) - paid;
        return `<div class="card" style="background:var(--card2); margin:.5rem 0">
          <div class="sline"><b>${esc(p.name)}</b><span class="pill">${esc(inv.date)}</span></div>
          <div class="sline"><span>فاکتور ${esc(inv.no || '—')} ${inv.note ? '· ' + esc(inv.note) : ''}</span>
            <span class="num">${money(num(inv.amount))} ت</span></div>
          <div class="sline"><span class="muted">${(inv.installments || []).length} قسط · باقی‌مانده</span><span class="num" style="color:var(--warn)">${money(left)} ت</span></div>
          <div class="mt row"><button class="btn sm sec block" onclick="viewInvoice('${inv.id}')">اقساط و جزئیات</button>
          <button class="btn sm bad" onclick="delInvoice('${inv.id}')">🗑</button></div>
        </div>`;
      }).join('')}
  </div>`;
}
function addInvoice() {
  const pid = document.getElementById('nsPerson').value;
  const date = faDig(document.getElementById('nsDate').value.trim());
  const no = faDig(document.getElementById('nsNo').value.trim());
  const amount = num(document.getElementById('nsAmount').value);
  const mode = document.getElementById('nsMode').value;
  const note = document.getElementById('nsNote').value.trim();
  if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(date)) return toast('تاریخ را مثل 1405-08-15 وارد کن');
  if (amount <= 0) return toast('مبلغ را وارد کن');
  const base = mkOfDate(date);
  let ins = [];
  if (mode === 'install') {
    const n = Math.max(1, Math.round(num(document.getElementById('nsCount').value)));
    const each = Math.floor(amount / n);
    ins = nextMonths(base, n).map((m, i) => ({ month: m, amount: i === n - 1 ? amount - each * (n - 1) : each, paid: false }));
  } else {
    ins = [{ month: base, amount, paid: false }];
  }
  state.invoices.push({ id: uid(), pid, date, no, amount, note, installments: ins });
  save(); render(); toast('فاکتور نسیه ثبت شد ✔');
}
function viewInvoice(id) {
  const inv = state.invoices.find(x => x.id === id); if (!inv) return;
  const p = personById(inv.pid) || { name: '—' };
  openSheet(`
    <h3>فاکتور ${esc(inv.no || 'بدون شماره')} — ${esc(p.name)}</h3>
    <div class="sline"><span>تاریخ فاکتور</span><span>${esc(inv.date)}</span></div>
    <div class="sline"><span>مبلغ کل</span><span class="num">${money(num(inv.amount))} ت</span></div>
    <h3 class="mt">اقساط <span class="muted">(روی «پرداخت شد» بزن تا از کسر خارج شود)</span></h3>
    ${(inv.installments || []).map((ins, i) => `
      <div class="sline">
        <span>${mkTitle(ins.month)}</span>
        <span class="num">${money(num(ins.amount))} ت</span>
        <button class="btn sm ${ins.paid ? 'ok' : 'sec'}" onclick="togglePaid('${id}',${i})">${ins.paid ? '✔ پرداخت شد' : 'پرداخت نشده'}</button>
        <button class="btn sm sec" onclick="delInst('${id}',${i})">🗑</button>
      </div>`).join('')}
    <div class="mt"><button class="btn block sec" onclick="closeModal()">بستن</button></div>`);
}
function togglePaid(id, i) {
  const inv = state.invoices.find(x => x.id === id);
  inv.installments[i].paid = !inv.installments[i].paid;
  save(); viewInvoice(id); if (curTab !== 'nesie') render();
}
function delInst(id, i) {
  const inv = state.invoices.find(x => x.id === id);
  inv.installments.splice(i, 1);
  save(); viewInvoice(id); if (curTab !== 'nesie') render();
}
function delInvoice(id) {
  if (!confirm('حذف کامل این فاکتور نسیه و اقساطش؟')) return;
  state.invoices = state.invoices.filter(x => x.id !== id);
  save(); render();
}

/* ---------- payroll ---------- */
function renderPayroll(v) {
  const m = payrollMonth;
  const rows = payrollRows(m);
  const T = k => rows.reduce((s, r) => s + r[k], 0);
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="pmShift(-1)">‹</button>
      <span>حقوق ${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="pmShift(1)">›</button>
    </h3>
    <div class="sline"><span class="muted">کسر نسیه این ماه</span>
      <button class="toggle ${state.includeNesie ? 'on' : ''}" onclick="toggleNesie()"></button></div>
    <div class="mt row">
      <button class="btn block" onclick="printPayroll()">🖨 چاپ گزارش</button>
      <button class="btn sec block" onclick="exportCSV()">📊 خروجی CSV</button>
    </div>
  </div>
  ${rows.length === 0 ? `<div class="card"><div class="empty">پرسنل فعالی نیست.</div></div>` : `
  <div class="card"><div class="scroll"><table>
    <tr><th>نام</th><th>ساعت</th><th>نرخ</th><th>پایه</th><th>اضافه‌کاری</th><th>پاداش</th><th>کسر نسیه</th><th>خالص</th><th>فیش</th></tr>
    ${rows.map(r => {
      const hp = Math.min(100, Math.round((r.h / Math.max(1, 192)) * 100));
      return `<tr>
        <td>${esc(r.p.name)}</td>
        <td class="hcell"><div class="hv">${r.h ? hrs(r.h) : '—'}</div><div class="hbar"><div style="width:${hp}%"></div></div><div class="hl">از ۱۹۲ ساعت</div></td>
        <td><input inputmode="numeric" style="width:5.4rem" value="${faDig(String(r.p.rate))}" onchange="setRate('${r.p.id}',this.value)"></td>
        <td class="num">${money(r.base)}</td>
        <td class="num">${r.ex ? money(r.ex) : '—'}</td>
        <td>${r.bo ? `<span class="num">${money(r.bo)}</span> ` : ''}<button class="btn sm sec" onclick="addBonus('${m}','${r.p.id}')">＋</button></td>
        <td>${state.includeNesie ? `<label style="display:flex;align-items:center;gap:.3rem"><input type="checkbox" ${r.ne ? 'checked' : ''} onchange="toggleExcl('${m}','${r.p.id}',this.checked)" style="width:auto"> ${r.ne ? '<span class="num">' + money(r.ne) + '</span>' : '—'}</label>` : '<span class="muted">غیرفعال</span>'}</td>
        <td class="num" style="color:var(--ok);font-weight:800">${money(r.net)}</td>
        <td><button class="btn sm sec" onclick="openPayslip('${r.p.id}')" title="فیش حقوقی">🧾</button></td>
      </tr>`; }).join('')}
    <tr style="font-weight:800;background:rgba(124,92,252,.08)">
      <td>جمع</td><td class="num">${hrs(T('h'))}</td><td></td>
      <td class="num">${money(T('base'))}</td><td class="num">${money(T('ex'))}</td>
      <td class="num">${money(T('bo'))}</td><td class="num" style="color:var(--warn)">${money(T('ne'))}</td>
      <td class="num">${money(T('net'))}</td>
    </tr>
  </table></div>
  <div class="muted mt">فرمول: (ساعت × نرخ) + اضافه‌کاری + پاداش − کسر نسیه</div></div>`}`;
}
function pmShift(d) { payrollMonth = mkShift(payrollMonth, d); render(); }
function toggleNesie() { state.includeNesie = !state.includeNesie; save(); render(); }
function setHours(m, pid, val) {
  if (!state.hours[m]) state.hours[m] = {};
  if (!state.hours[m][pid]) state.hours[m][pid] = {};
  const v = num(val);
  state.hours[m][pid].manual = v > 0 ? v : '';
  state.hours[m][pid].excel = state.hours[m][pid].excel || 0;
  save(); render();
}
function setRate(pid, val) { const p = personById(pid); if (p) { p.rate = num(val); save(); render(); } }
function toggleExcl(m, pid, on) {
  if (!state.exclusions[m]) state.exclusions[m] = {};
  if (on) state.exclusions[m][pid] = true; else delete state.exclusions[m][pid];
  save(); render();
}
function addBonus(m, pid) {
  openSheet(`
    <h3>پاداش ${esc((personById(pid) || {}).name || '')} — ${mkTitle(m)}</h3>
    <label class="fl">مبلغ (تومان)</label><input id="boAmount" inputmode="numeric" placeholder="۵۰۰٬۰۰۰">
    <label class="fl">توضیح</label><input id="boNote" placeholder="مثلاً پاداش پروژه">
    <div class="mt"><button class="btn block" onclick="saveBonus('${m}','${pid}')">✔ ثبت پاداش</button></div>
    ${(state.bonuses[m] || []).filter(b => b.pid === pid).map(b => `
      <div class="sline mt"><span>${esc(b.note || 'پاداش')}</span><span class="num">${money(num(b.amount))} ت</span>
      <button class="btn sm bad" onclick="delBonus('${m}','${b.id}')">🗑</button></div>`).join('')}`);
}
function saveBonus(m, pid) {
  const amount = num(document.getElementById('boAmount').value);
  if (amount <= 0) return toast('مبلغ را وارد کن');
  if (!state.bonuses[m]) state.bonuses[m] = [];
  state.bonuses[m].push({ id: uid(), pid, amount, note: document.getElementById('boNote').value.trim() });
  save(); closeModal(); render(); toast('پاداش ثبت شد ✔');
}
function delBonus(m, id) {
  state.bonuses[m] = (state.bonuses[m] || []).filter(b => b.id !== id);
  save(); render();
}


/* ---------- فیش حقوقی ---------- */
/* مبلغ به حروف فارسی */
function faWords(n) {
  n = Math.round(Math.abs(num(n)));
  if (!n) return 'صفر تومان';
  const y = ['','یک','دو','سه','چهار','پنج','شش','هفت','هشت','نه'];
  const tn = ['ده','یازده','دوازده','سیزده','چهارده','پانزده','شانزده','هفده','هجده','نوزده'];
  const te = ['','','بیست','سی','چهل','پنجاه','شصت','هفتاد','هشتاد','نود'];
  const hn = ['','صد','دویست','سیصد','چهارصد','پانصد','ششصد','هفتصد','هشتصد','نهصد'];
  const three = x => {
    const parts = [];
    const h = Math.floor(x / 100), rest = x % 100;
    if (h) parts.push(hn[h]);
    if (rest >= 10 && rest < 20) parts.push(tn[rest - 10]);
    else { const t2 = Math.floor(rest / 10), o = rest % 10; if (t2) parts.push(te[t2]); if (o) parts.push(y[o]); }
    return parts.join(' و ');
  };
  const groups = [];
  const bil = Math.floor(n / 1e9); n %= 1e9;
  const mil = Math.floor(n / 1e6); n %= 1e6;
  const haz = Math.floor(n / 1e3); n %= 1e3;
  if (bil) groups.push(three(bil) + ' میلیارد');
  if (mil) groups.push(three(mil) + ' میلیون');
  if (haz) groups.push(three(haz) + ' هزار');
  if (n) groups.push(three(n));
  return groups.join(' و ') + ' تومان';
}



/* ---------- v2.1: وام و مساعده ---------- */
function addLoan(kind) {
  const persons = state.personnel;
  if (!persons.length) return toast('اول پرسنل اضافه کن');
  openSheet(`
    <h3>${kind === 'loan' ? '🏦 وام جدید' : '💵 مساعده جدید'}</h3>
    <label class="fl">پرسنل</label>
    <select id="lnPerson">${persons.map(p => `<option value="${p.id}">${esc(p.name)} (کد ${esc(p.code)})</option>`).join('')}</select>
    <label class="fl">عنوان/شرح</label><input id="lnTitle" placeholder="مثلاً وام ضروری، مساعده عیدی">
    <div class="frow">
      <div><label class="fl">مبلغ کل (تومان)</label><input id="lnAmount" inputmode="numeric"></div>
      <div><label class="fl">تعداد اقساط</label><input id="lnCount" inputmode="numeric" value="6"></div>
    </div>
    <label class="fl">شروع کسر از ماه (شمسی)</label><input id="lnStart" value="${curMonth()}" placeholder="${curMonth()}">
    <div class="mt"><button class="btn block" onclick="saveLoan('${kind}')">✔ ثبت</button></div>`);
}
function saveLoan(kind) {
  const pid = document.getElementById('lnPerson').value;
  const title = document.getElementById('lnTitle').value.trim();
  const amount = num(document.getElementById('lnAmount').value);
  const n = Math.max(1, Math.round(num(document.getElementById('lnCount').value)));
  const startMk = faDig(document.getElementById('lnStart').value.trim());
  if (!/^\d{4}-\d{1,2}$/.test(startMk)) return toast('ماه شروع را مثل ' + curMonth() + ' وارد کن');
  if (amount <= 0) return toast('مبلغ را وارد کن');
  const each = Math.floor(amount / n);
  const installments = nextMonths(startMk, n).map((m, i) => ({ month: m, amount: i === n - 1 ? amount - each * (n - 1) : each, paid: false }));
  state.loans.push({ id: uid(), pid, kind, title, amount, installments });
  save(); closeModal(); render(); toast('ثبت شد ✔');
}
function loanListHtml() {
  const loans = state.loans || [];
  if (!loans.length) return '';
  return `<div class="card">
    <h3>🏦 وام و مساعده <span class="pill">${money(loans.length)} مورد</span>
      <span style="display:flex;gap:.3rem">
        <button class="btn sm sec" onclick="addLoan('loan')">➕ وام</button>
        <button class="btn sm sec" onclick="addLoan('adv')">➕ مساعده</button>
      </span></h3>
    ${loans.map(ln => {
      const p = personById(ln.pid) || { name: '—' };
      const paid = (ln.installments || []).filter(i => i.paid).reduce((s, i) => s + num(i.amount), 0);
      const left = num(ln.amount) - paid;
      return `<div class="card" style="background:var(--card2);margin:.5rem 0">
        <div class="sline"><b>${ln.kind === 'loan' ? '🏦' : '💵'} ${esc(ln.title || (ln.kind === 'loan' ? 'وام' : 'مساعده'))} — ${esc(p.name)}</b>
          <span class="num">${money(num(ln.amount))} ت</span></div>
        <div class="sline"><span class="muted">${money((ln.installments || []).length)} قسط · مانده</span>
          <span class="num" style="color:var(--warn)">${money(left)} ت</span></div>
        <div class="mt row">
          <button class="btn sm sec block" onclick="viewLoan('${ln.id}')">اقساط</button>
          <button class="btn sm bad" onclick="delLoan('${ln.id}')">🗑</button>
        </div>
      </div>`;
    }).join('')}
  </div>`;
}
function viewLoan(id) {
  const ln = state.loans.find(x => x.id === id); if (!ln) return;
  const p = personById(ln.pid) || { name: '—' };
  openSheet(`
    <h3>${ln.kind === 'loan' ? '🏦 وام' : '💵 مساعده'} ${esc(ln.title || '')} — ${esc(p.name)}</h3>
    <div class="sline"><span>مبلغ کل</span><span class="num">${money(num(ln.amount))} ت</span></div>
    ${(ln.installments || []).map((ins, i) => `
      <div class="sline"><span>${mkTitle(ins.month)}</span><span class="num">${money(num(ins.amount))} ت</span>
        <button class="btn sm ${ins.paid ? 'ok' : 'sec'}" onclick="toggleLoanPaid('${id}',${i})">${ins.paid ? '✔ کسر شد' : 'پرداخت نشده'}</button>
      </div>`).join('')}
    <div class="mt"><button class="btn sec block" onclick="closeModal()">بستن</button></div>`);
}
function toggleLoanPaid(id, i) {
  const ln = state.loans.find(x => x.id === id); if (!ln) return;
  ln.installments[i].paid = !ln.installments[i].paid;
  save(); viewLoan(id); if (curTab !== 'nesie') render();
}
function delLoan(id) {
  if (!confirm('حذف این وام/مساعده و اقساطش؟')) return;
  state.loans = state.loans.filter(x => x.id !== id);
  save(); render();
}

/* ---------- v2.1: بکاپ خودکار ---------- */
function autoBackup() {
  try {
    const name = `auto-backup-${todayStr()}.json`;
    const js = JSON.stringify(state);
    if (window.Aramis && Aramis.saveFileSilent) { Aramis.saveFileSilent(name, 'application/json', b64of(js)); return; }
    if (window.Aramis && Aramis.saveFile) { Aramis.saveFile(name, 'application/json', b64of(js)); return; }
    // مرورگر: در localStorage جدا ذخیره می‌شود (حداقل یک نسخه امن)
    try { localStorage.setItem(LS_KEY + '_auto', js); } catch (e) {}
  } catch (e) {}
}




/* ردیف‌های دستی بدهکار/بستانکار فیش */
function addExtraLine(mk, pid, dir) {
  openSheet(`
    <h3>${dir === 'deb' ? '📤 ردیف بدهکار (کسر)' : '📥 ردیف بستانکار (اضافه)'} — ${esc((personById(pid) || {}).name || '')}</h3>
    <label class="fl">عنوان ردیف</label><input id="xlLabel" placeholder="مثلاً هزینه سرویس، عیدی، کارکرد اضافه...">
    <label class="fl">مبلغ (تومان)</label><input id="xlAmount" inputmode="numeric" placeholder="۵۰۰٬۰۰۰">
    <div class="mt"><button class="btn block" onclick="saveExtraLine('${mk}','${pid}','${dir}')">✔ ثبت</button></div>`);
}
function saveExtraLine(mk, pid, dir) {
  const label = document.getElementById('xlLabel').value.trim() || (dir === 'deb' ? 'بدهکار' : 'بستانکار');
  const amount = num(document.getElementById('xlAmount').value);
  if (amount <= 0) return toast('مبلغ را وارد کن');
  if (!state.extraLines[mk]) state.extraLines[mk] = {};
  if (!state.extraLines[mk][pid]) state.extraLines[mk][pid] = [];
  state.extraLines[mk][pid].push({ id: uid(), label, amount, dir });
  save(); closeModal(); renderSlipSheet(); toast('ردیف ثبت شد ✔');
}
function delExtraLine(mk, pid, id) {
  if (!state.extraLines[mk] || !state.extraLines[mk][pid]) return;
  state.extraLines[mk][pid] = state.extraLines[mk][pid].filter(x => x.id !== id);
  save(); renderSlipSheet();
}
function extraLinesManagerHtml(mk, pid) {
  const xl = ((state.extraLines[mk] || {})[pid]) || [];
  return `<div style="display:flex;gap:.4rem;margin:.4rem 0">
      <button class="btn sm sec block" onclick="addExtraLine('${mk}','${pid}','deb')">➕ بدهکار</button>
      <button class="btn sm sec block" onclick="addExtraLine('${mk}','${pid}','cre')">➕ بستانکار</button>
    </div>` + (xl.length ? `<div class="mt">` + xl.map(x => `
    <div class="dline"><span class="tag ${x.dir}">${x.dir === 'deb' ? 'بدهکار' : 'بستانکار'}</span>
      <span style="flex:1">${esc(x.label)}</span><span class="num">${money(num(x.amount))} ت</span>
      <button class="delbtn" onclick="delExtraLine('${mk}','${pid}','${x.id}')">✕</button></div>`).join('') + `</div>` : '');
}

/* ---------- v2.3: تب فیش ---------- */
let slipMonth = null;
let slipMonthUser = null;
/* ---------- وضعیت پرداخت فیش (v2.7) ---------- */
function isPaid(mk, pid) { return !!(state.paidSlips && state.paidSlips[mk] && state.paidSlips[mk][pid]); }
function markPaid(mk, pid) {
  state.paidSlips = state.paidSlips || {};
  state.paidSlips[mk] = state.paidSlips[mk] || {};
  state.paidSlips[mk][pid] = { date: todayStr(), by: (state.org || '') };
  save();
}
function unmarkPaid(mk, pid) {
  if (state.paidSlips && state.paidSlips[mk]) { delete state.paidSlips[mk][pid]; save(); }
}
function quickSetRate(pid) {
  const v = num(document.getElementById('quickRate').value);
  if (v <= 0) return toast('نرخ معتبر وارد کن');
  const p = personById(pid); if (!p) return;
  p.rate = v; save();
  toast('نرخ ثبت شد ✔ — فیش به‌روز شد');
  renderSlipSheet();
}
function togglePaid(mk, pid) {
  if (isPaid(mk, pid)) { unmarkPaid(mk, pid); toast('علامت پرداخت برداشته شد'); }
  else { markPaid(mk, pid); toast('✔ پرداخت شد — ' + todayStr()); }
  if (typeof slipPerson === 'string' && slipPerson === pid && document.getElementById('modal')?.classList.contains('open')) renderSlipSheet();
  render();
}
function renderPayslips(v) {
  slipGoToData();
  const m = slipTargetMonth();
  const staff = activeStaff();
  const rows = payrollRows(m);
  const totNet = rows.reduce((s, r) => s + r.net, 0);
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="slipShift(-1)">‹</button>
      <span>🧾 فیش‌های ${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="slipShift(1)">›</button>
    </h3>
    <div class="stats mt">
      <div class="stat accent"><div class="l">تعداد فیش</div><div class="v">${money(staff.length)} <span style="font-size:.7rem;color:var(--mut)">نفر</span></div></div>
      <div class="stat"><div class="l">جمع خالص ماه</div><div class="v num">${money(totNet)} ت</div></div>
      <div class="stat"><div class="l">پرداخت‌شده</div><div class="v">${money(staff.filter(p => isPaid(m, p.id)).length)} / ${money(staff.length)}</div></div>
    </div>
    <div class="mt row">
      <button class="btn sec block" onclick="printAllSlips()">🖨 چاپ همه</button>
      <button class="btn sec block" onclick="pdfAllSlips(true)">📤 PDF همه</button>
    </div>
  </div>
  ${(() => { const zero = staff.filter(p => num(p.rate) <= 0 && rows.find(x => x.p.id === p.id && (x.h > 0 || x.x > 0))); 
    return zero.length ? `<div class="card" style="border-color:var(--bad)"><div class="empty" style="color:var(--bad)">⚠ ${money(zero.length)} نفر ساعت کارکرد دارند ولی نرخ ساعتی‌شان صفر است — از تب «پرسنل» یا داخل فیش نرخ را ثبت کن:<br>${zero.map(p => esc(p.name)).join('، ')}</div></div>` : ''; })()}
  ${staff.length === 0 ? `<div class="card"><div class="empty">پرسنلی ثبت نشده — از تب «پرسنل» اضافه کن.</div></div>` : `
  <div class="slip-grid">
    ${staff.map(p => {
      const r = rows.find(x => x.p.id === p.id) || { net: 0, h: 0 };
      const ini = esc(p.name).trim().charAt(0);
      const paidB = isPaid(m, p.id) ? '<span class="sc-paid">✅ پرداخت شد</span>' : '';
      return `<div class="slip-card" onclick="openPayslip('${p.id}')">
        ${paidB}<span class="sc-net">خالص</span>
        <div class="sc-head">
          <div class="slip-av">${ini}</div>
          <div style="min-width:0"><div class="sc-name">${esc(p.name)}</div>
          <div class="sc-sub">کد ${esc(p.code)} · ${hrs(r.h)} ساعت</div></div>
        </div>
        <div class="div-amount" style="margin-top:.4rem"><div class="l" style="font-size:.64rem;color:var(--mut)">خالص پرداختی</div><div class="v num" style="font-weight:800;color:var(--ok);font-size:.95rem">${money(r.net)} تومان</div></div>
      </div>`;
    }).join('')}
  </div>`}`;
}
function slipShift(d) { slipMonthUser = true; slipMonth = mkShift(slipMonth || latestDataMonth() || payrollMonth, d); render(); }
function latestDataMonth() {
  const mks = [...Object.keys(state.punches || {}), ...Object.keys(state.hours || {})].filter(mk => /^\d{4}-\d{2}$/.test(mk));
  if (!mks.length) return null;
  const hasData = mks.filter(mk => {
    const h = state.hours[mk] || {};
    if (Object.keys(h).some(pid => num(h[pid].excel) > 0 || num(h[pid].manual) > 0)) return true;
    const pu = state.punches[mk] || {};
    return Object.keys(pu).some(pid => Object.keys(pu[pid] || {}).length);
  });
  return hasData.length ? hasData.sort().pop() : null;
}
// فیش بدون انتخاب ماهِ کاربر → ماهِ دارای داده
function slipTargetMonth() { return slipMonthUser ? (slipMonth || latestDataMonth() || payrollMonth) : (latestDataMonth() || payrollMonth); }
// تب فیش: اگر کاربر ماه را عوض نکرده، به ماهِ داده پرش کن
function slipGoToData() { if (!slipMonthUser) slipMonth = latestDataMonth() || payrollMonth; }


/* QR کد فیش */
function qrInContainer(container, text) {
  try {
    const qr = qrcode(0, 'M');
    qr.addData(text); qr.make();
    container.innerHTML = qr.createSvgTag({ cellSize: 2, margin: 0 });
    const sv = container.querySelector('svg');
    if (sv) { sv.style.width = '64px'; sv.style.height = '64px'; }
  } catch (e) { container.textContent = ''; }
}

/* فیش رسمی زیبا با QR */
function payslipHourlyHtml(mk, pid) {
  const p = personById(pid); if (!p) return '';
  const r = payrollRows(mk).find(x => x.p.id === pid) || { h: 0, x: 0, base: 0, ex: 0, bo: 0, ne: 0, net: 0 };
  const bonusList = (state.bonuses[mk] || []).filter(b => b.pid === pid);
  const insDue = [];
  for (const inv of state.invoices) { if (inv.pid !== pid) continue;
    for (const ins of (inv.installments || [])) if (ins.month === mk)
      insDue.push({ amount: num(ins.amount), paid: !!ins.paid, no: inv.no || '—' });
  }
  const loanRows = [];
  for (const ln of (state.loans || [])) { if (ln.pid !== pid) continue;
    for (const ins of (ln.installments || [])) if (ins.month === mk && !ins.paid)
      loanRows.push({ label: (ln.kind === 'loan' ? 'قسط وام/مساعده' : 'قسط'), amount: num(ins.amount) });
  }
  const xl = ((state.extraLines[mk] || {})[pid]) || [];
  const debManual = xl.filter(x => x.dir === 'deb').reduce((s, x) => s + num(x.amount), 0);
  const creManual = xl.filter(x => x.dir === 'cre').reduce((s, x) => s + num(x.amount), 0);
  const baseSalary = num(p.baseSalary), housing = num(p.housingAid), food = num(p.foodAid), child = num(p.childAid);
  const insurance = Math.round(baseSalary * num(p.insurancePct) / 100);
  const tax = Math.round(baseSalary * num(p.taxPct) / 100);
  const gross = baseSalary + r.base + r.ex + r.bo + housing + food + child + creManual;
  const deductions = insurance + tax + r.ne + loanRows.reduce((s, l) => s + l.amount, 0) + debManual;
  const netFinal = gross - deductions;
  const punchVals = Object.values(punchesOf(mk, pid) || {});
  const lvCount = punchVals.filter(d => d.lv).length;
  const lvHours = Math.round(punchVals.reduce((s, d) => s + (num(d.lvh) || 0), 0) * 100) / 100;
  const qrData = `SLIP|${p.code}|${mk}|${netFinal}`;
  const creRow = (l, v) => `<div class="fv-line cre"><span class="l">${l}</span><span class="v num">${money(v)}</span></div>`;
  const debRow = (l, v) => `<div class="fv-line deb"><span class="l">${l}</span><span class="v num">${money(v)}</span></div>`;
  const infoRow = (l, v) => `<div class="fv-line"><span class="l">${l}</span><span class="v">${v}</span></div>`;
  const hourly = num(p.rate);
  const hasHours = r.h > 0 || r.x > 0;
  const paid = isPaid(mk, pid);
  const rateWarn = (hourly <= 0 && hasHours) ? `
    <div class="fv-rate-warn">⚠ نرخ ساعتی این پرسنل صفر است — حقوق محاسبه نمی‌شود.
      <div class="row mt" style="align-items:center;gap:.4rem">
        <input id="quickRate" inputmode="numeric" placeholder="نرخ ساعتی (تومان)" style="flex:1">
        <button class="btn sm" onclick="quickSetRate('${pid}')">ثبت نرخ</button>
      </div>
    </div>` : '';
  const paidStamp = paid ? `<div class="fv-paid">✅ پرداخت‌شده — ${esc((state.paidSlips[mk][pid] || {}).date || '')}</div>` : '';
  return `
  <div class="fish-voucher">
    ${rateWarn}${paidStamp}
    <div class="fv-head">
      <div><div class="fv-org">${esc(state.org)}${paid ? ' — ✅ پرداخت‌شده' : ''}</div>
        <div class="t">فیش حقوق</div>
        <div class="sub">${mkTitle(mk)} · صدور: ${todayStr()}</div></div>
      <div class="fv-qr" data-qr="${esc(qrData)}"></div>
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">👤 مشخصات کارمند</div>
      ${infoRow('نام', '<b>' + esc(p.name) + '</b>')}
      ${infoRow('کد پرسنلی', esc(p.code))}
      ${p.nationalId ? infoRow('کد ملی', esc(p.nationalId)) : ''}
      ${p.accountNo ? infoRow('شماره حساب', esc(p.accountNo) + (p.accountBank ? ' — ' + esc(p.accountBank) : '')) : ''}
      ${p.phone ? infoRow('موبایل', esc(p.phone)) : ''}
      ${r.h ? infoRow('ساعت کارکرد ماه', hrs(r.h) + ' ساعت × ' + money(num(p.rate)) + ' تومان') : ''}
      ${lvCount ? infoRow('مرخصی ماه', money(lvCount) + ' روز' + (lvHours ? ' — ' + hrs(lvHours) + ' ساعت' : '')) : ''}
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">📥 بستانکاری‌ها</div>
      ${baseSalary ? creRow('حقوق پایه ماهانه', baseSalary) : ''}
      ${r.h ? creRow('حقوق ساعتی (' + hrs(r.h) + ' ساعت × ' + money(num(p.rate)) + ')', r.base) : ''}
      ${r.ex ? creRow('اضافه‌کاری (' + hrs(r.x) + ' ساعت)', r.ex) : ''}
      ${bonusList.map(b => creRow('پاداش: ' + esc(b.note || 'پاداش'), num(b.amount))).join('')}
      ${housing ? creRow('حق مسکن', housing) : ''}
      ${food ? creRow('حق خواروبار', food) : ''}
      ${child ? creRow('حق اولاد', child) : ''}
      ${creManual ? creRow('سایر بستانکاری (دستی)', creManual) : ''}
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">📤 بدهکاری‌ها (کسورات)</div>
      ${insurance ? debRow('بیمه (٪' + faDig(String(p.insurancePct || 0)) + ')', insurance) : ''}
      ${tax ? debRow('مالیات (٪' + faDig(String(p.taxPct || 0)) + ')', tax) : ''}
      ${insDue.map(i => debRow('نسیه — فاکتور ' + esc(i.no), i.amount)).join('')}
      ${loanRows.map(l => debRow(esc(l.label), l.amount)).join('')}
      ${debManual ? debRow('سایر بدهکاری (دستی)', debManual) : ''}
    </div>
    <div class="fv-line cre" style="border-top:1px dashed var(--line)"><span class="l"><b>جمع بستانکاری</b></span><span class="v num">${money(gross)}</span></div>
    <div class="fv-line deb"><span class="l"><b>جمع کسورات</b></span><span class="v num">${money(deductions)}</span></div>
    <div class="fv-net"><span>خالص پرداختی</span><span class="num">${money(netFinal)} تومان</span></div>
    <div class="fv-words">به حروف: ${faWords(netFinal)}</div>
    <div class="fv-sign"><div>امضای کارمند</div><div>امضای کارفرما</div></div>
    <div class="fv-meta">این فیش توسط «برنامه حضور غیاب» صادر شده · ${esc(p.code)}-${mk}</div>
  </div>`;
}

/* بعد از رندر فیش، QRها ساخته شوند */
function renderQrs(rootEl) {
  if (typeof qrcode === 'undefined') return;
  (rootEl || document).querySelectorAll('.fv-qr[data-qr]').forEach(el => {
    try {
      const qr = qrcode(0, 'M');
      qr.addData(el.getAttribute('data-qr')); qr.make();
      el.innerHTML = qr.createSvgTag({ cellSize: 2, margin: 0 });
      const sv = el.querySelector('svg');
      if (sv) { sv.style.width = '64px'; sv.style.height = '64px'; }
    } catch (e) {}
  });
}

/* ریز روزها — فقط در چاپ/PDF */
function payslipDaysTableHtml(mk, pid) {
  const p = personById(pid); if (!p) return '';
  const rec = punchesOf(mk, pid) || {};
  const jmNum = +mk.split('-')[1];
  const rows = Object.keys(rec).sort().map(dd => {
    const day = rec[dd];
    const iss = dayIssues(day).filter(x => x.type !== 'empty');
    const pairsTxt = (day.pairs || []).map(pr => `${pr.i || '؟'} ← ${pr.o || 'ناقص'}`).join(' ، ');
    const leaveTxt = day.lv ? '🌴 مرخصی' + (num(day.lvh) ? ' (' + hrs(day.lvh) + ')' : '') : '';
    const ds = `${mk.split('-')[0]}-${String(jmNum).padStart(2,'0')}-${dd}`;
    return `<tr><td>${parseInt(dd)} ${JMONTHS[jmNum - 1]}</td><td>${jWeekday(ds)}</td>
      <td>${esc(pairsTxt) || leaveTxt || (num(day.dh) ? 'بدون تردد' : '—')}</td><td>${hrs(dayHours(day))}</td>
      <td>${iss.length ? 'ناقص' : (day.lv ? 'مرخصی' : '✔')}</td></tr>`;
  }).join('');
  if (!rows) return '';
  return `<table class="fish mt" style="width:100%">
    <tr><th colspan="5">🗓 ریز روزهای حضور — ${esc(p.name)}</th></tr>
    <tr><th>روز</th><th>هفته</th><th>ترددها</th><th>ساعت</th><th>وضعیت</th></tr>
    ${rows}</table>`;
}

/* باز کردن فیش (از تب فیش یا حقوق) */
let slipPerson = null;
function openPayslip(pid) {
  slipPerson = pid;
  if (curTab !== 'payslips') { goTab('payslips'); }
  renderSlipSheet();
}
function renderSlipSheet() {
  const mk = slipTargetMonth();
  const p = personById(slipPerson); if (!p) return;
  openSheet(`
    <h3>فیش ${esc(p.name)} — ${mkTitle(mk)}</h3>
    ${extraLinesManagerHtml(mk, slipPerson)}
    <div class="scroll mt" style="max-height:50vh;overflow:auto">${payslipHourlyHtml(mk, slipPerson)}</div>
    <div class="mt row">
      <button class="btn block" onclick="pdfSlip('${slipPerson}',true)">📤 PDF</button>
      <button class="btn sec block" onclick="printSlip('${slipPerson}')">🖨 چاپ</button>
    </div>
    <button class="btn block mt ${isPaid(mk, slipPerson) ? 'sec' : ''}" onclick="togglePaid('${mk}','${slipPerson}')">
      ${isPaid(mk, slipPerson) ? '↩ برداشتن علامت پرداخت' : '✅ علامت‌گذاری به‌عنوان پرداخت‌شده'}
    </button>`);
  renderQrs(document.getElementById('sheet'));
}
function slipHtmlWithManager(mk, pid) {
  return `${extraLinesManagerHtml(mk, pid)}<div class="scroll mt" style="max-height:50vh;overflow:auto">${payslipHourlyHtml(mk, pid)}</div>`;
}
function pdfSlip(pid, share) {
  const mk = slipTargetMonth();
  const p = personById(pid);
  const name = `fish-${mk}-${String((p && (p.code || p.name)) || 'x').replace(/[^\w\u0600-\u06FF-]/g, '_')}.pdf`;
  setPrintArea(payslipHourlyHtml(mk, pid) + payslipDaysTableHtml(mk, pid));
  renderQrs(document.getElementById('printArea'));
  makePdfAndShare(name, share);
}
function printSlip(pid) {
  const mk = slipTargetMonth();
  setPrintArea(payslipHourlyHtml(mk, pid) + payslipDaysTableHtml(mk, pid));
  renderQrs(document.getElementById('printArea'));
  doPrint();
}
function allSlipsHtml(mk) {
  return activeStaff().map(p => payslipHourlyHtml(mk, p.id) + '<div style="page-break-after:always;height:10px"></div>').join('');
}
function printAllSlips() { setPrintArea(allSlipsHtml(slipTargetMonth())); renderQrs(document.getElementById('printArea')); doPrint(); }
function pdfAllSlips(share) {
  const mk = slipTargetMonth();
  setPrintArea(allSlipsHtml(mk));
  renderQrs(document.getElementById('printArea'));
  makePdfAndShare(`fish-all-${mk}.pdf`, share);
}


/* ---------- report / csv / backup ---------- */
function printPayroll() {
  const m = payrollMonth;
  const rows = payrollRows(m);
  const T = k => rows.reduce((s, r) => s + r[k], 0);
  document.getElementById('printArea').innerHTML = `
    <h2 style="text-align:center;margin:0">گزارش حقوق ${mkTitle(m)}</h2>
    <div style="text-align:center">${esc(state.org)} · تاریخ چاپ: ${todayStr()}</div>
    <table><tr><th>کد</th><th>نام</th><th>ساعت</th><th>نرخ</th><th>پایه</th><th>اضافه‌کاری</th><th>پاداش</th><th>کسر نسیه</th><th>خالص</th></tr>
    ${rows.map(r => `<tr><td>${esc(r.p.code)}</td><td>${esc(r.p.name)}</td><td>${hrs(r.h)}</td><td>${money(num(r.p.rate))}</td>
      <td>${money(r.base)}</td><td>${money(r.ex)}</td><td>${money(r.bo)}</td><td>${money(r.ne)}</td><td>${money(r.net)}</td></tr>`).join('')}
    <tr><th colspan="3">جمع</th><td>${money(T('base'))}</td><td>${money(T('ex'))}</td><td>${money(T('bo'))}</td><td>${money(T('ne'))}</td><td>${money(T('net'))}</td></tr>
    </table>
    <div style="margin-top:10pt;font-size:9pt">برنامه حضور غیاب — طراح: عباس صدیق</div>`;
  if (window.Aramis && Aramis.printPage) Aramis.printPage(); else window.print();
}
function exportCSV() {
  const m = payrollMonth;
  const rows = payrollRows(m);
  const q = s => '"' + String(s).replace(/"/g, '""') + '"';
  const lines = [['کد','نام','ساعت کل','اضافه‌کاری(ساعت)','نرخ ساعتی','پایه','مبلغ اضافه‌کاری','پاداش','کسر نسیه','خالص'].map(q).join(',')];
  for (const r of rows) lines.push([r.p.code, r.p.name, r.h, r.x, num(r.p.rate), Math.round(r.base), Math.round(r.ex), Math.round(r.bo), Math.round(r.ne), Math.round(r.net)].join(','));
  const sum = k => Math.round(rows.reduce((s, r) => s + r[k], 0));
  lines.push(['جمع', '', sum('h'), sum('x'), '', sum('base'), sum('ex'), sum('bo'), sum('ne'), sum('net')].join(','));
  const csv = '\uFEFF' + lines.join('\n');
  const name = `payroll-${m}.csv`;
  if (window.Aramis && Aramis.saveFile) toast(Aramis.saveFile(name, 'text/csv', b64of(csv)));
  else {
    const a = document.createElement('a');
    a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
    a.download = name; a.click();
  }
}
/* ---------- v1.2: چاپ و PDF لیست ماهانه و هر فرد ---------- */
function monthListPrintHtml(mk) {
  const rows = activeStaff().map(p => ({ p, t: monthPunchTotals(mk, p.id), eff: effHours(mk, p.id) }));
  const totH = rows.reduce((s, r) => s + r.eff, 0);
  const totDays = rows.reduce((s, r) => s + r.t.days, 0);
  const totInc = rows.reduce((s, r) => s + r.t.incomplete, 0);
  return `
  <div class="ptitle">لیست کارکرد ماهانهٔ ${mkTitle(mk)}</div>
  <div class="psub">${esc(state.org)} — تاریخ چاپ: ${todayStr()}</div>
  <table>
    <tr><th>کد</th><th>نام</th><th>روزهای حضور</th><th>رفت‌وبرگشت</th><th>روزهای ناقص</th><th>جمع ساعت کاری</th></tr>
    ${rows.map(r => `<tr><td>${esc(r.p.code)}</td><td>${esc(r.p.name)}</td><td>${money(r.t.days)}</td><td>${money(r.t.trips)}</td>
      <td>${r.t.incomplete ? money(r.t.incomplete) : '—'}</td><td>${hrs(r.eff)}</td></tr>`).join('')}
    <tr><th colspan="2">جمع کل</th><td>${money(totDays)}</td><td></td><td>${money(totInc)}</td><th>${hrs(totH)}</th></tr>
  </table>
  <div class="pfoot">برنامه حضور غیاب — طراح: عباس صدیق</div>`;
}
function personPrintHtml(mk, pid) {
  const p = personById(pid);
  const rec = punchesOf(mk, pid) || {};
  const [jy, jm] = mk.split('-').map(Number);
  const T = monthPunchTotals(mk, pid);
  const hr = hoursRec(mk, pid);
  const rowsHtml = Object.keys(rec).sort().map(dd => {
    const d = parseInt(dd);
    const day = rec[dd];
    const iss = dayIssues(day).filter(x => x.type !== 'empty');
    const pairsTxt = (day.pairs || []).map(pr => `${pr.i || '؟'} ← ${pr.o || 'ناقص'}`).join(' ، ');
    const dhTxt = num(day.dh) ? ` (+${hrs(num(day.dh))} بدون تردد)` : '';
    const dateStr = `${jy}-${String(jm).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    return `<tr><td>${d} ${JMONTHS[jm - 1]}</td><td>${jWeekday(dateStr)}</td>
      <td>${esc(pairsTxt) || (num(day.dh) ? 'بدون تردد' : '—')}${dhTxt}</td>
      <td>${hrs(dayHours(day))}</td><td>${iss.length ? 'ناقص' : '✔'}</td></tr>`;
  }).join('');
  return `
  <div class="ptitle">کارکرد ${esc(p.name)} — ${mkTitle(mk)}</div>
  <div class="psub">${esc(state.org)} · کد پرسنلی: ${esc(p.code)} · تاریخ چاپ: ${todayStr()}</div>
  <table>
    <tr><th>روز</th><th>هفته</th><th>رفت‌وبرگشت‌ها (ورود ← خروج)</th><th>ساعت روز</th><th>وضعیت</th></tr>
    ${rowsHtml || '<tr><td colspan="5" style="text-align:center">بدون تردد ثبت‌شده</td></tr>'}
    <tr><th colspan="3">جمع ساعت کاری ماه</th><th>${hrs(T.total)}</th><th>${T.incomplete ? money(T.incomplete) + ' روز ناقص' : 'کامل ✔'}</th></tr>
  </table>
  <div class="pfoot">برنامه حضور غیاب — طراح: عباس صدیق</div>`;
}
function setPrintArea(html) { document.getElementById('printArea').innerHTML = html; }
function doPrint() { if (window.Aramis && Aramis.printPage) Aramis.printPage(); else window.print(); }
function makePdfAndShare(name, share) {
  if (!window.Aramis || !Aramis.makePdf) { toast('در اپ اندروید: PDF ساخته و ارسال می‌شود؛ اینجا چاپ باز می‌شود'); doPrint(); return; }
  document.body.classList.add('pdfmode');
  let res;
  try { res = Aramis.makePdf(name); } catch (e) { res = 'ERR:' + e.message; }
  document.body.classList.remove('pdfmode');
  res = String(res || '');
  if (res.startsWith('ERR')) { toast('خطای ساخت PDF: ' + res); return; }
  if (share && window.Aramis.shareFile) { Aramis.shareFile(res, 'application/pdf'); }
  else if (window.Aramis.exportToDownloads) toast(Aramis.exportToDownloads(res, name));
}
function printMonthList() { setPrintArea(monthListPrintHtml(hoursMonth)); doPrint(); }
function pdfMonthList(share) { const name = `hours-${hoursMonth}.pdf`; setPrintArea(monthListPrintHtml(hoursMonth)); makePdfAndShare(name, share); }
function printPersonMonth() { if (!personPid) return; setPrintArea(personPrintHtml(hoursMonth, personPid)); doPrint(); }
function pdfPersonMonth(share) {
  if (!personPid) return;
  const p = personById(personPid);
  const name = `aramis-${hoursMonth}-${String(p.code || p.name).replace(/[^\w\u0600-\u06FF-]/g, '_')}.pdf`;
  setPrintArea(personPrintHtml(hoursMonth, personPid));
  makePdfAndShare(name, share);
}

function backupNow() {
  const name = `backup-${todayStr()}.json`;
  const js = JSON.stringify(state, null, 1);
  if (window.Aramis && Aramis.saveFile) toast(Aramis.saveFile(name, 'application/json', b64of(js)));
  else { const a = document.createElement('a'); a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(js); a.download = name; a.click(); }
}
function pickBackup() { window.__fileTarget = 'backup'; document.getElementById('fileInput').click(); }
function restoreBackupB64(b64) {
  try {
    const obj = JSON.parse(decodeURIComponent(escape(atob(b64))));
    if (!obj.personnel || !Array.isArray(obj.personnel)) throw new Error('ساختار فایل معتبر نیست');
    state = Object.assign(blank(), obj); save(); render(); toast('بازیابی پشتیبان انجام شد ✔');
  } catch (e) { toast('فایل پشتیبان نامعتبر: ' + e.message); }
}

/* ---------- settings + updater ---------- */
function openSettings() {
  openSheet(`
    <h3>تنظیمات</h3>
    <label class="fl">نام سازمان (در گزارش‌ها)</label><input id="sOrg" value="${esc(state.org)}">
    <label class="fl">نرخ ساعتی پیش‌فرض پرسنل جدید (تومان)</label><input id="sRate" inputmode="numeric" value="${faDig(String(state.defaultRate))}">
    <div class="sline mt"><span class="muted">کسر نسیه در محاسبه حقوق</span>
      <button class="toggle ${state.includeNesie ? 'on' : ''}" onclick="state.includeNesie=!state.includeNesie;save();openSettings()"></button></div>
    <div class="mt row">
      <button class="btn block" onclick="state.org=document.getElementById('sOrg').value||state.org;state.defaultRate=num(document.getElementById('sRate').value);save();closeModal();toast('ذخیره شد ✔')">ذخیره</button>
    </div>
    <h3 class="mt">پشتیبان‌گیری</h3>
    <div class="row">
      <button class="btn sec block" onclick="backupNow()">💾 خروجی فایل</button>
      <button class="btn sec block" onclick="pickBackup()">♻️ بازیابی</button>
    </div>
    <h3 class="mt">درباره</h3>
    <div class="sline"><span>برنامه حضور غیاب</span><span>نسخه ${APP_VERSION}</span></div>
    <div class="sline"><span>طراح</span><b>عباس صدیق</b></div>
    <div class="mt"><button class="btn sec block" onclick="checkUpdate(false)">🔄 بررسی به‌روزرسانی</button></div>`);
}
const UPDATE_MANIFEST = 'https://arani2020-lgtm.github.io/aramis-attendance/update.json';
async function fetchUpdateManifest() {
  // ۱) Pages (در ایران بدون فیلتر) ۲) api.github.com (پشتیبان)
  const sources = [
    () => (window.Aramis && Aramis.httpGet) ? Aramis.httpGet(UPDATE_MANIFEST + '?t=' + Date.now())
                                            : fetch(UPDATE_MANIFEST + '?t=' + Date.now()).then(r => r.text()),
    () => (window.Aramis && Aramis.httpGet) ? Aramis.httpGet(`https://api.github.com/repos/${REPO}/releases/latest`)
                                            : fetch(`https://api.github.com/repos/${REPO}/releases/latest`).then(r => r.text())
  ];
  for (const get of sources) {
    try {
      const body = await (get() instanceof Promise ? get() : Promise.resolve(get()));
      const j = JSON.parse(body);
      if (j && j.version) return j;   // فرمت update.json
      if (j && j.tag_name) return { version: String(j.tag_name).replace(/^v/, ''), url: (j.assets || []).find(a => String(a.name).toLowerCase().endsWith('.apk'))?.browser_download_url, notes: String(j.body || '') };
    } catch (e) { /* منبع بعدی */ }
  }
  throw new Error('هیچ منبعی در دسترس نبود');
}
async function checkUpdate(manual) {
  const btn = document.getElementById('btnUpdate');
  if (btn) { btn.classList.add('busy'); btn.textContent = '⏳ در حال بررسی'; }
  try {
    const j = await fetchUpdateManifest();
    const ver = String(j.version);
    if (cmpVer(ver, APP_VERSION) > 0) {
      const asset = { browser_download_url: j.url };
      // --- v2.2: نوتیف سیستم با دکمه تأیید → دانلود و نصب خودکار ---
      if (asset && asset.browser_download_url) {
        // ذخیرهٔ وضعیت آپدیت در دسترس — بنر درون‌برنامه‌ای تا زمان نصب باقی می‌ماند
        try {
          state.updateAvail = { ver, url: asset.browser_download_url, notes: String(j.notes || ''), seen: todayStr() };
          save();
        } catch (e) {}
        if (window.Aramis && Aramis.notifyUpdate) {
          Aramis.notifyUpdate(ver, asset.browser_download_url, 'به‌روزرسانی جدید — نسخهٔ ' + ver,
            esc(String(j.notes || '')).slice(0, 300) || 'با لمس، دانلود و نصب خودکار انجام می‌شود.');
          toast('🔄 نسخهٔ جدید ' + ver + ' منتشر شده — از بنر بالای داشبورد یا نوتیف نصب کن');
        } else {
          openSheet(`
            <h3>🔄 به‌روزرسانی ${esc(ver)}</h3>
            <div class="muted" style="white-space:pre-wrap">${esc(String(j.notes || 'نسخهٔ جدید منتشر شده.'))}</div>
            <div class="mt"><a href="${asset.browser_download_url}" style="color:var(--acc2);word-break:break-all">دانلود نسخهٔ جدید</a></div>
            <div class="mt"><button class="btn block" onclick="closeModal()">بستن</button></div>`);
        }
        return;
      }
      if (asset && window.Aramis && Aramis.downloadAndInstall) {
        openSheet(`
          <h3>🔄 به‌روزرسانی ${esc(ver)}</h3>
          <div class="muted" style="white-space:pre-wrap;max-height:40vh;overflow:auto">${esc(String(j.notes || 'نسخهٔ جدید منتشر شده.')).slice(0, 500)}</div>
          <div class="ok-note mt">دانلود خودکار حدود ۳ مگابایت؛ بعد از دانلود، صفحهٔ نصب اندروید باز می‌شود.</div>
          <div class="mt row">
            <button class="btn block" onclick="closeModal(); Aramis.downloadAndInstall('${asset.browser_download_url}', '${esc(ver)}')">⬇ دانلود و نصب</button>
            <button class="btn sec block" onclick="closeModal()">بعداً</button>
          </div>`);
      } else {
        openSheet(`
          <h3>🔄 نسخهٔ ${esc(ver)} منتشر شده</h3>
          <div class="muted">این نسخهٔ نصب‌شده دانلود خودکار ندارد. لینک دانلود:</div>
          <div class="mt"><a href="${asset ? asset.browser_download_url : j.html_url}" style="color:var(--acc2);word-break:break-all">${asset ? asset.browser_download_url : j.html_url}</a></div>
          <div class="mt"><button class="btn block" onclick="closeModal()">بستن</button></div>`);
      }
    } else if (!manual) { /* silent: same version */ }
    else { toast('آخرین نسخه نصب است ✔'); }
  } catch (e) {
    if (manual) toast('بررسی ناموفق: ' + e.message);
  } finally {
    if (btn) { btn.classList.remove('busy'); btn.textContent = '🔄 بروزرسانی'; }
  }
}

/* ---------- modal / file input / boot ---------- */
function openSheet(html) { document.getElementById('sheet').innerHTML = html; document.getElementById('modal').classList.add('open'); }
function closeModal() { document.getElementById('modal').classList.remove('open'); }
function toast(m) {
  if (window.Aramis && Aramis.toast) return Aramis.toast(m);
  const t = document.getElementById('toastBox') || (() => {
    const d = document.createElement('div'); d.id = 'toastBox';
    d.style.cssText = 'position:fixed;bottom:4.6rem;left:50%;transform:translateX(-50%);background:#2A2447;color:#fff;padding:.55rem 1rem;border-radius:999px;font-size:.8rem;z-index:99;opacity:0;transition:.25s;pointer-events:none;white-space:nowrap';
    document.body.appendChild(d); return d;
  })();
  t.textContent = m; t.style.opacity = 1;
  clearTimeout(t.__h); t.__h = setTimeout(() => t.style.opacity = 0, 2200);
}
window.addEventListener('pagehide', () => autoBackup());
window.addEventListener('beforeunload', () => autoBackup());
window.addEventListener('load', () => {
  document.querySelectorAll('nav button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('nav button').forEach(x => x.classList.remove('on'));
    b.classList.add('on'); curTab = b.dataset.t; render();
  }));
  document.getElementById('fileInput').addEventListener('change', function () {
    const f = this.files[0]; this.value = '';
    if (!f) return;
    const rd = new FileReader();
    rd.onload = () => {
      const bytes = new Uint8Array(rd.result);
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      window.__onFilePicked(f.name, btoa(bin));
    };
    rd.readAsArrayBuffer(f);
  });
  const ver = (window.Aramis && Aramis.getVersion) ? Aramis.getVersion() : null;
  const vStr = ver ? ver.split('|')[0] : APP_VERSION;
  document.getElementById('vLabel').textContent = 'v' + vStr;
  // اگر آپدیت نصب شده بود (نسخهٔ پل = نسخهٔ بنر)، بنر پاک شود
  try {
    if (state.updateAvail && cmpVer(vStr, state.updateAvail.ver) >= 0) { delete state.updateAvail; save(); }
  } catch (e) {}
  render();
  setTimeout(() => checkUpdate(false), 6000);
  setInterval(() => checkUpdate(false), 4 * 60 * 60 * 1000);
  // اگر قبلاً آپدیت پیدا شده و هنوز نصب نشده، دوباره نوتیف بده
  setTimeout(() => {
    try {
      const u = state.updateAvail;
      if (u && cmpVer(u.ver, APP_VERSION) > 0 && window.Aramis && Aramis.notifyUpdate)
        Aramis.notifyUpdate(u.ver, u.url, 'یادآوری به‌روزرسانی — نسخهٔ ' + u.ver, u.notes || 'دانلود و نصب خودکار');
    } catch (e) {}
  }, 15000);
});
if (typeof window !== 'undefined' && !window.Aramis) window.__inBrowser = true;
