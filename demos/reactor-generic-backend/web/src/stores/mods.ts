import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { modsApi, type ModInfo } from '../api';

export const useModsStore = defineStore('mods', () => {
  const items = ref<ModInfo[]>([]);
  const loading = ref(false);
  const error = ref<string | null>(null);
  const actioning = ref<Record<string, boolean>>({});

  const loadedCount = computed(() => items.value.filter((item) => item.loaded).length);
  const enabledCount = computed(() => items.value.filter((item) => item.enabled_in_config).length);

  async function fetchMods() {
    loading.value = true;
    error.value = null;
    try {
      const res = await modsApi.list();
      if (res.success && res.data) {
        items.value = res.data;
      } else {
        error.value = res.message ?? '获取模块列表失败';
      }
      return res;
    } catch (err: any) {
      error.value = err?.message ?? '获取模块列表失败';
      throw err;
    } finally {
      loading.value = false;
    }
  }

  async function withAction(name: string, action: () => Promise<any>) {
    actioning.value = { ...actioning.value, [name]: true };
    error.value = null;
    try {
      const res = await action();
      if (!res.success) {
        error.value = res.message ?? '操作失败';
      }
      await fetchMods();
      return res;
    } catch (err: any) {
      error.value = err?.message ?? '操作失败';
      throw err;
    } finally {
      actioning.value = { ...actioning.value, [name]: false };
    }
  }

  function isActioning(name: string) {
    return !!actioning.value[name];
  }

  async function loadMod(name: string) {
    return withAction(`${name}:load`, () => modsApi.load(name));
  }

  async function unloadMod(name: string) {
    return withAction(`${name}:unload`, () => modsApi.unload(name));
  }

  async function reloadMod(name: string) {
    return withAction(`${name}:reload`, () => modsApi.reload(name));
  }

  async function setEnabledInConfig(name: string, enabled: boolean) {
    return withAction(`${name}:config`, () => modsApi.updateConfig(name, enabled));
  }

  return {
    items,
    loading,
    error,
    loadedCount,
    enabledCount,
    fetchMods,
    loadMod,
    unloadMod,
    reloadMod,
    setEnabledInConfig,
    isActioning,
  };
});
