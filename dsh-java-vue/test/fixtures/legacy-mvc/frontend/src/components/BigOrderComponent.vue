<template>
  <div class="order-workbench">
    <div class="workbench-header">
      <div>
        <h2>订单工作台</h2>
        <p class="subtitle">
          共 {{ orders.length }} 个订单，当前第 {{ page }} / {{ totalPages }} 页
        </p>
      </div>
      <div class="header-actions">
        <button :disabled="loading" @click="loadOrders">
          {{ loading ? '刷新中...' : '刷新' }}
        </button>
        <button :disabled="selectedIds.length === 0" @click="exportCsv">导出选中</button>
        <button :disabled="selectedIds.length === 0" @click="batchConfirm">批量确认</button>
      </div>
    </div>

    <div class="stat-row">
      <div class="stat-card" v-for="stat in stats">
        <span class="stat-label">{{ stat.label }}</span>
        <span class="stat-value">{{ stat.value }}</span>
      </div>
    </div>

    <div class="filter-row">
      <input v-model="filters.keyword" placeholder="订单号 / 客户名称" @keyup.enter="applyFilters" />
      <select v-model="filters.status" @change="applyFilters">
        <option value="">全部状态</option>
        <option value="NEW">新建</option>
        <option value="PAID">已支付</option>
        <option value="REVIEWING">审核中</option>
        <option value="CANCELLED">已取消</option>
      </select>
      <input v-model.number="filters.minAmount" type="number" placeholder="最低金额" />
      <input v-model.number="filters.maxAmount" type="number" placeholder="最高金额" />
      <label class="check">
        <input v-model="filters.onlyOverdue" type="checkbox" />
        仅看超期
      </label>
      <button @click="applyFilters">查询</button>
      <button @click="resetFilters">重置</button>
    </div>

    <p v-if="loading" class="state">加载中...</p>
    <p v-else-if="errorMessage" class="state state-error">{{ errorMessage }}</p>
    <p v-else-if="filteredOrders.length === 0" class="state">没有符合条件的订单</p>

    <table v-else class="order-table">
      <thead>
        <tr>
          <th>
            <input type="checkbox" :checked="allSelected" @change="toggleAll" />
          </th>
          <th>订单号</th>
          <th>客户</th>
          <th>金额</th>
          <th>状态</th>
          <th>创建时间</th>
          <th>备注</th>
          <th>操作</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="order in pagedOrders"
          v-if="order.amount > 0"
          :class="{ overdue: isOverdue(order) }"
        >
          <td>
            <input type="checkbox" :value="order.id" v-model="selectedIds" />
          </td>
          <td>{{ order.orderNo }}</td>
          <td v-html="order.customerName"></td>
          <td>{{ order.amount | currency }}</td>
          <td>
            <span :class="['badge', statusClass(order.status)]">
              {{ statusText(order.status) }}
            </span>
          </td>
          <td>{{ formatDate(order.createdAt) }}</td>
          <td class="remark-cell" v-html="buildRemarkHtml(order.remark)"></td>
          <td class="row-actions">
            <button @click="selectOrder(order)">详情</button>
            <button @click="changeStatus(order, 'PAID')">标记支付</button>
            <button @click="removeOrder(order)">删除</button>
          </td>
        </tr>
      </tbody>
    </table>

    <div class="pagination" v-if="filteredOrders.length > 0">
      <button :disabled="page === 1" @click="prevPage">上一页</button>
      <span>第 {{ page }} 页</span>
      <button :disabled="page >= totalPages" @click="nextPage">下一页</button>
      <select v-model.number="pageSize" @change="page = 1">
        <option :value="10">10 条/页</option>
        <option :value="20">20 条/页</option>
        <option :value="50">50 条/页</option>
      </select>
    </div>

    <div class="detail-panel" v-if="selectedOrder">
      <div class="detail-header">
        <h3>订单 {{ selectedOrder.orderNo }}</h3>
        <button @click="closeDetail">关闭</button>
      </div>
      <dl class="detail-grid">
        <dt>客户</dt>
        <dd>{{ selectedOrder.customerName }}</dd>
        <dt>金额</dt>
        <dd>{{ selectedOrder.amount | currency }}</dd>
        <dt>状态</dt>
        <dd>{{ statusText(selectedOrder.status) }}</dd>
        <dt>创建时间</dt>
        <dd>{{ formatDate(selectedOrder.createdAt) }}</dd>
      </dl>
      <div class="remark-block">
        <h4>客户备注</h4>
        <div class="remark-body" v-html="selectedOrder.remark"></div>
      </div>
      <div class="remark-editor">
        <textarea v-model="remarkDraft" placeholder="补充备注"></textarea>
        <button @click="saveRemark">保存备注</button>
      </div>
    </div>
  </div>
