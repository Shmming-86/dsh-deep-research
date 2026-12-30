import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SCRIPT = join(ROOT, 'scripts', 'module-check.mjs')

function check(dir, args = []) {
  const result = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--format', 'json', ...args], {
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  })
  return { status: result.status, stderr: result.stderr, value: result.stdout ? JSON.parse(result.stdout) : undefined }
}

function makeDir() {
  return mkdtempSync(join(tmpdir(), 'javue-modules-'))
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

const JAVA = (pkg, body = '') => `package ${pkg};\n${body}\npublic class Type {}\n`

test('clean DDD fixture has no module-structure findings', () => {
  const { status, value } = check(join(ROOT, 'test', 'fixtures', 'ddd-modular'))
  assert.equal(status, 0)
  assert.equal(value.tool, 'javue-modules')
  assert.deepEqual(value.findings, [])
  assert.equal(value.backend.contexts.length, 1)
  assert.equal(value.frontend.contexts.length, 1)
})

test('legacy fixture reports package-by-layer and flat frontend layout', () => {
  const { value } = check(join(ROOT, 'test', 'fixtures', 'legacy-mvc'))
  const ids = value.findings.map(finding => finding.ruleId)
  assert.ok(ids.includes('MOD-J-001'), JSON.stringify(ids))
  assert.ok(ids.includes('MOD-F-001'), JSON.stringify(ids))
})

test('flags package-by-layer backend layout', () => {
  withDir(dir => {
    write(dir, 'src/main/java/com/acme/controller/OrderController.java', JAVA('com.acme.controller'))
    write(dir, 'src/main/java/com/acme/service/OrderService.java', JAVA('com.acme.service'))
    write(dir, 'src/main/java/com/acme/repository/OrderRepository.java', JAVA('com.acme.repository'))
    const { value } = check(dir)
    assert.ok(value.findings.some(finding => finding.ruleId === 'MOD-J-001'))
  })
})

test('flags domain importing a framework and cross-context internal access', () => {
  withDir(dir => {
    write(
      dir,
      'src/main/java/com/acme/order/domain/model/Order.java',
      `package com.acme.order.domain.model;\nimport org.springframework.stereotype.Component;\npublic class Order {}\n`,
    )
    write(dir, 'src/main/java/com/acme/billing/domain/model/Invoice.java', JAVA('com.acme.billing.domain.model'))
    write(
      dir,
      'src/main/java/com/acme/order/application/PlaceOrderHandler.java',
      `package com.acme.order.application;\nimport com.acme.billing.domain.model.Invoice;\npublic class PlaceOrderHandler {}\n`,
    )
    const ids = check(dir).value.findings.map(finding => finding.ruleId)
    assert.ok(ids.includes('MOD-J-003'), JSON.stringify(ids))
    assert.ok(ids.includes('MOD-J-004'), JSON.stringify(ids))
  })
})

test('flags cycles between bounded contexts', () => {
  withDir(dir => {
    write(
      dir,
      'src/main/java/com/acme/order/application/OrderHandler.java',
      `package com.acme.order.application;\nimport com.acme.billing.application.BillingHandler;\npublic class OrderHandler {}\n`,
    )
    write(
      dir,
      'src/main/java/com/acme/billing/application/BillingHandler.java',
      `package com.acme.billing.application;\nimport com.acme.order.application.OrderHandler;\npublic class BillingHandler {}\n`,
    )
    const ids = check(dir).value.findings.map(finding => finding.ruleId)
    assert.ok(ids.includes('MOD-J-005'), JSON.stringify(ids))
  })
})

test('flags package/path mismatch', () => {
  withDir(dir => {
    write(
      dir,
      'src/main/java/com/acme/order/domain/model/Order.java',
      `package com.acme.billing.domain.model;\npublic class Order {}\n`,
    )
    const ids = check(dir).value.findings.map(finding => finding.ruleId)
    assert.ok(ids.includes('MOD-J-007'), JSON.stringify(ids))
  })
})

test('flags flat frontend layers, cross-domain deep imports, cycles, and shared leaks', () => {
  withDir(dir => {
    write(dir, 'src/components/GlobalWidget.vue', '<template><div /></template>\n')
    write(
      dir,
      'src/domains/order/views/OrderView.vue',
      `<script setup lang="ts">\nimport BillingView from '../../billing/views/BillingView.vue'\n</script>\n`,
    )
    write(
      dir,
      'src/domains/billing/views/BillingView.vue',
      `<script setup lang="ts">\nimport OrderView from '../../order/views/OrderView.vue'\n</script>\n`,
    )
    write(dir, 'src/domains/order/api/orderApi.ts', 'export function fetchOrders() { return [] }\n')
    write(dir, 'src/domains/order/model/order.ts', 'export interface Order { id: string }\n')
    write(dir, 'src/domains/billing/api/billingApi.ts', 'export function fetchInvoices() { return [] }\n')
    write(dir, 'src/domains/billing/model/invoice.ts', 'export interface Invoice { id: string }\n')
    write(dir, 'src/shared/lib/http.ts', `import { fetchOrders } from '../../domains/order/api/orderApi'\nexport { fetchOrders }\n`)
    const ids = check(dir).value.findings.map(finding => finding.ruleId)
    for (const expected of ['MOD-F-001', 'MOD-F-003', 'MOD-F-004', 'MOD-F-005']) {
      assert.ok(ids.includes(expected), `expected ${expected} in ${JSON.stringify(ids)}`)
    }
  })
})

test('flags a frontend domain missing api/model and mixed context roots', () => {
  withDir(dir => {
    write(dir, 'src/domains/order/views/OrderView.vue', '<template><div /></template>\n')
    write(dir, 'src/features/billing/views/BillingView.vue', '<template><div /></template>\n')
    const ids = check(dir).value.findings.map(finding => finding.ruleId)
    assert.ok(ids.includes('MOD-F-002'), JSON.stringify(ids))
    assert.ok(ids.includes('MOD-F-007'), JSON.stringify(ids))
  })
})

test('caps findings, renders markdown, and rejects a bad root', () => {
  withDir(dir => {
    write(dir, 'src/main/java/com/acme/controller/OrderController.java', JAVA('com.acme.controller'))
    write(dir, 'src/main/java/com/acme/service/OrderService.java', JAVA('com.acme.service'))
    write(dir, 'src/components/GlobalWidget.vue', '<template><div /></template>\n')
    const capped = check(dir, ['--max-findings', '1']).value
    assert.equal(capped.findings.length, 1)
    assert.equal(capped.summary.truncated, true)
    const markdown = spawnSync(process.execPath, [SCRIPT, '--root', dir, '--format', 'markdown'], { encoding: 'utf8' })
    assert.equal(markdown.status, 0)
    assert.match(markdown.stdout, /# Module structure check/)
    const bad = spawnSync(process.execPath, [SCRIPT, '--root', join(dir, 'missing')], { encoding: 'utf8' })
    assert.equal(bad.status, 2)
    assert.match(bad.stderr, /root is not a directory/)
  })
})
