#!/usr/bin/env bun

import { Console, Effect, FileSystem, Schema } from 'effect';

import { queryDevDbJson } from '../lib/dev-db';
import { CheckFailed } from '../lib/errors';
import { runScript } from '../lib/run-script';

import { poetCases, PoetRow } from './poet-case-select';

const NAME_CASES = 300;
const NICKNAME_CASES = 40;
const OUTPUT_PATH = `${import.meta.dir}/poet-cases.json`;

const POETS_SQL = `
select coalesce(json_agg(row), '[]') from (
  select p.slug, p.name, p.nickname, coalesce(s.poem_count, 0) as "poemCount", md5(p.slug) as "sortKey"
  from poets p left join poet_stats s on s.id = p.id
  where not p.is_hidden
) row`;

runScript(
  Effect.gen(function* () {
    const poets = yield* queryDevDbJson(Schema.Array(PoetRow), POETS_SQL);
    const { names, nicknames } = poetCases(poets, NAME_CASES, NICKNAME_CASES);
    if (names.length < NAME_CASES || nicknames.length < NICKNAME_CASES) {
      return yield* new CheckFailed({
        message: `only ${names.length} names and ${nicknames.length} nicknames qualify`,
      });
    }
    const fs = yield* FileSystem.FileSystem;
    yield* fs.writeFileString(
      OUTPUT_PATH,
      `${JSON.stringify([...names, ...nicknames], null, 2)}\n`
    );
    yield* Console.log(`${names.length} names and ${nicknames.length} nicknames written`);
  })
);
