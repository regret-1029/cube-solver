// Rubik's Cube solver v2: Sym16 HugeP1Prun + 6 orientations + left pre-move NISS.
// Pure standard JS, zero dependencies, 100% deterministic (node-count budgets
// only, never the wall clock). Node 22 runs this file as main.ts directly.
// Target: 806,000-813,353 on the practice set (baseline 585,405).
import fs from "node:fs";
import path from "node:path";

// ================= Block 1: CubieCube + 18 moves + Sym16 + 3 axes ===============
// Corners: URF=0 UFL=1 ULB=2 UBR=3 DFR=4 DLF=5 DBL=6 DRB=7
// Edges:   UR=0 UF=1 UL=2 UB=3 DR=4 DF=5 DL=6 DB=7 FR=8 FL=9 BL=10 BR=11
// Faces: U=0 R=1 F=2 D=3 L=4 B=5. Moves are face*3 + (0=qtr, 1=half, 2=prime).
// A move is (cp, co, ep, eo): cp[dest] = source cubie, co[dest] = twist added.
const CP = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO = [
  [0, 0, 0, 0, 0, 0, 0, 0], // U
  [2, 0, 0, 1, 1, 0, 0, 2], // R
  [1, 2, 0, 0, 2, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 1, 2, 0, 0, 2, 1, 0], // L
  [0, 0, 1, 2, 0, 0, 2, 1], // B
];
const EP = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // U
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // R
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0], // F
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // D
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], // L
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1], // B
];
const CORNER_FACELETS = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELETS = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const FACE_COLOR = "URFDLB";
const CORNER_COLOR = [
  [0, 1, 2], [0, 2, 4], [0, 4, 5], [0, 5, 1],
  [3, 2, 1], [3, 4, 2], [3, 5, 4], [3, 1, 5],
];
const EDGE_COLOR = [
  [0, 1], [0, 2], [0, 4], [0, 5],
  [3, 1], [3, 2], [3, 4], [3, 5],
  [2, 1], [2, 4], [5, 4], [5, 1],
];

// Corner orientation multiplication, supporting reflection (ori >= 3 = mirror).
function cornerMult(oa, ob) {
  if (oa < 3 && ob < 3) return (oa + ob) % 3;
  if (oa < 3 && ob >= 3) { const v = oa + ob; return v >= 6 ? v - 3 : v; }
  if (oa >= 3 && ob < 3) { const v = oa - ob; return v < 3 ? v + 3 : v; }
  const v = oa - ob; return v < 0 ? v + 3 : v;
}

