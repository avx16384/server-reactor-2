import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const target = join(root, 'index.d.ts')

writeFileSync(target, `export function decodeRequestFrame(data: Buffer): DecodedRequest | null
export function decodeResponseFrame(data: Buffer): DecodedResponse | null
export function encodeRequestFrame(
  requestId: string,
  method: string,
  path: string,
  query?: Record<string, string>,
  body?: Buffer,
  mode?: string,
): Buffer
export function encodeResponseFrame(
  requestId: string,
  status: number,
  body?: Buffer,
  mode?: string,
): Buffer
export function binEncode(jsonStr: string, schemaStr: string): Buffer | null
export function binDecode(data: Buffer, schemaStr: string): string | null

export interface DecodedRequest {
  requestId: string
  method: string
  path: string
  query: Record<string, string>
  body: Buffer | null
  payloadCode: number
}

export interface DecodedResponse {
  requestId: string
  status: number
  body: Buffer | null
  payloadCode: number
}
`)
