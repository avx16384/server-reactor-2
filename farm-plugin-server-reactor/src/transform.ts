import MagicString from 'magic-string'
import ts from 'typescript'
import { parseTs } from 'core-ast-ts'

export interface ServerReactorTransformOptions {
  /** Import source for writer factories. Default: 'server-reactor' */
  importSource?: string
  /** Prefix for generated local helper names. Default: '__sr' */
  helperPrefix?: string
}

export interface ServerReactorTransformStats {
  rewrittenTags: number
  loweredServerFunctions: number
  transferredServerCalls: number
}

export interface ServerReactorTransformResult {
  changed: boolean
  code: string
  map: string
  stats: ServerReactorTransformStats
}

type FactoryName =
  | 'seq'
  | 'StaticWriter'
  | 'textWriter'
  | 'streamWriter'
  | 'customWriter'
  | 'jsonObjWriter'
  | 'jsonPropWriter'
  | 'jsonArrWriter'
  | 'jsonItemWriter'
  | 'ensureResponseWriter'

interface AttrInfo {
  name: string
  value: string
  staticValue?: string | boolean | number | null
}

interface AttrValue {
  source: string
  staticValue?: string | boolean | number | null
}

interface ChildEntry {
  source: string
  needsNormalize: boolean
  staticText?: string
}

interface HtmlTemplateSlot {
  source: string
  kind: 'writer' | 'expr'
  asyncCapable: boolean
}

interface HtmlTemplate {
  parts: string[]
  slots: HtmlTemplateSlot[]
}

interface EmitState {
  source: string
  sourceFile: ts.SourceFile
  prefix: string
  usedFactories: Set<FactoryName>
  needsChildrenHelper: boolean
  needsOneChildHelper: boolean
  needsEscapeHtmlHelper: boolean
}

interface ServerFunctionBinding {
  localName: string
}

const FACTORY_ALIASES: Record<FactoryName, string> = {
  seq: 'seq',
  StaticWriter: 'StaticWriter',
  textWriter: 'textWriter',
  streamWriter: 'streamWriter',
  customWriter: 'customWriter',
  jsonObjWriter: 'jsonObjWriter',
  jsonPropWriter: 'jsonPropWriter',
  jsonArrWriter: 'jsonArrWriter',
  jsonItemWriter: 'jsonItemWriter',
  ensureResponseWriter: 'ensureResponseWriter',
}

const SUPPORTED_TAGS = new Set([
  'seq',
  'text',
  'stream',
  'jsonobj',
  'jsonprop',
  'jsonarr',
  'jsonitem',
  'ensure-response',
])

const REACTOR_INTRINSIC_TAGS = new Set([
  ...SUPPORTED_TAGS,
  'custom',
  'dynamic',
  'htmlele',
  'session',
  'provider',
  'autowire',
  'edge',
  'island',
])

export function transformServerReactorJsx(
  source: string,
  filename: string,
  options: ServerReactorTransformOptions = {},
): ServerReactorTransformResult {
  const sourceFile = parseTs(source, filename)
  const magic = new MagicString(source, { filename })
  const prefix = options.helperPrefix ?? '__sr'
  const state: EmitState = {
    source,
    sourceFile,
    prefix,
    usedFactories: new Set(),
    needsChildrenHelper: false,
    needsOneChildHelper: false,
    needsEscapeHtmlHelper: false,
  }

  let rewrittenTags = 0
  const serverFunctionBindings = collectServerFunctionBindings(sourceFile)
  const serverFunctionNames = new Set(serverFunctionBindings.map(binding => binding.localName))
  let loweredServerFunctions = 0
  let unwrappedServerMarkers = 0
  let transferredServerCalls = 0

  function visit(node: ts.Node, ancestors: ts.Node[]): void {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'server$' &&
      node.arguments.length === 1 &&
      isFunctionLikeServerTarget(node.arguments[0]) &&
      isInsideClientFunction(ancestors)
    ) {
      const fn = node.arguments[0]
      magic.remove(node.expression.getStart(sourceFile), fn.getStart(sourceFile))
      magic.remove(fn.end, node.end)
      unwrappedServerMarkers++
    }

    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      serverFunctionNames.has(node.expression.text) &&
      isInsideClientFunction(ancestors)
    ) {
      magic.overwrite(
        node.expression.getStart(sourceFile),
        node.expression.end,
        `__deps.${node.expression.text}`,
      )
      transferredServerCalls++
    }

    if (ts.isCallExpression(node) && isClientFunctionCall(node)) {
      const serverDeps = collectServerFunctionCalls(node.arguments[0], serverFunctionNames)
      if (serverDeps.length > 0) addClientFunctionDeps(magic, sourceFile, node, serverDeps)
    }

    if (isJsxTagNode(node) && canRewriteNode(node, ancestors, state)) {
      const emitted = emitJsxNode(node, state)
      if (emitted) {
        magic.overwrite(node.getStart(sourceFile), node.end, emitted)
        rewrittenTags++
        return
      }
    }

    node.forEachChild(child => visit(child, [...ancestors, node]))
  }

  visit(sourceFile, [])

  if (rewrittenTags === 0 && loweredServerFunctions === 0 && unwrappedServerMarkers === 0 && transferredServerCalls === 0) {
    return { changed: false, code: source, map: '', stats: { rewrittenTags, loweredServerFunctions, transferredServerCalls } }
  }

  const importSource = options.importSource ?? 'server-reactor'
  magic.appendRight(findImportInsertPos(sourceFile, source), buildImportAndHelpers(state, importSource))

  return {
    changed: true,
    code: magic.toString(),
    map: magic.generateMap({ hires: true }).toString(),
    stats: { rewrittenTags, loweredServerFunctions, transferredServerCalls },
  }
}

