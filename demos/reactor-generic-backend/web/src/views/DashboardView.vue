<script setup lang="ts">
import { useAuthStore } from '../stores/auth';
import { ref, onMounted } from 'vue';
import { tenantsApi, type Tenant } from '../api';

const authStore = useAuthStore();
const tenant = ref<Tenant | null>(null);

onMounted(async () => {
  try {
    const res = await tenantsApi.getCurrent();
    if (res.success && res.data) {
      tenant.value = res.data;
    }
  } catch {}
});
</script>

<template>
  <div>
    <h1 class="page-title">仪表盘</h1>
    <div class="grid grid-cols-1 md:grid-cols-3 gap-6">
      <div class="card">
        <h3 class="text-sm font-medium text-gray-500 mb-2">当前用户</h3>
        <p class="text-xl font-bold">{{ authStore.user?.display_name || authStore.user?.username }}</p>
        <p class="text-sm text-gray-500 mt-1">角色: {{ authStore.user?.role }}</p>
      </div>
      <div class="card">
        <h3 class="text-sm font-medium text-gray-500 mb-2">当前租户</h3>
        <p class="text-xl font-bold">{{ tenant?.display_name || tenant?.name || '-' }}</p>
        <p class="text-sm text-gray-500 mt-1">标识: {{ tenant?.name }}</p>
      </div>
      <div class="card">
        <h3 class="text-sm font-medium text-gray-500 mb-2">系统状态</h3>
        <p class="text-xl font-bold text-green-600">运行中</p>
        <p class="text-sm text-gray-500 mt-1">API 服务正常</p>
      </div>
    </div>

    <div class="mt-8 card">
      <h3 class="text-lg font-medium mb-4">快速导航</h3>
      <div class="grid grid-cols-2 md:grid-cols-4 gap-4">
        <router-link to="/users" class="p-4 border rounded-lg hover:bg-blue-50 transition-colors text-center">
          <div class="text-2xl mb-2">👥</div>
          <div class="text-sm font-medium">用户管理</div>
        </router-link>
        <router-link to="/groups" class="p-4 border rounded-lg hover:bg-blue-50 transition-colors text-center">
          <div class="text-2xl mb-2">🏘️</div>
          <div class="text-sm font-medium">用户组</div>
        </router-link>
        <router-link to="/resources" class="p-4 border rounded-lg hover:bg-blue-50 transition-colors text-center">
          <div class="text-2xl mb-2">📦</div>
          <div class="text-sm font-medium">资源管理</div>
        </router-link>
        <router-link to="/kv" class="p-4 border rounded-lg hover:bg-blue-50 transition-colors text-center">
          <div class="text-2xl mb-2">🗂️</div>
          <div class="text-sm font-medium">KV存储</div>
        </router-link>
      </div>
    </div>
  </div>
</template>
