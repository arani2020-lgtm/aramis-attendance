/* ================= چت و اشتراک LAN (v2.9) ================= */
let chatState = { peers: [], msgs: [], name: '', myIp: '', on: false };
let chatFilter = 'all';

function lanAvailable() { return !!(window.Aramis && Aramis.lanStart); }

function chatSave() {
  try { localStorage.setItem('att_chat', JSON.stringify(chatState.msgs.slice(-200))); } catch (e) {}
}
function chatLoad() {
  try { chatState.msgs = JSON.parse(localStorage.getItem('att_chat') || '[]'); } catch (e) { chatState.msgs = []; }
}
chatLoad();

function __lanEvent(raw) {
  try {
    const j = JSON.parse(raw);
    if (j.type === 'peer') {
      toast('📡 ' + (j.name || 'دستگاه') + ' پیدا شد');
      refreshPeers();
    } else if (j.type === 'chat') {
      chatState.msgs.push({ from: j.from || j.name || 'دستگاه', ip: j.ip || '', text: j.text || '', ts: j.ts || Date.now(), mine: false });
      chatSave();
      if (curTab === 'chat') renderChatList();
      else toast('💬 پیام از ' + (j.from || 'دستگاه'));
    } else if (j.type === 'sync') {
      applyIncomingHours(j);
    } else if (j.type === 'err') {
      toast('⚠ ' + (j.msg || 'خطای شبکه'));
    }
  } catch (e) {}
}

function refreshPeers() {
  if (!lanAvailable()) return;
  try {
    chatState.peers = JSON.parse(Aramis.lanPeers() || '[]');
    chatState.myIp = Aramis.lanMyIp() || '';
  } catch (e) {}
  if (curTab === 'chat') renderChatList();
}

function lanToggle(on) {
  if (!lanAvailable()) return toast('چت فقط در اپ اندروید کار می‌کند');
  if (on) {
    const nm = (state.org && state.org !== 'برنامه حضور غیاب') ? state.org : ('گوشی ' + (Aramis.lanMyIp() || '').split('.').pop());
    Aramis.lanStart(nm);
    chatState.on = true; chatState.name = nm;
    setTimeout(refreshPeers, 800);
    setTimeout(refreshPeers, 2500);
    toast('📡 چت روشن شد — گوشی‌های روی همین Wi-Fi پیدا می‌شوند');
  } else {
    Aramis.lanStop();
    chatState.on = false;
    renderChatList();
  }
}

/* ---------- UI چت ---------- */
function renderChat(v) {
  v.innerHTML = `
  <div class="card chat-card">
    <div class="chat-head">
      <div class="chat-av">💬</div>
      <div style="flex:1">
        <h3 style="margin:0">چت کارکنان</h3>
        <div class="muted">${chatState.on ? '🟢 فعال — ' + esc(chatState.name) : '⚪ خاموش'}</div>
      </div>
      <label class="toggle ${chatState.on ? 'on' : ''}" onclick="lanToggle(${!chatState.on})"><span></span></label>
    </div>
    ${!chatState.on ? `
      <div class="chat-info">
        <b>چت و اشتراک ساعت روی Wi-Fi مشترک</b>
        <div class="mt">۱) همهٔ گوشی‌ها به یک Wi-Fi وصل شوند<br>۲) کلید را روشن کن<br>۳) دستگاه‌ها خودکار پیدا می‌شوند</div>
        ${!lanAvailable() ? '<div class="mt muted">⚠ این قابلیت فقط در اپ اندروید کار می‌کند.</div>' : ''}
      </div>` : `
      <div class="chat-peers" id="chatPeers"></div>
      <div class="chat-msgs" id="chatMsgs"></div>
      <div class="chat-inputbar">
        <input id="chatText" placeholder="پیام…" onkeydown="if(event.key==='Enter')chatSend()">
        <button class="btn" onclick="chatSend()">➤</button>
      </div>`}
  </div>
  <div class="card">
    <h3>📤 اشتراک ساعت‌ها</h3>
    <div class="muted">ساعت‌های ثبت‌شدهٔ یک ماه را برای دستگاه‌های دیگر بفرست — گیرنده قبل از ثبت تأیید می‌کند.</div>
    <div class="row mt">
      <select id="syncMonth">${dataMonths().map(mk => `<option value="${mk}" ${mk === (latestDataMonth() || curMonth()) ? 'selected' : ''}>${mkTitle(mk)}</option>`).join('')}</select>
      <button class="btn sec block" onclick="sendHours()">ارسال به همه</button>
    </div>
    <div class="mt"><button class="btn sec block" onclick="askHours()">📥 درخواست ساعت‌ها از دستگاه‌ها</button></div>
  </div>`;
  if (chatState.on) { renderChatPeers(); renderChatList(); }
}

