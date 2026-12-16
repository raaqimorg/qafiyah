module.exports = {
  forbidden: [
    {
      name: 'not-to-test',
      comment: 'Production code must not import test files.',
      severity: 'error',
      from: { pathNot: '\\.(test|spec)\\.[tj]sx?$' },
      to: { path: '\\.(test|spec)\\.[tj]sx?$' },
    },
    {
      name: 'no-circular',
      comment: 'Circular imports are forbidden.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: {
      path: [
        'node_modules',
        '\\.turbo',
        'dist',
        'build',
        'coverage',
        '\\.astro',
        'apps/web/\\.astro',
      ],
    },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ['exports'],
      conditionNames: ['import', 'require', 'node', 'default', 'types'],
      mainFields: ['module', 'main', 'types', 'typings'],
    },
    reporterOptions: {
      text: { highlightFocused: true },
    },
  },
};
