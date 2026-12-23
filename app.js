import { openStore } from "./store.js?v=7";
import { initStage } from "./stage.js?v=12";
import { DRUM_MS, TAG, buildCard, medalOf, ranking, shareText, winnersOf } from "./end.js?v=17";
import { buildShot } from "./shot.js?v=18";

const q = new URLSearchParams(location.search);
const room = (q.get("room") || "xmas").replace(/[^\w-]/g, "") || "xmas";
const role = q.get("role");
const app = document.getElementById("app");

let S = {};
let store;

// ---------- 状態の読み出し ----------
const DEF = { buzzerLimit: 30, extra: 10, ptBuzzer: 3, ptOther: 1, ptWrong: 0,
  others: 2 }; // others … 押した人が正解したとき、ほかの人に ptOther 点を 0:あげない 1:回答が合ってた人だけ 2:全員
const settings = () => ({ ...DEF, ...(S.settings || {}) });
const game = () => ({ round: 1, armed: false, reveal: 0, view: "grid", ...(S.game || {}) });
const players = () =>
  Object.entries(S.players || {})
    .map(([id, p]) => ({ id, score: 0, ...p }))
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
const rk = (g = game()) => "r" + g.round;
const answers = () => (S.answers || {})[rk()] || {};
const marks = () => (S.marks || {})[rk()] || {};
const nameOf = (id) => S.players?.[id]?.name || "？";
const sec = (ms) => Math.max(0, Math.ceil(ms / 1000));

// 早押し後のタイマーはデータから毎回計算する（誰かが止めなくても全員同じ結果になる）
function timing(g = game(), s = settings()) {
  if (!g.buzzer) return { phase: g.armed ? "armed" : "idle" };
  if (g.reveal > 0) return { phase: "closed" };
  const now = store.now();
  const limitAt = g.buzzAt + s.buzzerLimit * 1000;
  const doneAt = g.submittedAt ? Math.min(g.submittedAt, limitAt) : now >= limitAt ? limitAt : null;
  if (g.closedAt && now >= g.closedAt) return { phase: "closed" };
  if (doneAt == null) return { phase: "buzzer", remain: limitAt - now };
  const deadline = doneAt + s.extra * 1000;
  if (now < deadline) return { phase: "countdown", remain: deadline - now };
  return { phase: "closed" };
}

function statusText(g, t) {
  if (g.reveal > 0) {
    if (g.judged === "correct") return "⭕ 正解！";
    if (g.judged === "wrong") return "❌ 不正解… 全員オープン！";
    if (g.reveal >= 2) return "全員オープン！";
    return `${nameOf(g.buzzer)} さんの回答は…`;
  }
  switch (t.phase) {
    case "idle": return "準備中";
    case "armed": return "🔔 早押し受付中";
    case "buzzer": return `⚡ ${nameOf(g.buzzer)} さん！ 回答中（${sec(t.remain)}）`;
    case "countdown": return `⏱ のこり ${sec(t.remain)} 秒`;
    case "closed": return "締め切り！";
  }
}

// ---------- 小道具 ----------
function el(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// ---------- アイコン ----------
// X のアカウント名があれば icons/<アカウント名>.jpg（事前にダウンロードして同梱）→ 無ければ unavatar → それも無ければ頭文字の丸
function hueOf(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.codePointAt(0)) % 360; return h; }
function avatar(p, cls = "") {
  const ch = esc([...(p.name || "？")][0]);
  const h = hueOf(p.name);
  if (p.x) return `<img class="av ${cls}" src="icons/${encodeURIComponent(p.x)}.jpg" data-x="${esc(p.x)}" data-ch="${ch}" data-h="${h}" alt="">`;
  return `<span class="av fb ${cls}" style="--h:${h}">${ch}</span>`;
}
document.addEventListener("error", (e) => {
  const img = e.target;
  if (!(img instanceof HTMLImageElement) || !img.classList.contains("av")) return;
  if (!img.dataset.tried) { img.dataset.tried = "1"; img.src = `https://unavatar.io/x/${encodeURIComponent(img.dataset.x)}?fallback=false`; return; }
  const s = document.createElement("span");
  s.className = img.className + " fb"; s.style.setProperty("--h", img.dataset.h); s.textContent = img.dataset.ch;
  img.replaceWith(s);
}, true);

// 2回タップで実行（誤操作よけ。ブラウザの confirm が使えない環境でも動く）
function twoTap(btn, fn, ask = "もう一度タップで実行") {
  if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; fn(); return; }
  btn.dataset.label = btn.textContent; btn.dataset.armed = "1"; btn.textContent = "⚠ " + ask;
  setTimeout(() => { if (btn.dataset.armed) { delete btn.dataset.armed; btn.textContent = btn.dataset.label; } }, 3000);
}
function flash(btn, msg) {
  const old = btn.textContent; btn.textContent = msg; setTimeout(() => (btn.textContent = old), 1500);
}
const playerUrl = () => `${location.origin}${location.pathname}?room=${room}&role=player`;

let audio;
function beep(freq, dur = 0.15, type = "square", vol = 0.15, delay = 0) {
  if (!audio) return;
  const o = audio.createOscillator(), gn = audio.createGain();
  o.type = type; o.frequency.value = freq;
  const t0 = audio.currentTime + delay;
  gn.gain.setValueAtTime(vol, t0);
  gn.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(gn).connect(audio.destination);
  o.start(t0); o.stop(t0 + dur);
}
const sfx = {
  buzz: () => { beep(880, 0.12); beep(1320, 0.3, "square", 0.15, 0.12); },
  tick: () => beep(660, 0.08, "sine", 0.2),
  end: () => beep(440, 0.6, "triangle", 0.25),
  correct: () => [784, 988, 1175, 1568].forEach((f, i) => beep(f, 0.25, "triangle", 0.2, i * 0.1)),
  wrong: () => { beep(150, 0.5, "sawtooth", 0.15); beep(140, 0.5, "sawtooth", 0.15, 0.25); },
  drum: () => { for (let i = 0; i < 42; i++) beep(i % 2 ? 95 : 110, 0.07, "triangle", 0.08 + i * 0.005, i * 0.08); },
  fanfare: () => { [523, 523, 523, 698, 880, 784, 880, 1047].forEach((f, i) => beep(f, i === 7 ? 1 : 0.2, "triangle", 0.25, [0, 0.13, 0.26, 0.4, 0.62, 0.84, 0.98, 1.12][i])); },
  flip: () => beep(1200, 0.05, "sine", 0.1),
};

