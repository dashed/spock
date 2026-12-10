/**
 * Measured benchmark numbers for spock.leostera.dev:
 * - Five-checker head-to-head runs on Apple M4 Pro (12 workers, identical exact distinct states):
 *   bench/results/2026-12-10-checkers.json (spock, spock --gpu, everystate, tla-ts, TLC, Quint).
 * - Larger corpus, Metal/CUDA GPU, and proof timings from paper/spock.tex and RFD0010.
 */
import { esc } from './html.ts';

const CHECKERS = ['TLC', 'everystate', 'spock', 'spock --gpu'] as const;

interface Compared {
  name: string;
  model: string;
  states: string;
  secs: (number | null)[];
}

const COMPARED: Compared[] = [
  { name: 'bakery', model: 'two_procs', states: '655,200', secs: [5.33, 2.23, 0.25, null] },
  { name: 'lamport_mutex', model: 'three_procs', states: '724,274', secs: [4.15, 1.14, 0.35, 0.11] },
  { name: 'paxos_commit', model: 'two_rms', states: '1,321,761', secs: [21.56, 4.84, 0.96, 0.13] },
  { name: 'cf1s_folklore', model: 'four_procs', states: '2,057,174', secs: [30.9, 6.52, 3.08, null] },
  { name: 'boulanger', model: 'three_procs', states: '7,866,982', secs: [34.87, 29.11, 4.41, null] },
  { name: 'slush', model: 'medium', states: '9,886,336', secs: [45.02, 18.03, 4.97, null] },
];

const fmtTime = (secs: number): string =>
  secs < 1 ? `${Math.round(secs * 1000)} ms` : `${secs.toFixed(2)} s`;

/** Shared nice physical axis ceiling and 4 evenly-spaced ticks (mirrors AlloyKit's HeroBenchChart). */
function buildNiceAxis(rawMax: number): { axisMax: number; ticks: number[] } {
  const target = rawMax * 1.1;
  const roughStep = target / 3;
  const pow = 10 ** Math.floor(Math.log10(Math.max(roughStep, 1e-6)));
  const candidates = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * pow);
  const step = candidates.find((c) => c >= roughStep) ?? 10 * pow;
  const count = Math.max(3, Math.ceil(target / step));
  const axisMax = step * count;
  const ticks: number[] = [];
  for (let i = 0; i <= count; i++) ticks.push(Number((i * step).toFixed(4)));
  return { axisMax, ticks };
}

function fmtTick(v: number, isLast: boolean): string {
  const num = Number.isInteger(v) ? String(v) : v.toFixed(1).replace(/\.0$/, '');
  return isLast ? `${num} s` : num;
}

interface HeroBar {
  checker: string;
  detail: string;
  secs: number;
  kind: 'spock' | 'gpu' | 'other';
}

interface HeroTab {
  id: string;
  label: string;
  title: string;
  subtitle: string;
  bars: HeroBar[];
}

const HERO_TABS: HeroTab[] = [
  {
    id: 'two-phase',
    label: 'TwoPhase',
    title: 'Two-Phase Commit (7 RMs)',
    subtitle: '296,448 exact distinct states · M4 Pro · 12 workers',
    bars: [
      { checker: 'spock', detail: 'Cranelift JIT', secs: 0.51, kind: 'spock' },
      { checker: 'everystate', detail: 'Rust parallel', secs: 1.59, kind: 'other' },
      { checker: 'tla-ts', detail: 'TypeScript', secs: 3.09, kind: 'other' },
      { checker: 'TLC', detail: 'JVM', secs: 6.61, kind: 'other' },
      { checker: 'Quint', detail: 'TLC backend', secs: 24.05, kind: 'other' },
    ],
  },
  {
    id: 'lamport',
    label: 'Lamport',
    title: 'Lamport Mutex (3 procs)',
    subtitle: '724,274 exact distinct states · M4 Pro · 12 workers',
    bars: [
      { checker: 'spock --gpu', detail: 'Metal GPU', secs: 0.11, kind: 'gpu' },
      { checker: 'spock', detail: 'Cranelift JIT', secs: 0.35, kind: 'spock' },
      { checker: 'tla-ts', detail: 'TypeScript', secs: 1.05, kind: 'other' },
      { checker: 'everystate', detail: 'Rust parallel', secs: 1.14, kind: 'other' },
      { checker: 'TLC', detail: 'JVM', secs: 4.15, kind: 'other' },
    ],
  },
  {
    id: 'ewd840',
    label: 'EWD840',
    title: 'EWD840 Ring (N = 6)',
    subtitle: '36,990 exact distinct states · M4 Pro · 12 workers',
    bars: [
      { checker: 'spock', detail: 'Cranelift JIT', secs: 0.36, kind: 'spock' },
      { checker: 'everystate', detail: 'Rust parallel', secs: 0.39, kind: 'other' },
      { checker: 'TLC', detail: 'JVM', secs: 3.86, kind: 'other' },
      { checker: 'Quint', detail: 'TLC backend', secs: 13.41, kind: 'other' },
    ],
  },
  {
    id: 'paxos',
    label: 'Paxos',
    title: 'Paxos Commit (2 RMs)',
    subtitle: '1,321,761 exact distinct states · M4 Pro · 12 workers',
    bars: [
      { checker: 'spock --gpu', detail: 'Metal GPU', secs: 0.13, kind: 'gpu' },
      { checker: 'spock', detail: 'Cranelift JIT', secs: 0.96, kind: 'spock' },
      { checker: 'everystate', detail: 'Rust parallel', secs: 4.84, kind: 'other' },
      { checker: 'TLC', detail: 'JVM', secs: 21.56, kind: 'other' },
    ],
  },
];

