import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useOrderStore } from './orderStore'
import * as orderApi from '../api/orderApi'
import type { Order } from '../model/order'

vi.mock('../api/orderApi')

const sampleOrder: Order = {
  id: '5f0c1f6e-6a0e-4c5a-9b1e-0e7a2b3c4d5e',
  customerId: 'customer-42',
  status: 'PLACED',
  totalAmount: 129.99,
  placedAt: '2026-11-09T06:00:00Z'
}

beforeEach(() => {
  setActivePinia(createPinia())
  vi.resetAllMocks()
})

describe('orderStore', () => {
  it('loads orders and clears the loading flag', async () => {
    vi.mocked(orderApi.fetchOrders).mockResolvedValue([sampleOrder])

    const store = useOrderStore()
    await store.load()

    expect(store.orders).toHaveLength(1)
    expect(store.orders[0].customerId).toBe('customer-42')
    expect(store.loading).toBe(false)
    expect(store.error).toBeNull()
  })

  it('normalises failures into a user-facing error', async () => {
    vi.mocked(orderApi.fetchOrders).mockRejectedValue(new Error('network down'))

    const store = useOrderStore()
    await store.load()

    expect(store.error).toBe('加载订单失败')
    expect(store.orders).toHaveLength(0)
  })
})
