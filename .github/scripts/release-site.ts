#!/usr/bin/env bun
/** Build once on integrated main; deploy only the verified Build Output, never source. */
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, renameSync, writeFileSync,
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseSha, parseVersion } from './release/model';

export const SITE = 'sites/spock.leostera.dev';
export const OUTPUT = '.cloudflare/output';
export const ASSETS = `${OUTPUT}/v0/workers/default/assets`;
export const WASM_FILES = ['spock.js', 'spock_wasm.js', 'spock_wasm_bg.wasm'] as const;
const ACCOUNT = '0f436d2aabf1f872be90b8dd9d5715e6';
const CF_VERSION = '1.0.0-beta.32';
const HASH = /^[0-9a-f]{64}$/;

export type Identity = Readonly<{ commit: string; version: string }>;
type FileHash = Readonly<{ path: string; sha256: string }>;
type Manifest = Identity & { schemaVersion: 1; cfVersion: string; files: FileHash[] };
export type Action = 'stage' | 'verify' | 'deploy';
export type Request = Identity & { action: Action | 'verify-live' | 'preflight-auth'; artifact: string };
export type Commands = {
  read(args: string[], cwd: string): string;
  run(args: string[], cwd: string): void;
};

function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
function object(value: unknown): Record<string, unknown> {
  requireThat(value !== null && typeof value === 'object' && !Array.isArray(value), 'expected an object');
  return value as Record<string, unknown>;
}
function json(path: string): Record<string, unknown> {
  return object(JSON.parse(readFileSync(path, 'utf8')));
}
export function identity(commit: unknown, version: unknown): Identity {
  requireThat(typeof commit === 'string' && typeof version === 'string', 'release SHA and version are required');
  return { commit: parseSha(commit), version: parseVersion(version) };
}
export function workspaceVersion(repo: string): string {
  const cargo = object(Bun.TOML.parse(readFileSync(join(repo, 'Cargo.toml'), 'utf8')));
  const version = object(object(cargo.workspace).package).version;
  requireThat(typeof version === 'string', 'missing workspace package version');
  return version;
}
export const commands: Commands = {
  read(args, cwd) {
    const p = spawnSync(args[0]!, args.slice(1), { cwd, encoding: 'utf8' });
    requireThat(p.status === 0, `${args.join(' ')} failed: ${p.error?.message ?? p.stderr}`);
    return p.stdout.trim();
  },
  run(args, cwd) {
    const p = spawnSync(args[0]!, args.slice(1), { cwd, stdio: 'inherit' });
    requireThat(p.status === 0, `${args.join(' ')} failed (${p.error?.message ?? p.status ?? p.signal})`);
  },
};

