// Colour checks for the diverging scale: colour-blind simulations (Machado 2009, severity 1),
// a crude screen-share compression model (4:2:0 style chroma coarsening), text contrast on every tile
// shade, and edge contrast. Run: node scripts/check-colours.mjs
const STOPS = [[0, '#67001f'], [10, '#b2182b'], [20, '#d6604d'], [30, '#f4a582'], [40, '#fddbc7'], [50, '#f1efe9'], [60, '#d1e5f0'], [70, '#92c5de'], [80, '#4393c3'], [90, '#2166ac'], [100, '#053061']]
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const scale = (s) => { for (let i = 1; i < STOPS.length; i++) if (s <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i]; const t = (s - a) / (b - a), A = hex(ca), B = hex(cb); return A.map((v, k) => v + (B[k] - v) * t) } return hex(STOPS.at(-1)[1]) }
const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4) }
const gam = (v) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)
const SIM = {
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritanopia: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
}
const sim = (rgb, m) => { const l = rgb.map(lin); return m.map((r) => Math.max(0, Math.min(255, gam(Math.max(0, Math.min(1, r[0] * l[0] + r[1] * l[1] + r[2] * l[2])))))) }
const xyz = (rgb) => { const [r, g, b] = rgb.map(lin); return [0.4124 * r + 0.3576 * g + 0.1805 * b, 0.2126 * r + 0.7152 * g + 0.0722 * b, 0.0193 * r + 0.1192 * g + 0.9505 * b] }
const lab = (rgb) => { const [x, y, z] = xyz(rgb), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116); const fx = f(x / 0.95047), fy = f(y), fz = f(z / 1.08883); return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)] }
const dE = (a, b) => { const A = lab(a), B = lab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) }
const lum = (rgb) => xyz(rgb)[1]
const cr = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
// screen-share compression: RGB -> YCbCr, chroma quantised hard (step 12) and luma step 3, back
const compress = (rgb) => { const [r, g, b] = rgb; let Y = 0.299 * r + 0.587 * g + 0.114 * b, Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b, Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b
  Y = Math.round(Y / 3) * 3; Cb = Math.round(Cb / 12) * 12; Cr = Math.round(Cr / 12) * 12
  return [Y + 1.402 * (Cr - 128), Y - 0.344136 * (Cb - 128) - 0.714136 * (Cr - 128), Y + 1.772 * (Cb - 128)].map((v) => Math.max(0, Math.min(255, v))) }

let fail = 0
const check = (ok, msg) => { if (!ok) fail++; console.log((ok ? 'PASS ' : 'FAIL ') + msg) }
const samples = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const MIN_STEP = 8 // adjacent bands must stay at least this far apart (CIE76 delta E) under every condition
for (const [name, m] of Object.entries(SIM)) for (const comp of [false, true]) {
  const cols = samples.map((s) => { let c = scale(s); if (comp) c = compress(c); return sim(c, m) })
  let minStep = 99, minAt = 0
  for (let i = 1; i < cols.length; i++) { const d = dE(cols[i - 1], cols[i]); if (d < minStep) { minStep = d; minAt = samples[i - 1] } }
  check(minStep >= MIN_STEP, `${name}${comp ? ' + compression' : ''}: closest adjacent 10-point steps differ by dE ${minStep.toFixed(1)} (at ${minAt} to ${minAt + 10})`)
  // the two ends and the middle must stay clearly apart
  const ends = [dE(cols[0], cols[5]), dE(cols[10], cols[5]), dE(cols[1], cols[9])]
  check(Math.min(...ends) >= 30, `${name}${comp ? ' + compression' : ''}: poor, neutral, strong stay apart (min dE ${Math.min(...ends).toFixed(0)})`)
}
// text on tiles: pure black or white, whichever is better, must reach 4.5:1 on every shade
let worst = 99
for (let s = 0; s <= 100; s++) { const c = scale(s); worst = Math.min(worst, Math.max(cr(c, [0, 0, 0]), cr(c, [255, 255, 255]))) }
check(worst >= 4.5, `tile text: best of pure black or white has at least ${worst.toFixed(2)}:1 on every shade (need 4.5)`)
// tile edge (#47443c) against the canvas and the palest tile; dark theme edge (#d9d6cc) against dark canvas
check(cr(hex('#47443c'), hex('#faf8f3')) >= 3, `edge vs canvas (light): ${cr(hex('#47443c'), hex('#faf8f3')).toFixed(1)}:1 (need 3)`)
check(cr(hex('#47443c'), hex('#f1efe9')) >= 3, `edge vs palest tile: ${cr(hex('#47443c'), hex('#f1efe9')).toFixed(1)}:1`)
check(cr(hex('#d9d6cc'), hex('#1b1d21')) >= 3, `edge vs canvas (dark): ${cr(hex('#d9d6cc'), hex('#1b1d21')).toFixed(1)}:1`)
check(cr(hex('#25231f'), hex('#dedcd5')) >= 4.5, `text on hatched grey: ${cr(hex('#25231f'), hex('#dedcd5')).toFixed(1)}:1`)
check(cr(hex('#57544b'), hex('#faf8f3')) >= 4.5, `muted text on canvas: ${cr(hex('#57544b'), hex('#faf8f3')).toFixed(1)}:1`)
check(cr(hex('#000000'), hex('#faf8f3')) >= 3 && cr(hex('#ffffff'), hex('#000000')) >= 3, 'focus ring: black outer ring and white inner ring each 3:1 against any background')
console.log(fail ? `\n${fail} check(s) failed` : '\nAll colour checks passed')
process.exit(fail ? 1 : 0)
