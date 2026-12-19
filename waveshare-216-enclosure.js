'use strict';

/**
 * Custom, device-specific printable enclosure for:
 *   Waveshare ESP32-S3-Touch-AMOLED-2.16 (46 x 46 x 22.5 mm)
 *
 * Features:
 *  - full-coverage cradle with cut-outs for USB-C, BOOT / PWR / IO18 keys,
 *    MIC1 / MIC2, microSD and the right-side speaker;
 *  - a separate 30 mm beam-splitter prism cassette that drops into a collar;
 *  - a tilting shell carrying both device and prism, locked by a printed
 *    knurled thumb knob around a horizontal friction hinge (about 15-55 deg);
 *  - five-colour 3MF plus separate STLs.
 */

const fs = require('fs');
const path = require('path');
const { _Mesh: Mesh, _zipStore: zipStore, ENCLOSURES_DIR } = require('./enclosure-generator.js');

const LIBRARY_ID = 'waveshare-amoled-216';
const LIBRARY_VERSION = '9';
const LIBRARY_DIR = path.join(ENCLOSURES_DIR, 'library', LIBRARY_ID);

const COLORS = {
  base: '#1b2733',
  shell: '#ece7dc',
  prismHolder: '#14d7e6',
  rearCover: '#2e4c5a',
  sideCap: '#ff3d8b',
};

// 3MF build-item transforms: print-ready layout on a 256 x 256 mm plate.
// Row-vector 4x3 affine matrix (3MF core spec): m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32.
// base/back side down; shell front bezel down; cover plug down; holder as oriented; cap flat.
const PRINT_LAYOUT = {
  base: '1 0 0 0 1 0 0 0 1 70 65 0',
  shell: '1 0 0 0 1 0 0 0 1 171.5 50.7 11.9',
  prismHolder: '1 0 0 0 1 0 0 0 1 221.6 145.6 -14.8',
  rearCover: '1 0 0 0 1 0 0 0 1 165.7 145.7 18',
  sideCap: '0 0 1 1 0 0 0 1 0 231 198 35.2',
};

/* ------------------------------ mesh helpers ------------------------------ */

function ringX(mesh, cx, cy, cz, rOuter, rInner, length, segments = 48) {
  const x0 = cx - length / 2;
  const x1 = cx + length / 2;
  const pt = (x, angle, radius) => [x, cy + radius * Math.cos(angle), cz + radius * Math.sin(angle)];
  const tau = Math.PI * 2;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * tau;
    const a1 = ((i + 1) / segments) * tau;
    mesh.quad(pt(x0, a0, rOuter), pt(x1, a0, rOuter), pt(x1, a1, rOuter), pt(x0, a1, rOuter));
    mesh.quad(pt(x0, a1, rInner), pt(x1, a1, rInner), pt(x1, a0, rInner), pt(x0, a0, rInner));
    mesh.quad(pt(x0, a1, rInner), pt(x0, a1, rOuter), pt(x0, a0, rOuter), pt(x0, a0, rInner));
    mesh.quad(pt(x1, a0, rInner), pt(x1, a0, rOuter), pt(x1, a1, rOuter), pt(x1, a1, rInner));
  }
}

function ringY(mesh, cx, cy, cz, rOuter, rInner, length, segments = 40) {
  const y0 = cy - length / 2;
  const y1 = cy + length / 2;
  const pt = (y, angle, radius) => [cx + radius * Math.cos(angle), y, cz + radius * Math.sin(angle)];
  const tau = Math.PI * 2;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * tau;
    const a1 = ((i + 1) / segments) * tau;
    mesh.quad(pt(y0, a0, rOuter), pt(y1, a0, rOuter), pt(y1, a1, rOuter), pt(y0, a1, rOuter));
    mesh.quad(pt(y0, a1, rInner), pt(y1, a1, rInner), pt(y1, a0, rInner), pt(y0, a0, rInner));
    mesh.quad(pt(y0, a1, rInner), pt(y0, a1, rOuter), pt(y0, a0, rOuter), pt(y0, a0, rInner));
    mesh.quad(pt(y1, a0, rInner), pt(y1, a0, rOuter), pt(y1, a1, rOuter), pt(y1, a1, rInner));
  }
}

function solidCylinderX(mesh, cx, cy, cz, radius, length, segments = 20) {
  const x0 = cx - length / 2;
  const x1 = cx + length / 2;
  const pt = (x, angle) => [x, cy + radius * Math.cos(angle), cz + radius * Math.sin(angle)];
  const tau = Math.PI * 2;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * tau;
    const a1 = ((i + 1) / segments) * tau;
    mesh.quad(pt(x0, a0), pt(x1, a0), pt(x1, a1), pt(x0, a1));
    mesh.tri([x0, cy, cz], pt(x0, a0), pt(x0, a1));
    mesh.tri([x1, cy, cz], pt(x1, a1), pt(x1, a0));
  }
}

function solidCylinderY(mesh, cx, cy, cz, radius, length, segments = 20) {
  const y0 = cy - length / 2;
  const y1 = cy + length / 2;
  const pt = (y, angle) => [cx + radius * Math.cos(angle), y, cz + radius * Math.sin(angle)];
  const tau = Math.PI * 2;
  for (let i = 0; i < segments; i += 1) {
    const a0 = (i / segments) * tau;
    const a1 = ((i + 1) / segments) * tau;
    mesh.quad(pt(y0, a0), pt(y1, a0), pt(y1, a1), pt(y0, a1));
    mesh.tri([cx, y0, cz], pt(y0, a0), pt(y0, a1));
    mesh.tri([cx, y1, cz], pt(y1, a1), pt(y1, a0));
  }
}

/**
 * Extruded annular sector around the X axis.
 * Angle is measured from +Z towards +Y (0 = top, 90 deg = back).
 */
