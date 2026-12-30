<template>
  <div id="app-shell">
    <header class="app-header">
      <h1>Acme Order Admin</h1>
      <nav>
        <router-link to="/orders">订单列表</router-link>
        <router-link to="/orders/big">订单工作台</router-link>
      </nav>
    </header>
    <router-view />
  </div>
</template>

<script>
export default {
  name: 'App'
}
</script>

<style>
body {
  margin: 0;
  font-family: Arial, Helvetica, sans-serif;
  background: #f5f6f8;
}

#app-shell {
  padding: 16px 24px 48px;
}

.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16px;
}

.app-header nav a {
  margin-left: 12px;
  color: #1d4ed8;
}
</style>
