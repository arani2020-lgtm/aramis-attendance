'use strict';
/* حضور غیاب آرامیس — طراح: عباس صدیق */
const REPO = 'arani2020-lgtm/aramis-attendance';
const APP_VERSION = '1.0.0';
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
  if (s.includes(':')) { const [h, m] = s.split(':'); return num(h) + num(m || 0) / 60; }
  return num(s);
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
function jWeekday(dateStr) { const [jy, jm, jd] = dateStr.split('-').map(Number); const [gy, gm, gd] = j2g(jy, jm, jd); const w = new Date(gy, gm - 1, gd).getDay(); return JWEEK[(w + 1) % 7]; }
function mkOfDate(dateStr) { const p = faDig(dateStr).trim().split(/[-\/]/); return `${p[0]}-${String(parseInt(p[1])).padStart(2,'0')}`; }

/* ---------- state ---------- */
let state = load();
function blank() {
  return { org: 'آرامیس', defaultRate: 0, includeNesie: true, versionData: 1,
    personnel: [], hours: {}, bonuses: {}, invoices: [], exclusions: {} };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(LS_KEY)); return s ? Object.assign(blank(), s) : blank(); }
  catch (e) { return blank(); }
}
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) { toast('خطا در ذخیره‌سازی: ' + e.message); } }
const personById = id => state.personnel.find(p => p.id === id);
const personByCode = code => state.personnel.find(p => String(p.code) === String(code));
const activeStaff = () => state.personnel.filter(p => p.active !== false);

/* ---------- hours / payroll math ---------- */
function hoursRec(m, pid) { return (state.hours[m] && state.hours[m][pid]) || {}; }
function effHours(m, pid) { const h = hoursRec(m, pid); const man = num(h.manual); return man > 0 ? man : (num(h.excel) || 0); }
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
    const base = h * num(p.rate), ex = x * num(p.rate);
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
  ({ dash: renderDash, staff: renderStaff, hours: renderHours, nesie: renderNesie, payroll: renderPayroll }[curTab] || renderDash)(v);
}

/* ---------- dashboard ---------- */
function renderDash(v) {
  const m = curMonth();
  const rows = payrollRows(m);
  const totH = rows.reduce((s, r) => s + r.h, 0);
  const totNet = rows.reduce((s, r) => s + r.net, 0);
  const totNe = rows.reduce((s, r) => s + r.ne, 0);
  const openIns = state.invoices.reduce((s, inv) => s + (inv.installments || []).filter(i => !i.paid).length, 0);
  const t = todayStr();
  v.innerHTML = `
  <div class="card">
    <h3>${mkTitle(m)} <span class="pill acc">ماه جاری</span></h3>
    <div class="stats">
      <div class="stat"><div class="l">پرسنل فعال</div><div class="v">${money(activeStaff().length)} <span style="font-size:.7rem;color:var(--mut)">نفر</span></div></div>
      <div class="stat"><div class="l">مجموع ساعت ثبت‌شده</div><div class="v">${hrs(totH)} <span style="font-size:.7rem;color:var(--mut)">ساعت</span></div></div>
      <div class="stat"><div class="l">کسر نسیه این ماه</div><div class="v num">${money(totNe)} ت</div></div>
      <div class="stat"><div class="l">خالص پرداختی</div><div class="v num" style="color:var(--ok)">${money(totNet)} ت</div></div>
      <div class="stat wide"><div class="l">امروز</div><div class="v" style="font-size:1rem">${t} · ${jWeekday(t)}</div></div>
    </div>
  </div>
  <div class="card">
    <h3>اقدامات سریع</h3>
    <div class="row">
      <button class="btn block" onclick="goTab('hours')">📥 واردکردن اکسل ساعت‌ها</button>
      <button class="btn sec block" onclick="goTab('payroll')">💰 حقوق ماه</button>
    </div>
  </div>
  <div class="card">
    <h3>نسیه‌های در جریان</h3>
    ${openIns ? `<div class="sline"><span>${money(openIns)} قسط پرداخت‌نشده</span><button class="btn sm sec" onclick="goTab('nesie')">مشاهده</button></div>`
      : `<div class="empty">قسط پرداخت‌نشده‌ای وجود ندارد ✔</div>`}
  </div>
  ${activeStaff().length === 0 ? `<div class="card"><div class="empty">هنوز پرسنلی ثبت نشده است.<br>از تب «پرسنل» اضافه کن یا مستقیم فایل اکسل ساعت‌ها را وارد کن — پرسنل خودکار ساخته می‌شوند.</div></div>` : ''}`;
}
function goTab(t) {
  document.querySelectorAll('nav button').forEach(x => x.classList.toggle('on', x.dataset.t === t));
  curTab = t; render();
}

