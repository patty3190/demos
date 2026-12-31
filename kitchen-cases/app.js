"use strict";
const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const EQUIPMENT = [
  ["handle", "把手", "例：隱藏式把手"],
  ["drawer", "抽屜", "例：三抽、緩衝滑軌"],
  ["rangeHood", "油煙機", "品牌／型號"],
  ["stove", "瓦斯爐", "例：三口瓦斯爐"],
  ["dishDryer", "烘碗機", "例：嵌入式烘碗機"],
  ["sink", "水槽", "例：不鏽鋼大單槽"],
  ["faucet", "龍頭", "例：鵝頸龍頭"],
];
const COLOR_PARTS = [["countertop", "檯面"], ["door", "門板"]];

/* ---------- 資料：示範版存在瀏覽器的 IndexedDB ---------- */
const db = {
  open: () => new Promise((ok, no) => {
    const r = indexedDB.open("kitchen-cases", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }),
  async run(mode, fn) {
    const d = await this.open();
    try {
      return await new Promise((ok, no) => {
        const tx = d.transaction("kv", mode);
        const req = fn(tx.objectStore("kv"));
        tx.oncomplete = () => ok(req.result);
        tx.onerror = tx.onabort = () => no(tx.error);
      });
    } finally { d.close(); }
  },
  load() { return this.run("readonly", (s) => s.get("cases")); },
  save(v) { return this.run("readwrite", (s) => s.put(v, "cases")); },
  reset() { return this.run("readwrite", (s) => s.delete("cases")); },
};

let cases = SEED_CASES;
const filter = { countertop: "", door: "", cat: "全部", q: "" };

async function commit(next) {
  await db.save(next); // 存成功才換掉畫面上的資料
  cases = next;
  drawFilters();
  drawGrid();
}

/* ---------- 動畫輔助 ---------- */
const calm = matchMedia("(prefers-reduced-motion: reduce)");
function animate(change) {
  if (!document.startViewTransition || calm.matches || document.hidden) { change(); return Promise.resolve(); }
  const t = document.startViewTransition(change);
  t.ready.catch(() => {});
  return t.finished.catch(() => {});
}

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  // 對話框開著時，提示要放進對話框才看得到
  ($("#detail").open ? $("#detail") : document.body).append(t);
  t.textContent = msg;
  requestAnimationFrame(() => t.classList.add("on"));
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}

/* ---------- 前台 ---------- */
const swatch = (tone) => `<span class="sw ${esc(tone || "other")}" aria-hidden="true"></span>`;

function drawFilters() {
  for (const [key, label] of COLOR_PARTS) {
    const used = Object.keys(TONES).filter((t) => cases.some((c) => c[key] && c[`${key}Tone`] === t));
    if (!used.includes(filter[key])) filter[key] = "";
    const row = $(`#tones-${key}`);
    row.hidden = !used.length;
    row.innerHTML = `<b>${label}</b><div class="tones" role="group" aria-label="${label}顏色">${used.map((t) =>
      `<button type="button" class="tone" data-part="${key}" data-tone="${t}">${swatch(t)}${TONES[t]}</button>`).join("")}</div>`;
  }
  $("#cats").innerHTML = ["全部", ...CATEGORIES].map((c) => `<button type="button" class="cat" data-cat="${c}">${c}</button>`).join("");
}

// 檯面、門板色號優先，其他欄位排後面
function score(c, q) {
  if (!q) return 1;
  const has = (...v) => v.some((x) => String(x ?? "").toLowerCase().includes(q));
  if (has(c.countertop, c.door)) return 2;
  return has(c.title, c.category, c.otherEquipment, c.note, ...EQUIPMENT.map(([k]) => c[k]), ...(c.extra || []).flatMap((x) => [x.label, x.value])) ? 1 : 0;
}