function sectorX(mesh, x0, x1, cy, cz, rInner, rOuter, a0, a1, segments = 28) {
  const pt = (r, a) => [cy + r * Math.sin(a), cz + r * Math.cos(a)];
  for (let i = 0; i < segments; i += 1) {
    const t0 = a0 + ((a1 - a0) * i) / segments;
    const t1 = a0 + ((a1 - a0) * (i + 1)) / segments;
    const i0 = pt(rInner, t0);
    const i1 = pt(rInner, t1);
    const o0 = pt(rOuter, t0);
    const o1 = pt(rOuter, t1);
    mesh.quad([x0, o0[0], o0[1]], [x1, o0[0], o0[1]], [x1, o1[0], o1[1]], [x0, o1[0], o1[1]]);
    mesh.quad([x0, i1[0], i1[1]], [x1, i1[0], i1[1]], [x1, i0[0], i0[1]], [x0, i0[0], i0[1]]);
    mesh.quad([x0, i0[0], i0[1]], [x0, o0[0], o0[1]], [x0, o1[0], o1[1]], [x0, i1[0], i1[1]]);
    mesh.quad([x1, i0[0], i0[1]], [x1, i1[0], i1[1]], [x1, o1[0], o1[1]], [x1, o0[0], o0[1]]);
  }
  const e0i = pt(rInner, a0);
  const e0o = pt(rOuter, a0);
  const e1i = pt(rInner, a1);
  const e1o = pt(rOuter, a1);
  mesh.quad([x0, e0i[0], e0i[1]], [x1, e0i[0], e0i[1]], [x1, e0o[0], e0o[1]], [x0, e0o[0], e0o[1]]);
  mesh.quad([x0, e1i[0], e1i[1]], [x0, e1o[0], e1o[1]], [x1, e1o[0], e1o[1]], [x1, e1i[0], e1i[1]]);
}

/**
 * Open C-ring around the Y axis (for snap-fit prism holder clips).
 * Angles are measured in the XZ plane; the opening is centred at "down" (-Z).
 */
function cClipY(mesh, cx, cy, cz, rOuter, rInner, length, gapDeg = 76, segments = 36) {
  const y0 = cy - length / 2;
  const y1 = cy + length / 2;
  const gap = (gapDeg * Math.PI) / 180;
  const start = -Math.PI / 2 + gap / 2;
  const end = (Math.PI * 3) / 2 - gap / 2;
  const pt = (y, angle, r) => [cx + r * Math.cos(angle), y, cz + r * Math.sin(angle)];
  for (let i = 0; i < segments; i += 1) {
    const a0 = start + ((end - start) * i) / segments;
    const a1 = start + ((end - start) * (i + 1)) / segments;
    mesh.quad(pt(y0, a0, rOuter), pt(y1, a0, rOuter), pt(y1, a1, rOuter), pt(y0, a1, rOuter));
    mesh.quad(pt(y0, a1, rInner), pt(y1, a1, rInner), pt(y1, a0, rInner), pt(y0, a0, rInner));
    mesh.quad(pt(y0, a1, rInner), pt(y0, a1, rOuter), pt(y0, a0, rOuter), pt(y0, a0, rInner));
    mesh.quad(pt(y1, a0, rInner), pt(y1, a0, rOuter), pt(y1, a1, rOuter), pt(y1, a1, rInner));
  }
  // radial end faces closing the C shape
  mesh.quad(pt(y0, start, rInner), pt(y0, start, rOuter), pt(y1, start, rOuter), pt(y1, start, rInner));
  mesh.quad(pt(y1, end, rInner), pt(y1, end, rOuter), pt(y0, end, rOuter), pt(y0, end, rInner));
}

function bounds(mesh) {
  return mesh.bounds();
}

function mapMesh(mesh, fn) {
  const out = new Mesh();
  for (const tri of mesh.triangles) out.tri(...tri.map(fn));
  return out;
}

/** Convert an upright (screen facing -Y) part into the screen-up tray frame. */
function screenUp(mesh) {
  return mapMesh(mesh, ([x, y, z]) => [x, z, -y]);
}

/* ------------------------------- 01 · base -------------------------------- */

function buildBase() {
  const m = new Mesh();
  const pivotZ = 46;

  // v3.2 compact base: 84 x 62 mm (was 110 x 80), stepped and split around a
  // centre cable channel (USB-C sits at the front).
  m.box(-42, -9, -31, 31, 0, 5);
  m.box(9, 42, -31, 31, 0, 5);
  m.box(-9, 9, 12, 31, 0, 5);
  m.box(-40, -10, -29, 29, 5, 8);
  m.box(10, 40, -29, 29, 5, 8);
  m.box(-10, 10, 12, 29, 5, 8);

  // Two cheek posts and OPEN-TOP snap cradles.  Each cradle has a rigid lower
  // saddle (95..250 deg, radial 4.85..11.0, full 6 mm width) plus two THIN
  // spring jaws (60..105 and 245..300 deg, radial 4.85..6.65, 5 mm wide).
  // The 120-degree top opening is 8.40 mm between the jaws while the boss is
  // 9.0 mm, so the shell drops in from above and the jaws click over it.
  for (const sx of [-1, 1]) {
    const xc = sx * 29.5;
    m.box(xc - 3, xc + 3, -11, 11, 8, 40);
    // gusset-like shoulders, front and back
    m.box(xc - 3, xc + 3, -17, 17, 8, 12);
    const deg = (d) => (d * Math.PI) / 180;
    sectorX(m, xc - 3, xc + 3, 0, pivotZ, 4.85, 11.0, deg(95), deg(250), 40);
    sectorX(m, xc - 2.5, xc + 2.5, 0, pivotZ, 4.85, 6.65, deg(60), deg(105), 26);
    sectorX(m, xc - 2.5, xc + 2.5, 0, pivotZ, 4.85, 6.65, deg(245), deg(300), 26);
  }

  // Five low detent bumps on the outer face of the right cradle's rigid
  // saddle.  Lower 0.7 mm bumps (used to be 1.0 mm) reduce the pawl travel
  // needed for each click, so the thicker v3.3 lever flexes less and lasts.
  for (const angle of [99, 117, 135, 153, 171]) {
    const a = (angle * Math.PI) / 180;
    solidCylinderX(m, 32.95, 10.6 * Math.sin(a), pivotZ + 10.6 * Math.cos(a), 0.7, 0.9, 20);
  }

  // A low bridge pad across the cable channel at the front centre.  It spans
  // x -10..10 so it bonds to both base halves (previous floating pointer fixed).
  m.box(-10, 10, -28, -25, 5, 7);

  return m;
}

