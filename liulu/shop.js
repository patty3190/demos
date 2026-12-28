/* 店家後台：現場點餐、訂單、營業額、品項、設定。做法參考花吉雞蛋糕的店家頁。
   app.js 開頁時呼叫 Shop.init(工具)，之後訂單或設定有變動就呼叫 onOrders / onConfig。 */
const Shop = (() => {
  let X, orders = [], loaded = false, tab = 'orders', filter = 'live', on = false;
  let cart = [], who = '', note = '', got = 0, snooze = 0, lastNew = null, alertKey = '';
  let mode = 'day', date = '', demo = false, group = 'sign';
  const $ = (s, r = document) => r.querySelector(s);
  const sum = a => a.reduce((x, y) => x + y, 0);
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const LIVE = ['new', 'making', 'ready'];
  const ST = { new: '等你確認', making: '製作中', ready: '等客人拿', done: '已取餐', cancel: '已取消' };
  const NOTES = ['大約 20 分鐘好', '大約 30 分鐘好', '現在單比較多，大約 40 分鐘好', '到了請直接到櫃檯'];
  const REASONS = ['食材賣完了', '現在太忙，來不及做', '電話聯絡不到你', '今天提早打烊'];
  const srcOf = o => o.type === 'walk' ? '現場' : o.type === 'group' ? '揪團' : '線上';
  const bowlsOf = o => o.people.flatMap(p => p.bowls);

  /* ---------- 提示音 ---------- */
  let ac = null;
  const soundOn = () => ac?.state === 'running';
  async function unlock() { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') await ac.resume(); } catch (e) { } const b = $('#sound'); if (b) b.hidden = soundOn(); }
  function tone(f, t, d) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.6, t + .02); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d + .05); }
  function chime() { if (!soundOn()) return; const t = ac.currentTime; tone(1047, t, .35); tone(784, t + .35, .35); tone(1047, t + .7, .35); tone(784, t + 1.05, .5); }
  document.addEventListener('pointerdown', () => on && unlock());
  setInterval(() => { if (on && Date.now() > snooze && pend().length) { showAlert(); chime(); } }, 3000);   // 沒處理就每 3 秒響一次

  /* ---------- 新訂單提醒 ---------- */
  const pend = () => orders.filter(o => o.status === 'new').sort((a, b) => a.at - b.at);
  function showAlert() {
    const p = pend(), d = $('#alert');
    if (!on || !p.length || Date.now() < snooze || $('#sheet').open) { if (d.open) d.close(); alertKey = ''; return; }
    const k = p[0].id + p.length; if (d.open && k === alertKey) return; alertKey = k;
    d.innerHTML = `<h2 id="alertT"><svg viewBox="0 0 24 24" width="30" height="30" fill="currentColor" aria-hidden="true"><path d="M12 2a2 2 0 0 0-2 2v.6A6.5 6.5 0 0 0 5.500 11v5L3.500 18.500v1h17v-1L18.500 16v-5A6.500 6.500 0 0 0 14 4.600V4a2 2 0 0 0-2-2ZM9.500 20.500a2.500 2.500 0 0 0 5 0Z"/></svg>新的${srcOf(p[0])}訂單！</h2><div class="in">${card(p[0], true)}</div>${p.length > 1 ? `<p><b>後面還有 ${p.length - 1} 筆等你確認</b></p>` : ''}`;
    if (!d.open) d.showModal();
  }

  /* ---------- 訂單卡 ---------- */
  function due(o) {
    if (!o.pickup || o.status !== 'making') return '';
    const m = Math.round((o.pickup - Date.now()) / 6e4);
    return m <= 25 ? '<span class="tag on">該開始做了</span>' : '<span class="tag">還不用做</span>';
  }
  function card(o, inAlert) {
    const bs = bowlsOf(o), n = X.count(bs), prep = {}; let k = 0;
    bs.forEach(b => { [b.noodle, ...(b.veg || [])].filter(Boolean).forEach(x => prep[x] = (prep[x] || 0) + b.qty); b.items.forEach(i => prep[i.n] = (prep[i.n] || 0) + i.q * b.qty); });
    const id = X.esc(o.id), b = (a, t, c = '') => `<button class="btn ${c}" data-s="${a}" data-id="${id}">${t}</button>`;
    const act = {
      new: b('accept', '接單，開始做', 'main grow') + b('acceptNote', '接單並留言') + (inAlert ? '<button class="btn" data-s="snooze">1 分鐘後再提醒</button>' : '') + b('cancel', '不接'),
      making: b('ready', '做好了', 'main grow') + (o.type === 'walk' ? '' : b('acceptNote', '留言給客人')) + b('cancel', '取消'),
      ready: b('done', o.paid ? '客人拿走了' : `客人拿走了，收 ${X.money(o.total)}`, 'main grow') + b('cancel', '沒來拿')
    }[o.status] || '';
    const pbtn = inAlert ? '' : b('preview', '印單');
    return `<article class="card ord ${o.status}"><div class="row"><h2 class="grow">${X.noText(o)}</h2><span class="tag">${srcOf(o)}</span><span class="tag ${o.status === 'new' ? 'on' : ''}">${ST[o.status]}</span>${due(o)}</div>
      <p><b>${o.type === 'walk' ? '現場等餐' : o.pickup ? X.when(o.pickup) + ' 取餐' : '盡快取餐'}</b><span class="mute">　${X.when(o.at)} 下單</span>${o.type === 'group' ? `<br>揪團：${X.esc(o.title)}，${o.people.length} 人` : ''}${o.name || o.phone ? `<br>${X.esc(o.name)}　${X.esc(o.phone || '')}` : ''}</p>
      ${o.note ? `<span class="note">整單備註：${X.esc(o.note)}</span>` : ''}
      <ul class="list">${bs.map(b => { const f = k + 1; k += b.qty; return `<li><span class="tag">第 ${f}${b.qty > 1 ? `–${k}` : ''} 碗，共 ${n} 碗</span>${X.bowlHTML(b)}</li>`; }).join('')}</ul>
      <details><summary>整單備料</summary><p>${Object.entries(prep).map(([a, c]) => `${X.esc(a)} ×${c}`).join('、')}</p></details>
      ${o.shopNote ? `<span class="note">已留言：${X.esc(o.shopNote)}</span>` : ''}${o.reason ? `<span class="note">取消原因：${X.esc(o.reason)}</span>` : ''}
      <div class="total"><span>${o.paid ? '已收現金' : o.status === 'cancel' ? '不用收錢' : '還沒收錢'}</span><span class="num">${X.money(o.total)}</span></div><div class="row">${act}${pbtn}</div></article>`;
  }
  const upd = (id, p) => X.db().update('orders', id, p).catch(X.fail);

  /* ---------- 出單：出單機的 IP 只記在這台平板 ---------- */
  const pr = () => ({ host: '', auto: true, bowl: true, ...X.prefs.get('liulu_printer') });
  const savePr = p => X.prefs.set('liulu_printer', { ...pr(), ...p });
  const kindsOf = o => ['detail', ...(pr().bowl ? ['bowl'] : []), ...(o.type === 'walk' ? ['number'] : [])];
  let fails = [], pv = null;
  async function doPrint(o, kinds) {
    X.toast(`${X.noText(o)} 列印中…`);
    try { const x = await Print.send(pr().host, o, kinds); X.toast(`${X.noText(o)} 已印出${x?.lowPaper ? '，紙快用完了' : ''}`); }
    catch (e) { fails.push({ o, kinds, msg: (e.done ? `前 ${e.done} 張已印出，後面沒印。` : '') + e.message }); drawFail(); }
  }
  const autoPrint = o => { if (pr().auto && Print.cleanHost(pr().host)) doPrint(o, kindsOf(o)); };
  function drawFail() { const f = fails[0], b = $('#pfail'); if (b) b.innerHTML = f ? `<div class="err row"><span class="grow">${X.noText(f.o)} 沒有印好：${X.esc(f.msg)}${fails.length > 1 ? `（還有 ${fails.length - 1} 筆）` : ''}</span><button class="btn sm" data-s="retry">重印</button><button class="btn sm" data-s="skip">略過</button></div>` : ''; }
  function preview(o) {
    pv = o; const has = !!Print.cleanHost(pr().host), k = kindsOf(o);
    X.sheet(`<h2 id="sheetT">印單 ${X.noText(o)}</h2><p class="mute">${has ? '' : '還沒設定出單機，先看印出來的樣子。'}</p><div class="slips"></div><div class="row"><button type="button" class="btn" data-a="closeSheet">關閉</button>${[['detail', '只印整單'], ['bowl', '只印每碗'], ['number', '只印號碼單']].filter(x => x[0] !== 'number' || o.type === 'walk').map(([v, t]) => `<button type="button" class="btn" data-s="print" data-id="${v}" ${has ? '' : 'disabled'}>${t}</button>`).join('')}<button type="button" class="btn main" data-s="print" data-id="${k.join()}" ${has ? '' : 'disabled'}>全部印</button></div>`);
    const box = $('#sheet .slips'); Print.slips(o, k).forEach(({ name, canvas }) => { const f = document.createElement('figure'), c = document.createElement('figcaption'); c.textContent = name; f.append(c, canvas); box.append(f); });
  }

  /* ---------- 營業額：只算收到錢的訂單，算在收錢那一天 ---------- */
  function summary(list) {
    const t = { rev: 0, n: 0, bowls: 0, src: { 現場: 0, 線上: 0, 揪團: 0 }, items: {}, hours: {}, days: {}, cancel: 0, wait: 0 };
    for (const o of list) {
      if (o.status === 'cancel') { t.cancel++; continue; }
      if (!o.paid) { t.wait += o.total; continue; }
      t.rev += o.total; t.n++; t.src[srcOf(o)] += o.total; t.days[o.payDay] = (t.days[o.payDay] || 0) + o.total;
      const h = new Date(o.paidAt).getHours(); t.hours[h] = (t.hours[h] || 0) + o.total;
      const add = (n, q, m) => { const x = t.items[n] ||= [0, 0]; x[0] += q; x[1] += m; };
      for (const b of bowlsOf(o)) { t.bowls += b.qty; if (b.kind === 'set') add(b.name, b.qty, b.price * b.qty); else b.items.forEach(i => add(i.n, i.q * b.qty, i.p * i.q * b.qty)); }
    }
    return t;
  }
  let demoOrders = null;
  function demoData() { // 只在畫面上產生，不會存進資料庫
    if (demoOrders) return demoOrders;
    let s = 7; const r = () => (s = s * 16807 % 2147483647) / 2147483647, out = [], all = GROUPS.flatMap(g => g.items);
    for (let d = 0; d < 90; d++) {
      const day = new Date(); day.setDate(day.getDate() - d); if (!HOURS[day.getDay()]) continue;
      for (let i = 0, n = 14 + Math.floor(r() * 14) + (day.getDay() % 5 ? 0 : 8); i < n; i++) {
        const h = [14, 15, 16, 17, 17, 18, 18, 18, 19, 19, 20, 21][Math.floor(r() * 12)]; if (!d && h > new Date().getHours()) continue;
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, Math.floor(r() * 60)), type = ['walk', 'walk', 'walk', 'solo', 'solo', 'group'][Math.floor(r() * 6)];
        const bowls = Array.from({ length: type === 'group' ? 3 + Math.floor(r() * 4) : 1 }, () => { if (r() < .35) { const x = SETS[Math.floor(r() * SETS.length)]; return { kind: 'set', name: x.n, price: x.p, qty: 1, items: [] }; } const items = Array.from({ length: 4 + Math.floor(r() * 3) }, () => { const it = all[Math.floor(r() * r() * all.length)]; return { n: it.n, p: it.p, q: 1 }; }); return { kind: 'bowl', price: sum(items.map(i => i.p)), qty: 1, items }; });
        out.push({ type, status: 'done', paid: true, paidAt: +at, payDay: dayKey(at), total: sum(bowls.map(b => b.price)), people: [{ bowls }] });
      }
    }
    return demoOrders = out;
  }
  function salesHTML() {
    date ||= dayKey(new Date());
    const src = demo ? demoData() : orders, span = { day: 1, d7: 7, d30: 30, d90: 90 }[mode], end = mode === 'day' ? new Date(date + 'T00:00') : new Date();
    const keys = Array.from({ length: span }, (_, i) => { const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - span + 1 + i); return dayKey(d); });
    const has = new Set(keys), t = summary(src.filter(o => has.has(o.payDay || o.day)));
    const top = Object.entries(t.items).sort((a, b) => b[1][1] - a[1][1] || b[1][0] - a[1][0]).slice(0, 15), mx = Math.max(1, ...top.map(x => x[1][1]));
    let bars;
    if (mode === 'day') { const hs = Object.keys(t.hours).map(Number), a = Math.min(14, ...hs), z = Math.max(21, ...hs); bars = Array.from({ length: z - a + 1 }, (_, i) => [`${a + i}:00`, t.hours[a + i] || 0]); }
    else if (mode === 'd90') { bars = []; for (let i = 0; i < keys.length; i += 7) { const w = keys.slice(i, i + 7); bars.push([`${+w[0].slice(5, 7)}/${+w[0].slice(8)} 起`, sum(w.map(k => t.days[k] || 0))]); } }
    else bars = keys.map(k => [`${+k.slice(5, 7)}/${+k.slice(8)}（${'日一二三四五六'[new Date(k + 'T00:00').getDay()]}）`, t.days[k] || 0, k]);
    const bm = Math.max(1, ...bars.map(b => b[1]));
    const chart = `<div class="bars">${bars.map(([l, v, k]) => `<${k ? `button data-s="toDay" data-id="${k}"` : 'div'} class="b"><span>${l}</span><i><u style="width:${v / bm * 100}%"></u></i><span class="num">${X.money(v)}</span></${k ? 'button' : 'div'}>`).join('')}</div>`;
    return `<div class="row"><div class="chips">${[['day', '單日'], ['d7', '最近 7 天'], ['d30', '最近 30 天'], ['d90', '最近 90 天']].map(([v, n]) => `<label><input type="radio" name="smode" value="${v}" ${mode === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>${mode === 'day' ? `<input type="date" id="sDate" value="${date}" aria-label="選日期" style="width:auto">` : ''}</div>
      ${demo ? '<p class="err">這是示範數字，不是店裡真的營業額。<button class="btn sm" data-s="demoOff" style="color:inherit;border-color:currentColor;margin-inline-start:8px">看真的數字</button></p>' : ''}
      <div class="kpi"><div class="big"><span>營業額</span><b class="num">${X.money(t.rev)}</b><span>${mode === 'day' ? `${t.n} 筆訂單` : `平均一天 ${X.money(Math.round(t.rev / Math.max(1, Object.keys(t.days).length)))}`}</span></div>
      <div><span>訂單</span><b class="num">${t.n} 筆</b><span class="mute">取消 ${t.cancel} 筆</span></div><div><span>賣出</span><b class="num">${t.bowls} 碗</b><span class="mute">一筆平均 ${X.money(Math.round(t.rev / Math.max(1, t.n)))}</span></div>
      <div><span>來源</span>${Object.entries(t.src).map(([a, v]) => `<span class="row"><span class="grow">${a}</span><strong class="num">${X.money(v)}</strong></span>`).join('')}</div></div>
      ${t.wait ? `<p class="mute">另外有 ${X.money(t.wait)} 還沒收到錢，收到後才會算進來。</p>` : ''}
      ${t.n ? `<div class="cols"><div class="card"><h2>${mode === 'day' ? '各時段' : mode === 'd90' ? '每週' : '每天'}</h2>${mode === 'd7' || mode === 'd30' ? '<p class="mute small">點一天看當天明細</p>' : ''}${chart}</div>
      <div class="card"><h2>賣最多的品項</h2><p class="mute small">照金額排，麵和配料分開算</p><div class="bars">${top.map(([n, [q, m]]) => `<div class="b"><span>${X.esc(n)} ×${q}</span><i><u style="width:${m / mx * 100}%"></u></i><span class="num">${X.money(m)}</span></div>`).join('')}</div></div></div>`
        : `<div class="card"><p class="mute">這段時間還沒有收到錢的訂單。訂單按「客人拿走了」或現場結帳後，就會算進來。</p>${demo ? '' : '<button class="btn" data-s="demoOn">先看示範數字</button>'}</div>`}`;
  }

  /* ---------- 現場點餐 ---------- */
  function walkHTML() {
    const t = X.bowlsTotal(cart);
    return `<div class="walk"><div class="stack" style="margin:0"><button class="btn main wide" data-a="bowl" style="min-height:84px;font-size:22px">自己配一碗</button><h2>精選套餐</h2>
      <div class="sets">${SETS.filter(s => !s.off).map(s => `<button data-a="set" data-id="${X.esc(s.n)}"><b>${X.esc(s.n)}</b><b class="num">${X.money(s.p)}</b></button>`).join('')}</div></div>
      <div class="card side"><h2>這筆訂單</h2><label class="f">客人稱呼（可不填）<input type="text" id="wWho" maxlength="16" value="${X.esc(who)}" placeholder="例如：黃小姐" autocomplete="off"></label>
      <label class="f">整單備註<input type="text" id="wNote" maxlength="80" value="${X.esc(note)}" placeholder="例如：要袋子" autocomplete="off"></label>
      ${cart.length ? `<ul class="list">${cart.map(b => `<li>${X.bowlHTML(b, `<div class="row"><button class="btn sm" data-a="edit" data-id="${b.id}">修改</button><button class="btn sm" data-a="copy" data-id="${b.id}">再來一碗</button><button class="btn sm" data-s="wdel" data-id="${b.id}">刪除</button></div>`)}</li>`).join('')}</ul>
      <div class="total"><span>${X.count(cart)} 碗</span><span class="num">${X.money(t)}</span></div>
      <div class="chips" aria-label="收多少錢">${[...new Set([t, ...[100, 500, 1000, 2000].filter(v => v > t)])].map(v => `<label><input type="radio" name="got" value="${v}" ${got === v ? 'checked' : ''}><span>${v === t ? '剛好' : X.money(v)}</span></label>`).join('')}</div>
      <p id="change" style="font-size:20px;font-weight:700">${got > t ? '找 ' + X.money(got - t) : ''}</p>
      <div class="row"><button class="btn" data-s="wclear">清除</button><button class="btn main grow" data-s="wpay">收錢，開始做</button></div>` : '<p class="mute">點左邊的餐點加入。</p>'}</div></div>`;
  }

  /* ---------- 品項 ---------- */
  function itemsHTML() {
    const c = X.cfg(), sold = X.soldout(), isSet = group === 'set', list = isSet ? SETS : GROUPS.find(g => g.id === group).all;
    return `<p class="mute">改了會馬上存，客人那邊也會跟著變。「今天賣完」隔天會自動恢復，「上架」關掉就一直不出現。</p>
      <div class="chips">${[{ id: 'set', name: '套餐' }, ...GROUPS].map(g => `<label><input type="radio" name="igrp" value="${g.id}" ${group === g.id ? 'checked' : ''}><span>${g.name}</span></label>`).join('')}</div>
      <div class="card"><ul class="list prod">${list.map(i => `<li data-n="${X.esc(i.n)}" class="${i.off ? 'off' : ''}"><b>${X.esc(i.n)}</b><label class="pr">$<input type="number" inputmode="numeric" min="0" max="9999" value="${i.p}" data-p="1" aria-label="${X.esc(i.n)}的價格"></label>
        <label class="pay"><input type="checkbox" class="big" data-sold="1" ${sold.includes(i.n) ? 'checked' : ''}>今天賣完</label><label class="pay"><input type="checkbox" class="big" data-on="1" ${i.off ? '' : 'checked'}>上架</label>${i.own ? `<button class="btn sm" data-s="idel" data-id="${X.esc(i.n)}">刪除</button>` : ''}</li>`).join('')}</ul></div>
      ${isSet ? '' : `<form class="card" id="addItem"><h2>新增${GROUPS.find(g => g.id === group).name}品項</h2><div class="row"><input type="text" id="nName" maxlength="20" placeholder="品名" aria-label="品名" class="grow"><input type="number" id="nPrice" inputmode="numeric" min="0" max="9999" placeholder="價格" aria-label="價格" style="width:110px"><button class="btn main">新增</button></div><p class="err" role="alert"></p></form>`}`;
  }

  /* ---------- 設定 ---------- */
  function setHTML() {
    const c = X.cfg();
    return `<div class="cols"><div class="card"><h2>營業時間</h2><ul class="list hrs">${[1, 2, 3, 4, 5, 6, 0].map(d => { const h = HOURS[d]; return `<li data-d="${d}"><label class="pay"><input type="checkbox" class="big" data-open="1" ${h ? 'checked' : ''}>週${'日一二三四五六'[d]}</label>${h ? `<span class="row"><input type="time" data-h="0" value="${h[0]}" aria-label="開始"> 到 <input type="time" data-h="1" value="${h[1]}" aria-label="結束"></span>` : '<span class="mute">公休</span>'}</li>`; }).join('')}</ul>
      <label class="f">打烊前幾分鐘停止「盡快取餐」<input type="number" id="lastMin" min="0" max="180" step="5" value="${c.lastMin ?? 30}" style="width:120px"></label></div>
      <div class="stack" style="margin:0"><div class="card"><h2>提示音</h2><p>有新的線上訂單時，畫面會閃橘色並一直響，到你按「接單」、「不接」或「1 分鐘後再提醒」為止。</p><p class="mute">平板要停在店家頁、螢幕不要關，聲音才會響。</p><button class="btn" data-s="test">試聽提示音</button></div>
      <div class="card"><h2>出單機</h2><p class="mute">EPSON 80mm 感熱出單機，和平板連同一個 Wi-Fi。這裡的設定只存在這台平板。</p>${window.claude ? '<p class="note">試用版只能預覽單子。要等正式網址做好，才能真的印出來。</p>' : ''}<label class="f">出單機 IP 位址<input type="text" id="pHost" value="${X.esc(pr().host)}" placeholder="例如：192.168.1.50" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
      <label class="pay"><input type="checkbox" class="big" data-pr="auto" ${pr().auto ? 'checked' : ''}>接單或現場結帳後自動印</label><label class="pay"><input type="checkbox" class="big" data-pr="bowl" ${pr().bowl ? 'checked' : ''}>每碗各印一張，貼在碗上</label>
      <button class="btn" data-s="testPrint">預覽和試印</button></div>
      <div class="card"><h2>試一筆線上訂單</h2><p>會加一筆示範訂單，看提醒長什麼樣子。</p><button class="btn main" data-s="fake">模擬一筆線上訂單</button></div></div></div>`;
  }

  /* ---------- 畫面 ---------- */
  const online = () => X.cfg().online !== false;
  function head() {
    const n = orders.filter(o => LIVE.includes(o.status)).length;
    return `<div class="sh"><div class="brand">${X.MARK}<span>六滷店家</span></div><nav aria-label="店家功能">${[['walk', '現場點餐'], ['orders', '訂單'], ['sales', '營業額'], ['items', '品項'], ['set', '設定']].map(([v, t]) => `<button data-s="tab" data-id="${v}" ${tab === v ? 'aria-current="page"' : ''}>${t}${v === 'orders' && n ? `<em>${n}</em>` : ''}</button>`).join('')}</nav>
      <button class="sw" data-s="online" role="switch" aria-checked="${online()}">線上接單<i></i>${online() ? '開' : '關'}</button><button class="swap" data-a="go" data-id="home">客人頁<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div>`;
  }
  function body() {
    if (tab === 'walk') return walkHTML();
    if (tab === 'items') return itemsHTML();
    if (tab === 'set') return setHTML();
    if (!loaded) return '<p>讀取中…</p>';
    if (tab === 'sales') return salesHTML();
    const today = dayKey(new Date()), F = { live: o => LIVE.includes(o.status), done: o => o.status === 'done' && (o.payDay || o.day) === today, cancel: o => o.status === 'cancel' && o.day === today };
    const l = orders.filter(F[filter]).sort((a, b) => filter === 'live' ? (b.status === 'new') - (a.status === 'new') || (a.pickup || a.at + 12e5) - (b.pickup || b.at + 12e5) : b.at - a.at);
    return `<div class="chips">${[['live', '進行中'], ['done', '今天已取餐'], ['cancel', '今天取消']].map(([v, t]) => `<label><input type="radio" name="ofil" value="${v}" ${filter === v ? 'checked' : ''}><span>${t} ${orders.filter(F[v]).length}</span></label>`).join('')}</div>
      ${l.length ? `<div class="olist">${l.map(o => card(o)).join('')}</div>` : `<div class="card"><p class="mute">${filter === 'live' ? '目前沒有訂單。有人下單會自動跳出來並響提示音。' : '還沒有訂單。'}</p></div>`}`;
  }
  function drawHead() { $('#bar').innerHTML = head(); const p = pend().length; $('#pend').innerHTML = p ? `<button data-s="wake">有 ${p} 筆線上訂單等你確認，點這裡處理</button>` : online() ? '' : '<p>線上接單已關閉，客人現在不能下單。</p>'; $('#pend').className = p ? 'hot' : ''; }
  function drawBody() {
    const o = [...document.querySelectorAll('#sbody details[open]')].map(d => d.closest('.ord')?.querySelector('h2').textContent);
    $('#sbody').innerHTML = body();
    document.querySelectorAll('#sbody .ord').forEach(a => { if (o.includes(a.querySelector('h2').textContent)) a.querySelector('details').open = true; });
  }
  function render() { $('#main').innerHTML = `<div id="pend" role="status"></div><div id="pfail" role="alert"></div><div class="sw-wrap" id="sbody"></div><button class="btn main" id="sound" ${soundOn() ? 'hidden' : ''}>點一下開啟提示音</button>`; $('#foot').innerHTML = ''; drawHead(); drawBody(); drawFail(); }
  const typing = () => { const a = document.activeElement; return a && a.closest('#sbody') && /INPUT|TEXTAREA/.test(a.tagName) && !/radio|checkbox/.test(a.type); };

  /* ---------- 動作 ---------- */
  const find = id => orders.find(o => o.id === id);
  const S = {
    tab: b => { tab = b.dataset.id; render(); scrollTo(0, 0); },
    online: async () => { const v = !online(); if (await X.saveCfg({ online: v })) X.toast(v ? '線上接單已開啟' : '線上接單已關閉'); },
    wake: () => { snooze = 0; alertKey = ''; showAlert(); }, snooze: () => { snooze = Date.now() + 6e4; showAlert(); },
    accept: b => { const o = find(b.dataset.id); return X.db().update('orders', o.id, { status: 'making' }).then(() => { X.toast('已接單'); autoPrint(o); }).catch(X.fail); },
    acceptNote(b) {
      const o = find(b.dataset.id); $('#alert').close();
      X.sheet(`<h2 id="sheetT">留言給${X.esc(o.name || '客人')}</h2><div class="chips">${NOTES.map(n => `<button type="button" class="btn sm" data-s="fill">${n}</button>`).join('')}</div><label class="f">客人會在訂單頁看到<textarea id="sTxt" maxlength="80">${X.esc(o.shopNote || '')}</textarea></label>${X.acts(o.status === 'new' ? '接單並留言' : '送出留言')}`, async () => {
        const t = $('#sTxt').value.trim(); if (!t) throw new Error('請寫留言'); await X.db().update('orders', o.id, { shopNote: t, ...(o.status === 'new' ? { status: 'making' } : {}) }); if (o.status === 'new') autoPrint(o); });
    },
    cancel(b) {
      const o = find(b.dataset.id); $('#alert').close();
      X.sheet(`<h2 id="sheetT">取消 ${X.noText(o)}</h2><p>${o.type === 'walk' ? (o.paid ? `記得退 ${X.money(o.total)} 給客人，營業額會扣掉。` : '') : `客人會看到原因。最好也打電話說一聲：${X.esc(o.phone)}`}</p><div class="chips">${(o.status === 'ready' ? ['客人沒來拿', ...REASONS] : REASONS).map(n => `<button type="button" class="btn sm" data-s="fill">${n}</button>`).join('')}</div><label class="f">原因<textarea id="sTxt" maxlength="80"></textarea></label>${X.acts('確定取消這筆')}`, async () => {
        const t = $('#sTxt').value.trim(); if (!t) throw new Error('請寫原因'); await X.db().update('orders', o.id, { status: 'cancel', reason: t }); });
    },
    fill: b => { $('#sTxt').value = b.textContent; },
    ready: b => upd(b.dataset.id, { status: 'ready' }),
    done: b => { const o = find(b.dataset.id); return upd(o.id, { status: 'done', ...(o.paid ? {} : { paid: true, paidAt: Date.now(), payDay: dayKey(new Date()) }) }); },
    wdel: b => { cart = cart.filter(x => x.id !== b.dataset.id); got = 0; drawBody(); },
    wclear: () => { cart = []; who = note = ''; got = 0; drawBody(); },
    async wpay(b) {
      b.disabled = true;
      try { const o = await X.placeOrder(X.uid(10), { type: 'walk', name: who.trim(), phone: '', note: note.trim(), pickup: 0, people: [{ name: who.trim(), bowls: cart }], total: X.bowlsTotal(cart), status: 'making', paid: true, paidAt: Date.now(), payDay: dayKey(new Date()) }); const c = got - o.total; X.toast(`${X.noText(o)} 收 ${X.money(o.total)}${c > 0 ? `，找 ${X.money(c)}` : ''}`); S.wclear(); autoPrint(o); }
      catch (e) { X.fail(e); b.disabled = false; }
    },
    preview: b => preview(find(b.dataset.id)),
    print: b => { const o = pv; $('#sheet').close(); doPrint(o, b.dataset.id.split(',')); },
    retry: () => { const f = fails.shift(); drawFail(); doPrint(f.o, f.kinds); }, skip: () => { fails.shift(); drawFail(); },
    testPrint: () => preview(sample()),
    toDay: b => { mode = 'day'; date = b.dataset.id; drawBody(); scrollTo(0, 0); },
    demoOn: () => { demo = true; if (mode === 'day') mode = 'd30'; drawBody(); }, demoOff: () => { demo = false; drawBody(); },
    idel: b => { const m = menu(); m.add = m.add.filter(i => i.n !== b.dataset.id); delete m.over[b.dataset.id]; X.saveCfg({ menu: m }).then(drawBody); },
    test: async () => { await unlock(); chime(); X.toast(soundOn() ? '有聽到叮咚聲嗎？沒有的話請調大音量' : '這台裝置擋住了聲音，請再按一次'); },
    async fake() { await unlock(); const { id, no, at, status, ...o } = sample(); X.placeOrder(X.uid(10), { ...o, type: 'solo', phone: '0900000000' }).catch(X.fail); }
  };
  function sample() {
      const it = l => l.map(n => ({ n, p: GROUPS.flatMap(g => g.all).find(i => i.n === n)?.p || 0, q: 1 })), items = it(['王子麵', '高麗菜', '招牌鴨血', '蛋餃']);
      const b = { id: X.uid(), kind: 'bowl', name: '自選麻辣燙', spice: '提味小辣', soup: '黃金高湯', custom: [], noodle: '', veg: [], items, qty: 1, price: sum(items.map(i => i.p)), note: '不要加蔥', who: '示範客人' };
      return { id: 'sample', no: 1, at: Date.now(), status: 'making', type: 'walk', name: '示範客人', pickup: 0, people: [{ name: '示範客人', bowls: [b] }], total: b.price };
  }
  const menu = () => { const m = X.cfg().menu || {}; return { over: { ...m.over }, add: [...(m.add || [])] }; };
  document.addEventListener('click', e => { const b = e.target.closest('[data-s]'); if (!b || b.disabled || !on) return; if (!X.db()) return X.toast('還在連線，請等一下'); S[b.dataset.s]?.(b); });
  document.addEventListener('input', e => { if (e.target.id === 'wWho') who = e.target.value; if (e.target.id === 'wNote') note = e.target.value; });
  document.addEventListener('change', async e => {
    if (!on) return; const t = e.target;
    if (t.name === 'ofil') { filter = t.value; return drawBody(); }
    if (t.name === 'smode') { mode = t.value; return drawBody(); }
    if (t.id === 'sDate' && t.value) { date = t.value; return drawBody(); }
    if (t.name === 'igrp') { group = t.value; return drawBody(); }
    if (t.name === 'got') { got = +t.value; $('#change').textContent = got > X.bowlsTotal(cart) ? '找 ' + X.money(got - X.bowlsTotal(cart)) : ''; return; }
    if (t.id === 'pHost') { t.value = Print.cleanHost(t.value); savePr({ host: t.value }); return X.toast('出單機設定已存'); }
    if (t.dataset.pr) return savePr({ [t.dataset.pr]: t.checked });
    if (t.id === 'lastMin') return X.saveCfg({ lastMin: Math.max(0, Math.min(180, +t.value || 0)) });
    const li = t.closest('#sbody li'); if (!li) return;
    if (li.dataset.d !== undefined) {
      const h = HOURS.map(x => x && [...x]), d = +li.dataset.d;
      if (t.dataset.open) h[d] = t.checked ? ['14:00', '22:30'] : null; else { h[d][+t.dataset.h] = t.value; if (!t.value || h[d][0] >= h[d][1]) { X.toast('結束要晚於開始，沒有存'); return drawBody(); } }
      if (await X.saveCfg({ hours: h.map(x => x ? x.join('-') : '') })) { drawBody(); X.toast('營業時間已存'); } return;
    }
    const n = li.dataset.n;
    if (t.dataset.sold) { const s = X.soldout(), l = t.checked ? [...s, n] : s.filter(x => x !== n); return X.saveCfg({ soldout: l, soldDay: dayKey(new Date()) }); }
    const m = menu(), o = m.over[n] = { ...m.over[n] };
    if (t.dataset.p) { const v = Math.round(+t.value); if (t.value === '' || !(v >= 0 && v <= 9999)) { X.toast('價格不對，沒有存'); return drawBody(); } o.p = v; if (await X.saveCfg({ menu: m })) X.toast(`${n} 改成 ${X.money(v)}`); }
    if (t.dataset.on) { o.off = !t.checked; li.classList.toggle('off', o.off); await X.saveCfg({ menu: m }); }
  });
  document.addEventListener('submit', async e => {
    if (e.target.id !== 'addItem') return; e.preventDefault();
    const n = $('#nName').value.trim(), v = $('#nPrice').value, er = $('#addItem .err');
    if (!n) return er.textContent = '請填品名'; if (v === '' || !(+v >= 0 && +v <= 9999)) return er.textContent = '請填價格';
    if (GROUPS.some(g => g.all.some(i => i.n === n)) || SETS.some(s => s.n === n)) return er.textContent = '已經有同名的品項了';
    const m = menu(); m.add.push({ g: group, n, p: Math.round(+v) }); if (await X.saveCfg({ menu: m })) { document.activeElement.blur(); drawBody(); X.toast(`已新增${n}`); }
  });

  return {
    init(x) { X = x; $('#alert').addEventListener('cancel', e => { e.preventDefault(); S.snooze(); }); $('#sheet').addEventListener('close', () => on && showAlert()); },
    enter() { on = true; loaded = false; lastNew = null; document.body.classList.add('shop'); render(); try { navigator.wakeLock?.request('screen').catch(() => { }); } catch (e) { } },
    leave() { on = false; document.body.classList.remove('shop'); $('#pend')?.remove(); if ($('#alert').open) $('#alert').close(); },
    render: () => { if (typing()) drawHead(); else { drawHead(); drawBody(); } },
    onOrders(r, fresh) {
      orders = r; if (r.length || fresh) loaded = true;
      const n = pend().length; if (lastNew !== null ? n > lastNew : n) { snooze = 0; chime(); try { navigator.vibrate?.([300, 100, 300]); } catch (e) { } } lastNew = n;
      drawHead(); if (tab === 'orders' || tab === 'sales') drawBody(); showAlert();
    },
    cart: () => cart, setCart: c => { cart = c; got = 0; drawBody(); }
  };
})();
