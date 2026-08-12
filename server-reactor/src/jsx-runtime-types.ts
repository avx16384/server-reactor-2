/**
 * JSX type declarations for server-reactor.
 *
 * Core intrinsic elements: <seq>, <text>, <stream>, <htmlele>
 * HTML tags decompose to <htmlele tag="xxx" props={...}>children</htmlele>
 * Stdlib function components: <Json>, <Template>, <Dispatch>, <Route>, <File />, etc.
 */

import type { Writer, WriterNode } from './types.js'

export namespace JSX {
  export type Element = WriterNode

  export interface ElementAttributesProperty {
    props: {}
  }

  export interface ElementChildrenAttribute {
    children: {}
  }

  export interface IntrinsicElements {
    // Core intrinsic elements
    seq: { children?: any; key?: string | number }
    text: { content?: string; children?: any; key?: string | number }
    stream: { source?: import('./types.js').StreamSource | any; cachable?: boolean; async?: boolean; key?: string | number }
    custom: { write: import('./jsx-runtime.js').CustomWrite; children?: any; async?: boolean; key?: string | number }
    dynamic: { source: import('./types.js').ComponentSource; props?: Record<string, any>; treeCache?: boolean; cache?: boolean; cacheable?: boolean; cachable?: boolean; key?: string | number }
    htmlele: { tag?: string; props?: Record<string, any>; children?: any; key?: string | number }
    'ensure-response': { code?: number; status?: number; headers?: Record<string, string>; contentType?: string; type?: string; children?: any; key?: string | number }

    // HTML tags — sugar, decompose to <htmlele tag="xxx" props={...}>children</htmlele>
    // Using any to allow all HTML attributes on any tag
    [elem: string]: any
  }
}