/** No source path exemptions: this catches staged, unstaged and untracked files. */
export function sourceIdentity(
  repo: string, expected: Identity, action: 'stage' | 'deploy', cmd: Commands,
  env: NodeJS.ProcessEnv = process.env,
): Identity {
  const git = (...args: string[]) => cmd.read(['git', ...args], repo);
  requireThat(realpathSync(git('rev-parse', '--show-toplevel')) === realpathSync(repo), 'not the repository root');
  const gitDir = git('rev-parse', '--path-format=absolute', '--git-dir');
  const commonDir = git('rev-parse', '--path-format=absolute', '--git-common-dir');
  requireThat(gitDir === commonDir && lstatSync(join(repo, '.git')).isDirectory(), 'linked worktrees cannot release the site');
  const inCI = env.GITHUB_ACTIONS === 'true' && env.GITHUB_REPOSITORY === 'leostera/spock'
    && env.GITHUB_WORKSPACE !== undefined && realpathSync(env.GITHUB_WORKSPACE) === realpathSync(repo);
  requireThat(inCI || basename(repo) === 'main', 'local releases must use the main clone, not an alternative checkout');
  requireThat(/^(https:\/\/github\.com\/leostera\/spock(?:\.git)?|git@github\.com:leostera\/spock(?:\.git)?)$/.test(git('remote', 'get-url', 'origin')), 'origin must be leostera/spock');
  cmd.run(['git', 'fetch', '--no-tags', 'origin', 'refs/heads/main:refs/remotes/origin/main'], repo);
  requireThat(git('rev-parse', 'HEAD') === expected.commit, 'HEAD differs from intended release SHA');
  requireThat(git('rev-parse', 'refs/remotes/origin/main') === expected.commit, 'intended release SHA is not current origin/main');
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  if (branch === 'main') {
    requireThat(git('rev-parse', 'refs/heads/main') === expected.commit, 'main differs from intended release SHA');
  } else {
    // CI may build the frozen tag, but deployment always checks out main explicitly.
    requireThat(action === 'stage' && inCI && branch === 'HEAD'
      && env.GITHUB_REF_TYPE === 'tag' && env.GITHUB_REF_NAME === `v${expected.version}`
      && git('rev-parse', `refs/tags/v${expected.version}^{commit}`) === expected.commit,
    'site deployment requires main; only staging may use the exact integrated CI release tag');
  }
  requireThat(git('status', '--porcelain=v1', '--untracked-files=all') === '', 'dirty source: tracked or untracked files remain');
  for (const dir of [repo, join(repo, SITE)]) {
    const overrides = readdirSync(dir).filter(name => /^\.(env|dev\.vars)(\.|$)/.test(name));
    requireThat(overrides.length === 0, 'local .env/.dev.vars files cannot participate in a release');
  }
  requireThat(workspaceVersion(repo) === expected.version, 'workspace version differs from release version');
  requireThat(!env.CLOUDFLARE_CI_OVERRIDE_WORKER_NAME || env.CLOUDFLARE_CI_OVERRIDE_WORKER_NAME === 'spock-site', 'Worker-name override would change the deployment target');
  requireThat(env.CLOUDFLARE_DEPENDENCIES_INSTRUMENTATION === undefined, 'environment cannot override the prebuilt Worker configuration');
  return expected;
}