// ---------- LINE のアプリ内ブラウザ対策 ----------
// LINE 公式の openExternalBrowser=1 を付けて開き直すと、外のブラウザ（Chrome / Safari）で開く。
// それでも LINE 内に残ったときは上部に案内を出す。デモの小窓の中では親ページが案内を出すので何もしない。
function escapeLine() {
  if (!/\bLine\//i.test(navigator.userAgent) || window.top !== window) return;
  if (!/openExternalBrowser=1/.test(location.search)) {
    const u = new URL(location.href); u.searchParams.set("openExternalBrowser", "1");
    location.replace(u.href); return;
  }
  document.body.prepend(el(`<div class="linewarn"><b>LINEの中のブラウザだと正しく動かないよ</b><br>右上のメニュー（︙ や 共有ボタン）から「ブラウザで開く」「Safariで開く」を選んで、Chrome か Safari で開き直してね。</div>`));
}

// ---------- 起動 ----------
(async () => {
  escapeLine();
  store = await openStore(room);
  if (!["log", "replay", "shot"].includes(role)) initStage("quiz", room, role);
  const view = { screen: Screen, host: Host, player: Player, log: Log, replay: Replay, shot: Screen }[role] || Landing;
  const v = view();
  if (role === "shot") {
    let raw = {};
    store.subscribe((s) => (raw = s));
    window.addEventListener("hashchange", () => { S = pastState(raw); });
  }
  if (store.mode === "local" && role !== "shot") {
    document.body.appendChild(el(`<div class="localbadge">ローカルモード（このPC内だけ）</div>`));
  }
  let loaded = false;
  store.subscribe((s) => { S = role === "shot" ? pastState(s) : s; loaded = true; v.render(); });
  setInterval(() => loaded && v.render(), 200);
})();

// ---------- 参加状況（司会画面だけに出す） ----------
// 参加者のスマホが、名前を選んでいる間 BEAT_MS ごとに online/<id> に時刻を書く。
const BEAT_MS = 10000, ALIVE_MS = 25000, OLD_MS = 6 * 3600 * 1000; // OLD より古い記録は前回のテストとみなす
const HOST_X = "nanatsu_escape"; // 司会のななっちゃん。プレイヤーとして入ったときだけ人数に数える
function attendance() {
  const now = store.now(), on = [], away = [], yet = [];
  for (const p of players()) {
    const t = S.online?.[p.id];
    if (t && now - t < ALIVE_MS) on.push(p);
    else if (p.x === HOST_X) continue;
    else if (t && now - t < OLD_MS) away.push(p);
    else yet.push(p);
  }
  return { on, away, yet, total: on.length + away.length + yet.length };
}

// 参加用QR：第1問の読み上げを始めるまでは、全員が名前を選ぶまで自動で出す。司会のボタン（qrMode: on / off）が優先。
function qrShown() {
  const g = game();
  if (g.ended) return false;
  if (g.qrMode) return g.qrMode === "on";
  return g.round === 1 && timing(g).phase === "idle" && attendance().yet.length > 0;
}

// ---------- 終了画面 ----------
// 司会のななっちゃんは、プレイヤーとして入ったか得点があるときだけ順位に入れる
const finalRows = () => ranking(players().filter((p) => p.x !== HOST_X || S.online?.[p.id] || p.score));
const drumming = (g) => g.ended && store.now() - (g.endedAt || 0) < DRUM_MS;

// ---------- トップ ----------
function Landing() {
  document.body.className = "landing";
  const base = `${location.pathname}?room=${room}`;
  app.innerHTML = `
    <h1>🎄 クリスマス会 早押しクイズ</h1>
    <div class="hashtag">#ゆるクリパ2026</div>
    <p class="muted">部屋: <b>${esc(room)}</b></p>
    <a class="bigbtn" href="${base}&role=screen">📺 スクリーン（みんなで見る画面）</a>
    <a class="bigbtn" href="${base}&role=host">🎤 司会（ななっちゃん用）</a>
    <a class="bigbtn" href="${base}&role=player">📱 プレイヤー（参加者のスマホ）</a>
    <a class="bigbtn" href="${logUrl()}">📸 問題ごとの記録</a>
    <a class="bigbtn ghost" href="demo.html?room=demo">🧪 デモ（全部の画面を1枚で試す）</a>`;
  return { render() {} };
}

// ---------- 問題ごとの記録（あとからスクショ用） ----------
// 終わった問題の番号。いまの問題は、得点を加算するまで入れない（回答のネタバレ防止）
function doneRounds(st) {
  const g = { round: 1, ...(st.game || {}) }, out = [];
  for (let n = 1; n <= g.round; n++) {
    if (n === g.round && !g.scored) continue;
    if (st.history?.["r" + n] || Object.keys(st.answers?.["r" + n] || {}).length) out.push(n);
  }
  return out;
}
// 終わった問題を「全員オープン」の状態に戻したデータ。これをスクリーンの画面にそのまま渡す（保存データは変えない）
function pastState(st, n = Number(location.hash.slice(1)) || 1) {
  const g = st.game || {};
  if (!doneRounds(st).includes(n)) return { players: st.players, game: { round: n, qrMode: "off" } };
  const h = st.history?.["r" + n] || (n === (g.round || 1) ? { buzzer: g.buzzer, judged: g.judged, delta: g.lastDelta } : {});
  return { ...st, game: { round: n, qrMode: "off", reveal: 2, scored: true, buzzer: h.buzzer || null, judged: h.judged || null, lastDelta: h.delta || {}, buzzAt: 1, submittedAt: 1, closedAt: 1 } };
}
// 終わった問題を画像ファイルにする。tall はスマホ向けの縦長
async function makeShot(past, n, tall = false) {
  const g = past.game, ans = past.answers?.["r" + n] || {}, mk = past.marks?.["r" + n] || {};
  let ps = Object.entries(past.players || {}).map(([id, p]) => ({ id, ...p })).sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (tall) ps = ps.filter((p) => p.x !== HOST_X || ans[p.id] || g.buzzer === p.id).sort((a, b) => (b.id === g.buzzer) - (a.id === g.buzzer));
  const status = g.judged === "correct" ? "⭕ 正解！" : g.judged === "wrong" ? "❌ 不正解… 全員オープン！" : "全員オープン！";
  const tiles = ps.map((p) => {
    const buz = p.id === g.buzzer;
    return { ...p, buz, text: ans[p.id]?.text?.trim() || "（無回答）", delta: g.lastDelta?.[p.id] || 0,
      ok: buz ? g.judged === "correct" : !!mk[p.id], ng: buz && g.judged === "wrong" };
  });
  const blob = await buildShot({ n, status, judged: g.judged, tiles, hueOf, tall });
  return new File([blob], `yuru-xmas-2026-q${String(n).padStart(2, "0")}${tall ? "-tate" : ""}.png`, { type: "image/png" });
}
// スマホは共有画面から「画像を保存」（写真アプリに入る）。パソコンはそのままダウンロード。
// 戻り値 "again" は、時間がかかって共有画面を開けなかったとき（もう一度タップすれば開ける）
async function saveImage(file) {
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return; } catch (e) {
      if (e.name === "AbortError") return;
      if (e.name === "NotAllowedError") return "again";
    }
  }
  const a = document.createElement("a"), url = URL.createObjectURL(file);
  a.href = url; a.download = file.name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
