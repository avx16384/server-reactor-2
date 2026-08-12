import { defineStore } from 'pinia';
import { ref } from 'vue';
import { usersApi, type UserInfo } from '../api';

export const useUsersStore = defineStore('users', () => {
  const users = ref<UserInfo[]>([]);
  const total = ref(0);
  const loading = ref(false);

  async function fetchUsers(page = 1, pageSize = 20) {
    loading.value = true;
    try {
      const res = await usersApi.list(page, pageSize);
      if (res.success && res.data) {
        users.value = res.data.items;
        total.value = res.data.total;
      }
    } finally {
      loading.value = false;
    }
  }

  async function createUser(data: Parameters<typeof usersApi.create>[0]) {
    const res = await usersApi.create(data);
    if (res.success) {
      await fetchUsers();
    }
    return res;
  }

  async function updateUser(id: string, data: Parameters<typeof usersApi.update>[1]) {
    const res = await usersApi.update(id, data);
    if (res.success) {
      await fetchUsers();
    }
    return res;
  }

  async function deleteUser(id: string) {
    const res = await usersApi.delete(id);
    if (res.success) {
      await fetchUsers();
    }
    return res;
  }

  return {
    users,
    total,
    loading,
    fetchUsers,
    createUser,
    updateUser,
    deleteUser,
  };
});