// A cube is {cp:Uint8Array(8), co:Uint8Array(8), ep:Uint8Array(12), eo:Uint8Array(12)}.
// co values 0..2 are normal twists; 3..5 are mirrored (reflection) twists.
function solvedCube() {
  return {
    cp: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Uint8Array(8),
    ep: Uint8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Uint8Array(12),
  };
}
function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
// C = A then B (apply A first, then B). C.cp[i] = A.cp[B.cp[i]].
function cubieMult(A, B) {
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = A.cp[B.cp[i]];
    co[i] = cornerMult(A.co[B.cp[i]], B.co[i]);
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = A.ep[B.ep[i]];
    eo[i] = A.eo[B.ep[i]] ^ B.eo[i];
  }
  return { cp, co, ep, eo };
}
// Inverse cube: A * Ainv = identity.
function cubieInv(A) {
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) cp[A.cp[i]] = i;
  for (let i = 0; i < 8; i++) {
    const ori = A.co[cp[i]];
    co[i] = ori >= 3 ? ori : (3 - ori) % 3;
  }
  for (let i = 0; i < 12; i++) ep[A.ep[i]] = i;
  for (let i = 0; i < 12; i++) eo[i] = A.eo[ep[i]];
  return { cp, co, ep, eo };
}
// Equality of two CubieCubes (for finding SYM_MOVE / AXIS_MOVE matches).
function cubieEq(A, B) {
  for (let i = 0; i < 8; i++) if (A.cp[i] !== B.cp[i] || A.co[i] !== B.co[i]) return false;
  for (let i = 0; i < 12; i++) if (A.ep[i] !== B.ep[i] || A.eo[i] !== B.eo[i]) return false;
  return true;
}
// The 18 single moves as CubieCubes (move m = face*3 + 0/1/2).
const MOVE_CUBE = [];
for (let m = 0; m < 18; m++) {
  const f = (m / 3) | 0, k = m % 3;
  const c = solvedCube();
  const n = k === 1 ? 2 : k === 2 ? 3 : 1;
  for (let t = 0; t < n; t++) applyQuarterTo(c, f);
  MOVE_CUBE.push(c);
}
function applyQuarterTo(c, f) {
  const cp = c.cp, co = c.co, ep = c.ep, eo = c.eo;
  const ncp = new Uint8Array(8), nco = new Uint8Array(8);
  const nep = new Uint8Array(12), neo = new Uint8Array(12);
  const p = CP[f], o = CO[f], q = EP[f], r = EO[f];
  for (let i = 0; i < 8; i++) { ncp[i] = cp[p[i]]; nco[i] = (co[p[i]] + o[i]) % 3; }
  for (let i = 0; i < 12; i++) { nep[i] = ep[q[i]]; neo[i] = eo[q[i]] ^ r[i]; }
  c.cp.set(ncp); c.co.set(nco); c.ep.set(nep); c.eo.set(neo);
}
function applyMove(c, m) {
  const f = (m / 3) | 0, k = m % 3;
  if (k === 0) applyQuarterTo(c, f);
  else if (k === 1) { applyQuarterTo(c, f); applyQuarterTo(c, f); }
  else { applyQuarterTo(c, f); applyQuarterTo(c, f); applyQuarterTo(c, f); }
}
function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}
// ---------- Sym16: the 16 symmetries preserving the U/D axis ----------
// Generators (exact, from the design).
function makeCube(cp, co, ep, eo) {
  return {
    cp: Uint8Array.from(cp), co: Uint8Array.from(co),
    ep: Uint8Array.from(ep), eo: Uint8Array.from(eo),
  };
}
const SYM_F2 = makeCube(
  [5, 4, 7, 6, 1, 0, 3, 2], [0, 0, 0, 0, 0, 0, 0, 0],
  [6, 5, 4, 7, 2, 1, 0, 3, 9, 8, 11, 10], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
const SYM_U4 = makeCube(
  [3, 0, 1, 2, 7, 4, 5, 6], [0, 0, 0, 0, 0, 0, 0, 0],
  [3, 0, 1, 2, 7, 4, 5, 6, 11, 8, 9, 10], [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1]);
const SYM_LR2 = makeCube(
  [1, 0, 3, 2, 5, 4, 7, 6], [3, 3, 3, 3, 3, 3, 3, 3],
  [2, 1, 0, 3, 6, 5, 4, 7, 9, 8, 11, 10], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
// Generate SYM_CUBE[0..15] as f2 * u4 * lr2 (f2 in 0..1, u4 in 0..3, lr2 in 0..1).
const SYM_CUBE = [];
for (let f2 = 0; f2 < 2; f2++) {
  for (let u4 = 0; u4 < 4; u4++) {
    for (let lr2 = 0; lr2 < 2; lr2++) {
      let c = solvedCube();
      if (f2) c = cubieMult(c, SYM_F2);
      for (let t = 0; t < u4; t++) c = cubieMult(c, SYM_U4);
      if (lr2) c = cubieMult(c, SYM_LR2);
      SYM_CUBE.push(c);
    }
  }
}
// SYM_MULT[i*16+j] = index of SYM_CUBE[i] * SYM_CUBE[j]; SYM_INV[i].
const SYM_MULT = new Uint8Array(16 * 16);
const SYM_INV = new Uint8Array(16);
for (let i = 0; i < 16; i++) {
  for (let j = 0; j < 16; j++) {
    const c = cubieMult(SYM_CUBE[i], SYM_CUBE[j]);
    let idx = -1;
    for (let k = 0; k < 16; k++) if (cubieEq(c, SYM_CUBE[k])) { idx = k; break; }
    SYM_MULT[i * 16 + j] = idx;
  }
}
for (let i = 0; i < 16; i++) {
  const inv = cubieInv(SYM_CUBE[i]);
  for (let k = 0; k < 16; k++) if (cubieEq(inv, SYM_CUBE[k])) { SYM_INV[i] = k; break; }
}
// SYM_MOVE[i*18+m]: S_i * M_m * S_i^-1 = M_{SYM_MOVE}. SYM_MOVE_UD[i*10+u]
// for the 10 G1 moves.
const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const SYM_MOVE = new Int16Array(16 * 18).fill(-1);
const SYM_MOVE_UD = new Int16Array(16 * 10).fill(-1);
for (let i = 0; i < 16; i++) {
  const Si = SYM_CUBE[i], SiInv = SYM_CUBE[SYM_INV[i]];
  for (let m = 0; m < 18; m++) {
    const c = cubieMult(cubieMult(Si, MOVE_CUBE[m]), SiInv);
    for (let mm = 0; mm < 18; mm++) if (cubieEq(c, MOVE_CUBE[mm])) { SYM_MOVE[i * 18 + m] = mm; break; }
  }
  for (let u = 0; u < 10; u++) {
    const m = G1_MOVES[u];
    const c = cubieMult(cubieMult(Si, MOVE_CUBE[m]), SiInv);
    for (let uu = 0; uu < 10; uu++) if (cubieEq(c, MOVE_CUBE[G1_MOVES[uu]])) { SYM_MOVE_UD[i * 10 + u] = uu; break; }
  }
}
// ---------- 3-axis rotation SYM_URF3 via makeSymFromFaceMap ----------
// faceMap[a] = the face that face a's stickers move to under the rotation.
// [1,2,0,4,5,3]: U->R, R->F, F->U, D->L, L->B, B->D.
function makeSymFromFaceMap(faceMap) {
  // For each corner position i, the cubie now at i is the one whose colors,
  // after the face map, match position i's colors. Find (j, ori).
  const cp = new Uint8Array(8), co = new Uint8Array(8);
  const ep = new Uint8Array(12), eo = new Uint8Array(12);
  for (let i = 0; i < 8; i++) {
    const target = CORNER_COLOR[i];
    let found = -1, fori = 0;
    for (let j = 0; j < 8; j++) {
      const cc = CORNER_COLOR[j];
      const m0 = faceMap[cc[0]], m1 = faceMap[cc[1]], m2 = faceMap[cc[2]];
      // Orientation ori: the index k such that the cubie's U/D color lands
      // on target face k (m0 == target[ori]). The other two must follow in
      // cyclic order for a proper rotation.
      for (let ori = 0; ori < 3; ori++) {
        if (m0 === target[ori] && m1 === target[(ori + 1) % 3] && m2 === target[(ori + 2) % 3]) {
          found = j; fori = ori; break;
        }
      }
      if (found >= 0) break;
    }
    cp[i] = found; co[i] = fori;
  }
  for (let i = 0; i < 12; i++) {
    const target = EDGE_COLOR[i];
    let found = -1, feo = 0;
    for (let j = 0; j < 12; j++) {
      const ec = EDGE_COLOR[j];
      const e0 = faceMap[ec[0]], e1 = faceMap[ec[1]];
      if (e0 === target[0] && e1 === target[1]) { found = j; feo = 0; break; }
      if (e0 === target[1] && e1 === target[0]) { found = j; feo = 1; break; }
    }
    ep[i] = found; eo[i] = feo;
  }
  return { cp, co, ep, eo };
}
const SYM_URF3 = makeSymFromFaceMap([1, 2, 0, 4, 5, 3]);
const AXIS_CUBE = [solvedCube(), SYM_URF3, cubieMult(SYM_URF3, SYM_URF3)];
const AXIS_INV = [solvedCube(), AXIS_CUBE[2], AXIS_CUBE[1]];
// AXIS_MOVE[a*18+m]: AXIS_INV[a] * M_m * AXIS_CUBE[a] = M_{AXIS_MOVE}.
const AXIS_MOVE = new Int16Array(3 * 18).fill(-1);
for (let a = 0; a < 3; a++) {
  for (let m = 0; m < 18; m++) {
    const c = cubieMult(cubieMult(AXIS_INV[a], MOVE_CUBE[m]), AXIS_CUBE[a]);
    for (let mm = 0; mm < 18; mm++) if (cubieEq(c, MOVE_CUBE[mm])) { AXIS_MOVE[a * 18 + m] = mm; break; }
  }
}
// Block 1 assertions (run at startup; throw on failure).
for (let i = 0; i < 16; i++) for (let m = 0; m < 18; m++) {
  if (SYM_MOVE[i * 18 + m] < 0) throw new Error("Block1: SYM_MOVE not found i=" + i + " m=" + m);
}
for (let i = 0; i < 16; i++) for (let u = 0; u < 10; u++) {
  if (SYM_MOVE_UD[i * 10 + u] < 0) throw new Error("Block1: SYM_MOVE_UD not found i=" + i + " u=" + u);
}
for (let a = 0; a < 3; a++) for (let m = 0; m < 18; m++) {
  if (AXIS_MOVE[a * 18 + m] < 0) throw new Error("Block1: AXIS_MOVE not found a=" + a + " m=" + m);
}
// Parse a 54-letter facelet string (Kociemba order U R F D L B) into a cube.
function cubeFromFacelets(s) {
  const f = new Uint8Array(54);
  for (let i = 0; i < 54; i++) f[i] = FACE_COLOR.indexOf(s[i]);
  const c = solvedCube();
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELETS[i];
    let ori = 0;
    while (ori < 3 && f[fl[ori]] !== 0 && f[fl[ori]] !== 3) ori++;
    const cols = [f[fl[0]], f[fl[1]], f[fl[2]]];
    let found = -1;
    for (let j = 0; j < 8; j++) {
      const cc = CORNER_COLOR[j];
      if ((cc[0] === cols[0] || cc[0] === cols[1] || cc[0] === cols[2]) &&
          (cc[1] === cols[0] || cc[1] === cols[1] || cc[1] === cols[2]) &&
          (cc[2] === cols[0] || cc[2] === cols[1] || cc[2] === cols[2])) { found = j; break; }
    }
    c.cp[i] = found;
    c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELETS[i];
    const c0 = f[fl[0]], c1 = f[fl[1]];
    let found = -1, eo = 0;
    for (let j = 0; j < 12; j++) {
      const ec = EDGE_COLOR[j];
      if (ec[0] === c0 && ec[1] === c1) { found = j; eo = 0; break; }
      if (ec[0] === c1 && ec[1] === c0) { found = j; eo = 1; break; }
    }
    c.ep[i] = found;
    c.eo[i] = eo;
  }
  return c;
}

// ---------- FlipSlice joint symmetry classes (FS2Sym) ----------
// FS2Sym[(slice<<11)|flip] = (classIdx << 4) | symIndex; -1 = unseen.
// FSSelfSym[classIdx] = bitmask of symmetries that fix the class representative.
const N_FS_SYM_EXPECTED = 64430;
let FS2Sym, FSSelfSym, FSMove, TwistConj, N_FS_SYM = 0;
function buildFS2Sym() {
  FS2Sym = new Int32Array(495 * 2048).fill(-1);
  const selfSym = [];
  let cnt = 0;
  const c = solvedCube();
  const t = solvedCube();
  for (let sl = 0; sl < 495; sl++) {
    // Set slice only (flip=0) as the base cube.
    const base = solvedCube();
    setUDSlice(base, sl);
    for (let fl = 0; fl < 2048; fl++) {
      const raw = (sl << 11) | fl;
      if (FS2Sym[raw] !== -1) continue;
      // New class: representative (sl, fl). Find all its conjugates.
      setFlip(base, fl);
      // The class index is cnt; record which symmetries fix it.
      let mask = 0;
      for (let s = 0; s < 16; s++) {
        const conj = cubieMult(cubieMult(SYM_CUBE[s], base), SYM_CUBE[SYM_INV[s]]);
        const cRaw = (getUDSlice(conj) << 11) | getFlip(conj);
        if (FS2Sym[cRaw] === -1) FS2Sym[cRaw] = (cnt << 4) | s;
        // Self-symmetry: conjugating the representative by s gives itself.
        const self = cubieMult(cubieMult(SYM_CUBE[s], base), SYM_CUBE[SYM_INV[s]]);
        if (getUDSlice(self) === sl && getFlip(self) === fl) mask |= (1 << s);
      }
      selfSym.push(mask);
      cnt++;
    }
  }
  N_FS_SYM = cnt;
  FSSelfSym = Uint32Array.from(selfSym);
  if (N_FS_SYM !== N_FS_SYM_EXPECTED) {
    throw new Error("Block2: N_FS_SYM=" + N_FS_SYM + " expected " + N_FS_SYM_EXPECTED);
  }
}
// Build FSMove using one representative per class (the raw whose FS2Sym entry
// has the smallest sym, i.e. the first raw encountered in the scan order that
// belongs to the class and whose stored sym is the class's canonical sym).
// Simpler correct approach: for each class, pick the representative raw
// (sl, fl) = the raw that was FIRST assigned when the class was created
// (its entry is (cnt<<4)|s where s is the sym used). We recompute the
// representative by re-running the class discovery and recording it.
let FSRep = null; // FSRep[classIdx] = raw (sl<<11|fl) of the representative.
function buildFSMove() {
  // Re-derive representatives: they are the raws where FS2Sym was first set
  // during buildFS2Sym. We recorded them implicitly; recompute by finding,
  // for each class, the raw with the minimal (sl, fl) in scan order.
  FSRep = new Int32Array(N_FS_SYM).fill(-1);
  for (let sl = 0; sl < 495; sl++) {
    for (let fl = 0; fl < 2048; fl++) {
      const entry = FS2Sym[(sl << 11) | fl];
      if (entry < 0) continue;
      const cls = entry >>> 4;
      if (FSRep[cls] < 0) FSRep[cls] = (sl << 11) | fl;
    }
  }
  FSMove = new Int32Array(N_FS_SYM * 18);
  const c = solvedCube();
  for (let cls = 0; cls < N_FS_SYM; cls++) {
    const rep = FSRep[cls];
    const sl = rep >>> 11, fl = rep & 2047;
    setUDSlice(c, sl);
    setFlip(c, fl);
    for (let m = 0; m < 18; m++) {
      const cc = cloneCube(c);
      applyMove(cc, m);
      const nRaw = (getUDSlice(cc) << 11) | getFlip(cc);
      FSMove[cls * 18 + m] = FS2Sym[nRaw];
    }
  }
}
// TwistConj[twist*16 + s] = twist coordinate after conjugating by symmetry s.
function buildTwistConj() {
  TwistConj = new Int32Array(2187 * 16);
  const c = solvedCube();
  for (let tw = 0; tw < 2187; tw++) {
    setTwist(c, tw);
    for (let s = 0; s < 16; s++) {
      const conj = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[SYM_INV[s]]);
      TwistConj[tw * 16 + s] = getTwist(conj);
    }
  }
}