/* --------------------------- 02 · device shell ----------------------------- */

function buildShell() {
  const X = 25.7;
  const FRONT = -14.6;
  const BACK = 11.9;
  const b = new Mesh();

  // v3: the tray body is still authored in the upright frame (screen faces -Y)
  // and then rotated +90 deg about X so the screen faces +Z (UP).  The 42 x 42
  // bezel window is now on the TOP face and the 40 mm prism drops straight
  // through it onto the active display area.
  b.box(-X, X, FRONT, -11.9, 21.0, 25.7);
  b.box(-X, X, FRONT, -11.9, -25.7, -21.0);
  b.box(-X, -21.0, FRONT, -11.9, -21.0, 21.0);
  b.box(21.0, X, FRONT, -11.9, -21.0, 21.0);

  // Left wall: MIC2 window near the top, microSD window lower down.
  b.box(-25.7, -23.3, BACK * -1, BACK, 21, 25.7);
  b.box(-25.7, -23.3, -11.9, -6, 14, 21);
  b.box(-25.7, -23.3, 6, 11.9, 14, 21);
  b.box(-25.7, -23.3, -11.9, 11.9, -4, 14);
  b.box(-25.7, -23.3, -11.9, -7, -14, -4);
  b.box(-25.7, -23.3, 6, 11.9, -14, -4);
  b.box(-25.7, -23.3, -11.9, 11.9, -25.7, -14);

  // Right wall: MIC1 window near the top, speaker grille lower down.
  b.box(23.3, 25.7, -11.9, 11.9, 21, 25.7);
  b.box(23.3, 25.7, -11.9, -7, 14, 21);
  b.box(23.3, 25.7, 4, 11.9, 14, 21);
  b.box(23.3, 25.7, -11.9, 11.9, -4, 14);
  b.box(23.3, 25.7, -11.9, -8, -18, -4);
  b.box(23.3, 25.7, 6, 11.9, -18, -4);
  b.box(23.3, 25.7, -11.9, 11.9, -25.7, -18);

  // USB-C edge (becomes the FRONT edge after the screen-up rotation).
  b.box(-25.7, -8, -11.9, 11.9, -25.7, -23.3);
  b.box(8, 25.7, -11.9, 11.9, -25.7, -23.3);

  // Button bay (becomes the BACK edge after rotation; all three keys exposed).
  b.box(-25.7, -15, -11.9, 11.9, 23.3, 25.7);
  b.box(15, 25.7, -11.9, 11.9, 23.3, 25.7);

  // screenUp maps old -Y (screen normal) to +Z and old +Z (top keys) to +Y.
  const m = screenUp(b);

  // Pivot hardware stays in the original pivot frame (same X axis, same
  // angular relation to the 5 detent bumps on the base cradle).
  ringX(m, -29.6, 0, 0, 4.5, 1.8, 7.8, 40);
  ringX(m, 30.35, 0, 0, 4.5, 1.8, 9.3, 40);

  // v3.3 reinforced detent lever.  The old thin arc (1.5 mm wide x 1.3 mm
  // radial) was fragile.  Now: 3.3 mm-wide hub r9.2, 3.2 mm-wide spring arm
  // 1.8 mm thick, a broad 20..60 deg root gusset, a longer 98..118 deg thumb
  // tab, and 0.6 mm pawl engagement against lower 0.7 mm base bumps.
  const deg = (d) => (d * Math.PI) / 180;
  solidCylinderX(m, 34.35, 0, 0, 9.2, 3.3, 48); // hub x 32.7..36.0 (clear of the 9.9 mm bump root)
  sectorX(m, 33.5, 36.0, 0, 0, 7.5, 14.0, deg(20), deg(60), 22); // broad root gusset, x>=33.5 clears bump zone
  sectorX(m, 32.8, 36.0, 0, 0, 11.6, 13.4, deg(30), deg(100), 42); // 1.8 mm spring arm, outside 11.3 mm bumps
  sectorX(m, 32.8, 36.0, 0, 0, 10.7, 12.8, deg(85), deg(95), 14); // pawl tip (10 deg wide; 0.6 mm engagement)
  sectorX(m, 32.8, 36.0, 0, 0, 13.0, 19.0, deg(98), deg(118), 14); // long lift tab

  // Four square sockets at the corners of the top bezel border.  The prism
  // cage has four matching 3.0 mm square pegs and drops straight down here.
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = sx * 23.0;
      const cy = sy * 23.0;
      const oh = 2.6, ih = 1.7, z0 = 14.6, z1 = 20.4;
      m.box(cx - oh, cx - ih, cy - oh, cy + oh, z0, z1);
      m.box(cx + ih, cx + oh, cy - oh, cy + oh, z0, z1);
      m.box(cx - ih, cx + ih, cy - oh, cy - ih, z0, z1);
      m.box(cx - ih, cx + ih, cy + ih, cy + oh, z0, z1);
    }
  }

  // v3.1: snap ledges on the FRONT and BACK bottom edges for the bottom cover.
  // Two ledges per edge (x 18..24 and -24..-18), outside the USB gap and the
  // button bay.  A lower lead-in step flexes the cover latch outwards.
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const x0 = sx > 0 ? 18 : -24;
      const x1 = sx > 0 ? 24 : -18;
      const yWall = sy * 25.7;
      const yOut = sy * 27.2;
      const yLead = sy * 26.5;
      m.box(x0, x1, Math.min(yWall, yOut), Math.max(yWall, yOut), -10.5, -8.2);
      m.box(x0, x1, Math.min(yWall, yLead), Math.max(yWall, yLead), -11.7, -10.5);
    }
  }

  return m;
}

