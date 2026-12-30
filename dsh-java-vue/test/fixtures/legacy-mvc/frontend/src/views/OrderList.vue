<template>
  <section class="order-list">
    <h2>订单列表</h2>
    <div class="toolbar">
      <input v-model="keyword" placeholder="客户名称" @keyup.enter="loadOrders" />
      <select v-model="status" @change="loadOrders">
        <option value="">全部状态</option>
        <option value="NEW">新建</option>
        <option value="PAID">已支付</option>
        <option value="CANCELLED">已取消</option>
      </select>
      <button @click="loadOrders">刷新</button>
    </div>

    <p v-if="loading">加载中...</p>
    <table v-else>
      <thead>
        <tr>
          <th>订单号</th>
          <th>客户</th>
          <th>金额</th>
          <th>状态</th>
          <th>创建时间</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="order in orders">
          <td>{{ order.orderNo }}</td>
          <td>{{ order.customerName }}</td>
          <td>{{ order.amount }}</td>
          <td>{{ order.status }}</td>
          <td>{{ order.createdAt }}</td>
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script>
import axios from 'axios'

const api = axios.create({ baseURL: 'http://localhost:8080/api' })

export default {
  name: 'OrderList',
  data() {
    return {
      orders: [],
      keyword: '',
      status: '',
      loading: false
    }
  },
  mounted() {
    this.loadOrders()
  },
  methods: {
    async loadOrders() {
      this.loading = true
      try {
        const response = await api.get('/orders', {
          params: { status: this.status || undefined }
        })
        console.log('order list response', response.data)
        this.orders = response.data
        if (this.keyword) {
          this.orders = this.orders.filter(order =>
            (order.customerName || '').includes(this.keyword)
          )
        }
      } catch (error) {
        console.log('load orders failed', error)
        alert('加载失败')
      } finally {
        this.loading = false
      }
    }
  }
}
</script>

<style scoped>
.order-list {
  padding: 8px;
}

.toolbar {
  display: flex;
  gap: 8px;
  margin-bottom: 12px;
}

table {
  width: 100%;
  border-collapse: collapse;
  background: #fff;
}

td,
th {
  border: 1px solid #ddd;
  padding: 6px 8px;
  text-align: left;
}
</style>
