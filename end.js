// 終了画面（エンドカード）。司会が「終了」を押すと game.ended / game.endedAt が入る。
// 見せ方はレーザータグの「結果発表！」カードと同じ構成：タグ → 結果発表 → 名前 → 順位とメダル → 順位表。
export const TAG = "#ゆるクリパ2026";
export const DRUM_MS = 3500; // 「優勝は……」とためる時間
export const medalOf = (r) => (r <= 3 ? ["🥇", "🥈", "🥉"][r - 1] : "🏅");

// 同点は同じ順位（1位, 1位, 3位…）
export function ranking(ps) {
  const sorted = [...ps].sort((a, b) => b.score - a.score);
  return sorted.map((p) => ({ ...p, rank: 1 + sorted.filter((o) => o.score > p.score).length }));
}
// 誰も得点していないときは優勝者なし
export const winnersOf = (rows) => rows.filter((p) => p.rank === 1 && p.score > 0);

export function shareText(me) {
  return `【${TAG}】\nあらすじクイズ ${me.name} は ${me.score}点で${me.rank === 1 && me.score > 0 ? "優勝" : me.rank + "位"}！${medalOf(me.rank)}`;
}

export function loadIcon(p) {
  return new Promise((ok) => {
    if (!p.x) return ok(null);
    const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null);
    im.src = `icons/${encodeURIComponent(p.x)}.jpg`; // 同じサイトの画像だけ使う（ほかだと画像として保存できなくなる）
  });
}
export function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

// 参加者ひとり分の成績カード（1080×1080 の画像）
export async function buildCard(me, rows, hueOf) {
  const W = 1080, cv = document.createElement("canvas"); cv.width = cv.height = W;
  const c = cv.getContext("2d"), F = '"M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif';
  const font = (px) => { c.font = `800 ${px}px ${F}`; };
  try { await Promise.race([document.fonts.load('800 60px "M PLUS Rounded 1c"', "結果発表優勝位点全人中" + rows.map((r) => r.name).join("")), new Promise((r) => setTimeout(r, 3000))]); } catch {}
  const top = rows.slice(0, 3), icons = new Map(await Promise.all([me, ...top].map(async (p) => [p.id, await loadIcon(p)])));
  const face = (p, x, y, r, line) => {
    const im = icons.get(p.id);
    c.save(); c.beginPath(); c.arc(x, y, r, 0, 7); c.clip();
    if (im) { const k = Math.min(im.width, im.height); c.drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, x - r, y - r, r * 2, r * 2); }
    else { c.fillStyle = `hsl(${hueOf(p.name)} 50% 42%)`; c.fillRect(x - r, y - r, r * 2, r * 2); c.fillStyle = "#fff"; font(r); c.textAlign = "center"; c.textBaseline = "middle"; c.fillText([...p.name][0], x, y); }
    c.restore(); c.lineWidth = line; c.strokeStyle = "#f2c14e"; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
  };
  const text = (s, x, y, px, color, align = "center", max) => { font(px); c.textAlign = align; c.textBaseline = "middle"; c.fillStyle = color; c.fillText(s, x, y, max); };

  const g = c.createLinearGradient(0, 0, 0, W); g.addColorStop(0, "#1c4a33"); g.addColorStop(1, "#0b2016"); c.fillStyle = g; c.fillRect(0, 0, W, W);
  c.lineWidth = 10; c.strokeStyle = "#f2c14e"; rr(c, 40, 40, W - 80, W - 80, 48); c.stroke();
  text(TAG, W / 2, 100, 32, "#9fbfae");
  text("あらすじクイズ 結果発表！", W / 2, 164, 60, "#fff");
  face(me, W / 2, 340, 118, 10);
  font(48); const pw = Math.min(W - 200, c.measureText(me.name).width + 90);
  rr(c, W / 2 - pw / 2, 484, pw, 78, 39); c.fillStyle = "#fdf8ee"; c.fill(); text(me.name, W / 2, 525, 48, "#1d1d1d", "center", pw - 50);
  const win = me.rank === 1 && me.score > 0;
  text(`${medalOf(me.rank)} ${win ? "優勝" : me.rank + "位"}`, W / 2, 648, 116, win ? "#f2c14e" : "#fff");
  text(`${me.score}点　全${rows.length}人中`, W / 2, 742, 34, "#9fbfae");
  top.forEach((p, i) => {
    const y = 818 + i * 66;
    if (p.id === me.id) { rr(c, 190, y - 31, W - 380, 62, 20); c.fillStyle = "#f2c14e33"; c.fill(); }
    text(medalOf(p.rank), 236, y, 36, "#fff"); face(p, 306, y, 24, 3);
    text(p.name, 350, y, 34, "#fff", "left", 380); text(`${p.score}点`, 860, y, 34, "#fff", "right");
  });
  text("2026.12.23", W / 2, 1010, 26, "#9fbfae");
  return cv.toDataURL("image/png");
}
