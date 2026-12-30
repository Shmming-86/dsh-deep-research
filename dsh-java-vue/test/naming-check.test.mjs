import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(ROOT, 'scripts', 'naming-check.mjs')

function check(dir, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--format', 'json', ...args], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })
  return { status: result.status, stderr: result.stderr, value: result.stdout ? JSON.parse(result.stdout) : undefined }
}

function makeDir() {
  return mkdtempSync(join(tmpdir(), 'javue-naming-'))
}

function write(dir, path, content) {
  const file = join(dir, path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, content)
}

function withDir(fn) {
  const dir = makeDir()
  try {
    return fn(dir)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

test('clean DDD fixture has no naming findings', () => {
  const { status, value } = check(join(ROOT, 'test', 'fixtures', 'ddd-modular'))
  assert.equal(status, 0)
  assert.equal(value.tool, 'javue-naming')
  assert.deepEqual(value.findings, [])
  assert.ok(value.filesScanned > 20)
})

test('legacy fixture reports the known naming violations', () => {
  const { value } = check(join(ROOT, 'test', 'fixtures', 'legacy-mvc'))
  const ids = value.findings.map(finding => finding.ruleId)
  assert.ok(ids.includes('NAME-F-001'), JSON.stringify(ids))
  assert.ok(ids.includes('NAME-J-003'), JSON.stringify(ids))
})

test('flags Java package/type/constant/field/method/parameter/local/boolean names', () => {
  withDir(dir => {
    write(
      dir,
      'src/main/java/com/Acme/order_service/orderDTO.java',
      `package com.Acme.order_service;

public class orderDTO {
    private static final int max_count = 1;
    private String Name;
    private boolean isActive;

    public boolean getActive() {
        int tmp = 1;
        return true;
    }
}
`,
    )
    const { value } = check(dir)
    const ids = new Set(value.findings.map(finding => finding.ruleId))
    for (const expected of ['NAME-J-001', 'NAME-J-002', 'NAME-J-004', 'NAME-J-005', 'NAME-J-008', 'NAME-J-011']) {
      assert.ok(ids.has(expected), `expected ${expected} in ${[...ids].join(', ')}`)
    }
  })
})

test('accepts compliant Java identifiers', () => {
  withDir(dir => {
    write(
      dir,
      'src/main/java/com/acme/order/OrderService.java',
      `package com.acme.order;

public class OrderService {
    private static final int MAX_COUNT = 1;
    private boolean active;

    public boolean isActive() {
        return active;
    }

    public void placeOrder(OrderId orderId) {
        int retryCount = 0;
    }
}
`,
    )
    const { value } = check(dir)
    assert.deepEqual(value.findings, [])
  })
})

test('flags Vue component/props/emits/CSS naming', () => {
  withDir(dir => {
    write(
      dir,
      'src/components/BadComponent.vue',
      `<template><div class="orderCard"></div></template>
<script setup lang="ts">
defineOptions({ name: 'badComponent' })
const props = defineProps({ order_id: String, flag: Boolean })
const emit = defineEmits(['orderSelected'])
</script>
<style scoped>.orderCard { color: red; }</style>
`,
    )
    const { value } = check(dir)
    const ids = new Set(value.findings.map(finding => finding.ruleId))
    for (const expected of ['NAME-F-001', 'NAME-F-002', 'NAME-F-004', 'NAME-F-005', 'NAME-F-009']) {
      assert.ok(ids.has(expected), `expected ${expected} in ${[...ids].join(', ')}`)
    }
  })
})

test('accepts compliant Vue component naming', () => {
  withDir(dir => {
    write(
      dir,
      'src/components/OrderCard.vue',
      `<template><div class="order-card__title"></div></template>
<script setup lang="ts">
defineOptions({ name: 'OrderCard' })
const props = defineProps({ orderId: String, isEditable: Boolean })
const emit = defineEmits(['order-selected'])
</script>
<style scoped>.order-card__title { color: red; }</style>
`,
    )
    const { value } = check(dir)
    assert.deepEqual(value.findings, [])
  })
})

test('flags TypeScript module/type/constant/variable names', () => {
  withDir(dir => {
    write(
      dir,
      'src/order-api.ts',
      `const baseURL = '/api'
function getData() { return baseURL }
export const defaultPageSize = 20
type IOrder = { id: string }
`,
    )
    const { value } = check(dir)
    const ids = new Set(value.findings.map(finding => finding.ruleId))
    for (const expected of ['NAME-F-010', 'NAME-F-008', 'NAME-F-007', 'NAME-F-006']) {
      assert.ok(ids.has(expected), `expected ${expected} in ${[...ids].join(', ')}`)
    }
  })
})

test('accepts compliant TypeScript naming', () => {
  withDir(dir => {
    write(
      dir,
      'src/orderApi.ts',
      `const baseUrl = '/api'
export function fetchOrders() { return baseUrl }
export const DEFAULT_PAGE_SIZE = 20
export interface OrderResponseDto { id: string }
export const useOrderStore = defineStore('order', () => ({}))
`,
    )
    const { value } = check(dir)
    assert.deepEqual(value.findings, [])
  })
})

test('caps findings, renders markdown, and rejects a bad root', () => {
  withDir(dir => {
    write(
      dir,
      'src/Bad.vue',
      `<script setup>defineOptions({ name: 'bad' })</script>\n<style>.badName{}</style>\n`,
    )
    const capped = check(dir, ['--max-findings', '1']).value
    assert.equal(capped.findings.length, 1)
    assert.equal(capped.summary.truncated, true)
    const markdown = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--format', 'markdown'], { encoding: 'utf8' })
    assert.equal(markdown.status, 0)
    assert.match(markdown.stdout, /# Naming check/)
    const bad = spawnSync(process.execPath, [SCRIPT, '--root', join(dir, 'missing')], { encoding: 'utf8' })
    assert.equal(bad.status, 2)
    assert.match(bad.stderr, /root is not a directory/)
  })
})