function highlight(text, q) {
  const s = String(text);
  const i = q ? s.toLowerCase().indexOf(q) : -1;
  return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`;
}

function cardHTML(c, q) {
  const colors = COLOR_PARTS.filter(([k]) => c[k]).map(([k, label]) =>
    `<div data-k="${k}"><dt>${label}</dt>${swatch(c[`${k}Tone`])}<dd>${highlight(c[k], q)}</dd></div>`).join("");
  return `<a class="card" href="#case-${c.id}" data-id="${c.id}" style="view-transition-name:card-${c.id}">
    <div class="pic">${c.photos[0] ? `<img src="${esc(c.photos[0])}" alt="${esc(c.title)}完工照" loading="lazy">` : "照片整理中"}${c.sample ? `<span class="tag">示範資料</span>` : ""}</div>
    <div class="card-in">
      <p class="meta"><span>${esc(c.category)}</span><span>${c.photos.length} 張照片</span></p>
      <h3 data-k="title">${esc(c.title)}</h3>
      <dl class="spec">${colors}</dl>
      <p class="more">看照片和用料 <i aria-hidden="true">→</i></p>
    </div></a>`;
}

function drawGrid() {
  const q = filter.q.trim().toLowerCase();
  const found = cases
    .filter((c) => (filter.cat === "全部" || c.category === filter.cat)
      && COLOR_PARTS.every(([k]) => !filter[k] || (c[k] && c[`${k}Tone`] === filter[k])))
    .map((c) => [score(c, q), c]).filter(([s]) => s)
    .sort((a, b) => b[0] - a[0]).map(([, c]) => c);

  document.querySelectorAll(".tone").forEach((b) => b.setAttribute("aria-pressed", filter[b.dataset.part] === b.dataset.tone));
  document.querySelectorAll(".cat").forEach((b) => b.setAttribute("aria-pressed", filter.cat === b.dataset.cat));

  const active = filter.countertop || filter.door || q || filter.cat !== "全部";
  $("#clear").hidden = !active;
  // 結果在下方，選了顏色後給一顆按鈕直接帶過去
  $("#jump").hidden = !((filter.countertop || filter.door || q) && found.length);
  $("#jump").textContent = `看找到的 ${found.length} 個案例 ↓`;
  $("#count").textContent = active ? `找到 ${found.length} 個案例` : `目前有 ${cases.length} 個案例`;
  $("#grid").innerHTML = found.map((c) => cardHTML(c, q)).join("")
    || `<div class="empty"><h3>目前沒有符合的案例</h3><p>換一個顏色，或看看全部案例。</p><button type="button" class="btn main" data-clear>看全部案例</button></div>`;
}

function clearFilters() {
  Object.assign(filter, { countertop: "", door: "", cat: "全部", q: "" });
  $("#q").value = "";
  animate(drawGrid);
}

$("#front").addEventListener("click", (e) => {
  const tone = e.target.closest(".tone");
  const cat = e.target.closest(".cat");
  if (tone) {
    const { part, tone: t } = tone.dataset;
    filter[part] = filter[part] === t ? "" : t;
    animate(drawGrid);
  } else if (cat) {
    filter.cat = cat.dataset.cat;
    animate(drawGrid);
  } else if (e.target.closest("#jump")) {
    $("#cats").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
  } else if (e.target.closest("#clear, [data-clear]")) clearFilters();
});
$("#q").addEventListener("input", (e) => { filter.q = e.target.value; drawGrid(); });

/* ---------- 案例內頁 ---------- */
const dlg = $("#detail");
let shot = 0;
let current = null;
let openedHere = false;

function detailHTML(c) {
  const n = c.photos.length;
  const rows = [
    ...EQUIPMENT.map(([k, label]) => [k, label, c[k]]),
    ...(c.extra || []).map((x, i) => [`extra${i}`, x.label || "設備", x.value]),
    ["otherEquipment", "其他設備", c.otherEquipment],
  ].filter(([, , v]) => v);
  // 示範版沒有登入，所以直接顯示修改按鈕；正式版只有店家登入後才會出現
  const edit = (part, label) => `<a class="edit" href="#admin-${c.id}${part}" aria-label="${label}">修改</a>`;
  const share = shareText(c);
  return `<div class="d-top"><button type="button" class="btn" data-close>← 回案例列表</button><span>${esc(c.category)}</span>${edit("", "修改這個案例")}</div>
  ${n ? `<div class="stage"><img src="${esc(c.photos[0])}" alt="${esc(c.title)}完工照，第 1 張">
    ${n > 1 ? `<button type="button" class="arrow prev" data-step="-1" aria-label="上一張照片">‹</button><button type="button" class="arrow next" data-step="1" aria-label="下一張照片">›</button><span class="num">1 / ${n}</span>` : ""}</div>
    ${n > 1 ? `<div class="thumbs">${c.photos.map((p, i) => `<button type="button" data-shot="${i}" aria-pressed="${i === 0}" aria-label="看第 ${i + 1} 張照片"><img src="${esc(p)}" alt=""></button>`).join("")}</div>` : ""}` : ""}
  <div class="d-in">
    <h2 id="d-title" data-k="title">${esc(c.title)}</h2>
    ${c.sample ? `<p class="sample">示範資料：圖庫照片，色號為示範用。</p>` : ""}
    <dl class="colors">${COLOR_PARTS.filter(([k]) => c[k]).map(([k, label]) =>
      `<div class="color" data-k="${k}">${swatch(c[`${k}Tone`])}<div><dt>${label}</dt><dd>${esc(c[k])}</dd></div></div>`).join("")}</dl>
    ${rows.length ? `<div class="h-row"><h3>用了哪些設備</h3>${edit("-equip", "修改用了哪些設備")}</div><dl class="rows">${rows.map(([k, label, v]) => `<div data-k="${k}"><dt>${esc(label)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl>` : ""}
    ${c.note ? `<div data-k="note"><div class="h-row"><h3>這個案子的特色</h3>${edit("-note", "修改這個案子的特色")}</div>${c.note.split(/\n{2,}/).map((p) => `<p>${esc(p)}</p>`).join("")}</div>` : ""}
    <div class="cta"><p>喜歡這個案例嗎？傳給廚具行，再告訴對方家裡的尺寸，就能照這個顏色和設備估價。</p>
      <div><a class="btn line" target="_blank" rel="noopener" href="https://line.me/R/share?text=${encodeURIComponent(share)}">用 LINE 傳這個案例</a>
      <button type="button" class="btn" data-copy>複製色號</button></div></div>
  </div>`;
}

function shareText(c) {
  const lines = [`我喜歡這個案例：${c.title}`, ...COLOR_PARTS.filter(([k]) => c[k]).map(([k, l]) => `${l}：${c[k]}`)];
  // 後台新增的案例只存在這台裝置，別人打不開連結，所以只附內建案例的網址
  if (SEED_CASES.some((s) => s.id === c.id)) lines.push(`${location.origin}${location.pathname}#case-${c.id}`);
  return lines.join("\n");
}

function showShot(i) {
  const n = current.photos.length;
  shot = (i + n) % n;
  const old = $(".stage img", dlg);
  const img = new Image();
  img.className = "in";
  img.alt = `${current.title}完工照，第 ${shot + 1} 張`;
  img.src = current.photos[shot];
  img.onload = () => img.parentElement?.classList.toggle("tall", img.naturalHeight > img.naturalWidth);
  old.replaceWith(img);
  $(".num", dlg).textContent = `${shot + 1} / ${n}`;
  dlg.querySelectorAll("[data-shot]").forEach((b, k) => b.setAttribute("aria-pressed", k === shot));
}

// 卡片照片放大成內頁照片
const cardImg = (id) => $(`.card[data-id="${id}"] .pic img`);
function openCase(c) {
  if (dlg.open && current?.id === c.id) return;
  current = c;
  shot = 0;
  const from = cardImg(c.id);
  if (from) from.style.viewTransitionName = "photo";
  animate(() => {
    if (from) from.style.viewTransitionName = "";
    dlg.innerHTML = detailHTML(c);
    if (!dlg.open) { dlg.showModal(); dlg.focus(); }
    dlg.scrollTop = 0;
    const img = $(".stage img", dlg);
    if (img && from) img.style.viewTransitionName = "photo";
  }).then(() => { const img = $(".stage img", dlg); if (img) img.style.viewTransitionName = ""; });
}
function hideCase() {
  if (!dlg.open) return;
  document.body.append($("#toast"));
  const to = cardImg(current.id);
  const img = $(".stage img", dlg);
  if (to && img) img.style.viewTransitionName = "photo";
  animate(() => {
    if (to && img) { img.style.viewTransitionName = ""; to.style.viewTransitionName = "photo"; }
    dlg.close();
  }).then(() => { if (to) to.style.viewTransitionName = ""; });
}
function leaveCase() {
  if (openedHere) history.back(); else location.hash = "";
}

dlg.addEventListener("cancel", (e) => { e.preventDefault(); leaveCase(); });
dlg.addEventListener("click", async (e) => {
  if (e.target === dlg || e.target.closest("[data-close]")) return leaveCase();
  const step = e.target.closest("[data-step]");
  const pick = e.target.closest("[data-shot]");
  if (step) showShot(shot + Number(step.dataset.step));
  else if (pick) showShot(Number(pick.dataset.shot));
  else if (e.target.closest("[data-copy]")) {
    try { await navigator.clipboard.writeText(shareText(current)); toast("已複製，可以貼到 LINE"); }
    catch { toast("沒有複製成功，請改用 LINE 傳送"); }
  }
});
dlg.addEventListener("keydown", (e) => {
  if (current?.photos.length > 1 && (e.key === "ArrowRight" || e.key === "ArrowLeft")) showShot(shot + (e.key === "ArrowRight" ? 1 : -1));
});

/* ---------- 廠商後台 ---------- */
const back = $("#back");
let photos = [];
let editing = null;

function field(key, label, ph, value, max = 160) {
  return `<div class="field"><label for="f-${key}">${label}</label><input id="f-${key}" name="${key}" maxlength="${max}" placeholder="${esc(ph)}" value="${esc(value)}"></div>`;
}
function colorField(key, label, ph, c) {
  return `<div class="pair">${field(key, `${label}色號`, ph, c[key])}
    <div class="field"><label for="f-${key}Tone">${label}顏色</label><select id="f-${key}Tone" name="${key}Tone">
      ${Object.entries(TONES).map(([v, n]) => `<option value="${v}"${(c[`${key}Tone`] || "white") === v ? " selected" : ""}>${n}</option>`).join("")}</select></div></div>`;
}

function extraRow(x = {}) {
  return `<div class="extra"><input data-x="label" maxlength="20" aria-label="設備名稱" placeholder="名稱，例：洗碗機" value="${esc(x.label)}">
    <input data-x="value" maxlength="160" aria-label="設備內容" placeholder="品牌、型號或說明" value="${esc(x.value)}">
    <button type="button" class="btn del" data-rmx>移除</button></div>`;
}
const readExtra = (root) => [...root.querySelectorAll(".extra")]
  .map((r) => ({ label: $("[data-x=label]", r).value.trim(), value: $("[data-x=value]", r).value.trim() }));

function drawAdmin(id) {
  editing = cases.find((c) => c.id === id) || null;
  const c = editing || { category: "廚房" };
  photos = editing ? [...editing.photos] : [];
  pvMode = "page";
  pvPhotos = pvLast = "";
  back.innerHTML = `
  <h1>${editing ? "編輯案例" : "新增一筆案例"}</h1>
  <p class="lead">一邊填，一邊就能看到客人會看到的樣子。欄位不用一次填完，沒填的不會顯示給客人看。</p>
  <div class="panes" role="group" aria-label="切換填寫與預覽"><button type="button" data-pane="edit" aria-pressed="true">填資料</button><button type="button" data-pane="view" aria-pressed="false">看預覽</button></div>
  <div class="studio" data-show="edit">
  <form class="form" novalidate>
    <div class="fields">
      <div class="two">
        ${field("title", "案例標題（必填）", "例：板橋陳宅 L 型白色廚房", c.title, 80)}
        <div class="field"><label for="f-category">櫃子種類</label><select id="f-category" name="category">${CATEGORIES.map((n) => `<option${n === c.category ? " selected" : ""}>${n}</option>`).join("")}</select></div>
      </div>
      <div><span class="lbl">完工照片</span>
        <label class="drop"><b>＋ 上傳照片</b><span>可以一次選很多張，會自動縮小</span><input type="file" accept="image/*" multiple></label>
        <div class="shots"></div>
        <p class="hint">第一張會當封面，建議放看得到整個廚房的照片。</p></div>
      <div class="key"><div><h2>客人最常找的色號</h2><p>客人會用這裡的顏色和色號來找案例。</p></div>
        <div data-kitchen>${colorField("countertop", "檯面", "材質／色號，例：人造石／雪白 C-101", c)}</div>
        ${colorField("door", "門板", "材質／色號，例：結晶鋼烤／霧白 W-102", c)}
      </div>
      <div class="block" data-part="equip"><div><h2>用了哪些設備</h2><p>有填的才會顯示。沒有的項目，可以自己加。</p></div>
        <div class="two" data-kitchen>${EQUIPMENT.map(([k, l, ph]) => field(k, l, ph, c[k])).join("")}</div>
        <div class="extras">${(c.extra || []).map(extraRow).join("")}</div>
        <button type="button" class="btn" data-add>＋ 新增一項設備</button>
        <div class="field"><label for="f-other">其他設備（整段文字）</label><textarea id="f-other" name="otherEquipment" rows="3" maxlength="1000" placeholder="一行寫一項，例：淨水器、洗碗機">${esc(c.otherEquipment)}</textarea></div>
      </div>
      <div class="block" data-part="note"><div><h2><label for="f-note">這個案子的特色</label></h2><p>想分成兩段，中間空一行就可以。</p></div>
        <div class="field"><textarea id="f-note" name="note" rows="5" maxlength="2000" placeholder="例：屋主常下廚，水槽加大；吊櫃下加工作燈，備料不背光。">${esc(c.note)}</textarea></div></div>
      <p class="err" role="alert" hidden></p>
      <div class="acts"><button class="btn main" type="submit">${editing ? "儲存修改" : "發布這個案例"}</button>${editing ? `<a class="btn" href="#admin">改成新增一筆</a>` : ""}</div>
    </div>
  </form>
  <aside class="preview" aria-label="網頁預覽">
    <div class="pv-bar"><strong>客人看到的樣子</strong>
      <div class="pv-tabs" role="group" aria-label="預覽哪一頁"><button type="button" data-pv="page" aria-pressed="true">案例內頁</button><button type="button" data-pv="card" aria-pressed="false">列表卡片</button></div></div>
    <div class="pv" tabindex="0" role="region" aria-label="預覽內容，可捲動"><div class="pv-in" inert></div></div>
  </aside>
  </div>
  <section class="list"><h2>已發布的案例（${cases.length}）</h2>
    ${cases.map((x) => `<div class="item" data-id="${x.id}">${x.photos[0] ? `<img src="${esc(x.photos[0])}" alt="">` : `<div class="none">無照片</div>`}
      <div><strong>${esc(x.title)}</strong><p>${esc([x.category + (x.sample ? "・示範資料" : ""), ...COLOR_PARTS.filter(([k]) => x[k]).map(([k, l]) => `${l} ${x[k]}`)].join("・"))}</p></div>
      <a class="btn" href="#admin-${x.id}">編輯</a><button type="button" class="btn del" data-del>刪除</button></div>`).join("")}
    <div class="note"><p>這是示範後台，不用登入就能試。新增的內容只存在這台裝置的瀏覽器，別人看不到；正式版會加上帳號密碼，並存到雲端。</p>
      <button type="button" class="link" data-reset>還原成原本的示範案例</button></div>
  </section>`;
  syncKitchen();
  drawShots();
}

/* 即時預覽：直接用前台的版型畫，和發布後的樣子一致 */
let pvMode = "page";
let pvPhotos = "";
let pvLast = "";
function readForm() {
  const data = Object.fromEntries([...new FormData($("form", back))].filter(([, v]) => typeof v === "string").map(([k, v]) => [k, v.trim()]));
  if (data.category !== "廚房") for (const k of ["countertop", ...EQUIPMENT.map(([n]) => n)]) data[k] = "";
  data.extra = readExtra(back).filter((x) => x.value);
  return data;
}
function drawPreview(changed = "") {
  const box = $(".pv-in", back);
  const c = { ...editing, ...readForm(), photos, id: editing?.id ?? 0 };
  c.title ||= "案例標題會在這裡";
  const next = document.createElement("div");
  next.innerHTML = pvMode === "card" ? cardHTML(c, "") : detailHTML(c);
  $("#d-title", next)?.removeAttribute("id");
  $(".card", next)?.removeAttribute("style");
  if (pvMode === "page" && !photos.length) $(".d-top", next).insertAdjacentHTML("afterend", `<div class="pic">照片會出現在這裡</div>`);
  // 照片沒變就沿用原本的元素，打字時才不會閃
  const sig = `${pvMode}|${photos.length}|${photos.map((p) => p.length + p.slice(-24)).join()}`;
  if (sig === pvPhotos && box.childElementCount) {
    for (const s of [".stage img", ".thumbs", ".pic img"]) {
      const [a, b] = [$(s, box), $(s, next)];
      if (a && b) b.replaceWith(a);
    }
  }
  pvPhotos = sig;
  box.replaceChildren(...next.childNodes);

  // 正在填的欄位在預覽裡捲到看得見的地方，並閃一下
  const part = changed.replace(/Tone$/, "");
  const hit = part && $(`[data-k="${part}"]`, box);
  if (!hit) { pvLast = ""; return; }
  const view = $(".pv", back);
  const [h, v] = [hit.getBoundingClientRect(), view.getBoundingClientRect()];
  if (h.top < v.top + 80 || h.bottom > v.bottom - 20) view.scrollBy({ top: h.top - v.top - v.height / 3, behavior: calm.matches ? "auto" : "smooth" });
  if (part !== pvLast) hit.classList.add("hit");
  pvLast = part;
}

function syncKitchen() {
  const kitchen = $("[name=category]", back).value === "廚房";
  back.querySelectorAll("[data-kitchen]").forEach((el) => { el.hidden = !kitchen; });
}
function drawShots() {
  $(".shots", back).innerHTML = photos.map((p, i) =>
    `<div><img src="${esc(p)}" alt="第 ${i + 1} 張完工照">${i ? "" : "<em>封面</em>"}<button type="button" data-rm="${i}" aria-label="移除第 ${i + 1} 張照片"></button></div>`).join("");
  drawPreview();
}
function fail(msg) {
  const p = $(".err", back);
  p.textContent = msg;
  p.hidden = !msg;
}

async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(bmp.width * k);
  cv.height = Math.round(bmp.height * k);
  cv.getContext("2d").drawImage(bmp, 0, 0, cv.width, cv.height);
  bmp.close();
  return cv.toDataURL("image/jpeg", 0.82);
}
async function addFiles(files) {
  const list = $(".shots", back);
  fail("");
  for (const f of files) {
    try {
      const data = await shrink(f);
      if (!list.isConnected) return; // 已經換到別筆
      if (photos.length >= 12) { fail("一個案例最多 12 張照片。"); break; }
      photos.push(data);
      drawShots();
    } catch { fail(`「${f.name}」打不開，請換一張 JPG 或 PNG 照片。`); }
  }
}

back.addEventListener("change", (e) => {
  if (e.target.name === "category") { syncKitchen(); drawPreview(); }
  if (e.target.type === "file") { addFiles([...e.target.files]); e.target.value = ""; }
});
back.addEventListener("input", (e) => {
  const row = e.target.closest(".extra");
  if (!row) return;
  const rows = [...back.querySelectorAll(".extra")];
  const before = rows.slice(0, rows.indexOf(row)).filter((r) => $("[data-x=value]", r).value.trim()).length;
  drawPreview(`extra${before}`);
});
back.addEventListener("input", (e) => { if (e.target.name && e.target.name !== "category") drawPreview(e.target.name); });
for (const type of ["dragover", "dragleave", "drop"]) {
  back.addEventListener(type, (e) => {
    const zone = e.target.closest?.(".drop");
    if (!zone) return;
    e.preventDefault();
    zone.classList.toggle("over", type === "dragover");
    if (type === "drop") addFiles([...e.dataTransfer.files].filter((f) => f.type.startsWith("image/")));
  });
}

back.addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = readForm();
  if (readExtra(back).some((x) => x.label && !x.value)) { fail("有一項新增的設備只填了名稱，請補上內容，或按「移除」。"); return; }
  if (!data.title) { fail("請先填案例標題，例如「板橋陳宅 L 型廚房」。"); $("[name=title]", back).focus(); return; }
  const btn = $("[type=submit]", back);
  btn.disabled = true;
  const item = { ...editing, ...data, photos, id: editing?.id ?? Math.max(Date.now(), ...cases.map((c) => c.id + 1)) };
  try {
    await commit(editing ? cases.map((c) => (c.id === item.id ? item : c)) : [item, ...cases]);
    clearFilters();
    const done = editing ? "已儲存修改" : "案例已發布";
    location.hash = editing ? `#case-${item.id}` : ""; // 改完直接看結果
    setTimeout(() => toast(done), 500);
  } catch {
    btn.disabled = false;
    fail("沒有存成功，可能是這台裝置空間不足。請減少照片再試一次。");
  }
});