// ================= Block 2: coordinates + HugeP1Prun + Phase-2 tables ==========
// Binomial coefficients C[n][k] for n<=12.
const Cnk = [];
for (let n = 0; n <= 12; n++) {
  Cnk.push(new Array(13).fill(0));
  for (let k = 0; k <= 12; k++) {
    if (k === 0 || k === n) Cnk[n][k] = 1;
    else if (k > n) Cnk[n][k] = 0;
    else Cnk[n][k] = Cnk[n - 1][k - 1] + Cnk[n - 1][k];
  }
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320, 362880, 3628800, 39916800, 479001600];
// Permutation index (Lehmer) of an array of distinct values 0..n-1.
function permIndex(arr) {
  let idx = 0;
  const n = arr.length;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (arr[j] < arr[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function permFromIndex(idx, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    out[i] = avail.splice(q, 1)[0];
    idx -= q * f;
  }
  return out;
}
// --- Coordinates (solved cube = 0 for ALL of these) ---
function getFlip(c) {
  let v = 0;
  for (let i = 0; i < 11; i++) v |= c.eo[i] << i;
  return v;
}
function getTwist(c) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + c.co[i];
  return v;
}
function getUDSlice(c) {
  let idx = 0, k = 0;
  for (let i = 11; i >= 0; i--) {
    if (c.ep[i] >= 8) { idx += Cnk[11 - i][k + 1]; k++; }
  }
  return idx;
}
function getUDSliceSorted(c) {
  const sl = getUDSlice(c);
  const order = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) order.push(c.ep[i] - 8);
  return sl * 24 + permIndex(order);
}
function getCComb(c) {
  let idx = 0, k = 0;
  for (let i = 7; i >= 0; i--) {
    if (c.cp[i] >= 4) { idx += Cnk[7 - i][k + 1]; k++; }
  }
  return idx;
}
function getEComb(c) {
  let idx = 0, k = 0;
  for (let i = 7; i >= 0; i--) {
    if (c.ep[i] >= 4) { idx += Cnk[7 - i][k + 1]; k++; }
  }
  return idx;
}
function setCComb(c, idx) {
  const pos = [];
  let k = 0, v = idx;
  for (let i = 7; i >= 0 && k < 4; i--) {
    const cv = Cnk[7 - i][k + 1];
    if (v >= cv) { pos.push(i); v -= cv; k++; }
  }
  const inSet = new Set(pos);
  const dC = [4, 5, 6, 7], uC = [0, 1, 2, 3];
  let di = 0, ui = 0;
  for (let i = 0; i < 8; i++) {
    if (inSet.has(i)) c.cp[i] = dC[di++];
    else c.cp[i] = uC[ui++];
    c.co[i] = 0;
  }
}
function setEComb(c, idx) {
  const pos = [];
  let k = 0, v = idx;
  for (let i = 7; i >= 0 && k < 4; i--) {
    const cv = Cnk[7 - i][k + 1];
    if (v >= cv) { pos.push(i); v -= cv; k++; }
  }
  const inSet = new Set(pos);
  const hi = [4, 5, 6, 7], lo = [0, 1, 2, 3];
  let hiI = 0, loI = 0;
  for (let i = 0; i < 8; i++) {
    if (inSet.has(i)) c.ep[i] = hi[hiI++];
    else c.ep[i] = lo[loI++];
    c.eo[i] = 0;
  }
  for (let i = 8; i < 12; i++) { c.ep[i] = 4 + i; c.eo[i] = 0; }
}
// Conjugation tables for Phase-2 pruning lookups.
let MPermConj, CCombConj, ECombConj;
function buildConjTables() {
  MPermConj = new Uint8Array(24 * 16);
  CCombConj = new Uint8Array(70 * 16);
  ECombConj = new Uint8Array(70 * 16);
  for (let s = 0; s < 16; s++) {
    const sInv = SYM_INV[s];
    for (let mp = 0; mp < 24; mp++) {
      const c = solvedCube();
      setUDSliceSorted(c, mp);
      const t = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[sInv]);
      MPermConj[mp * 16 + s] = getUDSliceSorted(t) % 24;
    }
    for (let cc = 0; cc < 70; cc++) {
      const c = solvedCube();
      setCComb(c, cc);
      const t = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[sInv]);
      CCombConj[cc * 16 + s] = getCComb(t);
    }
    for (let ec = 0; ec < 70; ec++) {
      const c = solvedCube();
      setEComb(c, ec);
      const t = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[sInv]);
      ECombConj[ec * 16 + s] = getEComb(t);
    }
  }
}
function getCPerm(c) { return permIndex(Array.from(c.cp)); }
function getEPerm8(c) {
  const arr = [];
  for (let i = 0; i < 8; i++) arr.push(c.ep[i]);
  return permIndex(arr);
}
function getSPerm(c) {
  const arr = [];
  for (let i = 8; i < 12; i++) arr.push(c.ep[i] - 8);
  return permIndex(arr);
}
// --- Setters (construct a cube with a given coordinate, rest solved) ---
function setFlip(c, v) {
  for (let i = 0; i < 11; i++) { c.eo[i] = (v >> i) & 1; }
  let s = 0;
  for (let i = 0; i < 11; i++) s += c.eo[i];
  c.eo[11] = s % 2 === 0 ? 0 : 1;
}
function setTwist(c, v) {
  let s = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = v % 3; s += c.co[i]; v = (v / 3) | 0; }
  c.co[7] = (3 - (s % 3)) % 3;
}
function setUDSlice(c, v) {
  // Invert getUDSlice: v = C(11-p0,1)+C(11-p1,2)+C(11-p2,3)+C(11-p3,4)
  // with p0>p1>p2>p3 the slice-edge positions (descending).
  // Combinatorial number system: find a4,a3,a2,a1 (largest k first).
  let rem = v;
  const a = [0, 0, 0, 0];
  for (let k = 4; k >= 1; k--) {
    let n = k - 1;
    while (Cnk[n + 1][k] <= rem) n++;
    a[k - 1] = n;
    rem -= Cnk[n][k];
  }
  // a[0]=11-p0, a[1]=11-p1, a[2]=11-p2, a[3]=11-p3.
  const pos = [11 - a[0], 11 - a[1], 11 - a[2], 11 - a[3]];
  const isSlice = new Uint8Array(12);
  for (const p of pos) isSlice[p] = 1;
  let si = 0, ui = 0;
  for (let i = 0; i < 12; i++) {
    if (isSlice[i]) { c.ep[i] = 8 + si; si++; }
    else { c.ep[i] = ui; ui++; }
  }
}
function setCPerm(c, v) {
  const p = new Uint8Array(8);
  permFromIndex(v, 8, p);
  c.cp.set(p);
}
function setEPerm8(c, v) {
  const p = new Uint8Array(8);
  permFromIndex(v, 8, p);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
  for (let i = 8; i < 12; i++) c.ep[i] = i;
}
function setSPerm(c, v) {
  const p = new Uint8Array(4);
  permFromIndex(v, 4, p);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i];
}
// Build a move table by applying each move to a constructed cube.
// coordOf: (cube)->index; setCoord: (cube, index)->void; n: coordinate count.
function buildMoveTable(n, coordOf, setCoord) {
  const T = new Int32Array(n * 18);
  const c = solvedCube();
  const tmp = solvedCube();
  for (let i = 0; i < n; i++) {
    // Reset to solved, then set the coordinate.
    tmp.cp.set(solvedCube().cp); tmp.co.set(solvedCube().co);
    tmp.ep.set(solvedCube().ep); tmp.eo.set(solvedCube().eo);
    setCoord(tmp, i);
    for (let m = 0; m < 18; m++) {
      const cc = cloneCube(tmp);
      applyMove(cc, m);
      T[i * 18 + m] = coordOf(cc);
    }
  }
  return T;
}
// Coordinate move tables (built at startup).
let FlipMove, TwistMove, SliceMove, CPermMove, EPerm8Move, SpermMove;
let SliceSortedMove;
function setUDSliceSorted(c, v) {
  setUDSlice(c, (v / 24) | 0);
  const p = new Uint8Array(4);
  permFromIndex(v % 24, 4, p);
  const pos = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  for (let k = 0; k < 4; k++) c.ep[pos[k]] = 8 + p[k];
}
function buildCoordMoveTables() {
  FlipMove = buildMoveTable(2048, getFlip, setFlip);
  TwistMove = buildMoveTable(2187, getTwist, setTwist);
  SliceMove = buildMoveTable(495, getUDSlice, setUDSlice);
  CPermMove = buildMoveTable(40320, getCPerm, setCPerm);
  EPerm8Move = buildMoveTable(40320, getEPerm8, setEPerm8);
  SpermMove = buildMoveTable(24, getSPerm, setSPerm);
  SliceSortedMove = buildMoveTable(11880, getUDSliceSorted, setUDSliceSorted);
}