function collectServerFunctionBindings(sourceFile: ts.SourceFile): ServerFunctionBinding[] {
  const bindings: ServerFunctionBinding[] = []
  const visit = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node)) {
      const binding = readServerFunctionBinding(node)
      if (binding) bindings.push(binding)
    }
    node.forEachChild(visit)
  }
  visit(sourceFile)
  return bindings
}

function readServerFunctionBinding(node: ts.VariableDeclaration): ServerFunctionBinding | null {
  if (!ts.isIdentifier(node.name) || !node.initializer || !ts.isCallExpression(node.initializer)) return null
  const call = node.initializer
  if (!ts.isIdentifier(call.expression)) return null
  if (call.expression.text !== 'useServerFunction' && call.expression.text !== 'useServerEventHandler') return null
  return { localName: node.name.text }
}

function isClientFunctionCall(node: ts.CallExpression): boolean {
  const expression = node.expression
  return ts.isIdentifier(expression) && (expression.text === 'useClientFunction' || expression.text === 'client')
}

function collectServerFunctionCalls(node: ts.Node | undefined, serverFunctionNames: Set<string>): string[] {
  if (!node) return []
  const names = new Set<string>()
  const visit = (child: ts.Node): void => {
    if (ts.isCallExpression(child) && ts.isIdentifier(child.expression) && serverFunctionNames.has(child.expression.text)) {
      names.add(child.expression.text)
    }
    child.forEachChild(visit)
  }
  visit(node)
  return Array.from(names)
}

function addClientFunctionDeps(
  magic: MagicString,
  sourceFile: ts.SourceFile,
  node: ts.CallExpression,
  names: string[],
): void {
  const firstArg = node.arguments[0]
  if (!firstArg || names.length === 0) return
  const secondArg = node.arguments[1]
  if (!secondArg) {
    magic.appendLeft(getClientFunctionFirstArgEnd(firstArg), `, { ${names.join(', ')} }`)
    return
  }
  if (ts.isObjectLiteralExpression(secondArg)) {
    const existing = new Set<string>()
    for (const prop of secondArg.properties) {
      if (ts.isShorthandPropertyAssignment(prop)) existing.add(prop.name.text)
      else if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) existing.add(prop.name.text)
    }
    const missing = names.filter(name => !existing.has(name))
    if (missing.length === 0) return
    const insert = secondArg.properties.length > 0 ? `, ${missing.join(', ')}` : ` ${missing.join(', ')} `
    magic.appendLeft(secondArg.end - 1, insert)
    return
  }
  magic.overwrite(
    secondArg.getStart(sourceFile),
    secondArg.end,
    `Object.assign({}, ${secondArg.getText(sourceFile)}, { ${names.join(', ')} })`,
  )
}

function getClientFunctionFirstArgEnd(firstArg: ts.Expression): number {
  if (
    ts.isCallExpression(firstArg) &&
    ts.isIdentifier(firstArg.expression) &&
    firstArg.expression.text === 'server$' &&
    firstArg.arguments.length === 1 &&
    isFunctionLikeServerTarget(firstArg.arguments[0])
  ) {
    return firstArg.arguments[0].end
  }
  return firstArg.end
}

function isFunctionLikeServerTarget(node: ts.Node): boolean {
  return ts.isArrowFunction(node) || ts.isFunctionExpression(node)
}

function isInsideClientFunction(ancestors: ts.Node[]): boolean {
  return ancestors.some(node => {
    if (!ts.isCallExpression(node)) return false
    const expression = node.expression
    return ts.isIdentifier(expression) && (expression.text === 'useClientFunction' || expression.text === 'client')
  })
}

function isJsxTagNode(node: ts.Node): node is ts.JsxElement | ts.JsxSelfClosingElement {
  return ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)
}

function canRewriteNode(node: ts.JsxElement | ts.JsxSelfClosingElement, ancestors: ts.Node[], state: EmitState): boolean {
  const tag = getNodeTagName(node, state.sourceFile)
  if (!tag || !isOptimizableTag(tag)) return false

  for (const ancestor of ancestors) {
    if (isJsxTagNode(ancestor)) {
      const ancestorTag = getNodeTagName(ancestor, state.sourceFile)
      if (ancestorTag && isOptimizableTag(ancestorTag)) return false
    }
  }

  const parent = ancestors[ancestors.length - 1]
  if ((parent && (ts.isJsxElement(parent) || ts.isJsxFragment(parent)))) {
    return false
  }

  return true
}

