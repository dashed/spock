import { afterEach, describe, expect, test } from 'bun:test';
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  ASSETS, OUTPUT, SITE, WASM_FILES, executeRelease, hashFile, identity, inventory,
  parseRequest, preflightAuth, runRelease, sourceIdentity, verifyArtifact, verifyLive, wasmMetadata, type Commands,
} from './release-site';

const RELEASE = { commit: 'a'.repeat(40), version: '0.14.0' };
const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
function put(path: string, value: string | object) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, typeof value === 'string' ? value : JSON.stringify(value));
}
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'spock-site-test-'));
  roots.push(root);
  const repo = join(root, 'main');
  const site = join(repo, SITE);
  const artifact = join(root, 'artifact');
  mkdirSync(join(repo, '.git'), { recursive: true });
  put(join(repo, 'Cargo.toml'), `[workspace.package]\nversion = "${RELEASE.version}"\n`);
  put(join(site, 'node_modules/cf/package.json'), { version: '1.0.0-beta.32' });
  put(join(repo, 'crates/spock_wasm/js/temporal.test.mjs'), '// fixture');
  put(join(repo, 'specs/die_hard.spock'), '// fixture');
  let branch = 'main', head = RELEASE.commit, remote = RELEASE.commit, dirty = '';
  let linked = false;
  const events: string[][] = [];
  const cmd: Commands = {
    read(args) {
      events.push(args);
      const key = args.slice(1).join(' ');
      const replies: Record<string, string> = {
        'rev-parse --show-toplevel': repo,
        'rev-parse --path-format=absolute --git-dir': join(repo, '.git'),
        'rev-parse --path-format=absolute --git-common-dir': linked ? join(root, 'other/.git') : join(repo, '.git'),
        'remote get-url origin': 'git@github.com:leostera/spock.git',
        'rev-parse HEAD': head,
        'rev-parse refs/heads/main': head,
        'rev-parse refs/remotes/origin/main': remote,
        [`rev-parse refs/tags/v${RELEASE.version}^{commit}`]: head,
        'rev-parse --abbrev-ref HEAD': branch,
        'status --porcelain=v1 --untracked-files=all': dirty,
      };
      if (key.startsWith('check-ignore -- target/')) return key.slice('check-ignore -- '.length);
      if (!(key in replies)) throw new Error(`unexpected command ${args.join(' ')}`);
      return replies[key]!;
    },
    run(args) {
      events.push(args);
      if (args[0] === 'git') return;
      if (args[0] === 'sh') {
        for (const file of WASM_FILES) {
          put(join(site, 'public/try/pkg', file), `tested bytes of ${file}`);
          put(join(repo, 'crates/spock_wasm/pkg', file), `tested bytes of ${file}`);
        }
        wasmMetadata(repo, cmd);
      } else if (args[1] === 'build') {
        put(join(site, OUTPUT, 'v0/config.json'), {
          accountId: '0f436d2aabf1f872be90b8dd9d5715e6',
          buildContext: { isPreview: false, mode: 'production' },
        });
        put(join(site, OUTPUT, 'v0/workers/default/worker.config.json'), {
          name: 'spock-site', workersDev: false, previewUrls: false,
          domains: ['spock.leostera.dev'], manifest: { type: 'partial', mainModule: 'index.js', modules: {} },
        });
        put(join(site, OUTPUT, 'v0/workers/default/bundle/index.js'), 'export default {}');
        cpSync(join(site, 'public'), join(site, ASSETS), { recursive: true });
      }
    },
  };
  const request = { ...RELEASE, artifact };
  return {
    root, repo, site, artifact, request, cmd, events,
    stage: () => executeRelease(repo, { ...request, action: 'stage' }, cmd, {}),
    deploy: () => executeRelease(repo, { ...request, action: 'deploy' }, cmd, {}),
    branch: (value: string) => { branch = value; },
    head: (value: string) => { head = value; },
    remote: (value: string) => { remote = value; },
    dirty: (value: string) => { dirty = value; },
    linked: () => { linked = true; },
  };
}
function mutateJSON(path: string, change: (v: any) => void) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  change(raw);
  put(path, raw);
}
function reseal(artifact: string) {
  mutateJSON(join(artifact, 'manifest.json'), raw => {
    raw.files = inventory(artifact).filter(file => file.path !== 'manifest.json');
  });
}

