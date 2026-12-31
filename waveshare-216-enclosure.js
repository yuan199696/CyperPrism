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
 *  - four-colour 3MF plus separate STLs (v9.0: thick C-cradles; Ø3.4 x 9.2 index post; back tilt; top rim lowered 1.5 mm; Ø3.6 flared holes).
 */

const fs = require('fs');
const path = require('path');
const { _Mesh: Mesh, _zipStore: zipStore, ENCLOSURES_DIR } = require('./enclosure-generator.js');

const LIBRARY_ID = 'waveshare-amoled-216';
const LIBRARY_VERSION = '39';
const LIBRARY_DIR = path.join(ENCLOSURES_DIR, 'library', LIBRARY_ID);
const SCULTA_BUILD_DIR = path.join(__dirname, 'sculta', 'waveshare-216', 'build');

const COLORS = {
  base: '#1b2733',
  shell: '#ece7dc',
  rearCover: '#2e4c5a',
  sideCap: '#ff3d8b',
  indexPlug: '#ff3d8b',
  coverPin1: '#ff3d8b',
  coverPin2: '#ff3d8b',
  coverPin3: '#ff3d8b',
  coverPin4: '#ff3d8b',
};

// 3MF build-item transforms: print-ready layout on a 256 x 256 mm plate.
// Row-vector 4x3 affine matrix (3MF core spec): m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32.
// base back side down; tray front bezel down; cover plug down; cap flat.
const PRINT_LAYOUT = {
  base: '1 0 0 0 1 0 0 0 1 70 65 0',
  shell: '1 0 0 0 1 0 0 0 1 171.5 50.7 16.3',
  rearCover: '1 0 0 0 1 0 0 0 1 165.7 145.7 18.3',
  // v8.3 side cap is mirrored to +X (viewer-left); rotate its axis onto Z so the
  // Ø16.4 head is on the bed and keep the same print footprint (222.8–239.2 / 189.8–206.2).
  sideCap: '0 0 -1 -1 0 0 0 1 0 231 198 35.5',
  indexPlug: '1 0 0 0 1 0 0 0 1 225 232 0',
  coverPin1: '1 0 0 0 1 0 0 0 1 8 240 0',
  coverPin2: '1 0 0 0 1 0 0 0 1 17 240 0',
  coverPin3: '1 0 0 0 1 0 0 0 1 26 240 0',
  coverPin4: '1 0 0 0 1 0 0 0 1 35 240 0',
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
// v7.5: four ribs 3.6 mm across vs 3.8 mm socket hole -> 0.10 mm/side clearance
// (v7.4's 3.6 ribs in a 3.4 hole were 0.10 mm/side interference and could not be pressed in)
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

  <!-- v8.0: no cage; only four low L-shaped corner guides on the tray top -->
  <g fill="none" stroke="#14d7e6" stroke-width="5" stroke-linecap="round" opacity="0.95">
    <path d="M411 306 V321 H428"/>
    <path d="M565 306 V321 H548"/>
    <path d="M411 334 V319 H428" opacity="0.45"/>
    <path d="M565 334 V319 H548" opacity="0.45"/>
  </g>

  <!-- callouts -->
  <g font-family="ui-monospace,SFMono-Regular,monospace" font-size="10.5" fill="#bffff4">
    <g opacity="0.78">
      <text x="56" y="112" fill="#7effe0" font-size="10" letter-spacing="1.4">SCREEN-UP TRAY · v3</text>
      <text x="56" y="130">屏幕朝上，棱镜在显示区正上方</text>
      <text x="56" y="237">PRISM · 40 mm</text>
      <text x="56" y="252" opacity="0.55">底面落在屏幕中央 · 穿过 42×42 顶窗</text>
      <path d="M192 246 H390" stroke="#7effe0" stroke-opacity="0.4" stroke-dasharray="3 5"/>
      <text x="56" y="356">LOW CORNER GUIDES</text>
      <text x="56" y="371" opacity="0.55">四角 5 mm L 形定位唇 · 中段 28.8 mm 敞开</text>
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
      <circle cx="188" cy="-3" r="5" fill="#2e4c5a"/><text x="199" y="1">底盖</text>
      <circle cx="258" cy="-3" r="5" fill="#ff3d8b"/><text x="269" y="1">侧盖</text>
    </g>
<text x="908" y="610" text-anchor="end" font-family="ui-monospace,monospace" font-size="9.5" fill="#7effe0" opacity="0.62">74 × 54 × ~101 mm · 4 COLOUR · 3MF · v9.0</text>
  </g>
</svg>
`;
}

const README = fs.readFileSync(path.join(__dirname, 'waveshare-216-README.md'), 'utf8');

/* ---------------------------------- build ---------------------------------- */

/**
 * Load a binary STL exported by Sculta-Pipe (v4 watertight boolean solids).
 * The Sculta scripts live in sculta/waveshare-216/*.sculta and are built by
 * scripts/build-sculta-parts.mjs; the generated STLs are kept in
 * sculta/waveshare-216/build so builds are reproducible without a Rust toolchain.
 */
function loadBinaryStl(file) {
  const buf = fs.readFileSync(file);
  const count = buf.readUInt32LE(80);
  const m = new Mesh();
  for (let i = 0; i < count; i += 1) {
    const o = 84 + i * 50 + 12;
    m.tri(
      [buf.readFloatLE(o), buf.readFloatLE(o + 4), buf.readFloatLE(o + 8)],
      [buf.readFloatLE(o + 12), buf.readFloatLE(o + 16), buf.readFloatLE(o + 20)],
      [buf.readFloatLE(o + 24), buf.readFloatLE(o + 28), buf.readFloatLE(o + 32)]
    );
  }
  return m;
}

function buildDesign() {
  const fromSculta = (file, fallback) => {
    const built = path.join(SCULTA_BUILD_DIR, file);
    return fs.existsSync(built) ? loadBinaryStl(built) : fallback();
  };
  // v6.5: the prism holder is 40 mm only (the 30 mm holder STL is removed).
  const baseMesh = fromSculta('01-base.stl', buildBase);
  const shellMesh = fromSculta('02-device-shell.stl', buildShell);
  const coverMesh = fromSculta('04-rear-cover.stl', buildRearCover);
  const capMesh = fromSculta('05-side-cap.stl', buildSideCap);
  const plugMesh = fromSculta('06-index-plug.stl', () => {
    const m = new Mesh();
    m.box(-5, 5, -5, 5, 0, 2.5);
    m.box(-1.3, 1.3, -1.3, 1.3, 2.2, 8.3);
    return m;
  });
  const pinMesh = fromSculta('07-cover-pin.stl', () => {
    const m = new Mesh();
    m.box(-3.5, 3.5, -3.5, 3.5, 0, 2.0);
    m.box(-1.35, 1.35, -1.35, 1.35, 2.0, 8.4);
    return m;
  });
  const kit40Meshes = [
    { key: 'base', file: '01-base.stl', label: '紧凑底座 74×52 · 加强 C 形卡座（弹臂2.8×6、鞍体r12、开口8.86）、走线槽、观看右侧（−X）USB/后侧（−Y）r22 四孔定位盘（4×Ø3.6 + Ø4.2 导入锥）', mesh: baseMesh },
    { key: 'shell', file: '02-device-shell.stl', label: '设备托盘 · 屏幕朝上、六处接口窗、C 卡座光轴、底部 4.4 mm 插接套环（4 个 Ø2.8 侧销孔）、观看右侧（−X）USB/后侧（−Y）耳座（Ø3.6 孔 + Ø4.2 导入锥）与四角 5 mm L 形低棱镜定位唇（v8.7 顶面 z13.1）', mesh: shellMesh },
    { key: 'rearCover', file: '04-rear-cover.stl', label: '底盖 · 4.4 mm 向上插入插合部（4 个 Ø2.8 盲销孔，深 4.0）+ 平底凹槽散热筋', mesh: coverMesh },
    { key: 'sideCap', file: '05-side-cap.stl', label: '插销式左侧盖 · Ø16.4×2.0 头 + Ø3.5×6.1 插杆（入左光轴 Ø3.6 孔，深 7.8 mm）', mesh: capMesh },
    { key: 'indexPlug', file: '06-index-plug.stl', label: '可抽拔定位销 · 小轮毂（Ø10×3 旋钮 + Ø3.4×9.2 支柱，v9.0）', mesh: plugMesh },
    { key: 'coverPin1', file: '07-cover-pin.stl', label: '侧插销 1/4 · Ø7×2.0 头 + Ø2.7×6.4 杆（左前）', mesh: pinMesh },
    { key: 'coverPin2', file: '07-cover-pin.stl', label: '侧插销 2/4 · Ø7×2.0 头 + Ø2.7×6.4 杆（右前）', mesh: pinMesh },
    { key: 'coverPin3', file: '07-cover-pin.stl', label: '侧插销 3/4 · Ø7×2.0 头 + Ø2.7×6.4 杆（左后）', mesh: pinMesh },
    { key: 'coverPin4', file: '07-cover-pin.stl', label: '侧插销 4/4 · Ø7×2.0 头 + Ø2.7×6.4 杆（右后）', mesh: pinMesh },
  ];
  fs.mkdirSync(LIBRARY_DIR, { recursive: true });
  for (const stale of ['05-lock-knob.stl', '06-washer.stl', '03-prism-holder-40mm.stl', '03-prism-holder.stl', 'Prism-Dock-216-kit-40mm.3mf', '07-hinge-pin.stl', 'Prism-Dock-216-v8.7-final-print.3mf', 'Prism-Dock-216-v8.8-final-print.3mf']) {
    const stalePath = path.join(LIBRARY_DIR, stale);
    if (fs.existsSync(stalePath)) fs.unlinkSync(stalePath);
  }
  const stlParts = kit40Meshes.filter((p) => !p.key.startsWith('coverPin') || p.key === 'coverPin1');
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

  // v8.8: exactly ONE complete 3MF on the page — the final print file.
  // (The old duplicate Prism-Dock-216-kit.3mf is removed from the library.)
  const staleKit = path.join(LIBRARY_DIR, 'Prism-Dock-216-kit.3mf');
  if (fs.existsSync(staleKit)) fs.unlinkSync(staleKit);
  const kit40File = 'Prism-Dock-216-v9.0-final-print.3mf';
  const layout40 = { ...PRINT_LAYOUT };
  fs.writeFileSync(
    path.join(LIBRARY_DIR, kit40File),
    build3MF(kit40Meshes, COLORS, 'Prism Dock v9.0 · FINAL complete print · 40 mm prism · 9 objects / 4 colours · 256×256 pre-arranged', layout40)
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
  const kit40 = makeKit(kit40File, '完整最终打印文件 · v9.0（5 结构件 + 4 只盖板侧插销 / 4 色 / 9 对象，预排盘）· 唯一整机 3MF', kit40Meshes);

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
      description: '为微雪 ESP32-S3-Touch-AMOLED-2.16 专属设计：屏幕朝上、40 mm 棱镜位于显示区正上方；74×52 mm 底座。v9.0：**取消独立棱镜笼架**，托盘顶面四角直接集成 4 个 5 mm 高 L 形低角棱镜定位唇（内口 40.8 mm，单边 0.4 mm 间隙），40 mm 棱镜直接放入托盘、底面轻贴屏幕；每边中段 28.8 mm 敞开，几乎不遮挡棱镜。托盘—底座仍为 v6.3 顶部开口 C 形卡座（光轴向下压入）；**底盖与设备外壳为插入式**——底盖 46.2 mm 插合部向上插入托盘底部 46.6 mm 开口 + 4.4 mm 套环，再用 4 支 Ø2.7×6.4 侧插销（Ø7×2.0 头）从前后两侧推入套环 Ø2.8 孔并进入底盖 Ø2.8 盲孔 3.8 mm 固定；**v8.7 俯仰机构在观看右侧（−X）、USB/后侧（−Y）**：底座 r22 四孔盘（孔角 255/241.67/228.33/215° → 15/28.33/41.67/55°）与托盘偏心耳座/调节拨杆都向后；倾角越大 USB 侧越低，棱镜顶部向 −Y（后）倒；可抽拔小轮毂定位销锁定四档；**v8.7 托盘顶面与四角低定位唇降低 1.5 mm（z14.6→13.1）**，屏幕面相对外壳上边抬高 1.5 mm；**左侧盖为插销式**：Ø16.4×2.0 头 + Ø3.5×6.1 插杆，插入托盘左光轴端面 Ø3.6 孔 7.0 mm，摩擦固定可拔；**v8.2 左右侧镂空放大**：+X 扬声器/MIC1 侧与 −X microSD/MIC2 侧的下前大窗均 18.5×20 mm（原 14×14 / 10×13），后部 MIC 窗 18.5×20 mm（v8.5）；从按键侧观看时左=扬声器、右=microSD；**v8.3 左右光轴调正**：观看左侧(+X)=空心轴+插销式侧盖，观看右侧(−X)=实心耳座+底座四孔盘（调节拨杆在右手边）；三键在观看近侧(+Y)、USB-C 在远侧(−Y)；**v8.5 后部 MIC 窗（原 9×14）放大到 18.5×20 mm**，与前面大窗同尺寸；光轴中央带 y−4.5…+4.8 与顶/底轨 1.9 mm 保留；**v8.6 插销孔加大**：底座四孔与托盘耳座孔统一 Ø3.6 通孔（原 Ø3.0/Ø3.1，对 Ø2.8 小轮毂 0.40 mm/边），孔两端加 Ø4.2×0.7 mm 导入锥；底座四孔盘扇形 99–151°→94–156° 保住端部（v8.7 又转回 −Y 204–266°）；**v8.9 小轮毂支柱 Ø3.0→Ø3.2、长 7.2→9.2 mm（+2 mm；总高 9.5→11.5）**，0.20 mm/边、穿出底座盘 2.5 mm；**v9.0 插销再粗 Ø3.2→Ø3.4（Ø3.6 孔内 0.10 mm/边），并加强底座 C 形卡座：弹臂径向 1.8→2.8 mm、宽 5→6 mm，鞍体 r11→12 mm，顶部开口 8.4→8.86 mm（Ø9 光轴仍卡入，0.07 mm/边干涉）**；全水密、免螺丝。',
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
      prism: 40,
      prismOptions: [40],
      wall: 2.4,
      clearance: 0.4,
      colors: COLORS,
      outer: { w: 74, d: 55, h: 100, innerW: 46.6, innerD: 23.4 },
      tilt: { minDeg: 15, maxDeg: 55, axis: 'horizontal', lock: 'v9.0: viewer-right (-X), USB/back side (-Y): 4 axial dia-3.6 through holes in base dial at r22 (world 255/241.67/228.33/215 deg for 15/28.33/41.67/55 deg; pitch 5.12 mm; sector 204..266 deg; both faces dia-4.2 x 0.7 mm lead-in cones), eccentric dia-3.6 ear hole at r22/270 deg on tray right (-X), -Y with dia-4.2 x 0.7 mm lead-ins at both faces; 0.10 mm/side nominal clearance for dia-3.4 x 9.2 post (v9.0; v8.9 was dia-3.2 x 9.2); length 9.2, protrudes 2.5 mm behind dial; increasing tilt drops the USB side (-Y) and leans the prism top BACK toward -Y (away from the button-side viewer) (screwless)' },
    },
    files: [kit40, ...parts].map((p) => ({
      ...p,
      url: `/enclosures/library/${LIBRARY_ID}/${p.file}`,
    })),
    readme: `/enclosures/library/${LIBRARY_ID}/README.md`,
    preview: `/enclosures/library/${LIBRARY_ID}/preview.svg`,
    hardware: ['无需螺丝 / 螺母 / 工具：托盘—底座为顶部开口 C 形卡座 + Ø9 光轴（向下压入；v9.0 弹臂 2.8×6 mm、鞍体 r12、开口 8.86 mm，每侧卡口过盈 0.07 mm，比 v8.x 的薄臂 1.8×5 / 开口 8.4 更耐用）；**底盖—设备外壳 = 插入式 + 4 支独立盖板侧插销**：底盖 46.2 mm 插合部向上插入托盘底部 46.6 mm 开口，4.4 mm 高套环包住；把 4 支 Ø2.7×6.4 插销（Ø7×2.0 头）分别从左前、右前、左后、右后（x=±15，z 托盘局部 −14.1）水平推入套环 Ø2.8 孔，再进入底盖插合部 Ø2.8 盲孔 3.8 mm（孔深 4.0 mm）；拔掉 4 支销即可向下取下底盖；**v8.7 俯仰机构 = 观看右侧（−X）、USB/后侧（−Y）r22 四孔盘 + 偏心耳座/调节拨杆**：可抽拔小轮毂定位销（v9.0：Ø3.4×9.2 支柱）穿过 Ø3.6 耳座孔插入 4×Ø3.6 底座孔锁定（15°/28.33°/41.67°/55°）；孔两端均有 Ø4.2×0.7 mm 导入锥，0.10 mm/边标称间隙（v9.0 支柱 Ø3.4×9.2；仍长 9.2mm）；倾角越大 USB/后侧越低，棱镜顶部向 −Y（后）倒、按键侧正面抬起；**v8.7 托盘顶面/四角低定位唇整体降低 1.5 mm（z13.1，唇高 5 mm → 顶 z18.1）**，屏幕面相对上边抬高 1.5 mm；**v9.0 小轮毂支柱 Ø3.4×9.2**（Ø3.6 孔内 0.10 mm/边；长 9.2 不变）；**左侧盖为插销式**：Ø16.4×2.0 头 + Ø3.5×6.1 插杆，直接插进托盘左光轴端面 Ø3.6 孔 7.0 mm（孔深 7.8 mm），头贴轴端、靠 0.05 mm/边摩擦固定，可拔；**v8.0 棱镜固定 = 托盘顶部四角一体式 L 形低定位唇**：40 mm 棱镜直接从上方放入，四角内侧面 20.4 mm（单边 0.4 mm 间隙），5 mm 高，前/后/左/右每边中段 28.8 mm 完全敞开；不要笼架，不遮挡；**v8.2 左右各两个大侧窗 18.5×20 mm（前=扬声器/microSD，后=v8.5 放大后的 MIC1/MIC2，原 9×14），尽量让扬声器/microSD/MIC 完全露出（按键侧看左=扬声器、右=microSD）；**v8.3 观看左侧(+X)=插销式侧盖、观看右侧(−X)=调节耳座/四孔盘**'],
    printLayout: {
      bed: '256 × 256 mm (Bambu Lab P3C: 256×256×260 mm)',
      arranged: true,
      transforms: PRINT_LAYOUT,
      variants: {
        '40mm': layout40,
      },
      note: '3MF 内已按 256×256 热床预排 9 个打印对象（6 件结构 + 4 支盖板销，4 色）并转好打印方向；P3C 可直接导入，再选择机型/分配 4 个打印头耗材/开启支撑并切片。',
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
  build3MF,
};