// スクリーンと同じ画面（1280×720）を、端末の幅に合わせて縮めて見せる
function Replay() {
  document.body.className = "replay";
  app.innerHTML = `<div class="shotbox"><iframe title="スクリーン" src="${location.pathname}?room=${room}&role=shot${location.hash || "#1"}"></iframe></div>
    <nav><button data-d="-1">◀ 前</button><b></b><button data-d="1">次 ▶</button><button class="save" disabled>画像を準備中…</button></nav><p>画面をタップすると、下のボタンが消えてスクショしやすくなるよ</p>`;
  const box = app.querySelector(".shotbox"), fr = app.querySelector("iframe"), label = app.querySelector("nav b");
  let n = Number(location.hash.slice(1)) || 1;
  const go = (m) => { n = m; history.replaceState(null, "", "#" + n); fr.contentWindow.location.hash = n; render(); };
  const fit = () => { const d = document.documentElement, k = Math.min(d.clientWidth / 1280, d.clientHeight / 720); fr.style.transform = `scale(${k})`; box.style.width = 1280 * k + "px"; box.style.height = 720 * k + "px"; };
  const render = () => {
    const ds = doneRounds(S), i = ds.indexOf(n);
    if (ds.length && i < 0) return go(ds[0]);
    prepare(i >= 0);
    label.textContent = ds.length ? `第 ${n} 問（${i + 1} / ${ds.length}）` : "まだ終わった問題がないよ";
    app.querySelector("[data-d='-1']").disabled = i <= 0;
    app.querySelector("[data-d='1']").disabled = i < 0 || i >= ds.length - 1;
  };
  // 画像は先に作っておく（押してから作ると、iPhone で共有画面が開けないことがある）
  const saveBtn = app.querySelector(".save");
  let shotKey = "", file = null, timer;
  const prepare = (ok) => {
    const past = ok ? pastState(S, n) : null;
    const key = ok ? JSON.stringify([n, past.players, past.answers?.["r" + n], past.marks?.["r" + n], past.game]) : "";
    if (key === shotKey) return;
    shotKey = key; file = null; saveBtn.disabled = true; saveBtn.textContent = ok ? "画像を準備中…" : "🖼 画像を保存";
    clearTimeout(timer);
    if (!ok) return;
    timer = setTimeout(() => makeShot(past, n).then((f) => {
      if (key !== shotKey) return;
      file = f;
      saveBtn.disabled = false; saveBtn.textContent = "🖼 画像を保存";
    }).catch(() => { if (key === shotKey) saveBtn.textContent = "画像を作れなかったよ"; }), 150);
  };
  saveBtn.onclick = () => file && saveImage(file);
  const move = (d) => { const ds = doneRounds(S), m = ds[ds.indexOf(n) + d]; if (m) go(m); };
  box.onclick = () => document.body.classList.toggle("clean");
  app.querySelector("nav").onclick = (e) => { const b = e.target.closest("[data-d]"); if (b) move(Number(b.dataset.d)); };
  addEventListener("keydown", (e) => { if (e.key === "ArrowLeft") move(-1); if (e.key === "ArrowRight") move(1); });
  addEventListener("resize", fit); fit();
  return { render };
}
const replayUrl = (n) => `${location.pathname}?room=${room}&role=replay#${n}`;
const logUrl = () => `${location.pathname}?room=${room}&role=log`;
function Log() {
  document.body.className = "log";
  let key = null, files = {};
  app.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-save]");
    if (!b || b.disabled) return;
    const n = Number(b.dataset.save), cache = files;
    b.disabled = true; b.textContent = "画像を作っています…";
    let label = "🖼 画像を保存";
    try {
      cache[n] ||= await makeShot(pastState(S, n), n, true);
      if (await saveImage(cache[n]) === "again") label = "できたよ！もう一度タップで保存";
    } catch { label = "作れなかったよ。もう一度タップ"; }
    b.disabled = false; b.textContent = label;
  });
  return {
    render() {
      const g = game(), ps = players(), cards = [];
      for (const n of doneRounds(S)) {
        const k = "r" + n, ans = S.answers?.[k] || {}, mk = S.marks?.[k] || {};
        const h = S.history?.[k] || (n === g.round ? { buzzer: g.buzzer, judged: g.judged, delta: g.lastDelta } : null);
        const list = ps.filter((p) => p.x !== HOST_X || ans[p.id] || h?.buzzer === p.id).sort((a, b) => (b.id === h?.buzzer) - (a.id === h?.buzzer));
        cards.push(`<section><header><b>第 ${n} 問</b><small>${TAG}</small></header>
          ${h?.buzzer ? `<p>⚡ ${esc(nameOf(h.buzzer))} さんが早押し → ${h.judged === "correct" ? "⭕ 正解" : "❌ 不正解"}</p>` : ""}
          <div class="lgrid">${list.map((p) => {
            const d = h?.delta?.[p.id], buz = h?.buzzer === p.id, ok = buz ? h.judged === "correct" : !!mk[p.id];
            return `<div class="${ok ? "ok" : ""}${buz ? " buz" : ""}">${avatar(p, "mini")}<span><i>${esc(p.name)}${d ? `<em>${d > 0 ? "+" : ""}${d}</em>` : ""}</i>${esc(ans[p.id]?.text?.trim() || "（無回答）")}</span></div>`;
          }).join("")}</div></section><button class="logsave" data-save="${n}">🖼 画像を保存</button><a class="loglink" href="${replayUrl(n)}">📺 第 ${n} 問をスクリーンと同じ表示（横長）で見る</a>`);
      }
      const html = cards.join("") || `<p class="none">まだ終わった問題がないよ</p>`;
      if (html !== key) { key = html; files = {}; app.innerHTML = html; }
    },
  };
}