function emitJsxNode(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  const tag = getNodeTagName(node, state.sourceFile)
  if (!tag) return null

  const attrs = getAttributes(node, state)
  if (!attrs) return null
  if (attrs.has('key') || attrs.has('ref')) return null

  switch (tag) {
    case 'seq':
      return emitSeq(node, attrs, state)
    case 'text':
      return emitText(node, attrs, state)
    case 'stream':
      return emitStream(attrs, state)
    case 'jsonobj':
      return emitJsonObj(node, attrs, state)
    case 'jsonprop':
      return emitJsonProp(node, attrs, state)
    case 'jsonarr':
      return emitJsonArr(node, attrs, state)
    case 'jsonitem':
      return emitJsonItem(node, attrs, state)
    case 'ensure-response':
      return emitEnsureResponse(node, attrs, state)
    default:
      if (isSafeHtmlTag(tag)) return emitHtmlTemplateWriter(tag, node, attrs, state)
      return null
  }
}

function emitSeq(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, [])) return null
  return `${useFactory(state, 'seq')}(${emitChildrenArg(node, state)})`
}

function emitText(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, ['content'])) return null
  const staticText = getStaticTextElementContent(node, state)
  if (staticText !== null) return `new ${useFactory(state, 'StaticWriter')}(${JSON.stringify(escapeHtml(staticText))})`
  const content = attrs.get('content')?.value ?? getSingleStaticTextChild(node, state)
  if (content === null) return null
  return `${useFactory(state, 'textWriter')}(${content})`
}

function emitStream(attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, ['source', 'cachable', 'cacheable', 'async'])) return null
  const source = attrs.get('source')?.value ?? 'undefined'
  const cacheable = attrs.get('cachable')?.value ?? attrs.get('cacheable')?.value ?? 'undefined'
  const asyncFlag = attrs.get('async')?.value ?? 'undefined'
  return `${useFactory(state, 'streamWriter')}(${source}, ${cacheable}, ${asyncFlag})`
}

function emitJsonObj(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, [])) return null
  const staticJson = emitStaticJsonString(node, state)
  if (staticJson !== null) return `new ${useFactory(state, 'StaticWriter')}(${JSON.stringify(staticJson)})`
  const json = emitJsonDirectStringExpression(node, state)
  if (json) return `${useFactory(state, 'customWriter')}(() => ${json}, [], false)`
  return `${useFactory(state, 'jsonObjWriter')}(${emitChildrenArg(node, state)})`
}

function emitJsonProp(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, ['name', 'value'])) return null
  const name = attrs.get('name')?.value ?? "''"
  const value = attrs.get('value')?.value
  if (value !== undefined) {
    return `${useFactory(state, 'jsonPropWriter')}(${name}, ${value})`
  }
  return `${useFactory(state, 'jsonPropWriter')}(${name}, undefined, ${emitOneChildArg(node, state)})`
}

function emitJsonArr(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, [])) return null
  const staticJson = emitStaticJsonString(node, state)
  if (staticJson !== null) return `new ${useFactory(state, 'StaticWriter')}(${JSON.stringify(staticJson)})`
  const json = emitJsonDirectStringExpression(node, state)
  if (json) return `${useFactory(state, 'customWriter')}(() => ${json}, [], false)`
  return `${useFactory(state, 'jsonArrWriter')}(${emitChildrenArg(node, state)})`
}

function emitJsonItem(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, ['value'])) return null
  const value = attrs.get('value')?.value
  if (value !== undefined) {
    return `${useFactory(state, 'jsonItemWriter')}(${value})`
  }
  return `${useFactory(state, 'jsonItemWriter')}(undefined, ${emitOneChildArg(node, state)})`
}

function emitEnsureResponse(node: ts.JsxElement | ts.JsxSelfClosingElement, attrs: Map<string, AttrInfo>, state: EmitState): string | null {
  if (hasUnexpectedAttrs(attrs, ['code', 'status', 'headers', 'contentType', 'type'])) return null

  const status = attrs.get('status')?.value ?? attrs.get('code')?.value
  const contentType = attrs.get('contentType')?.value ?? attrs.get('type')?.value
  const headers = attrs.get('headers')?.value
  const responseParts: string[] = []
  if (status !== undefined) responseParts.push(`status: Number(${status})`)
  if (contentType !== undefined) responseParts.push(`contentType: String(${contentType})`)
  if (headers !== undefined) responseParts.push(`headers: ${headers}`)
  const response = `{ ${responseParts.join(', ')} }`

  return `${useFactory(state, 'ensureResponseWriter')}(${response}, ${emitChildrenArg(node, state)})`
}

function emitHtmlTemplateWriter(
  tag: string,
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  attrs: Map<string, AttrInfo>,
  state: EmitState,
): string | null {
  const template = emitHtmlTemplate(tag, node, attrs, state)
  if (!template) return null
  if (template.slots.length === 0) return `new ${useFactory(state, 'StaticWriter')}(${JSON.stringify(template.parts.join(''))})`
  const writerChildren = template.slots.filter(slot => slot.kind === 'writer').map(slot => slot.source)
  return `${useFactory(state, 'customWriter')}(${emitCustomTemplateWriteFn(template, state)}, [${writerChildren.join(', ')}], false)`
}

