import { useClientFunction } from 'server-reactor-mix-html-streaming'
import type { PatchMoveMergeOptions } from 'server-reactor-html-stdui'

declare const __deps: Record<string, any>

export function usePatchMoveMergeModel(options: PatchMoveMergeOptions = {}) {
  const itemSelector = options.itemSelector || '[data-move-id]'
  const keyAttribute = options.keyAttribute || 'data-move-id'
  const moveAttribute = options.moveAttribute || 'data-stdui-move'
  const moveEnabled = options.moveEnabled ?? true
  const movedClass = options.movedClass || 'moved'
  const transition = options.transition || 'transform 260ms cubic-bezier(.2,.8,.2,1), box-shadow 260ms ease, background-color 260ms ease'
  const cleanupMs = options.cleanupMs ?? 300
  const merge = useClientFunction(function () {
    const el = arguments[0] as Element
    const html = arguments[1] as string
    const selector = __deps.itemSelector || '[data-move-id]'
    const keyAttr = __deps.keyAttribute || 'data-move-id'
    const moveAttr = __deps.moveAttribute || 'data-stdui-move'
    const defaultMove = __deps.moveEnabled !== false
    const moveClass = __deps.movedClass || 'moved'
    const moveTransition = __deps.transition || 'transform 260ms cubic-bezier(.2,.8,.2,1), box-shadow 260ms ease, background-color 260ms ease'
    const moveCleanupMs = Number(__deps.cleanupMs || 300)
    const before: Record<string, DOMRect> = {}

    function keyOf(node: Element | null): string {
      if (!node) return ''
      return node.getAttribute(keyAttr) || ''
    }

    function ownMoveSetting(node: Element): boolean | undefined {
      const value = node.getAttribute(moveAttr)
      if (value === 'off' || value === 'false' || value === '0') return false
      if (value === 'on' || value === 'true' || value === '1') return true
      return undefined
    }

    function moveAllowed(node: Element): boolean {
      let current: Element | null = node
      while (current) {
        const setting = ownMoveSetting(current)
        if (setting !== undefined) return setting
        if (current === el) break
        current = current.parentElement
      }
      return defaultMove
    }

    function compatible(a: Node, b: Node): boolean {
      if (a.nodeType !== b.nodeType) return false
      if (a.nodeType === 1 && b.nodeType === 1) {
        const ae = a as Element
        const be = b as Element
        if (ae.tagName !== be.tagName) return false
        const ak = keyOf(ae)
        const bk = keyOf(be)
        return !ak || !bk || ak === bk
      }
      return true
    }

    function syncAttrs(target: Element, source: Element): void {
      for (let i = target.attributes.length - 1; i >= 0; i--) {
        const name = target.attributes[i].name
        if (!source.hasAttribute(name)) target.removeAttribute(name)
      }
      for (const attr of Array.from(source.attributes)) {
        if (target.getAttribute(attr.name) !== attr.value) target.setAttribute(attr.name, attr.value)
      }
    }

    function keyedChildren(parent: Element): Map<string, Element> {
      const out = new Map<string, Element>()
      for (const child of Array.from(parent.children)) {
        const key = keyOf(child)
        if (key) out.set(key, child)
      }
      return out
    }

    function patchNode(target: Node, source: Node): Node {
      if (!compatible(target, source)) return source.cloneNode(true)
      if (target.nodeType === 3 || target.nodeType === 8) {
        if (target.nodeValue !== source.nodeValue) target.nodeValue = source.nodeValue
        return target
      }
      if (target.nodeType !== 1 || source.nodeType !== 1) return source.cloneNode(true)
      const targetEl = target as Element
      const sourceEl = source as Element
      syncAttrs(targetEl, sourceEl)
      patchChildren(targetEl, sourceEl)
      return targetEl
    }

    function patchChildren(target: Element, source: Element): void {
      const keyed = keyedChildren(target)
      const oldChildren = Array.from(target.childNodes)
      const nextChildren: Node[] = []
      let oldIndex = 0
      for (const sourceChild of Array.from(source.childNodes)) {
        let next: Node | undefined
        if (sourceChild.nodeType === 1) {
          const sourceEl = sourceChild as Element
          const key = keyOf(sourceEl)
          const oldKeyed = key ? keyed.get(key) : undefined
          if (oldKeyed) next = patchNode(oldKeyed, sourceEl)
        }
        if (!next) {
          while (oldIndex < oldChildren.length && nextChildren.includes(oldChildren[oldIndex])) oldIndex++
          const old = oldChildren[oldIndex]
          if (old && compatible(old, sourceChild)) {
            oldIndex++
            next = patchNode(old, sourceChild)
          } else {
            next = sourceChild.cloneNode(true)
          }
        }
        nextChildren.push(next)
      }
      target.replaceChildren(...nextChildren)
    }

    for (const node of Array.from(el.querySelectorAll(selector)) as HTMLElement[]) {
      const key = keyOf(node)
      if (key) before[key] = node.getBoundingClientRect()
    }

    const next = el.cloneNode(false) as HTMLElement
    next.innerHTML = html
    patchChildren(el, next)

    for (const node of Array.from(el.querySelectorAll(selector)) as HTMLElement[]) {
      if (!moveAllowed(node)) continue
      const key = keyOf(node)
      const prev = key ? before[key] : undefined
      if (!prev) continue
      const now = node.getBoundingClientRect()
      const dx = prev.left - now.left
      const dy = prev.top - now.top
      if (!dx && !dy) continue
      node.classList.add(moveClass)
      node.style.transition = 'none'
      node.style.transform = `translate(${dx}px, ${dy}px)`
      requestAnimationFrame(() => {
        node.style.transition = moveTransition
        node.style.transform = ''
        setTimeout(() => node.classList.remove(moveClass), moveCleanupMs)
      })
    }
  }, { itemSelector, keyAttribute, moveAttribute, moveEnabled, movedClass, transition, cleanupMs })

  return { itemSelector, keyAttribute, moveAttribute, moveEnabled, movedClass, transition, cleanupMs, merge }
}

export type PatchMoveMergeModel = ReturnType<typeof usePatchMoveMergeModel>

export function useDefaultTreePatchMergeModel(options: PatchMoveMergeOptions = {}) {
  return usePatchMoveMergeModel(options)
}

export type DefaultTreePatchMergeModel = ReturnType<typeof useDefaultTreePatchMergeModel>