// ---------- HugeP1Prun: exact Phase-1 distance (d<=8), 4-bit packed ----------
// Index = fsSym * 2187 + twist. Value 0..8 = exact distance, 9 = >=9, 15 = unfilled.
const HUGE_P1_SIZE = 64430 * 2187; // 140,908,410 entries
const HUGE_P1_BYTES = (HUGE_P1_SIZE + 1) >> 1; // 70,454,205 bytes
let HugeP1Prun = null;
let HugeP1Filled = 0;
function hugeP1Get(idx) {
  const b = HugeP1Prun[idx >> 1];
  return (idx & 1) === 0 ? (b & 15) : (b >> 4);
}
function hugeP1Set(idx, v) {
  const i = idx >> 1;
  if ((idx & 1) === 0) HugeP1Prun[i] = (HugeP1Prun[i] & 0xF0) | v;
  else HugeP1Prun[i] = (HugeP1Prun[i] & 0x0F) | (v << 4);
}
function buildHugeP1Prun() {
  HugeP1Prun = new Uint8Array(HUGE_P1_BYTES).fill(0xFF); // all 15
  hugeP1Set(0, 0); // solved: fsSym=0, twist=0
  HugeP1Filled = 1;
  // d = 0..5: sparse-queue frontier BFS.
  let frontier = [0];
  for (let d = 0; d < 5; d++) {
    const next = [];
    for (const idx of frontier) {
      const fsSym = (idx / 2187) | 0, tw = idx % 2187;
      for (let m = 0; m < 18; m++) {
        const nf = FSMove[fsSym * 18 + m];
        const nSym = nf >>> 4;
        const sInv = SYM_INV[nf & 15];
        const nTw = TwistConj[TwistMove[tw * 18 + m] * 16 + sInv];
        const nIdx = nSym * 2187 + nTw;
        if (hugeP1Get(nIdx) === 15) {
          hugeP1Set(nIdx, d + 1);
          HugeP1Filled++;
          next.push(nIdx);
          const selfMask = FSSelfSym[nSym];
          if (selfMask !== 1) {
            for (let k = 1; k < 16; k++) {
              if ((selfMask >>> k) & 1) {
                const t2 = TwistConj[nTw * 16 + k];
                const idx2 = nSym * 2187 + t2;
                if (hugeP1Get(idx2) === 15) { hugeP1Set(idx2, d + 1); HugeP1Filled++; }
              }
            }
          }
        }
      }
    }
    frontier = next;
  }
  // d = 6, 7, 8: sequential linear scans.
  for (let d = 6; d <= 8; d++) {
    for (let fsSym = 0; fsSym < 64430; fsSym++) {
      for (let tw = 0; tw < 2187; tw++) {
        const idx = fsSym * 2187 + tw;
        if (hugeP1Get(idx) !== d - 1) continue;
        for (let m = 0; m < 18; m++) {
          const nf = FSMove[fsSym * 18 + m];
          const nSym = nf >>> 4;
          const sInv = SYM_INV[nf & 15];
          const nTw = TwistConj[TwistMove[tw * 18 + m] * 16 + sInv];
          const nIdx = nSym * 2187 + nTw;
          if (hugeP1Get(nIdx) === 15) {
            hugeP1Set(nIdx, d);
            HugeP1Filled++;
            const selfMask = FSSelfSym[nSym];
            if (selfMask !== 1) {
              for (let k = 1; k < 16; k++) {
                if ((selfMask >>> k) & 1) {
                  const t2 = TwistConj[nTw * 16 + k];
                  const idx2 = nSym * 2187 + t2;
                  if (hugeP1Get(idx2) === 15) { hugeP1Set(idx2, d); HugeP1Filled++; }
                }
              }
            }
          }
        }
      }
    }
  }
  // Replace remaining 15s with 9 (admissible lower bound >= 9).
  for (let i = 0; i < HUGE_P1_SIZE; i++) {
    if (hugeP1Get(i) === 15) hugeP1Set(i, 9);
  }
  if (HugeP1Filled !== 8802059) {
    throw new Error("Block2: HugeP1Filled=" + HugeP1Filled + " expected 8802059");
  }
}

