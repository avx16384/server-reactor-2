<script setup lang="ts">
/**
 * DataSourceView — 数据源管理页面
 *
 * 功能:
 * - 数据源列表 (创建/删除)
 * - 手动提交数据
 * - WS 实时监听数据流
 */
import { ref, onMounted, onUnmounted } from 'vue'
import { useDataSourceStore } from '../stores/datasource'
import type { DataPacket } from '../stores/datasource'
import { useEventBus } from '../eventbus'

const store = useDataSourceStore()

const showCreate = ref(false)
const newName = ref('')
const newDesc = ref('')
const newMode = ref<'manual' | 'automatic'>('manual')

// 手动提交表单
const submitSourceId = ref<string | null>(null)
const submitType = ref<'json' | 'text'>('json')
const submitContent = ref('')

// 监听面板
const listeningId = ref<string | null>(null)

onMounted(async () => {
  await store.fetchDataSources()
  // 连接 EventBus
  const bus = useEventBus()
  if (!bus.isConnected()) {
    await bus.connect().catch(() => {})
  }
})

onUnmounted(() => {
  // 清理所有订阅
  store.dataSources.forEach(ds => {
    store.unsubscribeFromSource(ds.id)
  })
})

async function createDataSource() {
  if (!newName.value.trim()) return
  await store.createDataSource({
    name: newName.value,
    description: newDesc.value || undefined,
    mode: newMode.value,
  })
  newName.value = ''
  newDesc.value = ''
  showCreate.value = false
}

function openSubmitPanel(sourceId: string) {
  submitSourceId.value = sourceId
  submitContent.value = ''
}

async function submitData() {
  if (!submitSourceId.value || !submitContent.value.trim()) return

  let packet: DataPacket
  if (submitType.value === 'json') {
    try {
      const parsed = JSON.parse(submitContent.value)
      packet = { kind: 'json', data: parsed }
    } catch {
      alert('JSON 格式错误')
      return
    }
  } else {
    packet = { kind: 'text', data: submitContent.value }
  }

  await store.submitData(submitSourceId.value, packet)
  submitContent.value = ''
}

function toggleListen(sourceId: string) {
  if (listeningId.value === sourceId) {
    store.unsubscribeFromSource(sourceId)
    listeningId.value = null
  } else {
    if (listeningId.value) {
      store.unsubscribeFromSource(listeningId.value)
    }
    store.subscribeToSource(sourceId)
    listeningId.value = sourceId
  }
}
</script>

<template>
  <div class="datasource-view">
    <div class="page-header">
      <h2>数据源管理</h2>
      <button class="btn-primary" @click="showCreate = true">+ 新建数据源</button>
    </div>

    <!-- 数据源列表 -->
    <div class="ds-grid">
      <div v-for="ds in store.dataSources" :key="ds.id" class="ds-card">
        <div class="ds-card-header">
          <span class="ds-name">{{ ds.name }}</span>
          <span :class="['ds-mode', ds.mode]">{{ ds.mode === 'manual' ? '手动' : '自动' }}</span>
        </div>
        <p v-if="ds.description" class="ds-desc">{{ ds.description }}</p>
        <div class="ds-stats">
          <span>订阅者: {{ ds.subscriber_count }}</span>
          <span>ID: {{ ds.id.slice(0, 8) }}...</span>
        </div>
        <div class="ds-actions">
          <button
            v-if="ds.mode === 'manual'"
            class="btn-small btn-submit"
            @click="openSubmitPanel(ds.id)"
          >
            📤 提交数据
          </button>
          <button
            :class="['btn-small', listeningId === ds.id ? 'btn-listening' : 'btn-listen']"
            @click="toggleListen(ds.id)"
          >
            {{ listeningId === ds.id ? '🔴 停止监听' : '📡 监听' }}
          </button>
          <button class="btn-small btn-delete" @click="store.deleteDataSource(ds.id)">删除</button>
        </div>
      </div>
    </div>

    <!-- 手动提交面板 -->
    <div v-if="submitSourceId" class="submit-panel">
      <div class="panel-header">
        <h3>提交数据</h3>
        <button class="close-btn" @click="submitSourceId = null">✕</button>
      </div>
      <div class="type-switch">
        <button :class="['type-btn', { active: submitType === 'json' }]" @click="submitType = 'json'">JSON</button>
        <button :class="['type-btn', { active: submitType === 'text' }]" @click="submitType = 'text'">文本</button>
      </div>
      <textarea
        v-model="submitContent"
        class="submit-textarea"
        :placeholder="submitType === 'json' ? '{ key: value }' : '输入文本内容'"
        rows="6"
      />
      <button class="btn-primary" @click="submitData">提交</button>
    </div>

    <!-- 实时数据监听面板 -->
    <div v-if="listeningId" class="listen-panel">
      <div class="panel-header">
        <h3>实时数据流</h3>
        <span class="pulse">● 监听中</span>
      </div>
      <div class="event-list">
        <div
          v-for="(event, idx) in store.getEvents(listeningId)"
          :key="idx"
          class="event-item"
        >
          <span class="event-time">{{ new Date(event.timestamp).toLocaleTimeString() }}</span>
          <span class="event-type">{{ event.packet.kind }}</span>
          <pre class="event-data">{{ JSON.stringify(event.packet.data, null, 2) }}</pre>
        </div>
        <div v-if="store.getEvents(listeningId).length === 0" class="empty-hint">
          等待数据...
        </div>
      </div>
    </div>

    <!-- 创建对话框 -->
    <div v-if="showCreate" class="modal-overlay" @click.self="showCreate = false">
      <div class="modal-dialog">
        <h3>新建数据源</h3>
        <div class="form-group">
          <label>名称</label>
          <input v-model="newName" class="form-input" placeholder="数据源名称" />
        </div>
        <div class="form-group">
          <label>描述</label>
          <input v-model="newDesc" class="form-input" placeholder="可选描述" />
        </div>
        <div class="form-group">
          <label>模式</label>
          <div class="mode-switch">
            <button :class="['mode-btn', { active: newMode === 'manual' }]" @click="newMode = 'manual'">
              手动提交
            </button>
            <button :class="['mode-btn', { active: newMode === 'automatic' }]" @click="newMode = 'automatic'">
              自动 (蓝图驱动)
            </button>
          </div>
        </div>
        <div class="modal-actions">
          <button class="btn-cancel" @click="showCreate = false">取消</button>
          <button class="btn-primary" @click="createDataSource">创建</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.datasource-view {
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
}

