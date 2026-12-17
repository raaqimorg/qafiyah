import { err, ok, type Result } from 'neverthrow';

export function runCargoBin(bin: string): Result<string, string> {
  const output = Bun.spawnSync(['cargo', 'run', '--quiet', '-p', 'qafiyah-api', '--bin', bin]);
  const decoder = new TextDecoder();
  if (output.exitCode !== 0) return err(decoder.decode(output.stderr));
  return ok(`${decoder.decode(output.stdout).trim()}\n`);
}