</template>

<script>
import axios from 'axios'

const API_BASE = 'http://localhost:8080/api'

const http = axios.create({
  baseURL: API_BASE,
  timeout: 15000,
  headers: { 'X-Requested-With': 'XMLHttpRequest' }
})

const STATUS_TEXT = {
  NEW: '新建',
  PAID: '已支付',
  REVIEWING: '审核中',
  CANCELLED: '已取消'
}

export default {
  name: 'BigOrderComponent',

  filters: {
    currency(value) {
      if (value === null || value === undefined) {
        return '-'
      }
      return '¥' + Number(value).toFixed(2)
    }
  },

  data() {
    return {
      orders: [],
      loading: false,
      errorMessage: '',
      selectedIds: [],
      selectedOrder: null,
      remarkDraft: '',
      page: 1,
      pageSize: 10,
      filters: {
        keyword: '',
        status: '',
        minAmount: null,
        maxAmount: null,
        onlyOverdue: false
      }
    }
  },

  computed: {
    stats() {
      const total = this.orders.reduce((sum, order) => sum + Number(order.amount || 0), 0)
      return [
        { label: '订单数', value: this.orders.length },
        { label: '总金额', value: '¥' + total.toFixed(2) },
        { label: '已支付', value: this.orders.filter(order => order.status === 'PAID').length },
        { label: '已取消', value: this.orders.filter(order => order.status === 'CANCELLED').length }
      ]
    },
    filteredOrders() {
      return this.orders.filter(order => {
        const keyword = this.filters.keyword.trim()
        if (keyword && !(order.orderNo + order.customerName).includes(keyword)) {
          return false
        }
        if (this.filters.status && order.status !== this.filters.status) {
          return false
        }
        if (this.filters.minAmount && Number(order.amount) < this.filters.minAmount) {
          return false
        }
        if (this.filters.maxAmount && Number(order.amount) > this.filters.maxAmount) {
          return false
        }
        if (this.filters.onlyOverdue && !this.isOverdue(order)) {
          return false
        }
        return true
      })
    },
    pagedOrders() {
      const start = (this.page - 1) * this.pageSize
      return this.filteredOrders.slice(start, start + this.pageSize)
    },
    totalPages() {
      return Math.max(1, Math.ceil(this.filteredOrders.length / this.pageSize))
    },
    allSelected() {
      return (
        this.pagedOrders.length > 0 &&
        this.pagedOrders.every(order => this.selectedIds.includes(order.id))
      )
    }
  },

  watch: {
    filters: {
      deep: true,
      handler() {
        this.page = 1
      }
    },
    selectedOrder(order) {
      console.log('detail changed', order && order.id)
    }
  },

  mounted() {
    const token = localStorage.getItem('token')
    console.log('token from localStorage', token)
    this.loadOrders()
  },

  beforeUnmount() {
    this.orders = []
  },

  methods: {
    async loadOrders() {
      this.loading = true
      this.errorMessage = ''
      try {
        const response = await http.get('/orders', {
          params: { status: this.filters.status || undefined }
        })
        console.log('orders loaded', response.data)
        this.orders = response.data
      } catch (error) {
        console.log('load orders failed', error)
        this.errorMessage = '加载订单失败'
      } finally {
        this.loading = false
      }
    },

    selectOrder(order) {
      this.selectedOrder = order
      this.remarkDraft = order.remark || ''
      console.log('selected order', order.id)
    },

    closeDetail() {
      this.selectedOrder = null
      this.remarkDraft = ''
    },

    async changeStatus(order, status) {
      try {
        await http.put('/orders/' + order.id + '/status', null, { params: { status } })
        order.status = status
        console.log('status updated', order.id, status)
      } catch (error) {
        console.log('status update failed', error)
        alert('更新状态失败')
      }
    },

    async removeOrder(order) {
      if (!window.confirm('确定删除订单 ' + order.orderNo + ' 吗？')) {
        return
      }
      try {
        await http.delete('/orders/' + order.id)
        this.orders = this.orders.filter(item => item.id !== order.id)
        if (this.selectedOrder && this.selectedOrder.id === order.id) {
          this.closeDetail()
        }
        console.log('order removed', order.id)
      } catch (error) {
        console.log('remove order failed', error)
        alert('删除失败')
      }
    },

    async batchConfirm() {
      for (const id of this.selectedIds) {
        const order = this.orders.find(item => item.id === id)
        if (order && order.status === 'NEW') {
          await this.changeStatus(order, 'PAID')
        }
      }
      this.selectedIds = []
    },

    async saveRemark() {
      if (!this.selectedOrder) {
        return
      }
      this.$set(this.selectedOrder, 'remark', this.remarkDraft)
      try {
        await http.put('/orders/' + this.selectedOrder.id + '/remark', {
          remark: this.remarkDraft
        })
        console.log('remark saved', this.selectedOrder.id)
      } catch (error) {
        console.log('save remark failed', error)
      }
    },

    applyFilters() {
      this.page = 1
      this.loadOrders()
    },

    resetFilters() {
      this.filters.keyword = ''
      this.filters.status = ''
      this.filters.minAmount = null
      this.filters.maxAmount = null
      this.filters.onlyOverdue = false
      this.page = 1
      this.loadOrders()
    },

    exportCsv() {
      const selected = this.orders.filter(order => this.selectedIds.includes(order.id))
      const header = 'id,orderNo,customerName,amount,status\n'
      const rows = selected.map(order => {
        return [order.id, order.orderNo, order.customerName, order.amount, order.status].join(',')
      })
      const blob = new Blob([header + rows.join('\n')], { type: 'text/csv;charset=utf-8' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = 'orders.csv'
      link.click()
      console.log('exported rows', selected.length)
    },

    formatDate(value) {
      if (!value) {
        return '-'
      }
      const date = new Date(value)
      const pad = number => (number < 10 ? '0' + number : '' + number)
      return (
        date.getFullYear() +
        '-' +
        pad(date.getMonth() + 1) +
        '-' +
        pad(date.getDate()) +
        ' ' +
        pad(date.getHours()) +
        ':' +
        pad(date.getMinutes())
      )
    },

    statusText(status) {
      return STATUS_TEXT[status] || status
    },

    statusClass(status) {
      return 'badge-' + String(status || '').toLowerCase()
    },

    isOverdue(order) {
      if (!order.createdAt) {
        return false
      }
      const created = new Date(order.createdAt).getTime()
      return Date.now() - created > 7 * 24 * 60 * 60 * 1000
    },

    buildRemarkHtml(remark) {
      if (!remark) {
        return '<span class="muted">无</span>'
      }
      return '<span class="remark-text">' + String(remark) + '</span>'
    },

    toggleAll(event) {
      if (event.target.checked) {
        this.selectedIds = this.pagedOrders.map(order => order.id)
      } else {
        this.selectedIds = []
      }
    },

    prevPage() {
      if (this.page > 1) {
        this.page -= 1
      }
    },

    nextPage() {
      if (this.page < this.totalPages) {
        this.page += 1
      }
    }
  }
}
</script>

<style scoped>
.order-workbench {
  padding: 8px;
}

.workbench-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
}

.subtitle {
  color: #6b7280;
  font-size: 13px;
}

.header-actions button {
  margin-left: 8px;
}

.stat-row {
  display: flex;
  gap: 12px;
  margin: 12px 0;
}

.stat-card {
  flex: 1;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
}

.stat-label {
  color: #6b7280;
  font-size: 12px;
}

.stat-value {
  font-size: 18px;
  font-weight: 600;
}

.filter-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 10px;
}

