<script setup lang="ts">
import { ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';

const authStore = useAuthStore();
const router = useRouter();

const form = ref({
  tenant_name: '',
  tenant_display_name: '',
  username: '',
  password: '',
  display_name: '',
  email: '',
});
const error = ref('');
const loading = ref(false);

async function handleRegister() {
  error.value = '';
  loading.value = true;
  try {
    const res = await authStore.register({
      ...form.value,
      tenant_display_name: form.value.tenant_display_name || undefined,
      display_name: form.value.display_name || undefined,
      email: form.value.email || undefined,
    });
    if (res.success) {
      router.push('/');
    } else {
      error.value = res.message || '注册失败';
    }
  } catch (e: any) {
    error.value = '注册失败，请检查输入';
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="min-h-screen flex items-center justify-center bg-gray-100">
    <div class="card w-full max-w-md">
      <h1 class="text-2xl font-bold text-center mb-8">注册新租户</h1>
      <form @submit.prevent="handleRegister" class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">租户标识</label>
          <input v-model="form.tenant_name" type="text" class="input-base" placeholder="英文标识，如 my-company" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">租户名称</label>
          <input v-model="form.tenant_display_name" type="text" class="input-base" placeholder="显示名称（可选）" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">管理员用户名</label>
          <input v-model="form.username" type="text" class="input-base" placeholder="超级管理员用户名" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">密码</label>
          <input v-model="form.password" type="password" class="input-base" placeholder="请设置密码" required />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">显示名称</label>
          <input v-model="form.display_name" type="text" class="input-base" placeholder="管理员显示名称（可选）" />
        </div>
        <div>
          <label class="block text-sm font-medium text-gray-700 mb-1">邮箱</label>
          <input v-model="form.email" type="email" class="input-base" placeholder="邮箱（可选）" />
        </div>
        <div v-if="error" class="text-red-500 text-sm">{{ error }}</div>
        <button type="submit" class="btn-primary w-full" :disabled="loading">
          {{ loading ? '注册中...' : '注册' }}
        </button>
      </form>
      <div class="mt-4 text-center">
        <router-link to="/login" class="text-blue-600 hover:underline text-sm">已有账号？去登录</router-link>
      </div>
    </div>
  </div>
</template>