/* ---------- staff ---------- */
function renderStaff(v) {
  v.innerHTML = `
  <div class="card">
    <h3>افزودن پرسنل</h3>
    <div class="frow">
      <div><label class="fl">کد پرسنلی</label><input id="stCode" inputmode="numeric" placeholder="1"></div>
      <div><label class="fl">نام</label><input id="stName" placeholder="مثلاً Ab!Sedigh"></div>
      <div><label class="fl">نرخ ساعتی (تومان)</label><input id="stRate" inputmode="numeric" placeholder="۱۰۰٬۰۰۰"></div>
    </div>
    <div class="mt"><button class="btn block" onclick="addStaff()">➕ افزودن</button></div>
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
  const code = faDig(document.getElementById('stCode').value.trim());
  const name = document.getElementById('stName').value.trim();
  const rate = num(document.getElementById('stRate').value);
  if (!code || !name) return toast('کد و نام را وارد کن');
  if (personByCode(code)) return toast('این کد پرسنلی قبلاً ثبت شده');
  state.personnel.push({ id: uid(), code, name, rate, active: true });
  save(); render(); toast('افزوده شد ✔');
}
function editStaff(id) {
  const p = personById(id); if (!p) return;
  openSheet(`
    <h3>ویرایش پرسنل</h3>
    <label class="fl">نام</label><input id="eName" value="${esc(p.name)}">
    <label class="fl">نرخ ساعتی (تومان)</label><input id="eRate" value="${faDig(String(p.rate))}" inputmode="numeric">
    <label class="fl">کد پرسنلی</label><input id="eCode" value="${esc(p.code)}">
    <div class="mt row">
      <button class="btn block" onclick="saveStaff('${id}')">ذخیره</button>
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
  save(); closeModal(); render(); toast('ذخیره شد ✔');
}
function toggleStaff(id) { const p = personById(id); p.active = p.active === false; save(); closeModal(); render(); }
function delStaff(id) {
  const p = personById(id); if (!p) return;
  if (!confirm(`حذف «${p.name}»؟ سوابق ساعت‌ها و نسیه او در آرشیو می‌ماند ولی از لیست‌ها حذف می‌شود.`)) return;
  state.personnel = state.personnel.filter(x => x.id !== id);
  save(); render(); toast('حذف شد');
}

