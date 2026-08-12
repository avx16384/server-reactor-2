/**
 * EventBus WebSocket 客户端
 *
 * 底座核心通信模块，支持:
 * - 多 topic PubSub
 * - 基于 int callId 的 RPC 协议
 * - 自动重连
 */

export interface BusMessage {
  type: string
  [key: string]: any
}

export interface RpcCallOptions {
  timeout?: number
}

type MessageHandler = (payload: any) => void
type ConnectionHandler = (clientId: string) => void

export class EventBusClient {
  private ws: WebSocket | null = null
  private url: string
  private clientId: string = ''
  private subscriptions = new Map<string, Set<MessageHandler>>()
  private pendingRpc = new Map<number, {
    resolve: (value: any) => void
    reject: (reason: any) => void
    timer: ReturnType<typeof setTimeout>
  }>()
  private nextCallId = 1
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private reconnectInterval = 3000
  private onConnected: ConnectionHandler | null = null
  private onDisconnected: (() => void) | null = null

  constructor(url?: string) {
    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const isLocalDev = ['127.0.0.1', 'localhost'].includes(window.location.hostname)
      && window.location.port !== '3000'
    const defaultUrl = isLocalDev
      ? `${wsProtocol}//${window.location.hostname}:3000/api/ws/eventbus`
      : `${wsProtocol}//${window.location.host}/api/ws/eventbus`
    this.url = url || defaultUrl
  }

  /** 连接到 EventBus */
  connect(): Promise<string> {
    return new Promise((resolve, reject) => {
      try {
        this.ws = new WebSocket(this.url)

        this.ws.onopen = () => {
          console.log('[EventBus] Connected')
          if (this.reconnectTimer) {
            clearTimeout(this.reconnectTimer)
            this.reconnectTimer = null
          }
        }

        this.ws.onmessage = (event) => {
          try {
            const msg: BusMessage = JSON.parse(event.data)
            this.handleMessage(msg)

            // 首次 connected 消息
            if (msg.type === 'connected' && msg.client_id) {
              this.clientId = msg.client_id
              this.onConnected?.(this.clientId)
              resolve(this.clientId)
            }
          } catch (e) {
            console.error('[EventBus] Parse error:', e)
          }
        }

        this.ws.onclose = () => {
          console.log('[EventBus] Disconnected')
          this.onDisconnected?.()
          this.scheduleReconnect()
        }

        this.ws.onerror = (err) => {
          console.error('[EventBus] Error:', err)
          reject(err)
        }
      } catch (e) {
        reject(e)
      }
    })
  }

  /** 断开连接 */
  disconnect() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
    }
    this.ws?.close()
    this.ws = null
  }

  /** 发布消息到 topic */
  publish(topic: string, payload: any) {
    this.send({ type: 'pub', topic, payload })
  }

  /** 订阅 topic */
  subscribe(topic: string, handler: MessageHandler): () => void {
    if (!this.subscriptions.has(topic)) {
      this.subscriptions.set(topic, new Set())
      // 发送订阅消息到服务器
      this.send({ type: 'sub', topic })
    }
    this.subscriptions.get(topic)!.add(handler)

    // 返回取消订阅函数
    return () => {
      const handlers = this.subscriptions.get(topic)
      if (handlers) {
        handlers.delete(handler)
        if (handlers.size === 0) {
          this.subscriptions.delete(topic)
          this.send({ type: 'unsub', topic })
        }
      }
    }
  }

  /** RPC 调用 */
  rpcCall(
    service: string,
    method: string,
    params: any = {},
    options: RpcCallOptions = {}
  ): Promise<any> {
    const callId = this.nextCallId++
    const timeout = options.timeout || 30000

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRpc.delete(callId)
        reject(new Error(`RPC call ${service}.${method} timed out`))
      }, timeout)

      this.pendingRpc.set(callId, { resolve, reject, timer })

      this.send({
        type: 'rpc_call',
        call_id: callId,
        service,
        method,
        params,
      })
    })
  }

  /** 设置连接回调 */
  onConnect(handler: ConnectionHandler) {
    this.onConnected = handler
  }

  /** 设置断开回调 */
  onDisconnect(handler: () => void) {
    this.onDisconnected = handler
  }

  /** 获取客户端 ID */
  getClientId(): string {
    return this.clientId
  }

  /** 是否已连接 */
  isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  // ===== 私有方法 =====

  private send(msg: BusMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg))
    } else {
      console.warn('[EventBus] Not connected, message dropped:', msg.type)
    }
  }

  private handleMessage(msg: BusMessage) {
    switch (msg.type) {
      case 'pub': {
        const handlers = this.subscriptions.get(msg.topic)
        if (handlers) {
          for (const handler of handlers) {
            try {
              handler(msg.payload)
            } catch (e) {
              console.error(`[EventBus] Handler error for topic '${msg.topic}':`, e)
            }
          }
        }
        break
      }
      case 'rpc_result': {
        const pending = this.pendingRpc.get(msg.call_id)
        if (pending) {
          clearTimeout(pending.timer)
          this.pendingRpc.delete(msg.call_id)
          pending.resolve(msg.result)
        }
        break
      }
      case 'rpc_error': {
        const pending = this.pendingRpc.get(msg.call_id)
        if (pending) {
          clearTimeout(pending.timer)
          this.pendingRpc.delete(msg.call_id)
          pending.reject(new Error(msg.error))
        }
        break
      }
      case 'error': {
        console.error('[EventBus] Server error:', msg.message)
        break
      }
    }
  }

  private scheduleReconnect() {
    if (!this.reconnectTimer) {
      this.reconnectTimer = setTimeout(() => {
        console.log('[EventBus] Attempting reconnect...')
        this.connect().catch(() => {
          // 重连失败，继续尝试
        })
      }, this.reconnectInterval)
    }
  }
}

/** 创建全局单例 EventBus 客户端 */
let globalBus: EventBusClient | null = null

export function useEventBus(): EventBusClient {
  if (!globalBus) {
    globalBus = new EventBusClient()
  }
  return globalBus
}
