/**
 * /changelog — Release notes for Spock with stable version anchors (#v0.16, #v0.15, …).
 *
 * Adding a new release: prepend an entry to `RELEASES` (newest first). Jump pills,
 * anchor IDs, tag links, and tag-to-tag diff links are generated automatically.
 */
import { esc } from './html.ts';
import { INSTALL_GUIDE_PATH } from './onboarding.ts';
import { EXAMPLES_VERSION } from './preview.ts';

const REPO = 'https://github.com/leostera/spock';

export interface ReleaseStat {
  readonly value: string;
  readonly label: string;
  readonly note?: string;
}

export interface ReleaseLink {
  readonly label: string;
  readonly href: string;
}

export interface ReleaseSection {
  readonly title: string;
  readonly items: readonly string[];
  readonly links?: readonly ReleaseLink[];
}

export interface ReleaseEntry {
  /** Stable fragment ID, e.g. 'v0.16' -> /changelog#v0.16 */
  readonly anchor: string;
  /** Full semver string without leading 'v', e.g. '0.16.0' */
  readonly version: string;
  /** Git tag, e.g. 'v0.16.0' */
  readonly tag: string;
  /** Previous git tag for the diff link, if any */
  readonly prevTag?: string;
  /** ISO release date (YYYY-MM-DD) */
  readonly date: string;
  readonly title: string;
  readonly summary: string;
  readonly badge?: string;
  readonly stats?: readonly ReleaseStat[];
  readonly sections: readonly ReleaseSection[];
  readonly upgradeCmd?: string;
}

