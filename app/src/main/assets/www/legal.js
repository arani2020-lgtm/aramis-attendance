/* ================= حقوق و دستمزد قانون کار + لیست بیمه (v3.0) ================= */

/* ---------- تنظیمات قانونی (در کارت «قوانین» تب حقوق) ---------- */
function legalDefaults() {
  return { taxExempt: 24000000, taxCap1: 72000000, taxRate1: 10, taxRate2: 15, insWorker: 7, insEmployer: 20, insUnemp: 3 };
}
function legalVal(k) { return num(state[k]) || legalDefaults()[k]; }

function help(el) { toast(el.getAttribute('data-h')); }
const H = t => `<i class="helpic" data-h="${t}" onclick="help(this)">ⓘ</i>`;

/* ---------- مالیات حقوق (پله‌ای) ---------- */
function legalTax(x) {
  const ex = legalVal('taxExempt');
  if (x <= ex) return 0;
  const cap = legalVal('taxCap1');
  const r1 = legalVal('taxRate1') / 100, r2 = legalVal('taxRate2') / 100;
  const b1 = Math.min(x - ex, Math.max(0, cap - ex));
  return Math.round(b1 * r1 + Math.max(0, x - cap) * r2);
}

/* ---------- محاسبه حقوق قانون کار برای یک نفر ---------- */
function legalCalc(mk, pid) {
  const p = personById(pid); if (!p) return null;
  const hr = hoursRec(mk, pid);
  const T = monthPunchTotals(mk, pid);
  const days = num(hr.legalDays) > 0 ? num(hr.legalDays) : Math.max(T.days, 0);
  const extraH = num(hr.extra) || 0;
  const monthly = num(p.baseSalary);
  const daily = monthly / 30;              // روزمزد
  const hourly = monthly / 220;            // نرخ ساعتی عادی (۷٫۳۳ ساعت/روز × ۳۰)
  const base = Math.round(daily * days);
  const extra = Math.round(extraH * hourly * 1.4);   // اضافه‌کاری ۴۰٪
  const housing = num(p.housingAid), food = num(p.foodAid);
  const childAll = Math.round(monthly * 0.03 * Math.min(num(p.children) || 0, 2));
  const eidti = num(p.eidtiMah);
  const bonusList = (state.bonuses[mk] || []).filter(b => b.pid === pid);
  const bonusSum = bonusList.reduce((x, b) => x + num(b.amount), 0);
  // ذخیرهٔ سنوات: یک ماه حقوق در پایان هر سال سرویس → ماهانه = حقوق ماهانه ÷ ۱۲
  const sevrance = (p.paySeverance === true || p.paySeverance === 'yes') ? Math.round(monthly / 12) : 0;

  // ردیف‌های دستی فیش
  const xl = ((state.extraLines[mk] || {})[pid]) || [];
  const creManual = xl.filter(x => x.dir === 'cre').reduce((s, x) => s + num(x.amount), 0);
  const debManual = xl.filter(x => x.dir === 'deb').reduce((s, x) => s + num(x.amount), 0);

  const insBase = base + extra + bonusSum + sevrance + creManual;   // مشمول بیمه (مسکن/خواروبار/عیدی/اولاد معاف)
  const insW = Math.round(insBase * legalVal('insWorker') / 100);
  const insEmp = Math.round(insBase * (legalVal('insEmployer') + legalVal('insUnemp')) / 100);
  const tax = legalTax(insBase);
  const ne = nesieExcluded(mk, pid) ? 0 : nesieDue(mk, pid);
  let loanRows = [], loans = 0;
  for (const ln of (state.loans || [])) { if (ln.pid !== pid) continue;
    for (const ins of (ln.installments || [])) if (ins.month === mk && !ins.paid) { loanRows.push({ label: ln.kind === 'loan' ? 'قسط وام/مساعده' : 'قسط', amount: num(ins.amount) }); loans += num(ins.amount); }
  }
  const gross = base + extra + housing + food + childAll + eidti + bonusSum + sevrance + creManual;
  const ded = insW + tax + ne + loans + debManual;
  return { p, days, extraH, daily, hourly, monthly, base, extra, housing, food, childAll, eidti, bonusList, bonusSum, sevrance,
           creManual, debManual, insBase, insW, insEmp, tax, ne, loans, loanRows, gross, ded, net: gross - ded };
}

