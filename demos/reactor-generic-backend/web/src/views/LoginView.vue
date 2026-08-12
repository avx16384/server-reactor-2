<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();
const router = useRouter();

const username = ref('');
const password = ref('');
const error = ref('');
const loading = ref(false);

async function handleLogin() {
  error.value = '';
  loading.value = true;
  try {
    const res = await authStore.login(username.value, password.value);
    if (res.success) {
      router.push('/');
    } else {
      error.value = res.message || '登录失败';
    }
  } catch (e: any) {
    error.value = '用户名或密码错误';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-gray-100">
    <div class="card w-full max-w-md">
      <h1 class="text-2xl font-bold text-center mb-8">通用后端管理系统</h1>
      <form @submit.prevent="handleLogin" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">用户名</label>
          <input v-model="username" type="text" class="input-base" placeholder="请输入用户名" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">密码</label>
          <input v-model="password" type="password" class="input-base" placeholder="请输入密码" required />
        </div>
        <div v-if="error" class="text-red-500 text-sm">{{ error }}</div>
        <button type="submit" class="btn-primary w-full" :disabled="loading">
          {{ loading ? '登录中...' : '登录' }}
        </button>
      </form>
      <div class="mt-4 text-center">
        <router-link to="/register" class="text-blue-600 hover:underline text-sm">还没有账号？注册租户</router-link>
      </div>
    </div>
  </div>
</template>
