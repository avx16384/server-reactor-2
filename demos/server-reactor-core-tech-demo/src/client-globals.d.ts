declare const __deps: Record<string, any>

declare const __server: {
  saveDraft(input: { to: string; subject: string; body: string }): Promise<{ ok: boolean; id: string }>
  queueDraft(input: { id: string }): Promise<{ ok: boolean; queued: string }>
}

declare module 'virtual:farm-plugin-tricks/runtime' {
  export function compileTime<T>(getter: () => T): T
}
