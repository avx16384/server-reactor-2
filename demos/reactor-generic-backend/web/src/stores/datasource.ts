import { defineStore } from 'pinia'
import { ref } from 'vue'
import http from '../api/http'
import { useEventBus } from '../eventbus'

export interface DataSourceInfo {
  id: string
  name: string
  description?: string
  mode: 'manual' | 'automatic'
  blueprint_id?: string
  upstream_id?: string
  subscriber_count: number
  created_at: string
}

export interface DataPacket {
  kind: 'binary' | 'json' | 'text'
  data: any
}

export interface DataSourceEvent {
  source_id: string
  packet: DataPacket
  tags?: any
  timestamp: string
}

export const useDataSourceStore = defineStore('datasource', () => {
  const dataSources = ref<DataSourceInfo[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  // 每个数据源最近收到的数据事件
  const recentEvents = ref<Map<string, DataSourceEvent[]>>(new Map())

  // WS 订阅管理
  const subscriptions = new Map<string, () => void>()

  async function fetchDataSources() {
    loading.value = true
    try {
      const res: any = await http.get('/datasources')
      dataSources.value = res.data || []
    } catch (e: any) {
      error.value = e.message || 'Failed to fetch datasources'
    } finally {
      loading.value = false
    }
  }

  async function createDataSource(params: {
    name: string
    description?: string
    mode: 'manual' | 'automatic'
    blueprint_id?: string
    upstream_id?: string
  }) {
    const res: any = await http.post('/datasources', params)
    if (res.success && res.data) {
      dataSources.value.push(res.data)
    }
    return res
  }

  async function deleteDataSource(id: string) {
    await http.delete(`/datasources/${id}`)
    dataSources.value = dataSources.value.filter(ds => ds.id !== id)
    unsubscribeFromSource(id)
  }

  async function submitData(sourceId: string, packet: DataPacket, tags?: any) {
    return http.post(`/datasources/${sourceId}/submit`, { packet, tags })
  }

  /** 通过 EventBus 订阅数据源的实时数据 */
  function subscribeToSource(sourceId: string) {
    if (subscriptions.has(sourceId)) return

    const bus = useEventBus()
    const topic = `datasource.${sourceId}`

    const unsub = bus.subscribe(topic, (payload: DataSourceEvent) => {
      const events = recentEvents.value.get(sourceId) || []
      events.push(payload)
      // 只保留最近 100 条
      if (events.length > 100) events.shift()
      recentEvents.value.set(sourceId, events)
    })

    subscriptions.set(sourceId, unsub)
  }

  /** 取消订阅数据源 */
  function unsubscribeFromSource(sourceId: string) {
    const unsub = subscriptions.get(sourceId)
    if (unsub) {
      unsub()
      subscriptions.delete(sourceId)
    }
  }

  /** 获取数据源的最新事件 */
  function getEvents(sourceId: string): DataSourceEvent[] {
    return recentEvents.value.get(sourceId) || []
  }

  return {
    dataSources,
    loading,
    error,
    recentEvents,
    fetchDataSources,
    createDataSource,
    deleteDataSource,
    submitData,
    subscribeToSource,
    unsubscribeFromSource,
    getEvents,
  }
})
