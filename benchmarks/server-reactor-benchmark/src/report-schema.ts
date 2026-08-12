export const BENCHMARK_REPORT_SCHEMA_VERSION = 10

export const BENCHMARK_REPORT_SCHEMA = {
  version: BENCHMARK_REPORT_SCHEMA_VERSION,
  name: 'server-reactor-benchmark-report',
  parityCommand: 'pnpm run test:reactor-all-runtimes',
  packageParityCommand: 'pnpm --filter server-reactor-benchmark test:all-runtimes',
  addedFields: [
    'summaries.runtimeCoverage',
    'summaries.runtimeRowHealth',
    'resourceMetrics[].processCount',
    'schema.parityCommand',
    'schema.packageParityCommand',
  ],
  fieldDescriptions: {
    'summaries.runtimeCoverage': 'Same-route coverage rows with expected, measured, missing, missingRoutes, and coverage values for each comparable runtime/framework.',
    'summaries.runtimeRowHealth': 'Benchmark row-health summary listing duplicate route/runtime rows and rows with errors, timeouts, or non-2xx responses.',
    'resourceMetrics[].processCount': 'Number of processes included in a resource metric. Child-process runtimes are sampled as a process tree when descendants exist.',
    'schema.parityCommand': 'Root workspace command that verifies the current all-runtime parity matrix.',
    'schema.packageParityCommand': 'Package-local command that delegates to the root all-runtime parity matrix.',
  },
}