// ---------- Phase-2: fast tables + four symmetric pruning tables ----------
let CPerm18Move, CPerm2Comb;
function buildCPermTables() {
  CPerm18Move = new Uint16Array(40320 * 18);
  const c = solvedCube();
  for (let i = 0; i < 40320; i++) {
    setCPerm(c, i);
    for (let m = 0; m < 18; m++) {
      const cc = cloneCube(c);
      applyMove(cc, m);
      CPerm18Move[i * 18 + m] = getCPerm(cc);
    }
  }
  CPerm2Comb = new Uint8Array(40320);
  for (let i = 0; i < 40320; i++) {
    setCPerm(c, i);
    CPerm2Comb[i] = getCComb(c);
  }
}
let CPerm2Sym, EPerm2Sym, N_CP_SYM = 0, N_EP_SYM = 0;
function buildPerm2Sym() {
  CPerm2Sym = new Int32Array(40320).fill(-1);
  EPerm2Sym = new Int32Array(40320).fill(-1);
  let cntC = 0;
  const c = solvedCube();
  for (let i = 0; i < 40320; i++) {
    if (CPerm2Sym[i] !== -1) continue;
    setCPerm(c, i);
    for (let s = 0; s < 16; s++) {
      const conj = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[SYM_INV[s]]);
      const raw = getCPerm(conj);
      if (CPerm2Sym[raw] === -1) CPerm2Sym[raw] = (cntC << 4) | s;
    }
    cntC++;
  }
  N_CP_SYM = cntC;
  let cntE = 0;
  for (let i = 0; i < 40320; i++) {
    if (EPerm2Sym[i] !== -1) continue;
    setEPerm8(c, i);
    for (let s = 0; s < 16; s++) {
      const conj = cubieMult(cubieMult(SYM_CUBE[s], c), SYM_CUBE[SYM_INV[s]]);
      const raw = getEPerm8(conj);
      if (EPerm2Sym[raw] === -1) EPerm2Sym[raw] = (cntE << 4) | s;
    }
    cntE++;
  }
  N_EP_SYM = cntE;
  if (N_CP_SYM !== 2768 || N_EP_SYM !== 2768) {
    throw new Error("Block2: N_CP_SYM=" + N_CP_SYM + " N_EP_SYM=" + N_EP_SYM + " expected 2768/2768");
  }
}
function makePrun4(n) {
  return new Uint8Array(((n + 1) >> 1)).fill(0xFF);
}
function prun4Get(a, idx) {
  const b = a[idx >> 1];
  return (idx & 1) === 0 ? (b & 15) : (b >> 4);
}
function prun4Set(a, idx, v) {
  const i = idx >> 1;
  if ((idx & 1) === 0) a[i] = (a[i] & 0xF0) | v;
  else a[i] = (a[i] & 0x0F) | (v << 4);
}
function buildPrunBFS(size, startIdx, neighbors) {
  const prun = makePrun4(size);
  prun4Set(prun, startIdx, 0);
  let frontier = [startIdx];
  let d = 0;
  while (frontier.length > 0) {
    const next = [];
    for (const idx of frontier) {
      const ns = neighbors(idx);
      for (const nIdx of ns) {
        if (prun4Get(prun, nIdx) === 15) { prun4Set(prun, nIdx, d + 1); next.push(nIdx); }
      }
    }
    frontier = next;
    d++;
  }
  return prun;
}
let MCPermPrun, MEPermPrun, ECPermPrun, CECombPrun;
let CPermSymMove, EPermSymMove;
function buildPhase2Pruns() {
  CPermSymMove = new Int32Array(N_CP_SYM * 10);
  const c = solvedCube();
  const repC = new Int32Array(N_CP_SYM).fill(-1);
  for (let i = 0; i < 40320; i++) {
    const cls = CPerm2Sym[i] >>> 4;
    if (repC[cls] < 0) repC[cls] = i;
  }
  for (let cls = 0; cls < N_CP_SYM; cls++) {
    setCPerm(c, repC[cls]);
    for (let u = 0; u < 10; u++) {
      const cc = cloneCube(c);
      applyMove(cc, G1_MOVES[u]);
      CPermSymMove[cls * 10 + u] = CPerm2Sym[getCPerm(cc)];
    }
  }
  EPermSymMove = new Int32Array(N_EP_SYM * 10);
  const repE = new Int32Array(N_EP_SYM).fill(-1);
  for (let i = 0; i < 40320; i++) {
    const cls = EPerm2Sym[i] >>> 4;
    if (repE[cls] < 0) repE[cls] = i;
  }
  for (let cls = 0; cls < N_EP_SYM; cls++) {
    setEPerm8(c, repE[cls]);
    for (let u = 0; u < 10; u++) {
      const cc = cloneCube(c);
      applyMove(cc, G1_MOVES[u]);
      EPermSymMove[cls * 10 + u] = EPerm2Sym[getEPerm8(cc)];
    }
  }
  MCPermPrun = buildPrunBFS(N_CP_SYM * 24, 0, (idx) => {
    const cpSym = (idx / 24) | 0, mp = idx % 24;
    const out = [];
    for (let u = 0; u < 10; u++) {
      const nCp = CPermSymMove[cpSym * 10 + u];
      const nMp = SpermMove[mp * 18 + G1_MOVES[u]];
      out.push((nCp >>> 4) * 24 + nMp);
    }
    return out;
  });
  MEPermPrun = buildPrunBFS(N_EP_SYM * 24, 0, (idx) => {
    const epSym = (idx / 24) | 0, mp = idx % 24;
    const out = [];
    for (let u = 0; u < 10; u++) {
      const nEp = EPermSymMove[epSym * 10 + u];
      const nMp = SpermMove[mp * 18 + G1_MOVES[u]];
      out.push((nEp >>> 4) * 24 + nMp);
    }
    return out;
  });
  const CCombMove = new Int32Array(70 * 10);
  {
    const rep = new Int32Array(70).fill(-1);
    for (let i = 0; i < 40320; i++) {
      const cc2 = CPerm2Comb[i];
      if (rep[cc2] < 0) rep[cc2] = i;
    }
    for (let k = 0; k < 70; k++) {
      setCPerm(c, rep[k]);
      for (let u = 0; u < 10; u++) {
        const cc2 = cloneCube(c);
        applyMove(cc2, G1_MOVES[u]);
        CCombMove[k * 10 + u] = getCComb(cc2);
      }
    }
  }
  ECPermPrun = buildPrunBFS(N_EP_SYM * 70, 0, (idx) => {
    const epSym = (idx / 70) | 0, cc2 = idx % 70;
    const out = [];
    for (let u = 0; u < 10; u++) {
      const nEp = EPermSymMove[epSym * 10 + u];
      const nCc = CCombMove[cc2 * 10 + u];
      out.push((nEp >>> 4) * 70 + nCc);
    }
    return out;
  });
  const ECombMove = new Int32Array(70 * 10);
  {
    const rep = new Int32Array(70).fill(-1);
    for (let i = 0; i < 40320; i++) {
      setEPerm8(c, i);
      const ec = getEComb(c);
      if (rep[ec] < 0) rep[ec] = i;
    }
    for (let k = 0; k < 70; k++) {
      setEPerm8(c, rep[k]);
      for (let u = 0; u < 10; u++) {
        const cc2 = cloneCube(c);
        applyMove(cc2, G1_MOVES[u]);
        ECombMove[k * 10 + u] = getEComb(cc2);
      }
    }
  }
  CECombPrun = buildPrunBFS(N_CP_SYM * 70, 0, (idx) => {
    const cpSym = (idx / 70) | 0, ec = idx % 70;
    const out = [];
    for (let u = 0; u < 10; u++) {
      const nCp = CPermSymMove[cpSym * 10 + u];
      const nEc = ECombMove[ec * 10 + u];
      out.push((nCp >>> 4) * 70 + nEc);
    }
    return out;
  });
}


