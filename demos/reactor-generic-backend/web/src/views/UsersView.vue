<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useUsersStore } from '../stores/users';
import { useAuthStore } from '../stores/auth';

const usersStore = useUsersStore();
const authStore = useAuthStore();

const showCreateDialog = ref(false);
const showEditDialog = ref(false);
const editingUser = ref<any>(null);

const createForm = ref({
  username: '',
  password: '',
  display_name: '',
  email: '',
  role: 'user',
  parent_id: '',
});

const editForm = ref({
  display_name: '',
  email: '',
  role: '',
  is_active: true,
});

onMounted(() => {
  usersStore.fetchUsers();
});

function openCreate() {
  createForm.value = { username: '', password: '', display_name: '', email: '', role: 'user', parent_id: '' };
  showCreateDialog.value = true;
}

async function handleCreate() {
  await usersStore.createUser({
    ...createForm.value,
    display_name: createForm.value.display_name || undefined,
    email: createForm.value.email || undefined,
    parent_id: createForm.value.parent_id || undefined,
  });
  showCreateDialog.value = false;
}

function openEdit(user: any) {
  editingUser.value = user;
  editForm.value = {
    display_name: user.display_name || '',
    email: user.email || '',
    role: user.role,
    is_active: true,
  };
  showEditDialog.value = true;
}

async function handleEdit() {
  if (!editingUser.value) return;
  await usersStore.updateUser(editingUser.value.id, {
    display_name: editForm.value.display_name || undefined,
    email: editForm.value.email || undefined,
    role: editForm.value.role || undefined,
    is_active: editForm.value.is_active,
  });
  showEditDialog.value = false;
}

async function handleDelete(id: string) {
  if (confirm('确定删除该用户？')) {
    await usersStore.deleteUser(id);
  }
}

const roleLabels: Record<string, string> = {
  super_admin: '超级管理员',
  admin: '管理员',
  user: '普通用户',
};
</script>

<template>
  <div v-ai-role="'users-page'" v-ai-label="'users-view'">
    <div class="flex items-center justify-between mb-6">
      <h1 class="page-title mb-0">用户管理</h1>
      <button v-if="authStore.isAdmin" @click="openCreate" v-ai-action="{ name: 'open-create-user', handler: openCreate }" class="btn-primary">创建用户</button>
    </div>

    <div class="card overflow-x-auto" v-ai-role="'users-table'">
      <table class="w-full text-left">
        <thead>
          <tr class="border-b border-gray-200">
            <th class="py-3 px-4 text-sm font-medium text-gray-600">用户名</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">显示名称</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">邮箱</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">角色</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="user in usersStore.users" :key="user.id" v-ai-data="{ userId: user.id, username: user.username, role: user.role }" class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-3 px-4">{{ user.username }}</td>
            <td class="py-3 px-4">{{ user.display_name || '-' }}</td>
            <td class="py-3 px-4">{{ user.email || '-' }}</td>
            <td class="py-3 px-4">
              <span class="px-2 py-1 text-xs rounded-full" :class="{
                'bg-red-100 text-red-700': user.role === 'super_admin',
                'bg-blue-100 text-blue-700': user.role === 'admin',
                'bg-gray-100 text-gray-700': user.role === 'user',
              }">
                {{ roleLabels[user.role] || user.role }}
              </span>
            </td>
            <td class="py-3 px-4 space-x-2">
              <button v-if="authStore.isAdmin" @click="openEdit(user)" v-ai-clickable="`edit-user-${user.id}`" class="text-blue-600 hover:underline text-sm">编辑</button>
              <button v-if="authStore.isSuperAdmin" @click="handleDelete(user.id)" v-ai-clickable="`delete-user-${user.id}`" class="text-red-600 hover:underline text-sm">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="usersStore.users.length === 0" class="text-center py-8 text-gray-400">暂无用户数据</div>
    </div>

    <!-- Create Dialog -->
    <div v-if="showCreateDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'create-user-dialog'" v-ai-label="'create-user-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'create-user-form-container'">
        <h2 class="text-lg font-bold mb-4">创建用户</h2>
        <form @submit.prevent="handleCreate" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">用户名</label>
            <input v-model="createForm.username" v-ai-input="'create-user-username'" type="text" class="input-base" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">密码</label>
            <input v-model="createForm.password" v-ai-input="'create-user-password'" type="password" class="input-base" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">显示名称</label>
            <input v-model="createForm.display_name" v-ai-input="'create-user-display-name'" type="text" class="input-base" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">邮箱</label>
            <input v-model="createForm.email" v-ai-input="'create-user-email'" type="email" class="input-base" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">角色</label>
            <select v-model="createForm.role" v-ai-input="'create-user-role'" class="input-base">
              <option value="user">普通用户</option>
              <option value="admin" v-if="authStore.isSuperAdmin">管理员</option>
              <option value="super_admin" v-if="authStore.isSuperAdmin">超级管理员</option>
            </select>
          </div>
          <div class="flex justify-end gap-3">
            <button type="button" @click="showCreateDialog = false" v-ai-clickable="'cancel-create-user'" class="btn-secondary">取消</button>
            <button type="submit" v-ai-action="{ name: 'submit-create-user', handler: handleCreate }" class="btn-primary">创建</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Edit Dialog -->
    <div v-if="showEditDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'edit-user-dialog'" v-ai-label="'edit-user-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'edit-user-form-container'">
        <h2 class="text-lg font-bold mb-4">编辑用户</h2>
        <form @submit.prevent="handleEdit" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">显示名称</label>
            <input v-model="editForm.display_name" v-ai-input="'edit-user-display-name'" type="text" class="input-base" />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">邮箱</label>
            <input v-model="editForm.email" v-ai-input="'edit-user-email'" type="email" class="input-base" />
          </div>
          <div v-if="authStore.isSuperAdmin">
            <label class="block text-sm font-medium text-gray-700 mb-1">角色</label>
            <select v-model="editForm.role" v-ai-input="'edit-user-role'" class="input-base">
              <option value="user">普通用户</option>
              <option value="admin">管理员</option>
              <option value="super_admin">超级管理员</option>
            </select>
          </div>
          <div class="flex justify-end gap-3">
            <button type="button" @click="showEditDialog = false" v-ai-clickable="'cancel-edit-user'" class="btn-secondary">取消</button>
            <button type="submit" v-ai-action="{ name: 'submit-edit-user', handler: handleEdit }" class="btn-primary">保存</button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
