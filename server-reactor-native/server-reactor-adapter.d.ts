import type { ReactorCenter } from 'server-reactor'

export interface ReactorNativeHttpServerOptions {
  routes?: string[]
  defaultHeaders?: Record<string, string>
  NativeServer?: new () => {
    register(pattern: string, handler: (ctx: any) => any): void
    registerAsync?: (pattern: string, handler: (ctx: any) => void) => void
    respond?: (requestId: number, response: any) => boolean
    listen(port: number): void
    stop(): void
  }
}

export interface ReactorNativeHttpServer {
  server: unknown
  listen(port: number): number
  close(): void
}

export declare function createReactorNativeHttpServer(
  center: ReactorCenter,
  options?: ReactorNativeHttpServerOptions,
): ReactorNativeHttpServer