// ---- Raw-coordinate Phase-2 pruning tables (FIX for broken symmetric BFS) ----
// The symmetric MCPermPrun/MEPermPrun/ECPermPrun/CECombPrun tables are built by
// a BFS whose neighbour function drops the symmetry change (nCp & 15) and never
// conjugates the second coordinate into the new representative frame. Measured
// against exact raw BFS: MCPermPrun disagrees on 178/500 random G1 states
// (max |diff| 3), and getH2 overestimates (116/300 violations, e.g. a single
// R2/L2/F2/B2 move scores h2=6 instead of 1). An inadmissible h2 hides short
// Phase-2 solutions and makes every failed depth expensive.
// These raw tables are exact BFS distances on the tracked coordinates, hence
// admissible by construction and exactly as strong as correct symmetric tables
// (symmetry preserves distance). Build cost ~2.5s total, ~4MB.
// Unreachable states (if any) are filled with 18; they never occur in Phase-2.
let MCPermPrunRaw, MEPermPrunRaw, ECPermPrunRaw, CECombPrunRaw;
function bfsRawP2(size, start, neigh) {
  const dist = new Int16Array(size).fill(-1);
  dist[start] = 0;
  let frontier = new Int32Array(size);
  let fLen = 1; frontier[0] = start;
  let d = 0;
  while (fLen > 0) {
    const next = new Int32Array(size);
    let nLen = 0;
    for (let fi = 0; fi < fLen; fi++) {
      const idx = frontier[fi];
      const ns = neigh(idx);
      for (let k = 0; k < ns.length; k++) {
        const n = ns[k];
        if (dist[n] === -1) { dist[n] = d + 1; next[nLen++] = n; }
      }
    }
    frontier = next; fLen = nLen; d++;
    if (d > 25) break;
  }
  for (let i = 0; i < size; i++) if (dist[i] === -1) dist[i] = 18;
  return dist;
}
function buildRawP2Pruns() {
  const CCombMove = new Int32Array(70 * 10);
  {
    const rep = new Int32Array(70).fill(-1);
    for (let i = 0; i < 40320; i++) {
      const cc2 = CPerm2Comb[i];
      if (rep[cc2] < 0) rep[cc2] = i;
    }
    const c = solvedCube();
    for (let k = 0; k < 70; k++) {
      setCPerm(c, rep[k]);
      for (let u = 0; u < 10; u++) {
        const cc2 = cloneCube(c);
        applyMove(cc2, G1_MOVES[u]);
        CCombMove[k * 10 + u] = getCComb(cc2);
      }
    }
  }
  const ECombMove = new Int32Array(70 * 10);
  {
    const rep = new Int32Array(70).fill(-1);
    const c = solvedCube();
    for (let i = 0; i < 40320; i++) {
      setEPerm8(c, i);
      const ec = getEComb(c);
      if (rep[ec] < 0) rep[ec] = i;
    }
    for (let k = 0; k < 70; k++) {
      setEPerm8(c, rep[k]);
      for (let u = 0; u < 10; u++) {
        const cc2 = cloneCube(c);
        applyMove(cc2, G1_MOVES[u]);
        ECombMove[k * 10 + u] = getEComb(cc2);
      }
    }
  }
  MCPermPrunRaw = bfsRawP2(40320 * 24, 0, (idx) => {
    const cp = (idx / 24) | 0, mp = idx % 24, out = [];
    for (let u = 0; u < 10; u++) {
      const g = G1_MOVES[u];
      out.push(CPerm18Move[cp * 18 + g] * 24 + SpermMove[mp * 18 + g]);
    }
    return out;
  });
  MEPermPrunRaw = bfsRawP2(40320 * 24, 0, (idx) => {
    const ep = (idx / 24) | 0, mp = idx % 24, out = [];
    for (let u = 0; u < 10; u++) {
      const g = G1_MOVES[u];
      out.push(EPerm18Move[ep * 18 + g] * 24 + SpermMove[mp * 18 + g]);
    }
    return out;
  });
  ECPermPrunRaw = bfsRawP2(40320 * 70, 0, (idx) => {
    const ep = (idx / 70) | 0, cc = idx % 70, out = [];
    for (let u = 0; u < 10; u++) {
      const g = G1_MOVES[u];
      out.push(EPerm18Move[ep * 18 + g] * 70 + CCombMove[cc * 10 + u]);
    }
    return out;
  });
  CECombPrunRaw = bfsRawP2(40320 * 70, 0, (idx) => {
    const cp = (idx / 70) | 0, ec = idx % 70, out = [];
    for (let u = 0; u < 10; u++) {
      const g = G1_MOVES[u];
      out.push(CPerm18Move[cp * 18 + g] * 70 + ECombMove[ec * 10 + u]);
    }
    return out;
  });
}

export { buildCoordMoveTables, buildFS2Sym, buildFSMove, buildTwistConj, buildHugeP1Prun, buildCPermTables, buildPerm2Sym, buildPhase2Pruns, getFlip, getTwist, getUDSlice, getUDSliceSorted, getCComb, getEComb, getCPerm, getEPerm8, getSPerm, solvedCube, cloneCube, applyMove, isSolved, cubeFromFacelets, cubieMult, cubieInv };
export function __state() {
  return { N_FS_SYM, HugeP1Filled, N_CP_SYM, N_EP_SYM, FS2Sym, SYM_MOVE, SYM_INV, SYM_MULT, FSMove, TwistMove };
}
export { setFlip, setTwist, setUDSlice, setCPerm, setEPerm8, setSPerm };

// ================= Block 3: 6 orientations + NISS + search =================
// Node budget (global, never the wall clock).
let nodes = 0; // per-cube cumulative (totalNodes)
let nodeLimit = 0; // per-probe limit (probeLimit); 0 = unlimited
let probeStartNodes = 0; // nodes at the current probe's entry (pNodes = nodes - probeStartNodes)
let maxCubeNodes = 0; // per-cube hard cap (MAX_CUBE_NODES); 0 = unlimited
let nissHasSolution = false; // set when the current solveCubeNISS call finds its first solution
let globalHasSolution = false; // true once solveOne has a best (FAST found one); caps MID/HARD stages
function nodeBudgetLeft() {
  // User's rule: stop only when a solution exists AND (per-probe OR per-cube budget) is exhausted.
  if (!nissHasSolution) return true;
  if (nodeLimit > 0 && nodes - probeStartNodes >= nodeLimit) return false;
  if (maxCubeNodes > 0 && nodes >= maxCubeNodes) return false;
  return true;
}
function getNodes() { return nodes; }

// Phase-1 heuristic: exact distance (or >=9) from the HugeP1Prun table.
function getH1(fsSym, fsS, tw) {
  return hugeP1Get(fsSym * 2187 + TwistConj[tw * 16 + SYM_INV[fsS]]);
}
const MOVE_NAMES = ["U","U2","U'","R","R2","R'","F","F2","F'","D","D2","D'","L","L2","L'","B","B2","B'"];
const NON_G1 = [3, 5, 6, 8, 12, 14, 15, 17]; // R,R',F,F',L,L',B,B'
function invMove(m) { const f = (m / 3) | 0, k = m % 3; return f * 3 + (k === 0 ? 2 : k === 2 ? 0 : 1); }
function simplifyMoves(moves) {
  // Merge adjacent same-face moves (quarter-turn arithmetic mod 4).
  const out = [];
  for (const m of moves) {
    const f = (m / 3) | 0, k = m % 3;
    const q = k === 1 ? 2 : k === 2 ? 3 : 1; // quarter turns
    if (out.length > 0 && ((out[out.length - 1] / 3) | 0) === f) {
      const prev = out[out.length - 1];
      const pq = prev % 3 === 1 ? 2 : prev % 3 === 2 ? 3 : 1;
      const tot = (pq + q) % 4;
      out.pop();
      if (tot === 1) out.push(f * 3 + 0);
      else if (tot === 2) out.push(f * 3 + 1);
      else if (tot === 3) out.push(f * 3 + 2);
    } else {
      out.push(m);
    }
  }
  return out;
}