/* -------------------------- 03 · prism cassette ---------------------------- */

function buildPrismHolder(prism = 30) {
  const m = new Mesh();
  // v3 prism cage: sits on the TOP bezel around the 42 x 42 window.  Its open
  // interior is centred on the active display (x=0,y=0), so the
  // prism stands directly ABOVE the screen instead of at 90 degrees to it.
  // Four corner posts + low rails leave the front/upper prism faces visible.
  const cx0 = 23.0; // corner post centres; posts span 20.4..25.6 (40.8 mm clear)
  const postHalf = 2.6;
  const zPost0 = 20.6, zTop = 37.5;
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      const cx = sx * cx0;
      const cy = sy * cx0;
      // corner post
      m.box(cx - postHalf, cx + postHalf, cy - postHalf, cy + postHalf, zPost0, zTop);
      // square peg into the socket on the tray's top bezel corner
      m.box(cx - 1.5, cx + 1.5, cy - 1.5, cy + 1.5, 15.0, zPost0);
      // lead-in tip
      m.box(cx - 1.2, cx + 1.2, cy - 1.2, cy + 1.2, 14.8, 15.6);
      // four slight press-fit ribs: 3.6 mm across vs 3.4 mm socket hole
      m.box(cx - 1.0, cx + 1.0, cy - 1.8, cy - 1.5, 15.8, 18.8);
      m.box(cx - 1.0, cx + 1.0, cy + 1.5, cy + 1.8, 15.8, 18.8);
      m.box(cx - 1.8, cx - 1.5, cy - 1.0, cy + 1.0, 15.8, 18.8);
      m.box(cx + 1.5, cx + 1.8, cy - 1.0, cy + 1.0, 15.8, 18.8);
    }
  }

  // Back wall (high), two low side rails, and a low front lip.  Above the
  // front lip the prism's front face is fully exposed to the viewer.
  m.box(-25.6, 25.6, 22.8, 25.4, zPost0, zTop);
  m.box(-25.4, -22.8, -20.4, 20.4, zPost0, 27.2);
  m.box(22.8, 25.4, -20.4, 20.4, zPost0, 27.2);
  m.box(-21.0, 21.0, -25.4, -22.8, zPost0, 24.0);

  // For a 30 mm prism, four inward corner shims narrow the cage to 30.8 mm
  // clear while keeping the same outer footprint and socket positions.
  if (prism <= 30) {
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        m.box(
          sx > 0 ? 15.4 : -20.6,
          sx > 0 ? 20.6 : -15.4,
          sy > 0 ? 15.4 : -20.6,
          sy > 0 ? 20.6 : -15.4,
          zPost0,
          30.5
        );
      }
    }
  }

  return m;
}

/* ------------------------- 04 · rear cover (vent) -------------------------- */

function buildRearCoverUpright() {
  const m = new Mesh();
  // Plug part fits inside the shell opening; outer plate closes flush.
  m.box(-23.1, 23.1, 11.9, 14.3, -23.1, 23.1);
  m.box(-25.7, 25.7, 14.3, 16.3, -25.7, 25.7);

  // Five raised ventilation ribs on the outside.
  for (let i = 0; i < 5; i += 1) {
    const z0 = -14 + i * 3.2;
    m.box(-15, 15, 16.3, 17.2, z0, z0 + 1.6);
  }

  // Low branding bar / thumb grip.
  m.box(-8, 8, 16.3, 17.0, 9.5, 11.1);

  // Slight interference ribs around the plug make the cover a firm press-fit.
  for (const sx of [-1, 1]) {
    m.box(sx > 0 ? 22.8 : -23.35, sx > 0 ? 23.35 : -22.8, 12, 14.2, -19, -7);
    m.box(sx > 0 ? 22.8 : -23.35, sx > 0 ? 23.35 : -22.8, 12, 14.2, 7, 19);
    m.box(-19, -7, 12, 14.2, sx > 0 ? 22.8 : -23.35, sx > 0 ? 23.35 : -22.8);
    m.box(7, 19, 12, 14.2, sx > 0 ? 22.8 : -23.35, sx > 0 ? 23.35 : -22.8);
  }

  // Finger tab at the bottom edge for opening the cover.
  m.box(-7, 7, 16.3, 18.0, -25.7, -23.0);

  return m;
}

function buildRearCover() {
  // v3: the old rear cover becomes the BOTTOM cover under the screen-up tray.
  const m = screenUp(buildRearCoverUpright());

  // v3.1 snap latches: two on the FRONT edge and two on the BACK edge
  // (x = ±21 mm), outside the USB-C gap and the button bay.  Each latch is a
  // flexible 1.6 mm arm with a three-step inward barb; it rides over the tray
  // ledge and snaps in above it.  Pull the outward tab to release.
  for (const sy of [-1, 1]) {
    for (const sx of [-1, 1]) {
      const cx = sx * 21.0;
      const hxA = 1.8; // arm / barb half-width
      const hxF = 2.4; // foot / tab half-width
      // foot bonded to the cover plate
      m.box(cx - hxF, cx + hxF, sy > 0 ? 24.8 : -28.8, sy > 0 ? 28.8 : -24.8, -15.2, -12.6);
      // spring arm
      m.box(cx - hxA, cx + hxA, sy > 0 ? 27.4 : -28.8, sy > 0 ? 28.8 : -27.4, -12.8, -5.4);
      // three-step barb: leading 0.5 mm steps push the arm out as it rises
      for (const [inner, z0, z1] of [[26.9, -8.2, -7.2], [26.3, -7.2, -6.2], [25.9, -6.2, -5.4]]) {
        const y0 = sy > 0 ? inner : -27.6;
        const y1 = sy > 0 ? 27.6 : -inner;
        m.box(cx - hxA, cx + hxA, y0, y1, z0, z1);
      }
      // outward thumb tab
      m.box(cx - hxF, cx + hxF, sy > 0 ? 28.6 : -30.4, sy > 0 ? 30.4 : -28.6, -6.8, -5.4);
    }
  }
  return m;
}

