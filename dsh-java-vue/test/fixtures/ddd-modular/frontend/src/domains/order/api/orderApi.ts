import { getJson, postJson } from '../../../shared/lib/http'
import type { Order, OrderStatus, PlaceOrderInput } from '../model/order'

/**
 * Anti-corruption layer for the order context: the only place that knows the backend wire
 * format. Components and stores work with {@link Order}.
 */
interface OrderResponseDto {
  id: string
  customerId: string
  status: OrderStatus
  totalAmount: number | string
  placedAt: string
}

function toOrder(dto: OrderResponseDto): Order {
  return {
    id: dto.id,
    customerId: dto.customerId,
    status: dto.status,
    totalAmount: Number(dto.totalAmount),
    placedAt: dto.placedAt
  }
}

export async function fetchOrders(params: { customerId?: string } = {}): Promise<Order[]> {
  const dtos = await getJson<OrderResponseDto[]>('/orders', params)
  return dtos.map(toOrder)
}

export async function fetchOrder(id: string): Promise<Order> {
  return toOrder(await getJson<OrderResponseDto>(`/orders/${id}`))
}

export async function placeOrder(input: PlaceOrderInput): Promise<Order> {
  return toOrder(await postJson<OrderResponseDto>('/orders', input))
}
