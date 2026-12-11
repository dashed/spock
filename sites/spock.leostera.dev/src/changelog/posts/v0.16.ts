import type { ReleasePost } from '../types.ts';

export const V0_16: ReleasePost = {
  slug: 'v0.16',
  version: '0.16.0',
  tag: 'v0.16.0',
  prevTag: 'v0.15.0',
  date: '2026-12-11',
  badge: 'Latest',
  readingMinutes: 6,
  title: 'Spock 0.16: Faster Metal GPU Search, Proved COI & POR by Default, Generics & Traits, and DST Adapters',
  bluf:
    'Spock 0.16.0 makes finite model checking up to an order of magnitude faster out of the box, lets you structure specs with monomorphized generics and linear opaque traits, and plugs straight into deterministic simulation testing with Tokio turmoil and @anomaly/tear. On an Apple M4 Pro, TwoPhase (9 RMs, 10.34M exact states) now finishes in 136 ms, TCommit (14 RMs) in 88 ms, and EWD426 TokenRing in 115 ms — with zero lossy fingerprints and Lean 4 soundness proofs behind every reduction turned on by default.',
  excerpt:
    'Dense atomic Metal GPU bitmaps and pipeline caching, Cone-of-Influence and Ample-Set POR enabled by default with Lean 4 proofs, monomorphized generics and linear opaque traits with SROA, plus Tokio turmoil, @anomaly/tear, and strict JSON CLI streams.',
  highlights: [
    'Metal dense bitmap & pipeline cache',
    'COI + Ample-Set POR by default',
    'Generics, traits & SROA',
    'turmoil & @anomaly/tear',
    'Strict --json & --json-out',
  ],
  stats: [
    { value: '136 ms', label: 'TwoPhase 9 RMs', note: '10.34M exact states · M4 Pro' },
    { value: '88 ms', label: 'TCommit 14 RMs', note: '4.80M exact states · dense bitmap' },
    { value: '115 ms', label: 'EWD426 TokenRing', note: '823k states · down from 526 ms' },
    { value: '13,407 LOC', label: 'Lean 4 proofs', note: '22 modules · 0 sorry' },
  ],
  sections: [
    {
      id: 'gpu',
      navLabel: 'Metal GPU & engine',
      heading: 'Sub-150 ms exact-state checking on Metal GPU',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Three changes to the Metal GPU backend and state generator cut wall-clock time on our core benchmarks to **136 ms** for TwoPhase (9 RMs, 10.34M exact states), **88 ms** for TCommit (14 RMs, 4.80M states), and **115 ms** for EWD426 TokenRing (7 nodes, 823k states) on an Apple M4 Pro — still checking every exact state with zero fingerprint collisions.',
        },
        {
          kind: 'p',
          text: 'Until 0.15, every GPU model went through the same open-addressed quotient hash table, recompiled its Metal shaders from scratch on every invocation, and materialized full `maps` and `subsets` sets in memory before packing initial states. When a search takes tens of milliseconds, shader compilation and hash-table probing become the whole run.',
        },
        {
          kind: 'bullets',
          items: [
            '**Dense atomic visited bitmap (`<= 28` bits):** When a model’s exact canonical state packs into a single word of at most 28 bits, Metal now uses a 1-bit-per-state atomic bitmap (at most 32 MiB) instead of a hash table. There is no hashing and no probing — threads filter duplicates with a 4-way read-before-`atomic_fetch_or`, write compact 4-byte `uint` frontiers, and run multi-level GPU batching. If a frontier overflows (or you set `SPOCK_GPU_NO_DENSE_BITMAP=1`), Spock falls back cleanly to `QUOT32`. TCommit 14 RMs dropped from 153 ms to **88 ms**.',
            '**On-disk Metal binary archive cache & fused pipelines:** Compiled Metal compute pipelines are cached via `MTLBinaryArchive` under `$SPOCK_CACHE_DIR/metal/`, keyed by device name, macOS build, MSL source, and kernel names (opt out with `SPOCK_NO_METAL_CACHE=1`). Together with lazy pipeline caching, fused rehash zeroing, and tuned scatter thresholds, TwoPhase 9 RMs dropped to **136 ms** — ahead of warpspec’s 168 ms and 364× faster than TLC’s 49.5 s.',
            '**Streaming `maps`/`subsets` & direct GPU seed packing:** Large initial-state comprehensions no longer allocate an intermediate collection before exploration. Spock streams `maps` and `subsets` directly, batches `init` splitting across workers, and packs GPU seed states in place — cutting EWD426 TokenRing from **526 ms** down to **134 ms** on maps streaming and **115 ms** in the full v0.16.0 run.',
          ],
        },
        {
          kind: 'table',
          caption: 'End-to-end wall time on Apple M4 Pro (12 workers / 16-core Metal GPU, exact states)',
          headers: ['Model', 'Exact states', 'Spock 0.16', 'warpspec', 'tla-ts', 'TLC'],
          numericCols: [1, 2, 3, 4, 5],
          rows: [
            ['TwoPhase (9 RMs)', '10,340,352', '136 ms', '168 ms', '7.87 s', '49.52 s'],
            ['TCommit (14 RMs)', '4,799,352', '88 ms', '268 ms', '12.99 s', '45.25 s'],
            ['EWD426 TokenRing (7)', '823,543', '115 ms', '3.58 s', '803 ms', '1.75 s'],
            ['DijkstraMutex (4)', '33,288,512', '298 ms', '425 ms', '53.93 s', '88.31 s'],
            ['EWD998 (N = 4)', '248,006,200', '1.65 s', '37.75 s', 'timeout >2m', '401.5 s'],
          ],
        },
        {
          kind: 'links',
          items: [{ label: 'See the full 6-checker benchmark matrix →', href: '/benchmarks' }],
        },
      ],
    },
    {
      id: 'reductions',
      navLabel: 'COI & POR by default',
      heading: 'Formally proved COI and Ample-Set POR, enabled by default',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** `spock check` now runs **Cone-of-Influence (COI) dead-field projection** and **safety/deadlock BFS Ample-Set Partial-Order Reduction (POR)** automatically. Realistic stateful specs visit **8×–29× fewer states** while reporting the exact same verdict and full unprojected counterexamples — and both algorithms are mechanically proved sound in Lean 4.',
        },
        {
          kind: 'p',
          text: 'Real specifications accumulate bookkeeping fields — retry counters, flush counts, dropped-packet tallies — and independent subsystems that can interleave in thousands of equivalent orders. Exploring every interleaving of every dead counter blows up the state space without changing whether an invariant or deadlock can happen.',
        },
        {
          kind: 'bullets',
          items: [
            '**Cone-of-Influence (COI) projection:** For safety and deadlock models, Spock backward-slices from invariants, guards, and fallible expressions to drop state fields (and flattened subfields) that cannot influence any property or runtime error. When a violation is found, Spock replays the witness onto the unprojected program so counterexample traces still show every concrete field and action label. COI also runs before `spock prove`’s in-process EPR fast-path.',
            '**Safety & deadlock BFS Ample-Set POR:** Spock decomposes `next` into top-level arms, computes exact `(reads, writes, can_error)` field bitmasks over flattened state, and expands a single invisible ample arm whenever Peled’s C0, C1 (both static connected components and runtime-checked disabled-dependent `EnableClosure`), C2, and C3-BFS hold. Any seen-set hit, cycle, error, or `--max-distinct` cap falls back to full expansion.',
            '**Mechanized in Lean 4 & audited adversarially:** `TypedTLA/COI.lean` and `TypedTLA/POR.lean` prove safety and deadlock soundness and completeness, shortest-violation depth preservation for COI, non-vacuity witnesses, and sharpness counterexamples (zero `sorry`, zero Mathlib, standard axioms only). Auditing the Rust passes against the Lean hypotheses caught and fixed 7 subtle edge cases before release, and `redteam/engine/reduce_diff.py` differentials every commit against exact BFS.',
          ],
        },
        {
          kind: 'table',
          caption: 'A/B state reduction on trait-composed specs (Apple M4 Pro, 1 worker, exact vs COI+POR)',
          headers: ['Model', 'Exact states', 'COI + POR states', 'Reduction', 'Engine time'],
          numericCols: [1, 2, 3, 4],
          rows: [
            ['dual_50', '31,212', '1,072', '29.1×', '11.0 ms → 3.4 ms'],
            ['app_flaky_5', '166,996', '8,000', '20.9×', '195.2 ms → 14.4 ms'],
            ['kv_4', '1,296', '81', '16.0×', '7.2 ms → 3.7 ms'],
            ['ring_audited', '177', '16', '11.1×', '5.0 ms → 3.1 ms'],
          ],
        },
        {
          kind: 'callout',
          title: 'Need 1:1 TLC state counts?',
          text: 'Pass `--exact` (or individually `--no-coi` / `--no-por`) to disable reductions and match unreduced explicit BFS state counts 1:1. `spock_oracle` uses `--exact` automatically for its 179-spec TLC parity checks.',
        },
        {
          kind: 'links',
          items: [{ label: 'Browse all 22 Lean 4 proof modules →', href: '/research#lean' }],
        },
      ],
    },
    {
      id: 'language',
      navLabel: 'Generics, traits & modules',
      heading: 'First-order generics, linear opaque traits, uniform :: paths, and SROA',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** You can now factor reusable data structures and fault-injecting infrastructure (networks, databases, clocks) behind typed `trait` boundaries and generic parameters, check your protocol against every implementation in scope automatically, and pay zero runtime abstraction penalty.',
        },
        {
          kind: 'p',
          text: 'In distributed protocol specs, you want to verify your algorithm once against a clean network, a lossy network, and a duplicating network without copy-pasting the whole spec — and without letting the algorithm cheat by peeking inside the network’s private state or silently discarding failed writes.',
        },
        {
          kind: 'code',
          lang: 'spock',
          caption: 'traits.spock — opaque `any Trait` fields with linear moves and automatic multi-impl checking',
          code: `trait KvStore {
    action init() -> Self;
    action write(self, k: Key, v: Val) -> (Self, Ack);
    fn read(&self, k: Key) -> Val;
    spec fn version(&self, k: Key) -> Val;
}

struct State {
    store: any KvStore,
    acked: Map<Key, Val>,
}

impl State {
    action bump(self, k: Key) -> State {
        let cur = self.store.read(k);
        require cur < 2;
        let (store2, ack) = self.store.write(k, cur + 1);
        match ack {
            Ack::Ok => Self { ..self, store: store2, acked: self.acked.update(k, cur + 1) },
            Ack::Retry | Ack::Err => Self { ..self, store: store2 },
        }
    }
}`,
        },
        {
          kind: 'bullets',
          items: [
            '**First-order monomorphized generics:** Parameterize `type`, `struct`, `trait`, and `impl` declarations over type arguments; Spock monomorphizes them at compile time directly into `spock_ir`.',
            '**Traits, opacity, linearity & commit rule:** Fields typed `any Trait` expose only trait methods (never concrete internals). `&self` methods borrow read-only; `self` methods consume the handle linearly so you cannot use-after-move or drop an updated handle. An inter-procedural **commit rule** forbids failing `require` steps after a trait effect on the same path, preventing angelic backtracking from silently erasing `Ack::Err` or `Ack::Retry`. Leave a trait unpinned in a `model` to check the Cartesian product of all implementations in scope, or pin one with `type KvStore = ReplicatedKv;`.',
            '**Uniform `::` module paths & selective imports:** Module and item paths now use `::` consistently (`use lib::db::{Db, Mem};`) with diamond trait unification, and helper actions can return arbitrary types (like `(Self, Ack)` or `Bool`) and bind via destructuring `let`.',
            '**SROA subfield flattening & totality folding:** Scalar Replacement of Aggregates flattens linear opaque trait fields (including partial updates `Self { ..self, field: v }`) directly into top-level state slots across CPU, GPU, and SMT — so COI, POR, and GPU bitpacking see right through the abstraction. Totality metadata short-circuits `enabled()` checks and folds deterministic-total post-commit `if`/`match` branches.',
          ],
        },
        {
          kind: 'links',
          items: [{ label: 'Read the language & engine reference →', href: '/features#types' }],
        },
      ],
    },
    {
      id: 'testing',
      navLabel: 'turmoil, Tear & JSON CLI',
      heading: 'Deterministic simulation testing (turmoil, @anomaly/tear) & strict JSON CLI',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Model checking verifies your design; 0.16 makes it just as easy to verify your real implementation under deterministic fault injection in Rust (`turmoil`, `tear_spock`) and TypeScript (`tear-spock`), and makes CLI automation rock-solid with strict `--json` streams and `--json-out`.',
        },
        {
          kind: 'code',
          lang: 'rust',
          caption: 'tests/distributed_ledger.rs — multi-seed Tokio turmoil simulation checked against a .spock spec',
          code: `use spock_trace::{Coverage, Spec};

const LEDGER: Spec<'static> = Spec::new("spec/stock_ledger.spock", Some("conserved"));

#[test]
fn distributed_ledger_conforms_across_seeds() {
    LEDGER
        .turmoil()
        .seeds(0..20)
        .configure(|b| { b.fail_rate(0.05); })
        .coverage(Coverage::new().require_all_actions().require_all_fields())
        .assert_conforms(|sim, trace| {
            // register turmoil hosts & clients that record into \`trace\`
            Ok(())
        });
}`,
        },
        {
          kind: 'bullets',
          items: [
            '**Tokio `turmoil` integration (`spock_trace`):** Enable `features = ["turmoil"]` on `spock_trace` to run multi-seed deterministic distributed simulations (simulated TCP/UDP, partitions, latency, randomized scheduling) and check every run’s trace and action/field coverage against your `.spock` spec. Any divergence prints the exact failing seed and `SPOCK_TURMOIL_SEED=<seed>` replay command.',
            '**`@anomaly/tear` integrations (`tear_spock` & `tear-spock`):** Shipped the `tear_spock` Rust crate (`SpockTrial` for model-based testing and `SpockProperty` for property-based testing, emitting Tear-compatible assertion failures so Tear shrinks counterexamples cleanly) alongside the `tear-spock` npm package for TypeScript/Node.',
            '**Strict `--json` streams & `--json-out FILE` (#57):** Passing `--json` now guarantees that stdout and stderr emit only valid JSON lines — never mixed plain-text banners or progress output. `spock check`, `spock prove`, and `spock trace` also accept `--json-out FILE` to write structured reports straight to disk for CI and agents.',
          ],
        },
        {
          kind: 'code',
          lang: 'terminal',
          caption: 'Strict machine-readable reports for CI and agent workflows',
          code: `$ spock check spec/ --json-out target/spock-report.jsonl
$ spock check spec/two_phase.spock --exact --json`,
        },
      ],
    },
    {
      id: 'upgrade',
      navLabel: 'Upgrade',
      heading: 'Upgrading to 0.16.0',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Install or upgrade the CLI and keep `spock_trace` / `tear_spock` on `0.16`. Most existing specs work unchanged and run faster immediately; if any script asserts exact unreduced state counts, pass `--exact`.',
        },
        {
          kind: 'bullets',
          items: [
            '**Reduced state counts by default:** Because COI and POR are now on by default, `spock check` may report fewer distinct states than 0.15 on the same model while checking the exact same safety and deadlock properties. Use `--exact` when you specifically want unreduced state counts.',
            '**Module paths:** Update any slash-separated `use` paths to uniform `::` syntax (`use lib::ledger;`).',
          ],
        },
      ],
    },
  ],
  upgrade: [
    { label: 'Shell', command: 'curl -fsSL https://spock.leostera.dev/install.sh | sh' },
    { label: 'Cargo', command: 'cargo install --locked spock-cli --version 0.16.0' },
    { label: 'npm', command: 'npm install -D spock-cli@0.16.0' },
  ],
};
