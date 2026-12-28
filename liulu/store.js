/* 資料存放層。畫面只透過 Store 讀寫，之後換成正式雲端資料庫只要改這個檔案。
   - 有共用資料庫（claude.use("db")）：不同裝置會即時同步。
   - 沒有：資料只存在這台裝置的瀏覽器，同一台裝置的不同分頁會同步。 */
const Store = (() => {
  const mem = {};
  const ls = {
    get(k) { try { const v = localStorage.getItem(k); return v === null ? (k in mem ? mem[k] : null) : JSON.parse(v); } catch (e) { return k in mem ? mem[k] : null; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* 只留在記憶體 */ } }
  };

  /* ---------- 只存在這台裝置 ---------- */
  const local = (() => {
    const K = c => 'liuludb_' + c, subs = new Set();
    const rows = (c, f) => Object.entries(ls.get(K(c)) || {}).map(([id, d]) => ({ ...d, id })).filter(d => !f || d[f[0]] === f[1]);
    const fire = c => subs.forEach(s => s.c === c && s.run());
    addEventListener('storage', e => { if (e.key?.startsWith('liuludb_')) fire(e.key.slice(8)); });
    const put = (c, id, fn) => { const all = ls.get(K(c)) || {}; const v = fn(all[id]); if (v) all[id] = v; else delete all[id]; ls.set(K(c), all); fire(c); };
    return {
      shared: false,
      async list(c, f) { return rows(c, f); },
      async get(c, id) { return rows(c).find(d => d.id === id) || null; },
      async set(c, id, d) { put(c, id, () => ({ ...d })); },
      async update(c, id, d) { put(c, id, o => { if (!o) throw new Error('missing'); return { ...o, ...d }; }); },
      async del(c, id) { put(c, id, () => null); },
      watch(c, f, cb) { const s = { c, run: () => cb(rows(c, f)) }; subs.add(s); queueMicrotask(s.run); return () => subs.delete(s); }
    };
  })();

  /* ---------- 共用資料庫 ---------- */
  const remote = db => {
    const chain = {};   // 同一份文件一次只寫一筆
    const run = (c, id, fn) => {
      const k = c + '/' + id, next = (chain[k] || Promise.resolve()).catch(() => { }).then(async () => {
        try { return await fn(db.doc(k)); }
        catch (e) { if (e?.code !== 'unavailable') throw e; await new Promise(r => setTimeout(r, 400 + Math.random() * 600)); return fn(db.doc(k)); }
      });
      return chain[k] = next;
    };
    const q = (c, f) => f ? db.collection(c).where(f[0], '==', f[1]) : db.collection(c);
    const out = s => s.docs.map(d => ({ ...d.data(), id: d.id }));
    return {
      shared: true,
      async list(c, f) { return out(await q(c, f).get()); },
      async get(c, id) { const s = await db.doc(c + '/' + id).get(); return s.exists ? { ...s.data(), id } : null; },
      set: (c, id, d) => run(c, id, r => r.set(d)),
      update: (c, id, d) => run(c, id, r => r.update(d)),
      del: (c, id) => run(c, id, r => r.delete()),
      // 先收到的可能是上次存下來的舊資料，fresh 為 true 才是資料庫確認過的
      watch(c, f, cb, onErr) { return q(c, f).onSnapshot(s => cb(out(s), !s.metadata.fromCache), onErr || (() => { })); }
    };
  };

  const ready = (async () => {
    try { const db = window.claude?.use && await window.claude.use('db'); if (db) return remote(db); } catch (e) { console.warn(e); }
    return local;
  })();
  return { ready, prefs: ls };
})();