/* ----------------------------- 05 · lock knob ------------------------------ */

function buildLockKnob() {
  const m = new Mesh();
  // Hollow grip body: centre hole is a clearance fit for an M3 bolt.
  ringX(m, 35.7, 0, 0, 9.8, 1.85, 7, 48);

  // Sixteen rounded grip bumps around the rim.
  for (let i = 0; i < 16; i += 1) {
    const a = (i / 16) * Math.PI * 2;
    solidCylinderX(m, 35.7, 9.4 * Math.cos(a), 9.4 * Math.sin(a), 1.5, 7, 18);
  }

  // Raised viewing-angle pointer on the outside face.
  m.box(39.2, 40.5, -1.6, 1.6, 5, 12);

  return m;
}

function buildWasher() {
  const m = new Mesh();
  ringX(m, 0, 0, 0, 7.2, 1.85, 1.2, 40);
  return m;
}

/* -------------------- 05 · snap-on side cap (left hub) --------------------- */

function buildSideCap() {
  const m = new Mesh();
  // A round accent cap that presses over the left pivot boss, hiding the hub.
  solidCylinderX(m, -34.3, 0, 0, 8.2, 1.8, 40);
  ringX(m, -32.8, 0, 0, 4.72, 4.58, 1.9, 36);
  return m;
}

/* --------------------------------- STL/3MF --------------------------------- */

function stlHeader(mesh) {
  return mesh.toSTL();
}

function xmlEscape(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function build3MF(meshes, colors, title, transforms = {}) {
  const materials = meshes
    .map((part, index) => `   <base name="${xmlEscape(part.label)}" displaycolor="${(colors[part.key] || '#888888').toUpperCase()}FF" />`)
    .join('\n');
  const objects = meshes
    .map((part, index) => {
      const vertices = [];
      const triangles = [];
      for (const triangle of part.mesh.triangles) {
        for (const p of triangle) {
          vertices.push(`      <vertex x="${p[0].toFixed(3)}" y="${p[1].toFixed(3)}" z="${p[2].toFixed(3)}" />`);
        }
        const v = triangles.length * 3;
        triangles.push(`      <triangle v1="${v}" v2="${v + 1}" v3="${v + 2}" />`);
      }
      return `  <object id="${index + 2}" type="model" name="${xmlEscape(part.label)}" pid="1" pindex="${index}">
   <mesh>
    <vertices>
${vertices.join('\n')}
    </vertices>
    <triangles>
${triangles.join('\n')}
    </triangles>
   </mesh>
  </object>`;
    })
    .join('\n');
  const items = meshes
    .map((part, index) => {
      const transform = transforms[part.key];
      return transform
        ? `  <item objectid="${index + 2}" transform="${transform}" />`
        : `  <item objectid="${index + 2}" />`;
    })
    .join('\n');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="zh-CN" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Title">${xmlEscape(title)}</metadata>
 <metadata name="Description">CyberPrism Tilt Dock for Waveshare ESP32-S3-Touch-AMOLED-2.16</metadata>
 <metadata name="Application">CyberPrism Enclosure Studio</metadata>
 <resources>
  <basematerials id="1">
${materials}
  </basematerials>
${objects}
 </resources>
 <build>
${items}
 </build>
</model>
`;
  return zipStore([
    {
      name: '[Content_Types].xml',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
 <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />
 <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />
</Types>
`,
    },
    {
      name: '_rels/.rels',
      data: `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" />
</Relationships>
`,
    },
    { name: '3D/3dmodel.model', data: model },
  ]);
}

/* -------------------------------- preview --------------------------------- */

function buildPreviewSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="640" viewBox="0 0 960 640">
  <defs>
    <radialGradient id="bg" cx="52%" cy="38%" r="80%">
      <stop offset="0" stop-color="#122b34"/>
      <stop offset="0.6" stop-color="#08121a"/>
      <stop offset="1" stop-color="#050a0e"/>
    </radialGradient>
    <linearGradient id="tray" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#faf7ef"/>
      <stop offset="1" stop-color="#d6cfc1"/>
    </linearGradient>
    <linearGradient id="screen" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#0b2630"/>
      <stop offset="0.5" stop-color="#06141c"/>
      <stop offset="1" stop-color="#0b1c25"/>
    </linearGradient>
    <linearGradient id="prism" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#bffff4" stop-opacity="0.36"/>
      <stop offset="1" stop-color="#10e0ea" stop-opacity="0.08"/>
    </linearGradient>
    <linearGradient id="base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#31424f"/>
      <stop offset="1" stop-color="#17222b"/>
    </linearGradient>
    <filter id="glow"><feGaussianBlur stdDeviation="12"/></filter>
    <filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>
  </defs>
  <rect width="960" height="640" fill="url(#bg)"/>
  <g opacity="0.12" stroke="#7effe0" stroke-width="1">
    <path d="M0 540H960M0 480H960M0 420H960M0 360H960M0 300H960M0 240H960"/>
  </g>
  <ellipse cx="480" cy="552" rx="300" ry="40" fill="#10e0ea" opacity="0.12" filter="url(#glow)"/>
  <ellipse cx="480" cy="552" rx="235" ry="24" fill="#020608" opacity="0.72"/>

  <!-- base with open-top C cradles -->
  <g>
    <path d="M222 505 L738 505 L754 532 L206 532 Z" fill="#0f1920" stroke="#7effe0" stroke-opacity="0.25" stroke-width="1.2"/>
    <rect x="262" y="532" width="436" height="28" rx="11" fill="url(#base)" stroke="#7effe0" stroke-opacity="0.3" stroke-width="1.2"/>
    <rect x="450" y="505" width="60" height="55" fill="#0a1117" stroke="#7effe0" stroke-opacity="0.18"/>
    <path d="M272 431 A58 58 0 1 0 272 421" fill="none" stroke="#7effe0" stroke-opacity="0.5" stroke-width="18" stroke-linecap="round"/>
    <path d="M688 431 A58 58 0 1 1 688 421" fill="none" stroke="#7effe0" stroke-opacity="0.5" stroke-width="18" stroke-linecap="round"/>
    <circle cx="272" cy="418" r="31" fill="#0a141b" stroke="#7effe0" stroke-opacity="0.5" stroke-width="2"/>
    <circle cx="688" cy="418" r="31" fill="#0a141b" stroke="#7effe0" stroke-opacity="0.5" stroke-width="2"/>
    <g fill="#7effe0" opacity="0.85">
      <circle cx="707" cy="450" r="2.5"/><circle cx="719" cy="439" r="2.5"/><circle cx="724" cy="424" r="2.5"/><circle cx="723" cy="408" r="2.5"/><circle cx="715" cy="394" r="2.5"/>
    </g>
    <path d="M688 355 C 710 340 734 350 742 376" fill="none" stroke="#ece7dc" stroke-width="10" stroke-linecap="round"/>
    <path d="M742 376 L760 378" fill="none" stroke="#ece7dc" stroke-width="9" stroke-linecap="round"/>
  </g>

  <!-- screen-up tray -->
  <g>
    <rect x="270" y="302" width="420" height="208" rx="26" fill="#b9b2a5"/>
    <rect x="268" y="294" width="420" height="204" rx="26" fill="url(#tray)" stroke="#fff" stroke-opacity="0.55" stroke-width="1.4"/>
    <rect x="296" y="308" width="72" height="42" rx="10" fill="#0b2630" stroke="#14d7e6" stroke-opacity="0.7" stroke-width="1.4"/>
    <rect x="382" y="306" width="196" height="176" rx="15" fill="#0a1218" stroke="#bffff4" stroke-opacity="0.35" stroke-width="2"/>
    <rect x="392" y="316" width="176" height="156" rx="10" fill="url(#screen)" stroke="#14d7e6" stroke-opacity="0.6" stroke-width="1.3"/>
    <g opacity="0.8">
      <circle cx="480" cy="394" r="54" fill="none" stroke="#14d7e6" stroke-width="1.5" opacity="0.55"/>
      <circle cx="480" cy="394" r="36" fill="none" stroke="#7effe0" stroke-width="1.1" opacity="0.6"/>
      <path d="M480 357 L498 394 L480 431 L462 394 Z" fill="none" stroke="#bffff4" stroke-width="1.4"/>
      <path d="M480 357 V431M462 394 H498" stroke="#ff3d8b" stroke-width="1" opacity="0.7"/>
    </g>
    <text x="480" y="461" text-anchor="middle" fill="#7effe0" opacity="0.7" font-family="ui-monospace,monospace" font-size="10" letter-spacing="2">480×480 · SCREEN UP</text>
    <rect x="290" y="366" width="9" height="38" rx="4.5" fill="#14d7e6" opacity="0.7"/>
    <rect x="656" y="350" width="9" height="28" rx="4.5" fill="#14d7e6" opacity="0.55"/>
    <rect x="656" y="398" width="9" height="32" rx="4.5" fill="#14d7e6" opacity="0.55"/>
    <rect x="424" y="486" width="58" height="8" rx="3" fill="#0b141a"/>
  </g>

  <!-- prism cube directly above the screen -->
  <g>
    <path d="M410 204 L480 164 L566 196 L566 316 L480 352 L410 312 Z" fill="url(#prism)" stroke="#7effe0" stroke-opacity="0.7" stroke-width="1.6"/>
    <path d="M410 204 L480 240 L566 196 M480 240 L480 352 M410 312 L480 240" fill="none" stroke="#bffff4" stroke-opacity="0.5" stroke-width="1.2"/>
    <path d="M480 352 L480 386" stroke="#7effe0" stroke-dasharray="4 4" stroke-width="1.4" opacity="0.7"/>
    <circle cx="480" cy="394" r="4" fill="#7effe0"/>
  </g>

  <!-- 4-post cage around the prism -->
  <g fill="#14d7e6" stroke="#7effe0" stroke-opacity="0.5" stroke-width="1">
    <rect x="386" y="292" width="18" height="104" rx="4" opacity="0.9"/>
    <rect x="556" y="292" width="18" height="104" rx="4" opacity="0.9"/>
    <rect x="386" y="292" width="18" height="24" rx="4" opacity="0.9"/>
    <rect x="556" y="292" width="18" height="24" rx="4" opacity="0.9"/>
    <rect x="392" y="286" width="6" height="20" rx="2" fill="#ffd1e3" opacity="0.7"/>
    <rect x="562" y="286" width="6" height="20" rx="2" fill="#ffd1e3" opacity="0.7"/>
  </g>
  <path d="M404 396 L556 396" stroke="#14d7e6" stroke-width="7" stroke-opacity="0.7" stroke-linecap="round"/>
  <path d="M404 292 L556 292" stroke="#14d7e6" stroke-width="5" stroke-opacity="0.55" stroke-linecap="round"/>

  <!-- callouts -->
  <g font-family="ui-monospace,SFMono-Regular,monospace" font-size="10.5" fill="#bffff4">
    <g opacity="0.78">
      <text x="56" y="112" fill="#7effe0" font-size="10" letter-spacing="1.4">SCREEN-UP TRAY · v3</text>
      <text x="56" y="130">屏幕朝上，棱镜在显示区正上方</text>
      <text x="56" y="237">PRISM · 40 mm</text>
      <text x="56" y="252" opacity="0.55">底面落在屏幕中央 · 穿过 42×42 顶窗</text>
      <path d="M192 246 H390" stroke="#7effe0" stroke-opacity="0.4" stroke-dasharray="3 5"/>
      <text x="56" y="356">4-POST CAGE</text>
      <text x="56" y="371" opacity="0.55">四只定位脚 → 顶部四角方孔卡座</text>
      <path d="M208 364 H384" stroke="#7effe0" stroke-opacity="0.4" stroke-dasharray="3 5"/>
      <text x="56" y="463">C-CRADLE + LEVER</text>
      <text x="56" y="478" opacity="0.55">顶部开口卡座 · 15°–55° 俯仰</text>
      <path d="M240 470 H264" stroke="#7effe0" stroke-opacity="0.4" stroke-dasharray="3 5"/>
    </g>
    <g text-anchor="end" opacity="0.8">
      <text x="906" y="118" fill="#7effe0">DEVICE ORIENTATION</text>
      <text x="906" y="134" opacity="0.55">USB-C 前侧 · 三键背面</text>
      <text x="906" y="149" opacity="0.55">MIC / microSD 左 · MIC / 扬声器右</text>
      <text x="906" y="314" fill="#ffb8d2">SCREEN + PRISM TOGETHER</text>
      <text x="906" y="329" opacity="0.55">绕水平轴同步俯仰</text>
      <text x="906" y="358" fill="#ffb8d2">SNAP BOTTOM COVER</text>
      <text x="906" y="373" opacity="0.55">前 / 后两边 × 2 只卡扣</text>
      <text x="906" y="545" opacity="0.75">TILT DOCK · 2.16" · v3</text>
    </g>
  </g>

  <g>
    <text x="52" y="54" font-family="Georgia,serif" font-size="30" font-weight="600" fill="#f4f0e6" letter-spacing="-0.5">Prism Dock · 2.16"</text>
    <text x="53" y="78" font-family="ui-monospace,monospace" font-size="10.5" letter-spacing="2" fill="#7effe0" opacity="0.75">WAVESHARE ESP32-S3-TOUCH-AMOLED-2.16 · SCREEN-UP OPTICAL TRAY</text>
    <g transform="translate(52 600)" font-family="ui-monospace,monospace" font-size="9.5" fill="#bffff4">
      <circle cx="5" cy="-3" r="5" fill="#1b2733" stroke="#7effe0" stroke-opacity="0.4"/><text x="16" y="1">底座</text>
      <circle cx="92" cy="-3" r="5" fill="#ece7dc"/><text x="103" y="1">设备托盘</text>
      <circle cx="188" cy="-3" r="5" fill="#14d7e6"/><text x="199" y="1">棱镜笼架</text>
      <circle cx="282" cy="-3" r="5" fill="#2e4c5a"/><text x="293" y="1">底盖</text>
      <circle cx="352" cy="-3" r="5" fill="#ff3d8b"/><text x="363" y="1">按压侧盖</text>
    </g>
    <text x="908" y="610" text-anchor="end" font-family="ui-monospace,monospace" font-size="9.5" fill="#7effe0" opacity="0.62">84 × 62 × ~98 mm · 5 COLOUR · 3MF · v3.2</text>
  </g>
