<script setup lang="ts">
import MallView from '@generic/mall/view'
import { useEventBus } from '../eventbus'
import { useAuthStore } from '../stores/auth'

const bus = useEventBus()
const authStore = useAuthStore()
</script>

<template>
  <MallView :event-bus="bus" :current-user="authStore.user" />
</template>
