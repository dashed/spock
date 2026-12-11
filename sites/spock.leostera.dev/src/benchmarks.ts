/**
 * /benchmarks — One unified Rubric × Engine benchmark matrix:
 * green = passed with wall time, red = OOM / error, gray = unsupported / not measured.
 */
import { esc } from './html.ts';
import { INSTALL_GUIDE_PATH } from './onboarding.ts';
import { EXAMPLES_VERSION } from './preview.ts';

const REPO = 'https://github.com/leostera/spock';

type Cell =
  | { readonly kind: 'ok'; readonly secs: number; readonly sub?: string }
  | { readonly kind: 'err'; readonly label: string }
  | { readonly kind: 'na'; readonly label?: string };

interface MatrixRow {
  readonly rubric: string;
  readonly detail: string;
  readonly scale: string;
  readonly spockM4: Cell;
  readonly spockCuda: Cell;
  readonly warpspec: Cell;
  readonly tlats: Cell;
  readonly everystate: Cell;
  readonly tlc: Cell;
  readonly quint: Cell;
}

interface MatrixGroup {
  readonly title: string;
  readonly rows: readonly MatrixRow[];
}

const ok = (secs: number, sub?: string): Cell => ({ kind: 'ok', secs, sub });
const err = (label: string): Cell => ({ kind: 'err', label });
const na = (label = '—'): Cell => ({ kind: 'na', label });