/* ---------- payrollRows: ترکیبی از دو حالت ---------- */
const _payrollRowsOld = payrollRows;
payrollRows = function (m) {
  return activeStaff().map(p => {
    if (p.payMode === 'legal') {
      const L = legalCalc(m, p.id);
      return { p, h: L.days, x: L.extraH, base: L.base, ex: L.extra, bo: L.housing + L.food + L.childAll + L.eidti + L.bonusSum + L.sevrance, ne: L.ne, net: L.net, legal: L };
    }
    return _payrollRowsOld(m).find(x => x.p.id === p.id) || { p, h: 0, x: 0, base: 0, ex: 0, bo: 0, ne: 0, net: 0 };
  });
};

/* ---------- فیش قانون کار ---------- */
function legalVoucherHtml(mk, pid) {
  const p = personById(pid); if (!p) return '';
  const L = legalCalc(mk, pid) || { days: 0 };
  const paid = isPaid(mk, pid);
  const qrData = `SLIP-LEGAL|${p.code}|${mk}|${L.net}`;
  const creRow = (l, v) => `<div class="fv-line cre"><span class="l">${l}</span><span class="v num">${money(v)}</span></div>`;
  const debRow = (l, v) => `<div class="fv-line deb"><span class="l">${l}</span><span class="v num">${money(v)}</span></div>`;
  const infoRow = (l, v) => `<div class="fv-line"><span class="l">${l}</span><span class="v">${v}</span></div>`;
  return `
  <div class="fish-voucher">
    ${paid ? `<div class="fv-paid">✅ پرداخت‌شده — ${esc((state.paidSlips[mk][pid] || {}).date || '')}</div>` : ''}
    <div class="fv-head">
      <div><div class="fv-org">${esc(state.org)}${paid ? ' — ✅ پرداخت‌شده' : ''}</div>
        <div class="t">فیش حقوق <span class="pill acc">قانون کار</span></div>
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
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">⏱ کارکرد ${H('روزهای کارکرد از کارتکس، ساعت اضافه‌کاری از تب کارکرد یا اکسل — نرخ ساعتی = حقوق ماهانه ÷ ۲۲۰')}</div>
      ${infoRow('روزهای کارکرد', money(L.days) + ' روز' + H('از کارتکس یا ثبت دستی در «کارکرد ماه برای حقوق» — حقوق پایه = روزمزد × روز کارکرد؛ روزمزد = حقوق ماهانه ÷ ۳۰'))}
      ${infoRow('حقوق ماهانه پایه', money(L.monthly) + ' تومان')}
      ${infoRow('نرخ ساعتی عادی', money(Math.round(L.hourly)) + H('حقوق ماهانه ÷ ۲۲۰ (۷٫۳۳ ساعت × ۳۰ روز)'))}
      ${L.extraH ? infoRow('ساعت اضافه‌کاری', hrs(L.extraH) + H('مادهٔ ۵۹: اضافه‌کاری = ۴۰٪ اضافه بر نرخ ساعتی عادی')) : ''}
      ${num(p.serviceYears) ? infoRow('سابقهٔ کار', money(num(p.serviceYears)) + ' سال') : ''}
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">📥 بستانکاری‌ها</div>
      ${L.base ? creRow('حقوق پایه (' + money(L.days) + ' روز × ' + money(Math.round(L.daily)) + ')', L.base) : ''}
      ${L.extra ? creRow('اضافه‌کاری (' + hrs(L.extraH) + ' س × ۱٫۴)', L.extra) : ''}
      ${L.housing ? creRow('فوق‌العاده مسکن' + H('مشمول بیمه و مالیات نیست'), L.housing) : ''}
      ${L.food ? creRow('فوق‌العاده خواروبار' + H('مشمول بیمه و مالیات نیست'), L.food) : ''}
      ${L.childAll ? creRow('حق اولاد (' + money(num(p.children)) + ' فرزند × ۳٪)' + H('۳٪ حقوق پایه به‌ازای هر فرزند تا ۲ فرزند — مشمول بیمه نیست'), L.childAll) : ''}
      ${L.eidti ? creRow('عیدی ماهانه' + H('مادهٔ ۷۹ قانون کار: ۲ روز آخرین دستمزد در ماه — مبلغ را از فرم پرسنل وارد کن — مشمول بیمه و مالیات نیست'), L.eidti) : ''}
      ${L.bonusList.map(b => creRow('پاداش: ' + esc(b.note || 'پاداش') + H('پاداش مشمول بیمه و مالیات است'), num(b.amount))).join('')}
      ${L.sevrance ? creRow('ذخیرهٔ سنوات (ماهانه)' + H('مادهٔ ۲۴ و ۲۷: پایان هر سال سرویس = یک ماه آخرین حقوق. ذخیرهٔ ماهانه = حقوق ماهانه ÷ ۱۲ — مشمول بیمه است. فعال‌سازی از فرم پرسنل'), L.sevrance) : ''}
      ${L.creManual ? creRow('سایر بستانکاری (دستی)', L.creManual) : ''}
    </div>
    <div class="fv-sec">
      <div class="fv-sec-t">📤 کسورات</div>
      ${L.insW ? debRow('بیمه تأمین اجتماعی — سهم کارگر (' + legalVal('insWorker') + '٪ از ' + money(L.insBase) + ')' + H('سهم کارگر ۷٪ از حقوق مشمول بیمه (حقوق + اضافه‌کاری). مسکن، خواروبار، عیدی و حق اولاد معاف‌اند'), L.insW) : ''}
      ${L.tax ? debRow('مالیات حقوق (پله‌ای)' + H('معافیت ماهانه و پله‌های نرخ از کارت «قوانین حقوق» در تب حقوق تنظیم می‌شود'), L.tax) : ''}
      ${(state.invoices).filter(inv => inv.pid === pid).length && L.ne ? debRow('نسیه — اقساط ماه', L.ne) : ''}
      ${L.loans ? debRow('اقساط وام/مساعده', L.loans) : ''}
      ${L.debManual ? debRow('سایر بدهکاری (دستی)', L.debManual) : ''}
    </div>
    <div class="fv-line cre" style="border-top:1px dashed var(--line)"><span class="l"><b>جمع بستانکاری</b></span><span class="v num">${money(L.gross)}</span></div>
    <div class="fv-line deb"><span class="l"><b>جمع کسورات</b></span><span class="v num">${money(L.ded)}</span></div>
    <div class="fv-net"><span>خالص پرداختی</span><span class="num">${money(L.net)} تومان</span></div>
    <div class="fv-words">به حروف: ${faWords(L.net)}</div>
    <div class="fv-insline">بیمه کارفرما (بابت لیست بیمه): سهم کارفرما ${legalVal('insEmployer')}٪ + بیکاری ${legalVal('insUnemp')}٪ = ${money(L.insEmp)} تومان</div>
    <div class="fv-sign"><div>امضای کارمند</div><div>امضای کارفرما</div></div>
    <div class="fv-meta">این فیش مطابق قانون کار و تأمین اجتماعی صادر شده · ${esc(p.code)}-${mk}</div>
  </div>`;
}