</svg>
`;
}

const README = fs.readFileSync(path.join(__dirname, 'waveshare-216-README.md'), 'utf8');

/* ---------------------------------- build ---------------------------------- */

function buildDesign() {
  const holder30 = buildPrismHolder(30);
  const holder40 = buildPrismHolder(40);
  // Share the same already-built meshes between the 30 mm and 40 mm variants.
  const baseMesh = buildBase();
  const shellMesh = buildShell();
  const coverMesh = buildRearCover();
  const capMesh = buildSideCap();
  const kit30Meshes = [
{ key: 'base', file: '01-base.stl', label: '紧凑底座 84×62 · 顶部开口 C 形卡座、走线槽与 5 个低位定位凸点', mesh: baseMesh },
    { key: 'shell', file: '02-device-shell.stl', label: '设备托盘 · 屏幕朝上、六处接口窗、光轴、加厚拨杆与四角卡座', mesh: shellMesh },
    { key: 'prismHolder', file: '03-prism-holder.stl', label: '棱镜笼架 · 30 mm 棱镜位（屏幕正上方）与四只定位脚', mesh: holder30 },
    { key: 'rearCover', file: '04-rear-cover.stl', label: '底盖 · 前/后 4 只卡扣 + 散热筋', mesh: coverMesh },
    { key: 'sideCap', file: '05-side-cap.stl', label: '按压侧盖 · 左侧轴盖', mesh: capMesh },
  ];
  const kit40Meshes = kit30Meshes.map((part) =>
    part.key === 'prismHolder'
      ? { ...part, file: '03-prism-holder-40mm.stl', label: '棱镜笼架 · 40 mm 棱镜位（屏幕正上方）与四只定位脚', mesh: holder40 }
      : part
  );
  fs.mkdirSync(LIBRARY_DIR, { recursive: true });
  for (const stale of ['05-lock-knob.stl', '06-washer.stl']) {
    const stalePath = path.join(LIBRARY_DIR, stale);
    if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
  }
  const stlParts = [
    kit30Meshes[0],
    kit30Meshes[1],
    kit30Meshes[2],
    { key: 'prismHolder40', file: '03-prism-holder-40mm.stl', label: '棱镜笼架 · 40 mm 棱镜位（屏幕正上方）与四只定位脚', mesh: holder40 },
    kit30Meshes[3],
    kit30Meshes[4],
  ];
  const parts = [];
  for (const part of stlParts) {
    fs.writeFileSync(path.join(LIBRARY_DIR, part.file), stlHeader(part.mesh));
    const b = bounds(part.mesh);
    parts.push({
      key: part.key,
      file: part.file,
      label: part.label,
      triangles: part.mesh.triangles.length,
      bounds: b,
      url: `/enclosures/library/${LIBRARY_ID}/${part.file}`,
    });
  }

  const kitFile = 'Prism-Dock-216-kit.3mf';
  fs.writeFileSync(
    path.join(LIBRARY_DIR, kitFile),
    build3MF(kit30Meshes, COLORS, 'Prism Dock · Waveshare 2.16 AMOLED · 30 mm prism', PRINT_LAYOUT)
  );
  const kit40File = 'Prism-Dock-216-kit-40mm.3mf';
  const layout40 = { ...PRINT_LAYOUT }; // same outer cage and socket footprint for both prism sizes
  fs.writeFileSync(
    path.join(LIBRARY_DIR, kit40File),
    build3MF(kit40Meshes, COLORS, 'Prism Dock · Waveshare 2.16 AMOLED · 40 mm prism', layout40)
  );

  const makeKit = (file, label, meshList) => ({
    key: 'kit',
    file,
    label,
    triangles: meshList.reduce((sum, part) => sum + part.mesh.triangles.length, 0),
    bounds: {
      size: [
        Math.max(...meshList.map((part) => part.mesh.bounds().size[0])),
        Math.max(...meshList.map((part) => part.mesh.bounds().size[1])),
        Math.max(...meshList.map((part) => part.mesh.bounds().size[2])),
      ],
    },
    isBundle: true,
    url: `/enclosures/library/${LIBRARY_ID}/${file}`,
  });
  const kit = makeKit(kitFile, '多色整机 · 30 mm 棱镜（5 个对象 + 颜色，预排盘）', kit30Meshes);
  const kit40 = makeKit(kit40File, '多色整机 · 40 mm 棱镜（5 个对象 + 颜色，预排盘）', kit40Meshes);

  fs.writeFileSync(path.join(LIBRARY_DIR, 'README.md'), README, 'utf8');
  fs.writeFileSync(path.join(LIBRARY_DIR, 'preview.svg'), buildPreviewSvg(), 'utf8');

  const manifest = {
    ok: true,
    id: LIBRARY_ID,
    library: true,
    libraryVersion: LIBRARY_VERSION,
    special: 'waveshare-216-tilt-dock',
    createdAt: '2026-12-19T00:00:00.000Z',
    title: 'Waveshare 2.16 · Tilt Dock',
    printerCompatibility: 'Bambu Lab P3C (256×256×260 mm) · X1 / P1 / A1 (256×256×256 mm)',
    preset: {
      id: LIBRARY_ID,
      name: 'Waveshare 2.16 · Tilt Dock',
      description: '为微雪 ESP32-S3-Touch-AMOLED-2.16 专属设计：屏幕朝上、30/40 mm 棱镜位于有效显示区正上方，84×62 mm 紧凑底座，加厚拨杆俯仰 15°–55°，免螺丝卡扣。',
    },
    device: {
      name: 'Waveshare ESP32-S3-Touch-AMOLED-2.16',
      width: 46,
      height: 46,
      depth: 22.5,
      display: '2.16" 480×480 AMOLED',
      keys: ['BOOT', 'PWR', 'IO18'],
      edges: {
        top: 'BOOT / PWR / IO18 按键',
        bottom: 'USB-C',
        left: 'MIC2（上角）+ microSD 卡槽',
        right: 'MIC1（上角）+ 扬声器（下半部）',
      },
    },
    colors: COLORS,
    params: {
      boardId: 'waveshare-amoled-216',
      board: { w: 46, d: 22.5, h: 46 },
      screenId: 'waveshare-2.16-amoled',
      screen: { w: 38.8, h: 38.8, t: 1.5 },
      prism: 30,
      prismOptions: [30, 40],
      wall: 2.4,
      clearance: 0.4,
      colors: COLORS,
      outer: { w: 84, d: 62, h: 98, innerW: 46.6, innerD: 23.4 },
      tilt: { minDeg: 15, maxDeg: 55, axis: 'horizontal', lock: 'reinforced shell-side detent lever (3.2 mm wide, 1.8 mm arm, broad root) + 5 low bumps on right cradle face (screwless)' },
    },
    files: [kit, kit40, ...parts].map((p) => ({
      ...p,
      url: `/enclosures/library/${LIBRARY_ID}/${p.file}`,
    })),
    readme: `/enclosures/library/${LIBRARY_ID}/README.md`,
    preview: `/enclosures/library/${LIBRARY_ID}/preview.svg`,
hardware: ['无需螺丝 / 螺母 / 工具：俯仰为顶部开口 C 形卡座 + 外壳右侧柔性拨杆 + 右卡座端面 5 个定位凸点；棱镜笼架为四只方形定位脚压入屏幕上方四角卡座；底盖为前/后两边 4 只弹性卡扣卡入托盘底部凸缘'],
    printLayout: {
      bed: '256 × 256 mm (Bambu Lab P3C: 256×256×260 mm)',
      arranged: true,
      transforms: PRINT_LAYOUT,
      variants: {
        '30mm': PRINT_LAYOUT,
        '40mm': layout40,
      },
      note: '3MF 内已按 256×256 热床预排 5 个零件并转好打印方向；P3C 可直接导入，再选择机型/分配 5 个打印头耗材/开启支撑并切片。',
    },
  };

  fs.writeFileSync(path.join(LIBRARY_DIR, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  return manifest;
}

let cached = null;

function listWaveshareLibrary({ force = false } = {}) {
  if (force) cached = null;
  if (!cached) cached = buildDesign();
  return [cached];
}

module.exports = {
  LIBRARY_ID,
  LIBRARY_DIR,
  COLORS,
  buildBase,
  buildShell,
  buildPrismHolder,
  buildRearCover,
  buildLockKnob,
  buildWasher,
  buildDesign,
  listWaveshareLibrary,
  buildPreviewSvg,
};
