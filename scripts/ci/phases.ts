import { Result } from 'effect';

export type Task = {
  readonly name: string;
  readonly cmd: readonly string[];
  readonly advisory?: boolean;
};

export type Phase = {
  readonly name: string;
  readonly tasks: readonly Task[];
  readonly kind: 'parallel' | 'docker';
};

export type PhaseSelection = {
  readonly phase?: string;
  readonly noDocker: boolean;
  readonly dockerOnly: boolean;
};

const isDocker = (phase: Phase): boolean => phase.kind === 'docker';

export function selectPhases(
  phases: readonly Phase[],
  selection: PhaseSelection
): Result.Result<readonly Phase[], string> {
  if (selection.noDocker && selection.dockerOnly) {
    return Result.fail('--no-docker and --docker-only exclude each other');
  }
  const excluded = (phase: Phase): string | undefined => {
    if (selection.noDocker && isDocker(phase)) return '--no-docker';
    if (selection.dockerOnly && !isDocker(phase)) return '--docker-only';
    return undefined;
  };
  if (selection.phase !== undefined) {
    const wanted = selection.phase;
    const found = phases.find((phase) => phase.name === wanted);
    if (found === undefined) {
      const known = phases.map((phase) => phase.name).join(', ');
      return Result.fail(`unknown phase "${wanted}", expected one of ${known}`);
    }
    const reason = excluded(found);
    if (reason !== undefined) return Result.fail(`phase "${wanted}" is excluded by ${reason}`);
    return Result.succeed([found]);
  }
  return Result.succeed(phases.filter((phase) => excluded(phase) === undefined));
}
