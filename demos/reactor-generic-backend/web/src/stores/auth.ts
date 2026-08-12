import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { authApi, type UserInfo } from '../api';

export const useAuthStore = defineStore('auth', () => {
  const token = ref<string | null>(localStorage.getItem('token'));
  const user = ref<UserInfo | null>(null);

  const isAuthenticated = computed(() => !!token.value);
  const isSuperAdmin = computed(() => user.value?.role === 'super_admin');
  const isAdmin = computed(() => user.value?.role === 'admin' || user.value?.role === 'super_admin');

  async function login(username: string, password: string) {
    const res = await authApi.login({ username, password });
    if (res.success && res.data) {
      token.value = res.data.token;
      user.value = res.data.user;
      localStorage.setItem('token', res.data.token);
    }
    return res;
  }

  async function register(data: Parameters<typeof authApi.register>[0]) {
    const res = await authApi.register(data);
    if (res.success && res.data) {
      token.value = res.data.token;
      user.value = res.data.user;
      localStorage.setItem('token', res.data.token);
    }
    return res;
  }

  async function fetchMe() {
    if (!token.value) return;
    try {
      const res = await authApi.getMe();
      if (res.success && res.data) {
        user.value = res.data;
      }
    } catch {
      logout();
    }
  }

  function logout() {
    token.value = null;
    user.value = null;
    localStorage.removeItem('token');
  }

  return {
    token,
    user,
    isAuthenticated,
    isSuperAdmin,
    isAdmin,
    login,
    register,
    fetchMe,
    logout,
  };
});
