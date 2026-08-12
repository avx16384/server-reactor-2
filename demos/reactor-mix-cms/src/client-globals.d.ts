/**
 * Client-side runtime globals injected by server-reactor sidecar.
 * These are available in browser code inside useClientFunction() bodies.
 */

/** Legacy named server function proxy. New code should pass useServerFunction(fn) handles through __deps. */
declare const __server: Record<string, (...args: any[]) => Promise<any>>

/** Captured deps from useClientFunction's deps argument */
declare const __deps: Record<string, any>
