#!/usr/bin/env bun
/** Exercise the actual Vite Worker bundle without Cloudflare credentials or network. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ASSETS, OUTPUT } from './release-site';

export async function smokeWorker(root: string) {
  const workerRoot = join(root, OUTPUT, 'v0/workers/default');
  const config = JSON.parse(readFileSync(join(workerRoot, 'worker.config.json'), 'utf8'));
  const { default: worker } = await import(pathToFileURL(join(workerRoot, 'bundle', config.manifest.mainModule)).href);
  if (typeof worker?.fetch !== 'function') throw new Error('staged Worker has no fetch handler');
  const env = {
    ASSETS: {
      fetch(request: Request) {
        const path = new URL(request.url).pathname;
        if (path.includes('..') || path.includes('\\')) throw new Error('invalid asset path');
        return new Response(readFileSync(join(root, ASSETS, path)));
      },
    },
  };
  for (const path of ['/', '/try', '/book', '/install.md', '/install.sh']) {
    const response = await worker.fetch(new Request(`https://spock.leostera.dev${path}`), env);
    if (!(response instanceof Response) || response.status !== 200 || (await response.text()).length < 100) {
      throw new Error(`staged Worker smoke failed: ${path}`);
    }
  }
}
if (import.meta.main) {
  if (!process.argv[2]) throw new Error('usage: release-site-smoke.ts <artifact directory>');
  await smokeWorker(resolve(process.argv[2]));
}
