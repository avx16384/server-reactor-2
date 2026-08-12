<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useEventBus } from '../eventbus';
import { useAuthStore } from '../stores/auth';
import { useModsStore } from '../stores/mods';

const authStore = useAuthStore();
const store = useModsStore();
const bus = useEventBus();

const canManage = computed(() => authStore.isSuperAdmin);
const lastEvent = ref<string>('');

let disposeBusSubscription: (() => void) | null = null;

onMounted(async () => {
  if (canManage.value) {
    await store.fetchMods();

    if (!bus.isConnected()) {
      await bus.connect().catch(() => {});
    }

    disposeBusSubscription = bus.subscribe('system.mods', async (payload) => {
      const event = payload?.event ?? 'unknown';
      const modName = payload?.mod_name ?? 'unknown';
      lastEvent.value = `[${new Date().toLocaleTimeString()}] ${modName}: ${event}`;
      await store.fetchMods();
    });
  }
});

onUnmounted(() => {
  disposeBusSubscription?.();
  disposeBusSubscription = null;
});

function statusClass(loaded: boolean) {
  return loaded ? 'status-loaded' : 'status-unloaded';
}

async function toggleConfig(name: string, enabled: boolean) {
  await store.setEnabledInConfig(name, enabled);
}
</script>

<template>
  <div class="mods-view">
    <div class="page-header">
      <div>
        <h2>模块管理</h2>
        <p class="page-subtitle">运行时动态装载、卸载、重载，并维护启动配置。</p>
      </div>
      <button class="btn-primary" :disabled="store.loading || !canManage" @click="store.fetchMods">
        刷新
      </button>
    </div>

    <div v-if="!canManage" class="empty-card">
      仅 super_admin 可管理模块。
    </div>

    <template v-else>
      <div class="summary-grid">
        <div class="summary-card">
          <span class="summary-label">已发现模块</span>
          <strong>{{ store.items.length }}</strong>
        </div>
        <div class="summary-card">
          <span class="summary-label">运行中已加载</span>
          <strong>{{ store.loadedCount }}</strong>
        </div>
        <div class="summary-card">
          <span class="summary-label">启动启用</span>
          <strong>{{ store.enabledCount }}</strong>
        </div>
      </div>

      <div v-if="store.error" class="error-banner">{{ store.error }}</div>
      <div v-if="lastEvent" class="info-banner">{{ lastEvent }}</div>

      <div v-if="store.loading" class="empty-card">正在加载模块信息...</div>
      <div v-else-if="store.items.length === 0" class="empty-card">暂无模块。</div>
      <div v-else class="mods-table-wrap">
        <table class="mods-table">
          <thead>
            <tr>
              <th>模块</th>
              <th>状态</th>
              <th>装载方式</th>
              <th>启动启用</th>
              <th>路由前缀</th>
              <th>WS Router</th>
              <th>EventBus 服务</th>
              <th>动态库</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="item in store.items" :key="item.name">
              <td>
                <div class="mod-name">{{ item.name }}</div>
                <div class="mod-desc">
                  {{ item.description || '无描述' }}
                  <span v-if="item.version" class="mod-version">v{{ item.version }}</span>
                </div>
              </td>
              <td>
                <span :class="['status-badge', statusClass(item.loaded)]">
                  {{ item.loaded ? '已加载' : '未加载' }}
                </span>
              </td>
              <td>
                <span :class="['mode-badge', item.loading_mode === 'dynamic' ? 'mode-dynamic' : 'mode-eventbus']">
                  {{ item.loading_mode === 'dynamic' ? '动态库' : 'EventBus' }}
                </span>
              </td>
              <td>
                <label class="switch">
                  <input
                    type="checkbox"
                    :checked="item.enabled_in_config"
                    :disabled="store.isActioning(`${item.name}:config`)"
                    @change="toggleConfig(item.name, ($event.target as HTMLInputElement).checked)"
                  >
                  <span>{{ item.enabled_in_config ? '启用' : '禁用' }}</span>
                </label>
              </td>
              <td>{{ item.api_prefix || '-' }}</td>
              <td>
                <span :class="['status-badge', statusClass(item.ws_router_active)]">
                  {{ item.ws_router_active ? '在线' : '离线' }}
                </span>
              </td>
              <td>
                <div v-if="item.services.length" class="service-list">
                  <span v-for="svc in item.services" :key="svc" class="service-chip">{{ svc }}</span>
                </div>
                <span v-else class="muted">-</span>
              </td>
              <td>
                <div class="lib-path" :title="item.library_path || '-'">{{ item.library_path || '-' }}</div>
              </td>
              <td>
                <div class="action-group">
                  <button
                    class="btn-small btn-green"
                    :disabled="item.loaded || store.isActioning(`${item.name}:load`)"
                    @click="store.loadMod(item.name)"
                  >
                    加载
                  </button>
                  <button
                    class="btn-small btn-yellow"
                    :disabled="!item.loaded || store.isActioning(`${item.name}:reload`)"
                    @click="store.reloadMod(item.name)"
                  >
                    重载
                  </button>
                  <button
                    class="btn-small btn-red"
                    :disabled="!item.loaded || store.isActioning(`${item.name}:unload`)"
                    @click="store.unloadMod(item.name)"
                  >
                    卸载
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>

