import type { RouteRecordRaw } from 'vue-router'

export const orderRoutes: RouteRecordRaw[] = [
  {
    path: '/orders',
    name: 'order-list',
    component: () => import('./views/OrderListView.vue')
  }
]