back.addEventListener("click", async (e) => {
  const rm = e.target.closest("[data-rm]");
  if (rm) { photos.splice(Number(rm.dataset.rm), 1); return drawShots(); }
  if (e.target.closest("[data-add]")) {
    $(".extras", back).insertAdjacentHTML("beforeend", extraRow());
    $(".extra:last-child [data-x=label]", back).focus();
    return;
  }
  const rmx = e.target.closest("[data-rmx]");
  if (rmx) { rmx.closest(".extra").remove(); $("[data-add]", back).focus(); return drawPreview(); }
  const pv = e.target.closest("[data-pv]");
  const pane = e.target.closest("[data-pane]");
  if (pv || pane) {
    const b = pv || pane;
    b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b));
    if (pv) { pvMode = pv.dataset.pv; drawPreview(); $(".pv", back).scrollTop = 0; }
    else { $(".studio", back).dataset.show = pane.dataset.pane; $(".panes", back).scrollIntoView({ block: "nearest" }); }
    return;
  }
  const del = e.target.closest("[data-del], [data-reset]");
  if (!del) return;
  if (!del.dataset.sure) {
    const label = del.textContent;
    del.dataset.sure = "1";
    del.textContent = del.matches("[data-reset]") ? "再按一次，清掉所有修改" : "確定刪除";
    del.classList.toggle("sure", del.matches(".btn"));
    setTimeout(() => { delete del.dataset.sure; del.textContent = label; del.classList.remove("sure"); }, 4000);
    return;
  }
  try {
    if (del.matches("[data-reset]")) {
      await db.reset();
      cases = SEED_CASES;
      drawFilters();
      drawGrid();
      toast("已還原");
    } else {
      const id = Number(del.closest("[data-id]").dataset.id);
      await commit(cases.filter((c) => c.id !== id));
      toast("已刪除");
      if (editing && editing.id !== id) { del.closest(".item").remove(); $(".list h2", back).textContent = `已發布的案例（${cases.length}）`; return; }
    }
    if (location.hash === "#admin") {
      if (del.matches("[data-reset]")) drawAdmin(); // 新增表單已填的內容在刪除時保留
      else { del.closest(".item").remove(); $(".list h2", back).textContent = `已發布的案例（${cases.length}）`; }
    } else location.hash = "#admin";
  } catch { toast("沒有成功，請再試一次"); }
});

