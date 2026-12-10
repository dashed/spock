/**
 * The spock.leostera.dev landing page — editorial split-hero + split code stage layout
 * positioning spock as the formal specification and verification toolchain for agents that
 * integrates end-to-end with your existing test & simulation stack.
 */
import { esc } from './html.ts';
import { INSTALL_GUIDE_PATH, onboardPrompt } from './onboarding.ts';
import { EXAMPLES_CATALOGUE, EXAMPLES_VERSION, FEATURE_EXAMPLES, exampleSource } from './preview.ts';
import { compareCard, gpuTable, heroBenchChart, proveTable } from './results.ts';
import { GPU_RUN, paintCode, paintTerminal, STEPS } from './sessions.ts';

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

const STOCK_LEDGER_SPEC = `// spec/stock_ledger.spock
const STOCK: Int;

struct State { free: Int, held: Int }

impl State {
    action init() -> State { State { free: STOCK, held: 0 } }

    action reserve(self) -> State {
        require self.free > 0;
        State { free: self.free - 1, held: self.held + 1 }
    }

    action cancel(self) -> State {
        require self.held > 0;
        State { free: self.free + 1, held: self.held - 1 }
    }

    action next(self) -> State {
        any { self.reserve(), self.cancel() }
    }

    fn conservation(self) -> Bool {
        self.free + self.held == STOCK
    }
}

model conserved {
    const STOCK = 2;
    init = State::init;
    next = State::next;
    invariants = [State::conservation];
    inductive = [State::conservation];
    deadlock = false;
}`;

interface IntegrationTab {
  id: string;
  label: string;
  pkg: string;
  file: string;
  tag: string;
  summary: string;
  install: string;
  specFile: string;
  specCode: string;
  code: string;
}