/* ---------- فیش‌ها: مسیریابی بر اساس نوع ---------- */
function personSlipType(pid) { const p = personById(pid); return (p && p.payMode === 'legal') ? 'legal' : 'hourly'; }
function payslipVoucherHtml(mk, pid, type) {
  const t = type || window.slipTypeOverride || personSlipType(pid);
  return (t === 'legal') ? legalVoucherHtml(mk, pid) : payslipHourlyHtml(mk, pid);
}

/* ---------- شیت فیش با سوییچ نوع فیش ---------- */
const _renderSlipSheetOld = renderSlipSheet;
renderSlipSheet = function () {
  const mk = slipTargetMonth();
  const p = personById(slipPerson); if (!p) return;
  if (!window.slipTypeOverride) window.slipTypeOverride = personSlipType(slipPerson);
  const t = window.slipTypeOverride;
  openSheet(`
    <h3>فیش ${esc(p.name)} — ${mkTitle(mk)}</h3>
    <div class="seg">
      <button class="${t === 'hourly' ? 'on' : ''}" onclick="slipSetType('hourly')">⏱ ساعتی</button>
      <button class="${t === 'legal' ? 'on' : ''}" onclick="slipSetType('legal')">⚖ قانون کار</button>
    </div>
    <div class="muted" style="font-size:.7rem">${t === 'legal' ? 'محاسبه مطابق قانون کار: روزمزد، اضافه‌کاری ۴۰٪، بیمه ۷٪ و مالیات پله‌ای' : 'محاسبه ساعتی: ساعت کارکرد × نرخ ساعتی'}</div>
    ${extraLinesManagerHtml(mk, slipPerson)}
    <div class="scroll mt" style="max-height:50vh;overflow:auto">${payslipVoucherHtml(mk, slipPerson, t)}</div>
    <div class="mt row">
      <button class="btn block" onclick="pdfSlipTyped(true)">📤 PDF</button>
      <button class="btn sec block" onclick="printSlipTyped()">🖨 چاپ</button>
    </div>
    <button class="btn block mt ${isPaid(mk, slipPerson) ? 'sec' : ''}" onclick="togglePaid('${mk}','${slipPerson}')">
      ${isPaid(mk, slipPerson) ? '↩ برداشتن علامت پرداخت' : '✅ علامت‌گذاری به‌عنوان پرداخت‌شده'}
    </button>`);
  renderQrs(document.getElementById('sheet'));
};
function slipSetType(t) { window.slipTypeOverride = t; renderSlipSheet(); }
function activeSlipType() { return window.slipTypeOverride || personSlipType(slipPerson); }
function printSlipTyped() {
  const mk = slipTargetMonth(); const t = activeSlipType();
  setPrintArea(payslipVoucherHtml(mk, slipPerson, t) + payslipDaysTableHtml(mk, slipPerson));
  renderQrs(document.getElementById('printArea'));
  doPrint();
}
function pdfSlipTyped(share) {
  const mk = slipTargetMonth(); const t = activeSlipType();
  const p = personById(slipPerson);
  const name = `fish-${t === 'legal' ? 'legal-' : ''}${mk}-${String((p && (p.code || p.name)) || 'x').replace(/[^\w\u0600-\u06FF-]/g, '_')}.pdf`;
  setPrintArea(payslipVoucherHtml(mk, slipPerson, t) + payslipDaysTableHtml(mk, slipPerson));
  renderQrs(document.getElementById('printArea'));
  makePdfAndShare(name, share);
}
const _closeModalOld = closeModal;
closeModal = function () { window.slipTypeOverride = null; _closeModalOld(); };

