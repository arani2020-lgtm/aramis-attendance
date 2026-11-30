'use strict';
/* برنامه حضور غیاب v1.1 — دستگاه‌ها + چت محرمانه + قفل PIN — طراح: عباس صدیق */

/* ---------- sha256 (pure JS, for PIN hashing) ---------- */
function sha256hex(str) {
  const K = [0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2];
  const rr = (x, n) => (x >>> n) | (x << (32 - n));
  const bytes = unescape(encodeURIComponent(str));
  const l = bytes.length;
  const w = [];
  for (let i = 0; i < l; i++) w[i >> 2] = (w[i >> 2] || 0) | (bytes.charCodeAt(i) << (24 - (i % 4) * 8));
  w[l >> 2] = (w[l >> 2] || 0) | (0x80 << (24 - (l % 4) * 8));
  const bitLen = l * 8;
  w[((l + 8) >> 6) * 16 + 15] = bitLen;
  let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  for (let i = 0; i < w.length; i += 16) {
    const x = new Array(64);
    for (let t = 0; t < 16; t++) x[t] = w[i + t] | 0;
    for (let t = 16; t < 64; t++) {
      const s0 = rr(x[t-15], 7) ^ rr(x[t-15], 18) ^ (x[t-15] >>> 3);
      const s1 = rr(x[t-2], 17) ^ rr(x[t-2], 19) ^ (x[t-2] >>> 10);
      x[t] = (x[t-16] + s0 + x[t-7] + s1) | 0;
    }
    let [a,b,c,d,e,f,g,hh] = h;
    for (let t = 0; t < 64; t++) {
      const S1 = rr(e,6) ^ rr(e,11) ^ rr(e,25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + K[t] + x[t]) | 0;
      const S0 = rr(a,2) ^ rr(a,13) ^ rr(a,22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h = h.map((x, j) => (x + [a,b,c,d,e,f,g,hh][j]) | 0);
  }
  return h.map(x => ('00000000' + (x >>> 0).toString(16)).slice(-8)).join('');
}

/* ---------- PIN lock (default 0000) ---------- */
function rndHex(n) { let s = ''; for (let i = 0; i < n; i++) s += Math.floor(Math.random() * 16).toString(16); return s; }
function ensurePin() {
  if (!state.pinHash) {
    state.pinSalt = rndHex(8);
    state.pinHash = sha256hex(state.pinSalt + '0000');
    save();
  }
}
let settingsUnlocked = false;
function openSettings() {
  ensurePin();
  if (settingsUnlocked) return renderSettingsBody();
  renderPinSheet();
}
function renderPinSheet() {
  openSheet(`
    <h3>🔐 قفل تنظیمات</h3>
    <div class="muted" style="text-align:center;margin-bottom:.4rem">رمز ۴ رقمی را وارد کن</div>
    <input id="pinInput" inputmode="numeric" maxlength="4" style="text-align:center;font-size:1.6rem;letter-spacing:.5rem"
      onkeydown="if(event.key==='Enter')tryPin()">
    <div id="pinErr" class="danger" style="text-align:center;font-size:.8rem;min-height:1.2rem;margin:.3rem 0"></div>
    <button class="btn block" onclick="tryPin()">ورود</button>
    <div class="muted mt" style="text-align:center">رمز پیش‌فرض: <span class="num">0000</span></div>`);
  setTimeout(() => { const el = document.getElementById('pinInput'); el && el.focus(); }, 150);
}
function tryPin() {
  const v = faDig(document.getElementById('pinInput').value);
  if (sha256hex(state.pinSalt + v) === state.pinHash) {
    settingsUnlocked = true;
    renderSettingsBody();
  } else {
    document.getElementById('pinErr').textContent = 'رمز اشتباه است';
    document.getElementById('pinInput').value = '';
    document.getElementById('pinInput').focus();
  }
}
function changePinSheet() {
  openSheet(`
    <h3>تغییر رمز تنظیمات</h3>
    <label class="fl">رمز فعلی</label><input id="po" inputmode="numeric" maxlength="4">
    <label class="fl">رمز جدید (۴ رقم)</label><input id="pn" inputmode="numeric" maxlength="4">
    <label class="fl">تکرار رمز جدید</label><input id="pn2" inputmode="numeric" maxlength="4">
    <div class="mt"><button class="btn block" onclick="saveNewPin()">ذخیرهٔ رمز</button></div>`);
}
function saveNewPin() {
  const o = faDig(document.getElementById('po').value), n = faDig(document.getElementById('pn').value),
    n2 = faDig(document.getElementById('pn2').value);
  if (sha256hex(state.pinSalt + o) !== state.pinHash) return toast('رمز فعلی اشتباه است');
  if (n.length !== 4 || n !== n2) return toast('رمز جدید باید ۴ رقم و یکسان باشد');
  state.pinHash = sha256hex(state.pinSalt + n); save(); renderSettingsBody(); toast('رمز تغییر کرد ✔');
}

/* ---------- settings body (gated) ---------- */
function renderSettingsBody() {
  const ci = (window.Aramis && Aramis.chatInfo) ? JSON.parse(Aramis.chatInfo() || '{}') : {};
  openSheet(`
    <h3>تنظیمات</h3>
    <label class="fl">نام سازمان (در گزارش‌ها)</label><input id="sOrg" value="${esc(state.org)}">
    <label class="fl">نرخ ساعتی پیش‌فرض پرسنل جدید (تومان)</label><input id="sRate" inputmode="numeric" value="${faDig(String(state.defaultRate))}">
    <div class="sline mt"><span class="muted">کسر نسیه در محاسبه حقوق</span>
      <button class="toggle ${state.includeNesie ? 'on' : ''}" onclick="state.includeNesie=!state.includeNesie;save();renderSettingsBody()"></button></div>
    <div class="mt row">
      <button class="btn block" onclick="state.org=document.getElementById('sOrg').value||state.org;state.defaultRate=num(document.getElementById('sRate').value);save();toast('ذخیره شد ✔')">ذخیره</button>
    </div>
    <h3 class="mt">💬 گفتگوی محرمانه</h3>
    <div class="sline"><span class="muted">وضعیت</span>
      <span class="pill ${ci.mode === 'host' ? 'ok' : ci.mode === 'client' ? 'acc' : ''}">
        ${ci.mode === 'host' ? 'میزبان · کد ' + esc(ci.code || '') : ci.mode === 'client' ? 'متصل' : 'غیرفعال'}</span></div>
    <label class="fl">نام نمایشی من</label><input id="chatName" value="${esc(ci.myName || '')}" placeholder="مثلاً عباس">
    ${ci.mode === '' ? `
      <div class="mt row">
        <button class="btn block" onclick="chatStartAsHost()">🛡 شروع گفتگو (میزبان)</button>
        <button class="btn sec block" onclick="chatJoinSheet()">🔑 پیوستن با کد</button>
      </div>
      <div class="muted mt">اتصال روی همان شبکهٔ وای‌فای/LAN انجام می‌شود؛ پیام‌ها فقط در حافظهٔ رم می‌مانند و با خروج، هر دو طرف پاک می‌شود.</div>` : `
      ${ci.mode === 'host' ? `<div class="mt row"><button class="btn sec block" onclick="chatNewCodeAct()">🎲 کد یک‌بارمصرف جدید</button>
        <button class="btn bad block" onclick="chatEndSession()">پایان گفتگو</button></div>` :
        `<div class="mt"><button class="btn bad block" onclick="chatEndSession()">پایان گفتگو</button></div>`}` }
    <h3 class="mt">🔐 رمز تنظیمات</h3>
    <div class="mt"><button class="btn sec block" onclick="changePinSheet()">تغییر رمز</button></div>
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

/* ---------- devices tab ---------- */
let devScan = { busy: false, phase: '', results: [], bt: [] };
function renderDevices(v) {
  const rows = devScan.results.map(r => `
    <div class="card device-card" style="background:var(--card2);margin:.5rem 0" onclick="deviceSheet('${esc(r.ip)}',${r.port})">
      <div class="sline"><b>⏱ ${esc(r.name || 'دستگاه تردد')}</b><span class="pill ${r.via === 'UDP' ? 'ok' : 'acc'}">${r.via}</span></div>
      <div class="sline"><span class="muted">IP</span><span class="num">${esc(r.ip)}:${r.port}</span></div>
      ${r.sn ? `<div class="sline"><span class="muted">شماره سری</span><span class="num">${esc(r.sn)}</span></div>` : ''}
      ${r.mac ? `<div class="sline"><span class="muted">MAC</span><span class="num">${esc(r.mac)}</span></div>` : ''}
    </div>`).join('');
  const btRows = devScan.bt.map(b => {
    const [n, a] = b.split('|');
    return `<div class="sline"><span>🔵 ${esc(n)}</span><span class="num">${esc(a)}</span></div>`;
  }).join('');
  v.innerHTML = `
  <div class="card">
    <h3>جست‌وجوی دستگاه تردد <span class="pill">WiFi · LAN · کابل · USB</span></h3>
    <div class="muted" style="line-height:1.9">دستگاه‌های ZKTeco و سازگار روی پورت 4370 از طریق برودکست UDP و پویش subnet هر اینترفیس (وای‌فای، اترنت، شارژ/تترینگ) پیدا می‌شوند. دستگاه باید در همان شبکه باشد.</div>
    <div class="mt"><button class="btn block" onclick="devStartScan()" ${devScan.busy ? 'disabled' : ''}>
      ${devScan.busy ? `<span class="radar-dot"></span> در حال جست‌وجو... (${esc(devScan.phase)})` : '📡 شروع جست‌وجو'}</button></div>
  </div>
  ${devScan.busy ? `<div class="card"><div class="radar"></div></div>` : ''}
  ${devScan.results.length ? `<div class="card"><h3>دستگاه‌های پیدا شده <span class="pill">${money(devScan.results.length)}</span></h3>${rows}</div>` : ''}
  <div class="card">
    <h3>بلوتوث</h3>
    <div class="mt"><button class="btn sec block" onclick="devBtScan()">🔵 جست‌وجوی بلوتوث</button></div>
    ${btRows || '<div class="muted mt">دستگاه‌های بلوتوثی تردد معمولاً لاگ را از بلوتوث نمی‌دهند؛ بیشتر برای شناسایی.</div>'}
  </div>
  ${!window.Aramis ? `<div class="card"><div class="empty">این بخش به اپ اندروید نیاز دارد (اسکن شبکه از داخل اپ انجام می‌شود).</div></div>` : ''}`;
}
function devStartScan() {
  if (!window.Aramis || !Aramis.scanDevices) return toast('در مرورگر غیرفعال است');
  devScan = { busy: true, phase: 'UDP', results: [], bt: devScan.bt };
  render();
}
function devBtScan() {
  if (!window.Aramis || !Aramis.btScan) return toast('در مرورگر غیرفعال است');
  if (!Aramis.btScan()) toast('اسکن بلوتوث شروع نشد — مجوز بلوتوث را بده');
  else toast('در حال جست‌وجوی بلوتوث...');
}
window.__btEvent = function (line) {
  const [n, a] = String(line).split('|');
  if (!devScan.bt.some(x => x.endsWith(a))) { devScan.bt.push(line); if (curTab === 'devices') render(); }
};
window.__scanEvent = function (json) {
  const d = JSON.parse(json);
  if (d.phase === 'progress') { devScan.phase = 'پویش LAN ' + d.done + ' آی‌پی'; if (curTab === 'devices') render(); return; }
  if (d.phase === 'tcp') devScan.phase = 'پویش LAN';
  if (d.phase === 'found') {
    if (!devScan.results.some(r => r.ip === d.ip)) devScan.results.push(d);
  }
  if (d.phase === 'done') devScan.busy = false;
  if (curTab === 'devices') render();
};
function deviceSheet(ip, port) {
  openSheet(`
    <h3>دستگاه ${esc(ip)}</h3>
    <div class="sline"><span class="muted">پورت پروتکل</span><span class="num">${port}</span></div>
    <div class="mt"><button class="btn block" onclick="devFetchLog('${esc(ip)}',${port})">📥 دریافت ترددها و ساخت ساعت‌ها</button></div>
    <div class="muted mt">اتصال TCP با پروتکل ZKTeco؛ بعد از خواندن، دستگاه آزاد می‌شود.</div>
    <div class="mt"><button class="btn sec block" onclick="closeModal()">بستن</button></div>`);
}
let devLogs = null;
function devFetchLog(ip, port) {
  window.__attLogPending = { ip, port };
  closeModal();
  toast('در حال دریافت از ' + ip + ' ...');
  Aramis.fetchAttLog(ip, port);
}
window.__attLogEvent = function (json) {
  const d = JSON.parse(json);
  if (!d.ok) { toast('خطا: ' + (d.error || 'ناموفق')); return; }
  const byDay = {};
  for (const l of (d.logs || [])) {
    const day = l.d.slice(0, 10);
    (byDay[l.u] = byDay[l.u] || {});
    (byDay[l.u][day] = byDay[l.u][day] || []).push(l.d.slice(11, 16));
  }
  const rows = Object.keys(byDay).sort((a, b) => parseInt(a) - parseInt(b)).map(u => {
    let total = 0, days = 0, inc = 0;
    const perDay = {};
    for (const day of Object.keys(byDay[u])) {
      const pp = pairPunches(byDay[u][day]);
      const dayObj = { pairs: pp.pairs, dh: 0 };
      const h = dayHours(dayObj);
      total += h;
      if (h > 0 || pp.incomplete) days++;
      if (pp.incomplete) inc++;
      perDay[day] = dayObj;
    }
    return { u, days, hours: Math.round(total * 100) / 100, inc, perDay };
  });
  const firstDay = (d.logs && d.logs.length) ? d.logs[0].d.slice(0, 10) : null;
  let mk = curMonth();
  if (firstDay && /^\d{4}-\d{2}-\d{2}$/.test(firstDay)) {
    const [gy, gm, gd] = firstDay.split('-').map(Number);
    const j = g2j(gy, gm, gd);
    mk = `${j[0]}-${String(j[1]).padStart(2,'0')}`;
  }
  devLogs = { rows, mk, device: d.device || '', sn: d.sn || '' };
  showLogSummary();
};
function showLogSummary() {
  const L = devLogs;
  openSheet(`
    <h3>ترددهای دستگاه ${esc(L.device || L.sn || '')} <span class="pill">${money(L.rows.length)} نفر</span></h3>
    <label class="fl">ماه محاسبه (شمسی)</label><input id="lgMonth" value="${L.mk}" inputmode="numeric">
    <div class="scroll mt"><table><tr><th>کد</th><th>روزهای حضور</th><th>رفت‌وبرگشت ناقص</th><th>مجموع ساعت</th></tr>
      ${L.rows.map(r => `<tr><td>${esc(r.u)}</td><td class="num">${money(r.days)}</td>
        <td>${r.inc ? `<span class="badge-warn">${money(r.inc)}</span>` : '<span class="badge-ok">—</span>'}</td>
        <td class="num">${hrs(r.hours)}</td></tr>`).join('')}
    </table></div>
    <div class="muted mt">ترددهای هر روز به‌ترتیب جفت می‌شوند: تردد ۱ = ورود، تردد ۲ = خروج، تردد ۳ = ورودِ رفت‌وبرگشت بعدی... تا چند رفت‌وبرگشت در روز. تردد بی‌جفت «ناقص» ثبت می‌شود و بعداً قابل اصلاح است.</div>
    <div class="mt row">
      <button class="btn block" onclick="applyDeviceLogs()">✔ ثبت ترددهای روزانه</button>
      <button class="btn sec block" onclick="closeModal()">انصراف</button>
    </div>`);
}
function applyDeviceLogs() {
  const L = devLogs;
  const mkRaw = faDig(document.getElementById('lgMonth').value.trim());
  const mk = /^\d{4}-\d{1,2}$/.test(mkRaw) ? `${mkRaw.split('-')[0]}-${String(parseInt(mkRaw.split('-')[1])).padStart(2,'0')}` : L.mk;
  if (!state.hours[mk]) state.hours[mk] = {};
  let created = 0, skipped = 0;
  const targetM = parseInt(mk.split('-')[1]);
  for (const r of L.rows) {
    let p = personByCode(r.u);
    if (!p) { p = { id: uid(), code: r.u, name: 'پرسنل ' + r.u, rate: num(state.defaultRate), active: true }; state.personnel.push(p); created++; }
    const pre = state.punches[mk] && state.punches[mk][p.id] ? state.punches[mk][p.id] : {};
    const imp = {};
    let tsum = 0;
    for (const gday of Object.keys(r.perDay)) {
      const [gy, gm, gd] = gday.split('-').map(Number);
      const j = g2j(gy, gm, gd);
      if (j[1] !== targetM) { skipped++; continue; }
      const dd = String(j[2]).padStart(2, '0');
      imp[dd] = r.perDay[gday];
      tsum += dayHours(r.perDay[gday]);
    }
    state.punches[mk] = state.punches[mk] || {};
    state.punches[mk][p.id] = Object.assign(pre, imp);
    state.hours[mk][p.id] = Object.assign(state.hours[mk][p.id] || {}, { excel: Math.round(tsum * 100) / 100, extra: 0 });
  }
  hoursMonth = mk; personPid = null; devLogs = null; save(); closeModal(); goTab('hours');
  toast('ثبت شد ✔' + (created ? ' · ' + money(created) + ' نفر جدید' : '') + (skipped ? ' · ' + money(skipped) + ' روز خارج از ماه نادیده ماند' : ''));
}

/* ---------- chat tab ---------- */
let chatSt = { mode: null, msgs: [], code: '', detail: '', fileParts: {} };
function renderChat(v) {
  const pinned = chatSt.msgs.filter(m => m.pinned);
  const bubbles = chatSt.msgs.map(m => {
    if (m.sys) return `<div style="text-align:center;margin:.5rem 0"><span class="pill">${esc(m.txt)}</span></div>`;
    const fileReady = m.file && (m.file.ready || m.mine);
    return `
    <div class="bubble ${m.mine ? 'mine' : ''}" onclick="bubbleMenu('${m.id}')">
      ${m.mine ? '' : `<div class="bfrom">${esc(m.from)}</div>`}
      ${m.txt ? `<div class="btxt">${esc(m.txt)}</div>` : ''}
      ${m.file ? `<div class="bfile">📎 ${esc(m.file.name)} <span class="num">(${hrs(m.file.size / 1024)} KB${fileReady ? '' : ' — در حال دریافت...'})</span></div>` : ''}
      <div class="bmeta">${m.mine ? '🔒' : ''} ${new Date(m.ts).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })} ${m.pinned ? '📌' : ''}</div>
    </div>`;
  }).join('');
  v.innerHTML = `
  ${chatSt.mode === null ? `
  <div class="card">
    <div class="empty">گفتگوی محرمانهٔ دو-به-دو بین دو گوشی روی یک وای‌فای.<br>
      پیام‌ها رمزنگاری سر-به-سر (ECDH + AES-GCM) دارند، <b>هیچ‌وقت ذخیره نمی‌شوند</b> و با پایان گفتگو از هر دو طرف پاک می‌شوند.</div>
    <label class="fl">نام نمایشی تو</label>
    <input id="chatName" placeholder="مثلاً عباس" value="">
    <div class="mt row">
      <button class="btn block" onclick="chatStartAsHost()">📡 میزبان شوم (ساخت کد)</button>
      <button class="btn sec block" onclick="chatJoinSheet()">🔑 پیوستن با کد</button>
    </div>
    <div class="muted mt">میزبان کد ۶ رقمی می‌سازد و به همراهش می‌گوید؛ همراه با همان کد در همین صفحه «پیوستن» را می‌زند. کد فقط یک‌بار مصرف است — بعد از هر اتصال، میزبان با دکمهٔ «کد جدید» کد تازه بسازد.</div>
  </div>` : `
  <div class="card" style="padding:.6rem">
    <div class="sline"><span class="muted">${chatSt.mode === 'host' ? 'میزبان' : 'متصل'}</span>
      ${chatSt.mode === 'host' ? `<span class="pill ok">کد یک‌بارمصرف: <b class="num">${esc(chatSt.code)}</b></span>
      <button class="btn sm sec" onclick="chatNewCodeAct()" title="کد تازه برای نفر بعدی">🔑 کد جدید</button>` : ''}
      <button class="btn sm bad" onclick="chatEndSession()">پایان</button></div>
    ${chatSt.detail ? `<div class="muted">${esc(chatSt.detail)}</div>` : ''}
  </div>
  ${pinned.length ? `<div class="card" style="padding:.5rem"><div class="muted">📌 سنجاق‌شده‌ها</div>${pinned.map(m => `
     <div class="sline"><span>${m.file ? '📎 ' : ''}${esc(m.txt || m.file.name || '')}</span>
     <button class="btn sm sec" onclick="bubbleMenu('${m.id}')">…</button></div>`).join('')}</div>` : ''}
  <div class="card chat-scroll" id="chatScroll">${bubbles || '<div class="empty">پیامی نیست — اولین پیام را بفرست</div>'}</div>
  <div class="card row" style="padding:.55rem">
    <button class="btn sec sm" onclick="pickChatFile()">📎</button>
    <input id="chatInput" placeholder="پیام محرمانه..." onkeydown="if(event.key==='Enter')chatSendMsg()">
    <button class="btn" onclick="chatSendMsg()">➤</button>
  </div>
  <div class="mt row">
    <button class="btn sec block sm" onclick="chatClearAll()">🧹 پاک‌کردن کل گفتگو (دو طرف)</button>
  </div>
  ${!window.Aramis ? `<div class="card"><div class="empty">در مرورگر غیرفعال است — اپ اندروید لازم است.</div></div>` : ''}`}
  `;
  const sc = document.getElementById('chatScroll'); if (sc) sc.scrollTop = sc.scrollHeight;
}
function chatSendMsg() {
  const el = document.getElementById('chatInput');
  const txt = el.value.trim();
  if (!txt) return;
  el.value = '';
  chatSt.msgs.push({ id: 'local' + Date.now(), from: 'من', txt, ts: Date.now(), mine: true, pinned: false });
  if (window.Aramis && Aramis.chatSendText) Aramis.chatSendText(txt);
  if (curTab === 'chat') render();
}
function pickChatFile() {
  if (!window.Aramis) return toast('در مرورگر غیرفعال است');
  window.__fileTarget = 'chat';
  document.getElementById('fileInput').click();
}
function chatSendFromB64(name, b64) {
  const mime = name.toLowerCase().endsWith('.png') || name.toLowerCase().endsWith('.jpg') || name.toLowerCase().endsWith('.jpeg') ? 'image/' + name.split('.').pop().toLowerCase().replace('jpg', 'jpeg') : 'application/octet-stream';
  const size = Math.floor(b64.length * 3 / 4);
  if (size > 10 * 1024 * 1024) return toast('حجم فایل بیشتر از ۱۰ مگابایت است');
  const id = 'locf' + Date.now();
  chatSt.msgs.push({ id, from: 'من', txt: '', ts: Date.now(), mine: true, pinned: false, file: { name, mime, size, b64, ready: true } });
  if (window.Aramis && Aramis.chatSendFile) Aramis.chatSendFile(name, mime, b64);
  if (curTab === 'chat') render();
}
function bubbleMenu(id) {
  const m = chatSt.msgs.find(x => x.id === id); if (!m) return;
  openSheet(`
    <h3>پیام</h3>
    ${m.txt ? `<div class="sline"><span>${esc(m.txt)}</span></div>` : ''}
    ${m.file ? `<div class="sline"><span>📎 ${esc(m.file.name)}</span><span class="num">${hrs(m.file.size / 1024)} KB</span></div>` : ''}
    <div class="mt row">
      <button class="btn sec block" onclick="chatPinToggle('${id}')">${m.pinned ? '📌 برداشتن سنجاق' : '📌 سنجاق‌کردن'}</button>
      <button class="btn sec block" onclick="chatSaveFile('${id}')">💾 ذخیرهٔ فایل</button>
    </div>
    <div class="mt row">
      ${m.txt ? `<button class="btn sec block" onclick="copyChatText('${id}')">📋 کپی متن</button>` : ''}
      <button class="btn bad block" onclick="chatDelMsg('${id}')">🗑 حذف دوطرفه</button>
    </div>
    <div class="mt"><button class="btn sec block" onclick="closeModal()">بستن</button></div>`);
}
function chatPinToggle(id) {
  const m = chatSt.msgs.find(x => x.id === id); if (!m) return;
  m.pinned = !m.pinned;
  if (window.Aramis && Aramis.chatPin && !m.mine) Aramis.chatPin(id, m.pinned);
  if (window.Aramis && Aramis.chatPin && m.mine) Aramis.chatPin(id, m.pinned);
  closeModal(); render();
}
function chatDelMsg(id) {
  const i = chatSt.msgs.findIndex(x => x.id === id);
  if (i > -1) chatSt.msgs.splice(i, 1);
  if (window.Aramis && Aramis.chatDelete) Aramis.chatDelete(id);
  closeModal(); render();
}
function copyChatText(id) {
  const m = chatSt.msgs.find(x => x.id === id);
  if (m) { try { navigator.clipboard.writeText(m.txt); } catch (e) {} }
  closeModal();
}
function chatSaveFile(id) {
  const m = chatSt.msgs.find(x => x.id === id);
  if (!m || !m.file || !m.file.b64) return toast('فایل کامل نشده');
  if (window.Aramis && Aramis.saveFile) toast(Aramis.saveFile(m.file.name, m.file.mime, m.file.b64));
  closeModal();
}
function chatClearAll() {
  openSheet(`
    <h3>🧹 پاک‌کردن کل گفتگو</h3>
    <div class="muted">همهٔ پیام‌ها (شامل سمت دیگر) پاک می‌شوند و قابل بازگشت نیستند.</div>
    <div class="mt row">
      <button class="btn bad block" onclick="chatClearAllDo()">🗑 بله، پاک کن</button>
      <button class="btn sec block" onclick="closeModal()">انصراف</button>
    </div>`);
}
function chatClearAllDo() {
  const ids = chatSt.msgs.filter(m => !m.sys).map(m => m.id);
  chatSt.msgs = [];
  if (window.Aramis && Aramis.chatDelete) ids.forEach(id => { try { Aramis.chatDelete(id); } catch (e) {} });
  closeModal(); render(); toast('گفتگو پاک شد');
}
function chatEndSession() {
  chatSt = { mode: null, msgs: [], code: '', detail: '', fileParts: {} };
  if (window.Aramis && Aramis.chatClose) Aramis.chatClose();
  render();
  toast('گفتگو بسته شد — پیام‌ها پاک شدند');
}
function chatStartAsHost() {
  const name = (document.getElementById('chatName') || {}).value || 'میزبان';
  const code = Aramis.chatStart(name.trim());
  if (String(code).startsWith('ERR')) return toast(code);
  chatSt.mode = 'host'; chatSt.code = code; chatSt.detail = 'منتظر پیوستن با کد روی شبکه...';
  renderSettingsBody(); render();
}
function chatNewCodeAct() {
  const code = Aramis.chatNewCode();
  if (!String(code).startsWith('ERR')) { chatSt.code = code; renderSettingsBody(); }
}
function chatJoinSheet() {
  const name = (document.getElementById('chatName') || {}).value || 'مهمان';
  openSheet(`
    <h3>🔑 پیوستن به گفتگو</h3>
    <label class="fl">کد یک‌بارمصرف میزبان</label><input id="joinCode" inputmode="numeric" maxlength="6" style="text-align:center;letter-spacing:.4rem;font-size:1.3rem" placeholder="۱۲۳۴۵۶">
    <label class="fl">IP میزبان (خالی = جست‌وجوی خودکار در شبکه)</label><input id="joinIp" placeholder="192.168.1.10">
    <div class="mt"><button class="btn block" onclick="chatDoJoin('${esc(name)}')">اتصال رمزنگاری‌شده</button></div>
    <div class="muted mt">کد فقط یک‌بار مصرف است؛ بعد از اتصال موفق، میزبان باید کد جدید بسازد.</div>`);
}
function chatDoJoin(name) {
  const code = faDig(document.getElementById('joinCode').value.trim());
  const ip = document.getElementById('joinIp').value.trim();
  if (code.length !== 6) return toast('کد ۶ رقمی را وارد کن');
  Aramis.chatJoin(code, ip, name);
  closeModal(); toast('در حال اتصال...');
}
window.__chatEvent = function (evt) {
  const s = String(evt);
  if (s.startsWith('state:')) {
    const d = JSON.parse(s.slice(6));
    if (d.state === 'hosting') { chatSt.mode = 'host'; chatSt.code = (d.detail || '').replace('code=', ''); chatSt.detail = 'منتظر پیوستن با کد...'; }
    else if (d.state === 'code') chatSt.code = d.detail || '';
    else if (d.state === 'joined') { chatSt.mode = 'client'; chatSt.detail = d.detail || ''; }
    else if (d.state === 'closed' || d.state === 'error') {
      chatSt.detail = d.detail || '';
      if (d.state === 'closed') { chatSt.msgs = []; chatSt.mode = null; }
      if (d.state === 'error') toast('خطا: ' + (d.detail || ''));
    }
  } else if (s.startsWith('msg:')) {
    const d = JSON.parse(s.slice(4));
    if (!chatSt.msgs.some(m => m.id === d.id)) chatSt.msgs.push({ id: d.id, from: d.from, txt: d.txt, ts: parseInt(d.ts) || Date.now(), mine: false, pinned: false });
  } else if (s.startsWith('fm:')) {
    const d = JSON.parse(s.slice(3));
    chatSt.msgs.push({ id: d.id, from: d.from, txt: '', ts: parseInt(d.ts) || Date.now(), mine: false, pinned: false, file: { name: d.name, mime: d.mime, size: parseInt(d.size) || 0, b64: '', ready: false } });
  } else if (s.startsWith('fc:')) {
    const [, id] = s.split(':');
    chatSt.fileParts[id] = (chatSt.fileParts[id] || 0) + 1;
  } else if (s.startsWith('fdone:')) {
    // fdone:<id>:<b64 کامل فایل دریافتی>
    const rest = s.slice(6);
    const id = rest.slice(0, rest.indexOf(':'));
    const b64 = rest.slice(rest.indexOf(':') + 1);
    const m = chatSt.msgs.find(x => x.id === id);
    if (m && m.file) { m.file.ready = true; m.file.b64 = b64; }
  } else if (s.startsWith('del:')) {
    const id = s.slice(4);
    chatSt.msgs = chatSt.msgs.filter(x => x.id !== id);
  } else if (s.startsWith('pin:')) {
    const [, id, on] = s.split(':');
    const m = chatSt.msgs.find(x => x.id === id);
    if (m) m.pinned = on === '1';
  } else if (s.startsWith('sys:')) {
    const d = JSON.parse(s.slice(4));
    chatSt.msgs.push({ id: 'sys' + Date.now() + Math.random(), sys: true, txt: d.txt, ts: Date.now(), mine: false, pinned: false });
  }
  if (curTab === 'chat') render();
};

/* ---------- render dispatch override + file routing ---------- */
const _aramisRender = render;
render = function () {
  const v = document.getElementById('view');
  const map = { dash: renderDash, staff: renderStaff, hours: renderHours, nesie: renderNesie, payroll: renderPayroll, payslips: renderPayslips, devices: renderDevices, chat: renderChat };
  (map[curTab] || renderDash)(v);
};
const _aramisOnFilePicked = window.__onFilePicked;
window.__onFilePicked = function (name, b64) {
  if (window.__fileTarget === 'chat') { window.__fileTarget = null; return chatSendFromB64(name, b64); }
  return _aramisOnFilePicked(name, b64);
};