/** AlloyKit-style shared-scale animated benchmark chart comparing spock, everystate, tla-ts, TLC & Quint. */
export function heroBenchChart(): string {
  const tabButtons = HERO_TABS.map(
    (t, i) =>
      `<button type="button" class="hero-chart-tab" role="tab" id="hchart-tab-${t.id}" aria-controls="hchart-${t.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(t.label)}</button>`,
  ).join('\n        ');

  const panels = HERO_TABS.map((t, i) => {
    const rawMax = Math.max(...t.bars.map((b) => b.secs));
    const { axisMax, ticks } = buildNiceAxis(rawMax);
    const fastest = Math.min(...t.bars.map((b) => b.secs));
    const slowest = rawMax;

    const rows = t.bars
      .map((b) => {
        const w = Math.max(14, (b.secs / axisMax) * 1000);
        const ratio = slowest / b.secs;
        const showBadge = b.secs === fastest && ratio >= 2;
        const badge = ratio >= 10 ? `${Math.round(ratio)}×` : `${ratio.toFixed(1)}×`;
        const fillClass =
          b.kind === 'gpu'
            ? 'bench-fill is-gpu'
            : b.kind === 'spock'
              ? 'bench-fill is-spock'
              : 'bench-fill is-other';
        const rowClass = `hero-bar-row${b.kind !== 'other' ? ' is-ours' : ''}`;
        return `<div class="${rowClass}" data-bench-row data-secs="${b.secs}" data-axis-max="${axisMax}" data-max-secs="${slowest}">
            <div class="hero-bar-label">
              <strong>${esc(b.checker)}</strong>
              <span>${esc(b.detail)}</span>
            </div>
            <div class="hero-bar-track">
              <svg class="bench-bar-svg" viewBox="0 0 1000 22" preserveAspectRatio="none" aria-hidden="true">
                <rect class="bench-track-bg" x="0" y="0" width="1000" height="22" rx="4"/>
                <rect class="${fillClass}" data-bar-rect x="0" y="0" width="${w.toFixed(1)}" height="22" rx="4" data-target-w="${w.toFixed(1)}"/>
              </svg>
            </div>
            <span class="hero-bar-val">
              <span data-bar-val>${esc(fmtTime(b.secs))}</span>${showBadge ? `<em class="hero-speedup" data-bar-badge>${esc(badge)}</em>` : ''}
            </span>
          </div>`;
      })
      .join('\n          ');

    const axisTicks = ticks
      .map((tick, idx) => `<span>${esc(fmtTick(tick, idx === ticks.length - 1))}</span>`)
      .join('');

    return `<div class="hero-chart-body" role="tabpanel" id="hchart-${t.id}" aria-labelledby="hchart-tab-${t.id}"${i === 0 ? '' : ' hidden'}>
        <div class="hero-chart-head">
          <div>
            <h2>${esc(t.title)}</h2>
            <p>${esc(t.subtitle)}</p>
          </div>
          <button type="button" class="hero-replay-btn" data-bench-replay aria-label="Replay ${esc(t.title)} benchmark in real time">▶ replay</button>
        </div>
        <div class="hero-bar-list">
          ${rows}
        </div>
        <div class="hero-axis-row" aria-hidden="true">
          <span></span>
          <div class="bench-axis-ticks">${axisTicks}</div>
          <span></span>
        </div>
      </div>`;
  }).join('\n      ');

  return `<div class="hero-chart" data-hero-chart>
      <div class="hero-chart-tabs" role="tablist" aria-label="Benchmark protocol">
        ${tabButtons}
      </div>
      ${panels}
      <div class="hero-chart-foot">
        <p class="hero-chart-note">Shared wall-clock scale · shorter is better · zero state-hash collisions</p>
        <a class="hero-repro-link" href="#speed">All benchmarks ↓</a>
      </div>
    </div>`;
}

