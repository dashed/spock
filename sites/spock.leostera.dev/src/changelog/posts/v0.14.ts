import type { ReleasePost } from '../types.ts';

export const V0_14: ReleasePost = {
  slug: 'v0.14',
  version: '0.14.0',
  tag: 'v0.14.0',
  prevTag: 'v0.13.0',
  date: '2026-12-09',
  readingMinutes: 4,
  title: 'Spock 0.14: LSP, Formatter, Tree-sitter, Checked Nat, Unified Suites & spock generate',
  bluf:
    'Spock 0.14.0 turns Spock into a first-class daily authoring environment: compiler-backed spock lsp for Neovim and VS Code, comment-preserving spock fmt, Tree-sitter highlighting, checked natural numbers (Nat), a clean exists/any split, rooted modules, unified spock check suites, spock generate, and runnable trace-conformance examples in 10 languages.',
  excerpt:
    'Adds spock lsp, spock fmt, Tree-sitter editor support, checked Nat, the exists/any quantifier split, unified spock check suites, rooted modules, spock generate, and 10 language trace integrations.',
  highlights: [
    'spock lsp & spock fmt',
    'Tree-sitter & Neovim / VS Code',
    'Checked Nat & exists/any',
    'Unified spock check suites',
    'spock generate & 10 integrations',
  ],
  sections: [
    {
      id: 'authoring',
      navLabel: 'LSP, fmt & editors',
      heading: 'Compiler-backed editor authoring: spock lsp, spock fmt & Tree-sitter',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** `.spock` files now get live compiler diagnostics, concrete hover types, canonical formatting, and Tree-sitter syntax highlighting across Neovim, VS Code, and the browser playground.',
        },
        {
          kind: 'bullets',
          items: [
            '**`spock lsp`:** Serves compiler-backed diagnostics, hovers, and authoring over stdio, wired into both `editors/spock.nvim` and the VS Code extension.',
            '**`spock fmt`:** Comment-preserving formatter built directly on `spock_syntax`. The same formatter compiled to WebAssembly now autoformats edits live in `/try`.',
            '**Tree-sitter & syntax packs:** Added a Tree-sitter grammar alongside Neovim (`lazy.nvim` / LazyVim) and VS Code highlighting.',
          ],
        },
      ],
    },
    {
      id: 'language',
      navLabel: 'Nat & exists/any',
      heading: 'Checked Nat, the exists/any split, and fair reachability',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Two subtle spec bugs — negative counters silently clamping and action choices masquerading as Boolean quantifiers — are now caught at compile or check time.',
        },
        {
          kind: 'bullets',
          items: [
            '**Checked `Nat`:** Nonnegative integers (including `0`) where any negative result is an explicit runtime error — never clamped or wrapped. `spock prove` and `--symbolic` treat `Nat` as unbounded.',
            '**`exists` vs `any`:** `exists x: T { .. }` is now the Boolean existential quantifier; `any p: Proc { self.a(p), self.b(p) }` chooses nondeterministic steps inside an action and is rejected in Boolean contexts.',
            '**Fair reachability:** The engine checks fair reachability and emits shortest witnesses.',
          ],
        },
      ],
    },
    {
      id: 'suites',
      navLabel: 'Unified suites & generate',
      heading: 'Unified spock check suites, rooted modules, spock generate & 10 language integrations',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Running bare `spock` discovers `./spec`, runs every model in the suite, grades each one against its `expect` clause, and reports one clean pass/fail summary — no separate `spock test` command needed.',
        },
        {
          kind: 'bullets',
          items: [
            '**Unified `spock check` & `spock init`:** `spock test` is replaced by `spock check` (with bare `spock` defaulting to `./spec`). Models are graded against `expect` (`ok` by default) with `--quiet`, `--ignore-expect`, and `spock init` for project defaults.',
            '**Rooted modules:** `use` resolves from one root (`--root DIR`, else the nearest `spec/` ancestor, else the entry file’s directory) and rejects import cycles.',
            '**`spock generate` & live proof progress:** `spock generate` synthesizes model-derived test inputs covering actions, guards, and writes; `spock prove` streams typed live obligation progress.',
            '**Ten test-runner examples:** Added runnable `spock trace` conformance examples across Go, pytest, Jest, Ruby, Elixir, Erlang, Gleam, Kotlin, C#, and Swift.',
          ],
        },
        {
          kind: 'links',
          items: [{ label: 'Read the project onboarding guide (/install.md) →', href: '/install.md' }],
        },
      ],
    },
  ],
  upgrade: [
    { label: 'Cargo', command: 'cargo install --locked spock-cli --version 0.14.0' },
    { label: 'npm', command: 'npm install -D spock-cli@0.14.0' },
  ],
};