export const RELEASES: readonly ReleaseEntry[] = [
  {
    anchor: 'v0.16',
    version: '0.16.0',
    tag: 'v0.16.0',
    prevTag: 'v0.15.0',
    date: '2026-12-11',
    badge: 'Latest',
    title: 'Faster Metal GPU search, COI & POR by default, traits & generics, and DST adapters',
    summary:
      'v0.16.0 brings dense atomic GPU bitmaps and Metal pipeline caching, turns on formally proved Cone-of-Influence and Ample-Set Partial-Order Reduction by default, adds monomorphized generics and linear opaque traits with SROA, and ships Tokio turmoil and @anomaly/tear integrations.',
    stats: [
      { value: '136 ms', label: 'TwoPhase 9 RMs', note: '10.34M exact states · M4 Pro' },
      { value: '88 ms', label: 'TCommit 14 RMs', note: '4.80M exact states · dense bitmap' },
      { value: '115 ms', label: 'EWD426 TokenRing', note: '823k states · down from 526 ms' },
      { value: '13,407 LOC', label: 'Lean 4 proofs', note: '22 modules · 0 sorry' },
    ],
    upgradeCmd: 'curl -fsSL https://spock.leostera.dev/install.sh | sh',
    sections: [
      {
        title: 'Metal GPU & engine throughput',
        items: [
          '**Dense atomic visited bitmap (`<= 28` bits):** Exact 1-bit-per-state visited table (up to 32 MiB) on Metal with zero hashing or probing, 4-way read-before-`atomic_fetch_or` duplicate filtering, 4-byte `uint` frontiers, GPU multi-level batching, and automatic fallback to `QUOT32` (opt out with `SPOCK_GPU_NO_DENSE_BITMAP=1`). Brings **TCommit 14 RMs** (4.80M states) down to **88 ms**.',
          '**Metal binary archive cache & pipeline optimizations:** Compiled Metal compute pipelines are persisted via `MTLBinaryArchive` under `$SPOCK_CACHE_DIR/metal/` (keyed by device, macOS build, MSL source, and kernel names; opt out with `SPOCK_NO_METAL_CACHE=1`), alongside lazy pipeline caching, fused rehash zeroing, and tuned scatter thresholds. Brings **TwoPhase 9 RMs** (10.34M exact states) to **136 ms**.',
          '**Streaming `maps`/`subsets` & direct GPU seed packing:** Streams `maps` and `subsets` generation without intermediate allocations, batches `init` splitting, and packs GPU seeds directly — dropping **EWD426 TokenRing** (7 nodes, 823,543 states) from 526 ms to **134 ms** on maps streaming and **115 ms** in the full v0.16.0 M4 Pro run.',
        ],
        links: [{ label: 'View full benchmark matrix →', href: '/benchmarks' }],
      },
      {
        title: 'COI & Ample-Set POR enabled by default, proved in Lean 4',
        items: [
          '**Cone-of-Influence (COI) dead-field projection:** Backward-slices unused state fields and subfields on safety and deadlock models with static range and evaluation safety checks. Violations are replayed onto the unprojected program so counterexamples always report full concrete states and exact action labels. Also feeds into `spock prove`’s in-process EPR fast-path.',
          '**Safety & deadlock BFS Ample-Set POR:** Decomposes `next` into top-level arms with per-arm `(reads, writes, can_error)` bitmasks over flattened fields, enforcing Peled C0, static and disabled-dependent C1 (`EnableClosure`), C2, and C3-BFS — automatically falling back to full expansion on seen-set hits, cycles, errors, or bounded `--max-distinct`.',
          '**On by default, opt-out for exact parity:** Both COI and POR are enabled by default in `spock check` and `spock_engine::Options::default()`. Pass `--exact` (or `--no-coi` / `--no-por`) for unreduced 1:1 TLC state counts.',
          '**Mechanized soundness & differential verifier:** Soundness, completeness, non-vacuity witnesses, and sharpness counterexamples are mechanized in Lean 4 (`TypedTLA/COI.lean`, `TypedTLA/POR.lean` — zero `sorry`, standard axioms only) and cross-checked on every CI push by `redteam/engine/reduce_diff.py` and the 179-spec `spock_oracle` suite.',
        ],
        links: [{ label: 'Explore Lean 4 formalization →', href: '/research#lean' }],
      },
      {
        title: 'Language: generics, linear traits, module paths & SROA',
        items: [
          '**First-order monomorphized generics:** Parameterized types, structs, traits, and `impl` blocks monomorphize at compile time with zero runtime overhead.',
          '**Traits, opaque `any Trait` fields & linearity:** Declare `trait` interfaces and `impl Trait for T`, hold opaque `any Trait` handles in state, distinguish read-only `&self` borrows from linear `self`-consuming moves, and automatically check models across every implementation in scope (or pin with `type Trait = Concrete;` in `model`). An inter-procedural commit rule forbids failing `require` steps after trait effects so failure outcomes cannot be silently dropped.',
          '**Uniform `::` module paths & selective imports:** Consistent `::` path syntax across modules and items, selective imports, diamond trait unification, and arbitrary return types with destructuring `let` bindings on helper actions.',
          '**SROA subfield flattening & totality folding:** Scalar Replacement of Aggregates flattens linear opaque trait fields across CPU, GPU, and SMT (including partial updates `Self { ..self, field: v }`), while totality metadata short-circuits `enabled()` checks and folds deterministic-total post-commit branches.',
        ],
        links: [{ label: 'Read language & engine reference →', href: '/features#types' }],
      },
      {
        title: 'Deterministic simulation & strict JSON CLI',
        items: [
          '**Tokio `turmoil` integration (`spock_trace`):** Enable `features = ["turmoil"]` on `spock_trace` to run multi-seed deterministic distributed simulations (simulated TCP/UDP, network partitions, latency, randomized scheduling) and check every run’s trace and action/field coverage against a `.spock` spec, printing `SPOCK_TURMOIL_SEED=<seed>` on divergence.',
          '**`@anomaly/tear` integrations (`tear_spock` & `tear-spock`):** Shipped the `tear_spock` Rust crate (`SpockTrial` for model-based testing, `SpockProperty` for property-based testing) and `tear-spock` npm package to check and shrink Tear trials directly against `.spock` specs.',
          '**Strict `--json` streams & `--json-out FILE`:** Under `--json`, `spock` emits only valid JSON lines on stdout and stderr (no mixed plain-text diagnostics), and `check`, `prove`, and `trace` accept `--json-out FILE` to write structured reports directly to disk (#57).',
        ],
        links: [{ label: 'Trace & DST integrations →', href: '/features#engines' }],
      },
    ],
  },
  {
    anchor: 'v0.15',
    version: '0.15.0',
    tag: 'v0.15.0',
    prevTag: 'v0.14.0',
    date: '2026-12-10',
    title: 'npm wrapper fork-loop fix & complete release archives',
    summary:
      'Maintenance release fixing recursive self-invocation in the npm spock-cli wrapper and ensuring every platform archive is drafted and verified before release publication.',
    sections: [
      {
        title: 'Packaging & reliability',
        items: [
          '**Fixed `spock-cli` wrapper recursion:** The npm `spock-cli` wrapper now invokes its bundled native binary directly instead of re-reading `SPOCK_BIN`, eliminating recursive self-invocation when `SPOCK_BIN` points at `node_modules/.bin/spock`.',
          '**Path-only binary resolution in `vitest-spock`:** `vitest-spock` resolves binaries purely by path (`spockBin`, `SPOCK_BIN`, vendored `spock-cli` binary, then `PATH`) without spawning `--version` probes.',
          '**Complete GitHub release archives:** Tag-triggered releases draft and verify every platform archive before publishing, shipping all v0.14.0 CLI and language features with full binary coverage.',
        ],
      },
    ],
  },
  {
    anchor: 'v0.14',
    version: '0.14.0',
    tag: 'v0.14.0',
    prevTag: 'v0.13.0',
    date: '2026-12-09',
    title: 'LSP, formatter, Tree-sitter, unified suites, Nat, and spock generate',
    summary:
      'Major authoring and workflow release introducing `spock lsp`, `spock fmt`, Tree-sitter editor support, checked `Nat`, rooted modules, unified `spock check` suites, `spock generate`, and 10 language trace-conformance examples.',
    sections: [
      {
        title: 'Authoring & editor tooling',
        items: [
          '**Language server (`spock lsp`):** Compiler-backed diagnostics, hovers, and authoring over stdio, wired into both Neovim and VS Code.',
          '**Comment-preserving formatter (`spock fmt`):** Canonical formatting for `.spock` specs, also powering live autoformatting in the `/try` browser playground.',
          '**Tree-sitter & syntax highlighting:** Added the Tree-sitter grammar alongside Neovim (`lazy.nvim` / LazyVim) and VS Code syntax highlighting.',
        ],
      },
      {
        title: 'Language & verification',
        items: [
          '**Checked natural numbers (`Nat`):** Nonnegative integer type (including zero) where negative results are explicit errors rather than clamped or wrapped, treated as unbounded in `spock prove`.',
          '**`exists` vs `any` split & fair reachability:** Separated Boolean `exists x: T { .. }` from nondeterministic action choice `any p: Proc { .. }`, and added fair reachability checking with shortest witnesses.',
          '**Unified suites & rooted modules:** Replaced `spock test` with `spock check` (and bare `spock` defaulting to `./spec`), grading each model against `expect` with `--quiet`, `--ignore-expect`, and `spock init`. Module `use` paths resolve from one project root (`--root` or nearest `spec/` ancestor) with cycle rejection.',
          '**`spock generate` & live proof progress:** Generates model-derived test inputs covering actions, guards, and writes; `spock prove` reports typed live obligation progress.',
          '**Ten language trace integrations:** Runnable `spock trace` examples across Go, pytest, Jest, Ruby, Elixir, Erlang, Gleam, Kotlin, C#, and Swift.',
        ],
        links: [{ label: 'Agent & project setup guide →', href: INSTALL_GUIDE_PATH }],
      },
    ],
  },
  {
    anchor: 'v0.13',
    version: '0.13.0',
    tag: 'v0.13.0',
    prevTag: 'v0.12.0',
    date: '2026-12-05',
    title: 'Fixed-width machine integers, branching/past/bounded & probabilistic logics, Lean 4 proofs',
    summary:
      'Expanded Spock’s temporal logic suite beyond LTL into past time, step-bounded time, branching CTL, and qualitative MDP probability, added exact fixed-width machine integers, and mechanized Typed TLA in Lean 4.',
    sections: [
      {
        title: 'Logics, types & formalization',
        items: [
          '**Branching, past, bounded & probabilistic logics:** Added past-time LTL (`once`, `since`), non-stuttering step-bounded operators (`within(k)`), stuttering-invariant CTL (`possibly`, `always_possibly`, `inevitably`), and qualitative MDP probability (`almost_surely` over `random` choices).',
          '**Fixed-width machine integers:** Exact `u8`–`u64` and `i8`–`i64` types across checking, tracing, and proofs with checked, wrapping, and saturating arithmetic.',
          '**TypeScript trace declarations & Lean 4 core:** Added TypeScript `.d.ts` generation for model traces, worked checked chapters in *The Little Checker*, and mechanized Typed TLA’s semantics, fixed-width arithmetic, EPR decidability, and Büchi tableau in Lean 4 (12,087 LOC).',
        ],
        links: [
          { label: 'All logics & examples →', href: '/features' },
          { label: 'Companion papers →', href: '/research' },
        ],
      },
    ],
  },
];