/* ---------- 網址切換 ---------- */
let frontScroll = 0;
let view = null;
function route(e) {
  const [, name, id, part] = location.hash.match(/^#(admin|case)(?:-(\d+))?(?:-(equip|note))?$/) || [];
  const next = name === "admin" ? "admin" : "front";
  const fromList = Boolean(e) && view === "front"; // 從後台過來的，關掉時要回列表，不是回後台
  if (next !== view) {
    if (view === "front") frontScroll = scrollY;
    view = next;
    $("#front").hidden = next !== "front";
    back.hidden = next !== "admin";
    document.querySelectorAll("[data-nav]").forEach((a) => a.setAttribute("aria-current", a.dataset.nav === next ? "page" : "false"));
    if (e) scrollTo(0, next === "front" ? frontScroll : 0);
  }
  if (next === "admin") {
    if (dlg.open) dlg.close();
    drawAdmin(Number(id));
    if (e) scrollTo(0, 0);
    // 從案例內頁按「修改」進來，直接帶到那一塊
    const block = part && $(`[data-part=${part}]`, back);
    if (block) { block.scrollIntoView(); block.classList.add("hit"); }
    return;
  }
  const c = name === "case" && cases.find((x) => x.id === Number(id));
  if (c) { openedHere = fromList; openCase(c); } else hideCase();
}

(async () => {
  try { cases = (await db.load()) || SEED_CASES; } catch { /* 無法存取時用內建案例 */ }
  drawFilters();
  drawGrid();
  addEventListener("hashchange", route);
  // 直接開案例連結時，等櫃門拉開再打開案例
  if (location.hash.startsWith("#case")) await window.introDone;
  route();
})();