/** Recursively inventory regular files only; no symlink can escape the sealed artifact. */
export function inventory(root: string): FileHash[] {
  const files: FileHash[] = [];
  function walk(path: string) {
    const entry = lstatSync(path);
    requireThat(!entry.isSymbolicLink(), `symlink not permitted: ${relative(root, path)}`);
    if (entry.isDirectory()) {
      for (const child of readdirSync(path).sort()) walk(join(path, child));
    } else {
      requireThat(entry.isFile(), 'artifact entries must be regular files');
      files.push({ path: relative(root, path).split(sep).join('/'), sha256: hashFile(path) });
    }
  }
  walk(root);
  return files;
}
export function hashFile(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}
export function wasmMetadata(repo: string, cmd: Commands = commands) {
  const commit = parseSha(cmd.read(['git', 'rev-parse', 'HEAD'], repo));
  const dirty = cmd.read(['git', 'status', '--porcelain=v1', '--untracked-files=all'], repo) !== '';
  const pkg = join(repo, SITE, 'public/try/pkg');
  const sha256 = Object.fromEntries(WASM_FILES.map(name => [name, hashFile(join(pkg, name))]));
  writeFileSync(join(pkg, 'build.json'), JSON.stringify({ version: workspaceVersion(repo), commit, dirty, sha256 }, null, 2) + '\n');
}
function matchingFiles(actual: FileHash[], expected: FileHash[]) {
  requireThat(JSON.stringify(actual) === JSON.stringify(expected), 'artifact file set or SHA-256 hashes changed');
}
function parseManifest(raw: Record<string, unknown>): Manifest {
  const release = identity(raw.commit, raw.version);
  requireThat(raw.schemaVersion === 1 && raw.cfVersion === CF_VERSION && Array.isArray(raw.files), 'unsupported site manifest');
  const files = raw.files.map(value => {
    const entry = object(value);
    requireThat(typeof entry.path === 'string' && entry.path.startsWith(`${OUTPUT}/`)
      && !entry.path.includes('\\') && entry.path.split('/').every(p => p !== '' && p !== '.' && p !== '..'), 'invalid artifact path');
    requireThat(typeof entry.sha256 === 'string' && HASH.test(entry.sha256), 'invalid artifact SHA-256');
    return { path: entry.path, sha256: entry.sha256 };
  });
  return { ...release, schemaVersion: 1, cfVersion: CF_VERSION, files };
}
function builtIdentity(root: string, release: Identity) {
  const config = json(join(root, OUTPUT, 'v0/config.json'));
  const context = object(config.buildContext);
  requireThat(config.accountId === ACCOUNT && context.isPreview === false && context.mode === 'production', 'not the production Spock account/build');
  const worker = json(join(root, OUTPUT, 'v0/workers/default/worker.config.json'));
  requireThat(worker.name === 'spock-site' && worker.workersDev === false && worker.previewUrls === false
    && JSON.stringify(worker.domains) === JSON.stringify(['spock.leostera.dev']), 'site Worker/domain/preview policy changed');
  requireThat(worker.routes === undefined && worker.route === undefined && worker.triggers === undefined, 'unexpected additional deployment targets');
  const workers = readdirSync(join(root, OUTPUT, 'v0/workers'));
  requireThat(workers.length === 1 && workers[0] === 'default', 'unexpected additional Workers');
  const containers = join(root, OUTPUT, 'v0/containers');
  requireThat(!existsSync(containers) || readdirSync(containers).length === 0, 'site cannot deploy Containers');
  const manifest = object(worker.manifest);
  requireThat(typeof manifest.mainModule === 'string' && manifest.mainModule.length > 0, 'site Worker bundle is missing');
  const main = manifest.mainModule;
  requireThat(!isAbsolute(main) && !main.includes('\\') && main.split('/').every(p => p !== '..' && p !== ''), 'invalid Worker main module');
  requireThat(lstatSync(join(root, OUTPUT, 'v0/workers/default/bundle', main)).isFile(), 'Worker main module is missing');
  const pkg = join(root, ASSETS, 'try/pkg');
  const build = json(join(pkg, 'build.json'));
  requireThat(build.commit === release.commit && build.version === release.version && build.dirty === false, 'WASM identity is not the clean intended release');
  const hashes = object(build.sha256);
  for (const file of WASM_FILES) requireThat(hashes[file] === hashFile(join(pkg, file)), `WASM hash mismatch: ${file}`);
}
export function verifyArtifact(root: string, expected: Identity): Manifest {
  const actual = inventory(root);
  const manifest = parseManifest(json(join(root, 'manifest.json')));
  requireThat(manifest.commit === expected.commit && manifest.version === expected.version, 'artifact belongs to another release');
  matchingFiles(actual.filter(f => f.path !== 'manifest.json'), manifest.files);
  builtIdentity(root, manifest);
  return manifest;
}
function pinnedCf(repo: string) {
  const site = join(repo, SITE);
  const pkg = json(join(site, 'node_modules/cf/package.json'));
  requireThat(pkg.version === CF_VERSION, `release requires installed cf ${CF_VERSION}`);
  return join(site, 'node_modules/.bin/cf');
}
function artifactLocation(repo: string, artifact: string, cmd: Commands) {
  const root = realpathSync(repo);
  let parent = dirname(artifact);
  while (!existsSync(parent)) parent = dirname(parent);
  const actual = resolve(realpathSync(parent), relative(parent, artifact));
  if (actual === root || actual.startsWith(root + sep)) {
    requireThat(actual.startsWith(join(root, 'target') + sep), 'in-checkout artifacts must be ignored target/ outputs, never source');
    cmd.read(['git', 'check-ignore', '--', relative(root, actual)], repo);
  }
}
function testStagedWasm(repo: string, artifact: string, cmd: Commands) {
  const tests = mkdtempSync(join(repo, SITE, '.cloudflare/staged-tests-'));
  writeFileSync(join(tests, 'package.json'), '{"type":"module"}\n');
  const source = join(repo, 'crates/spock_wasm/js');
  cpSync(source, join(tests, 'crates/spock_wasm/js'), { recursive: true });
  cpSync(join(repo, 'specs'), join(tests, 'specs'), { recursive: true });
  // The package under test comes only from the staged Worker assets, not the build tree.
  cpSync(join(artifact, ASSETS, 'try/pkg'), join(tests, 'crates/spock_wasm/pkg'), { recursive: true });
  const files = readdirSync(source).filter(f => f.endsWith('.test.mjs')).sort();
  requireThat(files.length > 0, 'no WASM regression tests found');
  cmd.run(['node', '--test', ...files.map(f => join(tests, 'crates/spock_wasm/js', f))], tests);
}
function preserveOutput(site: string) {
  const output = join(site, OUTPUT);
  if (existsSync(output)) {
    const backup = mkdtempSync(join(site, '.cloudflare/before-release-'));
    renameSync(output, join(backup, 'output'));
  }
}
export function executeRelease(
  repo: string, request: Request & { action: Action }, cmd: Commands = commands, env: NodeJS.ProcessEnv = process.env,
) {
  const release = identity(request.commit, request.version);
  const artifact = resolve(request.artifact);
  if (request.action === 'verify') return verifyArtifact(artifact, release);
  sourceIdentity(repo, release, request.action, cmd, env);
  artifactLocation(repo, artifact, cmd);
  const site = join(repo, SITE);
  const cf = pinnedCf(repo);
  if (request.action === 'stage') {
    requireThat(!existsSync(artifact), 'artifact already exists; never overwrite a staged release');
    cmd.run(['sh', 'scripts/wasm.sh'], site);
    cmd.run(['bun', 'test'], site);
    // Nothing invokes the package's deploy lifecycle. Only this call builds the site.
    preserveOutput(site);
    cmd.run([cf, 'build', '--mode', 'production'], site);
    sourceIdentity(repo, release, 'stage', cmd, env);
    builtIdentity(site, release);
    mkdirSync(dirname(artifact), { recursive: true });
    const staging = mkdtempSync(join(dirname(artifact), '.spock-site-stage-'));
    cpSync(join(site, OUTPUT), join(staging, OUTPUT), { recursive: true });
    const manifest: Manifest = { ...release, schemaVersion: 1, cfVersion: CF_VERSION, files: inventory(staging) };
    writeFileSync(join(staging, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    verifyArtifact(staging, release);
    testStagedWasm(repo, staging, cmd);
    cmd.run(['bun', '.github/scripts/release-site-smoke.ts', staging], repo);
    verifyArtifact(staging, release);
    sourceIdentity(repo, release, 'stage', cmd, env);
    requireThat(!existsSync(artifact), 'artifact appeared during staging; refusing to overwrite it');
    renameSync(staging, artifact);
    return verifyArtifact(artifact, release);
  }
  const manifest = verifyArtifact(artifact, release);
  preserveOutput(site);
  mkdirSync(join(site, '.cloudflare'), { recursive: true });
  cpSync(join(artifact, OUTPUT), join(site, OUTPUT), { recursive: true });
  matchingFiles(inventory(join(site, OUTPUT)).map(f => ({ ...f, path: `${OUTPUT}/${f.path}` })), manifest.files);
  sourceIdentity(repo, release, 'deploy', cmd, env);
  // cf beta.32 README + shared-DjaJ-SCM.mjs: --prebuilt skips its build call entirely.
  cmd.run([cf, 'deploy', '--prebuilt', '--mode', 'production', '--worker', 'spock-site'], site);
  matchingFiles(inventory(artifact).filter(f => f.path !== 'manifest.json'), manifest.files);
  return manifest;
}
/** Read-only recovery command as well as the mandatory post-deploy check. */
export async function verifyLive(
  artifact: string, expected: Identity,
  fetchPublic: (url: string, init: RequestInit) => Promise<Response> = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
  attempts = 12,
): Promise<Manifest> {
  const manifest = verifyArtifact(artifact, expected);
  const files = ['build.json', ...WASM_FILES].map(name => {
    const file = manifest.files.find(file => file.path === `${ASSETS}/try/pkg/${name}`);
    requireThat(file, `missing public artifact: ${name}`);
    return { name, sha256: file.sha256 };
  });
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      for (const file of files) {
        const url = `https://spock.leostera.dev/try/pkg/${file.name}?release=${expected.commit}`;
        const response = await fetchPublic(url, { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
        requireThat(response.ok, `live ${file.name}: HTTP ${response.status}`);
        const actual = createHash('sha256').update(new Uint8Array(await response.arrayBuffer())).digest('hex');
        requireThat(actual === file.sha256, `live ${file.name} differs from staged ${expected.version} (${expected.commit})`);
      }
      return manifest;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await wait(5_000);
    }
  }
  throw new Error(`live site verification failed: ${lastError instanceof Error ? lastError.message : lastError}`);
}
/** No local OAuth fallback, config writes or API mutations. Never log auth response bodies. */
export async function preflightAuth(
  artifact: string, expected: Identity, env: NodeJS.ProcessEnv = process.env,
  fetchApi: (url: string, init: RequestInit) => Promise<Response> = fetch,
): Promise<Manifest> {
  const manifest = verifyArtifact(artifact, expected);
  const token = env.CLOUDFLARE_API_TOKEN;
  requireThat(token && token.trim() === token && !/\s/.test(token), 'CLOUDFLARE_API_TOKEN is required; local OAuth is not release authentication');
  requireThat(!env.CLOUDFLARE_ACCOUNT_ID || env.CLOUDFLARE_ACCOUNT_ID === ACCOUNT, 'Cloudflare account override differs from the Spock account');
  async function get(path: string): Promise<Record<string, unknown>> {
    let response: Response;
    try {
      response = await fetchApi(`https://api.cloudflare.com/client/v4${path}`, {
        method: 'GET', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch { throw new Error('Cloudflare authentication preflight request failed'); }
    requireThat(response.ok, `Cloudflare authentication preflight: HTTP ${response.status}`);
    let raw: unknown;
    try { raw = await response.json(); } catch { throw new Error('invalid Cloudflare authentication response'); }
    const envelope = object(raw);
    requireThat(envelope.success === true, 'Cloudflare authentication preflight was rejected');
    return object(envelope.result);
  }
  const verified = await get('/user/tokens/verify');
  requireThat(verified.status === 'active', 'Cloudflare release token is not active');
  // This account-scoped read proves access to the existing production Worker; never create one.
  await get(`/accounts/${ACCOUNT}/workers/scripts/spock-site/settings`);
  return manifest;
}
export async function runRelease(
  repo: string, request: Request, cmd: Commands = commands, env: NodeJS.ProcessEnv = process.env,
  fetchHttp: (url: string, init: RequestInit) => Promise<Response> = fetch,
  wait: (ms: number) => Promise<unknown> = sleep,
) {
  if (request.action === 'verify-live') return verifyLive(resolve(request.artifact), request, fetchHttp, wait);
  if (request.action === 'preflight-auth') return preflightAuth(resolve(request.artifact), request, env, fetchHttp);
  if (request.action === 'deploy') await preflightAuth(resolve(request.artifact), request, env, fetchHttp);
  const manifest = executeRelease(repo, { ...request, action: request.action }, cmd, env);
  if (request.action === 'deploy') await verifyLive(resolve(request.artifact), request, fetchHttp, wait);
  return manifest;
}
export function parseRequest(args: string[]): Request {
  const [action, ...flags] = args;
  requireThat(action === 'stage' || action === 'verify' || action === 'deploy' || action === 'verify-live' || action === 'preflight-auth', 'usage: release-site.ts stage|verify|deploy|verify-live|preflight-auth --sha <full SHA> --version <X.Y.0> --artifact <directory>');
  const options = new Map<string, string>();
  for (let i = 0; i < flags.length; i += 2) {
    const key = flags[i]!;
    const value = flags[i + 1];
    requireThat(['--sha', '--version', '--artifact'].includes(key) && value && !value.startsWith('--') && !options.has(key), `invalid or duplicate argument: ${key}`);
    options.set(key, value);
  }
  const release = identity(options.get('--sha'), options.get('--version'));
  const artifact = options.get('--artifact');
  requireThat(artifact, '--artifact is required');
  return { ...release, action, artifact };
}
if (import.meta.main) {
  try {
    const repo = fileURLToPath(new URL('../../', import.meta.url));
    const request = parseRequest(process.argv.slice(2));
    console.log(JSON.stringify(await runRelease(repo, request)));
  } catch (error) {
    console.error(`release-site: ${error instanceof Error ? error.message : error}`);
    process.exitCode = 1;
  }
}
