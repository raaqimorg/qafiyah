import { Option, Schema, Stream } from 'effect';

const count = (value: number) => value.toLocaleString('en-US');

const IndexerProgress = Schema.fromJsonString(
  Schema.Struct({
    stage: Schema.Literal('progress'),
    index_name: Schema.String,
    indexed_count: Schema.Number,
    total_count: Schema.Number,
  })
);

const decodeIndexerProgress = Schema.decodeUnknownOption(IndexerProgress);

export function indexerProgress(line: string): string | undefined {
  if (!line.startsWith('{')) return undefined;
  return Option.match(decodeIndexerProgress(line), {
    onNone: () => undefined,
    onSome: (event) =>
      `${event.index_name} ${count(event.indexed_count)} / ${count(event.total_count)}`,
  });
}

const CONTAINER_STATE = /^\s*Container (\S+)\s+([A-Z][a-z]+)\s*$/;
const DB_INIT = /\[db-init\] (.+?)(?:\.\.\.)?\s*$/;
const SERVICE = /-([a-z]+)(?:-\d+)?$/;
const SETTLED = new Set(['healthy', 'running']);

const serviceOf = (container: string): string => SERVICE.exec(container)?.[1] ?? container;
const withoutPaths = (text: string): string => text.replaceAll(/\S*\/(\S+)/g, '$1');

export function composeProgress(): (line: string) => string | undefined {
  const states = new Map<string, string>();
  const describe = () =>
    [...states].map(([service, current]) => `${service} ${current}`).join(' · ');
  return (line) => {
    const container = CONTAINER_STATE.exec(line);
    if (container) {
      const [, name = '', state = ''] = container;
      states.set(serviceOf(name), state.toLowerCase());
      return describe();
    }
    const init = DB_INIT.exec(line);
    if (!init) return undefined;
    if (!SETTLED.has(states.get('db') ?? '')) states.set('db', withoutPaths(init[1] ?? ''));
    return describe();
  };
}

const BUILD_STEP = /^#\d+ \[\S+ (\S+)\s+(\d+)\/(\d+)\]/;

export function imageBuildProgress(line: string): string | undefined {
  const step = BUILD_STEP.exec(line);
  if (!step) return undefined;
  const [, stage, done, total] = step;
  return `building image, ${stage} step ${done}/${total}`;
}

const COMPILING = /^\s*Compiling (\S+) v/;

export function cargoProgress(): (line: string) => string | undefined {
  let crates = 0;
  return (line) => {
    const compiling = COMPILING.exec(line);
    if (!compiling) return undefined;
    crates += 1;
    return `compiling ${compiling[1]} · ${crates} crate${crates === 1 ? '' : 's'}`;
  };
}

export function fit(text: string, width: number): string {
  if (width <= 0) return '';
  return text.length <= width ? text : `${text.slice(0, width - 1)}…`;
}

export function elapsed(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  return minutes === 0 ? `${seconds}s` : `${minutes}m${seconds % 60}s`;
}

export const textLines = <E, R>(
  stream: Stream.Stream<Uint8Array, E, R>
): Stream.Stream<string, E, R> => stream.pipe(Stream.decodeText(), Stream.splitLines);
