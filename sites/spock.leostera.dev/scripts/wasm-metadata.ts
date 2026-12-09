#!/usr/bin/env bun
import { fileURLToPath } from 'node:url';
import { wasmMetadata } from '../../../.github/scripts/release-site';

// The UI keeps version/commit; release verification additionally checks every served byte.
wasmMetadata(fileURLToPath(new URL('../../../', import.meta.url)));
