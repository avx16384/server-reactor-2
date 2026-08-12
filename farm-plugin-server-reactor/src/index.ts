import type { JsPlugin } from '@farmfe/core'
import ts from 'typescript'
import { parseTs } from 'core-ast-ts'
import { hasClassDeclaration } from 'farm-plugin-di'

import {
  transformServerReactorJsx,
  transformReactorDi,
  type ServerReactorTransformOptions,
  type DiTransformOptions,
} from './transform.js'

export type {
  ServerReactorTransformOptions,
  ServerReactorTransformResult,
  ServerReactorTransformStats,
  DiTransformOptions,
  DiTransformResult,
} from './transform.js'
export { transformServerReactorJsx, transformReactorDi } from './transform.js'

export interface FarmPluginServerReactorOptions extends ServerReactorTransformOptions {
  extensions?: string[]
  di?: DiTransformOptions | false
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

const REACTOR_TAG_NAMES = new Set([
  'seq', 'text', 'stream', 'jsonobj', 'jsonprop', 'jsonarr', 'jsonitem',
  'ensure-response', 'custom', 'dynamic', 'htmlele', 'session', 'provider',
  'autowire', 'edge', 'island',
])

function hasReactorJsxNode(sourceFile: ts.SourceFile): boolean {
  let found = false
  const walk = (node: ts.Node): void => {
    if (found) return
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const name = node.tagName
      if (ts.isIdentifier(name) && REACTOR_TAG_NAMES.has(name.text)) {
        found = true
        return
      }
    }
    ts.forEachChild(node, walk)
  }
  walk(sourceFile)
  return found
}

export default function farmPluginServerReactor(
  options: FarmPluginServerReactorOptions = {},
): JsPlugin {
  const extensions = options.extensions ?? ['.tsx', '.jsx']
  const extPattern = `\\.(${extensions.map((ext) => escapeRegex(ext.slice(1))).join('|')})$`

  return {
    name: 'farm-plugin-server-reactor',

    transform: {
      filters: {
        resolvedPaths: [extPattern],
      },
      executor(param: any) {
        const id = param.resolvedPath
        let content = param.content
        if (typeof content !== 'string') return null

        const sourceFile = parseTs(content, id)

        let changed = false
        let sourceMap: string | undefined

        if (hasReactorJsxNode(sourceFile)) {
          const result = transformServerReactorJsx(content, id, options)
          if (result.changed) {
            content = result.code
            sourceMap = result.map
            changed = true
          }
        }

        if (options.di !== false && hasClassDeclaration(sourceFile)) {
          const diOptions = { importSource: 'di-system' as const, ...options.di }
          const diResult = transformReactorDi(content, id, diOptions)
          if (diResult.changed) {
            content = diResult.code
            sourceMap = diResult.map
            changed = true
          }
        }

        if (!changed) return null

        return {
          content,
          moduleType: param.moduleType,
          sourceMap,
        }
      },
    },
  }
}
