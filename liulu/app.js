/* 六滷點餐：客人的畫面與流程（店家後台在 shop.js）
   路由：#home  #menu 自己點  #g-代碼 揪團  #o-編號 我的訂單  #shop 店家接單 */
{
  // 試用頁的固定網址。放到自己的網域時會自動用目前網址
  const PUBLIC_URL = window.claude ? 'https://claude.ai/artifact/UECGtX2KxVLzidqVnNLmrb' : '';

  const $ = (s, r = document) => r.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = n => '$' + Number(n || 0).toLocaleString('en-US');
  const uid = (n = 8) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
  const pad = n => String(n).padStart(2, '0');
  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const toInput = d => `${dayKey(d)}T${hm(d)}`;
  const when = ms => { const d = new Date(ms), t = dayKey(d) === dayKey(new Date()); return (t ? '今天 ' : `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`) + hm(d); };
  const pickText = p => p ? when(p) : '盡快取餐';
  const sum = a => a.reduce((x, y) => x + y, 0);
  const bowlsTotal = bs => sum(bs.map(b => b.price * b.qty));
  const count = bs => sum(bs.map(b => b.qty));

  const P = Store.prefs;
  const me = P.get('liulu_me') || { id: uid(10), name: '', phone: '' };
  const saveMe = o => { Object.assign(me, o); P.set('liulu_me', me); };
  saveMe({});
  let cart = P.get('liulu_cart') || [];
  const saveCart = () => P.set('liulu_cart', cart);

  let db = null, unsubs = [], V = {}, soldout = [], cfg = {}, draft = null, busy = false;
  // 單號：現場 001、線上和揪團 L001
  const noText = o => (o.type === 'walk' ? '' : 'L') + String(o.no).padStart(3, '0');

  /* ---------- 店家設定：把後台改過的價格、上下架、營業時間套到菜單 ---------- */
  GROUPS.forEach(g => g.base = g.items); SETS.forEach(s => s.base = s.p);
  const baseHours = HOURS.map(h => h);
  function applyCfg(c) {
    cfg = c || {}; const over = cfg.menu?.over || {}, add = cfg.menu?.add || [];
    for (const g of GROUPS) {
      g.all = [...g.base, ...add.filter(i => i.g === g.id).map(i => ({ n: i.n, p: i.p, own: true }))].map(i => ({ ...i, p: over[i.n]?.p ?? i.p, off: !!over[i.n]?.off }));
      g.items = g.all.filter(i => !i.off);
    }
    SETS.forEach(s => { s.p = over[s.n]?.p ?? s.base; s.off = !!over[s.n]?.off; });
    HOURS.splice(0, 7, ...(cfg.hours ? cfg.hours.map(h => h ? h.split('-') : null) : baseHours));
    soldout = cfg.soldDay === dayKey(new Date()) ? cfg.soldout || [] : [];
  }
  applyCfg({});
  async function saveCfg(patch) {
    const { id, ...old } = await db.get('config', 'shop').catch(() => null) || cfg, next = { ...old, ...patch };
    try { applyCfg(next); render(); await db.set('config', 'shop', next); return true; } catch (e) { applyCfg(old); render(); fail(e); return false; }
  }
  const online = () => cfg.online !== false;
  function hoursText() {
    const on = [1, 2, 3, 4, 5, 6, 0].filter(d => HOURS[d]), off = [1, 2, 3, 4, 5, 6, 0].filter(d => !HOURS[d]), w = l => l.map(d => '週' + '日一二三四五六'[d]).join('、');
    if (!on.length) return '目前全部公休';
    const same = {}; on.forEach(d => (same[HOURS[d].join(' 到 ')] ||= []).push(d));
    const ks = Object.keys(same); return (ks.length === 1 ? ks[0] : ks.map(k => `${w(same[k])} ${k}`).join('；')) + (off.length ? `，${w(off)}公休` : '');
  }

  const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); };
  const fail = e => { console.error(e); toast(e?.code === 'invalid_argument' ? '你目前只能看，還不能點餐' : '沒有存成功，請再試一次'); };
  const MARK = `<svg class="mark" viewBox="372 482 220 398" aria-hidden="true"><path d="M482 487 587 547V815L482 875 376 815V547ZM482 487V576M376 576H587M450 608V637L376 678M514 608V637L587 678M376 695 441 733M376 735 437 769 376 806M482 660V710M482 690H587M465 815V722Q465 710 477 710H587M465 815H587M467 712 587 813M585 712 467 813"/><circle cx="488" cy="764" r="9"/><circle cx="566" cy="764" r="9"/></svg>`;

  /* ---------- 營業時間 ---------- */
  function openAt(d) { const h = HOURS[d.getDay()]; return !!h && hm(d) >= h[0] && hm(d) <= h[1]; }
  function timeError(d) {
    if (isNaN(d)) return '請選取餐時間';
    if (d < Date.now()) return '取餐時間已經過了，請選晚一點';
    const h = HOURS[d.getDay()];
    if (!h) return `店家週${'日一二三四五六'[d.getDay()]}公休，請選別天`;
    return openAt(d) ? '' : `取餐時間請選 ${h[0]} 到 ${h[1]} 之間`;
  }
  const asapOK = () => { const d = new Date(), h = HOURS[d.getDay()]; if (!h || !openAt(d)) return false; const [a, b] = h[1].split(':'); return a * 60 + +b - (cfg.lastMin ?? 30) >= d.getHours() * 60 + d.getMinutes(); };
  function nextOpen(ms) { // 從某個時間往後找到最近的營業時段，取整到 10 分鐘
    let d = new Date(Math.ceil(ms / 6e5) * 6e5);
    for (let i = 0; i < 2000 && !openAt(d); i++) d = new Date(+d + 6e5);
    return d;
  }

  /* ---------- 一碗的顯示 ---------- */
  const bowlLines = b => {
    const L = [[b.spice, b.soup, ...b.custom].join('、')];
    if (b.noodle) L.push(b.noodle);
    if (b.veg?.length) L.push(b.veg.join('、'));
    if (b.items.length) L.push(b.items.map(i => i.n + (i.q > 1 ? ` ×${i.q}` : '')).join('、'));
    return L;
  };
  const bowlHTML = (b, act = '') => `<div class="bowl"><div class="row"><span class="grow"><span class="who">${esc(b.who || '')}</span> ${esc(b.name)}${b.qty > 1 ? ` ×${b.qty}` : ''}</span><b class="num">${money(b.price * b.qty)}</b></div>
    ${bowlLines(b).map(l => `<span class="small mute">${esc(l)}</span>`).join('')}${b.note ? `<span class="note">備註：${esc(b.note)}</span>` : ''}${act}</div>`;
  const editBtns = b => `<div class="row"><button class="btn sm" data-a="edit" data-id="${esc(b.id)}">修改</button><button class="btn sm" data-a="copy" data-id="${esc(b.id)}">再來一碗</button><button class="btn sm" data-a="rm" data-id="${esc(b.id)}">刪除</button></div>`;

  /* ---------- 點一碗 ---------- */
  const priceOf = d => d.kind === 'set'
    ? d.set.p + (d.set.noodles.find(n => n.n === d.noodle)?.p || 0)
    : sum(GROUPS.flatMap(g => g.items.map(i => i.p * (d.q[i.n] || 0))));
  const ctxName = () => V.name === 'shop' ? '' : V.name === 'group' ? (V.forName ?? me.name) : me.name;

  function openBuild(kind, setName, bowl, asNew) {
    const set = kind === 'set' ? SETS.find(s => s.n === setName) : null;
    draft = { kind, set, id: bowl && !asNew ? bowl.id : null, spice: bowl?.spice || '', soup: bowl?.soup || '', custom: [...(bowl?.custom || [])], noodle: bowl?.noodle || '', veg: [...(bowl?.veg || [])],
      q: Object.fromEntries((bowl?.items || []).map(i => [i.n, i.q])), qty: bowl?.qty || 1, note: bowl?.note || '', who: bowl?.who || ctxName() };
    drawBuild(); if (!$('#build').open) $('#build').showModal(); $('#build .scroll').scrollTop = 0;
  }
  const chip = (type, name, val, on, extra = '', dis = '') => `<label><input type="${type}" name="${name}" value="${esc(val)}" ${on ? 'checked' : ''} ${dis}><span>${esc(val)}${extra ? `<small>${esc(extra)}</small>` : ''}</span></label>`;
  const itemRow = i => { const q = draft.q[i.n] || 0, off = soldout.includes(i.n); return `<li data-n="${esc(i.n)}" class="${off ? 'off' : ''}"><span>${esc(i.n)}${off ? ' <span class="tag">今日售完</span>' : ''}</span><span class="num mute">${money(i.p)}</span>
      <span class="step">${off && !q ? '' : `<button data-a="step" data-d="-1" aria-label="${esc(i.n)}少一份" ${q ? '' : 'hidden'}>−</button><output ${q ? '' : 'hidden'}>${q}</output><button class="add" data-a="step" data-d="1" aria-label="${esc(i.n)}加一份" ${off ? 'disabled' : ''}>+</button>`}</span></li>`; };
  function drawBuild() {
    const d = draft, s = d.set, spices = s ? s.spice : SPICE, soups = s ? SOUPS.slice(0, 3) : SOUPS;
    $('#build').innerHTML = `<div class="top"><h2 id="buildT">${esc(s ? s.n : '自己配一碗')}</h2><button class="x" data-a="closeBuild" aria-label="關閉">×</button></div>
    <div class="scroll">
      ${s ? `<p class="mute">${SET_DESC}</p>` : ''}
      <fieldset><legend>辣度</legend><div class="chips">${spices.map(x => chip('radio', 'spice', x, d.spice === x)).join('')}</div></fieldset>
      <fieldset><legend>湯頭或拌醬</legend><div class="chips soup">${soups.map(x => chip('radio', 'soup', x.n, d.soup === x.n, x.d)).join('')}</div></fieldset>
      ${s ? `<fieldset><legend>麵類（選一種）</legend><div class="chips">${s.noodles.map(x => chip('radio', 'noodle', x.n, d.noodle === x.n, x.p ? '+' + money(x.p) : '', soldout.includes(x.n) ? 'disabled' : '')).join('')}</div></fieldset>
        ${s.vegN ? `<fieldset><legend>時蔬（選 ${s.vegN} 種）</legend><div class="chips">${s.veg.map(x => chip('checkbox', 'veg', x, d.veg.includes(x), '', soldout.includes(x) ? 'disabled' : '')).join('')}</div></fieldset>` : ''}`
      : `<fieldset><legend>湯和麵的口味（可不選）</legend><div class="chips">${CUSTOM.map(x => chip('checkbox', 'custom', x, d.custom.includes(x))).join('')}</div></fieldset>
        <div><h3>選配料</h3><input type="search" id="find" placeholder="找配料，例如：豆皮" aria-label="找配料" style="margin-top:8px">
        <nav class="cats" aria-label="配料分類">${GROUPS.map(g => `<button data-a="cat" data-id="${g.id}">${g.name}</button>`).join('')}</nav>
        ${GROUPS.map(g => `<section class="grp" id="c-${g.id}" data-id="${g.id}"><h3 style="margin-top:14px">${g.name}</h3>${g.hint ? `<p class="small mute">${g.hint}</p>` : ''}<ul class="list items">${g.items.map(itemRow).join('')}</ul></section>`).join('')}<p id="none" class="mute" hidden>找不到這個配料</p></div>`}
      <label class="f">備註<textarea id="bNote" maxlength="80" placeholder="例如：不要加蔥、湯分開裝">${esc(d.note)}</textarea></label>
      <label class="f">這碗是誰的<input type="text" id="bWho" maxlength="16" value="${esc(d.who)}" placeholder="名字會寫在這碗上" autocomplete="off"></label>
      <div class="row"><b class="grow">數量</b><span class="step"><button data-a="qty" data-d="-1" aria-label="少一碗">−</button><output id="bQty">${d.qty}</output><button class="add" data-a="qty" data-d="1" aria-label="多一碗">+</button></span></div>
    </div>
    <div class="bot"><p class="err" id="bErr" role="alert" style="margin-bottom:8px"></p><button class="btn main wide" data-a="addBowl"></button></div>`;
    drawPrice(); syncSoup();
  }
  const drawPrice = () => { $('#build [data-a=addBowl]').textContent = `${draft.id ? '存好修改' : V.name === 'group' ? '加入揪團' : V.name === 'shop' ? '加入訂單' : '加入購物車'}　${money(priceOf(draft) * draft.qty)}`; $('#bQty').textContent = draft.qty; };
  function syncSoup() { // 椒香麻辣拌最低稍微辣，不能配不辣
    if (draft.kind === 'set') return;
    const i = SPICE.indexOf(draft.spice);
    for (const s of SOUPS) if (s.minSpice) { const r = $(`#build input[name=soup][value="${s.n}"]`); r.disabled = i >= 0 && i < s.minSpice; if (r.disabled && r.checked) { r.checked = false; draft.soup = ''; toast(`${s.n}最低是稍微辣，請重選湯頭`); } }
  }
  function checkBowl(d) {
    if (!d.spice) return '請選辣度';
    if (!d.soup) return '請選湯頭或拌醬';
    if (d.kind === 'set') {
      if (!d.noodle) return '請選麵類';
      if (d.set.vegN && d.veg.length !== d.set.vegN) return `時蔬要選 ${d.set.vegN} 種，現在選了 ${d.veg.length} 種`;
      const x = [d.noodle, ...d.veg].find(n => soldout.includes(n)); if (x) return `${x}今天賣完了，請換一種`;
    } else {
      const picked = Object.keys(d.q).filter(n => d.q[n]);
      if (!picked.length) return '請至少選一樣配料';
      const x = picked.find(n => soldout.includes(n)); if (x) return `${x}今天賣完了，請換一種`;
    }
    return d.who.trim() || V.name === 'shop' ? '' : '請填這碗是誰的';
  }
  async function addBowl() {
    const d = draft, e = checkBowl(d); $('#bErr').textContent = e; if (e) return;
    const bowl = { id: d.id || uid(), kind: d.kind, name: d.kind === 'set' ? d.set.n : '自選麻辣燙', spice: d.spice, soup: d.soup, custom: d.custom, noodle: d.noodle, veg: d.veg,
      items: GROUPS.flatMap(g => g.items.filter(i => d.q[i.n]).map(i => ({ n: i.n, p: i.p, q: d.q[i.n] }))), qty: d.qty, price: priceOf(d), note: d.note.trim(), who: d.who.trim() };
    if (!me.name && V.name !== 'shop') saveMe({ name: bowl.who });
    const put = l => l.some(b => b.id === bowl.id) ? l.map(b => b.id === bowl.id ? bowl : b) : [...l, bowl];
    if (V.name === 'group') {
      if (!await saveMine(put(myBowls()))) return;
      toast('已加入揪團，團主看得到了');
    } else if (V.name === 'shop') Shop.setCart(put(Shop.cart()));
    else { cart = put(cart); saveCart(); render(); toast('已加入購物車'); }
    $('#build').close(); draft = null;
  }

  /* ---------- 揪團資料 ---------- */
  const isHost = () => V.g?.host === me.id;
  const closed = () => !V.g || V.g.status !== 'open' || (V.g.closeAt && Date.now() > V.g.closeAt);
  const myId = () => `${V.code}_${me.id}`;
  const myBowls = () => V.entries?.find(e => e.id === myId())?.bowls || [];
  async function saveMine(bowls) {
    if (busy) return false;
    if (closed()) { toast('團主已經收單，不能再改了'); $('#build').close(); render(); return false; }
    busy = true;
    try {
      const old = V.entries.find(e => e.id === myId());
      if (bowls.length) await db.set('entries', myId(), { g: V.code, name: me.name, bowls, paid: old?.paid || false, at: old?.at || Date.now() });
      else await db.del('entries', myId());
      return true;
    } catch (e) { fail(e); return false; } finally { busy = false; }
  }

  /* ---------- 分享 ---------- */
  const linkOf = h => (PUBLIC_URL || location.href.split('#')[0]) + '#' + h;
  const lineHref = t => 'https://line.me/R/share?text=' + encodeURIComponent(t);
  const inviteText = g => `${g.title}\n${g.closeAt ? `${when(g.closeAt)} 收單，` : ''}點這個連結選你要吃的六滷麻辣燙：\n${linkOf('g-' + g.id)}`;
  const billText = (g, es, o) => `${g.title}　已下單${o?.no ? `（單號 ${noText(o)}）` : ''}\n取餐：${pickText(o?.pickup)}\n${es.map(e => `${e.name} ${money(bowlsTotal(e.bowls))}${e.paid ? '（已付）' : ''}`).join('\n')}\n總共 ${money(sum(es.map(e => bowlsTotal(e.bowls))))}`;
  async function copy(t) { try { await navigator.clipboard.writeText(t); toast('已複製'); } catch (e) { sheet(`<h2 id="sheetT">請長按複製</h2><textarea rows="8" readonly>${esc(t)}</textarea><button type="button" class="btn" data-a="closeSheet">關閉</button>`); } }

  /* ---------- 小視窗 ---------- */
  let onSubmit = null;
  function sheet(html, submit) { onSubmit = submit || null; $('#sheet').innerHTML = `<form novalidate>${html}<p class="err" role="alert"></p></form>`; const er = $('#sheet .err'), b = $('#sheet .acts'); if (b) b.before(er); if (!$('#sheet').open) $('#sheet').showModal(); }
  const acts = t => `<div class="row acts"><button type="button" class="btn" data-a="closeSheet">取消</button><button class="btn main grow">${t}</button></div>`;
  const ask = (t, p, yes, fn) => sheet(`<h2 id="sheetT">${esc(t)}</h2><p>${esc(p)}</p>${acts(yes)}`, async () => { await fn(); });

  function pickupField(def) {
    const now = asapOK(), h = def || nextOpen(Date.now() + 36e5);
    return `<fieldset><legend>取餐時間</legend><div class="chips">${`<label><input type="radio" name="pk" value="asap" ${now && !def ? 'checked' : ''} ${now ? '' : 'disabled'}><span>盡快<small>${now ? ASAP_TEXT : '現在不能選'}</small></span></label><label><input type="radio" name="pk" value="at" ${now && !def ? '' : 'checked'}><span>指定時間<small>下面選時間</small></span></label>`}</div>
      <input type="datetime-local" id="fPick" value="${toInput(h)}" aria-label="指定取餐時間"><small class="mute">營業時間 ${hoursText()}</small></fieldset>`;
  }
  const readPickup = f => { if (f.pk.value === 'asap') return { v: 0, e: asapOK() ? '' : '現在不能盡快取餐，請選指定時間' }; const d = new Date($('#fPick').value); return { v: +d, e: timeError(d) }; };
  const contact = () => `<label class="f">取餐人<input type="text" id="fName" maxlength="16" value="${esc(me.name)}" autocomplete="name"></label><label class="f">手機<input type="tel" id="fPhone" value="${esc(me.phone)}" placeholder="0912345678" autocomplete="tel"></label>`;
  function readContact() {
    const name = $('#fName').value.trim(), phone = $('#fPhone').value.replace(/[\s-]/g, '');
    if (!name) throw new Error('請填取餐人'); if (!/^0\d{8,9}$/.test(phone)) throw new Error('手機號碼好像不對，請再看一次');
    saveMe({ name: me.name || name, phone }); return { name, phone };
  }

  function newGroup() {
    const pick = nextOpen(Date.now() + 90 * 6e4), close = new Date(+pick - 30 * 6e4);
    sheet(`<h2 id="sheetT">開一團</h2>
      <label class="f">這團叫什麼<input type="text" id="fTitle" maxlength="24" placeholder="例如：公司晚餐"></label>
      <label class="f">你的名字<input type="text" id="fName" maxlength="16" value="${esc(me.name)}" placeholder="大家會看到這個名字"></label>
      <label class="f">什麼時候收單<input type="datetime-local" id="fClose" value="${toInput(close)}"><small>時間到就不能再點，你也可以提早收單</small></label>
      <label class="f">預計取餐時間<input type="datetime-local" id="fPick" value="${toInput(pick)}"><small>下單時還能改。營業時間 ${hoursText()}</small></label>
      ${acts('開團')}`, async () => {
      const name = $('#fName').value.trim(), closeAt = +new Date($('#fClose').value), pickup = new Date($('#fPick').value);
      if (!name) throw new Error('請填你的名字');
      if (!(closeAt > Date.now())) throw new Error('收單時間要在現在之後');
      const e = timeError(pickup); if (e) throw new Error(e);
      if (closeAt > +pickup) throw new Error('收單時間要早於取餐時間');
      saveMe({ name }); const code = uid(8);
      await db.set('groups', code, { title: $('#fTitle').value.trim() || `${name}的麻辣燙團`, host: me.id, hostName: name, closeAt, pickup: +pickup, status: 'open', at: Date.now() });
      P.set('liulu_groups', [code, ...(P.get('liulu_groups') || [])].slice(0, 10)); go('g-' + code);
    });
  }

  const CLOSED = '店家目前暫停線上接單，請晚點再試，或直接打電話 ' + SHOP.phone;
  async function placeOrder(id, o) {
    if (o.type !== 'walk' && (await db.get('config', 'shop'))?.online === false) throw new Error(CLOSED);
    const old = await db.get('orders', id); if (old) return old;
    const today = dayKey(new Date()), no = Math.max(0, ...(await db.list('orders', ['day', today])).filter(x => (x.type === 'walk') === (o.type === 'walk')).map(x => x.no)) + 1;
    const doc = { status: 'new', ...o, no, day: today, at: Date.now() };
    await db.set('orders', id, doc); return { ...doc, id };
  }
  function checkoutSolo() {
    sheet(`<h2 id="sheetT">確認下單</h2><div class="total"><span>${count(cart)} 碗</span><span class="num">${money(bowlsTotal(cart))}</span></div>${contact()}${pickupField()}<p class="mute">到店取餐時付現金。</p>${acts('送出訂單')}`, async f => {
      const c = readContact(), p = readPickup(f); if (p.e) throw new Error(p.e);
      const id = uid(10);
      await placeOrder(id, { type: 'solo', ...c, pickup: p.v, people: [{ name: c.name, bowls: cart }], total: bowlsTotal(cart) });
      P.set('liulu_mine', [id, ...(P.get('liulu_mine') || [])].slice(0, 10)); cart = []; saveCart(); go('o-' + id);
    });
  }
  function checkoutGroup() {
    const es = V.entries, g = V.g;
    sheet(`<h2 id="sheetT">收單並下單</h2><p>下單後大家就不能再改了。</p><div class="total"><span>${es.length} 人，${count(es.flatMap(e => e.bowls))} 碗</span><span class="num">${money(sum(es.map(e => bowlsTotal(e.bowls))))}</span></div>${contact()}${pickupField(+g.pickup > Date.now() ? new Date(g.pickup) : null)}<p class="mute">到店取餐時由你一起付現金。</p>${acts('送出給店家')}`, async f => {
      const c = readContact(), p = readPickup(f); if (p.e) throw new Error(p.e);
      if (!online()) throw new Error(CLOSED);
      await db.update('groups', g.id, { status: 'locked' });          // 先鎖住，再讀最後一次大家點的
      const last = (await db.list('entries', ['g', g.id])).sort((a, b) => a.at - b.at);
      if (!last.length) throw new Error('目前沒有人點餐');
      const o = await placeOrder('g' + g.id, { type: 'group', g: g.id, title: g.title, ...c, pickup: p.v, people: last.map(e => ({ id: e.id, name: e.name, bowls: e.bowls })), total: sum(last.map(e => bowlsTotal(e.bowls))) });
      await db.update('groups', g.id, { status: 'ordered', pickup: p.v }); toast(`已下單，單號 ${noText(o)}`);
    });
  }

  /* ---------- 示範團員 ---------- */
  async function addDemo() {
    const it = l => l.map(([n, q]) => ({ n, p: GROUPS.flatMap(g => g.items).find(i => i.n === n).p, q }));
    const mk = (who, x) => { const b = { id: uid(), kind: 'bowl', name: '自選麻辣燙', custom: [], noodle: '', veg: [], items: [], qty: 1, note: '', who, ...x }; if (!b.price) b.price = sum(b.items.map(i => i.p * i.q)); return b; };
    const L = [
      ['示範小安', { spice: '提味小辣', soup: '黃金高湯', items: it([['王子麵', 1], ['高麗菜', 1], ['招牌鴨血', 1], ['蛋餃', 1]]), note: '不要加蔥' }],
      ['示範阿哲', { spice: '有感中辣', soup: '蒜奶白湯', custom: ['湯多'], items: it([['寬冬粉', 1], ['牛肉片', 2], ['金針菇', 1]]) }],
      ['示範小美', { kind: 'set', name: '愛甲菜套餐', price: 168, spice: '香麻不辣', soup: '黃金高湯', noodle: '細冬粉', veg: ['高麗菜', '水蓮', '玉米筍'], note: '湯分開裝' }]
    ];
    try { for (const [i, [n, b]] of L.entries()) await db.set('entries', `${V.code}_demo${i}`, { g: V.code, name: n, bowls: [mk(n, b)], paid: false, at: Date.now() + i }); toast('加了三位示範團員'); } catch (e) { fail(e); }
  }

  /* ---------- 各頁畫面 ---------- */
  const shopSays = o => (o.reason ? `<p class="err">店家取消原因：${esc(o.reason)}</p>` : '') + (o.shopNote ? `<p class="say"><b>店家留言</b><br>${esc(o.shopNote)}</p>` : '');
  const STATUS = { new: '等店家接單', making: '製作中', ready: '可以取餐了', done: '已取餐', cancel: '店家已取消' };
  const offNote = () => online() ? '' : `<p class="err">${CLOSED}。你可以先把餐點選好。</p>`;
  const menuHTML = () => `<button class="single" data-a="bowl"><span><b>自己配一碗</b>選辣度、湯頭，再挑喜歡的配料</span><img src="img/bowl.jpg" alt="加了豆腐、牛肚和青菜的麻辣燙"></button>
    <h2>精選套餐</h2><p class="mute small">${SET_DESC}。選辣度、湯頭和麵就好。</p>
    <div class="sets">${SETS.filter(s => !s.off).map(s => `<button data-a="set" data-id="${s.n}"><span><b>${s.n}</b>${s.tag ? `<br><span class="small mute">${s.tag}</span>` : ''}</span><b class="num">${money(s.p)}</b></button>`).join('')}</div>`;

  const views = {
    home() {
      const gs = P.get('liulu_groups') || [], os = P.get('liulu_mine') || [];
      return `<section class="hero"><img src="img/hero.jpg" alt="六滷麻辣燙，碗裡有鴨血、大腸和青菜，旁邊一碗白飯"><div class="wrap"><h1>今天想吃什麼湯？</h1><p>湯式麻辣燙、醬式滷味，線上點好再來拿。</p></div></section>
      <div class="wrap stack">${offNote()}<div class="enter"><button class="main" data-a="newGroup"><b>揪團點</b><span>傳連結到 LINE，大家自己點，你來收單</span></button><button data-a="go" data-id="menu"><b>自己點</b><span>${cart.length ? `購物車裡有 ${count(cart)} 碗` : '選好直接下單'}</span></button></div>
      ${gs.length || os.length ? `<div class="card"><h3>最近的</h3><div class="row">${gs.slice(0, 3).map((c, i) => `<button class="btn sm" data-a="go" data-id="g-${esc(c)}">${i ? '之前的揪團' : '最近的揪團'}</button>`).join('')}${os.slice(0, 2).map((c, i) => `<button class="btn sm" data-a="go" data-id="o-${esc(c)}">${i ? '上一張訂單' : '我的訂單'}</button>`).join('')}</div></div>` : ''}
      <div class="card"><h3>${SHOP.name}</h3><p>${SHOP.addr}<br>電話 ${SHOP.phone}<br>${hoursText()}<br>自取，到店付現金</p></div>
      <p class="small mute">這是試用版，訂單不會真的送到店裡。${db && !db.shared ? '資料只存在這台裝置。' : ''}</p></div>`;
    },
    menu: () => `<div class="wrap stack"><h1>自己點</h1>${offNote()}${menuHTML()}${cart.length ? `<h2 id="cart">購物車</h2><div class="card"><ul class="list">${cart.map(b => `<li>${bowlHTML(b, editBtns(b))}</li>`).join('')}</ul></div>` : ''}</div>`,
    group() {
      const g = V.g; if (V.load) return '<div class="wrap stack"><p>讀取中…</p></div>';
      if (!g) return `<div class="wrap stack"><h1>找不到這一團</h1><p>${db.shared ? '連結可能不完整，請團主再傳一次。' : '試用版的資料只存在開團的那台裝置，請用同一台裝置打開。'}</p><button class="btn main" data-a="go" data-id="home">回首頁</button></div>`;
      const es = V.entries, mine = myBowls(), c = closed(), o = V.order, host = isHost(), all = sum(es.map(e => bowlsTotal(e.bowls)));
      const state = g.status === 'ordered' ? `已下單${o ? `，單號 ${noText(o)}` : ''}` : g.status === 'locked' ? '已收單' : c ? '收單時間到了' : `${when(g.closeAt)} 收單`;
      const missed = o && mine.length && !o.people.some(p => p.id === myId());
      return `<div class="band"><div class="wrap"><h1>${esc(g.title)}</h1><p>${esc(g.hostName)}開的團，取餐 ${pickText(g.pickup)}</p><p><span class="tag ${c ? '' : 'on'}">${esc(state)}</span> ${o ? `<span class="tag ok">${STATUS[o.status]}</span>` : ''}</p></div></div>
      <div class="wrap stack">
      ${o ? shopSays(o) : offNote()}
      ${missed ? '<p class="err">你的餐沒有趕上這張單，請直接跟團主說。</p>' : ''}
      ${host && !o ? `<div class="card"><h2>傳給大家點</h2><div class="row"><a class="btn line grow" target="_blank" rel="noopener" href="${esc(lineHref(inviteText(g)))}">用 LINE 傳連結</a><button class="btn" data-a="copyLink">複製連結</button></div><div class="link">${esc(linkOf('g-' + g.id))}</div><p class="small mute">試用版的連結${db.shared ? '目前只有你自己的帳號打得開' : '只能在這台裝置打開'}，先不要傳給別人。</p></div>` : ''}
      ${host && o ? `<div class="card"><h2>跟大家收錢</h2><div class="row"><a class="btn line grow" target="_blank" rel="noopener" href="${esc(lineHref(billText(g, es, o)))}">把金額傳到 LINE</a><button class="btn" data-a="copyBill">複製金額</button></div></div>` : ''}
      <div class="card"><h2>我點的</h2>${mine.length ? `<ul class="list">${mine.map(b => `<li>${bowlHTML(b, c ? '' : editBtns(b))}</li>`).join('')}</ul><div class="total"><span>我的小計</span><span class="num">${money(bowlsTotal(mine))}</span></div>` : `<p class="mute">${c ? '你沒有點餐。' : '還沒點。從下面選一碗，會馬上加到這團。'}</p>`}</div>
      ${c ? '' : menuHTML()}
      <div class="card"><h2>大家點的</h2>${es.length ? `<ul class="list">${es.map(e => `<li><details><summary><span style="flex:1">${esc(e.name)}，${count(e.bowls)} 碗${e.paid ? ' <span class="tag ok">已付</span>' : ''}</span><span class="num">${money(bowlsTotal(e.bowls))}</span></summary>${e.bowls.map(b => bowlHTML(b)).join('<br>')}</details>
        ${host ? `<div class="row"><label class="pay grow"><input type="checkbox" class="big" data-a="paid" data-id="${esc(e.id)}" ${e.paid ? 'checked' : ''}>收到錢了</label>${o ? '' : `<button class="btn sm" data-a="kick" data-id="${esc(e.id)}">移除</button>`}</div>` : ''}</li>`).join('')}</ul><div class="total"><span>${es.length} 人，${count(es.flatMap(e => e.bowls))} 碗</span><span class="num">${money(all)}</span></div>` : '<p class="mute">還沒有人點。</p>'}</div>
      ${host && !o ? `<div class="row"><button class="btn sm" data-a="${c ? 'reopen' : 'lock'}">${c ? '重新開放點餐' : '先停止點餐'}</button>${c ? '' : '<button class="btn sm" data-a="demo">加入示範團員</button>'}</div>` : ''}</div>`;
    },
    order() {
      const o = V.order; if (V.load) return '<div class="wrap stack"><p>讀取中…</p></div>';
      if (!o) return '<div class="wrap stack"><h1>找不到這張訂單</h1><button class="btn main" data-a="go" data-id="home">回首頁</button></div>';
      return `<div class="band"><div class="wrap"><h1>單號 ${noText(o)}</h1><p>${STATUS[o.status]}</p></div></div><div class="wrap stack">${shopSays(o)}<div class="card"><p>取餐：${pickText(o.pickup)}<br>${SHOP.addr}</p><ul class="list">${o.people.flatMap(p => p.bowls).map(b => `<li>${bowlHTML(b)}</li>`).join('')}</ul><div class="total"><span>到店付現金</span><span class="num">${money(o.total)}</span></div></div><button class="btn" data-a="go" data-id="home">回首頁</button></div>`;
    }
  };
  function foot() {
    if (V.name === 'menu' && cart.length) return `<div class="wrap"><button class="btn main wide" data-a="checkoutSolo">${count(cart)} 碗，去下單　${money(bowlsTotal(cart))}</button></div>`;
    if (V.name === 'group' && V.g && isHost() && !V.order && V.entries.length) return `<div class="wrap"><button class="btn main wide" data-a="checkoutGroup">收單並下單　${money(sum(V.entries.map(e => bowlsTotal(e.bowls))))}</button></div>`;
    return '';
  }
  function render() {
    if (V.name === 'shop') return Shop.render();
    const open = new Set([...document.querySelectorAll('#main details[open]')].map(d => d.parentElement.textContent.slice(0, 12)));
    $('#bar').innerHTML = `<div class="wrap"><button class="home" data-a="go" data-id="home" aria-label="六滷首頁">${MARK}六滷</button><button class="swap" data-a="go" data-id="shop">店家後台<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg></button></div>`;
    $('#main').innerHTML = views[V.name](); $('#foot').innerHTML = foot();
    document.querySelectorAll('#main details').forEach(d => { if (open.has(d.parentElement.textContent.slice(0, 12))) d.open = true; });
  }

  /* ---------- 路由 ---------- */
  const go = h => { if (location.hash.slice(1) === h) route(); else location.hash = h; };
  async function route() {
    unsubs.forEach(f => f()); unsubs = [];
    Shop.leave(); for (const d of ['#sheet', '#build']) if ($(d).open) $(d).close();
    const h = location.hash.slice(1), m = h.match(/^([go])-([a-z0-9]+)$/);
    V = m ? { name: m[1] === 'g' ? 'group' : 'order', code: m[2], load: true, entries: [] } : { name: ['menu', 'shop'].includes(h) ? h : 'home', load: h === 'shop' };
    const mineV = V; if (V.name === 'shop') Shop.enter(); else render(); scrollTo(0, 0);
    if (!db) { db = await Store.ready; db.watch('config', null, r => { const { id, ...c } = r.find(x => x.id === 'shop') || {}; if (JSON.stringify(c) !== JSON.stringify(cfg)) { applyCfg(c); render(); } }); } if (V !== mineV) return; if (V.name === 'home') render();
    const w = (c, f, cb) => unsubs.push(db.watch(c, f, (r, fresh = true) => { if (V === mineV) { cb(r, fresh); render(); } }, e => { console.error(e); toast('連線中斷了，請重新整理'); }));
    if (V.name === 'group') {
      const seen = {}, done = k => { seen[k] = 1; if (seen.g && seen.e && seen.o) V.load = false; };
      w('groups', null, (r, fresh) => { V.g = r.find(x => x.id === V.code) || null; if (V.g || fresh) done('g'); });
      w('entries', ['g', V.code], (r, fresh) => { V.entries = r.sort((a, b) => a.at - b.at); if (r.length || fresh) done('e'); });
      w('orders', ['g', V.code], (r, fresh) => { V.order = r[0] || null; if (r[0] || fresh) done('o'); });
    }
    if (V.name === 'order') w('orders', null, (r, fresh) => { V.order = r.find(x => x.id === V.code) || null; if (V.order || fresh) V.load = false; });
    if (V.name === 'shop') unsubs.push(db.watch('orders', null, (r, fresh = true) => V === mineV && Shop.onOrders(r, fresh), e => { console.error(e); toast('連線中斷了，請重新整理'); }));
    if (V.name === 'group' || V.name === 'order' ) setTimeout(() => { if (V === mineV && V.load) toast('連線比較慢，請再等一下'); }, 1e4);
  }
  setInterval(() => { // 收單時間一到就換畫面
    if (V.name === 'group' && V.g && V.was !== closed()) { V.was = closed(); render(); }
  }, 5000);

  /* ---------- 事件 ---------- */
  const A = {
    go: b => go(b.dataset.id), newGroup, checkoutSolo, addBowl, demo: addDemo,
    checkoutGroup,
    bowl: () => openBuild('bowl'), set: b => openBuild('set', b.dataset.id),
    closeBuild: () => { $('#build').close(); draft = null; }, closeSheet: () => $('#sheet').close(),
    cat: b => $('#c-' + b.dataset.id).scrollIntoView({ block: 'start' }),
    step(b) {
      const li = b.closest('li'), n = li.dataset.n, d = +b.dataset.d, g = GROUPS.find(g => g.items.some(i => i.n === n));
      if (d > 0 && g.max && sum(g.items.map(i => draft.q[i.n] || 0)) >= g.max) return toast(`${g.name}每碗最多 ${g.max} 份`);
      const q = draft.q[n] = Math.max(0, Math.min(20, (draft.q[n] || 0) + d)), [minus, plus] = li.querySelectorAll('.step button'), out = li.querySelector('output');
      out.textContent = q; out.hidden = minus.hidden = !q; if (!q) plus.focus(); drawPrice();
    },
    qty(b) { draft.qty = Math.max(1, Math.min(30, draft.qty + +b.dataset.d)); drawPrice(); },
    edit(b, asNew) { const x = (V.name === 'group' ? myBowls() : V.name === 'shop' ? Shop.cart() : cart).find(x => x.id === b.dataset.id); if (x) openBuild(x.kind, x.name, x, asNew === true); },
    copy: b => A.edit(b, true),
    rm(b) { ask('刪掉這碗？', '刪掉後要重新選。', '刪除', async () => { const del = l => l.filter(x => x.id !== b.dataset.id); if (V.name === 'group') await saveMine(del(myBowls())); else { cart = del(cart); saveCart(); render(); } }); },
    copyLink: () => copy(inviteText(V.g)), copyBill: () => copy(billText(V.g, V.entries, V.order)),
    lock: () => db.update('groups', V.code, { status: 'locked' }).catch(fail),
    reopen: () => db.update('groups', V.code, { status: 'open', closeAt: Math.max(V.g.closeAt, Date.now() + 30 * 6e4) }).then(() => toast('已重新開放，至少再開 30 分鐘')).catch(fail),
    kick: b => ask('移除這個人的餐？', '移除後要請對方重新點。', '移除', () => db.del('entries', b.dataset.id)),
    paid: b => db.update('entries', b.dataset.id, { paid: b.checked }).catch(fail)
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b || b.disabled) return; if (!db && b.dataset.a !== 'go') return toast('還在連線，請等一下'); A[b.dataset.a]?.(b); });
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.id === 'find') { const s = t.value.trim(); let any = false; document.querySelectorAll('#build .grp').forEach(g => { let hit = 0; g.querySelectorAll('li').forEach(l => { l.hidden = !!s && !l.dataset.n.includes(s); l.style.display = l.hidden ? 'none' : ''; hit += !l.hidden; }); g.hidden = !hit; any = any || !!hit; }); $('#none').hidden = any; return; }
    if (t.id === 'bNote') draft.note = t.value; if (t.id === 'bWho') draft.who = t.value;
    if (t.id === 'fPick') { const r = $('#sheet input[value=at]'); if (r) r.checked = true; }
  });
  document.addEventListener('change', e => {
    const t = e.target;
    if (!draft || !t.closest('#build')) return;
    if (['spice', 'soup', 'noodle'].includes(t.name)) draft[t.name] = t.value;
    if (t.name === 'veg') { if (t.checked && draft.veg.length >= draft.set.vegN) { t.checked = false; return toast(`時蔬最多 ${draft.set.vegN} 種`); } draft.veg = t.checked ? [...draft.veg, t.value] : draft.veg.filter(x => x !== t.value); }
    if (t.name === 'custom') {
      draft.custom = t.checked ? [...draft.custom.filter(x => !CUSTOM_CLASH.some(p => p.includes(x) && p.includes(t.value))), t.value] : draft.custom.filter(x => x !== t.value);
      document.querySelectorAll('#build input[name=custom]').forEach(i => i.checked = draft.custom.includes(i.value));
    }
    if (t.name === 'spice') syncSoup();
    $('#bErr').textContent = ''; drawPrice();
  });
  $('#sheet').addEventListener('submit', async e => {
    e.preventDefault(); if (!onSubmit || busy) return;
    const f = e.target, b = f.querySelector('button.main'); b.disabled = true; busy = false;
    try { const fn = onSubmit; await fn(f); if (onSubmit === fn) $('#sheet').close(); }
    catch (x) { if (x?.code) fail(x); else f.querySelector('.err').textContent = x.message; }
    b.disabled = false;
  });
  $('#build').addEventListener('close', () => { draft = null; });
  addEventListener('hashchange', route);
  Shop.init({ esc, money, uid, when, toast, fail, sheet, acts, count, bowlsTotal, bowlHTML, noText, placeOrder, saveCfg, MARK, prefs: P, db: () => db, cfg: () => cfg, soldout: () => soldout });

  // 頁面更新時，把正在配的那碗留下來
  const hot = window.claude?.hot;
  hot?.snapshot?.(() => ({ draft: draft && { ...draft, set: null, setName: draft.set?.n } }));
  const start = d => { route(); const x = d?.draft; if (x) { openBuild(x.kind, x.setName); draft = { ...x, set: x.kind === 'set' ? SETS.find(s => s.n === x.setName) : null }; drawBuild(); } };
  hot?.ready ? hot.ready(start) : start(hot?.data);
}