const GROUPS: readonly MatrixGroup[] = [
  {
    title: 'Multi-checker finite models (Apple M4 Pro · 12 workers)',
    rows: [
      {
        rubric: 'TwoPhase',
        detail: '9 RMs',
        scale: '10,340,352',
        spockM4: ok(0.136),
        spockCuda: na(),
        warpspec: ok(0.168),
        tlats: ok(7.867),
        everystate: ok(15.776),
        tlc: ok(49.518),
        quint: ok(107.958),
      },
      {
        rubric: 'TwoPhase',
        detail: '10 RMs',
        scale: '61,515,776',
        spockM4: ok(0.68),
        spockCuda: na(),
        warpspec: ok(0.727),
        tlats: na(),
        everystate: na(),
        tlc: na(),
        quint: na(),
      },
      {
        rubric: 'TwoPhase',
        detail: '11 RMs',
        scale: '366,993,408',
        spockM4: ok(4.06),
        spockCuda: na(),
        warpspec: ok(5.69),
        tlats: na(),
        everystate: na(),
        tlc: na(),
        quint: na(),
      },
      {
        rubric: 'TCommit',
        detail: '14 RMs',
        scale: '4,799,352',
        spockM4: ok(0.088),
        spockCuda: na(),
        warpspec: ok(0.268),
        tlats: ok(12.987),
        everystate: ok(79.57),
        tlc: ok(45.249),
        quint: ok(36.986),
      },
      {
        rubric: 'ReadersWriters',
        detail: '4 actors',
        scale: '2,192,020',
        spockM4: ok(0.214),
        spockCuda: na(),
        warpspec: ok(0.254),
        tlats: ok(1.179),
        everystate: ok(8.607),
        tlc: ok(6.33),
        quint: ok(22.973),
      },
      {
        rubric: 'EWD426 TokenRing',
        detail: '7 nodes',
        scale: '823,543',
        spockM4: ok(0.115),
        spockCuda: na(),
        warpspec: ok(3.577),
        tlats: ok(0.803),
        everystate: ok(0.426),
        tlc: ok(1.745),
        quint: ok(7.189),
      },
    ],
  },
  {
    title: 'Protocol & mega-state models (up to 562M exact states)',
    rows: [
      {
        rubric: 'Bakery',
        detail: 'two_procs',
        scale: '655,200',
        spockM4: ok(0.239),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(2.23),
        tlc: ok(5.33),
        quint: na(),
      },
      {
        rubric: 'LamportMutex',
        detail: 'three_procs',
        scale: '724,274',
        spockM4: ok(0.108),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(1.14),
        tlc: ok(4.15),
        quint: na(),
      },
      {
        rubric: 'PaxosCommit',
        detail: 'two_rms',
        scale: '1,321,761',
        spockM4: ok(0.126),
        spockCuda: ok(0.39),
        warpspec: ok(0.27),
        tlats: na(),
        everystate: ok(4.84),
        tlc: ok(21.56),
        quint: na(),
      },
      {
        rubric: 'CF1S Folklore',
        detail: 'four_procs',
        scale: '2,057,174',
        spockM4: ok(1.01),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(6.52),
        tlc: ok(30.9),
        quint: na(),
      },
      {
        rubric: 'Boulanger',
        detail: 'three_procs',
        scale: '7,866,982',
        spockM4: ok(2.328),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(29.11),
        tlc: ok(34.87),
        quint: na(),
      },
      {
        rubric: 'Slush',
        detail: 'medium',
        scale: '9,886,336',
        spockM4: ok(3.475),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(18.03),
        tlc: ok(45.02),
        quint: na(),
      },
      {
        rubric: 'DijkstraMutex',
        detail: 'four',
        scale: '33,288,512',
        spockM4: ok(0.298),
        spockCuda: na(),
        warpspec: na(),
        tlats: na(),
        everystate: ok(36.27),
        tlc: na(),
        quint: na(),
      },
      {
        rubric: 'EWD998',
        detail: 'N = 4',
        scale: '248,006,200',
        spockM4: ok(1.65),
        spockCuda: ok(1.24),
        warpspec: ok(37.745),
        tlats: na(),
        everystate: na(),
        tlc: ok(401.5),
        quint: na(),
      },
      {
        rubric: 'KeyValueStore',
        detail: 'k2v2t4',
        scale: '343,576,953',
        spockM4: ok(4.54),
        spockCuda: ok(3.21),
        warpspec: na(),
        tlats: na(),
        everystate: na(),
        tlc: na(),
        quint: na(),
      },
      {
        rubric: 'LamportMutex',
        detail: 'N = 4, C = 5',
        scale: '561,679,480',
        spockM4: ok(17.86),
        spockCuda: err('OOM (11 GB)'),
        warpspec: ok(72.329),
        tlats: na(),
        everystate: na(),
        tlc: ok(1824),
        quint: na(),
      },
    ],
  },
  {
    title: 'Unbounded inductive proofs (any N · spock prove)',
    rows: [
      {
        rubric: 'TCommit',
        detail: 'any N',
        scale: '5 VCs',
        spockM4: ok(0.02, '10 ms cached'),
        spockCuda: na('CPU'),
        warpspec: na('n/a'),
        tlats: na(),
        everystate: na('n/a'),
        tlc: na('n/a'),
        quint: na('n/a'),
      },
      {
        rubric: 'Simple',
        detail: 'any N',
        scale: '48 VCs',
        spockM4: ok(0.11, '30 ms cached'),
        spockCuda: na('CPU'),
        warpspec: na('n/a'),
        tlats: na(),
        everystate: na('n/a'),
        tlc: na('n/a'),
        quint: na('n/a'),
      },
      {
        rubric: 'LockHS',
        detail: 'any N',
        scale: '115 VCs',
        spockM4: ok(0.13, '10 ms cached'),
        spockCuda: na('CPU'),
        warpspec: na('n/a'),
        tlats: na(),
        everystate: na('n/a'),
        tlc: na('n/a'),
        quint: na('n/a'),
      },
      {
        rubric: 'CRDT',
        detail: 'any N',
        scale: '116 VCs',
        spockM4: ok(0.37, '10 ms cached'),
        spockCuda: na('CPU'),
        warpspec: na('n/a'),
        tlats: na(),
        everystate: na('n/a'),
        tlc: na('n/a'),
        quint: na('n/a'),
      },
      {
        rubric: 'Bakery',
        detail: 'any N',
        scale: '777 VCs',
        spockM4: ok(0.33, '40 ms cached'),
        spockCuda: na('CPU'),
        warpspec: na('n/a'),
        tlats: na(),
        everystate: na('n/a'),
        tlc: na('n/a'),
        quint: na('n/a'),
      },
    ],
  },
];

const fmtTime = (secs: number): string => {
  if (secs < 1) return `${Math.round(secs * 1000)} ms`;
  if (secs >= 100) return `${Math.round(secs).toLocaleString('en-US')} s`;
  return `${secs.toFixed(2)} s`;
};