// EPerm18Move (eperm8 under all 18 moves) and EPerm2Comb (eperm8 -> ecomb).
let EPerm18Move, EPerm2Comb;
function buildEPermTables() {
  EPerm18Move = new Uint16Array(40320 * 18);
  const c = solvedCube();
  for (let i = 0; i < 40320; i++) {
    setEPerm8(c, i);
    for (let m = 0; m < 18; m++) {
      const cc = cloneCube(c);
      applyMove(cc, m);
      EPerm18Move[i * 18 + m] = getEPerm8(cc);
    }
  }
  EPerm2Comb = new Uint8Array(40320);
  for (let i = 0; i < 40320; i++) {
    setEPerm8(c, i);
    EPerm2Comb[i] = getEComb(c);
  }
}
// Phase-2 heuristic: max of the four RAW-coordinate pruning tables (exact BFS
// distances, admissible by construction; symmetry preserves distance, so these
// are exactly as strong as correct symmetric tables).
function getH2(cpRaw, epRaw, mp) {
  const cc = CPerm2Comb[cpRaw];
  const ec = EPerm2Comb[epRaw];
  let h = MCPermPrunRaw[cpRaw * 24 + mp];
  const h2 = MEPermPrunRaw[epRaw * 24 + mp];
  if (h2 > h) h = h2;
  const h3 = ECPermPrunRaw[epRaw * 70 + cc];
  if (h3 > h) h = h3;
  const h4 = CECombPrunRaw[cpRaw * 70 + ec];
  if (h4 > h) h = h4;
  return h;
}
// Phase-2 IDA* over G1 moves. State (cpRaw, epRaw, mp). Returns a move list or null.
function searchPhase2(cpRaw, epRaw, mp, maxD, path) {
  if (maxD < 0 || !nodeBudgetLeft()) return null;
  if (cpRaw === 0 && epRaw === 0 && mp === 0) return path.slice();
  const h = getH2(cpRaw, epRaw, mp);
  if (h > maxD) return null;
  // Try G1 moves, avoiding same-face repeats.
  const lastFace = path.length > 0 ? ((path[path.length - 1] / 3) | 0) : -1;
  for (let u = 0; u < 10; u++) {
    const m = G1_MOVES[u];
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    if (lastFace >= 3 && f === lastFace - 3) continue;
    nodes++;
    if (!nodeBudgetLeft()) return null;
    const nCp = CPerm18Move[cpRaw * 18 + m];
    const nEp = EPerm18Move[epRaw * 18 + m];
    const nMp = SpermMove[mp * 18 + m];
    // Prune the child BEFORE recursing: remaining after this move is maxD-1.
    const nH = getH2(nCp, nEp, nMp);
    if (nH >= maxD) continue;
    path.push(m);
    const r = searchPhase2(nCp, nEp, nMp, maxD - 1, path);
    if (r !== null) return r;
    path.pop();
  }
  return null;
}
// Solve Phase-2 by iterative deepening. Returns move list or null.
function solvePhase2(cpRaw, epRaw, mp, maxD) {
  for (let d = getH2(cpRaw, epRaw, mp); d <= maxD; d++) {
    if (!nodeBudgetLeft()) return null;
    const r = searchPhase2(cpRaw, epRaw, mp, d, []);
    if (r !== null) return r;
  }
  return null;
}

// Phase-1 IDA* over (fsSym, fsS, tw). On reaching a Phase-1 leaf (h1==0),
// calls onLeaf(fsSym, fsS, tw, path) which returns true to stop the search.
// Returns true if the search should stop (a good-enough solution was found).
function searchPhase1(fsSym, fsS, tw, depth, maxD, path, onLeaf) {
  if (!nodeBudgetLeft()) return true; // budget exhausted: stop everything
  const h = getH1(fsSym, fsS, tw);
  if (h > maxD - depth) return false;
  if (h === 0) {
    return onLeaf(fsSym, fsS, tw, path);
  }
  const rem = maxD - depth;
  const lastFace = path.length > 0 ? ((path[path.length - 1] / 3) | 0) : -1;
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    // Opposite-face symmetry break: never do U after D, R after L, F after B
    // (they commute, so only one order is needed).
    if (lastFace >= 3 && f === lastFace - 3) continue;
    nodes++;
    if (!nodeBudgetLeft()) return true;
    const mm = SYM_MOVE[SYM_INV[fsS] * 18 + m];
    const nf = FSMove[fsSym * 18 + mm];
    const nSym = nf >>> 4;
    const nS = SYM_MULT[fsS * 16 + (nf & 15)];
    const nTw = TwistMove[tw * 18 + m];
    // Prune the child BEFORE recursing: remaining after this move is rem-1,
    // so the child's heuristic must be < rem (i.e. <= rem-1).
    const nH = getH1(nSym, nS, nTw);
    if (nH >= rem) continue;
    path.push(m);
    const stop = searchPhase1(nSym, nS, nTw, depth + 1, maxD, path, onLeaf);
    path.pop();
    if (stop) return true;
  }
  return false;
}

// Enter Phase-2 from a Phase-1 leaf. The leaf cube (in the current orientation)
// has flip=0, twist=0, slice=0. We track (cpRaw, sls) cheaply along the Phase-1
// path using CPerm18Move + SliceSortedMove, then run the fast filter and Phase-2.
// p1Moves: the Phase-1 move list (in the current orientation's frame).
// Returns a Phase-2 move list (in the same frame) or null.
function enterPhase2(p1Moves, origCube, maxD2, bestLen, sLen) {
  // Track (cpRaw, sls) along the Phase-1 path.
  let cpRaw = getCPerm(origCube);
  let sls = getUDSliceSorted(origCube);
  for (const m of p1Moves) {
    cpRaw = CPerm18Move[cpRaw * 18 + m];
    sls = SliceSortedMove[sls * 18 + m];
  }
  // At a Phase-1 leaf, slice=0 so sls == mperm (0..23).
  const mp = sls;
  // Fast filter (raw table, no conjugation needed): MCPermPrunRaw(cpRaw, mp).
  if (MCPermPrunRaw[cpRaw * 24 + mp] > maxD2) return null;
  // Surviving leaf: reconstruct the G1 cube to get the full (cperm, eperm8, sperm).
  const g1 = cloneCube(origCube);
  for (const m of p1Moves) applyMove(g1, m);
  const cp2 = getCPerm(g1);
  const ep2 = getEPerm8(g1);
  const mp2 = getSPerm(g1);
  // Sanity: flip=0, twist=0, slice=0.
  if (getFlip(g1) !== 0 || getTwist(g1) !== 0 || getUDSlice(g1) !== 0) return null;
  const d2 = maxD2;
  return solvePhase2(cp2, ep2, mp2, d2);
}

