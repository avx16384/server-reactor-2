<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useKvStore } from '../stores/kv';

const kvStore = useKvStore();

const showSetDialog = ref(false);
const namespace = ref('');
const prefix = ref('');

const setForm = ref({
  namespace: 'default',
  key: '',
  value: '',
});

onMounted(() => {
  kvStore.fetchEntries();
});

function openSet() {
  setForm.value = { namespace: 'default', key: '', value: '' };
  showSetDialog.value = true;
}

async function handleSet() {
  let parsedValue: any;
  try {
    parsedValue = JSON.parse(setForm.value.value);
  } catch {
    parsedValue = setForm.value.value;
  }
  await kvStore.setEntry(setForm.value.key, parsedValue, setForm.value.namespace);
  showSetDialog.value = false;
}

async function handleDelete(key: string, ns: string) {
  if (confirm(`确定删除 ${ns}:${key}？`)) {
    await kvStore.deleteEntry(key, ns);
  }
}

function handleSearch() {
  kvStore.fetchEntries({
    namespace: namespace.value || undefined,
    prefix: prefix.value || undefined,
  });
}

function formatValue(value: any): string {
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2);
}
</script>

<template>
  <div v-ai-role="'kv-page'" v-ai-label="'kv-view'">
    <div class="flex items-center justify-between mb-6">
      <h1 class="page-title mb-0">KV 存储</h1>
      <button @click="openSet" v-ai-action="{ name: 'open-set-kv-dialog', handler: openSet }" class="btn-primary">设置键值</button>
    </div>

    <!-- Search -->
    <div class="card mb-6" v-ai-role="'kv-search'">
      <div class="flex gap-4 items-end">
        <div class="flex-1">
          <label class="block text-sm font-medium text-gray-700 mb-1">命名空间</label>
          <input v-model="namespace" v-ai-input="'kv-search-namespace'" type="text" class="input-base" placeholder="默认: default" />
        </div>
        <div class="flex-1">
          <label class="block text-sm font-medium text-gray-700 mb-1">Key 前缀</label>
          <input v-model="prefix" v-ai-input="'kv-search-prefix'" type="text" class="input-base" placeholder="按前缀过滤" />
        </div>
        <button @click="handleSearch" v-ai-action="{ name: 'search-kv', handler: handleSearch }" class="btn-primary">搜索</button>
      </div>
    </div>

    <!-- Table -->
    <div class="card overflow-x-auto" v-ai-role="'kv-table'">
      <table class="w-full text-left">
        <thead>
          <tr class="border-b border-gray-200">
            <th class="py-3 px-4 text-sm font-medium text-gray-600">命名空间</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">Key</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">Value</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">更新时间</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="entry in kvStore.entries" :key="`${entry.namespace}:${entry.key}`" class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-3 px-4">
              <span class="px-2 py-1 text-xs bg-green-100 text-green-700 rounded-full">{{ entry.namespace }}</span>
            </td>
            <td class="py-3 px-4 font-mono text-sm">{{ entry.key }}</td>
            <td class="py-3 px-4">
              <pre class="text-sm text-gray-600 max-w-xs overflow-hidden text-ellipsis whitespace-nowrap" :title="formatValue(entry.value)">{{ formatValue(entry.value) }}</pre>
            </td>
            <td class="py-3 px-4 text-sm text-gray-500">{{ new Date(entry.updated_at).toLocaleString() }}</td>
            <td class="py-3 px-4">
              <button @click="handleDelete(entry.key, entry.namespace)" v-ai-clickable="`delete-kv-${entry.namespace}-${entry.key}`" class="text-red-600 hover:underline text-sm">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="kvStore.entries.length === 0" class="text-center py-8 text-gray-400">暂无数据</div>
    </div>

    <!-- Set Dialog -->
    <div v-if="showSetDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'set-kv-dialog'" v-ai-label="'set-kv-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'set-kv-form-container'">
        <h2 class="text-lg font-bold mb-4">设置键值对</h2>
        <form @submit.prevent="handleSet" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">命名空间</label>
            <input v-model="setForm.namespace" v-ai-input="'set-kv-namespace'" type="text" class="input-base" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Key</label>
            <input v-model="setForm.key" v-ai-input="'set-kv-key'" type="text" class="input-base" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">Value（支持 JSON）</label>
            <textarea v-model="setForm.value" v-ai-input="'set-kv-value'" class="input-base font-mono" rows="5" required></textarea>
          </div>
          <div class="flex justify-end gap-3">
            <button type="button" @click="showSetDialog = false" v-ai-clickable="'cancel-set-kv'" class="btn-secondary">取消</button>
            <button type="submit" v-ai-action="{ name: 'submit-set-kv', handler: handleSet }" class="btn-primary">保存</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