function emitHtmlTemplate(
  tag: string,
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  attrs: Map<string, AttrInfo>,
  state: EmitState,
): HtmlTemplate | null {
  const attrTemplate = emitHtmlAttrsTemplate(attrs, state)
  if (attrTemplate === null) return null

  const template: HtmlTemplate = { parts: [''], slots: [] }
  addTemplateStatic(template, `<${tag}`)
  mergeTemplate(template, attrTemplate)

  if (ts.isJsxSelfClosingElement(node) || isSelfClosingHtmlTag(tag)) {
    addTemplateStatic(template, ' />')
    return template
  }

  addTemplateStatic(template, '>')
  for (const child of node.children) {
    if (ts.isJsxText(child)) {
      const text = child.getText(state.sourceFile)
      if (text.trim() !== '') addTemplateStatic(template, escapeHtml(text))
      continue
    }

    if (ts.isJsxExpression(child)) {
      if (child.expression) addTemplateWriterSlot(template, sliceNode(child.expression, state), false)
      continue
    }

    if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
      const childTag = getNodeTagName(child, state.sourceFile)
      const childAttrs = getAttributes(child, state)
      const childTemplate = childTag && childAttrs && isSafeHtmlTag(childTag)
        ? emitHtmlTemplate(childTag, child, childAttrs, state)
        : null
      if (childTemplate) {
        mergeTemplate(template, childTemplate)
      } else {
        const staticJson = childTag === 'jsonobj' || childTag === 'jsonarr'
          ? emitStaticJsonString(child, state)
          : null
        if (staticJson !== null) {
          addTemplateStatic(template, staticJson)
          continue
        }
        const emitted = emitJsxNode(child, state)
        addTemplateWriterSlot(template, emitted ?? sliceNode(child, state), emitted === null || isAsyncCapableJsxNode(child, state))
      }
      continue
    }

    if (ts.isJsxFragment(child)) {
      addTemplateWriterSlot(template, sliceNode(child, state), true)
    }
  }
  addTemplateStatic(template, `</${tag}>`)
  return template
}

function addTemplateStatic(template: HtmlTemplate, value: string): void {
  template.parts[template.parts.length - 1] += value
}

function addTemplateWriterSlot(template: HtmlTemplate, value: string, asyncCapable: boolean): void {
  template.slots.push({ source: value, kind: 'writer', asyncCapable })
  template.parts.push('')
}

function addTemplateExprSlot(template: HtmlTemplate, value: string): void {
  template.slots.push({ source: value, kind: 'expr', asyncCapable: false })
  template.parts.push('')
}

function mergeTemplate(target: HtmlTemplate, source: HtmlTemplate): void {
  addTemplateStatic(target, source.parts[0] ?? '')
  for (let i = 0; i < source.slots.length; i++) {
    const slot = source.slots[i]
    if (slot.kind === 'writer') addTemplateWriterSlot(target, slot.source, slot.asyncCapable)
    else addTemplateExprSlot(target, slot.source)
    addTemplateStatic(target, source.parts[i + 1] ?? '')
  }
}

function emitCustomTemplateWriteFn(template: HtmlTemplate, state: EmitState): string {
  if (template.slots.length === 0) return `() => ${emitTemplateExpression(template)}`

  const writerSlots = template.slots.filter(slot => slot.kind === 'writer')
  if (!writerSlots.some(slot => slot.asyncCapable)) {
    return `(children, ctx, write) => ${emitTemplateExpression(template)}`
  }

  const slotsName = helperName(state, 'slots')
  const slotWrites = writerSlots.map((_, i) => `write(children[${i}], ctx)`).join(', ')
  const expression = emitTemplateExpression(template, i => `${slotsName}[${i}]`)
  return `(children, ctx, write) => { const ${slotsName} = [${slotWrites}]; return ${slotsName}.some(value => value && typeof value.then === 'function') ? Promise.all(${slotsName}).then(${slotsName} => ${expression}) : ${expression} }`
}

function emitTemplateExpression(template: HtmlTemplate, slotRef: (index: number) => string = i => `write(children[${i}], ctx)`): string {
  const pieces: string[] = []
  let writerIndex = 0
  for (let i = 0; i < template.parts.length; i++) {
    if (template.parts[i]) pieces.push(JSON.stringify(template.parts[i]))
    if (i < template.slots.length) {
      const slot = template.slots[i]
      if (slot.kind === 'writer') {
        pieces.push(slotRef(writerIndex++))
      } else {
        pieces.push(`(${slot.source})`)
      }
    }
  }
  return pieces.length > 0 ? pieces.join(' + ') : '""'
}

function getAttributes(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  state: EmitState,
): Map<string, AttrInfo> | null {
  const opening = ts.isJsxElement(node) ? node.openingElement : node
  const attrs = new Map<string, AttrInfo>()

  for (const prop of opening.attributes.properties) {
    if (ts.isJsxSpreadAttribute(prop)) return null
    const name = prop.name.getText(state.sourceFile)
    const value = prop.initializer ? emitAttributeInitializer(prop.initializer, state) : { source: 'true', staticValue: true }
    if (value === null) return null
    attrs.set(name, { name, value: value.source, staticValue: value.staticValue })
  }

  return attrs
}