function renderCell(cell: Cell, bestSecs: number | null): string {
  if (cell.kind === 'ok') {
    const isBest = bestSecs !== null && cell.secs === bestSecs;
    const sub = cell.sub ? `<span class="bm-sub">${esc(cell.sub)}</span>` : '';
    return `<td class="bm-cell bm-ok${isBest ? ' bm-best' : ''}"><span class="bm-val">${esc(fmtTime(cell.secs))}</span>${sub}</td>`;
  }
  if (cell.kind === 'err') {
    return `<td class="bm-cell bm-err"><span class="bm-val">${esc(cell.label)}</span></td>`;
  }
  return `<td class="bm-cell bm-na"><span class="bm-val">${esc(cell.label ?? '—')}</span></td>`;
}

function renderRow(row: MatrixRow): string {
  const cells = [
    row.spockM4,
    row.spockCuda,
    row.warpspec,
    row.tlats,
    row.everystate,
    row.tlc,
    row.quint,
  ];
  const okSecs = cells.flatMap((c) => (c.kind === 'ok' ? [c.secs] : []));
  const best = okSecs.length > 0 ? Math.min(...okSecs) : null;
  return `<tr>
    <th scope="row"><span class="bm-name">${esc(row.rubric)}</span><span class="bm-detail">${esc(row.detail)}</span></th>
    <td class="bm-scale">${esc(row.scale)}</td>
    ${cells.map((c) => renderCell(c, best)).join('')}
  </tr>`;
}

export function benchmarksPage(): string {
  const tbody = GROUPS.map(
    (g) => `<tr class="bm-group-row"><th colspan="9" scope="colgroup">${esc(g.title)}</th></tr>
    ${g.rows.map(renderRow).join('\n')}`,
  ).join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8f7f3">
<meta name="description" content="Rubric-by-engine benchmark matrix comparing spock (M4 Pro & RTX 2080 Ti), warpspec, tla-ts, everystate, TLC, and Quint across finite models, mega-state GPU runs, and unbounded proofs.">
<link rel="icon" href="/spock.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>Benchmarks — spock</title>
</head>
<body>
<header class="topbar">
  <div class="container topbar-inner">
    <a class="wordmark" href="/">
      <img class="mark-sm" src="/spock.svg" width="28" height="28" alt="">
      <span>spock</span>
    </a>
    <nav class="topnav" aria-label="Primary">
      <a href="/try">Playground</a>
      <a href="/book">Book</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks" aria-current="page">Benchmarks</a>
      <a class="topnav-github" href="${REPO}" aria-label="spock on GitHub" title="spock on GitHub"><img src="/github.svg" width="20" height="20" alt=""></a>
    </nav>
  </div>
</header>

<main class="subpage">
  <section class="subpage-hero" aria-labelledby="bench-title">
    <div class="container">
      <h1 id="bench-title">Benchmarks</h1>
      <p class="subpage-lede">
        End-to-end wall time across every rubric and engine. Exact-state verification with zero lossy fingerprints, reproduced from <a class="inline-link" href="${REPO}/blob/main/bench/results/2026-12-10-checkers.json"><code>bench/results/2026-12-10-checkers.json</code></a>.
      </p>
      <div class="bm-legend" aria-label="Cell legend">
        <span class="bm-pill bm-pill-ok">Passed (time)</span>
        <span class="bm-pill bm-pill-err">OOM / error</span>
        <span class="bm-pill bm-pill-na">Unsupported / not run</span>
      </div>
    </div>
  </section>

  <section class="subpage-band" aria-label="Benchmark matrix">
    <div class="container">
      <div class="table-card bm-wrap">
        <table class="bm-table">
          <thead>
            <tr>
              <th scope="col">Rubric</th>
              <th scope="col" class="bm-scale-head">States / VCs</th>
              <th scope="col" class="bm-ours-head">spock · M4 Pro</th>
              <th scope="col" class="bm-ours-head">spock · 2080 Ti</th>
              <th scope="col">warpspec</th>
              <th scope="col">tla-ts</th>
              <th scope="col">everystate</th>
              <th scope="col">TLC</th>
              <th scope="col">Quint</th>
            </tr>
          </thead>
          <tbody>
            ${tbody}
          </tbody>
        </table>
      </div>
    </div>
  </section>
</main>

<footer class="site-footer">
  <div class="container footer-inner">
    <p>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a> · v${EXAMPLES_VERSION}</p>
    <p class="footer-links">
      <a href="${REPO}">GitHub</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/book">The Little Checker</a>
      <a href="/try">Playground</a>
      <a href="${INSTALL_GUIDE_PATH}">install.md</a>
    </p>
  </div>
</footer>

<div class="live-toast" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}