.page-header h2 {
  color: #e0e0e0;
  margin: 0;
}

.btn-primary {
  padding: 8px 20px;
  background: #4a90d9;
  color: white;
  border: none;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}

.ds-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: 16px;
  margin-bottom: 24px;
}

.ds-card {
  background: #2a2a3e;
  border: 1px solid #3a3a5e;
  border-radius: 12px;
  padding: 16px;
}

.ds-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.ds-name { font-weight: 600; color: #e0e0e0; font-size: 16px; }
.ds-mode { font-size: 11px; padding: 2px 8px; border-radius: 4px; }
.ds-mode.manual { background: #4a90d9; color: white; }
.ds-mode.automatic { background: #e6a23c; color: white; }

.ds-desc { color: #888; font-size: 13px; margin: 0 0 8px; }
.ds-stats { display: flex; gap: 16px; color: #666; font-size: 12px; margin-bottom: 12px; }

.ds-actions {
  display: flex;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid #3a3a5e;
}

.btn-small { padding: 4px 12px; border: none; border-radius: 4px; font-size: 12px; cursor: pointer; }
.btn-submit { background: #4a90d9; color: white; }
.btn-listen { background: #67c23a; color: white; }
.btn-listening { background: #f56c6c; color: white; }
.btn-delete { background: #3a3a5e; color: #ccc; }

.submit-panel, .listen-panel {
  background: #2a2a3e;
  border: 1px solid #3a3a5e;
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 16px;
}

.panel-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.panel-header h3 { color: #e0e0e0; margin: 0; font-size: 16px; }

.close-btn {
  background: none; border: none; color: #888; font-size: 16px; cursor: pointer;
}

.pulse { color: #f56c6c; animation: pulse 1.5s infinite; font-size: 13px; }
@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }

.type-switch, .mode-switch { display: flex; gap: 8px; margin-bottom: 12px; }
.type-btn, .mode-btn {
  padding: 6px 16px; background: #1a1a2e; border: 1px solid #3a3a5e;
  border-radius: 6px; color: #aaa; font-size: 13px; cursor: pointer;
}
.type-btn.active, .mode-btn.active { background: #4a90d9; border-color: #4a90d9; color: white; }

.submit-textarea {
  width: 100%; padding: 10px; background: #1a1a2e; border: 1px solid #3a3a5e;
  border-radius: 6px; color: #e0e0e0; font-family: monospace; font-size: 13px;
  outline: none; resize: vertical; margin-bottom: 12px; box-sizing: border-box;
}

.event-list { max-height: 400px; overflow-y: auto; }

.event-item {
  padding: 8px 12px; border-bottom: 1px solid #3a3a5e;
  display: flex; align-items: flex-start; gap: 12px;
}

.event-time { color: #888; font-size: 11px; white-space: nowrap; flex-shrink: 0; }
.event-type { color: #4a90d9; font-size: 11px; padding: 1px 6px; background: #1a1a2e; border-radius: 3px; flex-shrink: 0; }
.event-data { color: #e0e0e0; font-size: 12px; margin: 0; white-space: pre-wrap; word-break: break-all; flex: 1; }

.empty-hint { text-align: center; color: #555; padding: 40px; font-size: 14px; }

.modal-overlay {
  position: fixed; top: 0; left: 0; right: 0; bottom: 0;
  background: rgba(0,0,0,0.5); display: flex; align-items: center;
  justify-content: center; z-index: 3000;
}

.modal-dialog {
  background: #2a2a3e; padding: 24px; border-radius: 12px;
  min-width: 420px; box-shadow: 0 16px 48px rgba(0,0,0,0.5);
}

.modal-dialog h3 { color: #e0e0e0; margin: 0 0 16px; }

.form-group { margin-bottom: 16px; }
.form-group label { display: block; margin-bottom: 6px; color: #aaa; font-size: 12px; font-weight: 600; }

.form-input {
  width: 100%; padding: 10px 14px; background: #1a1a2e; border: 1px solid #3a3a5e;
  border-radius: 6px; color: #e0e0e0; font-size: 14px; outline: none; box-sizing: border-box;
}

.modal-actions { display: flex; justify-content: flex-end; gap: 8px; }

.btn-cancel {
  padding: 8px 20px; background: #3a3a5e; color: #ccc; border: none;
  border-radius: 6px; cursor: pointer;
}
</style>
