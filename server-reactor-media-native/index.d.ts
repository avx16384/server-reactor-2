export class MediaEngine {
  initRuntime(config: RuntimeConfig): void
  recordAdd(spec: RecordTaskSpec): string
  recordStart(taskId: string): void
  recordPause(taskId: string): void
  recordResume(taskId: string): void
  recordStop(taskId: string): void
  recordRemove(taskId: string, removeFiles?: boolean): void
  recordGetState(taskId: string): string
  recordGetTaskInfo(taskId: string): RecordTaskInfo
  recordGetFileAddress(taskId: string): string
  recordImport(snapshotPath: string): string
  recordRepair(taskId: string): RecordTaskInfo
  playSessionCreate(taskId: string, chain: string): number
  playSessionRead(sessionId: number): PlayPacket
  playSessionClose(sessionId: number): void
  lastError(): string
}

export interface RuntimeConfig {
  ini?: string
  iniIsPath?: boolean
  ssl?: string
  sslIsPath?: boolean
  sslPwd?: string
  threadNum?: number
  logLevel?: number
  logMask?: number
  logFilePath?: string
  logFileDays?: number
  httpEnabled?: boolean
  httpPort?: number
  httpSsl?: boolean
  rtspEnabled?: boolean
  rtspPort?: number
  rtspSsl?: boolean
  rtmpEnabled?: boolean
  rtmpPort?: number
  rtmpSsl?: boolean
}

export interface RecordTaskSpec {
  taskId?: string
  providerName?: string
  sourceId?: string
  vhost?: string
  app: string
  stream: string
  outputDir: string
  fileNamePrefix?: string
  scheduleStart?: string
  schedulePause?: string
  scheduleResume?: string
  scheduleStop?: string
  scheduleTimezone?: string
  scheduleAutoStartOnBoot?: boolean
  snapshotExtras?: string
  format?: 'mp4' | 'hls'
  segmentSeconds?: number
  autoStart?: boolean
  persist?: boolean
  mp4Safe?: boolean
}

export interface RecordTaskInfo {
  taskId: string
  state: string
  pendingStart: boolean
  createdAtMs: number
  updatedAtMs: number
  startedAtMs: number
  endedAtMs: number
  bytesWritten: number
  fileCount: number
  lastError: number
  lastFileStartUnixSec: number
  lastFileDurationMs: number
  lastFileBytes: number
  lastFilePath: string
  lastFileName: string
  lastFileFolder: string
  lastFileUrl: string
}

export interface PlayPacket {
  kind: 'none' | 'control_json' | 'media_binary'
  sequence: number
  ptsMs: number
  payload: Buffer | null
}

// ── Pipeline ────────────────────────────────────────────────────────────

export interface NodeData {
  type: string
  ptsMs?: number
  sequence?: number
  payload?: string | Buffer
  meta?: Record<string, string>
}

export type NodeKind = 'source' | 'transform' | 'sink'

export type NodeHandler = (input: NodeData) => NodeData | null | undefined
export type NodeErrorHandler = (error: string) => void

export interface WireInfo {
  from: string
  to: string
}

export class PipelineNode {
  id(): string
  kind(): string
  wireTo(receiver: PipelineNode | string): boolean
  unwireFrom(receiver: PipelineNode | string): boolean
  unwireAll(): void
  queryReceivers(): string[]
  querySources(): string[]
  push(data: NodeData): void
  emit(data: NodeData): void
}

export class PipelineGraph {
  createNode(id: string, kind: NodeKind, handler?: NodeHandler, onError?: NodeErrorHandler): PipelineNode
  removeNode(id: string): boolean
  findNode(id: string): PipelineNode | null
  allNodeIds(): string[]
  wire(from: string, to: string): boolean
  unwire(from: string, to: string): boolean
  unwireAllFor(id: string): void
  allWires(): WireInfo[]
  receiversOf(id: string): string[]
  sourcesOf(id: string): string[]
  findByKind(kind: NodeKind): string[]
  push(target: string, data: NodeData): void
  emit(source: string, data: NodeData): void
}
