// Map drawing. Uses the world module's buildMinimap when present, else draws roads from the map JSON.
let builder;
async function worldBuilder() {
  if (builder !== undefined) return builder;
  builder = null;
  for (const p of ['../world/minimap.js', '../world/city.js']) {
    try { const m = await import(p); if (m.buildMinimap) { builder = m.buildMinimap; break; } } catch { /* optional */ }
  }
  return builder;
}
// returns {canvas, px(x), pz(z), scale} ; bounds [minx,minz,maxx,maxz]
export function renderRoads(bounds, lines, max = 2048) {
  const [x0, z0, x1, z1] = bounds, scale = Math.min(2, max / Math.max(x1 - x0, z1 - z0, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((x1 - x0) * scale); canvas.height = Math.ceil((z1 - z0) * scale);
  const g = canvas.getContext('2d');
  g.strokeStyle = '#8d949c'; g.lineCap = g.lineJoin = 'round';
  for (const l of lines) {
    if (!l.pts?.length) continue;
    g.lineWidth = Math.max(2.5, (l.width || 3.5) * scale);
    g.beginPath();
    l.pts.forEach((p, i) => { const x = (p[0] ?? p.x), z = (p[1] ?? p.z); g[i ? 'lineTo' : 'moveTo']((x - x0) * scale, (z - z0) * scale); });
    g.stroke();
  }
  return { canvas, scale, x0, z0 };
}
export async function drawMap(target, json) {
  const g = target.getContext('2d');
  let src = null;
  const b = await worldBuilder();
  if (b) { try { const r = await b(json, { px: target.width }); src = r?.canvas || r; } catch (e) { console.warn('minimap', e); } }
  if (!src?.getContext) src = renderRoads(json.bounds, json.roads || [], target.width).canvas;
  const k = Math.min(target.width / src.width, target.height / src.height);
  g.clearRect(0, 0, target.width, target.height);
  g.drawImage(src, (target.width - src.width * k) / 2, (target.height - src.height * k) / 2, src.width * k, src.height * k);
}
