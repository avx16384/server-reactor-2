import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { modRoutes } from '../mods.generated';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/login',
      name: 'login',
      component: () => import('../views/LoginView.vue'),
      meta: { public: true },
    },
    {
      path: '/register',
      name: 'register',
      component: () => import('../views/RegisterView.vue'),
      meta: { public: true },
    },
    {
      path: '/',
      component: () => import('../views/LayoutView.vue'),
      children: [
        {
          path: '',
          name: 'dashboard',
          component: () => import('../views/DashboardView.vue'),
        },
        {
          path: 'users',
          name: 'users',
          component: () => import('../views/UsersView.vue'),
        },
        {
          path: 'groups',
          name: 'groups',
          component: () => import('../views/GroupsView.vue'),
        },
        {
          path: 'resources',
          name: 'resources',
          component: () => import('../views/ResourcesView.vue'),
        },
        {
          path: 'kv',
          name: 'kv',
          component: () => import('../views/KvStoreView.vue'),
        },
        {
          path: 'datasources',
          name: 'datasources',
          component: () => import('../views/DataSourceView.vue'),
        },
        {
          path: 'mods',
          name: 'mods',
          component: () => import('../views/ModsView.vue'),
        },
        // 扩展模块路由 — 由 mods.toml 配置自动生成
        ...modRoutes,
      ],
    },
  ],
});

router.beforeEach(async (to) => {
  const authStore = useAuthStore();
  if (!to.meta.public && !authStore.isAuthenticated) {
    return '/login';
  }
  if (authStore.isAuthenticated && !authStore.user) {
    await authStore.fetchMe();
  }
});

export default router;