const INTEGRATIONS: IntegrationTab[] = [
  {
    id: 'vitest',
    label: 'Vitest',
    pkg: 'vitest-spock',
    file: 'warehouse.test.ts',
    tag: 'Node & Workers',
    summary: 'Drop-in Vitest matcher and Durable Objects trace bridge with coverage gates.',
    install: 'npm install -D vitest-spock spock-cli',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `import { expect, test } from "vitest";
import { createTrace } from "vitest-spock";
import { Warehouse } from "./warehouse";

test("warehouse follows the spec", async () => {
  const app = new Warehouse(2);
  const trace = createTrace({ free: app.free, held: app.held });

  app.reserve();
  trace.step("reserve", [], { free: app.free, held: app.held });

  app.cancel();
  trace.step("cancel", [], { free: app.free, held: app.held });

  await expect(trace).toConformTo("spec/stock_ledger.spock", {
    model: "conserved",
    requireAllActions: true,
    requireAllFields: true,
  });
});`,
  },
  {
    id: 'tear-ts',
    label: 'Tear (TS)',
    pkg: 'tear-spock',
    file: 'warehouse.tear.ts',
    tag: 'MBT & PBT Shrinking',
    summary: 'Wrap any @anomaly/tear test — divergences shrink to a tpbt1_ replay token.',
    install: 'npm install -D tear-spock spock-cli @anomaly/tear',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `import { choice, host, test } from "@anomaly/tear/mbt";
import { withSpock } from "tear-spock";
import { Warehouse } from "./warehouse";

const ledger = host({
  open: () => new Warehouse(2),
  act: (app, op: "reserve" | "cancel") => app[op](),
  observe: (app) => ({ free: app.free, held: app.held }),
});

export default withSpock(
  test({
    id: "stock-ledger",
    maxSteps: 12,
    hosts: { ledger },
    choices: (w) => [
      ...(w.snapshots.ledger.free > 0 ? [choice("reserve" as const)] : []),
      ...(w.snapshots.ledger.held > 0 ? [choice("cancel" as const)] : []),
    ],
    act: (w, op) => { w.hosts.ledger.send(op); },
  }),
  {
    spec: "./spec/stock_ledger.spock",
    model: "conserved",
    observe: (w) => w.snapshots.ledger,
    action: (op) => op,
  },
);`,
  },
  {
    id: 'rust-cargo',
    label: 'cargo test',
    pkg: 'spock_trace',
    file: 'tests/warehouse.rs',
    tag: 'tracing · log · OTLP',
    summary: 'Capture existing tracing or log events in cargo test — zero prod dependency.',
    install: 'cargo add --dev spock_trace --features tracing',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `use spock_trace::{Coverage, Spec};

const LEDGER: Spec<'static> =
    Spec::new("spec/stock_ledger.spock", Some("conserved"));

#[test]
fn warehouse_follows_spec() {
    let run = spock_trace::tracing::capture();
    let mut app = Warehouse::new(2);

    // Production code emits plain tracing::info!(target: "spock", ...)
    app.reserve();
    app.cancel();

    let matched = LEDGER.assert_conforms(&run);
    matched.assert_coverage(
        &Coverage::new()
            .require_all_actions()
            .require_all_fields(),
    );
}`,
  },
  {
    id: 'turmoil',
    label: 'Turmoil',
    pkg: 'spock_trace::turmoil',
    file: 'tests/distributed_sim.rs',
    tag: 'Deterministic Sim',
    summary: 'Sweep Tokio Turmoil seeds under partitions and replay with SPOCK_TURMOIL_SEED.',
    install: 'cargo add --dev spock_trace --features turmoil',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `use std::time::Duration;
use spock_trace::{Coverage, Spec};

const LEDGER: Spec<'static> =
    Spec::new("spec/stock_ledger.spock", Some("conserved"));

#[test]
fn cluster_conforms_across_partitions() {
    LEDGER
        .turmoil()
        .seeds(0..20)
        .configure(|b| {
            b.max_message_latency(Duration::from_millis(15));
            b.fail_rate(0.05);
        })
        .coverage(Coverage::new().require_all_actions().require_all_fields())
        .assert_conforms(|sim, trace| {
            wire_warehouse_cluster(sim, trace)?;
            Ok(())
        });
}`,
  },
  {
    id: 'tear-rust',
    label: 'Tear (Rust)',
    pkg: 'tear_spock',
    file: 'tests/tear_trial.rs',
    tag: 'SpockTrial & PBT',
    summary: 'Per-trial MBT & PBT conformance in Rust with Tear FailureWire shrinking.',
    install: 'cargo add --dev tear_spock',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `use serde_json::json;
use tear_spock::{Coverage, Spec, SpockTrial};

const LEDGER: Spec<'static> =
    Spec::new("spec/stock_ledger.spock", Some("conserved"));

#[test]
fn tear_trial_checks_every_quiet_step() {
    let mut trial = SpockTrial::new(LEDGER)
        .coverage(Coverage::new().require_all_actions().require_all_fields());

    trial.check_step(0, json!({ "free": 2, "held": 0 })).unwrap();

    trial.record_action(1, "reserve", ()).unwrap();
    trial.check_step(1, json!({ "free": 1, "held": 1 })).unwrap();

    trial.record_action(2, "cancel", ()).unwrap();
    trial.check_step(2, json!({ "free": 2, "held": 0 })).unwrap();
}`,
  },
  {
    id: 'cli-json',
    label: 'Any Language',
    pkg: 'spock trace --json',
    file: 'trace_runner.sh',
    tag: '10+ languages',
    summary: 'Strict JSON-lines on stdout and stderr — safe for Go, Python, BEAM, Swift, and more.',
    install: 'spock trace spec/stock_ledger.spock - --model conserved --json',
    specFile: 'spec/stock_ledger.spock',
    specCode: STOCK_LEDGER_SPEC,
    code: `# Pipe observed NDJSON post-states from any test runner
cat <<'EOF' | spock trace spec/stock_ledger.spock - --model conserved --json
{"state":{"free":2,"held":0}}
{"action":"reserve","args":[],"state":{"free":1,"held":1}}
{"action":"cancel","args":[],"state":{"free":2,"held":0}}
EOF

# Exit codes:
#   0   matches (with optional action & field coverage gates)
#   12  invariant violated on the observed trace
#   14  diverges from every allowed behavior (exact line & nearest step)
#   16  coverage gate missed
#   150 spec or trace error (JSON lines on stdout & stderr)`,
  },
];

interface Tab {
  id: string;
  name: string;
  summary: string;
}

