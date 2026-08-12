/**
 * Generic patch animation helpers for Partial patch/onmerge.
 *
 * usePatchMoveMerge() returns a client merge function that keeps keyed DOM
 * nodes, updates their attributes/content, reorders them, and applies a FLIP
 * transform animation. Use data-move-id by default.
 */

import type { PatchMoveMergeOptions } from 'server-reactor-html-stdui'
import { useDefaultTreePatchMergeModel, usePatchMoveMergeModel } from './animation-model.js'

export function usePatchMoveMerge(options: PatchMoveMergeOptions = {}): any {
  return usePatchMoveMergeModel(options).merge
}

export function useDefaultTreePatchMerge(options: PatchMoveMergeOptions = {}): any {
  return useDefaultTreePatchMergeModel(options).merge
}