// Commands are injected, but the complete staged bytes, copies, metadata and hashes are real.
describe('build once, deploy prebuilt', () => {
  test('stages/tests one build and deploys exactly those bytes without rebuilding', () => {
    const f = fixture();
    const manifest = f.stage();
    expect(manifest.commit).toBe(RELEASE.commit);
    expect(manifest.files.length).toBe(7);
    expect(f.events.filter(e => e[0] === 'sh')).toHaveLength(1);
    expect(f.events.filter(e => e[1] === 'build')).toHaveLength(1);
    expect(f.events.some(e => e[0] === 'node' && e[1] === '--test')).toBe(true);
    expect(f.events.some(e => e.join(' ') === 'bun test')).toBe(true);
    const before = inventory(f.artifact);
    f.events.length = 0;
    f.deploy();
    const deploy = f.events.find(e => e[1] === 'deploy');
    expect(deploy?.slice(1)).toEqual(['deploy', '--prebuilt', '--mode', 'production', '--worker', 'spock-site']);
    expect(f.events.some(e => e[0] === 'sh' || e[1] === 'build' || e[0] === 'node' || e[0] === 'bun')).toBe(false);
    expect(inventory(f.artifact)).toEqual(before);
    expect(hashFile(join(f.site, ASSETS, 'try/pkg/spock_wasm_bg.wasm')))
      .toBe(hashFile(join(f.artifact, ASSETS, 'try/pkg/spock_wasm_bg.wasm')));
  });
  test('allows ignored target/release-ci outputs but refuses source-tree artifact paths', () => {
    const f = fixture();
    executeRelease(f.repo, { ...f.request, artifact: join(f.repo, 'target/release-ci/site'), action: 'stage' }, f.cmd, {});
    expect(existsSync(join(f.repo, 'target/release-ci/site/manifest.json'))).toBe(true);
    expect(() => executeRelease(f.repo, { ...f.request, artifact: join(f.site, 'public/artifact'), action: 'stage' }, f.cmd, {}))
      .toThrow('never source');
  });
  test('WASM tests import staged bytes, never the mutable raw build package', () => {
    const f = fixture(); const run = f.cmd.run;
    f.cmd.run = (args, cwd) => {
      run(args, cwd);
      if (args[1] === 'build') put(join(f.repo, 'crates/spock_wasm/pkg/spock.js'), 'raw package changed after build');
      if (args[0] === 'node') {
        expect(readFileSync(join(cwd, 'crates/spock_wasm/pkg/spock.js'), 'utf8')).toBe('tested bytes of spock.js');
      }
    };
    f.stage();
  });
  test('an artifact is never silently replaced', () => {
    const f = fixture(); f.stage(); f.events.length = 0;
    expect(f.stage).toThrow('already exists');
    expect(f.events.some(e => e[0] === 'sh')).toBe(false);
  });
  test('failed tests cannot produce a staged artifact', () => {
    const f = fixture();
    const run = f.cmd.run;
    f.cmd.run = (args, cwd) => { if (args[0] === 'node') throw new Error('test failed'); run(args, cwd); };
    expect(f.stage).toThrow('test failed');
    expect(existsSync(f.artifact)).toBe(false);
  });
});

describe('source identity', () => {
  for (const dirty of [' M crates/spock_engine/src/lib.rs', 'M  Cargo.toml', '?? crates/new.rs', '?? sites/spock.leostera.dev/src/new.ts', '?? .github/scripts/new.ts']) {
    test(`refuses ${dirty} before building`, () => {
      const f = fixture(); f.dirty(dirty);
      expect(f.stage).toThrow('dirty source');
      expect(f.events.some(e => e[0] === 'sh')).toBe(false);
    });
  }
  test('refuses advanced remote main, wrong SHA and linked worktrees', () => {
    const f = fixture(); f.remote('b'.repeat(40));
    expect(f.stage).toThrow('current origin/main');
    f.remote(RELEASE.commit); f.head('b'.repeat(40));
    expect(f.stage).toThrow('intended release SHA');
    f.head(RELEASE.commit); f.linked();
    expect(f.stage).toThrow('linked worktrees');
  });
  test('a moved main or dirty tree after building cannot be sealed', () => {
    const f = fixture(); const run = f.cmd.run;
    f.cmd.run = (args, cwd) => { run(args, cwd); if (args[1] === 'build') f.dirty('?? crates/new.rs'); };
    expect(f.stage).toThrow('dirty source');
    expect(existsSync(f.artifact)).toBe(false);
  });
  test('failed fetch aborts rather than trusting stale origin/main', () => {
    const f = fixture(); f.cmd.run = () => { throw new Error('fetch failed'); };
    expect(f.stage).toThrow('fetch failed');
  });
  test('only staging permits the exact integrated CI tag, never deployment', () => {
    const f = fixture(); f.branch('HEAD');
    const env = { GITHUB_ACTIONS: 'true', GITHUB_REPOSITORY: 'leostera/spock', GITHUB_WORKSPACE: f.repo, GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: `v${RELEASE.version}` };
    expect(() => sourceIdentity(f.repo, RELEASE, 'stage', f.cmd, env)).not.toThrow();
    expect(() => sourceIdentity(f.repo, RELEASE, 'deploy', f.cmd, env)).toThrow('requires main');
    expect(() => sourceIdentity(f.repo, RELEASE, 'stage', f.cmd, { ...env, GITHUB_REF_NAME: 'v0.13.0' })).toThrow('exact integrated');
    expect(f.stage).toThrow('exact integrated');
  });
  test('rejects local dotenv and environment target overrides', () => {
    const f = fixture();
    for (const env of [{ CLOUDFLARE_CI_OVERRIDE_WORKER_NAME: 'not-spock' }, { CLOUDFLARE_DEPENDENCIES_INSTRUMENTATION: 'true' }]) {
      expect(() => sourceIdentity(f.repo, RELEASE, 'deploy', f.cmd, env)).toThrow();
    }
    put(join(f.site, '.env.production'), 'SECRET=not-for-upload');
    expect(f.stage).toThrow('.env/.dev.vars');
  });
});

