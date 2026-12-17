#!/usr/bin/env bun

import { dirname, join, relative, resolve } from 'node:path';

import { Effect, FileSystem, Schema } from 'effect';

import { extractSpecifiers } from '../lib/imports';
import { readJson } from '../lib/json';
import { reportViolations } from '../lib/report';
import { ROOT } from '../lib/root';
import { runScript } from '../lib/run-script';
import { walkFiles } from '../lib/walk';

const Dependencies = Schema.optionalKey(Schema.Record(Schema.String, Schema.String));

const PackageJson = Schema.Struct({
  dependencies: Dependencies,
  devDependencies: Dependencies,
  peerDependencies: Dependencies,
});

function classifyCrossApp(
  apps: readonly string[],
  spec: string,
  fromFile: string,
  ownApp: string
): string | undefined {
  const others = apps.filter((app) => app !== ownApp);
  const byName = others.find(
    (other) => spec === `@qafiyah/${other}` || spec.startsWith(`@qafiyah/${other}/`)
  );
  if (byName !== undefined) return byName;
  if (spec.startsWith('.')) {
    const resolved = resolve(dirname(fromFile), spec);
    return others.find((other) => {
      const siblingDir = join(ROOT, 'apps', other);
      return resolved === siblingDir || resolved.startsWith(`${siblingDir}/`);
    });
  }
  return others.find((other) => spec.includes(`apps/${other}/`) || spec.endsWith(`apps/${other}`));
}

const listApps = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const entries = yield* fs.readDirectory(join(ROOT, 'apps'));
  const apps = yield* Effect.filter(entries, (entry) =>
    fs.exists(join(ROOT, 'apps', entry, 'package.json'))
  );
  return apps.toSorted();
});

const scanSources = (apps: readonly string[]) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const perApp = yield* Effect.forEach(apps, (app) =>
      Effect.gen(function* () {
        const files = yield* walkFiles(join(ROOT, 'apps', app));
        const perFile = yield* Effect.forEach(files, (file) =>
          fs.readFileString(file).pipe(
            Effect.map((content) =>
              [...extractSpecifiers(content)].flatMap(({ spec }) => {
                const target = classifyCrossApp(apps, spec, file, app);
                return target === undefined
                  ? []
                  : [`${relative(ROOT, file)}: imports "${spec}" (apps/${target})`];
              })
            )
          )
        );
        return perFile.flat();
      })
    );
    return perApp.flat();
  });

const scanPackageJson = (apps: readonly string[]) =>
  Effect.forEach(apps, (app) =>
    readJson(PackageJson, join(ROOT, 'apps', app, 'package.json')).pipe(
      Effect.map((pkg) => {
        const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies };
        return apps
          .filter((other) => other !== app && deps[`@qafiyah/${other}`] !== undefined)
          .map((other) => `apps/${app}/package.json: declares dependency on @qafiyah/${other}`);
      })
    )
  ).pipe(Effect.map((lines) => lines.flat()));

runScript(
  Effect.gen(function* () {
    const apps = yield* listApps;
    const violations = [...(yield* scanPackageJson(apps)), ...(yield* scanSources(apps))];
    yield* reportViolations({
      title: 'Cross-app imports detected:',
      lines: violations,
      rule: [
        'Apps must not depend on sibling apps. Move shared constants to the root config.ts, or call across HTTP.',
      ],
      ok: 'No cross-app imports.',
    });
  })
);
