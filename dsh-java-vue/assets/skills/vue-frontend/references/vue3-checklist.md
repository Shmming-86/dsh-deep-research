# Vue 3 + TypeScript checklist and recipes

Reference for `vue-frontend`. Load it for version gates, a pre-handoff checklist, or copy-ready
recipes. Adapt names to the repo but keep the type/lifecycle shape and the canonical layout:
`domains/<context>/{api,model,stores,components,views}` plus `routes.ts`.

## 1. Version gates

| Capability | Minimum | Use |
|---|---|---|
| `defineModel()` stable | Vue 3.4 | Component `v-model`, including named models |
| `v-bind` same-name shorthand (`:id`) | Vue 3.4 | Less template noise; not below 3.4 |
| Reactive props destructure | Vue 3.5 | Destructure `defineProps()` reactively |
| `satisfies` route arrays | TS 4.9 | Typed routes checked against `RouteRecordRaw` |

Use the compatible form when `frontend.version` in the stack profile is below a gate.

## 2. Pre-handoff checklist

**Layout** — one `domains/<context>/`; shared UI under `shared/ui`; no cross-domain deep imports;
`model/` imports no Pinia, router, or HTTP.
**API** — call `api/` functions, never `axios`/`fetch`; `api/types.ts` mirrors the wire DTO;
`model/mappers.ts` maps once; every failure becomes `ApiError { status, code, message, fieldErrors? }`.
**State** — one setup store per context at `stores/<name>Store.ts`; async state is one enum
(`idle | loading | ready | empty | error`); derived values are `computed`, watchers only for effects.
**UI** — `defineProps<Props>()` / `defineEmits<Emits>()` type-only; `v-model` via `defineModel<T>()`;
loading/error/empty/content each render; stable id `:key`; semantic, labelled, keyboard-reachable
controls with visible focus.
**Router and performance** — lazy typed routes, guards in `app/`; optimisations measured; mapper/store
tests plus one failure-state component test; typecheck and lint pass; no new findings.

## 3. Recipes
### Recipe 1 — Typed API function

Map DTO → model in `model/mappers.ts`; the function returns the model type, never the wire type.

```ts
// domains/order/api/order.ts
import { http } from '@/shared/lib/http'
import type { OrderDto } from './types'
import { toOrder } from '../model/mappers'
import type { Order } from '../model/types'

export async function getOrder(id: string, signal?: AbortSignal): Promise<Order> {
  const { data } = await http.get<OrderDto>(`/api/orders/${encodeURIComponent(id)}`, { signal })
  return toOrder(data) // `http` rejects with ApiError; mapping never leaks into components
}
```

### Recipe 2 — Pinia setup store

```ts
// domains/order/stores/orderStore.ts
import { ref } from 'vue'
import { defineStore } from 'pinia'
import { getOrder } from '../api/order'
import type { Order } from '../model/types'
import type { ApiError } from '@/shared/types'
export const useOrderStore = defineStore('order', () => {
  const order = ref<Order | null>(null)
  const status = ref<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
  const error = ref<ApiError | null>(null)
  async function load(id: string): Promise<void> {
    status.value = 'loading'
    error.value = null
    try {
      order.value = await getOrder(id)
      status.value = 'ready'
    } catch (e) {
      error.value = e as ApiError
      status.value = 'error'
    }
  }
  return { order, status, error, load }
})
```

### Recipe 3 — Composable with cleanup

```ts
// domains/order/composables/useOrderPolling.ts
import { onScopeDispose, ref, unref, watch, type MaybeRef } from 'vue'
import { getOrder } from '../api/order'
import type { Order } from '../model/types'
export function useOrderPolling(id: MaybeRef<string>) {
  const order = ref<Order | null>(null)
  let controller: AbortController | null = null
  watch(() => unref(id), async (value) => {
    controller?.abort()
    if (!value) return
    controller = new AbortController()
    order.value = await getOrder(value, controller.signal).catch(() => order.value)
  }, { immediate: true })
  onScopeDispose(() => controller?.abort()) // unmount and effectScope() both clean up
  return { order }
}
```

### Recipe 4 — Async-state composable

```ts
// shared/lib/useAsyncState.ts
import { ref, shallowRef } from 'vue'
import type { ApiError } from '@/shared/types'
export function useAsyncState<T>(load: () => Promise<T>, isEmpty: (v: T) => boolean = () => false) {
  const data = shallowRef<T | null>(null)
  const status = ref<'idle' | 'loading' | 'ready' | 'empty' | 'error'>('idle')
  const error = ref<ApiError | null>(null)
  let requestId = 0
  async function run(): Promise<void> {
    const id = ++requestId
    status.value = 'loading'
    error.value = null
    try {
      const result = await load()
      if (id !== requestId) return // last response wins; drop stale ones
      data.value = result
      status.value = isEmpty(result) ? 'empty' : 'ready'
    } catch (e) {
      if (id === requestId) { error.value = e as ApiError; status.value = 'error' }
    }
  }
  return { data, status, error, run }
}
```

### Recipe 5 — `v-model` component

```vue
<!-- shared/ui/BaseInput.vue -->
<script setup lang="ts">
const model = defineModel<string>({ required: true })
const props = withDefaults(defineProps<{ label: string; error?: string }>(), { error: '' })
</script>

<template>
  <label class="field">
    <span>{{ props.label }}</span>
    <input v-model="model" :aria-invalid="Boolean(props.error)" />
  </label>
  <p v-if="props.error" role="alert">{{ props.error }}</p>
</template>
```

Parent: `<BaseInput v-model="name" label="Name" />`; named model `defineModel<string>('title')`.

### Recipe 6 — Route module

```ts
// domains/order/routes.ts
import type { RouteRecordRaw } from 'vue-router'
export const orderRouteNames = { list: 'order-list', detail: 'order-detail' } as const
export const orderRoutes = [
  { path: '/orders', name: orderRouteNames.list, component: () => import('./views/OrderListView.vue') },
  { path: '/orders/:id', name: orderRouteNames.detail, component: () => import('./views/OrderDetailView.vue'), props: true },
] satisfies RouteRecordRaw[]
```

### Recipe 7 — Component test (Vitest + Vue Test Utils + MSW)

```ts
// domains/order/views/__tests__/OrderDetailView.spec.ts
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import OrderDetailView from '../OrderDetailView.vue'
test('renders the error state', async () => {
  setActivePinia(createPinia())
  server.use(http.get('/api/orders/1', () =>
    HttpResponse.json({ code: 'NOT_FOUND', message: 'Order not found' }, { status: 404 }),
  ))
  const wrapper = mount(OrderDetailView, {
    props: { id: '1' },
    global: { stubs: { RouterLink: true } },
  })
  await flushPromises()
  expect(wrapper.get('[role="alert"]').text()).toContain('Order not found')
})
```
