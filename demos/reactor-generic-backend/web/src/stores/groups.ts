import { defineStore } from 'pinia';
import { ref } from 'vue';
import { groupsApi, resourcesApi, type UserGroup, type GroupMember, type Resource } from '../api';

export const useGroupsStore = defineStore('groups', () => {
  const groups = ref<UserGroup[]>([]);
  const total = ref(0);
  const loading = ref(false);
  const currentMembers = ref<GroupMember[]>([]);
  const currentResources = ref<Resource[]>([]);

  async function fetchGroups(page = 1, pageSize = 20) {
    loading.value = true;
    try {
      const res = await groupsApi.list(page, pageSize);
      if (res.success && res.data) {
        groups.value = res.data.items;
        total.value = res.data.total;
      }
    } finally {
      loading.value = false;
    }
  }

  async function createGroup(data: { name: string; description?: string }) {
    const res = await groupsApi.create(data);
    if (res.success) await fetchGroups();
    return res;
  }

  async function updateGroup(id: string, data: { name?: string; description?: string }) {
    const res = await groupsApi.update(id, data);
    if (res.success) await fetchGroups();
    return res;
  }

  async function deleteGroup(id: string) {
    const res = await groupsApi.delete(id);
    if (res.success) await fetchGroups();
    return res;
  }

  async function fetchMembers(groupId: string) {
    const res = await groupsApi.listMembers(groupId);
    if (res.success && res.data) {
      currentMembers.value = res.data;
    }
    return res;
  }

  async function addMember(groupId: string, userId: string) {
    const res = await groupsApi.addMember(groupId, userId);
    if (res.success) await fetchMembers(groupId);
    return res;
  }

  async function removeMember(groupId: string, userId: string) {
    const res = await groupsApi.removeMember(groupId, userId);
    if (res.success) await fetchMembers(groupId);
    return res;
  }

  async function fetchGroupResources(groupId: string) {
    const res = await resourcesApi.listGroupResources(groupId);
    if (res.success && res.data) {
      currentResources.value = res.data;
    }
    return res;
  }

  async function assignResource(groupId: string, resourceId: string) {
    const res = await resourcesApi.assignToGroup(groupId, resourceId);
    if (res.success) await fetchGroupResources(groupId);
    return res;
  }

  async function removeResource(groupId: string, resourceId: string) {
    const res = await resourcesApi.removeFromGroup(groupId, resourceId);
    if (res.success) await fetchGroupResources(groupId);
    return res;
  }

  return {
    groups,
    total,
    loading,
    currentMembers,
    currentResources,
    fetchGroups,
    createGroup,
    updateGroup,
    deleteGroup,
    fetchMembers,
    addMember,
    removeMember,
    fetchGroupResources,
    assignResource,
    removeResource,
  };
});
