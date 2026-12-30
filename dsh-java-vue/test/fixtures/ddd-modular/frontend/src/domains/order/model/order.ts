export type OrderStatus = 'PLACED' | 'CONFIRMED' | 'CANCELLED'

export interface Order {
  id: string
  customerId: string
  status: OrderStatus
  totalAmount: number
  placedAt: string
}

export interface PlaceOrderInput {
  customerId: string
  totalAmount: number
}

export function canConfirm(order: Order): boolean {
  return order.status === 'PLACED'
}

export function formatOrderTime(isoDate: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(isoDate))
}
