/**
 * main.tsx — SpiderMonkey benchmark entry using TSX component model.
 *
 * Same component + hooks pattern as Node.js server-reactor apps.
 * ReactorCore handles JSX execution, zc-reactor-bridge handles SAB dispatch.
 *
 * Built by esbuild into main.pak.js (IIFE format).
 */

import {
  ComplexMemoryState,
  GridState,
  WebFormState,
  renderDataGridHTML,
} from '../../server-reactor-benchmark/src/shared'
import {
  BinaryReader,
  BinaryWriter,
  clearTimeout,
  Convert,
  Crypto,
  DateTime,
  detectRuntime,
  Dictionary,
  Directory,
  Environment,
  EventBus,
  File,
  Guid,
  HttpClient,
  IO,
  List,
  MathEx,
  Observable,
  Path,
  Process,
  Queue,
  Stack,
  StringBuilder,
  Task,
  TaskCompletionSource,
  TimeSpan,
  Worker,
  hostAsync,
  setTimeout,
  __onMessage,
} from 'server-reactor-mozjs-stdlib'

declare const globalThis: any
declare const ReactorCore: any
declare const ZcReactorBridge: any

const RC = (globalThis.ReactorCore?.default ?? globalThis.ReactorCore) ?? ReactorCore
const ZCB = (globalThis.ZcReactorBridge?.default ?? globalThis.ZcReactorBridge) ?? ZcReactorBridge

const { jsx: reactorJsx, StaticWriter, useRequest, useState, useRef, useMemo, useClientState } = RC
const { registerRoute, registerHtmlRoute } = ZCB

function jsx(type: any, props: Record<string, any> | null, ...children: any[]) {
  const nextProps = props ? { ...props } : {}
  if (children.length === 1) nextProps.children = children[0]
  else if (children.length > 1) nextProps.children = children
  return reactorJsx(type, nextProps)
}

function Json(data: any) {
  return { json: data }
}