describe('artifact integrity and production scope', () => {
  for (const mutation of ['tamper', 'missing', 'extra', 'symlink'] as const) {
    test(`rejects ${mutation} before deployment`, () => {
      const f = fixture(); f.stage(); f.events.length = 0;
      const path = join(f.artifact, ASSETS, 'try/pkg/spock.js');
      if (mutation === 'tamper') writeFileSync(path, 'different bytes');
      if (mutation === 'missing') rmSync(path);
      if (mutation === 'extra') put(join(f.artifact, '.env'), 'NO=upload');
      if (mutation === 'symlink') { rmSync(path); symlinkSync('/etc/passwd', path); }
      expect(f.deploy).toThrow();
      expect(f.events.some(e => e[1] === 'deploy')).toBe(false);
    });
  }
  for (const [field, value] of [['name', 'different'], ['workersDev', true], ['previewUrls', true], ['domains', ['other.example']], ['routes', ['example/*']]] as const) {
    test(`rejects changed production ${field}, even after rehashing`, () => {
      const f = fixture(); f.stage();
      mutateJSON(join(f.artifact, OUTPUT, 'v0/workers/default/worker.config.json'), raw => { raw[field] = value; });
      reseal(f.artifact);
      expect(f.deploy).toThrow();
    });
  }
  test('rejects wrong release, dirty WASM metadata and mismatched served hashes', () => {
    const f = fixture(); f.stage();
    expect(() => verifyArtifact(f.artifact, { ...RELEASE, commit: 'b'.repeat(40) })).toThrow('another release');
    const build = join(f.artifact, ASSETS, 'try/pkg/build.json');
    mutateJSON(build, raw => { raw.dirty = true; }); reseal(f.artifact);
    expect(f.deploy).toThrow('clean intended release');
    mutateJSON(build, raw => { raw.dirty = false; raw.sha256['spock.js'] = '0'.repeat(64); }); reseal(f.artifact);
    expect(f.deploy).toThrow('WASM hash mismatch');
  });
  test('WASM metadata contains full SHA and checksums; untracked source makes it dirty', () => {
    const f = fixture(); f.stage(); f.dirty('?? sites/spock.leostera.dev/src/new.ts');
    wasmMetadata(f.repo, f.cmd);
    const build = JSON.parse(readFileSync(join(f.site, 'public/try/pkg/build.json'), 'utf8'));
    expect(build.commit).toBe(RELEASE.commit);
    expect(build.version).toBe(RELEASE.version);
    expect(build.dirty).toBe(true);
    expect(Object.keys(build.sha256)).toEqual([...WASM_FILES]);
  });
});