// 長い回答は、名前や⭕❌に重ならない大きさまで文字を小さくする
function fitAnswer(e) {
  e.style.fontSize = "";
  let px = parseFloat(getComputedStyle(e).fontSize);
  const max = e.parentElement.clientHeight * 0.58;
  if (!max) { delete e.dataset.size; return; } // 順位表などで隠れている間は、次に見えたときに測る
  while (e.scrollHeight > max && px > 8) { px *= 0.93; e.style.fontSize = px + "px"; }
}

// ---------- スクリーン ----------
function Screen() {
  document.body.className = "screen";
  app.innerHTML = `
    <header><div class="title">🎄 あらすじクイズ</div><div class="hashtag">#ゆるクリパ2026</div><div class="round"></div></header>
    <div class="status"></div>
    <main><div class="grid"></div><div class="rank hidden"></div></main>
    <div class="qr hidden"><div class="qrbox"></div><p>スマホで読み取って参加！</p><p class="url"></p></div>
    <div class="end hidden"></div>
    ${role === "shot" ? "" : '<button class="soundbtn">🔊 クリックで効果音ON</button>'}`;
  const end = app.querySelector(".end");
  let endKey = "";
  const renderEnd = (g) => {
    const drum = drumming(g), rows = g.ended ? finalRows() : [];
    const key = !g.ended ? "" : drum ? "drum" : JSON.stringify(rows.map((p) => [p.id, p.name, p.x, p.score]));
    if (key === endKey) return;
    const reveal = endKey === "drum";
    endKey = key;
    end.classList.toggle("hidden", !g.ended);
    if (!g.ended) { end.innerHTML = ""; return; }
    if (drum) { sfx.drum(); end.innerHTML = `<div class="endwait"><small>${TAG}</small>優勝は……</div>`; return; }
    const win = winnersOf(rows);
    if (reveal && win.length) sfx.fanfare();
    end.innerHTML = `
      <div class="endwin${reveal ? " pop" : ""}">
        <small>${TAG}</small><h2>結果発表！</h2>
        <div class="endfaces n${Math.min(win.length, 4)}">${win.map((p) => `<div>${avatar(p)}<b>${esc(p.name)}</b></div>`).join("")}</div>
        <div class="endlabel">${win.length ? `🥇 優勝${win.length > 1 ? "（同点）" : ""}<span>${win[0].score}点</span>` : "おつかれさまでした！"}</div>
      </div>
      <div class="endrank" style="--n:${rows.length}">${rows.map((p) => `<div class="${p.rank === 1 && p.score > 0 ? "first" : ""}"><i>${p.rank <= 3 && p.score > 0 ? medalOf(p.rank) : p.rank}</i>${avatar(p)}<span>${esc(p.name)}</span><b>${p.score}点</b></div>`).join("")}</div>
      ${win.length ? `<div class="confetti">${Array.from({ length: 70 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${["#f2c14e", "#d7263d", "#fdf8ee", "#2bb673"][i % 4]};animation-delay:${((i * 53) % 40) / 10}s;animation-duration:${4 + (i % 5) * 0.6}s"></i>`).join("")}</div>` : ""}`;
  };
  const $ = (s) => app.querySelector(s);
  const grid = $(".grid"), rank = $(".rank"), statusEl = $(".status"), qr = $(".qr");
  if (role !== "shot") $(".soundbtn").onclick = (e) => { audio = new AudioContext(); e.target.remove(); };
  $(".url").textContent = playerUrl();
  if (window.qrcode) {
    const qc = window.qrcode(0, "M"); qc.addData(playerUrl()); qc.make();
    $(".qrbox").innerHTML = qc.createSvgTag({ cellSize: 10, margin: 2, scalable: true });
  }
  const tiles = new Map();
  let prev = {}, rankKey = "";

  return {
    render() {
      const g = game(), t = timing(g), ps = players(), ans = answers(), mk = marks();
      renderEnd(g);
      $(".round").textContent = `第 ${g.round} 問`;
      statusEl.textContent = statusText(g, t);
      statusEl.className = "status " + t.phase + (g.judged ? " " + g.judged : "");
      qr.classList.toggle("hidden", !qrShown());

      // 効果音
      const secLeft = t.phase === "countdown" ? sec(t.remain) : null;
      if (g.buzzer && g.buzzer !== prev.buzzer) sfx.buzz();
      if (secLeft != null && secLeft <= 3 && secLeft !== prev.secLeft) sfx.tick();
      if (t.phase === "closed" && prev.phase && prev.phase !== "closed" && !g.reveal) sfx.end();
      if (g.reveal !== prev.reveal && g.reveal > 0) sfx.flip();
      if (g.judged && g.judged !== prev.judged) sfx[g.judged]();
      prev = { buzzer: g.buzzer, secLeft, phase: t.phase, reveal: g.reveal, judged: g.judged };

      const showRank = g.view === "rank";
      grid.classList.toggle("hidden", showRank);
      rank.classList.toggle("hidden", !showRank);

      if (showRank) {
        const sorted = [...ps].sort((a, b) => b.score - a.score);
        const key = JSON.stringify(sorted.map((p) => [p.name, p.score, p.x]));
        if (key !== rankKey) {
          rankKey = key;
          let r = 0, last = null;
          rank.innerHTML = sorted.map((p, i) => {
            if (p.score !== last) { r = i + 1; last = p.score; }
            return `<div class="rankrow r${r}"><span class="rn">${r}</span><span class="rname">${avatar(p)}${esc(p.name)}</span><span class="rscore">${p.score} pt</span></div>`;
          }).join("");
        }
        return;
      }

      const ids = ps.map((p) => `${p.id}:${p.x || ""}`).join(",");
      if (grid.dataset.ids !== ids) {
        grid.dataset.ids = ids;
        grid.innerHTML = ""; tiles.clear();
        grid.style.setProperty("--cols", Math.max(1, Math.ceil(Math.sqrt(ps.length))));
        for (const p of ps) {
          const tile = el(`<div class="tile"><div class="inner">
            <div class="face front">${avatar(p, "avbig")}<div class="name"></div><div class="typing"></div><div class="pts"></div></div>
            <div class="face back"><div class="who">${avatar(p, "mini")}<span class="name"></span></div><div class="ans"></div><div class="delta"></div></div>
          </div></div>`);
          grid.appendChild(tile); tiles.set(p.id, tile);
        }
      }
      for (const p of ps) {
        const tile = tiles.get(p.id);
        const isB = g.buzzer === p.id;
        const flipped = g.reveal >= 2 || (g.reveal >= 1 && isB);
        const ok = isB ? g.judged === "correct" : !!mk[p.id];
        tile.classList.toggle("buzzer", isB);
        tile.classList.toggle("flipped", flipped);
        tile.classList.toggle("correct", flipped && ok);
        tile.classList.toggle("wrong", flipped && isB && g.judged === "wrong");
        tile.querySelectorAll(".name").forEach((n) => (n.textContent = p.name));
        const txt = ans[p.id]?.text?.trim();
        tile.querySelector(".typing").textContent = g.buzzer ? (txt ? "✍️ 回答あり" : "…") : "";
        tile.querySelector(".pts").textContent = `${p.score} pt`;
        const ansEl = tile.querySelector(".ans"), shown = txt || "（無回答）", size = `${innerWidth}x${innerHeight}`;
        if (ansEl.textContent !== shown || ansEl.dataset.size !== size) { ansEl.textContent = shown; ansEl.dataset.size = size; fitAnswer(ansEl); }
        const d = g.scored ? g.lastDelta?.[p.id] : 0;
        tile.querySelector(".delta").textContent = d ? (d > 0 ? `+${d}` : d) : "";
      }
    },
  };
}

// ---------- 司会（ななっちゃん） ----------
function Host() {
  document.body.className = "host";
  app.innerHTML = `
    <div class="hostbar"><span class="round"></span><span class="status"></span></div>
    <div class="attend"></div>
    <div class="main-actions"></div>
    <div class="answers-panel"></div>
    <div class="sub-actions">
      <button data-a="view">🏆 順位表 ⇄ 回答パネル</button>
      <button data-a="qr">📷 参加用QRを出す/消す</button>
      <button data-a="redo">↩ 早押しをやり直す</button>
      <button data-a="end" class="endbtn">🏁 終了（優勝者を発表）</button>
    </div>
    <div class="rules"><h3>ルール <small>変えるとすぐ反映されるよ</small></h3>
      <label>押して正解<span><input type="number" inputmode="numeric" data-rule="ptBuzzer">点</span></label>
      <label>押して不正解<span><input type="text" inputmode="text" data-rule="ptWrong">点</span></label>
      <label>ほかの人<span><input type="number" inputmode="numeric" data-rule="ptOther">点</span></label>
      <label class="wide">押した人が正解したとき、ほかの人は
        <select data-rule="others"><option value="2">全員もらえる</option><option value="1">回答が合ってた人だけもらえる</option><option value="0">もらえない</option></select></label>
      <label>押した人の持ち時間<span><input type="number" inputmode="numeric" data-rule="buzzerLimit" data-min="5">秒</span></label>
      <label>押した人が答えた後<span><input type="number" inputmode="numeric" data-rule="extra" data-min="1">秒</span></label>
    </div>
    <a class="loglink" target="_blank" href="${logUrl()}">📸 問題ごとの記録を見る</a>
    <details class="settings"><summary>⚙ 参加者・得点修正</summary>
      <label>参加者（1行に1人・この順でパネルに並ぶ）<br><small>「名前 @Xのアカウント名」と書くとXのアイコンが出るよ（@以降はなくてもOK）</small><textarea class="names" rows="10"></textarea></label>
      <button class="save">💾 保存</button>
      <h3>得点の手動修正</h3><div class="scorelist"></div>
      <button class="danger resetscores">全員の得点を0に戻す</button>
    </details>`;
  const $ = (s) => app.querySelector(s);
  const main = $(".main-actions"), panel = $(".answers-panel");
  let mainKey = "", panelKey = "", scoreKey = "", attendKey = "", formLoaded = false, seeding = false;

  const A = {
    start: () => store.update({ "game/armed": true }),
    stop: () => store.update({ "game/armed": false }),
    close: () => store.update({ "game/closedAt": store.now() }),
    revealBuzzer: () => store.update({ "game/reveal": 1 }),
    correct: () => store.update({ "game/judged": "correct", ...(settings().others === 1 ? { "game/reveal": 2 } : {}) }),
    wrong: () => store.update({ "game/judged": "wrong", "game/reveal": 2 }),
    revealAll: () => store.update({ "game/reveal": 2 }),
    score: () => {
      const g = game(), s = settings(), mk = marks(), m = {}, delta = {};
      if (g.buzzer) delta[g.buzzer] = g.judged === "correct" ? s.ptBuzzer : s.ptWrong;
      const all = g.judged === "correct" && s.others === 2;
      if (all) for (const p of players()) if (p.id !== g.buzzer && (p.x !== HOST_X || S.online?.[p.id])) delta[p.id] = s.ptOther;
      if (g.judged === "wrong" || (g.judged === "correct" && s.others === 1)) for (const id of Object.keys(mk)) if (mk[id] && id !== g.buzzer) delta[id] = s.ptOther;
      for (const [id, d] of Object.entries(delta)) if (S.players?.[id]) m[`players/${id}/score`] = (S.players[id].score || 0) + d;
      m["game/scored"] = true; m["game/lastDelta"] = delta;
      m[`history/${rk()}`] = { buzzer: g.buzzer || null, judged: g.judged || null, delta }; // あとで「問題ごとの記録」で見る
      store.update(m);
    },
    next: () => { const g = game(); store.set("game", { round: g.round + 1, view: "grid" }); },
    end: (btn) => { const g = game(); twoTap(btn, () => store.update({ "game/ended": true, "game/endedAt": store.now(), "game/armed": false }),
      g.judged && !g.scored ? "この問題の得点がまだだよ！それでも終了？" : "もう一度タップで優勝者を発表"); },
    unend: () => store.update({ "game/ended": null, "game/endedAt": null }),
    view: () => store.update({ "game/view": game().view === "rank" ? "grid" : "rank" }),
    qr: () => store.update({ "game/qrMode": qrShown() ? "off" : "on" }),
    redo: (btn) => twoTap(btn, () => {
      store.update({
        "game/buzzer": null, "game/buzzAt": null, "game/submittedAt": null, "game/closedAt": null,
        "game/reveal": 0, "game/judged": null, "game/scored": null, "game/lastDelta": null, "game/armed": true,
        [`answers/${rk()}`]: null, [`marks/${rk()}`]: null, [`history/${rk()}`]: null,
      });
    }, "もう一度タップで やり直す（回答も消えます）"),
  };
  app.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (b && A[b.dataset.a]) A[b.dataset.a](b);
    const m = e.target.closest("[data-mark]");
    if (m) { const id = m.dataset.mark; store.set(`marks/${rk()}/${id}`, marks()[id] ? null : true); }
    const sc = e.target.closest("[data-score]");
    if (sc) { const [id, d] = sc.dataset.score.split(":"); store.set(`players/${id}/score`, (S.players[id].score || 0) + Number(d)); }
  });

  $(".save").onclick = () => {
    // 1行「名前 @Xのアカウント名」（@以降は省略可）
    const rows = $(".names").value.split("\n").map((s) => s.trim()).filter(Boolean).map((line) => {
      const mm = line.match(/^(.*?)\s*[@＠]([A-Za-z0-9_]{1,15})\s*$/);
      return mm && mm[1] ? { name: mm[1], x: mm[2] } : { name: line, x: null };
    });
    const old = players(), m = {};
    const used = new Set();
    rows.forEach(({ name, x }, i) => {
      const hit = old.find((p) => p.name === name && !used.has(p.id));
      const id = hit ? hit.id : "p" + Math.random().toString(36).slice(2, 8);
      used.add(id);
      m[`players/${id}`] = { name, order: i, score: hit ? hit.score : 0, ...(x ? { x } : {}) };
    });
    for (const p of old) if (!used.has(p.id)) m[`players/${p.id}`] = null;
    store.update(m).then(() => flash($(".save"), "✓ 保存したよ"));
  };
  // ルール：入力したらすぐ保存。空や数字でないときは元の値に戻す
  $(".rules").addEventListener("change", (e) => {
    const f = e.target.closest("[data-rule]"); if (!f) return;
    const v = f.value.trim().normalize("NFKC").replace(/[−ー]/g, "-"), n = Math.round(Number(v)), k = f.dataset.rule;
    if (v === "" || !Number.isFinite(n) || n < Number(f.dataset.min ?? -99)) { f.value = settings()[k]; return; }
    f.value = n; store.set(`settings/${k}`, n);
  });
  $(".resetscores").onclick = (e) => twoTap(e.currentTarget, () => {
    const m = {}; for (const p of players()) m[`players/${p.id}/score`] = 0;
    store.update(m);
  }, "もう一度タップで全員0点に");

  return {
    render() {
      const g = game(), t = timing(g), ps = players(), ans = answers(), mk = marks();
      $(".round").textContent = `第 ${g.round} 問`;
      $(".status").textContent = g.ended ? "結果発表" : statusText(g, t);

      // 参加状況
      const at = attendance(), names = (l) => l.map((p) => esc(p.name)).join("、");
      const ahtml = `<b>📱 参加中 ${at.on.length} / ${at.total}人</b>` +
        (at.yet.length ? `<div>まだ：${names(at.yet)}</div>` : "") +
        (at.away.length ? `<div>画面を閉じてる：${names(at.away)}</div>` : "") +
        (at.total && at.on.length === at.total ? `<div>全員そろったよ</div>` : "");
      if (ahtml !== attendKey) { attendKey = ahtml; $(".attend").innerHTML = ahtml; }

      // 参加者がまだ1人もいない部屋なら participants.txt（名前 @アカウント を1行ずつ）から自動で登録
      if (!ps.length && !seeding && q.get("bus") !== "parent") {
        seeding = true;
        fetch("participants.txt").then((r) => (r.ok ? r.text() : "")).then((txt) => {
          if (!txt.trim() || players().length) return;
          $(".names").value = txt.trim();
          $(".save").click();
          formLoaded = false;
        }).catch(() => {});
      }
      if (!formLoaded && S !== undefined) {
        formLoaded = true;
        $(".names").value = ps.map((p) => p.name + (p.x ? " @" + p.x : "")).join("\n");
      }
      const s = settings();
      for (const f of app.querySelectorAll("[data-rule]")) if (f !== document.activeElement && f.value !== String(s[f.dataset.rule])) f.value = s[f.dataset.rule];

      // メインボタン（状態が変わった時だけ描き直す）
      const bName = g.buzzer ? esc(nameOf(g.buzzer)) : "";
      const answered = ps.filter((p) => ans[p.id]?.text?.trim()).length;
      let html, key = [g.ended, t.phase, g.reveal, g.judged, g.scored, g.buzzer, s.others, s.ptBuzzer, s.ptOther].join("|");
      if (g.ended) html = `<p class="hint">🏁 結果発表中</p><p class="hint small">参加者のスマホには自分の成績カードが出てるよ</p><button class="mid" data-a="unend">クイズに戻る</button>`;
      else if (g.scored) html = `<p class="hint">得点を加算しました</p><button class="big go" data-a="next">▶ 次の問題へ</button>`;
      else if (g.judged === "correct" && s.others === 1) html = `<p class="hint">下の一覧で、ほかに合っている人をタップして ⭕ をつけてね</p><button class="big go" data-a="score">✅ 得点を加算</button>`;
      else if (g.judged === "correct") html = `<p class="hint small">${bName} さん ${s.ptBuzzer}点${s.others === 2 ? `、ほかの人は全員 ${s.ptOther}点` : ""}</p><button class="big go" data-a="score">✅ 得点を加算</button>${g.reveal < 2 ? `<button class="mid" data-a="revealAll">（おまけ）全員の回答も見せる</button>` : ""}`;
      else if (g.judged === "wrong") html = `<p class="hint">下の一覧で、合っている人をタップして ⭕ をつけてね</p><button class="big go" data-a="score">✅ 得点を加算</button>`;
      else if (g.reveal === 1) html = `<div class="two"><button class="big ok" data-a="correct">⭕ 正解</button><button class="big ng" data-a="wrong">❌ 不正解</button></div>`;
      else if (t.phase === "closed") html = `<button class="big go" data-a="revealBuzzer">🃏 ${bName} さんの回答をオープン</button>`;
      else if (t.phase === "buzzer" || t.phase === "countdown") { html = `<p class="hint">⚡ ${bName} さんが押した！</p><p class="hint small">回答 <span class="cnt"></span></p><button class="mid" data-a="close">今すぐ締め切る</button>`; }
      else if (t.phase === "armed") html = `<p class="hint">🔔 受付中… 読み上げてね</p><button class="mid" data-a="stop">受付を止める</button>`;
      else html = `<button class="big go" data-a="start">▶ 読み上げ開始（早押し受付）</button>`;
      app.querySelectorAll("[data-a=end],[data-a=redo]").forEach((b) => b.classList.toggle("hidden", !!g.ended));
      if (key !== mainKey) { mainKey = key; main.innerHTML = html; }
      const cnt = main.querySelector(".cnt"); if (cnt) cnt.textContent = `${answered} / ${ps.length} 人`;

      // 回答の一覧
      let pkey = "";
      if (g.reveal >= 1) pkey = JSON.stringify([s.others, g.reveal, g.judged, g.scored, g.buzzer, ans, mk]);
      if (pkey !== panelKey) {
        panelKey = pkey;
        if (!pkey) panel.innerHTML = "";
        else {
          const b = `<div class="bans"><div class="lbl">${S.players?.[g.buzzer] ? avatar(S.players[g.buzzer], "mini") : ""}${bName} さん（押した人）</div><div class="txt">${esc(ans[g.buzzer]?.text?.trim() || "（無回答）")}</div></div>`;
          const others = g.reveal >= 2 ? ps.filter((p) => p.id !== g.buzzer).map((p) => {
            const txt = ans[p.id]?.text?.trim();
            const can = !g.scored && (g.judged === "wrong" || (g.judged === "correct" && s.others === 1));
            return `<button class="arow ${mk[p.id] ? "on" : ""}" ${can ? `data-mark="${p.id}"` : "disabled"}><span class="mk">${mk[p.id] ? "⭕" : "・"}</span><span class="an">${avatar(p, "mini")}${esc(p.name)}</span><span class="at">${esc(txt || "（無回答）")}</span></button>`;
          }).join("") : "";
          panel.innerHTML = b + others;
        }
      }

      // 得点修正リスト
      const skey = JSON.stringify(ps.map((p) => [p.id, p.name, p.score]));
      if (skey !== scoreKey) {
        scoreKey = skey;
        $(".scorelist").innerHTML = ps.map((p) => `<div class="srow"><span>${esc(p.name)}</span><button data-score="${p.id}:-1">−1</button><b>${p.score}</b><button data-score="${p.id}:1">＋1</button></div>`).join("");
      }
    },
  };
}

// ---------- プレイヤー ----------
function Player() {
  document.body.className = "player";
  const PKEY = "xmasquiz-pid:" + room;
  let pid = q.get("as") || localStorage.getItem(PKEY);
  app.innerHTML = `
    <div class="pbar"><span class="me"></span><span class="score"></span><button class="change">変更</button></div>
    <div class="join hidden"><h2>あなたはだれ？</h2><div class="names"></div></div>
    <div class="play hidden">
      <div class="pstatus"></div>
      <button class="buzz">押す！</button>
      <div class="answerbox hidden">
        <textarea placeholder="ここに回答を入力"></textarea>
        <button class="submit">回答する</button>
      </div>
      <div class="result"></div>
    </div>
    <div class="endcard hidden"></div>`;
  const $ = (s) => app.querySelector(s);
  const ta = $("textarea"), buzz = $(".buzz"), submit = $(".submit");
  let namesKey = "", lastRound = null, lastBuzzer = null, beatAt = 0, cardKey = "", cardUrl = "";
  const cardBox = app.querySelector(".endcard");
  // 自分の成績カード（保存・LINEなど・𝕏）
  const renderCard = (g) => {
    const rows = g.ended ? finalRows() : [], me = rows.find((p) => p.id === pid);
    const key = !g.ended ? "" : drumming(g) || !me ? "wait" : JSON.stringify([pid, rows.map((p) => [p.id, p.name, p.score])]);
    if (key === cardKey) return;
    cardKey = key; cardUrl = "";
    if (!key) { cardBox.innerHTML = ""; return; }
    if (key === "wait") { cardBox.innerHTML = `<p class="cardwait">スクリーンを見てね！</p>`; return; }
    cardBox.innerHTML = `<p class="cardwait">カードを作っています…</p>`;
    buildCard(me, rows, hueOf).then((url) => {
      if (cardKey !== key) return;
      cardUrl = url;
      cardBox.innerHTML = `<img src="${url}" alt="${esc(shareText(me))}">
        <div class="cardbtns"><a href="${url}" download="yuru-xmas-2026.png">画像を保存</a><button data-c="share">LINEなどで送る</button>
        <a class="x" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText(me))}">𝕏 に投稿</a></div>
        <p>𝕏 には、先に画像を保存してから添付してね。<br>保存できないときは、画像を長押し。</p><a class="loglink" target="_blank" href="${logUrl()}">📸 問題ごとの記録を見る</a>`;
      cardBox.querySelector("[data-c=share]").onclick = async () => {
        try {
          const f = new File([await (await fetch(url)).blob()], "yuru-xmas-2026.png", { type: "image/png" });
          if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], text: shareText(me) });
          else cardBox.querySelector("[download]").click();
        } catch {}
      };
    }).catch(() => { if (cardKey === key) cardBox.innerHTML = `<p class="cardwait">${esc(shareText(me))}</p>`; });
  };

  $(".change").onclick = () => { store.set(`online/${pid}`, null); beatAt = 0; pid = null; localStorage.removeItem(PKEY); namesKey = ""; };
  $(".names").onclick = (e) => {
    const b = e.target.closest("[data-pid]");
    if (b) { pid = b.dataset.pid; if (!q.get("as")) localStorage.setItem(PKEY, pid); }
  };
  buzz.onclick = async () => {
    const ok = await store.txn("game", (g) => {
      if (!g || !g.armed || g.buzzer) return;
      g.buzzer = pid; g.buzzAt = store.now(); g.armed = false;
      return g;
    });
    if (ok && navigator.vibrate) navigator.vibrate(200);
  };
  const canEdit = () => {
    const g = game(), t = timing(g);
    if (g.buzzer === pid) return t.phase === "buzzer" && !g.submittedAt;
    return t.phase === "buzzer" || t.phase === "countdown";
  };
  ta.addEventListener("input", () => {
    if (canEdit()) store.set(`answers/${rk()}/${pid}`, { text: ta.value });
  });
  submit.onclick = async () => {
    if (!canEdit()) return;
    await store.set(`answers/${rk()}/${pid}`, { text: ta.value });
    await store.txn("game", (g) => {
      if (!g || g.buzzer !== pid || g.submittedAt) return;
      g.submittedAt = store.now();
      return g;
    });
  };

  return {
    render() {
      const ps = players();
      const joined = pid && S.players?.[pid];
      if (joined && !document.hidden && Date.now() - beatAt > BEAT_MS) { beatAt = Date.now(); store.set(`online/${pid}`, store.now()); }
      $(".join").classList.toggle("hidden", !!joined);
      const ended = joined && game().ended;
      $(".play").classList.toggle("hidden", !joined || !!ended);
      cardBox.classList.toggle("hidden", !ended);
      renderCard(joined ? game() : {});
      $(".change").classList.toggle("hidden", !joined || !!q.get("as"));
      if (!joined) {
        $(".me").textContent = ""; delete $(".me").dataset.k;
        $(".score").textContent = "";
        const key = JSON.stringify(ps.map((p) => [p.id, p.name, p.x]));
        if (key !== namesKey) {
          namesKey = key;
          $(".names").innerHTML = ps.length
            ? ps.map((p) => `<button data-pid="${p.id}">${avatar(p)}<span>${esc(p.name)}</span></button>`).join("")
            : `<p class="muted">まだ参加者が登録されていません</p>`;
        }
        return;
      }
      const me = S.players[pid];
      const meKey = me.name + "|" + (me.x || "");
      if ($(".me").dataset.k !== meKey) { $(".me").dataset.k = meKey; $(".me").innerHTML = avatar(me) + `<span>${esc(me.name)}</span>`; }
      $(".score").textContent = `${me.score || 0} pt`;

      const g = game(), t = timing(g), s = settings();
      if (g.round !== lastRound || (!g.buzzer && lastBuzzer)) ta.value = "";
      lastRound = g.round; lastBuzzer = g.buzzer;

      const isMe = g.buzzer === pid;
      buzz.classList.toggle("hidden", !!g.buzzer);
      buzz.disabled = t.phase !== "armed";
      $(".answerbox").classList.toggle("hidden", !g.buzzer);
      const edit = canEdit();
      ta.disabled = !edit;
      submit.classList.toggle("hidden", !(isMe && edit));
      if (!edit && g.buzzer) {
        const saved = answers()[pid]?.text ?? "";
        if (ta.value !== saved && document.activeElement !== ta) ta.value = saved;
      }

      let st;
      if (g.reveal > 0) st = "スクリーンを見てね！";
      else if (t.phase === "idle") st = "ななっちゃんの合図を待ってね";
      else if (t.phase === "armed") st = "🔔 わかったら押す！";
      else if (t.phase === "buzzer") st = isMe ? `⚡ あなたが押した！ 入力して「回答する」（あと ${sec(t.remain)} 秒）` : `⚡ ${nameOf(g.buzzer)} さんが押した！ あなたも回答を書いておこう`;
      else if (t.phase === "countdown") st = isMe ? `回答を受け付けたよ（みんなはあと ${sec(t.remain)} 秒）` : `⏱ のこり ${sec(t.remain)} 秒！`;
      else st = "締め切り！";
      const pst = $(".pstatus");
      pst.textContent = st;
      pst.className = "pstatus " + t.phase + (t.phase === "countdown" && sec(t.remain) <= 3 ? " hurry" : "");

      let res = "";
      if (g.reveal > 0) {
        const ok = isMe ? g.judged === "correct" : !!marks()[pid] && g.judged === "wrong";
        if (ok) res = `⭕ 正解！${g.scored ? ` +${g.lastDelta?.[pid] ?? 0}` : ""}`;
        else if (isMe && g.judged === "wrong") res = `❌ 残念…${g.scored && g.lastDelta?.[pid] ? ` ${g.lastDelta[pid]}` : ""}`;
      }
      $(".result").textContent = res;
    },
  };
}
