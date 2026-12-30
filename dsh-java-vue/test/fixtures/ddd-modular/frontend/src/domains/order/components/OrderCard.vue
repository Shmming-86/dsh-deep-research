<script setup lang="ts">
import { formatOrderTime, type Order } from '../model/order'

const props = defineProps<{ order: Order }>()
const emit = defineEmits<{ select: [id: string] }>()

const statusLabel: Record<Order['status'], string> = {
  PLACED: '已下单',
  CONFIRMED: '已确认',
  CANCELLED: '已取消'
}
</script>

<template>
  <article class="order-card" @click="emit('select', props.order.id)">
    <header class="order-card__header">
      <code class="order-card__id">{{ props.order.id }}</code>
      <span :class="['order-card__status', `order-card__status--${props.order.status.toLowerCase()}`]">
        {{ statusLabel[props.order.status] }}
      </span>
    </header>
    <p class="order-card__customer">{{ props.order.customerId }}</p>
    <p class="order-card__total">{{ props.order.totalAmount.toFixed(2) }}</p>
    <time class="order-card__time" :datetime="props.order.placedAt">
      {{ formatOrderTime(props.order.placedAt) }}
    </time>
  </article>
</template>

<style scoped>
.order-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  background: #fff;
  cursor: pointer;
}

.order-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.order-card__id {
  font-size: 12px;
  color: #64748b;
  overflow: hidden;
  text-overflow: ellipsis;
}

.order-card__customer {
  margin: 0;
  font-weight: 600;
}

.order-card__total {
  margin: 0;
  font-size: 20px;
}

.order-card__time {
  font-size: 12px;
  color: #64748b;
}

.order-card__status {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 12px;
  background: #e2e8f0;
}

.order-card__status--confirmed {
  background: #dcfce7;
  color: #166534;
}

.order-card__status--cancelled {
  background: #fee2e2;
  color: #991b1b;
}
</style>
