import { createRouter, createWebHistory } from 'vue-router'
import OrderList from '../views/OrderList.vue'
import BigOrderComponent from '../components/BigOrderComponent.vue'

const routes = [
  { path: '/', redirect: '/orders' },
  { path: '/orders', name: 'OrderList', component: OrderList },
  { path: '/orders/big', name: 'BigOrder', component: BigOrderComponent }
]

export default createRouter({
  history: createWebHistory(),
  routes
})
