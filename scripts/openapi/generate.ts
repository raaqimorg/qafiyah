#!/usr/bin/env bun

import { runCargoBin } from '../lib/cargo';
import { writeOrCheckGeneratedFile } from '../lib/generated-file';

const OUT = 'apps/api/generated/openapi/openapi.json';

const output = runCargoBin('openapi-dump');
if (output.isErr()) {
  console.error(output.error);
  process.exit(1);
}

const rendered = output.value;
const paths = Object.keys((JSON.parse(rendered) as { paths?: object }).paths ?? {}).length;

process.exit(
  await writeOrCheckGeneratedFile({
    out: OUT,
    rendered,
    summary: `${paths} paths`,
    remedy: ['Run: bun run openapi:generate, then review the diff.'],
    check: process.argv.includes('--check'),
  })
);