/** Render safe inline prose (`code` and **bold**), escaping all raw HTML. */
function inline(text: string): string {
  const codes: string[] = [];
  const stashed = text.replace(/`([^`]+)`/g, (_m, inner: string) => {
    const idx = codes.length;
    codes.push(`<code>${esc(inner)}</code>`);
    return `\u0000CODE${idx}\u0000`;
  });
  const formatted = esc(stashed)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
  return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx: string) => codes[Number(idx)] ?? '');
}

function renderRelease(r: ReleaseEntry): string {
  const statsHtml = r.stats
    ? `<dl class="cl-stats" aria-label="Spock ${esc(r.version)} highlights">
        ${r.stats
          .map(
            (s) => `<div class="cl-stat">
          <dt>${esc(s.label)}</dt>
          <dd class="cl-stat-val">${esc(s.value)}</dd>
          ${s.note ? `<dd class="cl-stat-note">${esc(s.note)}</dd>` : ''}
        </div>`,
          )
          .join('\n        ')}
      </dl>`
    : '';

  const sectionsHtml = r.sections
    .map((sec) => {
      const items = sec.items.map((item) => `<li>${inline(item)}</li>`).join('\n          ');
      const links = sec.links?.length
        ? `<p class="cl-group-links">${sec.links
            .map((l) => `<a class="inline-link" href="${esc(l.href)}">${esc(l.label)}</a>`)
            .join(' · ')}</p>`
        : '';
      return `<section class="cl-group">
        <h3>${esc(sec.title)}</h3>
        <ul class="cl-items">
          ${items}
        </ul>
        ${links}
      </section>`;
    })
    .join('\n      ');

  const upgradeHtml = r.upgradeCmd
    ? `<div class="cl-upgrade">
        <span class="cl-upgrade-label">Install / upgrade</span>
        <code>${esc(r.upgradeCmd)}</code>
        <button type="button" class="paper-btn" data-copy="${esc(r.upgradeCmd)}" data-toast="Copied install command">copy</button>
      </div>`
    : '';

  const diffLink = r.prevTag
    ? `<a class="paper-btn" href="${REPO}/compare/${esc(r.prevTag)}...${esc(r.tag)}">diff</a>`
    : '';

  return `<article class="cl-release" id="${esc(r.anchor)}" aria-labelledby="release-${esc(r.anchor)}">
    <header class="cl-head">
      <div class="cl-meta">
        <span class="cl-ver">${esc(r.tag)}</span>
        ${r.badge ? `<span class="cl-badge">${esc(r.badge)}</span>` : ''}
        <time class="cl-date" datetime="${esc(r.date)}">${esc(r.date)}</time>
        <a class="cl-anchor" href="#${esc(r.anchor)}" aria-label="Permalink to ${esc(r.anchor)}">#${esc(r.anchor)}</a>
      </div>
      <div class="cl-actions">
        <a class="paper-btn paper-btn-primary" href="${REPO}/releases/tag/${esc(r.tag)}">release</a>
        <a class="paper-btn" href="${REPO}/tree/${esc(r.tag)}">tree</a>
        ${diffLink}
      </div>
    </header>
    <h2 id="release-${esc(r.anchor)}">${esc(r.title)}</h2>
    <p class="cl-summary">${inline(r.summary)}</p>
    ${statsHtml}
    <div class="cl-sections">
      ${sectionsHtml}
    </div>
    ${upgradeHtml}
  </article>`;
}

export function changelogPage(): string {
  const jumpPills = RELEASES.map(
    (r) =>
      `<a class="jump-pill" href="#${esc(r.anchor)}">${esc(r.tag)}${r.badge ? ' · latest' : ''}</a>`,
  ).join('\n        ');

  const releasesHtml = RELEASES.map(renderRelease).join('\n\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f6f9fa" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a171b" media="(prefers-color-scheme: dark)">
<meta name="description" content="Spock changelog and release notes: Metal GPU bitmaps and pipeline cache, COI and POR by default, generics and linear traits, turmoil and Tear integrations.">
<meta property="og:title" content="Changelog — spock">
<meta property="og:description" content="What shipped in Spock v0.16.0 and recent releases: Metal GPU speedups, Lean-proved COI/POR reductions, traits &amp; generics, and deterministic simulation adapters.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://spock.leostera.dev/changelog">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>Changelog — spock</title>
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
      <a href="/learn">Learn</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/changelog" aria-current="page">Changelog</a>
      <a class="topnav-github" href="${REPO}" aria-label="spock on GitHub" title="spock on GitHub"><img src="/github.svg" width="20" height="20" alt=""></a>
    </nav>
  </div>
</header>

<main class="subpage">
  <section class="subpage-hero" aria-labelledby="changelog-title">
    <div class="container subpage-narrow">
      <h1 id="changelog-title">Changelog</h1>
      <p class="subpage-lede">
        What shipped in each Spock release — engine &amp; GPU speedups, formally proved reductions, language features, and verification integrations. Full commit history lives on <a class="inline-link" href="${REPO}/releases">GitHub Releases</a>.
      </p>
      <nav class="jump-bar" aria-label="Releases">
        ${jumpPills}
      </nav>
    </div>
  </section>

  <section class="subpage-band" aria-label="Release notes">
    <div class="container subpage-narrow">
      <div class="cl-list">
        ${releasesHtml}
      </div>
    </div>
  </section>
</main>

<footer class="site-footer">
  <div class="container footer-inner">
    <p>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a> · <a href="/changelog">v${EXAMPLES_VERSION}</a></p>
    <p class="footer-links">
      <a href="${REPO}">GitHub</a>
      <a href="/learn">Learn</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/changelog">Changelog</a>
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