/* ---------- تب حقوق و دستمزد (بازطراحی کامل) ---------- */
let payFilter = 'all';
let legalRulesOpen = false;
function renderPayroll(v) {
  const m = payrollMonth;
  const rows = payrollRows(m);
  const shown = rows.filter(r => payFilter === 'all' || (payFilter === 'legal') === (r.p.payMode === 'legal'));
  const totNet = rows.reduce((s, r) => s + r.net, 0);
  const legalRows = rows.filter(r => r.legal);
  const totIns = legalRows.reduce((s, r) => s + r.legal.insW, 0);
  const totEmp = legalRows.reduce((s, r) => s + r.legal.insEmp, 0);
  const totTax = legalRows.reduce((s, r) => s + r.legal.tax, 0);
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="payrollShift(-1)">‹</button>
      <span>💰 حقوق و دستمزد ${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="payrollShift(1)">›</button>
    </h3>
    <div class="seg">
      <button class="${payFilter === 'all' ? 'on' : ''}" onclick="payFilter='all';render()">همه (${money(rows.length)})</button>
      <button class="${payFilter === 'hourly' ? 'on' : ''}" onclick="payFilter='hourly';render()">⏱ ساعتی (${money(rows.filter(r => r.p.payMode !== 'legal').length)})</button>
      <button class="${payFilter === 'legal' ? 'on' : ''}" onclick="payFilter='legal';render()">⚖ قانون کار (${money(legalRows.length)})</button>
    </div>
    <div class="stats mt">
      <div class="stat accent"><div class="l">جمع خالص پرداختی</div><div class="v num" style="color:var(--ok)">${money(totNet)} <span style="font-size:.7rem;color:var(--mut)">ت</span></div></div>
      ${legalRows.length ? `
      <div class="stat"><div class="l">بیمه سهم کارگر ${H('جمع ۷٪ حقوق مشمول — برای لیست بیمه به تب بیمه برو')}</div><div class="v num">${money(totIns)}</div></div>
      <div class="stat"><div class="l">بیمه سهم کارفرما</div><div class="v num">${money(totEmp)}</div></div>
      <div class="stat"><div class="l">مالیات حقوق</div><div class="v num">${money(totTax)}</div></div>` : ''}
    </div>
    <div class="mt row">
      <button class="btn sec block" onclick="goTab('insurance')">🏥 لیست بیمه</button>
      <button class="btn sec block" onclick="legalRulesOpen=!legalRulesOpen;render()">⚖ قوانین و نرخ‌ها</button>
    </div>
  </div>
  ${legalRulesOpen ? legalRulesCard() : ''}
  <div class="card">
    <h3>لیست پرداخت ماه</h3>
    ${shown.length === 0 ? `<div class="empty">پرسنلی در این دسته نیست.</div>` : shown.map(r => {
      const isL = !!r.legal;
      const effTxt = isL ? `${money(r.legal.days)} روز + ${hrs(r.legal.extraH)} اضافه` : `${hrs(r.h)} ساعت`;
      const modeBadge = `<span class="mode-badge ${isL ? 'lg' : 'hr'}" onclick="toggleMode('${r.p.id}')" title="تغییر نوع">${isL ? '⚖ قانون کار' : '⏱ ساعتی'}</span>`;
      return `<div class="plrow" onclick="openPayslip('${r.p.id}')">
        <div class="nm"><b>${esc(r.p.name)}</b><span>کد ${esc(r.p.code)} · ${effTxt}${isL && r.legal.insW ? ' · بیمه ' + money(r.legal.insW) : ''}</span></div>
        ${modeBadge}
        <div class="tot num">${money(r.net)}<small>خالص</small></div>
        <span style="color:var(--mut)">‹</span>
      </div>`;
    }).join('')}
    <div class="muted mt">${H('برای تغییر نوع محاسبه هر نفر، روی نشان «ساعتی/قانون کار» بزن — یا از فرم پرسنل')}&nbsp;لمس نشان نفر = تغییر نوع محاسبه</div>
  </div>`;
}
function toggleMode(pid) {
  const p = personById(pid); if (!p) return;
  p.payMode = p.payMode === 'legal' ? 'hourly' : 'legal';
  save(); render();
  toast(p.payMode === 'legal' ? '«' + p.name + '» به محاسبه قانون کار تغییر کرد — حقوق پایه را در فرم پرسنل چک کن' : '«' + p.name + '» به محاسبه ساعتی برگشت');
}
function payrollShift(d) { payrollMonth = mkShift(payrollMonth, d); render(); }

function legalRulesCard() {
  const d = legalDefaults();
  const F = (id, lbl, val, hlp) => `<div><label class="fl">${lbl} ${H(hlp)}</label><input id="${id}" inputmode="numeric" value="${faDig(String(val))}"></div>`;
  return `<div class="card" style="border-color:color-mix(in srgb,var(--acc) 40%,var(--line))">
    <h3>⚖ قوانین و نرخ‌ها ${H('این نرخ‌ها در محاسبه فیش قانون کار و لیست بیمه استفاده می‌شوند — هر سال مطابق بودجه و مصوبات به‌روز کن')}</h3>
    <div class="frow">
      ${F('rTaxExempt', 'معافیت مالیات ماهانه', legalVal('taxExempt'), 'حقوق تا این مبلغ در ماه از مالیات معاف است — مطابق قانون بودجهٔ سال جاری تنظیم کن')}
      ${F('rTaxCap1', 'سقف پله اول مالیات', legalVal('taxCap1'), 'معمولاً ۳ برابر معافیت — مازاد بر معافیت تا این سقف با نرخ اول محاسبه می‌شود')}
    </div>
    <div class="frow">
      ${F('rTaxRate1', 'نرخ پله اول (٪)', legalVal('taxRate1'), 'درصد مالیات از مازاد معافیت تا سقف پله اول')}
      ${F('rTaxRate2', 'نرخ پله دوم (٪)', legalVal('taxRate2'), 'درصد مالیات از مازاد سقف پله اول')}
    </div>
    <div class="frow">
      ${F('rInsW', 'بیمه سهم کارگر (٪)', legalVal('insWorker'), 'قانون تأمین اجتماعی: ۷٪ از حقوق مشمول — کسر از کارگر')}
      ${F('rInsE', 'بیمه سهم کارفرما (٪)', legalVal('insEmployer'), 'سهم کارفرما ۲۰٪ — از کارگر کسر نمی‌شود، فقط در لیست بیمه گزارش می‌شود')}
    </div>
    <div class="frow">
      ${F('rInsU', 'بیمه بیکاری (٪)', legalVal('insUnemp'), '۳٪ سهم کارفرما — در لیست بیمه با کارفرما جمع می‌شود')}
      <div></div>
    </div>
    <button class="btn block mt" onclick="saveLegalRules()">💾 ذخیره قوانین</button>
  </div>`;
}
function saveLegalRules() {
  state.taxExempt = num(document.getElementById('rTaxExempt').value);
  state.taxCap1 = num(document.getElementById('rTaxCap1').value);
  state.taxRate1 = num(document.getElementById('rTaxRate1').value);
  state.taxRate2 = num(document.getElementById('rTaxRate2').value);
  state.insWorker = num(document.getElementById('rInsW').value);
  state.insEmployer = num(document.getElementById('rInsE').value);
  state.insUnemp = num(document.getElementById('rInsU').value);
  save(); render(); toast('قوانین ذخیره شد ✔');
}

/* ---------- لیست بیمه تأمین اجتماعی ---------- */
let insMonth = null;
function renderInsurance(v) {
  const m = insMonth || latestDataMonth() || payrollMonth;
  const rows = activeStaff().filter(p => p.payMode === 'legal').map(p => legalCalc(m, p.id)).filter(L => L.insBase > 0 || L.days > 0);
  const totBase = rows.reduce((s, L) => s + L.insBase, 0);
  const totW = rows.reduce((s, L) => s + L.insW, 0);
  const totEmp = rows.reduce((s, L) => s + L.insEmp, 0);
  const totDays = rows.reduce((s, L) => s + L.days, 0);
  v.innerHTML = `
  <div class="card">
    <h3>
      <button class="btn sm sec" onclick="insShift(-1)">‹</button>
      <span>🏥 لیست بیمه ${mkTitle(m)}</span>
      <button class="btn sm sec" onclick="insShift(1)">›</button>
    </h3>
    <div class="muted">${H('پرسنل با محاسبهٔ «قانون کار» در این لیست می‌آیند — نوع محاسبه را از تب حقوق یا فرم پرسنل تغییر ده')}&nbsp;فقط پرسنل «قانون کار» در لیست بیمه می‌آیند. روز بیمه = روزهای کارکرد ماه.</div>
    <div class="stats mt">
      <div class="stat"><div class="l">تعداد بیمه‌شده</div><div class="v">${money(rows.length)} <span style="font-size:.7rem;color:var(--mut)">نفر</span></div></div>
      <div class="stat"><div class="l">جمع روز بیمه</div><div class="v">${money(totDays)}</div></div>
      <div class="stat"><div class="l">حقوق مشمول</div><div class="v num">${money(totBase)}</div></div>
      <div class="stat accent"><div class="l">جمع کل لیست (${H('سهم کارگر + کارفرما + بیکاری = مبلغ پرداختی به تأمین اجتماعی')})</div><div class="v num">${money(totW + totEmp)}</div></div>
    </div>
    <div class="mt row">
      <button class="btn sec block" onclick="printInsList()">🖨 چاپ لیست</button>
      <button class="btn sec block" onclick="pdfInsList(true)">📤 PDF</button>
    </div>
    <div class="mt"><button class="btn sec block" onclick="csvInsList()">📊 خروجی اکسل (CSV)</button></div>
  </div>
  ${rows.length === 0 ? `<div class="card"><div class="empty">بیمه‌شده‌ای نیست — پرسنل قانون‌کاری با حقوق پایه اضافه کن.<br>از تب «حقوق» نشان هر نفر را لمس کن تا «⚖ قانون کار» شود.</div></div>` : `
  <div class="card scroll">
    <table class="ins-table">
      <thead><tr><th>ردیف</th><th>کد</th><th>نام</th><th>کد ملی</th><th>روز</th><th>مشمول بیمه</th><th>${legalVal('insWorker')}٪ کارگر</th><th>کارفرما+بیکاری</th></tr></thead>
      <tbody>${rows.map((L, i) => `<tr>
        <td>${faDig(String(i + 1))}</td><td>${esc(L.p.code)}</td><td>${esc(L.p.name)}</td>
        <td>${esc(L.p.nationalId || '—')}</td><td class="num">${money(L.days)}</td>
        <td class="num">${money(L.insBase)}</td><td class="num">${money(L.insW)}</td><td class="num">${money(L.insEmp)}</td>
      </tr>`).join('')}</tbody>
      <tfoot><tr><th colspan="4">جمع کل</th><th class="num">${money(totDays)}</th><th class="num">${money(totBase)}</th><th class="num">${money(totW)}</th><th class="num">${money(totEmp)}</th></tr></tfoot>
    </table>
  </div>`}`;
}
function insShift(d) { insMonth = mkShift(insMonth || latestDataMonth() || payrollMonth, d); render(); }

function insListHtml(m) {
  const rows = activeStaff().filter(p => p.payMode === 'legal').map(p => legalCalc(m, p.id)).filter(L => L.insBase > 0 || L.days > 0);
  const totBase = rows.reduce((s, L) => s + L.insBase, 0);
  const totW = rows.reduce((s, L) => s + L.insW, 0);
  const totEmp = rows.reduce((s, L) => s + L.insEmp, 0);
  const totDays = rows.reduce((s, L) => s + L.days, 0);
  return `
  <div class="ptitle">لیست بیمه تأمین اجتماعی — ${mkTitle(m)}</div>
  <div class="psub">${esc(state.org)} · کارفرما · تاریخ صدور: ${todayStr()}</div>
  <table>
    <tr><th>ردیف</th><th>کد</th><th>نام و نام خانوادگی</th><th>کد ملی</th><th>روز بیمه</th><th>حقوق مشمول</th><th>${legalVal('insWorker')}٪ کارگر</th><th>کارفرما + بیکاری</th></tr>
    ${rows.map((L, i) => `<tr><td>${faDig(String(i + 1))}</td><td>${esc(L.p.code)}</td><td>${esc(L.p.name)}</td><td>${esc(L.p.nationalId || '—')}</td>
      <td>${money(L.days)}</td><td class="num">${money(L.insBase)}</td><td class="num">${money(L.insW)}</td><td class="num">${money(L.insEmp)}</td></tr>`).join('')}
    <tr><th colspan="4">جمع کل</th><th>${money(totDays)}</th><th class="num">${money(totBase)}</th><th class="num">${money(totW)}</th><th class="num">${money(totEmp)}</th></tr>
    <tr><th colspan="4">قابل پرداخت به تأمین اجتماعی</th><th colspan="4" class="num">${money(totW + totEmp)}</th></tr>
  </table>
  <div class="pfoot">برنامه حضور غیاب — لیست بیمه ماهانه</div>`;
}
function printInsList() { const m = insMonth || latestDataMonth() || payrollMonth; setPrintArea(insListHtml(m)); doPrint(); }
function pdfInsList(share) { const m = insMonth || latestDataMonth() || payrollMonth; setPrintArea(insListHtml(m)); makePdfAndShare(`insurance-${m}.pdf`, share); }
function csvInsList() {
  const m = insMonth || latestDataMonth() || payrollMonth;
  const rows = activeStaff().filter(p => p.payMode === 'legal').map(p => legalCalc(m, p.id));
  let csv = '\uFEFFکد,نام,کد ملی,روز بیمه,حقوق مشمول,سهم کارگر,سهم کارفرما+بیکاری\n';
  for (const L of rows) csv += `${L.p.code},${L.p.name},${L.p.nationalId || ''},${L.days},${L.insBase},${L.insW},${L.insEmp}\n`;
  const b64 = btoa(unescape(encodeURIComponent(csv)));
  if (window.Aramis && Aramis.saveFile) toast(Aramis.saveFile(`insurance-${m}.csv`, 'text/csv', b64));
  else { const a = document.createElement('a'); a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv); a.download = `insurance-${m}.csv`; a.click(); }
}

/* ---------- منوی بیشتر (استاندارد overflow) ---------- */
function openMoreMenu() {
  openSheet(`
    <h3>منوی بیشتر</h3>
    <div class="grp-title">👥 مدیریت</div>
    <div class="menu-list">
      <button class="menu-item" onclick="closeModal();goTab('insurance')">🏥 <span>لیست بیمه تأمین اجتماعی</span><small>لیست ماهانه + چاپ، PDF و اکسل</small></button>
      <button class="menu-item" onclick="closeModal();goTab('nesie')">📋 <span>نسیه، وام و مساعده</span><small>اقساط ماهانهٔ کارکنان</small></button>
      <button class="menu-item" onclick="closeModal();goTab('remind')">🔔 <span>یادآورها و هشدارها</span><small>چک، قسط، حقوق و یادآورهای دستی</small></button>
    </div>
    <div class="grp-title">🛠 ابزار</div>
    <div class="menu-list">
      <button class="menu-item" onclick="closeModal();goTab('chat')">💬 <span>چت و اشتراک ساعت‌ها</span><small>بین دستگاه‌های روی Wi-Fi مشترک</small></button>
      <button class="menu-item" onclick="closeModal();backupNow()">💾 <span>بکاپگیری</span><small>ذخیرهٔ پشتیبان روی گوشی</small></button>
      <button class="menu-item" onclick="closeModal();pickBackup()">♻️ <span>بازیابی بکاپ</span><small>برگرداندن داده از فایل پشتیبان</small></button>
    </div>
    <div class="grp-title">ℹ برنامه</div>
    <div class="menu-list">
      <button class="menu-item" onclick="closeModal();openSettings()">⚙️ <span>تنظیمات</span><small>سازمان، نرخ پیش‌فرض، کد قفل</small></button>
      <button class="menu-item" onclick="closeModal();checkUpdate(true)">🔄 <span>بررسی به‌روزرسانی</span><small>نسخهٔ فعلی و نسخهٔ جدید</small></button>
    </div>`);
}

/* ---------- رندر: تب بیمه ---------- */
const _renderMapPatch = null;
(function () {
  const old = render;
  render = function () {
    const v = document.getElementById('view');
    ({ dash: renderDash, staff: renderStaff, hours: renderHours, nesie: renderNesie, payroll: renderPayroll,
       payslips: renderPayslips, chat: renderChat, insurance: renderInsurance,
       remind: renderReminders }[curTab] || renderDash)(v);
  };
})();
