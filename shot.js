// 1問ぶんの「全員オープン」画面を画像にする。
// ふつうはスクリーンと同じ並びの 1920×1080、tall はスマホ向けの縦長（幅1080・2列）
import { TAG, loadIcon, rr } from "./end.js?v=17";

export async function buildShot({ n, status, judged, tiles, hueOf, tall = false }) {
  const M = 39, G = 13, cols = tall ? 2 : Math.max(1, Math.ceil(Math.sqrt(tiles.length))), rows = Math.max(1, Math.ceil(tiles.length / cols));
  const W = tall ? 1080 : 1920, H = tall ? 219 + rows * (170 + G) + 26 : 1080;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const c = cv.getContext("2d");
  const font = (px) => { c.font = `800 ${px}px "M PLUS Rounded 1c","Hiragino Maru Gothic ProN",sans-serif`; };
  const words = "あらすじクイズ第問正解不全員オープン！…（無回答）" + TAG + n + tiles.map((t) => t.name + t.text).join("");
  try { await Promise.race([document.fonts.load('800 40px "M PLUS Rounded 1c"', words), new Promise((r) => setTimeout(r, 4000))]); } catch {}
  const icons = await Promise.all(tiles.map(loadIcon));
  const text = (s, x, y, px, color, align = "center", max) => { font(px); c.textAlign = align; c.textBaseline = "middle"; c.fillStyle = color; c.fillText(s, x, y, max); };
  // 枠に収まる一番大きい文字で折り返す
  const wrap = (s, w) => s.split("\n").flatMap((line) => {
    const out = []; let cur = "";
    for (const ch of line) { if (cur && c.measureText(cur + ch).width > w) { out.push(cur); cur = ""; } cur += ch; }
    return [...out, cur];
  });
  const fitText = (s, x, y, w, h) => {
    let px = 40, lines;
    for (; ; px -= 2) { font(px); lines = wrap(s, w); if (lines.length * px * 1.25 <= h || px <= 12) break; }
    lines.forEach((l, i) => text(l, x, y + (i - (lines.length - 1) / 2) * px * 1.25, px, "#1d1d1d"));
  };

  const bg = c.createRadialGradient(W / 2, 0, 0, W / 2, 0, W * 0.7); bg.addColorStop(0, "#173d2a"); bg.addColorStop(1, "#0f2a1d");
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  text("🎄 あらすじクイズ", M, 45, 34, "#f2c14e", "left"); text(TAG, tall ? W * 0.59 : W / 2, 45, 34, "#f2c14e"); text(`第 ${n} 問`, W - M, 45, 34, "#fff", "right");
  rr(c, M, 85, W - M * 2, 118, 20); c.fillStyle = judged === "correct" ? "#2bb673" : judged === "wrong" ? "#d7263d" : "#0006"; c.fill();
  text(status, W / 2, 146, tall ? 62 : 74, "#fff");

  const top = 219, w = (W - M * 2 - G * (cols - 1)) / cols, h = (H - top - 21 - G * (rows - 1)) / rows;
  tiles.forEach((t, i) => {
    const x = M + (i % cols) * (w + G), y = top + Math.floor(i / cols) * (h + G);
    rr(c, x, y, w, h, 18); c.fillStyle = "#fdf8ee"; c.fill();
    if (t.ok || t.ng) { c.lineWidth = 7; c.strokeStyle = t.ok ? "#2bb673" : "#d7263d"; c.stroke(); }
    const r = 15, ix = x + 34, iy = y + 26, im = icons[i];
    c.save(); c.beginPath(); c.arc(ix, iy, r, 0, 7); c.clip();
    if (im) { const k = Math.min(im.width, im.height); c.drawImage(im, (im.width - k) / 2, (im.height - k) / 2, k, k, ix - r, iy - r, r * 2, r * 2); }
    else { c.fillStyle = `hsl(${hueOf(t.name)} 45% 42%)`; c.fillRect(ix - r, iy - r, r * 2, r * 2); text([...t.name][0], ix, iy, 17, "#fff"); }
    c.restore();
    text(t.name, ix + 24, iy, 23, "#666", "left", w - 80);
    fitText(t.text, x + w / 2, y + 44 + (h - 82) / 2, w - 40, h - 84);
    if (t.ok || t.ng) text(t.ok ? "⭕" : "❌", x + 18, y + h - 27, 34, "#1d1d1d", "left");
    if (t.delta) text((t.delta > 0 ? "+" : "") + t.delta, x + w - 20, y + h - 27, 34, t.delta > 0 ? "#2bb673" : "#d7263d", "right");
  });
  return new Promise((ok, ng) => cv.toBlob((b) => (b ? ok(b) : ng(new Error("toBlob"))), "image/png"));
}