/* ---------- hours (excel + manual) ---------- */
function renderHours(v) {
  const m = hoursMonth;
  const rows = activeStaff();
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="hmShift(-1)">‹</button>
      <span>${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="hmShift(1)">›</button>
    </h3>
    <div class="mt"><button class="btn block" onclick="pickExcel()">📥 انتخاب فایل اکسل گزارش تردد</button>
    <div class="muted mt" style="text-align:center">فرمت استاندارد (شیت Att. Stat. با ستون‌های کد / نام / ساعت کاری)</div></div>
  </div>
  <div class="card">
    <h3>ثبت دستی ساعت ماه کامل <span class="pill">${money(rows.length)} نفر فعال</span></h3>
    ${rows.length === 0 ? `<div class="empty">اول از تب پرسنل اضافه کن یا اکسل را وارد کن.</div>` :
    `<div class="scroll"><table>
      <tr><th>نام</th><th>ساعت کل ماه</th><th>اضافه‌کاری</th><th>از اکسل</th></tr>
      ${rows.map(p => {
        const r = hoursRec(m, p.id);
        return `<tr>
          <td>${esc(p.name)}</td>
          <td><input inputmode="decimal" style="width:5.2rem" value="${faDig(String(r.manual ?? ''))}" onchange="setManual('${p.id}','manual',this.value)" placeholder="دستی"></td>
          <td><input inputmode="decimal" style="width:4.6rem" value="${faDig(String(r.extra ?? ''))}" onchange="setManual('${p.id}','extra',this.value)" placeholder="0"></td>
          <td>${r.excel ? `<span class="num">${hrs(num(r.excel))}</span>` : '<span class="muted">—</span>'}</td>
        </tr>`;
      }).join('')}</table></div>
    <div class="muted mt">اگر «ساعت کل ماه» دستی پر شود، مقدار اکسل برای محاسبه نادیده گرفته می‌شود.</div>`}
  </div>`;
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
  if (window.__inBrowser) { document.getElementById('fileInput').click(); return; }
  window.__fileTarget = 'excel';
  document.getElementById('fileInput').click();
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
  if (!rec.rows.length) return toast('هیچ ردیف پرسنلی با ستون‌های کد/نام/ساعت کاری پیدا نشد — شیت «Att. Stat.» را چک کن');
  showImportPreview(rec);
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
let pendingImport = null;
function showImportPreview(rec) {
  pendingImport = rec;
  const body = rec.rows.map(r => {
    const known = personByCode(r.code);
    return `<tr><td>${esc(r.code)}</td><td>${esc(r.name)}</td><td class="num">${hrs(r.hours)}</td><td class="num">${r.extra ? hrs(r.extra) : '—'}</td>
      <td>${known ? '<span class="pill ok">' + esc(known.name) + '</span>' : '<span class="pill acc">جدید</span>'}</td></tr>`;
  }).join('');
  const news = rec.rows.filter(r => !personByCode(r.code)).length;
  openSheet(`
    <h3>پیش‌نمایش import — شیت ${esc(rec.sheet || '?')} <span class="pill">${money(rec.rows.length)} نفر</span></h3>
    <label class="fl">ماه محاسبه (شمسی)</label>
    <input id="impMonth" value="${rec.mk}" inputmode="numeric" placeholder="1405-08">
    ${news ? `<div class="muted mt">${money(news)} نفر جدید خودکار با نرخ پیش‌فرض ${money(state.defaultRate)} تومان ساخته می‌شوند.</div>` : ''}
    <div class="scroll mt"><table><tr><th>کد</th><th>نام در اکسل</th><th>ساعت کاری</th><th>اضافه‌کاری</th><th>وضعیت</th></tr>${body}</table></div>
    <div class="mt row">
      <button class="btn block" onclick="applyImport()">✔ ثبت ساعت‌ها</button>
      <button class="btn sec block" onclick="closeModal()">انصراف</button>
    </div>`);
}
function applyImport() {
  if (!pendingImport) return;
  const mkRaw = faDig(document.getElementById('impMonth').value.trim());
  const mk = /^\d{4}-\d{1,2}$/.test(mkRaw) ? `${mkRaw.split('-')[0]}-${String(parseInt(mkRaw.split('-')[1])).padStart(2,'0')}` : pendingImport.mk;
  if (!state.hours[mk]) state.hours[mk] = {};
  let created = 0;
  for (const r of pendingImport.rows) {
    let p = personByCode(r.code);
    if (!p) {
      p = { id: uid(), code: r.code, name: r.name || ('پرسنل ' + r.code), rate: num(state.defaultRate), active: true };
      state.personnel.push(p); created++;
    } else if (r.name && r.name !== p.name) { p.name = r.name; }
    state.hours[mk][p.id] = Object.assign(state.hours[mk][p.id] || {}, { excel: r.hours, extra: r.extra || 0 });
  }
  hoursMonth = mk; pendingImport = null; save(); closeModal(); goTab('hours');
  toast(`ثبت شد ✔ ${created ? money(created) + ' نفر جدید ساخته شد' : ''}`);
}

/* ---------- nesie ---------- */
function renderNesie(v) {
  const persons = state.personnel;
  const chips = `<div class="chips">
    <button class="chip ${nesieFilter === 'all' ? 'on' : ''}" onclick="nesieFilter='all';render()">همه</button>
    ${persons.map(p => `<button class="chip ${nesieFilter === p.id ? 'on' : ''}" onclick="nesieFilter='${p.id}';render()">${esc(p.name)}</button>`).join('')}
  </div>`;
  const invs = state.invoices.filter(i => nesieFilter === 'all' || i.pid === nesieFilter);
  v.innerHTML = `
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
    <tr><th>نام</th><th>ساعت</th><th>نرخ</th><th>پایه</th><th>اضافه‌کاری</th><th>پاداش</th><th>کسر نسیه</th><th>خالص</th></tr>
    ${rows.map(r => `
      <tr>
        <td>${esc(r.p.name)}</td>
        <td><input inputmode="decimal" style="width:4.4rem" value="${r.h ? faDig(String(r.h)) : ''}" placeholder="0" onchange="setHours('${m}','${r.p.id}',this.value)"></td>
        <td><input inputmode="numeric" style="width:5.4rem" value="${faDig(String(r.p.rate))}" onchange="setRate('${r.p.id}',this.value)"></td>
        <td class="num">${money(r.base)}</td>
        <td class="num">${r.ex ? money(r.ex) : '—'}</td>
        <td>${r.bo ? `<span class="num">${money(r.bo)}</span> ` : ''}<button class="btn sm sec" onclick="addBonus('${m}','${r.p.id}')">＋</button></td>
        <td>${state.includeNesie ? `<label style="display:flex;align-items:center;gap:.3rem"><input type="checkbox" ${r.ne ? 'checked' : ''} onchange="toggleExcl('${m}','${r.p.id}',this.checked)" style="width:auto"> ${r.ne ? '<span class="num">' + money(r.ne) + '</span>' : '—'}</label>` : '<span class="muted">غیرفعال</span>'}</td>
        <td class="num" style="color:var(--ok);font-weight:800">${money(r.net)}</td>
      </tr>`).join('')}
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
    <div style="margin-top:10pt;font-size:9pt">حضور غیاب آرامیس — طراح: عباس صدیق</div>`;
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
function backupNow() {
  const name = `aramis-backup-${todayStr()}.json`;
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
    <div class="sline"><span>حضور غیاب آرامیس</span><span>نسخه ${APP_VERSION}</span></div>
    <div class="sline"><span>طراح</span><b>عباس صدیق</b></div>
    <div class="mt"><button class="btn sec block" onclick="checkUpdate(false)">🔄 بررسی به‌روزرسانی</button></div>`);
}
async function checkUpdate(manual) {
  const btn = document.getElementById('btnUpdate');
  if (btn) { btn.classList.add('busy'); btn.textContent = '⏳ در حال بررسی'; }
  try {
    const url = `https://api.github.com/repos/${REPO}/releases/latest`;
    const body = (window.Aramis && Aramis.httpGet) ? Aramis.httpGet(url)
      : await (await fetch(url)).text();
    const j = JSON.parse(body);
    if (!j.tag_name) throw new Error(j.message || 'بدون نسخه');
    const ver = String(j.tag_name).replace(/^aramis-?v?/i, '');
    if (cmpVer(ver, APP_VERSION) > 0) {
      const asset = (j.assets || []).find(a => String(a.name).toLowerCase().endsWith('.apk'));
      if (asset && window.Aramis && Aramis.downloadAndInstall) {
        if (confirm(`نسخهٔ جدید ${ver} منتشر شده.\n${String(j.body || '').slice(0, 300)}\n\nدانلود و نصب کنم؟`)) {
          Aramis.downloadAndInstall(asset.browser_download_url, ver);
        }
      } else {
        alert(`نسخهٔ ${ver} موجود است — از صفحهٔ Release گیت‌هاب دانلود کن:\n${asset ? asset.browser_download_url : j.html_url}`);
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
function toast(m) { if (window.Aramis && Aramis.toast) Aramis.toast(m); else console.log('[toast]', m); }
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
  render();
  setTimeout(() => checkUpdate(false), 6000);
});
if (typeof window !== 'undefined' && !window.Aramis) window.__inBrowser = true;