function barRow(checker: string, secs: number, slowest: number, best: boolean): string {
  const ours = checker.startsWith('spock');
  const width = Math.max(1.5, (100 * secs) / slowest);
  const cls = `bar-row${ours ? ' ours' : ''}${best ? ' best' : ''}`;
  return `<div class="${cls}">
          <span class="bar-checker">${esc(checker)}</span>
          <svg class="bar-track" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><rect class="bar-fill" width="${width.toFixed(2)}" height="10"/></svg>
          <span class="bar-time">${esc(fmtTime(secs))}</span>
        </div>`;
}

/** Every checker we have numbers for, stacked on each spec. */
export function compareCard(): string {
  const groups = COMPARED.map((r) => {
    const known = r.secs.flatMap((x, i) => (x === null ? [] : [{ checker: CHECKERS[i] ?? '', secs: x }]));
    const slowest = Math.max(...known.map((k) => k.secs));
    const best = Math.min(...known.map((k) => k.secs));
    const rows = known.map((k) => barRow(k.checker, k.secs, slowest, k.secs === best)).join('\n        ');
    return `<div class="bar-group" role="group" aria-label="${esc(r.name)}">
        <div class="bar-head"><b>${esc(r.name)}</b> <small>${esc(r.model)} · ${esc(r.states)} states</small></div>
        ${rows}
      </div>`;
  }).join('\n      ');
  return `<figure class="compare">
    <figcaption><span class="compare-title">Exact-state search</span><span class="compare-sub">Wall clock, M4 Pro · 12 workers · shorter is better</span></figcaption>
    <div class="bar-groups">
      ${groups}
    </div>
  </figure>`;
}

interface Row {
  name: string;
  detail: string;
  cells: string[];
}

function table(head: string[], us: number[], rows: Row[], label: string): string {
  const cls = (i: number): string => (us[0] === i ? ' us' : us.includes(i) ? ' us-soft' : '');
  const th = head
    .map((h, i) => (i === 0 ? `<th scope="col">${esc(h)}</th>` : `<th scope="col" class="num${cls(i)}">${esc(h)}</th>`))
    .join('');
  const body = rows
    .map(
      (r) =>
        `<tr><th scope="row">${esc(r.name)}<small>${esc(r.detail)}</small></th>${r.cells
          .map((c, i) => `<td class="num${cls(i + 1)}">${esc(c)}</td>`)
          .join('')}</tr>`,
    )
    .join('\n');
  return `<div class="scroll"><table aria-label="${esc(label)}"><thead><tr>${th}</tr></thead><tbody>${body}</tbody></table></div>`;
}

/** GPU: breadth-first search time, with the same run's end-to-end time in parentheses. */
export const gpuTable = (): string =>
  table(
    ['Model', 'Exact states', 'TLC', 'spock, M4 Pro', 'spock, RTX 2080 Ti'],
    [3, 4],
    [
      { name: 'paxos_commit', detail: 'two_rms', cells: ['1,321,761', '21.56 s', '0.049 s (0.13 s)', '0.022 s (0.39 s)'] },
      { name: 'tcommit', detail: '14 resource managers', cells: ['4,799,352', '—', '0.076 s (0.65 s)', '0.028 s (2.05 s)'] },
      { name: 'ewd998', detail: 'N = 4, safety', cells: ['248,006,200', '401.5 s', '1.326 s (2.2 s)', '0.702 s (1.24 s)'] },
      { name: 'key_value_store', detail: 'k2v2t4', cells: ['343,576,953', '—', '3.310 s (4.0 s)', '1.916 s (3.21 s)'] },
      { name: 'lamport_mutex', detail: 'N = 4', cells: ['561,679,480', '1,824 s', '13.172 s', 'OOM'] },
    ],
    'GPU breadth-first search time',
  );

/** Proofs: every obligation, cold and from the cache. */
export const proveTable = (): string =>
  table(
    ['Model', 'Obligations', 'Cold', 'Cached'],
    [2, 3],
    [
      { name: 'tcommit', detail: 'three_rms', cells: ['5', '0.00 s', '0.00 s'] },
      { name: 'lock_hs', detail: 'two_procs', cells: ['134', '0.12 s', '0.01 s'] },
      { name: 'simple', detail: 'five', cells: ['48', '0.16 s', '0.03 s'] },
      { name: 'crdt', detail: 'mc', cells: ['116', '0.36 s', '0.01 s'] },
      { name: 'bakery', detail: 'two_procs', cells: ['777', '0.49 s', '0.03 s'] },
    ],
    'spock prove time',
  );