function dataMonths() {
  const mks = [...Object.keys(state.punches || {}), ...Object.keys(state.hours || {})].filter(mk => /^\d{4}-\d{2}$/.test(mk));
  return [...new Set(mks)].sort();
}

function renderChatPeers() {
  const el = document.getElementById('chatPeers'); if (!el) return;
  refreshPeers();
  const ps = chatState.peers;
  el.innerHTML = ps.length
    ? ps.map(p => `<div class="peer-chip"><span class="pdot"></span>${esc(p.name)} <small>${p.ip}</small></div>`).join('')
    : '<div class="muted" style="padding:.3rem .2rem">دستگاهی پیدا نشد — منتظر بمان یا Wi-Fi را چک کن…</div>';
}
function renderChatList() {
  const el = document.getElementById('chatMsgs'); if (!el) return;
  const msgs = chatState.msgs.slice(-60);
  el.innerHTML = msgs.map(m => `
    <div class="cmsg ${m.mine ? 'mine' : ''}">
      <div class="cb">${esc(m.text)}</div>
      <div class="cm">${m.mine ? 'من' : esc(m.from)} · ${new Date(m.ts).toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })}</div>
    </div>`).join('') || '<div class="empty">هنوز پیامی نیست — سلام کن 👋</div>';
  el.scrollTop = el.scrollHeight;
}

function chatSend() {
  const inp = document.getElementById('chatText');
  const text = (inp.value || '').trim();
  if (!text) return;
  inp.value = '';
  chatState.msgs.push({ from: chatState.name, ip: chatState.myIp, text, ts: Date.now(), mine: true });
  chatSave(); renderChatList();
  const body = JSON.stringify({ from: chatState.name, ip: chatState.myIp, text, ts: Date.now() });
  for (const p of chatState.peers) {
    setTimeout(() => { try { Aramis.lanPost(p.ip, '/chat', body); } catch (e) {} }, 60);
  }
}

/* ---------- اشتراک ساعت‌ها ---------- */
function hoursPayload(mk) {
  const out = { type: 'hours-sync', mk, org: state.org, rows: [] };
  for (const p of activeStaff()) {
    const rec = punchesOf(mk, p.id) || {};
    const days = {};
    for (const dd of Object.keys(rec)) {
      const d = rec[dd];
      days[dd] = { pairs: d.pairs || [], dh: d.dh || 0, lv: !!d.lv, lvh: d.lvh || 0 };
    }
    const h = hoursRec(mk, p.id);
    out.rows.push({ code: p.code, name: p.name, rate: num(p.rate), days, excel: h.excel || 0, manual: h.manual || 0, extra: h.extra || 0 });
  }
  return out;
}

function sendHours() {
  const mk = document.getElementById('syncMonth').value;
  const body = JSON.stringify(hoursPayload(mk));
  let sent = 0;
  for (const p of chatState.peers) {
    try { Aramis.lanPost(p.ip, '/sync', body); sent++; } catch (e) {}
  }
  toast(sent ? `📤 برای ${money(sent)} دستگاه ارسال شد` : 'دستگاهی پیدا نشد — Wi-Fi مشترک و کلید چت را چک کن');
}

function askHours() {
  const body = JSON.stringify({ type: 'hours-request', from: chatState.name, mk: '' });
  for (const p of chatState.peers) {
    try { Aramis.lanPost(p.ip, '/sync', body); } catch (e) {}
  }
  toast('📥 درخواست ارسال شد — دستگاه‌های دیگر ساعت‌هایشان را می‌فرستند');
}

