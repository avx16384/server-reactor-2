<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useGroupsStore } from '../stores/groups';
import { useUsersStore } from '../stores/users';
import { useAuthStore } from '../stores/auth';

const groupsStore = useGroupsStore();
const usersStore = useUsersStore();
const authStore = useAuthStore();

const showCreateDialog = ref(false);
const showMembersDialog = ref(false);
const selectedGroup = ref<any>(null);
const addMemberUserId = ref('');

const createForm = ref({ name: '', description: '' });

onMounted(() => {
  groupsStore.fetchGroups();
  usersStore.fetchUsers();
});

function openCreate() {
  createForm.value = { name: '', description: '' };
  showCreateDialog.value = true;
}

async function handleCreate() {
  await groupsStore.createGroup({
    name: createForm.value.name,
    description: createForm.value.description || undefined,
  });
  showCreateDialog.value = false;
}

async function handleDelete(id: string) {
  if (confirm('确定删除该用户组？')) {
    await groupsStore.deleteGroup(id);
  }
}

async function openMembers(group: any) {
  selectedGroup.value = group;
  await groupsStore.fetchMembers(group.id);
  showMembersDialog.value = true;
}

async function handleAddMember() {
  if (!selectedGroup.value || !addMemberUserId.value) return;
  await groupsStore.addMember(selectedGroup.value.id, addMemberUserId.value);
  addMemberUserId.value = '';
}

async function handleRemoveMember(userId: string) {
  if (!selectedGroup.value) return;
  await groupsStore.removeMember(selectedGroup.value.id, userId);
}

function getUserName(userId: string) {
  const user = usersStore.users.find(u => u.id === userId);
  return user?.display_name || user?.username || userId;
}
</script>

<template>
  <div v-ai-role="'groups-page'" v-ai-label="'groups-view'">
    <div class="flex items-center justify-between mb-6">
      <h1 class="page-title mb-0">用户组管理</h1>
      <button v-if="authStore.isAdmin" @click="openCreate" v-ai-action="{ name: 'open-create-group', handler: openCreate }" class="btn-primary">创建用户组</button>
    </div>

    <div class="card overflow-x-auto" v-ai-role="'groups-table'">
      <table class="w-full text-left">
        <thead>
          <tr class="border-b border-gray-200">
            <th class="py-3 px-4 text-sm font-medium text-gray-600">名称</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">描述</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">创建时间</th>
            <th class="py-3 px-4 text-sm font-medium text-gray-600">操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="group in groupsStore.groups" :key="group.id" class="border-b border-gray-100 hover:bg-gray-50">
            <td class="py-3 px-4 font-medium">{{ group.name }}</td>
            <td class="py-3 px-4 text-gray-500">{{ group.description || '-' }}</td>
            <td class="py-3 px-4 text-sm text-gray-500">{{ new Date(group.created_at).toLocaleDateString() }}</td>
            <td class="py-3 px-4 space-x-2">
              <button @click="openMembers(group)" v-ai-clickable="`open-group-members-${group.id}`" class="text-blue-600 hover:underline text-sm">成员</button>
              <button v-if="authStore.isAdmin" @click="handleDelete(group.id)" v-ai-clickable="`delete-group-${group.id}`" class="text-red-600 hover:underline text-sm">删除</button>
            </td>
          </tr>
        </tbody>
      </table>
      <div v-if="groupsStore.groups.length === 0" class="text-center py-8 text-gray-400">暂无用户组</div>
    </div>

    <!-- Create Dialog -->
    <div v-if="showCreateDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'create-group-dialog'" v-ai-label="'create-group-dialog'">
      <div class="card w-full max-w-md" v-ai-role="'create-group-form-container'">
        <h2 class="text-lg font-bold mb-4">创建用户组</h2>
        <form @submit.prevent="handleCreate" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">名称</label>
            <input v-model="createForm.name" v-ai-input="'create-group-name'" type="text" class="input-base" required />
          </div>
          <div>
            <label class="block text-sm font-medium text-gray-700 mb-1">描述</label>
            <textarea v-model="createForm.description" v-ai-input="'create-group-description'" class="input-base" rows="3"></textarea>
          </div>
          <div class="flex justify-end gap-3">
            <button type="button" @click="showCreateDialog = false" v-ai-clickable="'cancel-create-group'" class="btn-secondary">取消</button>
            <button type="submit" v-ai-action="{ name: 'submit-create-group', handler: handleCreate }" class="btn-primary">创建</button>
          </div>
        </form>
      </div>
    </div>

    <!-- Members Dialog -->
    <div v-if="showMembersDialog" class="fixed inset-0 bg-black/50 flex items-center justify-center z-50" v-ai-role="'group-members-dialog'" v-ai-label="'group-members-dialog'">
      <div class="card w-full max-w-lg" v-ai-role="'group-members-container'">
        <h2 class="text-lg font-bold mb-4">
          用户组成员 - {{ selectedGroup?.name }}
        </h2>

        <!-- Add member -->
        <div v-if="authStore.isAdmin" class="flex gap-2 mb-4">
          <select v-model="addMemberUserId" v-ai-input="'add-group-member-user'" class="input-base flex-1">
            <option value="">选择要添加的用户</option>
            <option v-for="user in usersStore.users" :key="user.id" :value="user.id">
              {{ user.display_name || user.username }}
            </option>
          </select>
          <button @click="handleAddMember" v-ai-action="{ name: 'submit-add-group-member', handler: handleAddMember }" class="btn-primary" :disabled="!addMemberUserId">添加</button>
        </div>

        <!-- Members list -->
        <div class="space-y-2 max-h-60 overflow-y-auto">
          <div v-for="member in groupsStore.currentMembers" :key="member.id"
            class="flex items-center justify-between p-3 bg-gray-50 rounded-md">
            <span>{{ getUserName(member.user_id) }}</span>
            <button v-if="authStore.isAdmin" @click="handleRemoveMember(member.user_id)"
              v-ai-clickable="`remove-group-member-${member.user_id}`" class="text-red-600 hover:underline text-sm">移除</button>
          </div>
          <div v-if="groupsStore.currentMembers.length === 0" class="text-center py-4 text-gray-400">暂无成员</div>
        </div>

        <div class="flex justify-end mt-4">
          <button @click="showMembersDialog = false" v-ai-clickable="'close-group-members-dialog'" class="btn-secondary">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>
