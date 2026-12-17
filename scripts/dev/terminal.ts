import { Clock, Console, Duration, Effect, Fiber, Option, Ref, Schedule } from 'effect';

import { elapsed, fit } from './progress';

const supportsColor = process.stdout.isTTY && process.env['NO_COLOR'] === undefined;
const ESC = String.fromCodePoint(27);
const paint = (code: number) => (text: string) =>
  supportsColor ? `${ESC}[${code}m${text}${ESC}[0m` : text;
export const dim = paint(2);
export const bold = paint(1);
export const green = paint(32);
export const red = paint(31);
export const yellow = paint(33);
export const cyan = paint(36);
export const magenta = paint(35);

export const formatMs = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

const SPINNER = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏'];
const SPINNER_MS = 100;

const write = (text: string) => Effect.sync(() => process.stdout.write(text));
const clearLine = write(`\r${ESC}[2K`);

const redrawLive = Ref.makeUnsafe<Option.Option<Effect.Effect<void>>>(Option.none());

export const say = (text: string) =>
  Effect.gen(function* () {
    const live = yield* Ref.get(redrawLive);
    if (Option.isSome(live)) yield* clearLine;
    yield* Console.log(text);
    if (Option.isSome(live)) yield* live.value;
  });

export type Stage = {
  readonly detail: (text: string) => Effect.Effect<void>;
  readonly end: Effect.Effect<void>;
  readonly clear: Effect.Effect<void>;
};

const QUIET_STAGE: Stage = {
  detail: () => Effect.void,
  end: Effect.void,
  clear: Effect.void,
};

export const startStage = (label: string, announce = true) =>
  Effect.gen(function* () {
    const prefix = `${bold('▶')} ${label}... `;
    if (!process.stdout.isTTY) {
      if (announce) yield* write(prefix);
      return QUIET_STAGE;
    }
    const started = yield* Clock.currentTimeMillis;
    const frame = yield* Ref.make(0);
    const detail = yield* Ref.make('');
    const draw = Effect.gen(function* () {
      const index = yield* Ref.getAndUpdate(frame, (value) => value + 1);
      const spinner = cyan(SPINNER[index % SPINNER.length] ?? '');
      const time = elapsed((yield* Clock.currentTimeMillis) - started);
      const room = (process.stdout.columns || 80) - label.length - time.length - 7;
      const text = yield* Ref.get(detail);
      const extra = text === '' ? '' : `  ${fit(text, room)}`;
      yield* write(`\r${ESC}[2K${spinner} ${label}${extra}  ${dim(time)}`);
    });
    yield* draw;
    yield* Ref.set(redrawLive, Option.some(draw));
    const spinning = yield* draw.pipe(
      Effect.repeat(Schedule.spaced(Duration.millis(SPINNER_MS))),
      Effect.forkScoped
    );
    const stop = Fiber.interrupt(spinning).pipe(Effect.andThen(Ref.set(redrawLive, Option.none())));
    const stage: Stage = {
      detail: (text) => Ref.set(detail, text),
      end: stop.pipe(Effect.andThen(write(`\r${ESC}[2K${prefix}`))),
      clear: stop.pipe(Effect.andThen(clearLine)),
    };
    return stage;
  });

export const timeSince = (started: number) =>
  Clock.currentTimeMillis.pipe(Effect.map((now) => dim(`(${formatMs(now - started)})`)));