<style scoped>
.mods-view {
  padding: 24px;
}

.page-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  margin-bottom: 24px;
}

.page-header h2 {
  margin: 0;
  color: #e5e7eb;
}

.page-subtitle {
  margin: 6px 0 0;
  color: #9ca3af;
  font-size: 13px;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 20px;
}

.summary-card,
.empty-card,
.mods-table-wrap {
  background: #1f2937;
  border: 1px solid #374151;
  border-radius: 12px;
}

.summary-card {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.summary-label {
  color: #9ca3af;
  font-size: 12px;
}

.summary-card strong {
  color: #f9fafb;
  font-size: 28px;
}

.empty-card {
  padding: 24px;
  color: #d1d5db;
}

.error-banner {
  margin-bottom: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.35);
  color: #fecaca;
}

.info-banner {
  margin-bottom: 16px;
  padding: 12px 14px;
  border-radius: 10px;
  background: rgba(37, 99, 235, 0.12);
  border: 1px solid rgba(96, 165, 250, 0.35);
  color: #bfdbfe;
}

.mods-table-wrap {
  overflow: hidden;
}

.mods-table {
  width: 100%;
  border-collapse: collapse;
}

.mods-table th,
.mods-table td {
  padding: 14px 16px;
  border-bottom: 1px solid #374151;
  text-align: left;
  vertical-align: top;
}

.mods-table th {
  color: #9ca3af;
  font-size: 12px;
  font-weight: 600;
}

.mods-table td {
  color: #e5e7eb;
  font-size: 13px;
}

.mod-name {
  font-size: 15px;
  font-weight: 700;
}

.mod-desc {
  margin-top: 4px;
  color: #9ca3af;
  font-size: 12px;
}

.mod-version {
  margin-left: 8px;
  color: #60a5fa;
}

.status-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.status-loaded {
  background: rgba(34, 197, 94, 0.12);
  color: #86efac;
}

.status-unloaded {
  background: rgba(156, 163, 175, 0.12);
  color: #d1d5db;
}

.mode-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
}

.mode-dynamic {
  background: rgba(59, 130, 246, 0.14);
  color: #93c5fd;
}

.mode-eventbus {
  background: rgba(168, 85, 247, 0.14);
  color: #d8b4fe;
}

.switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.service-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.service-chip {
  display: inline-flex;
  padding: 3px 8px;
  border-radius: 999px;
  background: rgba(96, 165, 250, 0.14);
  color: #93c5fd;
  font-size: 12px;
}

.muted {
  color: #6b7280;
}

.lib-path {
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: #93c5fd;
}

.action-group {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.btn-primary,
.btn-small {
  border: none;
  border-radius: 8px;
  cursor: pointer;
  font-weight: 600;
}

.btn-primary {
  padding: 10px 18px;
  background: #2563eb;
  color: #fff;
}

.btn-primary:disabled,
.btn-small:disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.btn-small {
  padding: 6px 12px;
  font-size: 12px;
  color: #fff;
}

.btn-green { background: #16a34a; }
.btn-yellow { background: #d97706; }
.btn-red { background: #dc2626; }
</style>
