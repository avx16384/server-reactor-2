/**
 * Writer Executor — simplified with standard Writer interface.
 *
 * Since each Writer node implements `write(ctx)` and `execute(ctx)`,
 * the executor just delegates. This file re-exports the helpers
 * from jsx-runtime for backward compatibility.
 */

export {
  executeToString,
  executeWriter,
  executeWriterAsync,
} from './jsx-runtime.js'