function HtmlPage({ title, children }: { title: string; children?: any }) {
  return <seq>
    {new StaticWriter(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body>`)}
    {children}
    {new StaticWriter('</body></html>')}
  </seq>
}

function ScriptVar({ name, value }: { name: string; value: any }) {
  return <script>{`globalThis.${name} = ${JSON.stringify(value)};`}</script>
}

function Partial({ path, children }: { path: string; children?: any }) {
  return <section data-partial={path}>{children}</section>
}

function parseJsonBody(body: any): any {
  if (!body || typeof body !== 'string') return body || {}
  try { return JSON.parse(body) } catch { return {} }
}

function parseFormBody(input: any): Record<string, string> {
  if (!input) return {}
  if (typeof input === 'object') {
    const source = input.fields && typeof input.fields === 'object' ? input.fields : input
    const out: Record<string, string> = {}
    for (const key of Object.keys(source)) out[key] = String(source[key] ?? '')
    return out
  }

  let raw = String(input)
  if (raw.startsWith('"')) {
    try { raw = JSON.parse(raw) } catch {}
  }

  const out: Record<string, string> = {}
  for (const part of raw.split('&')) {
    if (!part) continue
    const eq = part.indexOf('=')
    const key = eq >= 0 ? part.slice(0, eq) : part
    const value = eq >= 0 ? part.slice(eq + 1) : ''
    out[decodeURIComponent(key.replace(/\+/g, ' '))] = decodeURIComponent(value.replace(/\+/g, ' '))
  }
  return out
}

function applyGridMutation(grid: GridState, path: string, query: Record<string, any>): boolean {
  if (path.endsWith('/add-row')) {
    grid.addRow()
    return true
  }
  if (path.endsWith('/remove-row')) {
    grid.removeRow()
    return true
  }
  if (path.endsWith('/change-cell')) {
    grid.changeCell(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/reorder-rows')) {
    grid.reorderRows(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/reorder-cols')) {
    grid.reorderColumns(Number(query.idx) || 0)
    return true
  }
  if (path.endsWith('/touch')) {
    grid.touch()
    return true
  }
  return false
}

function renderWebFormHTML(state: WebFormState): string {
  const view = state.view()
  const summary = view.sections.map(section =>
    `<li><strong>${section.name}</strong>: ${section.complete}/${section.total} complete, ${section.errors} errors</li>`
  ).join('')
  const history = view.history.map(entry =>
    `<li><strong>v${entry.version}</strong> ${entry.field} = ${entry.value}</li>`
  ).join('')
  const groups = view.fieldGroups.map(group => {
    const fields = group.fields.map(field => {
      let input = ''
      if (field.type === 'textarea') {
        input = `<textarea name="${field.name}">${field.value}</textarea>`
      } else if (field.type === 'select') {
        const options = (field.options || []).map(option =>
          `<option value="${option}"${option === field.value ? ' selected' : ''}>${option}</option>`
        ).join('')
        input = `<select name="${field.name}">${options}</select>`
      } else {
        input = `<input name="${field.name}" type="${field.type}" value="${field.value}">`
      }
      return `<div class="field"><label>${field.label}${field.required ? ' *' : ''}</label>${input}<div class="${field.error ? 'state error' : 'state'}">${field.error || (field.touched ? 'updated' : 'stable')}</div></div>`
    }).join('')
    return `<fieldset><legend>${group.name}</legend>${fields}</fieldset>`
  }).join('')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>WebForm benchmark</title>
  <style>
body{font-family:sans-serif;margin:0;background:#f6f7fb;color:#172033}.header{background:#19324d;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.25rem}.container{max-width:1180px;margin:1rem auto;padding:0 1rem 2rem}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:.75rem;margin-bottom:1rem}.card{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:.8rem}.card .value{font-size:1.25rem;font-weight:700;color:#19324d}.layout{display:grid;grid-template-columns:1fr 320px;gap:1rem;align-items:start}form,.side{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:1rem}fieldset{border:1px solid #e1e7f0;border-radius:6px;margin:0 0 1rem;padding:.75rem}legend{font-weight:700;color:#19324d;padding:0 .4rem}.field{display:grid;grid-template-columns:170px 1fr 120px;gap:.6rem;align-items:center;padding:.35rem 0;border-bottom:1px solid #eef2f7}.field:last-child{border-bottom:0}label{font-weight:600;color:#334155;font-size:.86rem}input,select,textarea{width:100%;border:1px solid #cbd5e1;border-radius:4px;padding:.45rem .55rem;font:inherit}textarea{min-height:54px;resize:vertical}.state{font-size:.78rem;color:#64748b}.error{color:#c2410c;font-weight:700}.actions{display:flex;gap:.6rem;align-items:center;margin-top:.75rem}button{background:#19324d;color:#fff;border:0;border-radius:4px;padding:.55rem .9rem;font-weight:700;cursor:pointer}.history{margin:0;padding:0;list-style:none}.history li{padding:.45rem 0;border-bottom:1px solid #eef2f7;font-size:.84rem}.pill{display:inline-block;border-radius:999px;background:#e0f2fe;color:#075985;padding:.1rem .45rem;font-size:.75rem}@media(max-width:820px){.summary,.layout{grid-template-columns:1fr}.field{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <div class="header"><h1>Account WebForm</h1><div>Version ${view.version}</div></div>
  <div class="container">
    <div class="summary">
      <div class="card"><div class="value">${view.completionPercent}%</div><div>Completion</div></div>
      <div class="card"><div class="value">${view.submissions}</div><div>Submissions</div></div>
      <div class="card"><div class="value">${view.errors}</div><div>Validation errors</div></div>
      <div class="card"><div class="value">${view.status}</div><div>Status</div></div>
    </div>
    <div class="layout">
      <form method="post" action="/html/webform">
        <input type="hidden" name="fieldIndex" value="${view.nextFieldIndex}">
        <input type="hidden" name="value" value="form-value-${view.version + 1}">
        ${groups}
        <div class="actions"><button type="submit">Submit update</button><span class="pill">single endpoint POST /html/webform</span></div>
      </form>
      <aside class="side">
        <h2>Section Health</h2>
        <ul class="history">${summary}</ul>
        <h2>Recent Changes</h2>
        <ul class="history">${history}</ul>
      </aside>
    </div>
  </div>
</body>
</html>`
}

// ── In-memory data ──────────────────────────────────────────────────────

const USERS: Array<{ id: number; name: string; email: string; role: string; active: boolean }> = []
for (let i = 0; i < 100; i++) {
  USERS.push({
    id: i + 1,
    name: 'User ' + (i + 1),
    email: 'user' + (i + 1) + '@example.com',
    role: ['admin', 'editor', 'viewer'][i % 3],
    active: i % 5 !== 0,
  })
}

// ── Route Components ─────────────────────────────────────────────────────

function Ping() {
  return Json({ pong: true })
}

function Users() {
  const req = useRequest()
  let result = USERS
  if (req.query.active === 'true') result = result.filter(u => u.active)
  if (req.query.active === 'false') result = result.filter(u => !u.active)
  if (req.query.role) result = result.filter(u => u.role === req.query.role)
  return Json({ users: result, total: result.length })
}

function UserDetail() {
  const req = useRequest()
  const id = Number(req.params.id)
  const user = USERS.find(u => u.id === id)
  if (user) return Json(user)
  return Json({ error: 'Not found' })
}

function Echo() {
  const req = useRequest()
  return Json({ echo: parseJsonBody(req.body), timestamp: Date.now() })
}

function CreateOrder() {
  const req = useRequest()
  const [totalOrders, setTotalOrders] = useState(0)
  const nextTotalOrders = totalOrders + 1
  setTotalOrders(nextTotalOrders)
  return Json({
    orderId: 1000 + nextTotalOrders,
    status: 'pending',
    totalOrders: nextTotalOrders,
    received: parseJsonBody(req.body),
    timestamp: Date.now(),
  })
}

function UpdateProduct() {
  const req = useRequest()
  const [updates, setUpdates] = useState(0)
  const nextUpdates = updates + 1
  setUpdates(nextUpdates)
  return Json({
    updated: true,
    updates: nextUpdates,
    received: parseJsonBody(req.body),
    timestamp: Date.now(),
  })
}

function useComplexMemoryState() {
  const [state] = useState(() => new ComplexMemoryState('reactor-libreactor-sm'))
  return state
}

function StateSummary() {
  const req = useRequest()
  const state = useComplexMemoryState()
  return Json(state.summary(String(req.query.region || 'NA')))
}

function StateTransfer() {
  const req = useRequest()
  const state = useComplexMemoryState()
  return Json(state.transfer(parseJsonBody(req.body)))
}

function StateRebalance() {
  const req = useRequest()
  const state = useComplexMemoryState()
  const body = parseJsonBody(req.body)
  return Json(state.rebalance(String(body.region || 'EU')))
}

function Workflow() {
  const req = useRequest()
  const state = useComplexMemoryState()
  return Json(state.workflow(parseJsonBody(req.body)))
}

function Compute() {
  const req = useRequest()
  const n = Number(req.query.n) || 100
  let sum = 0
  for (let i = 0; i < n; i++) sum += i
  return Json({ n, sum, timestamp: Date.now() })
}

function StressCpu() {
  const req = useRequest()
  const n = Number(req.query.n) || 50000
  let a = 0
  let b = 1
  let checksum = 0
  for (let i = 0; i < n; i++) {
    const next = (a + b + i) % 1000000007
    a = b
    b = next
    checksum = (checksum + ((next ^ i) >>> 0)) % 1000000007
  }
  return Json({ n, checksum })
}

function StressMemory() {
  const req = useRequest()
  const count = Math.min(Number(req.query.count) || 4096, 32768)
  const width = Math.min(Number(req.query.width) || 32, 128)
  const rows: string[] = []
  let checksum = 0
  for (let i = 0; i < count; i++) {
    const value = `${i}:${(i * 2654435761) >>> 0}`.padEnd(width, 'x')
    rows.push(value)
    checksum += value.length
  }
  rows.reverse()
  return Json({ count, width, checksum, first: rows[0], last: rows[rows.length - 1] })
}

function StressBody() {
  const req = useRequest()
  const body = typeof req.body === 'string' ? req.body : ''
  let checksum = 0
  for (let i = 0; i < body.length; i++) {
    checksum = (checksum + body.charCodeAt(i) * (i + 1)) >>> 0
  }
  return Json({ bytesIn: body.length, checksum })
}

function StressBodyAmplify() {
  const req = useRequest()
  const body = typeof req.body === 'string' ? req.body : ''
  const repeat = Math.min(Number(req.query.repeat) || 4, 16)
  let out = ''
  for (let i = 0; i < repeat; i++) out += body
  return Json({ bytesIn: body.length, bytesOut: out.length, data: out })
}

async function StressFileIo() {
  const req = useRequest()
  const body = typeof req.body === 'string' ? req.body : ''
  const repeat = Math.min(Number(req.query.repeat) || 2, 8)
  const root = Path.combine('/tmp', `reactor-sm-file-io-${Date.now()}-${MathEx.clamp(Math.floor(Math.random() * 1000000), 0, 999999)}`)
  const file = Path.combine(root, 'payload.txt')
  try {
    await Directory.createDirectory(root)
    let bytes = 0
    for (let i = 0; i < repeat; i++) {
      await File.writeAllText(file, body)
      bytes += (await File.readAllText(file)).length
    }
    return Json({ repeat, bytes })
  } finally {
    await File.delete(file).catch(() => {})
    await Directory.delete(root, true).catch(() => {})
  }
}

async function StressNetworkIo() {
  const req = useRequest()
  const fetchBase = String(req.query.fetchBase || '')
  const repeat = Math.min(Number(req.query.repeat) || 2, 8)
  check(!!fetchBase, 'StressNetworkIo.fetchBase')
  let bytes = 0
  for (let i = 0; i < repeat; i++) {
    bytes += (await IO.fetch(`${fetchBase}/stress-network-io?i=${i}`)).length
  }
  return Json({ repeat, bytes })
}

function check(condition: any, name: string, detail?: any) {
  if (!condition) {
    throw new Error(`${name} failed${detail === undefined ? '' : `: ${String(detail)}`}`)
  }
}

async function StdlibContract() {
  const req = useRequest()
  const fetchBase = String(req.query.fetchBase || '')
  const root = Path.combine('/tmp', `reactor-sm-bcl-${Date.now()}-${MathEx.clamp(Math.floor(Math.random() * 100000), 0, 99999)}`)
  const file = Path.combine(root, 'note.txt')
  const copy = Path.combine(root, 'copy.txt')
  const moved = Path.combine(root, 'moved.txt')
  const bytesFile = Path.combine(root, 'bytes.bin')

  const sections: string[] = []
  try {
    check(Convert.toInt32(3.7) === 3, 'Convert.toInt32')
    check(Convert.toUInt32(-1) === 4294967295, 'Convert.toUInt32')
    check(Convert.toHex(255) === 'FF', 'Convert.toHex')
    check(Convert.fromHex('FF') === 255, 'Convert.fromHex')
    check(Convert.changeType('42', 'int32') === 42, 'Convert.changeType')
    check(Convert.toInt64('42.9') === 42, 'Convert.toInt64')
    check(Convert.toDouble('3.5') === 3.5, 'Convert.toDouble')
    check(Convert.toBoolean(1) === true, 'Convert.toBoolean')
    check(Convert.fromBase64(Convert.toBase64('BCL')) === 'BCL', 'Convert base64')
    sections.push('Convert')

    const dict = new Dictionary<string, number>()
    dict.add('a', 1)
    dict.addOrSet('b', 2)
    check(dict.count === 2 && dict.getValueOrDefault('x', 9) === 9, 'Dictionary')
    check(dict.tryGetValue('a').found && dict.containsValue(2), 'Dictionary lookup')
    check(dict.filter((_k, v) => v > 1).count === 1, 'Dictionary filter')
    const list = new List([1, 2, 2, 3])
    list.addRange([4, 5])
    check(list.distinct().count === 5 && list.find(x => x === 4) === 4, 'List')
    check(list.any(x => x > 4) && list.all(x => x > 0), 'List any/all')
    check(list.findAll(x => x === 2).count === 2, 'List findAll')
    check(list.map(x => x * 2).get(0) === 2, 'List map')
    const queue = new Queue<number>()
    queue.enqueue(1)
    queue.enqueue(2)
    check(queue.dequeue() === 1 && queue.peek() === 2 && queue.contains(2), 'Queue')
    const stack = new Stack<number>()
    stack.push(1)
    stack.push(2)
    check(stack.pop() === 2 && stack.peek() === 1 && stack.contains(1), 'Stack')
    sections.push('Collections')

    check(MathEx.sum([1, 2, 3]) === 6, 'MathEx.sum')
    check(MathEx.average([2, 4, 6]) === 4, 'MathEx.average')
    check(MathEx.percentile([1, 2, 3, 4, 5], 50) === 3, 'MathEx.percentile')
    check(MathEx.groupBy(['a', 'b', 'a'], x => x).get('a')?.length === 2, 'MathEx.groupBy')
    check(MathEx.lerp(0, 10, 0.25) === 2.5, 'MathEx.lerp')
    check(MathEx.remap(5, 0, 10, 0, 100) === 50, 'MathEx.remap')
    check(MathEx.median([3, 1, 2]) === 2, 'MathEx.median')
    check(MathEx.distinctBy([{ id: 1 }, { id: 1 }, { id: 2 }], x => x.id).length === 2, 'MathEx.distinctBy')
    check(MathEx.zip([1, 2], [3, 4], (a, b) => a + b).join(',') === '4,6', 'MathEx.zip')
    sections.push('MathEx')

    check(Guid.isValid(Guid.newGuid()), 'Guid.newGuid')
    check(Guid.parse('{AABBCCDD-1122-3344-5566-778899001122}') === 'aabbccdd-1122-3344-5566-778899001122', 'Guid.parse')
    check(!Guid.isValid('not-a-guid'), 'Guid.isValid false')
    check(TimeSpan.fromHours(2).add(TimeSpan.fromMinutes(30)).totalMinutes === 150, 'TimeSpan')
    check(TimeSpan.fromMinutes(3).subtract(TimeSpan.fromSeconds(30)).totalSeconds === 150, 'TimeSpan subtract')
    check(TimeSpan.fromSeconds(-3).duration.totalSeconds === 3, 'TimeSpan duration')
    check(TimeSpan.fromSeconds(90).minutes === 1 && TimeSpan.fromSeconds(90).seconds === 30, 'TimeSpan parts')
    check(DateTime.create(2025, 3, 5).toString('yyyy-MM-dd') === '2025-03-05', 'DateTime')
    check(DateTime.parse('2025-03-05T00:00:00.000Z').equals(DateTime.create(2025, 3, 5)), 'DateTime.parse')
    check(DateTime.create(2025, 3, 6).compareTo(DateTime.create(2025, 3, 5)) > 0, 'DateTime.compareTo')
    check((DateTime.create(2025, 3, 6).subtract(DateTime.create(2025, 3, 5)) as TimeSpan).totalDays === 1, 'DateTime subtract')
    check(DateTime.create(2025, 1, 2).dayOfYear === 2, 'DateTime.dayOfYear')
    const sb = new StringBuilder('a')
    sb.append('b').appendFormat('{0}', 'c').replace('abc', 'ok')
    sb.insert(2, '!').remove(2, 1)
    check(sb.toString() === 'ok', 'StringBuilder')
    sb.clear()
    check(sb.length === 0 && sb.appendLine('x').toString().includes('x'), 'StringBuilder clear/appendLine')
    sections.push('System')

    const writer = new BinaryWriter()
    writer.writeByte(255)
    writer.writeInt8(-1)
    writer.writeUInt16LE(513)
    writer.writeInt32LE(-7)
    writer.writeFloat64LE(12.5)
    writer.writeString('ok')
    writer.writeBytes([7, 8])
    const reader = new BinaryReader(writer.toUint8Array())
    check(reader.readByte() === 255, 'BinaryReader byte')
    check(reader.readInt8() === -1, 'BinaryReader int8')
    check(reader.readUInt16LE() === 513, 'BinaryReader UInt16')
    check(reader.readInt32LE() === -7, 'BinaryReader Int32')
    check(reader.readFloat64LE() === 12.5, 'BinaryReader float64')
    check(reader.readString() === 'ok', 'BinaryReader string')
    check(reader.readBytes(2).join(',') === '7,8', 'BinaryReader bytes')
    check(reader.remaining === 0, 'BinaryReader remaining')
    sections.push('Binary')

    await Directory.createDirectory(root)
    check(await Directory.exists(root), 'Directory.exists')
    await File.writeAllText(file, 'hello')
    check(await File.exists(file), 'File.exists')
    check(await File.readAllText(file) === 'hello', 'File.readAllText')
    await File.writeAllBytes(bytesFile, new Uint8Array([0, 1, 2, 253, 254, 255]))
    check(Array.from(await File.readAllBytes(bytesFile)).join(',') === '0,1,2,253,254,255', 'File bytes')
    const info = await File.getInfo(file)
    check(info.exists && info.isFile && info.size === 5, 'File.getInfo')
    await File.copy(file, copy)
    check(await File.readAllText(copy) === 'hello', 'File.copy')
    await File.move(copy, moved)
    check(await File.exists(moved), 'File.move')
    const names = (await Directory.getFiles(root)).sort()
    check(names.join(',') === 'bytes.bin,moved.txt,note.txt', 'Directory.getFiles', names.join(','))
    check((await Directory.getDirectories(root)).sort().join(',') === names.join(','), 'Directory.getDirectories')
    const dirInfo = await Directory.getInfo(root)
    check(dirInfo.exists && dirInfo.isDirectory, 'Directory.getInfo')
    const missingInfo = await File.getInfo(Path.combine(root, 'missing.txt'))
    check(!missingInfo.exists && !missingInfo.isFile, 'File.getInfo missing')
    check(await Path.getFullPath(root) === root, 'Path.getFullPath')
    check(Path.getFileName(file) === 'note.txt', 'Path.getFileName')
    check(Path.getDirectoryName(file) === root, 'Path.getDirectoryName')
    check(Path.getExtension(file) === '.txt', 'Path.getExtension')
    check(Path.changeExtension(file, 'json').endsWith('/note.json'), 'Path.changeExtension')
    sections.push('IO')

    if (fetchBase) {
      const getJson = JSON.parse(await IO.fetch(`${fetchBase}/bcl-get?x=1`))
      check(getJson.method === 'GET' && getJson.url === '/bcl-get?x=1', 'IO.fetch GET')
      const getStringJson = JSON.parse(await HttpClient.getString(`${fetchBase}/bcl-string`))
      check(getStringJson.method === 'GET' && getStringJson.url === '/bcl-string', 'HttpClient.getString')
      const postJson = JSON.parse(await HttpClient.postJson(`${fetchBase}/bcl-post`, { ok: true, n: 7 }))
      check(postJson.method === 'POST' && postJson.body === '{"ok":true,"n":7}', 'HttpClient.postJson')
      sections.push('HttpClient')
    }

    check((await Environment.getCurrentDirectory()).includes('spidermonkey-bench'), 'Environment.getCurrentDirectory')
    check(await Environment.getEnvironmentVariableAsync('PATH') !== undefined, 'Environment.getEnvironmentVariableAsync')
    check((await Environment.getProcessorCountAsync()) > 0, 'Environment.getProcessorCountAsync')
    check((await Process.getCurrentProcessId()) > 0, 'Process.getCurrentProcessId')
    check(Process.uptimeMilliseconds > 0, 'Process.uptimeMilliseconds')
    sections.push('Environment')

    check(await Task.completed(42) === 42, 'Task.completed')
    check((await Task.whenAll([Task.completed(1), Task.completed(2)])).join(',') === '1,2', 'Task.whenAll')
    check(await Task.whenAny([Task.completed(9), Task.completed(10)]) === 9, 'Task.whenAny')
    check(await Task.run(() => 11) === 11, 'Task.run')
    check(await Task.fromPromise(Promise.resolve(12)) === 12, 'Task.fromPromise')
    const tcs = new TaskCompletionSource<number>()
    check(tcs.state === 'pending', 'TaskCompletionSource pending')
    tcs.setResult(13)
    check(tcs.state === 'resolved' && tcs.result === 13 && await tcs.task === 13, 'TaskCompletionSource resolved')
    const failedTcs = new TaskCompletionSource<number>()
    failedTcs.setError('expected-error')
    const failedValue = await failedTcs.task.then(() => 'ok', error => String(error))
    check(failedTcs.state === 'rejected' && failedValue === 'expected-error', 'TaskCompletionSource rejected')
    const delayStart = Date.now()
    await Task.delay(2)
    check(Date.now() >= delayStart, 'Task.delay')
    sections.push('Task')

    check(detectRuntime() === 'spidermonkey', 'detectRuntime')
    check(await hostAsync('delay', '0') === 'ok', 'hostAsync delay')
    let timeoutFired = false
    setTimeout(() => { timeoutFired = true }, 0)
    await hostAsync('delay', '0')
    check(timeoutFired, 'setTimeout callback')
    const cancelledTimer = setTimeout(() => { timeoutFired = false }, 0)
    clearTimeout(cancelledTimer)
    await hostAsync('delay', '0')
    check(timeoutFired, 'clearTimeout cancelled callback')
    sections.push('Runtime')

    let observed = 0
    const subscription = new Observable<number>((observer) => {
      observer.next(2)
      observer.next(3)
      observer.complete()
    }).map(v => v * 10).filter(v => v > 20).subscribe(v => { observed += v })
    subscription.unsubscribe()
    check(observed === 30, 'Observable map/filter')
    const eventSeen: any[] = []
    const handler = (msg: any) => eventSeen.push(msg.data)
    EventBus.on('contract.local', handler)
    __onMessage({ fromWorker: 0, topic: 'contract.local', data: '{"ok":true}' })
    EventBus.off('contract.local', handler)
    check(eventSeen.length === 1 && eventSeen[0].ok === true, 'EventBus local delivery')
    const fromEventSeen: any[] = []
    const fromEventSub = Observable.fromEvent('contract.observable').subscribe(value => fromEventSeen.push(value))
    __onMessage({ fromWorker: 0, topic: 'contract.observable', data: '{"value":42}' })
    fromEventSub.unsubscribe()
    check(fromEventSeen.length === 1 && fromEventSeen[0].value === 42, 'Observable.fromEvent')
    check(Worker.getId() === 0, 'Worker.getId')
    sections.push('Events')

    check(await Crypto.sha256('hello') === '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824', 'Crypto.sha256')
    check(await Crypto.sha512('hello') === '9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043', 'Crypto.sha512')
    check(await Crypto.sha256(new Uint8Array([0, 1, 2, 255])) === '3d1f57c984978ef98a18378c8166c1cb8ede02c03eeb6aee7e2f121dfeee3e56', 'Crypto.sha256 bytes')
    check(await Crypto.hmacSha256('key', 'hello') === '9307b3b915efb5171ff14d8cb55fbcc798c6c0ef1456d66ded1a6aa723a58b7b', 'Crypto.hmacSha256')
    check(await Crypto.hmacSha256(new Uint8Array([1, 2, 3]), new Uint8Array([0, 255])) === 'f1d6fd955883a58bf49adf77fbf7753e0ee295daa2d070827233cd0a30e5377e', 'Crypto.hmacSha256 bytes')
    check((await Crypto.randomBytesAsync(16)).length === 16, 'Crypto.randomBytesAsync')
    check(Crypto.randomHex(4).length === 8, 'Crypto.randomHex')
    check(Crypto.hashString('abc') === Crypto.hashString('abc'), 'Crypto.hashString')
    sections.push('Crypto')

    return Json({ ok: true, runtime: 'spidermonkey', sections })
  } catch (error: any) {
    return Json({ ok: false, error: String(error?.message || error), sections })
  } finally {
    await File.delete(file).catch(() => {})
    await File.delete(copy).catch(() => {})
    await File.delete(moved).catch(() => {})
    await File.delete(bytesFile).catch(() => {})
    await Directory.delete(root, true).catch(() => {})
  }
}

function Dashboard() {
  return <seq>
    {new StaticWriter('<!DOCTYPE html><html><head><title>Dashboard</title></head><body>')}
    <h1>Dashboard</h1>
    <div class="metrics">
      <div class="metric">
        <span class="value">1,234</span>
        <span class="label">Users</span>
      </div>
      <div class="metric">
        <span class="value">$56,789</span>
        <span class="label">Revenue</span>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Name</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>1</td>
          <td>Alice</td>
          <td>Active</td>
        </tr>
        <tr>
          <td>2</td>
          <td>Bob</td>
          <td>Inactive</td>
        </tr>
      </tbody>
    </table>
    {new StaticWriter('</body></html>')}
  </seq>
}

function UserListPage() {
  const req = useRequest()
  const users = useMemo(() => {
    let result = USERS
    if (req.query.active === 'true') result = result.filter(u => u.active)
    if (req.query.active === 'false') result = result.filter(u => !u.active)
    if (req.query.role) result = result.filter(u => u.role === req.query.role)
    if (req.query.limit) result = result.slice(0, Number(req.query.limit))
    return result
  }, [req.query.active, req.query.role, req.query.limit])

  return <HtmlPage title="User List">
    <style>{'body{font-family:sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f5f5f5;font-weight:600}tr:nth-child(even){background:#fafafa}'}</style>
    <h1>User List</h1>
    <p>Total: {users.length} users</p>
    <table>
      <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Role</th><th>Active</th></tr></thead>
      {new StaticWriter(users.map(u =>
        `<tr><td>${u.id}</td><td>${u.name}</td><td>${u.email}</td><td>${u.role}</td><td>${u.active ? 'Yes' : 'No'}</td></tr>`
      ).join(''))}
    </table>
  </HtmlPage>
}

function UserDetailPage() {
  const req = useRequest()
  const user = USERS.find(u => u.id === Number(req.params.id))
  if (!user) return <HtmlPage title="Not Found"><h1>Not Found</h1></HtmlPage>

  return <HtmlPage title={`User ${user.id}`}>
    <h1>User Detail</h1>
    <div class="field"><span class="label">ID:</span> {user.id}</div>
    <div class="field"><span class="label">Name:</span> {user.name}</div>
    <div class="field"><span class="label">Email:</span> {user.email}</div>
    <div class="field"><span class="label">Role:</span> {user.role}</div>
    <div class="field"><span class="label">Active:</span> {user.active ? 'Yes' : 'No'}</div>
    <a href="/html/users">Back to list</a>
    <style>{'body{font-family:sans-serif;margin:2rem}.field{margin:.5rem 0}.label{font-weight:600;display:inline-block;width:80px}'}</style>
  </HtmlPage>
}

function useGridState() {
  const [state] = useState(() => new GridState())
  return state
}

function DataGridPage() {
  const req = useRequest()
  const grid = useGridState()
  const mutated = applyGridMutation(grid, String(req.path || ''), req.query || {})
  if (!mutated) grid.touch()
  return new StaticWriter(renderDataGridHTML(grid, Number(req.query?.highlight) || 0))
}

function useWebFormState() {
  const [state] = useState(() => new WebFormState('reactor-libreactor-sm'))
  return state
}

function WebFormPage() {
  const req = useRequest()
  const form = useWebFormState()
  if (req.method === 'POST') {
    form.submit(parseFormBody(req.body))
  }
  return new StaticWriter(renderWebFormHTML(form))
}

// ── Core mixed compatibility surface ─────────────────────────────────────

const CORE_MIXED_CSS = `
  .order-shell { display: grid; gap: .75rem; }
  .order-status { border: 1px solid #d8dee9; padding: .75rem; }
  .mapping-note { color: #0f766e; }
`

function createOrderState() {
  return {
    id: 'ord_42',
    status: 'waiting',
    received: 0,
    events: [] as string[],
  }
}

function OrderApiContract({ order, mode }: { order: any; mode: string }) {
  return <pre class="demo-json">
    {JSON.stringify({ ok: true, mode, order, serverFunction: 'authorizePayment' })}
  </pre>
}

function OrderTabs({ tab }: { tab: string }) {
  return <nav>
    <button aria-current={tab === 'summary'}>summary</button>
    <button aria-current={tab === 'events'}>events</button>
  </nav>
}

function OrderActions() {
  return <button data-server-function="authorizePayment">authorize payment</button>
}

function OrderPanel({ tab, order }: { tab: string; order: any }) {
  return tab === 'events'
    ? <pre>{JSON.stringify(order.events, null, 2)}</pre>
    : <section>
        <h3>{order.id}</h3>
        <p>{order.status}</p>
      </section>
}

function OrderMappingNote() {
  return <p class="mapping-note">provider class: sr_order-status</p>
}

function CoreMixedIsland() {
  const req = useRequest()
  const surface = req.query.orderSurface || 'mixed'
  const tab = req.query.orderTab || 'summary'
  const [density] = useClientState('orderDensity', 'normal')
  const order = createOrderState()

  return <Partial path="/orders/console">
    <div class="order-shell sr_order-shell">
      <style>{CORE_MIXED_CSS}</style>
      <ScriptVar name="orderBoot" value={{ order, tab, surface, density, clientStateKey: 'orderDensity', authorize: 'authorizePayment' }} />
      <button>API</button>
      <button>HTML</button>
      <button>Mixed</button>
      <p>client state density: {density}</p>
      {(surface === 'api' || surface === 'mixed') && (
        <OrderApiContract order={{ ...order, density }} mode={String(surface)} />
      )}
      {(surface === 'html' || surface === 'mixed') && (
        <section class="order-status sr_order-status">
          <OrderTabs tab={String(tab)} />
          <OrderActions />
          <OrderPanel tab={String(tab)} order={order} />
          <OrderMappingNote />
        </section>
      )}
    </div>
  </Partial>
}

function CoreMixedPage() {
  return <HtmlPage title="Order Console">
    <CoreMixedIsland />
  </HtmlPage>
}

function AuthorizePayment() {
  const req = useRequest()
  const body = parseJsonBody(req.body)
  const amount = Number(body.amount || 0)
  const order = createOrderState()
  order.status = 'authorized'
  order.received = amount
  order.events = [`authorized ${amount}`]
  return Json({ ok: true, order })
}

// ── Register Routes ──────────────────────────────────────────────────────

registerRoute('/api/ping', Ping)
registerRoute('/api/users', Users)
registerRoute('/api/users/:id', UserDetail)
registerRoute('/api/echo', Echo)
registerRoute('/api/compute', Compute)
registerRoute('/api/stress/cpu', StressCpu)
registerRoute('/api/stress/memory', StressMemory)
registerRoute('/api/stress/body', StressBody)
registerRoute('/api/stress/body-amplify', StressBodyAmplify)
registerRoute('/api/stress/file-io', StressFileIo)
registerRoute('/api/stress/network-io', StressNetworkIo)
registerRoute('/api/stdlib/contract', StdlibContract)
registerRoute('/api/orders', CreateOrder)
registerRoute('/api/products', UpdateProduct)
registerRoute('/api/state/summary', StateSummary)
registerRoute('/api/state/transfer', StateTransfer)
registerRoute('/api/state/rebalance', StateRebalance)
registerRoute('/api/workflow', Workflow)
registerHtmlRoute('/html/users', UserListPage)
registerHtmlRoute('/html/users/:id', UserDetailPage)
registerHtmlRoute('/html/dashboard', Dashboard)
registerHtmlRoute('/html/webform', WebFormPage)
registerHtmlRoute('/html/datagrid', DataGridPage)
registerHtmlRoute('/html/datagrid/touch', DataGridPage)
registerHtmlRoute('/html/datagrid/add-row', DataGridPage)
registerHtmlRoute('/html/datagrid/remove-row', DataGridPage)
registerHtmlRoute('/html/datagrid/change-cell', DataGridPage)
registerHtmlRoute('/html/datagrid/reorder-rows', DataGridPage)
registerHtmlRoute('/html/datagrid/reorder-cols', DataGridPage)
registerHtmlRoute('/core-mixed', CoreMixedPage)
registerHtmlRoute('/orders/console', CoreMixedIsland)
registerRoute('/__rc/authorizePayment', AuthorizePayment)

// ── Named Handlers (for Rust __hostRegisterRoute) ────────────────────────

globalThis.Ping = () => ZCB.dispatchComponent(Ping, false)
globalThis.Users = () => ZCB.dispatchComponent(Users, false)
globalThis.UserDetail = () => ZCB.dispatchComponent(UserDetail, false)
globalThis.Echo = () => ZCB.dispatchComponent(Echo, false)
globalThis.Compute = () => ZCB.dispatchComponent(Compute, false)
globalThis.StressCpu = () => ZCB.dispatchComponent(StressCpu, false)
globalThis.StressMemory = () => ZCB.dispatchComponent(StressMemory, false)
globalThis.StressBody = () => ZCB.dispatchComponent(StressBody, false)
globalThis.StressBodyAmplify = () => ZCB.dispatchComponent(StressBodyAmplify, false)
globalThis.StressFileIo = () => ZCB.dispatchComponentAsync(StressFileIo, false)
globalThis.StressNetworkIo = () => ZCB.dispatchComponentAsync(StressNetworkIo, false)
globalThis.StdlibContract = () => ZCB.dispatchComponentAsync(StdlibContract, false)
globalThis.CreateOrder = () => ZCB.dispatchComponent(CreateOrder, false)
globalThis.UpdateProduct = () => ZCB.dispatchComponent(UpdateProduct, false)
globalThis.StateSummary = () => ZCB.dispatchComponent(StateSummary, false)
globalThis.StateTransfer = () => ZCB.dispatchComponent(StateTransfer, false)
globalThis.StateRebalance = () => ZCB.dispatchComponent(StateRebalance, false)
globalThis.Workflow = () => ZCB.dispatchComponent(Workflow, false)
globalThis.UserListPage = () => ZCB.dispatchComponent(UserListPage, true)
globalThis.UserDetailPage = () => ZCB.dispatchComponent(UserDetailPage, true)
globalThis.Dashboard = () => ZCB.dispatchComponent(Dashboard, true)
globalThis.WebFormPage = () => ZCB.dispatchComponent(WebFormPage, true)
globalThis.DataGridPage = () => ZCB.dispatchComponent(DataGridPage, true)
globalThis.CoreMixedPage = () => ZCB.dispatchComponent(CoreMixedPage, true)
globalThis.CoreMixedIsland = () => ZCB.dispatchComponent(CoreMixedIsland, true)
globalThis.AuthorizePayment = () => ZCB.dispatchComponent(AuthorizePayment, false)

// Override batch dispatch
globalThis.__batchDispatch = ZCB.reactorBatchDispatch

console.log('SpiderMonkey TSX benchmark module loaded — ReactorCore + JSX components')