function emitAttributeInitializer(initializer: ts.JsxAttributeValue, state: EmitState): AttrValue | null {
  if (ts.isStringLiteral(initializer)) return { source: JSON.stringify(initializer.text), staticValue: initializer.text }
  if (ts.isJsxExpression(initializer)) {
    if (!initializer.expression) return { source: 'true', staticValue: true }
    return {
      source: sliceNode(initializer.expression, state),
      staticValue: getStaticExpressionValue(initializer.expression),
    }
  }
  if (ts.isJsxElement(initializer) || ts.isJsxSelfClosingElement(initializer)) {
    return { source: emitJsxNode(initializer, state) ?? sliceNode(initializer, state) }
  }
  return null
}

function emitChildrenArg(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string {
  const entries = mergeStaticTextEntries(emitChildEntriesForNode(node, state), state)
  const array = `[${entries.map(entry => entry.source).join(', ')}]`
  if (entries.some(entry => entry.needsNormalize)) {
    state.needsChildrenHelper = true
    state.usedFactories.add('textWriter')
    return `${helperName(state, 'reactorChildren')}(${array})`
  }
  return array
}

function emitOneChildArg(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string {
  const entries = mergeStaticTextEntries(emitChildEntriesForNode(node, state), state)
  if (entries.length === 1 && !entries[0].needsNormalize) return entries[0].source
  const array = `[${entries.map(entry => entry.source).join(', ')}]`
  state.needsChildrenHelper = true
  state.needsOneChildHelper = true
  state.usedFactories.add('textWriter')
  return `${helperName(state, 'reactorOneChild')}(${array})`
}

function emitChildrenArray(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string {
  return `[${mergeStaticTextEntries(emitChildEntriesForNode(node, state), state).map(entry => entry.source).join(', ')}]`
}

function emitChildEntriesForNode(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): ChildEntry[] {
  if (ts.isJsxSelfClosingElement(node)) return []

  const parts: ChildEntry[] = []
  for (const child of node.children) {
    parts.push(...emitChildEntries(child, state))
  }

  return parts
}

function emitChild(child: ts.JsxChild, state: EmitState): string | null {
  const entries = emitChildEntries(child, state)
  if (entries.length === 0) return null
  if (entries.length === 1) return entries[0].source
  return `[${entries.map(entry => entry.source).join(', ')}]`
}

function emitChildEntries(child: ts.JsxChild, state: EmitState): ChildEntry[] {
  if (ts.isJsxText(child)) {
    const text = child.getText(state.sourceFile)
    if (text.trim() === '') return []
    return [makeStaticTextEntry(text, state)]
  }

  if (ts.isJsxExpression(child)) {
    if (!child.expression) return []
    return [{ source: sliceNode(child.expression, state), needsNormalize: true }]
  }

  if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) {
    const flattenedSeq = emitFlattenedSeqChildren(child, state)
    if (flattenedSeq) return flattenedSeq
    const staticText = getStaticTextElementContent(child, state)
    if (staticText !== null) return [makeStaticTextEntry(staticText, state)]
    const emitted = emitJsxNode(child, state)
    return [{ source: emitted ?? sliceNode(child, state), needsNormalize: false }]
  }

  if (ts.isJsxFragment(child)) {
    return [{ source: sliceNode(child, state), needsNormalize: true }]
  }

  return []
}

function emitFlattenedSeqChildren(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): ChildEntry[] | null {
  const tag = getNodeTagName(node, state.sourceFile)
  if (tag !== 'seq') return null
  const attrs = getAttributes(node, state)
  if (!attrs || attrs.size > 0 || attrs.has('key') || attrs.has('ref')) return null
  return emitChildEntriesForNode(node, state)
}

function mergeStaticTextEntries(entries: ChildEntry[], state: EmitState): ChildEntry[] {
  const merged: ChildEntry[] = []
  let text = ''
  const flushText = () => {
    if (text !== '') {
      merged.push(makeStaticTextEntry(text, state))
      text = ''
    }
  }

  for (const entry of entries) {
    if (!entry.needsNormalize && entry.staticText !== undefined) {
      text += entry.staticText
      continue
    }
    flushText()
    merged.push(entry)
  }
  flushText()
  return merged
}

function makeStaticTextEntry(text: string, state: EmitState): ChildEntry {
  return {
    source: `new ${useFactory(state, 'StaticWriter')}(${JSON.stringify(escapeHtml(text))})`,
    needsNormalize: false,
    staticText: text,
  }
}

function getStaticTextElementContent(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  const tag = getNodeTagName(node, state.sourceFile)
  if (tag !== 'text') return null
  const attrs = getAttributes(node, state)
  if (!attrs || attrs.has('key') || attrs.has('ref') || hasUnexpectedAttrs(attrs, ['content'])) return null
  const attr = attrs.get('content')
  if (attr) return typeof attr.staticValue === 'string' ? attr.staticValue : null
  const childText = getSingleStaticTextChild(node, state)
  return childText === null ? null : JSON.parse(childText)
}

function emitStaticJsonString(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  const value = emitStaticJsonValue(node, state)
  return value === undefined ? null : JSON.stringify(value)
}

function emitStaticJsonValue(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): any {
  const tag = getNodeTagName(node, state.sourceFile)
  if (tag === 'jsonobj') return emitStaticJsonObjectValue(node, state)
  if (tag === 'jsonarr') return emitStaticJsonArrayValue(node, state)
  return undefined
}

function emitStaticJsonObjectValue(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): Record<string, any> | undefined {
  if (ts.isJsxSelfClosingElement(node)) return {}
  const obj: Record<string, any> = {}

  for (const child of getMeaningfulChildren(node, state)) {
    if (!isJsxTagNode(child) || getNodeTagName(child, state.sourceFile) !== 'jsonprop') return undefined
    const attrs = getAttributes(child, state)
    if (!attrs || hasUnexpectedAttrs(attrs, ['name', 'value'])) return undefined
    const name = attrs.get('name')?.staticValue
    if (typeof name !== 'string') return undefined
    const value = emitStaticJsonCarrierValue(child, attrs, state)
    if (value === undefined) return undefined
    obj[name] = value
  }

  return obj
}

function emitStaticJsonArrayValue(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): any[] | undefined {
  if (ts.isJsxSelfClosingElement(node)) return []
  const items: any[] = []

  for (const child of getMeaningfulChildren(node, state)) {
    if (!isJsxTagNode(child) || getNodeTagName(child, state.sourceFile) !== 'jsonitem') return undefined
    const attrs = getAttributes(child, state)
    if (!attrs || hasUnexpectedAttrs(attrs, ['value'])) return undefined
    const value = emitStaticJsonCarrierValue(child, attrs, state)
    if (value === undefined) return undefined
    items.push(value)
  }

  return items
}

function emitStaticJsonCarrierValue(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  attrs: Map<string, AttrInfo>,
  state: EmitState,
): any {
  const attr = attrs.get('value')
  if (attr) return attr.staticValue
  if (ts.isJsxSelfClosingElement(node)) return undefined
  const children = getMeaningfulChildren(node, state)
  if (children.length !== 1 || !isJsxTagNode(children[0])) return undefined
  return emitStaticJsonValue(children[0], state)
}

function emitJsonDirectStringExpression(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  const tag = getNodeTagName(node, state.sourceFile)
  if (tag === 'jsonobj') return emitJsonObjectStringExpression(node, state)
  if (tag === 'jsonarr') return emitJsonArrayStringExpression(node, state)
  return null
}

function emitJsonObjectStringExpression(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  if (ts.isJsxSelfClosingElement(node)) return JSON.stringify('{}')
  const parts: StringExprPart[] = []
  let staticPart = '{'
  const flushStatic = () => {
    if (staticPart !== '') {
      parts.push({ kind: 'static', value: staticPart })
      staticPart = ''
    }
  }

  const children = getMeaningfulChildren(node, state)
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (!isJsxTagNode(child)) return null
    const tag = getNodeTagName(child, state.sourceFile)
    if (tag !== 'jsonprop') return null
    const attrs = getAttributes(child, state)
    if (!attrs || hasUnexpectedAttrs(attrs, ['name', 'value'])) return null
    const name = attrs.get('name')?.staticValue
    if (typeof name !== 'string') return null
    const value = emitJsonPropValueStringExpression(child, attrs, state)
    if (value === null) return null
    staticPart += `${i > 0 ? ',' : ''}${JSON.stringify(name)}:`
    const literal = getStringLiteralValue(value)
    if (literal !== null) {
      staticPart += literal
    } else {
      flushStatic()
      parts.push({ kind: 'expr', value })
    }
  }
  staticPart += '}'
  flushStatic()

  return emitStringExpression(parts)
}

function emitJsonArrayStringExpression(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  if (ts.isJsxSelfClosingElement(node)) return JSON.stringify('[]')
  const parts: StringExprPart[] = []
  let staticPart = '['
  const flushStatic = () => {
    if (staticPart !== '') {
      parts.push({ kind: 'static', value: staticPart })
      staticPart = ''
    }
  }

  const children = getMeaningfulChildren(node, state)
  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    if (!isJsxTagNode(child)) return null
    const tag = getNodeTagName(child, state.sourceFile)
    if (tag !== 'jsonitem') return null
    const attrs = getAttributes(child, state)
    if (!attrs || hasUnexpectedAttrs(attrs, ['value'])) return null
    const value = emitJsonItemValueStringExpression(child, attrs, state)
    if (value === null) return null
    if (i > 0) staticPart += ','
    const literal = getStringLiteralValue(value)
    if (literal !== null) {
      staticPart += literal
    } else {
      flushStatic()
      parts.push({ kind: 'expr', value })
    }
  }
  staticPart += ']'
  flushStatic()

  return emitStringExpression(parts)
}

