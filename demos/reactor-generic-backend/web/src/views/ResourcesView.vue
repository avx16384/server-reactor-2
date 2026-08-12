<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { resourcesApi, type Resource, groupsApi, type UserGroup } from '../api';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();

const resources = ref<Resource[]>([]);
const groups = ref<UserGroup[]>([]);
const total = ref(0);
const loading = ref(false);

const showCreateDialog = ref(false);
const showAssignDialog = ref(false);
const selectedResource = ref<Resource | null>(null);

const createForm = ref({
  resource_type: '',
  resource_key: '',
  display_name: '',
  description: '',
});

const assignGroupId = ref('');

onMounted(async () => {
  await fetchResources();
  const grpRes = await groupsApi.list(1, 100);
  if (grpRes.success && grpRes.data) {
    groups.value = grpRes.data.items;
  }
});

async function fetchResources() {
  loading.value = true;
  try {
    const res = await resourcesApi.list(1, 100);
    if (res.success && res.data) {
      resources.value = res.data.items;
      total.value = res.data.total;
    }
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  createForm.value = { resource_type: '', resource_key: '', display_name: '', description: '' };
  showCreateDialog.value = true;
}

async function handleCreate() {
  await resourcesApi.create({
    resource_type: createForm.value.resource_type,
    resource_key: createForm.value.resource_key,
    display_name: createForm.value.display_name || undefined,
    description: createForm.value.description || undefined,
  });
  showCreateDialog.value = false;
  await fetchResources();
}

async function handleDelete(id: string) {
  if (confirm('确定删除该资源？')) {
    await resourcesApi.delete(id);
    await fetchResources();
  }
}

function openAssign(resource: Resource) {
  selectedResource.value = resource;
  assignGroupId.value = '';
  showAssignDialog.value = true;
}

async function handleAssign() {
  if (!selectedResource.value || !assignGroupId.value) return;
  await resourcesApi.assignToGroup(assignGroupId.value, selectedResource.value.id);
  showAssignDialog.value = false;
}
</script>

<template>
  <div v-ai-role="'resources-page'" v-ai-label="'resources-view'">
    <div class="flex items-center justify-between mb-6">
      <h1 class="page-title mb-0">资源管理</h1>
      <button v-if="authStore.isAdmin" @click="openCreate" v-ai-action="{ name: 'open-create-resource', handler: openCreate }" class="btn-primary">创建资源</button>
    </div>

    <div class="card overflow-x-auto" v-ai-role="'resources-table'">
      <table class="w-full text-left">
        <thead>
          <tr class="border-b border-gray-200">
            <th class="py-3 px-4 text-sm font-medium text-gray-600">类型</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">标识</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">名称</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">描述</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="res in resources" :key="res.id" class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-3 px-4">
              <span class="px-2 py-1 text-xs bg-purple-100 text-purple-700 rounded-full">{{ res.resource_type }}</span>
            </td>
            <td class="py-3 px-4 font-mono text-sm">{{ res.resource_key }}</td>
            <td class="py-3 px-4">{{ res.display_name || '-' }}</td>
            <td class="py-3 px-4 text-gray-500">{{ res.description || '-' }}</td>
            <td class="py-3 px-4 space-x-2">
              <button v-if="authStore.isAdmin" @click="openAssign(res)" v-ai-clickable="`open-assign-resource-${res.id}`" class="text-blue-600 hover:underline text-sm">分配给组</button>
              <button v-if="authStore.isAdmin" @click="handleDelete(res.id)" v-ai-clickable="`delete-resource-${res.id}`" class="text-red-600 hover:underline text-sm">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="resources.length === 0" class="text-center py-8 text-gray-400">暂无资源</div>
    </div>

    <!-- Create Dialog -->
    <div v-if="showCreateDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'create-resource-dialog'" v-ai-label="'create-resource-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'create-resource-form-container'">
        <h2 class="text-lg font-bold mb-4">创建资源</h2>
        <form @submit.prevent="handleCreate" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">资源类型</label>
            <input v-model="createForm.resource_type" v-ai-input="'create-resource-type'" type="text" class="input-base" placeholder="如 menu, api, page" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">资源标识</label>
            <input v-model="createForm.resource_key" v-ai-input="'create-resource-key'" type="text" class="input-base" placeholder="如 /api/users, menu.settings" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">显示名称</label>
            <input v-model="createForm.display_name" v-ai-input="'create-resource-display-name'" type="text" class="input-base" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">描述</label>
            <textarea v-model="createForm.description" v-ai-input="'create-resource-description'" class="input-base" rows="3"></textarea>
          </div>
          <div class="flex justify-end gap-3">
            <button type="button" @click="showCreateDialog = false" v-ai-clickable="'cancel-create-resource'" class="btn-secondary">取消</button>
            <button type="submit" v-ai-action="{ name: 'submit-create-resource', handler: handleCreate }" class="btn-primary">创建</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Assign Dialog -->
    <div v-if="showAssignDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'assign-resource-dialog'" v-ai-label="'assign-resource-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'assign-resource-form-container'">
        <h2 class="text-lg font-bold mb-4">分配资源给用户组</h2>
        <p class="text-sm text-gray-500 mb-4">
          资源: {{ selectedResource?.display_name || selectedResource?.resource_key }}
        </p>
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">选择用户组</label>
            <select v-model="assignGroupId" v-ai-input="'assign-resource-group'" class="input-base">
              <option value="">请选择</option>
              <option v-for="g in groups" :key="g.id" :value="g.id">{{ g.name }}</option>
            </select>
          </div>
          <div class="flex justify-end gap-3">
            <button @click="showAssignDialog = false" v-ai-clickable="'cancel-assign-resource'" class="btn-secondary">取消</button>
            <button @click="handleAssign" v-ai-action="{ name: 'submit-assign-resource', handler: handleAssign }" class="btn-primary" :disabled="!assignGroupId">分配</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
