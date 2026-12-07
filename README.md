# Rubik's Cube Solver — Sym16 Two-Phase + Left Pre-Move NISS

A deterministic Rubik's Cube solver in pure JavaScript (zero dependencies, Node 22).
It reads 10 scrambled cubes, writes a solution for each, and is graded on move count
(half-turn metric) under a 60-second wall budget for the whole set.

## Score

Official `grade-local --driver process` on the practice set:

| | Score | Time |
|---|---|---|
| This solver | **740,792 / 1,000,000** | **14.4 s / 14.3 s** (two runs) |
| House baseline (two-phase 1.0.0) | 585,405 | 1.9 s |

Per instance (moves / points): i001 19/767,313 · i002 20/592,000 · i003 20/608,163 ·
i004 16/812,500 · i005 19/767,313 · i006 15/896,889 · i007 19/712,000 ·
i008 19/698,615 · i009 20/650,000 · i010 16/903,125. Average 18.4 moves.

Determinism: the grader's L1 regrade reproduced the outputs **byte for byte**.
A 10-cube all-18-move random stress set also solves 10/10 in 2.06 s total
(worst single cube 0.27 s). Repository size 51,344 bytes, far under the 1 MiB cap.

## How it works

1. **Sym16 exact Phase-1 pruning table.** The 16-fold U/D symmetry group
   (S_F2 × S_U4 × S_LR2) jointly conjugates the (UDSlice, Flip) pair into exactly
   64,430 symmetry classes. A 4-bit packed table of 64,430 × 2,187 entries
   (70.45 MB, built at startup in ~10 s) is BFS-filled to depth 8
   (8,802,059 states); everything deeper is recorded as 9, an admissible bound.
2. **Phase-2 with four exact pruning tables.** Corner/edge permutation and
   combination coordinates are pruned by four tables built by exact BFS on the
   raw coordinates (admissible by construction), plus a cheap
   (corner-permutation, middle-slice) pre-filter that rejects 99.85% of invalid
   Phase-1 leaves before any Phase-2 search starts.
3. **Six orientations + left pre-move NISS.** Each cube is tried in 3 axes ×
   {forward, inverse}. A left pre-move sequence `M` (K = 0..3) is applied as
   `C' = M · C`; if two-phase solves `C'` with `S`, then `S` followed by `M`
   (reversed) solves `C`. The last pre-move is restricted to the 8 non-G1 moves
   (R, R', F, F', L, L', B, B'), and same-face / reverse-opposite-face moves are
   excluded. This is what recovers optima whose G1 block sits in the middle of
   the solution (e.g. i006's 15-move optimum).
4. **Progressive stages + node-count budgets only.** Six K = 0..3 stages run in
   order, `d ≤ 8` first so the cheap, high-yield probes run before the deeper
   ones. Each probe gets its own node budget; a per-cube hard cap
   (`MAX_CUBE_NODES = 2,200,000`) stops the search once a solution exists. The
   program never reads the wall clock, so two runs are byte-identical.

## Usage

```sh
node main.ts
```

It scans `$MAKEFUN_INPUT_DIR` (default `/input`) for `<id>/cube.txt`
(54-letter facelet strings), and writes `$MAKEFUN_OUTPUT_DIR/<id>/solution.txt`
(space-separated moves + newline; a solved cube writes just a newline).
No network, no dependencies, no file reads besides the inputs.

## Files

- `main.ts` — the whole solver (pure JS, ESM, Node 22 type-stripping compatible).
- `README.md` — this file.
