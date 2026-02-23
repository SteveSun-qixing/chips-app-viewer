<script setup lang="ts">
import { ref, onMounted } from 'vue';

const message = ref('');

onMounted(async () => {
  // 使用 Bridge API
  const pluginInfo = await window.chips.plugin.getSelf();
  message.value = `Plugin: ${pluginInfo.id} v${pluginInfo.version}`;
});
</script>

<template>
  <div class="app">
    <h1>chips-app-viewer</h1>
    <p>{{ message }}</p>
  </div>
</template>

<style scoped>
.app {
  padding: var(--spacing-md, 16px);
}
</style>