function emitJsonPropValueStringExpression(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  attrs: Map<string, AttrInfo>,
  state: EmitState,
): string | null {
  const attr = attrs.get('value')
  if (attr) return emitJsonValueAttrStringExpression(attr)
  return emitSingleNestedJsonStringExpression(node, state)
}

function emitJsonItemValueStringExpression(
  node: ts.JsxElement | ts.JsxSelfClosingElement,
  attrs: Map<string, AttrInfo>,
  state: EmitState,
): string | null {
  const attr = attrs.get('value')
  if (attr) return emitJsonValueAttrStringExpression(attr)
  return emitSingleNestedJsonStringExpression(node, state)
}

function emitJsonValueAttrStringExpression(attr: AttrInfo): string {
  if (attr.staticValue !== undefined) return JSON.stringify(JSON.stringify(attr.staticValue))
  return `JSON.stringify(${attr.value})`
}

function emitSingleNestedJsonStringExpression(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  if (ts.isJsxSelfClosingElement(node)) return null
  const children = getMeaningfulChildren(node, state)
  if (children.length !== 1 || !isJsxTagNode(children[0])) return null
  return emitJsonDirectStringExpression(children[0], state)
}

function getMeaningfulChildren(node: ts.JsxElement, state: EmitState): ts.JsxChild[] {
  return node.children.filter(child => {
    if (!ts.isJsxText(child)) return true
    return child.getText(state.sourceFile).trim() !== ''
  })
}

