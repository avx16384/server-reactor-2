/**
 * Sub-session context registry — shared between center.ts and jsx-runtime.ts.
 *
 * Each <session id="xxx"> gets its own isolated HookContext that persists
 * across dispatches for the same sessionId. This module owns the global
 * registry so both the dispatch path and the rendering path can access it
 * without circular dependencies.
 */

import type { HookContext } from './types.js'

const subSessionContexts = new Map<string, HookContext>()
const childSessionIds = new Map<string, Set<string>>()

function linkParent(sessionId: string, parentSessionId?: string): void {
  if (!parentSessionId) return
  let children = childSessionIds.get(parentSessionId)
  if (!children) {
    children = new Set()
    childSessionIds.set(parentSessionId, children)
  }
  children.add(sessionId)
}

function unlinkParent(sessionId: string, parentSessionId?: string): void {
  if (!parentSessionId) return
  const children = childSessionIds.get(parentSessionId)
  if (!children) return
  children.delete(sessionId)
  if (children.size === 0) childSessionIds.delete(parentSessionId)
}

export function registerSessionContext(sessionId: string, context: HookContext): void {
  const prev = subSessionContexts.get(sessionId)
  if (prev?.parentSessionId !== context.parentSessionId) {
    unlinkParent(sessionId, prev?.parentSessionId)
    linkParent(sessionId, context.parentSessionId)
  }
  subSessionContexts.set(sessionId, context)
}

/**
 * Get or create a sub-session HookContext for the given sessionId.
 */
export function getSubSessionContext(sessionId: string, parentEvent: any, parentSessionId?: string): HookContext {
  let ctx = subSessionContexts.get(sessionId)
  if (!ctx) {
    ctx = {
      event: parentEvent,
      hookIndex: 0,
      stateSlots: [],
      effects: [],
      cleanups: [],
      memos: new Map(),
      refs: new Map(),
      providers: [],
      dirty: false,
      sessionId,
      parentSessionId,
      sessionValues: new Map(),
    }
    subSessionContexts.set(sessionId, ctx)
    linkParent(sessionId, parentSessionId)
  }
  // Always sync the event from parent
  if (ctx.parentSessionId !== parentSessionId) {
    unlinkParent(sessionId, ctx.parentSessionId)
    linkParent(sessionId, parentSessionId)
  }
  ctx.event = parentEvent
  ctx.hookIndex = 0
  ctx.sessionId = sessionId
  ctx.parentSessionId = parentSessionId
  if (!ctx.sessionValues) ctx.sessionValues = new Map()
  return ctx
}

export function getSessionContext(sessionId: string): HookContext | undefined {
  return subSessionContexts.get(sessionId)
}

export function hasSessionContext(sessionId: string): boolean {
  return subSessionContexts.has(sessionId)
}

export function listSessionChildren(sessionId: string): string[] {
  return Array.from(childSessionIds.get(sessionId) ?? [])
}

/**
 * Delete a sub-session context (for cleanup).
 */
export function deleteSubSession(sessionId: string): void {
  const ctx = subSessionContexts.get(sessionId)
  if (ctx) {
    for (const childId of listSessionChildren(sessionId)) {
      deleteSubSession(childId)
    }
    for (const cleanup of ctx.cleanups) {
      if (cleanup) cleanup()
    }
    unlinkParent(sessionId, ctx.parentSessionId)
    childSessionIds.delete(sessionId)
    subSessionContexts.delete(sessionId)
  }
}
