import { createStore } from 'vuex'
import axios from 'axios'

const API_BASE = 'http://localhost:8080/api'

const http = axios.create({
  baseURL: API_BASE,
  headers: {
    'X-Requested-With': 'XMLHttpRequest'
  }
})

export default createStore({
  state: {
    orders: [],
    loading: false,
    currentOrder: null
  },
  mutations: {
    SET_ORDERS(state, orders) {
      state.orders = orders
    },
    SET_LOADING(state, loading) {
      state.loading = loading
    },
    SET_CURRENT_ORDER(state, order) {
      state.currentOrder = order
    }
  },
  actions: {
    async fetchOrders({ commit }) {
      commit('SET_LOADING', true)
      try {
        const token = localStorage.getItem('token')
        console.log('fetching orders with token', token)
        if (token) {
          http.defaults.headers.common.Authorization = 'Bearer ' + token
        }
        const response = await http.get('/orders')
        console.log('orders loaded', response.data.length)
        commit('SET_ORDERS', response.data)
      } catch (e) {
        console.log('failed to load orders', e)
      } finally {
        commit('SET_LOADING', false)
      }
    },
    async deleteOrder({ dispatch }, id) {
      await http.delete('/orders/' + id)
      await dispatch('fetchOrders')
    }
  },
  getters: {
    paidOrders: state => state.orders.filter(order => order.status === 'PAID'),
    totalAmount: state =>
      state.orders.reduce((sum, order) => sum + Number(order.amount || 0), 0)
  }
})