interface StringExprPart {
  kind: 'static' | 'expr'
  value: string
}

function emitStringExpression(parts: StringExprPart[]): string {
  if (parts.length === 0) return JSON.stringify('')
  if (parts.length === 1 && parts[0].kind === 'static') return JSON.stringify(parts[0].value)
  return `\`${parts.map(part => part.kind === 'static' ? escapeTemplateLiteral(part.value) : `\${${part.value}}`).join('')}\``
}

function escapeTemplateLiteral(value: string): string {
  return value.replace(/[\\`$]/g, ch => {
    switch (ch) {
      case '\\': return '\\\\'
      case '`': return '\\`'
      case '$': return '\\$'
      default: return ch
    }
  })
}

function getStringLiteralValue(source: string): string | null {
  try {
    const value = JSON.parse(source)
    return typeof value === 'string' ? value : null
  } catch {
    return null
  }
}

function getSingleStaticTextChild(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): string | null {
  if (ts.isJsxSelfClosingElement(node)) return "''"
  const meaningful = node.children.filter(child => {
    if (!ts.isJsxText(child)) return true
    return child.getText(state.sourceFile).trim() !== ''
  })
  if (meaningful.length === 0) return "''"
  if (meaningful.length !== 1 || !ts.isJsxText(meaningful[0])) return null
  return JSON.stringify(meaningful[0].getText(state.sourceFile))
}

function getNodeTagName(node: ts.JsxElement | ts.JsxSelfClosingElement, sourceFile: ts.SourceFile): string | null {
  const tagName = ts.isJsxElement(node)
    ? node.openingElement.tagName
    : node.tagName
  return tagName.getText(sourceFile)
}

function hasUnexpectedAttrs(attrs: Map<string, AttrInfo>, allowed: string[]): boolean {
  const allowSet = new Set(allowed)
  for (const name of attrs.keys()) {
    if (!allowSet.has(name)) return true
  }
  return false
}

function isOptimizableTag(tag: string): boolean {
  return SUPPORTED_TAGS.has(tag) || isSafeHtmlTag(tag)
}

function isAsyncCapableJsxNode(node: ts.JsxElement | ts.JsxSelfClosingElement, state: EmitState): boolean {
  const tag = getNodeTagName(node, state.sourceFile)
  if (!tag) return true
  if (tag === 'stream') {
    const attrs = getAttributes(node, state)
    const asyncValue = attrs?.get('async')?.staticValue
    return asyncValue !== false
  }
  if (isSafeHtmlTag(tag) || tag === 'seq' || tag === 'jsonobj' || tag === 'jsonarr' || tag === 'jsonprop' || tag === 'jsonitem' || tag === 'ensure-response') {
    if (ts.isJsxSelfClosingElement(node)) return false
    return node.children.some(child => {
      if (ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child)) return isAsyncCapableJsxNode(child, state)
      if (ts.isJsxFragment(child)) return true
      return false
    })
  }
  return !SUPPORTED_TAGS.has(tag)
}

function isSafeHtmlTag(tag: string): boolean {
  if (!/^[a-z][a-z0-9:-]*$/.test(tag)) return false
  return !REACTOR_INTRINSIC_TAGS.has(tag)
}

function emitHtmlAttrsTemplate(attrs: Map<string, AttrInfo>, state: EmitState): HtmlTemplate | null {
  const template: HtmlTemplate = { parts: [''], slots: [] }
  for (const attr of attrs.values()) {
    if (attr.name === 'key' || attr.name === 'ref') return null
    if (isRuntimeEventAttr(attr.name)) return null
    if (attr.name === 'style' && attr.staticValue === undefined) return null
    const value = attr.staticValue
    const attrName = normalizeHtmlAttrName(attr.name)
    if (value === undefined) {
      state.needsEscapeHtmlHelper = true
      const escapeName = helperName(state, 'escapeHtml')
      const valueName = helperName(state, 'attr')
      addTemplateExprSlot(
        template,
        `(() => { const ${valueName} = ${attr.value}; return ${valueName} == null || ${valueName} === false ? "" : ${valueName} === true ? ${JSON.stringify(` ${attrName}`)} : ${JSON.stringify(` ${attrName}="`)} + ${escapeName}(String(${valueName})) + "\\"" })()`,
      )
      continue
    }
    if (value === null || value === false) continue

    if (value === true) {
      addTemplateStatic(template, ` ${attrName}`)
    } else {
      addTemplateStatic(template, ` ${attrName}="${escapeHtml(String(value))}"`)
    }
  }
  return template
}

function normalizeHtmlAttrName(name: string): string {
  if (name === 'className') return 'class'
  if (name === 'charSet') return 'charset'
  if (name === 'htmlFor') return 'for'
  return name
}

function isRuntimeEventAttr(name: string): boolean {
  return /^on[A-Z]/.test(name)
}

function getStaticExpressionValue(expr: ts.Expression): string | boolean | number | null | undefined {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) return expr.text
  if (expr.kind === ts.SyntaxKind.TrueKeyword) return true
  if (expr.kind === ts.SyntaxKind.FalseKeyword) return false
  if (expr.kind === ts.SyntaxKind.NullKeyword) return null
  if (ts.isNumericLiteral(expr)) return Number(expr.text)
  if (
    ts.isPrefixUnaryExpression(expr) &&
    expr.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(expr.operand)
  ) {
    return -Number(expr.operand.text)
  }
  return undefined
}

