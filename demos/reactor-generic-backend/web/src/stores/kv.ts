import { defineStore } from 'pinia';
import { ref } from 'vue';
import { kvApi, type KvEntry } from '../api';

export const useKvStore = defineStore('kv', () => {
  const entries = ref<KvEntry[]>([]);
  const total = ref(0);
  const loading = ref(false);

  async function fetchEntries(params?: { namespace?: string; prefix?: string; page?: number; page_size?: number }) {
    loading.value = true;
    try {
      const res = await kvApi.list(params);
      if (res.success && res.data) {
        entries.value = res.data.items;
        total.value = res.data.total;
      }
    } finally {
      loading.value = false;
    }
  }

  async function setEntry(key: string, value: any, namespace = 'default') {
    const res = await kvApi.set(key, value, namespace);
    if (res.success) await fetchEntries();
    return res;
  }

  async function deleteEntry(key: string, namespace = 'default') {
    const res = await kvApi.delete(key, namespace);
    if (res.success) await fetchEntries();
    return res;
  }

  return {
    entries,
    total,
    loading,
    fetchEntries,
    setEntry,
    deleteEntry,
  };
});
