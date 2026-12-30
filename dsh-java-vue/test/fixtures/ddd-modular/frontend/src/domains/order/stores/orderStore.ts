import { computed, ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError } from '../../../shared/lib/http'
import { fetchOrders, placeOrder } from '../api/orderApi'
import type { Order, PlaceOrderInput } from '../model/order'

/**
 * State owner for the order context. The store is the only layer that calls the API module;
 * components call the store.
 */
export const useOrderStore = defineStore('order', () => {
  const orders = ref<Order[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  const count = computed(() => orders.value.length)

  async function load(customerId?: string): Promise<void> {
    loading.value = true
    error.value = null
    try {
      orders.value = await fetchOrders(customerId ? { customerId } : {})
    } catch (cause) {
      error.value = cause instanceof ApiError ? cause.message : '加载订单失败'
    } finally {
      loading.value = false
    }
  }

  async function place(input: PlaceOrderInput): Promise<Order | null> {
    error.value = null
    try {
      const created = await placeOrder(input)
      orders.value = [created, ...orders.value]
      return created
    } catch (cause) {
      error.value = cause instanceof ApiError ? cause.message : '下单失败'
      return null
    }
  }

  return { orders, loading, error, count, load, place }
})