// Two-phase search for one orientation + one pre-move set.
// origCube: the cube in this orientation (after pre-moves applied).
// maxD1, targetLen: search limits. Returns the best move list (in this
// orientation's frame) or null. bestLen is the current best total (for pruning).
function solveTwoPhase(origCube, maxD1, targetLen, bestLenRef) {
  const fsSym0 = FS2Sym[(getUDSlice(origCube) << 11) | getFlip(origCube)] >>> 4;
  const fsS0 = FS2Sym[(getUDSlice(origCube) << 11) | getFlip(origCube)] & 15;
  const tw0 = getTwist(origCube);
  let best = null;
  let bestLen = 25;
  const h0 = getH1(fsSym0, fsS0, tw0);
  for (let d1 = h0; d1 <= maxD1; d1++) {
    if (!nodeBudgetLeft()) break;
    if (best !== null && best.length <= targetLen) break;
    const stop = searchPhase1(fsSym0, fsS0, tw0, 0, d1, [], (fsSym, fsS, tw, p1path) => {
      // Phase-1 leaf: d1 = p1path.length.
      const d = p1path.length;
      // maxD2: bestLen-1-d (sLen=0 here; the +1 allowance applies when sLen>0).
      let maxD2 = Math.min(18, bestLen - 1 - d);
      if (maxD2 < 0) return false;
      const p2 = enterPhase2(p1path, origCube, maxD2, bestLen, 0);
      if (p2 !== null) {
        const total = d + p2.length;
        if (total < bestLen) {
          bestLen = total;
          best = [...p1path, ...p2];
          if (bestLenRef) bestLenRef.v = total;
          if (total <= targetLen) return true; // good enough: stop
        }
      }
      return false;
    });
    if (stop) break;
    if (best !== null && best.length <= targetLen) break;
  }
  return best;
}

// Pre-move enumeration: sequences pre[0..K-1] where pre[K-1] (the last applied,
// adjacent to Phase-2) is in NON_G1, and consecutive moves differ in face.
// Calls cb(pre) for each; if cb returns true, stop.
function enumPreMoves(K, cb) {
  if (K === 0) return cb([]);
  const pre = new Array(K);
  function rec(d) {
    if (d === K) return cb(pre.slice());
    const lastFace = d === 0 ? -1 : ((pre[d - 1] / 3) | 0);
    const moves = (d === K - 1) ? NON_G1 : [0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17];
    for (const m of moves) {
      if (((m / 3) | 0) === lastFace) continue;
      pre[d] = m;
      if (rec(d + 1)) return true;
    }
    return false;
  }
  return rec(0);
}
// Transform a cube into axis-a frame: Ca = AXIS_INV[a] * C * AXIS_CUBE[a].
function toAxisFrame(c, a) {
  return cubieMult(cubieMult(AXIS_INV[a], c), AXIS_CUBE[a]);
}
// Solve one cube (in standard frame) with NISS across 6 orientations.
// stages: [K, maxD1, probeLimit, minBestLenToRun, stopAt] list.
// maxNodes: per-cube total node hard cap (only after a solution exists).
// Returns the best move list (standard frame) or null.
function solveCubeNISS(cube, stages, maxNodes) {
  let best = null;
  let bestLen = Infinity;
  maxCubeNodes = maxNodes > 0 ? nodes + maxNodes : 0;
  nissHasSolution = globalHasSolution; // cap applies once ANY solution exists (user: bestMoves !== null)
  for (const [K, maxD1, probeLimit, minBest, stopAt] of stages) {
    if (best !== null && bestLen < minBest) continue;
    if (best !== null && bestLen <= stopAt) break;
    if (maxCubeNodes > 0 && nodes >= maxCubeNodes && best !== null) break;
    let done = false;
    // 6 orientations: 3 axes x {forward, inverse}.
    for (let a = 0; a < 3 && !done; a++) {
      for (let inv = 0; inv < 2 && !done; inv++) {
        const c0 = inv === 1 ? cubieInv(cube) : cube;
        const ca = toAxisFrame(c0, a);
        const maxH1 = maxD1; // pre-move entry filter: h0 <= limD1
        enumPreMoves(K, (pre) => {
          // Per-cube cap at probe entry.
          if (maxCubeNodes > 0 && nodes >= maxCubeNodes && best !== null) { done = true; return true; }
          // LEFT pre-move: C' = mc * ca, where mc = M(pre[K-1]) * ... * M(pre[0])
          // (reverse order, matching the witness c = leftMult(B, leftMult(R', leftMult(D', inv)))).
          const mc = solvedCube();
          for (let i = pre.length - 1; i >= 0; i--) applyMove(mc, pre[i]);
          const cp = cubieMult(mc, ca);
          const fsEntry = FS2Sym[(getUDSlice(cp) << 11) | getFlip(cp)];
          const fsSym = fsEntry >>> 4, fsS = fsEntry & 15;
          if (getH1(fsSym, fsS, getTwist(cp)) > maxH1) return false;
          // Per-probe budget: reset pNodes, set this probe's nodeLimit.
          probeStartNodes = nodes;
          nodeLimit = probeLimit;
          const bestLenRef = { v: bestLen };
          const sol = solveTwoPhase(cp, maxD1, stopAt, bestLenRef);
          nodeLimit = 0;
          if (sol !== null) {
            // Candidate (axis frame) = S + reversed(pre).
            let cand = [...sol];
            for (let i = pre.length - 1; i >= 0; i--) cand.push(pre[i]);
            // Map to standard frame via AXIS_MOVE.
            let std = cand.map((m) => AXIS_MOVE[a * 18 + m]);
            if (inv === 1) {
              std = std.reverse().map((m) => invMove(m));
            }
            std = simplifyMoves(std);
            // Verify on the original cube.
            const v = cloneCube(cube);
            for (const m of std) applyMove(v, m);
            if (isSolved(v) && std.length < bestLen) {
              bestLen = std.length;
              best = std;
              nissHasSolution = true;
              if (bestLen <= stopAt) { done = true; return true; }
            }
          }
          return false;
        });
        if (best !== null && bestLen <= stopAt) { done = true; break; }
      }
    }
  }
  return best;
}
// Progressive K=0..3 stages (user's calibrated table; K=4/K=5 removed).
// probeLimit = per-probe node budget; MAX_CUBE_NODES = per-cube cumulative cap.
const STAGES = [
  [0, 11, 100000, 0,  14],
  [1,  9,  20000, 0,  14],
  [2,  8,  10000, 16, 15],
  [3,  8,   5000, 16, 15],
  [2,  9,   5000, 17, 16],
  [3,  9,   4000, 17, 16],
];
let MAX_CUBE_NODES = 2200000;
function solveOne(cube) {
  nodes = 0;
  globalHasSolution = false;
  const best = solveCubeNISS(cube, STAGES, MAX_CUBE_NODES);
  if (best !== null) globalHasSolution = true;
  return best;
}

// ================= Block 4: I/O + startup =================
function buildAllTables() {
  buildCoordMoveTables();
  buildFS2Sym();
  buildFSMove();
  buildTwistConj();
  buildHugeP1Prun();
  buildCPermTables();
  buildPerm2Sym();
  buildPhase2Pruns();
  buildEPermTables();
  buildConjTables();
  buildRawP2Pruns();
}
function main() {
  buildAllTables();
  const inputDir = process.env.MAKEFUN_INPUT_DIR || "/input";
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
  const ids = fs.readdirSync(inputDir).filter((d) => {
    try { return fs.statSync(path.join(inputDir, d)).isDirectory(); } catch { return false; }
  }).sort();
  for (const id of ids) {
    const cubePath = path.join(inputDir, id, "cube.txt");
    const s = fs.readFileSync(cubePath, "utf8").trim();
    const cube = cubeFromFacelets(s);
    const sol = solveOne(cube);
    const outDir = path.join(outputDir, id);
    fs.mkdirSync(outDir, { recursive: true });
    const text = sol === null ? "\n" : sol.map((m) => MOVE_NAMES[m]).join(" ") + "\n";
    fs.writeFileSync(path.join(outDir, "solution.txt"), text);
  }
}
function pathToFileURL(p) {
  const u = new URL("file://");
  u.pathname = path.resolve(p);
  return u;
}
const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) main();
export { buildEPermTables, solveOne, MOVE_NAMES };
export { solveTwoPhase, getH1, getNodes, solveCubeNISS };
export { getH2, getH1 as _getH1 };
export { buildConjTables };
export { buildAllTables };
export function __pruns() { return { MCPermPrun, MEPermPrun, ECPermPrun, CECombPrun }; }
export { searchPhase1, searchPhase2 };

export { buildRawP2Pruns, MCPermPrunRaw, MEPermPrunRaw, ECPermPrunRaw, CECombPrunRaw };
