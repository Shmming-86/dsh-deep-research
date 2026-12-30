import { createRouter, createWebHistory } from 'vue-router'
import { orderRoutes } from '../domains/order/routes'

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/orders' },
    ...orderRoutes
  ]
})