.order-table {
  width: 100%;
  border-collapse: collapse;
  background: #fff;
}

.order-table td,
.order-table th {
  border: 1px solid #e5e7eb;
  padding: 6px 8px;
  text-align: left;
  font-size: 13px;
}

.order-table tr.overdue {
  background: #fff7ed;
}

.badge {
  display: inline-block;
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 12px;
  background: #e5e7eb;
}

.badge-paid {
  background: #dcfce7;
  color: #166534;
}

.badge-cancelled {
  background: #fee2e2;
  color: #991b1b;
}

.remark-cell {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-actions button {
  margin-right: 4px;
}

.pagination {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}

.detail-panel {
  margin-top: 16px;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  padding: 12px 16px;
}

.detail-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.detail-grid {
  display: grid;
  grid-template-columns: 80px 1fr;
  gap: 4px 8px;
}

.remark-block {
  margin-top: 12px;
}

.remark-body {
  border: 1px dashed #d1d5db;
  padding: 8px;
  min-height: 40px;
}

.remark-editor {
  margin-top: 12px;
  display: flex;
  gap: 8px;
}

.remark-editor textarea {
  flex: 1;
  min-height: 60px;
}

.state {
  background: #fff;
  border: 1px solid #e5e7eb;
  padding: 24px;
  text-align: center;
}

.state-error {
  color: #b91c1c;
}

.muted {
  color: #9ca3af;
}
</style>