describe('read-only authentication preflight', () => {
  test('requires explicit active token and existing Worker access without logging/mutation', async () => {
    const f = fixture(); f.stage(); f.events.length = 0; const paths: string[] = [];
    const env = { CLOUDFLARE_API_TOKEN: 'fixture-token' };
    const fetchApi = async (url: string, init: RequestInit) => {
      const u = new URL(url); paths.push(u.pathname);
      expect(u.origin).toBe('https://api.cloudflare.com');
      expect(init.method).toBe('GET'); expect(init.redirect).toBe('error');
      expect(new Headers(init.headers).get('Authorization')).toBe('Bearer fixture-token');
      return Response.json({ success: true, result: { status: 'active' } });
    };
    await runRelease(f.repo, { ...f.request, action: 'preflight-auth' }, f.cmd, env, fetchApi);
    expect(paths).toEqual(['/client/v4/user/tokens/verify', '/client/v4/accounts/0f436d2aabf1f872be90b8dd9d5715e6/workers/scripts/spock-site/settings']);
    expect(f.events).toHaveLength(0);
  });
  test('missing/rejected/expired credentials or inaccessible Worker fail before deployment', async () => {
    const f = fixture(); f.stage(); f.events.length = 0;
    const env = { CLOUDFLARE_API_TOKEN: 'fixture-token' };
    await expect(runRelease(f.repo, { ...f.request, action: 'deploy' }, f.cmd, {})).rejects.toThrow('CLOUDFLARE_API_TOKEN is required');
    await expect(preflightAuth(f.artifact, RELEASE, env, async () => new Response('', { status: 403 }))).rejects.toThrow('HTTP 403');
    await expect(preflightAuth(f.artifact, RELEASE, env, async () => Response.json({ success: false, result: {} }))).rejects.toThrow('rejected');
    await expect(preflightAuth(f.artifact, RELEASE, env, async () => Response.json({ success: true, result: { status: 'expired' } }))).rejects.toThrow('not active');
    await expect(preflightAuth(f.artifact, RELEASE, env, async url => url.endsWith('/verify')
      ? Response.json({ success: true, result: { status: 'active' } }) : new Response('', { status: 404 }))).rejects.toThrow('HTTP 404');
    await expect(preflightAuth(f.artifact, RELEASE, env, async () => { throw new Error('fixture-token in upstream error'); }))
      .rejects.toThrow('Cloudflare authentication preflight request failed');
    expect(f.events.some(e => e[1] === 'deploy')).toBe(false);
  });
});

describe('public verification without deployment or credentials', () => {
  test('deploy cannot succeed before live verification; read-only verification never deploys', async () => {
    const f = fixture(); f.stage(); f.events.length = 0;
    const fetchPublic = async (url: string) => new Response(readFileSync(join(f.artifact, ASSETS, new URL(url).pathname)));
    await runRelease(f.repo, { ...f.request, action: 'verify-live' }, f.cmd, {}, fetchPublic);
    expect(f.events).toHaveLength(0);
    await expect(runRelease(f.repo, { ...f.request, action: 'deploy' }, f.cmd, { CLOUDFLARE_API_TOKEN: 'fixture-token' },
      async url => url.startsWith('https://api.cloudflare.com/')
        ? Response.json({ success: true, result: { status: 'active' } }) : new Response('old site'), async () => {}))
      .rejects.toThrow('live site verification failed');
    expect(f.events.some(e => e[1] === 'deploy' && e.includes('--prebuilt'))).toBe(true);
  });
  test('requires exact live metadata and every served JS/WASM hash on the production origin', async () => {
    const f = fixture(); f.stage(); const urls: string[] = [];
    const manifest = await verifyLive(f.artifact, RELEASE, async (url, init) => {
      urls.push(url);
      const u = new URL(url);
      expect(u.origin).toBe('https://spock.leostera.dev');
      expect(u.searchParams.get('release')).toBe(RELEASE.commit);
      expect(init.redirect).toBe('error');
      expect(init.cache).toBe('no-store');
      return new Response(readFileSync(join(f.artifact, ASSETS, u.pathname)));
    });
    expect(manifest.commit).toBe(RELEASE.commit);
    expect(urls).toHaveLength(4);
  });
  test('retries stale propagation but bounds failure and never accepts different WASM', async () => {
    const f = fixture(); f.stage(); let calls = 0, waits = 0;
    await verifyLive(f.artifact, RELEASE, async url => {
      if (calls++ === 0) return new Response('old build');
      return new Response(readFileSync(join(f.artifact, ASSETS, new URL(url).pathname)));
    }, async () => { waits++; }, 2);
    expect(waits).toBe(1);
    const bad = async (url: string) => new Response(new URL(url).pathname.endsWith('.wasm')
      ? 'another module' : readFileSync(join(f.artifact, ASSETS, new URL(url).pathname)));
    await expect(verifyLive(f.artifact, RELEASE, bad, async () => {}, 1)).rejects.toThrow('spock_wasm_bg.wasm differs');
    await expect(verifyLive(f.artifact, RELEASE, async () => new Response('', { status: 404 }), async () => {}, 1))
      .rejects.toThrow('HTTP 404');
  });
});

test('CLI accepts no implicit identity, abbreviated SHA, extra or duplicate flags', () => {
  const args = ['stage', '--sha', RELEASE.commit, '--version', RELEASE.version, '--artifact', 'target/release-ci/site'];
  expect(parseRequest(args)).toEqual({ ...RELEASE, action: 'stage', artifact: 'target/release-ci/site' });
  for (const bad of [[], ['deploy'], [...args, '--force', 'true'], [...args, '--sha', RELEASE.commit], args.slice(0, -1)]) {
    expect(() => parseRequest(bad)).toThrow();
  }
  expect(() => identity('abcdef0', '0.14.0')).toThrow();
  expect(() => identity(RELEASE.commit, '0.14.1')).toThrow();
});
