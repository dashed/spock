/**
 * /benchmarks — Full reproducible CPU, Metal/CUDA GPU, and unbounded inductive proof
 * benchmarks comparing spock against warpspec, tla-ts, everystate, TLC, and Quint.
 */
import { INSTALL_GUIDE_PATH } from './onboarding.ts';
import { EXAMPLES_VERSION } from './preview.ts';
import { compareCard, gpuTable, proveTable } from './results.ts';
import { GPU_RUN, paintTerminal } from './sessions.ts';

const REPO = 'https://github.com/leostera/spock';

export function benchmarksPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#f8f7f3">
<meta name="description" content="Exact-state CPU, Metal/CUDA GPU, and inductive proof benchmarks comparing spock against warpspec, tla-ts, everystate, TLC, and Quint.">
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
      <a class="subpage-back" href="/">← Back to spock</a>
      <h1 id="bench-title">Benchmarks</h1>
      <p class="subpage-lede">
        Exact-state checking (zero lossy fingerprints) compiled to native machine code via Cranelift JIT or Apple Metal / NVIDIA CUDA. Reproducible runs from <a class="inline-link" href="${REPO}/blob/main/bench/results/2026-12-10-checkers.json"><code>bench/results/2026-12-10-checkers.json</code></a>.
      </p>
    </div>
  </section>

  <section class="subpage-band" id="checkers" aria-labelledby="checkers-heading">
    <div class="container">
      <div class="subpage-sec-head">
        <h2 id="checkers-heading">Six-checker comparison</h2>
        <p>End-to-end wall time on Apple M4 Pro (12 workers, <code>--no-cache</code> for spock) across identical models.</p>
      </div>
      ${compareCard()}
    </div>
  </section>

  <section class="subpage-band band-tinted" id="gpu" aria-labelledby="gpu-heading">
    <div class="container">
      <div class="subpage-sec-head">
        <h2 id="gpu-heading">On the GPU</h2>
        <p><code>--gpu</code> compiles the same exact-state search to Metal on Apple Silicon or CUDA on Linux, falling back to CPU when needed.</p>
      </div>
      <pre class="run">${paintTerminal(GPU_RUN)}</pre>
      <div class="table-card">${gpuTable()}</div>
    </div>
  </section>

  <section class="subpage-band" id="proofs" aria-labelledby="proofs-heading">
    <div class="container">
      <div class="subpage-sec-head">
        <h2 id="proofs-heading">Proofs for any N</h2>
        <p>Built-in EPR prover first, then Z3 or cvc5, with every obligation cached by content.</p>
      </div>
      <div class="table-card">${proveTable()}</div>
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
