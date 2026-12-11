import type { ReleasePost } from '../types.ts';

export const V0_15: ReleasePost = {
  slug: 'v0.15',
  version: '0.15.0',
  tag: 'v0.15.0',
  prevTag: 'v0.14.0',
  date: '2026-12-10',
  readingMinutes: 2,
  title: 'Spock 0.15: Stopping the npm Wrapper Fork Loop & Complete Release Archives',
  bluf:
    'Spock 0.15.0 is a focused packaging and reliability release with no language or CLI behavior changes. It eliminates a recursive self-invocation bug in the npm spock-cli wrapper and hardens tag-triggered releases so every platform binary archive is verified before publication.',
  excerpt:
    'Fixes recursive self-invocation in the npm spock-cli wrapper, switches vitest-spock to path-only binary resolution, and ensures every GitHub release ships complete verified platform archives.',
  highlights: [
    'Fixed spock-cli wrapper fork loop',
    'Path-only resolution in vitest-spock',
    'Verified release archives',
  ],
  sections: [
    {
      id: 'wrapper',
      navLabel: 'npm wrapper fix',
      heading: 'Why the npm wrapper could fork-bomb — and how 0.15 fixes it',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** The npm `spock-cli` wrapper now executes its bundled native binary directly and ignores `SPOCK_BIN`, and `vitest-spock` resolves binaries by path without spawning probe subprocesses.',
        },
        {
          kind: 'p',
          text: 'In Node and Vitest projects, callers naturally set `SPOCK_BIN=node_modules/.bin/spock`. Because the wrapper script itself also honored `SPOCK_BIN` as its own override, invoking `spock` ran itself recursively without bound. Worse, `vitest-spock` probed candidate paths by running `--version` with a 5-second timeout that killed only the parent process, leaving descendant chains spawning in the background.',
        },
        {
          kind: 'bullets',
          items: [
            '**Direct vendored execution:** `npm/spock-cli/bin/spock` always runs its bundled platform binary and never re-dispatches through `SPOCK_BIN`.',
            '**Zero-spawn resolution in `vitest-spock`:** Binary lookup now checks `spockBin`, `SPOCK_BIN`, `spock-cli`’s vendored native binary, and `PATH` purely by filesystem path — removing `--version` probing and legacy 0.6 platform-package lookups.',
            '**Regression coverage:** Both the wrapper and `vitest-spock` resolution paths now run under CI and release preflight tests.',
          ],
        },
      ],
    },
    {
      id: 'archives',
      navLabel: 'Release archives',
      heading: 'Complete, verified GitHub release archives',
      blocks: [
        {
          kind: 'p',
          text: '**Bottom line:** Tag-triggered releases now upload every platform tarball onto a draft release and publish only once every expected asset matches the manifest.',
        },
        {
          kind: 'p',
          text: 'During the v0.14.0 rollout, an immutable GitHub release was published before its binary assets finished attaching, and npm registry propagation exceeded the publisher’s 60-second poll window. 0.15.0 fixes the release pipeline end to end — waiting up to 15 minutes for registry visibility, resuming interrupted drafts safely, and shipping every 0.14.0 feature with complete prebuilt binaries.',
        },
      ],
    },
  ],
  upgrade: [
    { label: 'Cargo', command: 'cargo install --locked spock-cli --version 0.15.0' },
    { label: 'npm', command: 'npm install -D spock-cli@0.15.0' },
  ],
};
