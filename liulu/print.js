/* 六滷 出單列印（EPSON 80mm 感熱出單機，自動切刀），列印方式沿用花吉雞蛋糕。
   三種單子：整單明細、每碗一張（貼在碗上，寫誰的、口味、備註）、給現場客人的號碼單。
   做法：把單子畫成黑白圖片，用 Epson 的 ePOS-Print XML 透過店內 Wi-Fi 送到出單機。
   網頁是 https 時出單機也要走 https，平板必須先信任出單機的憑證。 */
const Print = (() => {
  const W = 576;              // 80mm 紙的可印寬度（203 dpi）
  const P = 16;               // 左右留白
  const NS = 'http://www.epson-pos.com/schemas/2011/03/epos-print';
  // 先用 iPad 內建的蘋方，沒有網路也能印
  const FONT = '"PingFang TC","Noto Sans TC","Noto Sans CJK TC","Microsoft JhengHei",sans-serif';
  const pad = n => String(n).padStart(2, '0');
  const stamp = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const money = n => '$' + Number(n || 0).toLocaleString('en-US');
  const no3 = o => (o.type === 'walk' ? '' : 'L') + String(o.no).padStart(3, '0');
  const src = o => o.type === 'walk' ? '現場' : o.type === 'group' ? '揪團' : '線上';
  const bowlsOf = o => o.people.flatMap(p => p.bowls);
  const each = o => bowlsOf(o).flatMap(b => Array.from({ length: b.qty }, () => b)); // 同樣兩碗就印兩張

  /* ---------- 畫單子 ---------- */
  function wrap(x, text, maxW) {
    const out = [];
    for (const para of String(text).split(/\r?\n/)) {
      let cur = '';
      for (const ch of para) {
        if (cur && x.measureText(cur + ch).width > maxW) {
          const n = cur.length > 1 && '）)，。'.includes(ch) ? 1 : 0; // 右括號不單獨掉到下一行
          out.push(cur.slice(0, cur.length - n)); cur = cur.slice(cur.length - n) + ch;
        } else cur += ch;
      }
      out.push(cur);
    }
    return out;
  }
  function sheet(maxH) {
    const c = document.createElement('canvas'); c.width = W; c.height = maxH;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, maxH); x.fillStyle = '#000'; x.textBaseline = 'middle';
    let y = 6;
    const font = (s, w) => { x.font = `${w || 500} ${s}px ${FONT}`; };
    const api = {
      gap(n) { y += n; },
      center(t, s, w) {
        font(s, w);
        for (const ln of wrap(x, t, W - P * 2)) { x.textAlign = 'center'; x.fillText(ln, W / 2, y + s * 0.62); y += s * 1.24; }
      },
      // 單行置中，太寬就縮小字
      fit(t, s, w) {
        font(s, w); const m = x.measureText(t).width; if (m > W - P * 2) s = Math.floor(s * (W - P * 2) / m);
        api.center(t, s, w);
      },
      // 左邊文字（可換行）＋右邊文字
      row(l, r, s, w, rs) {
        rs = rs || s; font(rs, w); const rw = r ? x.measureText(r).width + 20 : 0;
        x.textAlign = 'right'; if (r) x.fillText(r, W - P, y + Math.max(s, rs) * 0.65);
        font(s, w); x.textAlign = 'left';
        const h = Math.max(s, rs) * 1.3;
        wrap(x, l, W - P * 2 - rw).forEach((ln, i) => { x.fillText(ln, P, y + (i ? s : Math.max(s, rs)) * 0.65); y += i ? s * 1.3 : h; });
      },
      line(dash) { y += 10; x.lineWidth = 3; x.setLineDash(dash ? [8, 8] : []); x.beginPath(); x.moveTo(P, y); x.lineTo(W - P, y); x.stroke(); y += 12; },
      boxed(t, s, w) {
        font(s, w); const ls = wrap(x, t, W - P * 2 - 28), h = ls.length * s * 1.3 + 20;
        x.lineWidth = 3; x.setLineDash([]); x.strokeRect(P + 2, y, W - P * 2 - 4, h);
        x.textAlign = 'left'; ls.forEach((ln, i) => x.fillText(ln, P + 14, y + 10 + s * 1.3 * (i + 0.5))); y += h + 8;
      },
      done() {
        const h = Math.min(maxH, Math.ceil(y + 6));
        const r = document.createElement('canvas'); r.width = W; r.height = h;
        r.getContext('2d', { willReadFrequently: true }).drawImage(c, 0, 0); return r;
      }
    };
    return api;
  }

  const taste = b => [b.spice, b.soup].join('　');
  const parts = b => [b.noodle, ...(b.veg || []), ...b.items.map(i => i.n + (i.q > 1 ? ` ×${i.q}` : ''))].filter(Boolean);

  // 整單明細：店裡對單和收錢用
  function drawDetail(o) {
    const bs = bowlsOf(o), n = each(o).length, s = sheet(1400 + bs.length * 900);
    s.center('六滷　訂單明細', 30, 700);
    s.center(no3(o), 84, 900);
    s.row(src(o) + (o.name ? '　' + o.name : ''), '', 38, 900);
    if (o.type === 'group') s.row(`${o.title}　${o.people.length} 人`, '', 30, 700);
    if (o.phone) s.row('電話　' + o.phone, '', 28);
    s.row('下單　' + stamp(o.at), '', 26);
    if (o.type !== 'walk') s.row('取餐　' + (o.pickup ? stamp(o.pickup) : '盡快'), '', 36, 900);
    s.line();
    bs.forEach((b, i) => {
      s.row(`${b.who ? b.who + '　' : ''}${b.name}`, '×' + b.qty, 32, 900, 40);
      s.row(taste(b) + (b.custom.length ? '　' + b.custom.join('、') : ''), '', 28, 700);
      s.row(parts(b).join('、'), '', 28);
      if (b.note) s.boxed('備註：' + b.note, 30, 900);
      s.row('', money(b.price * b.qty), 26);
      if (i < bs.length - 1) s.line(true);
    });
    s.line();
    s.row(`共 ${n} 碗`, money(o.total), 36, 900, 52);
    s.row(o.paid ? '已收現金' : '尚未收款，取餐時收現金', '', 30, 900);
    if (o.note) { s.gap(8); s.boxed('整單備註：' + o.note, 34, 900); }
    return s.done();
  }
  // 每碗一張：廚房照著做，做好貼在碗上
  function drawBowl(o, b, i, n) {
    const s = sheet(3200);
    s.row(`${no3(o)}　${src(o)}`, `${i + 1} / ${n}`, 34, 900);
    if (b.who || o.name) s.fit(b.who || o.name, 72, 900);
    s.line();
    if (b.kind === 'set') s.row(b.name, '', 40, 900);
    s.row(taste(b), '', 40, 900);
    if (b.custom.length) s.row(b.custom.join('、'), '', 34, 900);
    s.line(true);
    parts(b).forEach(p => s.row(p, '', 34, 700));
    if (b.note) { s.gap(8); s.boxed('備註：' + b.note, 36, 900); }
    s.gap(4); s.row(o.pickup ? '取餐 ' + stamp(o.pickup) : '下單 ' + stamp(o.at), money(b.price), 26);
    return s.done();
  }
  // 號碼單：給現場等餐的客人
  function drawNumber(o) {
    const s = sheet(1400);
    s.center('六滷', 44, 900);
    s.gap(4); s.center('取餐號碼', 32, 700);
    s.fit(no3(o), 220, 900);
    if (o.name) s.fit(o.name, 44, 900);
    s.line(true);
    s.center(`共 ${each(o).length} 碗　${money(o.total)}${o.paid ? '' : '（未付款）'}`, 32, 700);
    s.center(stamp(o.at), 26);
    s.gap(6); s.center('請留意叫號，憑本單取餐', 28, 700);
    return s.done();
  }
  // kinds：detail 整單、bowl 每碗、number 號碼單
  const slips = (o, kinds) => kinds.flatMap(k => k === 'bowl' ? each(o).map((b, i, a) => ({ name: `第 ${i + 1} 碗`, canvas: drawBowl(o, b, i, a.length) })) : k === 'number' ? [{ name: '號碼單', canvas: drawNumber(o) }] : [{ name: '整單明細', canvas: drawDetail(o) }]);

  /* ---------- 送到出單機 ---------- */
  function raster(c) {
    const w = c.width, h = c.height, wb = Math.ceil(w / 8);
    const px = c.getContext('2d').getImageData(0, 0, w, h).data, bits = new Uint8Array(wb * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if ((px[i] + px[i + 1] + px[i + 2]) / 3 < 150) bits[y * wb + (x >> 3)] |= 0x80 >> (x & 7); // 1 = 黑點
    }
    let s = ''; for (let i = 0; i < bits.length; i += 0x8000) s += String.fromCharCode.apply(null, bits.subarray(i, i + 0x8000));
    return btoa(s);
  }
  // 每張圖後面各接一次切紙，所以兩張會分開
  function xml(canvases) {
    const body = canvases.map(c => `<image width="${c.width}" height="${c.height}" color="color_1" mode="mono" align="left">${raster(c)}</image><cut type="feed"/>`).join('');
    return `<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/"><s:Body><epos-print xmlns="${NS}">${body}</epos-print></s:Body></s:Envelope>`;
  }
  const cleanHost = h => String(h || '').trim().replace(/^https?:\/\//i, '').replace(/[\/?#].*$/, '');
  const scheme = () => location.protocol === 'https:' ? 'https:' : 'http:';
  const baseUrl = host => `${scheme()}//${cleanHost(host)}`;

  const ERR = {
    EPTR_REC_EMPTY: '沒有紙了，請換紙捲', EPTR_COVER_OPEN: '出單機上蓋沒關好', EPTR_CUTTER: '切刀卡住了，請打開上蓋清除卡紙',
    EPTR_MECHANICAL: '出單機機械錯誤，請關機再開', EPTR_AUTOMATICAL: '出單機過熱或暫時停止，請稍等再重印', EPTR_UNRECOVERABLE: '出單機故障，請關機再開',
    DeviceNotFound: '出單機的裝置 ID 要設成 local_printer', EX_TIMEOUT: '出單機太久沒有回應', EX_ENPC_TIMEOUT: '出單機太久沒有回應',
    EX_BADPORT: '出單機連線異常，請關機再開', EX_SPOOLER: '出單機忙碌中，請稍等再重印', EX_DEVICE_BUSY: '出單機忙碌中，請稍等再重印',
    TooManyRequests: '出單機忙碌中，請稍等再重印', RequestEntityTooLarge: '這張單子太長，出單機收不下', SchemaError: '列印資料格式錯誤', PrintSystemError: '出單機系統錯誤，請關機再開'
  };
  async function post(host, body) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    let text;
    try {
      const r = await fetch(`${baseUrl(host)}/cgi-bin/epos/service.cgi?devid=local_printer&timeout=10000`, { method: 'POST', body, signal: ctl.signal });
      if (!r.ok) throw Object.assign(new Error(`出單機拒絕連線（${r.status}），請確認 ePOS-Print 有開啟`), { known: true });
      text = await r.text();
    } catch (e) {
      if (e.known) throw e;
      // 逾時的時候單子可能其實有印出來
      if (e.name === 'AbortError') throw new Error('等不到出單機回應，請先看有沒有出紙，沒有再重印');
      throw new Error('連不到出單機，請檢查電源、Wi‑Fi、IP 位址和憑證');
    } finally { clearTimeout(timer); }
    const res = new DOMParser().parseFromString(text, 'application/xml').getElementsByTagNameNS('*', 'response')[0];
    if (!res) throw new Error('這個 IP 不是支援的 EPSON 出單機');
    const ok = /^(true|1)$/.test(res.getAttribute('success') || ''), code = res.getAttribute('code') || '';
    if (!ok) throw new Error(ERR[code] || `列印失敗（${code || '原因不明'}）`);
    return { lowPaper: !!((+res.getAttribute('status') || 0) & 0x20000) };
  }
  // 排隊一筆一筆送，連續結帳時單子不會互相插隊
  let tail = Promise.resolve();
  function send(host, o, kinds) {
    const job = tail.then(() => {
      if (!cleanHost(host)) throw new Error('請先到「設定」填出單機 IP');
      const all = slips(o, kinds).map(s => s.canvas);
      return (async () => { let r; for (let i = 0; i < all.length; i += 4) { try { r = await post(host, xml(all.slice(i, i + 4))); } catch (e) { throw Object.assign(e, { done: i }); } } return r; })();
    });
    tail = job.catch(() => { });
    return job;
  }

  return { slips, xml, send, cleanHost, baseUrl };
})();
