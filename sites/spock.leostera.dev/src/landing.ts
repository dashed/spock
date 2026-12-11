/**
 * The spock.leostera.dev landing page — focused split-hero with animated benchmark chart,
 * official ecosystem strip, and the end-to-end verification loop.
 */
import { esc } from './html.ts';
import { INSTALL_GUIDE_PATH, onboardPrompt } from './onboarding.ts';
import { EXAMPLES_VERSION } from './preview.ts';
import { heroBenchChart } from './results.ts';
import { paintTerminal, STEPS } from './sessions.ts';

const AGENTS = ['claude', 'codex', 'opencode', 'pi'];

interface EcosystemLogo {
  name: string;
  logo: string;
  mono?: boolean;
}

const WORKS_WITH: EcosystemLogo[] = [
  { name: 'Vitest', logo: 'vitest.svg' },
  { name: 'TypeScript', logo: 'typescript.svg' },
  { name: 'Rust', logo: 'rust.svg', mono: true },
  { name: 'Cloudflare', logo: 'cloudflare.svg' },
  { name: 'Go', logo: 'go.svg' },
  { name: 'pytest', logo: 'pytest.svg' },
  { name: 'Jest', logo: 'jest.svg' },
  { name: 'Ruby', logo: 'ruby.svg' },
  { name: 'Elixir', logo: 'elixir.svg' },
  { name: 'Erlang', logo: 'erlang.svg' },
  { name: 'Gleam', logo: 'gleam.svg' },
  { name: 'Kotlin', logo: 'kotlin.svg' },
  { name: 'Swift', logo: 'swift.svg' },
  { name: 'C#', logo: 'csharp.svg' },
];

function worksWithStrip(): string {
  const group = WORKS_WITH.map(
    (item) =>
      `<span class="works-with-item"><img class="works-with-logo${item.mono ? ' is-mono' : ''}" src="/logos/${item.logo}" width="20" height="20" alt="" loading="lazy"><span>${esc(item.name)}</span></span>`,
  ).join('\n          ');
  return `<section class="works-with" aria-label="Works with your toolchain">
  <div class="container works-with-inner">
    <span class="works-with-label">WORKS WITH</span>
    <div class="works-with-viewport">
      <div class="works-with-track">
        <div class="works-with-group">
          ${group}
        </div>
        <div class="works-with-group" aria-hidden="true">
          ${group}
        </div>
      </div>
    </div>
  </div>
</section>`;
}

function onboardBlock(): string {
  const marks = AGENTS.map((a) => `<img src="/logos/${a}.svg" width="20" height="20" alt="">`).join('');
  return `<div class="install-block">
      <div class="hero-actions">
        <button class="onboard-btn" type="button" data-copy="${esc(onboardPrompt)}" data-toast="Prompt copied — paste it into your agent">
          <span>Onboard your agent</span>
          <span class="marks" aria-hidden="true">${marks}</span>
        </button>
      </div>
    </div>`;
}

function verificationLoop(): string {
  const buttons = STEPS.map((s, i) => {
    const selected = i === 0;
    const num = `<span class="step-num">${String(i + 1).padStart(2, '0')}</span>`;
    return `<button type="button" class="step-btn" role="tab" id="loop-tab-${s.id}" aria-controls="loop-panel-${s.id}" aria-selected="${selected}" tabindex="${selected ? 0 : -1}">
          ${num}<span class="step-copy"><span class="step-title">${esc(s.name)}</span><span class="step-desc">${esc(s.summary)}</span></span>
        </button>`;
  }).join('\n        ');

  const panels = STEPS.map(
    (s, i) => `<figure class="term terminal" role="tabpanel" id="loop-panel-${s.id}" aria-labelledby="loop-tab-${s.id}"${i === 0 ? '' : ' hidden'}>
          <div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>specs/tcommit.spock</span></div>
          <pre tabindex="0">${paintTerminal(s.text)}</pre>
        </figure>`,
  ).join('\n        ');

  return `<div class="turn">
      <div class="step-list" role="tablist" aria-label="Verification loop" aria-orientation="vertical">
        ${buttons}
      </div>
      <div class="screen">
        ${panels}
      </div>
    </div>`;
}

export function landing(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#f6f9fa" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0a171b" media="(prefers-color-scheme: dark)">
<meta name="description" content="Spock is the formal specification and verification toolchain for agents and humans — model check on CPU or GPU, prove invariants for any N, and verify real code inside Vitest, Tear, cargo test, and Tokio Turmoil.">
<meta property="og:title" content="spock — formal verification for agents &amp; your existing toolchain">
<meta property="og:description" content="One typed .spock spec checks your design on CPU and GPU, proves invariants for any N, and holds your implementation to the spec inside Vitest, Tear, cargo test, and Tokio Turmoil.">
<meta property="og:type" content="website">
<meta property="og:url" content="https://spock.leostera.dev/">
<link rel="icon" type="image/svg+xml" href="/spock.svg">
<link rel="preload" href="/fonts/bricolage.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">
<script src="/site.js" defer></script>
<title>spock — formal verification for agents &amp; your existing toolchain</title>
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
      <a href="/benchmarks">Benchmarks</a>
      <a class="topnav-github" href="https://github.com/leostera/spock" aria-label="spock on GitHub" title="spock on GitHub"><img src="/github.svg" width="20" height="20" alt=""></a>
    </nav>
  </div>
</header>

<section class="hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <h1 id="title">Formal verification <span class="hero-accent">for agents</span> and your existing toolchain.</h1>
      <p class="hero-lede">Write one typed <code>.spock</code> spec. Exhaustively check every state on CPU or GPU, prove invariants for any <em>N</em>, and hold real code to the spec in your test runner.</p>
      ${onboardBlock()}
    </div>
    <div class="hero-chart-col">
      ${heroBenchChart()}
    </div>
  </div>
</section>

${worksWithStrip()}

<main>
  <section class="band" id="loop" aria-labelledby="loop-heading">
    <div class="container">
      <div class="band-head">
        <h2 id="loop-heading">The fastest loop from idea to correct programs</h2>
        <p>Sketch the spec, catch counterexamples in milliseconds, prove invariants for any <em>N</em>, and hold real code to the same model. New to formal specs? <a class="inline-link" href="/book">The Little Checker</a> teaches spock from zero.</p>
      </div>
      ${verificationLoop()}
    </div>
  </section>
</main>

<footer class="site-footer">
  <div class="container footer-inner">
    <p>made with &lt;3 by <a href="https://github.com/leostera">@leostera</a> at <a href="https://cloudflare.com">@cloudflare</a> · v${EXAMPLES_VERSION}</p>
    <p class="footer-links">
      <a href="https://github.com/leostera/spock">GitHub</a>
      <a href="https://crates.io/crates/spock-cli">crates.io</a>
      <a href="https://www.npmjs.com/package/spock-cli">npm</a>
      <a href="/features">Features</a>
      <a href="/research">Research</a>
      <a href="/benchmarks">Benchmarks</a>
      <a href="/book">The Little Checker</a>
      <a href="/paper.pdf">Paper</a>
      <a href="/typed-tla.pdf">Typed TLA</a>
      <a href="${INSTALL_GUIDE_PATH}">install.md</a>
    </p>
  </div>
</footer>

<div class="live-toast" role="status" aria-live="polite" hidden></div>
</body>
</html>
`;
}
