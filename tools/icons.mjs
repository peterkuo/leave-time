// Original geometric clock + backward arrow icon for leave-time.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => a + (b - a) * t;

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax, pay = py - ay;
  const bax = bx - ax, bay = by - ay;
  const h = clamp01((pax * bax + pay * bay) / (bax * bax + bay * bay));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

// Signed distance to a circle arc centered at (0,0), radius r, from a0 to a1 (CCW from positive X? Uses atan2 span).
function sdArc(px, py, r, midAngle, halfSpan) {
  const s = Math.sin(midAngle), c = Math.cos(midAngle);
  // Rotate point so arc is symmetric around +Y axis
  const rx = c * py - s * px;
  const ry = c * px + s * py;
  const ax = Math.abs(rx);
  const sinH = Math.sin(halfSpan);
  const cosH = Math.cos(halfSpan);
  if (ry * sinH < ax * cosH) {
    return Math.hypot(ax - r * sinH, ry - r * cosH);
  }
  return Math.abs(Math.hypot(ax, ry) - r);
}

// Signed distance to filled triangle
function sdTriangle(px, py, p0x, p0y, p1x, p1y, p2x, p2y) {
  const e0x = p1x - p0x, e0y = p1y - p0y;
  const e1x = p2x - p1x, e1y = p2y - p1y;
  const e2x = p0x - p2x, e2y = p0y - p2y;
  const v0x = px - p0x, v0y = py - p0y;
  const v1x = px - p1x, v1y = py - p1y;
  const v2x = px - p2x, v2y = py - p2y;
  const d0 = sdSegment(px, py, p0x, p0y, p1x, p1y);
  const d1 = sdSegment(px, py, p1x, p1y, p2x, p2y);
  const d2 = sdSegment(px, py, p2x, p2y, p0x, p0y);
  const c0 = e0x * v0y - e0y * v0x;
  const c1 = e1x * v1y - e1y * v1x;
  const c2 = e2x * v2y - e2y * v2x;
  const inside = (c0 >= 0 && c1 >= 0 && c2 >= 0) || (c0 <= 0 && c1 <= 0 && c2 <= 0);
  return (inside ? -1 : 1) * Math.min(d0, d1, d2);
}

function renderIcon(size) {
  const bgR = 0x2e, bgG = 0x53, bgB = 0x43; // Quiet forest green
  const fgR = 0xf5, fgG = 0xf3, fgB = 0xec; // Warm paper off-white
  const data = Buffer.alloc((size * 3 + 1) * size);
  const aa = 1.25 / size;
  const ringR = 0.285;
  const strokeW = 0.036;

  // Arc covers 300 degrees starting from -100° going clockwise all the way around to -160°?
  // Using math coords (y down): top is -PI/2 (-90°).
  // Gap in upper-left between -145° and -95° -> mid = +60° (bottom-right), halfSpan = 155°
  const mid = 60 * Math.PI / 180;
  const halfSpan = 148 * Math.PI / 180;

  // End of arc at top (-88°), arrow points CCW toward upper-left
  const endAngle = mid - halfSpan; // -88 deg (~top)
  const ex = Math.cos(endAngle) * ringR;
  const ey = Math.sin(endAngle) * ringR;
  // Tangent pointing CCW (decreasing angle): (sin(a), -cos(a))
  const tx = Math.sin(endAngle);
  const ty = -Math.cos(endAngle);
  // Outward normal: (cos(a), sin(a))
  const ox = Math.cos(endAngle);
  const oy = Math.sin(endAngle);
  const tipX = ex + tx * 0.088;
  const tipY = ey + ty * 0.088;
  const b1x = ex - tx * 0.025 + ox * 0.092;
  const b1y = ey - ty * 0.025 + oy * 0.092;
  const b2x = ex - tx * 0.025 - ox * 0.092;
  const b2y = ey - ty * 0.025 - oy * 0.092;

  for (let y = 0; y < size; y++) {
    const row = y * (size * 3 + 1);
    data[row] = 0;
    const ny = (y + 0.5) / size - 0.5;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size - 0.5;
      const dArc = sdArc(nx, ny, ringR, mid, halfSpan) - strokeW;
      const dArrow = sdTriangle(nx, ny, tipX, tipY, b1x, b1y, b2x, b2y) - 0.008;
      const dH1 = sdSegment(nx, ny, 0, 0, 0, -0.155) - 0.028;
      const dH2 = sdSegment(nx, ny, 0, 0, -0.125, 0.075) - 0.028;
      const dCenter = Math.hypot(nx, ny) - 0.036;
      const d = Math.min(dArc, dArrow, dH1, dH2, dCenter);
      const alpha = 1 - smoothstep(-aa, aa, d);

      const off = row + 1 + x * 3;
      data[off] = Math.round(mix(bgR, fgR, alpha));
      data[off + 1] = Math.round(mix(bgG, fgG, alpha));
      data[off + 2] = Math.round(mix(bgB, fgB, alpha));
    }
  }

  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(size), u32(size), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

mkdirSync('icons', { recursive: true });
for (const size of [180, 192, 512]) {
  writeFileSync('icons/app-' + size + '.png', renderIcon(size));
}
console.log('Generated leave-time icons: 180, 192, 512');
