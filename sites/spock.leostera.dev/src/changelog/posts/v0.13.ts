import type { ReleasePost } from '../types.ts';

export const V0_13: ReleasePost = {
  slug: 'v0.13',
  version: '0.13.0',
  tag: 'v0.13.0',
  prevTag: 'v0.12.0',
  date: '2026-12-05',
  readingMinutes: 3,
  title: 'Spock 0.13: Branching, Past, Bounded & Probabilistic Logics, Machine Integers, and Lean 4 Proofs',
  bluf:
    'Spock 0.13.0 expanded the specification language well beyond standard LTL — adding past-time safety, step-bounded deadlines, CTL branching time, qualitative MDP probability, and exact fixed-width machine integers — while mechanizing Typed TLA’s core meta-theory in 12,087 lines of pure Lean 4.',
  excerpt:
    'Adds past-time LTL (once/since), step-bounded within(k), CTL branching time, qualitative MDP probability (almost_surely), fixed-width u8..u64/i8..i64 integers, TypeScript trace declarations, and Lean 4 formalization.',
  highlights: [
    'Past, bounded, CTL & MDP logics',
    'u8..u64 / i8..i64 machine ints',
    'TS trace .d.ts generation',
    '12,087 LOC Lean 4 formalization',
  ],
  sections: [
    {
      id: 'logics',
      navLabel: 'Temporal & MDP logics',
      heading: 'Four new temporal & probabilistic questions in one language',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** You no longer need ghost variables or separate model checkers (NuSMV, PRISM) to ask recovery, deadline, history, or probabilistic delivery questions — Spock checks all four directly on the same `.spock` model.',
        },
        {
          kind: 'bullets',
          items: [
            '**Past-time LTL (`once`, `since`):** Assert that every published release was reviewed earlier on that same run without hand-maintaining ghost history bits.',
            '**Step-bounded operators (`within(k)`):** Bound response deadlines in non-stuttering state changes (`leads_to` / `possibly` / `inevitably` within `k` steps).',
            '**Branching time (`CTL \\ X`):** Check recovery routes and inevitability with `possibly`, `always_possibly` (`AG EF`), and `inevitably` (`AF`).',
            '**Qualitative MDP probability (`almost_surely`):** Model retries and coin flips with `random` choices and check probability-one reachability under adversarial schedulers.',
          ],
        },
        {
          kind: 'links',
          items: [{ label: 'See worked examples for every logic →', href: '/features' }],
        },
      ],
    },
    {
      id: 'ints-and-lean',
      navLabel: 'Machine ints & Lean 4',
      heading: 'Exact fixed-width machine integers & mechanized Lean 4 meta-theory',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Models can now specify exact wrap-around and overflow behavior with `u8`–`u64` and `i8`–`i64`, and the underlying Typed TLA calculus is mechanically checked in Lean 4.',
        },
        {
          kind: 'bullets',
          items: [
            '**Fixed-width machine integers:** `u8`, `u16`, `u32`, `u64`, `i8`, `i16`, `i32`, `i64` with explicit checked, wrapping (`wrapping_add`), and saturating (`saturating_add`) semantics across checking, tracing, and proofs.',
            '**TypeScript trace declarations:** Generate typed `.d.ts` definitions directly from a `.spock` spec for Node, Bun, and Vitest trace tests.',
            '**Lean 4 mechanization (`formal/TypedTLA`):** Mechanized the 39-op expression algebra, fixed-width arithmetic, action semantics, symmetry quotients, refinement mappings, EPR decidability, and NNF Büchi tableau (12,087 LOC, zero `sorry`).',
          ],
        },
        {
          kind: 'links',
          items: [{ label: 'Read the companion technical reports →', href: '/research' }],
        },
      ],
    },
  ],
  upgrade: [
    { label: 'Cargo', command: 'cargo install --locked spock-cli --version 0.13.0' },
    { label: 'npm', command: 'npm install -D spock-cli@0.13.0' },
  ],
};