function isSelfClosingHtmlTag(tag: string): boolean {
  return new Set([
    'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
    'link', 'meta', 'param', 'source', 'track', 'wbr',
  ]).has(tag)
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, ch => {
    switch (ch) {
      case '&': return '&amp;'
      case '<': return '&lt;'
      case '>': return '&gt;'
      case '"': return '&quot;'
      case "'": return '&#39;'
      default: return ch
    }
  })
}

function useFactory(state: EmitState, name: FactoryName): string {
  state.usedFactories.add(name)
  return helperName(state, FACTORY_ALIASES[name])
}

function helperName(state: EmitState, name: string): string {
  return `${state.prefix}_${name}`
}

function sliceNode(node: ts.Node, state: EmitState): string {
  return state.source.slice(node.getStart(state.sourceFile), node.end)
}

function findImportInsertPos(sourceFile: ts.SourceFile, source: string): number {
  let pos = source.startsWith('#!') ? source.indexOf('\n') + 1 : 0
  for (const stmt of sourceFile.statements) {
    if (ts.isImportDeclaration(stmt) || ts.isImportEqualsDeclaration(stmt)) {
      pos = stmt.end
    }
  }
  return pos
}

function buildImportAndHelpers(state: EmitState, importSource: string, needsServerFunctionHook = false): string {
  const imports = [...state.usedFactories].sort().map(factory => {
    return `${factory} as ${helperName(state, FACTORY_ALIASES[factory])}`
  })
  if (needsServerFunctionHook) imports.push(`useServerFunction as ${helperName(state, 'useServerFunction')}`)

  const chunks = imports.length > 0
    ? [`\nimport { ${imports.join(', ')} } from ${JSON.stringify(importSource)}\n`]
    : ['']

  if (state.needsChildrenHelper) {
    const childrenName = helperName(state, 'reactorChildren')
    const textWriterName = helperName(state, 'textWriter')
    chunks.push([
      `function ${childrenName}(children) {`,
      '  const nodes = []',
      '  const push = (child) => {',
      '    if (child === null || child === undefined || child === false) return',
      '    if (Array.isArray(child)) { for (const item of child) push(item); return }',
      `    if (typeof child === 'string' || typeof child === 'number') { nodes.push(${textWriterName}(String(child))); return }`,
      "    if (child && typeof child === 'object' && child.kind === 'seq' && Array.isArray(child.children)) { push(child.children); return }",
      "    if (child && typeof child === 'object' && typeof child.write === 'function') nodes.push(child)",
      '  }',
      '  push(children)',
      '  return nodes',
      '}',
      '',
    ].join('\n'))
  }

  if (state.needsOneChildHelper) {
    const oneChildName = helperName(state, 'reactorOneChild')
    const childrenName = helperName(state, 'reactorChildren')
    chunks.push([
      `function ${oneChildName}(children) {`,
      `  const nodes = ${childrenName}(children)`,
      '  return nodes.length === 1 ? nodes[0] : null',
      '}',
      '',
    ].join('\n'))
  }

  if (state.needsEscapeHtmlHelper) {
    const escapeName = helperName(state, 'escapeHtml')
    chunks.push([
      `function ${escapeName}(value) {`,
      `  return String(value).replace(/[&<>"']/g, ch => ch === '&' ? '&amp;' : ch === '<' ? '&lt;' : ch === '>' ? '&gt;' : ch === '"' ? '&quot;' : '&#39;')`,
      '}',
      '',
    ].join('\n'))
  }

  return chunks.join('')
}

export { transformDi as transformReactorDi, type DiTransformOptions, type DiTransformResult } from 'farm-plugin-di'