function steps(prefix: string, label: string, items: Tab[], numbered: boolean): string {
  const buttons = items
    .map(
      (t, i) =>
        `<button type="button" role="tab" id="${prefix}-tab-${t.id}" aria-controls="${prefix}-${t.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${numbered ? `<span class="n">${i + 1}</span>` : ''}<span><b>${esc(t.name)}</b> ${esc(t.summary)}</span></button>`,
    )
    .join('\n        ');
  return `<div class="steps" role="tablist" aria-orientation="vertical" aria-label="${esc(label)}">
        ${buttons}
      </div>`;
}

function panel(prefix: string, id: string, look: 'terminal' | 'editor', title: string, html: string, first: boolean): string {
  return `<figure class="panel ${look}" role="tabpanel" id="${prefix}-${id}" aria-labelledby="${prefix}-tab-${id}"${first ? '' : ' hidden'}>
          <div class="chrome" aria-hidden="true"><i></i><i></i><i></i><span>${esc(title)}</span></div>
          <pre tabindex="0">${html}</pre>
        </figure>`;
}

function walkthrough(): string {
  const panels = STEPS.map((s, i) => panel('loop', s.id, 'terminal', 'specs/tcommit.spock', paintTerminal(s.text), i === 0)).join('\n        ');
  return `<div class="turn">
      ${steps('loop', 'Walkthrough steps', STEPS, true)}
      <div class="screen">
        ${panels}
      </div>
    </div>`;
}

/** Join line spans with empty string so <pre> renders single-spaced lines (never double-spaced). */
function paintNumberedCode(source: string): string {
  return paintCode(source)
    .split('\n')
    .map(
      (line, i) =>
        `<span class="code-line"><span class="code-ln" aria-hidden="true">${i + 1}</span><span class="code-txt">${line || ' '}</span></span>`,
    )
    .join('');
}

function integrationsStage(): string {
  const tabs = INTEGRATIONS.map(
    (t, i) =>
      `<button type="button" class="stage-tab" role="tab" id="int-tab-${t.id}" aria-controls="int-panel-${t.id}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(t.label)}</button>`,
  ).join('\n          ');

  const panels = INTEGRATIONS.map(
    (t, i) => `<div class="code-split mobile-show-right" role="tabpanel" id="int-panel-${t.id}" aria-labelledby="int-tab-${t.id}"${i === 0 ? '' : ' hidden'}>
        <div class="code-pane code-pane-source">
          <div class="code-pane-head">
            <div class="code-pane-meta">
              <span class="code-pane-file">${esc(t.specFile)}</span>
              <span class="code-pane-tag tag-source">Spec</span>
            </div>
            <button type="button" class="code-copy-btn" data-copy="${esc(t.specCode)}" data-toast="Spec copied">Copy</button>
          </div>
          <div class="code-scroll" tabindex="0"><pre>${paintNumberedCode(t.specCode)}</pre></div>
        </div>
        <div class="code-pane code-pane-compiled">
          <div class="code-pane-head">
            <div class="code-pane-meta">
              <span class="code-pane-file">${esc(t.file)}</span>
              <span class="code-pane-tag tag-compiled">${esc(t.pkg)} · ${esc(t.tag)}</span>
            </div>
            <button type="button" class="code-copy-btn" data-copy="${esc(t.code)}" data-toast="${esc(t.label)} example copied">Copy</button>
          </div>
          <div class="code-scroll" tabindex="0"><pre>${paintNumberedCode(t.code)}</pre></div>
        </div>
        <div class="code-stage-foot">
          <span>${esc(t.summary)}</span>
          <button type="button" class="stage-install-chip" data-copy="${esc(t.install)}" data-toast="Install command copied"><code>$ ${esc(t.install)}</code></button>
        </div>
      </div>`,
  ).join('\n      ');

  return `<div class="code-stage" data-code-stage>
      <div class="code-stage-bar">
        <div class="stage-tabs" role="tablist" aria-label="Ecosystem integrations">
          ${tabs}
        </div>
        <div class="mobile-side-switch" role="group" aria-label="Code pane">
          <button type="button" data-side="left" aria-pressed="false">Spec</button>
          <button type="button" data-side="right" aria-pressed="true">Test</button>
        </div>
      </div>
      ${panels}
    </div>`;
}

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

