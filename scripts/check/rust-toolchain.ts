#!/usr/bin/env bun

import { Console, Effect, FileSystem, Predicate } from 'effect';

import { CheckFailed } from '../lib/errors';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';

const TOOLCHAIN_KEYS = new Set(['channel', 'components', 'targets', 'profile', 'path']);

const DOCKERFILES = [
  'apps/api/Dockerfile',
  'apps/mcp/Dockerfile',
  'apps/search-indexer/Dockerfile',
];

const asRecord = (value: unknown): Readonly<Record<string, unknown>> =>
  Predicate.isObject(value) && !Array.isArray(value) ? { ...value } : {};

const parseToml = (text: string) =>
  Effect.try({
    try: (): unknown => Bun.TOML.parse(text),
    catch: (error) =>
      new CheckFailed({ message: `rust-toolchain.toml does not parse: ${String(error)}` }),
  });

const driftOf = (channel: string, file: string, content: string): string | undefined => {
  const tag = /^FROM rust:([^\s-]+)/m.exec(content)?.[1];
  if (tag === undefined) return `${file}: no "FROM rust:<version>" line`;
  if (channel === tag || channel.startsWith(`${tag}.`)) return undefined;
  return `${file}: builds with rust ${tag}, but rust-toolchain.toml pins ${channel}`;
};

runScript(
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const toolchain = yield* fs.readFileString(`${ROOT}/rust-toolchain.toml`);
    const channel = /^channel\s*=\s*"([^"]+)"/m.exec(toolchain)?.[1];
    if (channel === undefined || channel === '') {
      return yield* new CheckFailed({ message: 'rust-toolchain.toml has no channel' });
    }
    const topLevel = asRecord(yield* parseToml(toolchain));
    const section = asRecord(topLevel['toolchain']);
    const unknownKeys = [
      ...Object.keys(topLevel).filter((key) => key !== 'toolchain'),
      ...Object.keys(section)
        .filter((key) => !TOOLCHAIN_KEYS.has(key))
        .map((key) => `toolchain.${key}`),
    ];
    if (unknownKeys.length > 0) {
      return yield* new CheckFailed({
        message: `rust-toolchain.toml has keys rustup ignores silently: ${unknownKeys.join(', ')}`,
      });
    }
    const drift = yield* Effect.forEach(DOCKERFILES, (file) =>
      fs
        .readFileString(`${ROOT}/${file}`)
        .pipe(Effect.map((content) => driftOf(channel, file, content)))
    );
    const lines = drift.filter((line): line is string => line !== undefined);
    if (lines.length > 0) {
      return yield* new CheckFailed({
        message: [
          'Rust versions disagree:\n',
          ...lines.map((line) => `  ${line}`),
          '\nUpdate the Dockerfile tag and rust-toolchain.toml together.\n',
        ].join('\n'),
      });
    }
    yield* Console.log(
      `Rust ${channel} everywhere: rust-toolchain.toml and ${DOCKERFILES.length} images.`
    );
  })
);
