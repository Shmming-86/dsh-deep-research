<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import OrderCard from '../components/OrderCard.vue'
import { useOrderStore } from '../stores/orderStore'

const store = useOrderStore()
const { orders, loading, error } = storeToRefs(store)
const selectedId = ref<string | null>(null)

onMounted(() => {
  void store.load()
})

function onSelect(id: string): void {
  selectedId.value = id
}
</script>

<template>
  <section class="order-list">
    <header class="order-list__header">
      <h1>订单</h1>
      <span class="order-list__count">{{ orders.length }} 条</span>
    </header>

    <p v-if="loading" class="state">加载中…</p>
    <p v-else-if="error" class="state state--error" role="alert">{{ error }}</p>
    <p v-else-if="orders.length === 0" class="state state--empty">暂无订单</p>

    <div v-else class="order-list__grid">
      <OrderCard
        v-for="order in orders"
        :key="order.id"
        :order="order"
        @select="onSelect"
      />
    </div>

    <p v-if="selectedId" class="order-list__selected">已选择 {{ selectedId }}</p>
  </section>
</template>

<style scoped>
.order-list__header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.order-list__count {
  color: #64748b;
  font-size: 14px;
}

.order-list__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 12px;
  margin-top: 16px;
}

.state {
  padding: 48px;
  text-align: center;
  color: #64748b;
  background: #fff;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
}

.state--error {
  color: #b91c1c;
}

.order-list__selected {
  margin-top: 16px;
  color: #334155;
  font-size: 13px;
}
</style>