function featureExamples(): string {
  const examples = FEATURE_EXAMPLES.map(
    ({ topic, question, file, chapter, chapterTitle }) => `
      <li class="example-card">
        <h3>${esc(topic)}</h3>
        <p>${esc(question)}</p>
        <p class="example-links"><a href="${exampleSource(file)}"><code>${esc(file)}</code></a>
          <span aria-hidden="true"> · </span><a href="${chapter}">${esc(chapterTitle)}</a></p>
      </li>`,
  ).join('');
  return `
  <section class="band" aria-labelledby="examples">
    <div class="container">
      <div class="band-head">
        <h2 id="examples">Five questions to ask of a model</h2>
        <p>Run them in the <a class="inline-link" href="/try">browser playground</a> or with the Spock ${EXAMPLES_VERSION} CLI. <a class="inline-link" href="${EXAMPLES_CATALOGUE}">Browse examples →</a></p>
      </div>
      <ul class="preview-examples">${examples}
      </ul>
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
      <p class="hero-sublinks">
        <a href="/try">Try in browser</a>
        <span aria-hidden="true">·</span>
        <a href="/book">The Little Checker</a>
        <span aria-hidden="true">·</span>
        <a href="${INSTALL_GUIDE_PATH}">install.md</a>
        <span aria-hidden="true">·</span>
        <a href="/paper.pdf">Paper</a>
      </p>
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
      <a href="#integrations">Integrations</a>
      <a href="#walkthrough">Walkthrough</a>
      <a href="#speed">Benchmarks</a>
      <a href="#proofs">Proofs</a>
      <a href="/book">Book</a>
      <a href="/try">Playground</a>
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
      <div class="hero-chart-mascot">
        <img class="mark" src="/spock.svg" width="48" height="48" alt="">
        <span class="hero-chart-brand">spock</span>
      </div>
      ${heroBenchChart()}
    </div>
  </div>
</section>

${worksWithStrip()}

<main>
  <section class="band" id="integrations" aria-labelledby="integrations-heading">
    <div class="container">
      <div class="band-head">
        <h2 id="integrations-heading">Hold your real code to the spec</h2>
        <p>Write the <code>.spock</code> spec once, then check observed test runs inside Vitest, Tear, <code>cargo test</code>, Turmoil, or any language — dev dependencies only.</p>
      </div>
      ${integrationsStage()}
    </div>
  </section>

  <section class="band band-tinted" id="walkthrough" aria-labelledby="walkthrough-heading">
    <div class="container">
      <div class="band-head">
        <h2 id="walkthrough-heading">From a draft spec to a proof</h2>
        <p>Two-phase commit with one guard missing — checked, proved, fixed, and traced. New to formal specs? <a class="inline-link" href="/book">The Little Checker</a> teaches spock from zero.</p>
      </div>
      ${walkthrough()}
    </div>
  </section>

  ${featureExamples()}

  <section class="band band-tinted" id="speed" aria-labelledby="speed-heading">
    <div class="container">
      <div class="band-head">
        <h2 id="speed-heading">Every state, exactly, fast</h2>
        <p>Cranelift JIT on CPU and Metal or CUDA on GPU, storing every state whole with zero hash collisions.</p>
      </div>
      ${compareCard()}

      <div class="sub-band" id="gpu">
        <div class="band-head">
          <h3>On the GPU</h3>
          <p><code>--gpu</code> compiles the same exact-state search to Metal on Apple Silicon or CUDA on Linux, falling back to CPU when needed.</p>
        </div>
        <pre class="run">${paintTerminal(GPU_RUN)}</pre>
        <div class="table-card">${gpuTable()}</div>
        <p class="section-note">GPU BFS time, with end-to-end wall clock in parentheses.</p>
      </div>
    </div>
  </section>

  <section class="band" id="proofs" aria-labelledby="proofs-heading">
    <div class="container">
      <div class="band-head">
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
      <a href="https://github.com/leostera/spock">GitHub</a>
      <a href="https://crates.io/crates/spock-cli">crates.io</a>
      <a href="https://www.npmjs.com/package/spock-cli">npm</a>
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