function applyIncomingHours(j) {
  if (j.type === 'hours-request') {
    // درخواست: کل ماه‌های داده را بفرست
    const months = dataMonths();
    const body = JSON.stringify({ type: 'hours-bulk', from: chatState.name, months: months.map(mk => hoursPayload(mk)) });
    const ip = j.ip;
    if (ip) { try { Aramis.lanPost(ip, '/sync', body); } catch (e) {} }
    return;
  }
  const rows = (j.type === 'hours-bulk') ? j.months : [j];
  let pending = 0;
  for (const pay of rows) {
    if (!pay || !pay.mk || !pay.rows) continue;
    for (const r of pay.rows) {
      if (!r.code) continue;
      pending++;
    }
  }
  // ذخیرهٔ پیشنهاد و نمایش dialog تأیید
  window.__pendingSync = rows;
  openSheet(`
    <h3>📥 دریافت ساعت‌ها</h3>
    <div class="muted">از دستگاه «${esc(j.from || j.org || 'ناشناس')}» — قبل از ثبت، مقایسه کن:</div>
    <div class="scroll mt" style="max-height:45vh">
      ${rows.map(pay => pay && pay.rows ? `
        <div class="grp-title">${mkTitle(pay.mk)} — ${money(pay.rows.length)} نفر</div>
        ${pay.rows.map(r => {
          const ex = personByCode(r.code);
          const dh = Object.values(r.days || {}).reduce((s, d) => {
            let s2 = num(d.dh);
            for (const pr of (d.pairs || [])) { const a = t2min(pr.i), b = t2min(pr.o); if (a !== null && b !== null && b > a) s2 += (b - a) / 60; }
            return Math.round(s2 * 100) / 100;
          }, 0);
          const mine = ex ? effHours(pay.mk, ex.id) : null;
          return `<div class="sline"><span>${esc(r.name)} (کد ${esc(r.code)})</span><span class="num">${hrs(dh)}${mine !== null ? ' <small class="muted">← مال من: ' + hrs(mine) + '</small>' : ' <span class="badge-warn">جدید</span>'}</span></div>`;
        }).join('')}` : '').join('')}
    </div>
    <div class="mt row">
      <button class="btn block" onclick="confirmSync()">✅ ثبت همه</button>
      <button class="btn sec block" onclick="closeModal()">رد کردن</button>
      <button class="btn sec block" onclick="saveSyncJson()">💾 ذخیره فایل</button>
    </div>`);
}

function confirmSync() {
  const rows = window.__pendingSync || [];
  let added = 0, updated = 0;
  for (const pay of rows) {
    if (!pay || !pay.mk || !pay.rows) continue;
    const mk = pay.mk;
    for (const r of pay.rows) {
      if (!r.code) continue;
      let p = personByCode(r.code);
      if (!p) {
        p = { id: uid(), code: r.code, name: r.name || ('پرسنل ' + r.code), rate: num(r.rate) || num(state.defaultRate), active: true };
        state.personnel.push(p); added++;
      }
      if (!p.name && r.name) p.name = r.name;
      if (num(r.rate) > 0 && num(p.rate) <= 0) p.rate = num(r.rate);
      state.hours[mk] = state.hours[mk] || {};
      const hrec = state.hours[mk][p.id] || {};
      if (num(r.excel) > 0) hrec.excel = num(r.excel);
      if (num(r.manual) > 0) hrec.manual = num(r.manual);
      if (num(r.extra) > 0) hrec.extra = num(r.extra);
      state.hours[mk][p.id] = hrec;
      const pre = (state.punches[mk] && state.punches[mk][p.id]) || {};
      const merged = Object.assign({}, pre);
      for (const [dd, d] of Object.entries(r.days || {})) {
        // فقط روزهایی که اینجا خالی/ناقص‌تر هستند جایگزین می‌شوند
        const cur = merged[dd];
        const curH = cur ? dayHours(cur) : 0;
        const newH = dayHours(d);
        if (!cur || (dayIssues(cur).filter(x => x.type !== 'empty').length && newH >= curH)) merged[dd] = d;
        else if (!cur) merged[dd] = d;
      }
      state.punches[mk] = state.punches[mk] || {};
      state.punches[mk][p.id] = merged;
      updated++;
    }
  }
  save(); closeModal(); render();
  toast(`✅ ثبت شد — ${money(added)} نفر جدید، ${money(updated)} رکورد`);
}

function saveSyncJson() {
  const js = JSON.stringify(window.__pendingSync || [], null, 1);
  const b64 = btoa(unescape(encodeURIComponent(js)));
  if (window.Aramis && Aramis.saveFile) toast(Aramis.saveFile('received-hours.json', 'application/json', b64));
  else { const a = document.createElement('a'); a.href = 'data:application/json;charset=utf-8,' + encodeURIComponent(js); a.download = 'received-hours.json'; a.click(); }
}
