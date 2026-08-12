<script setup lang="ts">
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { modNavItems } from '../mods.generated';

const authStore = useAuthStore();
const router = useRouter();

function handleLogout() {
  authStore.logout();
  router.push('/login');
}

// 底座核心导航项
const coreNavItems = [
  { path: '/', label: '仪表盘', icon: 'i-carbon-dashboard' },
  { path: '/users', label: '用户管理', icon: 'i-carbon-user-multiple' },
  { path: '/groups', label: '用户组', icon: 'i-carbon-group' },
  { path: '/resources', label: '资源管理', icon: 'i-carbon-catalog' },
  { path: '/kv', label: 'KV存储', icon: 'i-carbon-data-table' },
  { path: '/datasources', label: '数据源', icon: 'i-carbon-data-connected' },
];

const adminNavItems = [
  { path: '/mods', label: '模块管理', icon: 'i-carbon-plug' },
];

// 合并底座导航 + 扩展模块导航
const navItems = computed(() => [
  ...coreNavItems,
  ...(authStore.isSuperAdmin ? adminNavItems : []),
  ...modNavItems,
]);
</script>

<template>
  <div class="min-h-screen flex bg-gray-100" v-ai-role="'app-layout'" v-ai-label="'layout-root'">
    <!-- Sidebar -->
    <aside class="w-64 bg-gray-800 text-white flex flex-col flex-shrink-0" v-ai-role="'sidebar'">
      <div class="p-4 border-b border-gray-700">
        <h1 class="text-lg font-bold">通用后端</h1>
        <p class="text-xs text-gray-400 mt-1">{{ authStore.user?.username }} ({{ authStore.user?.role }})</p>
      </div>
      <nav class="flex-1 p-4 space-y-1" v-ai-role="'nav-menu'">
        <router-link
          v-for="item in navItems"
          :key="item.path"
          :to="item.path"
          v-ai-clickable="{ name: `nav-${item.path}`, description: `导航到${item.label}` }"
          v-ai-data="{ path: item.path, label: item.label }"
          class="flex items-center gap-3 px-3 py-2 rounded-md text-gray-300 hover:bg-gray-700 hover:text-white transition-colors"
          active-class="!bg-blue-600 !text-white"
        >
          <span :class="item.icon" class="text-lg"></span>
          <span>{{ item.label }}</span>
        </router-link>
      </nav>
      <div class="p-4 border-t border-gray-700">
        <button @click="handleLogout" v-ai-action="{ name: 'logout', handler: handleLogout }" class="w-full px-3 py-2 text-sm text-gray-300 hover:text-white hover:bg-gray-700 rounded-md transition-colors">
          退出登录
        </button>
      </div>
    </aside>

    <!-- Main Content -->
    <main class="flex-1 p-8 overflow-auto" v-ai-role="'main-content'">
      <router-view />
    </main>
  </div>
</template>
