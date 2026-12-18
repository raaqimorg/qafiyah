import ts from 'typescript';

export type Violation = { readonly line: number; readonly rule: string };

const FORBIDDEN_IMPORTS: Readonly<Record<string, string>> = {
  neverthrow: 'import neverthrow: return a typed Effect error instead',
  fs: 'import node:fs: use FileSystem from effect',
  'node:fs': 'import node:fs: use FileSystem from effect',
  'fs/promises': 'import node:fs/promises: use FileSystem from effect',
  'node:fs/promises': 'import node:fs/promises: use FileSystem from effect',
  child_process: 'import node:child_process: use scripts/lib/command.ts',
  'node:child_process': 'import node:child_process: use scripts/lib/command.ts',
};

const FORBIDDEN_MEMBERS: Readonly<Record<string, string>> = {
  'process.exit': 'process.exit: fail the Effect, runScript sets the exit code',
  'process.exitCode': 'process.exitCode: fail the Effect, runScript sets the exit code',
  'process.kill': 'process.kill: kill through a child process handle',
  'process.on': 'process.on: runScript handles signals',
  'Bun.spawn': 'Bun.spawn: use scripts/lib/command.ts',
  'Bun.spawnSync': 'Bun.spawnSync: use scripts/lib/command.ts',
  'Bun.$': 'Bun.$: use scripts/lib/command.ts',
  'Bun.file': 'Bun.file: use FileSystem from effect',
  'Bun.write': 'Bun.write: use FileSystem from effect',
  'Bun.sleep': 'Bun.sleep: use Effect.sleep',
  'JSON.parse': 'JSON.parse: decode with Schema.fromJsonString',
  'Promise.all': 'Promise.all: use Effect.all',
  'Promise.race': 'Promise.race: use Effect.race',
  'Promise.resolve': 'Promise.resolve: use Effect.succeed',
  'Promise.reject': 'Promise.reject: use Effect.fail',
};

const FORBIDDEN_GLOBAL_CALLS: Readonly<Record<string, string>> = {
  fetch: 'fetch: use HttpClient from effect/http',
  setTimeout: 'setTimeout: use Effect.sleep',
  setInterval: 'setInterval: use Effect.repeat with a Schedule',
};

const TEST_RULES = ['import neverthrow', 'throw', 'try', 'process.'] as const;

const memberName = (node: ts.PropertyAccessExpression): string =>
  `${node.expression.getText()}.${node.name.text}`;

const isRunScriptCall = (statement: ts.Statement): boolean =>
  ts.isExpressionStatement(statement) &&
  ts.isCallExpression(statement.expression) &&
  ts.isIdentifier(statement.expression.expression) &&
  statement.expression.expression.text === 'runScript';

const isDeclaration = (statement: ts.Statement): boolean =>
  ts.isImportDeclaration(statement) ||
  ts.isExportDeclaration(statement) ||
  ts.isFunctionDeclaration(statement) ||
  ts.isClassDeclaration(statement) ||
  ts.isTypeAliasDeclaration(statement) ||
  ts.isInterfaceDeclaration(statement) ||
  ts.isVariableStatement(statement);

const hasAsyncModifier = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) &&
  (ts.getModifiers(node) ?? []).some((modifier) => modifier.kind === ts.SyntaxKind.AsyncKeyword);

function nodeViolation(node: ts.Node): string | undefined {
  if (ts.isThrowStatement(node)) return 'throw: return yield* a typed error';
  if (ts.isTryStatement(node)) return 'try: use Effect.try or Effect.catch';
  if (ts.isAwaitExpression(node)) return 'await: use yield* inside Effect.gen';
  if (hasAsyncModifier(node)) return 'async function: return an Effect';
  if (ts.isNewExpression(node) && node.expression.getText() === 'Promise') {
    return 'new Promise: use Effect.async or Effect.callback';
  }
  if (ts.isPropertyAccessExpression(node)) {
    const name = memberName(node);
    if (FORBIDDEN_MEMBERS[name] !== undefined) return FORBIDDEN_MEMBERS[name];
    if (node.expression.getText() === 'console') return 'console: use Console from effect';
    if (node.name.text === 'then' && ts.isCallExpression(node.parent)) {
      return '.then: chain Effects with yield* or Effect.flatMap';
    }
  }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    return FORBIDDEN_GLOBAL_CALLS[node.expression.text];
  }
  if (
    (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
    node.moduleSpecifier !== undefined &&
    ts.isStringLiteral(node.moduleSpecifier)
  ) {
    return FORBIDDEN_IMPORTS[node.moduleSpecifier.text];
  }
  return undefined;
}

function entryViolations(source: ts.SourceFile, isEntry: boolean): readonly Violation[] {
  const lineOf = (node: ts.Node): number =>
    source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
  const runCalls = source.statements.filter(isRunScriptCall);
  const loose = source.statements.filter(
    (statement) => !isDeclaration(statement) && !isRunScriptCall(statement)
  );
  const looseViolations = loose.map((statement) => ({
    line: lineOf(statement),
    rule: 'top-level statement: put it inside the Effect that runScript runs',
  }));
  if (!isEntry) {
    return [
      ...looseViolations,
      ...runCalls.map((call) => ({
        line: lineOf(call),
        rule: 'runScript in a module without the #!/usr/bin/env bun line: only entry points run',
      })),
    ];
  }
  if (runCalls.length !== 1) {
    return [
      ...looseViolations,
      { line: 1, rule: 'entry point: call runScript(...) exactly once at the top level' },
    ];
  }
  return looseViolations;
}

export function findViolations(path: string, text: string): readonly Violation[] {
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const isTest = path.endsWith('.test.ts');
  const found: Violation[] = [];
  const visit = (node: ts.Node): void => {
    const rule =
      isTest && ts.isTryStatement(node) && node.catchClause === undefined
        ? undefined
        : nodeViolation(node);
    const testAllowed = rule !== undefined && !TEST_RULES.some((prefix) => rule.startsWith(prefix));
    if (rule !== undefined && !(isTest && testAllowed)) {
      found.push({
        line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
        rule,
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  if (isTest) return found;
  return [...found, ...entryViolations(source, text.startsWith('#!/usr/bin/env bun'))];
}
