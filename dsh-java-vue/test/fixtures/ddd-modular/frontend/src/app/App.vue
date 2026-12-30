<script setup lang="ts">
import { RouterView } from 'vue-router'
</script>

<template>
  <main class="app">
    <RouterView />
  </main>
</template>

<style>
body {
  margin: 0;
  font-family: ui-sans-serif, system-ui, sans-serif;
  background: #f8fafc;
  color: #0f172a;
}

.app {
  max-width: 960px;
  margin: 0 auto;
  padding: 24px 16px 64px;
}
</style>
