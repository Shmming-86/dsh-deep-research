#!/usr/bin/env node
/**
 * javue modules-check — read-only source-module / directory boundary check.
 *
 * Implements the decidable subset of `module-structure`:
 *
 *   Java: context-first package layout, global layer packages, dependency
 *         direction, cross-context internal access, cycles, shared/common
 *         dumping grounds, package/path alignment, standard source roots,
 *         context size.
 *   Frontend: domain-first folders, missing domain segments, cross-domain deep
 *         imports, domain cycles, shared/app boundary, flat global folders,
 *         mixed context roots, domain size.
 *
 * It analyses paths, package declarations, imports, and file counts; it does
 * not compile code. Findings include file:line evidence and a remediation hint.
 *
 * Usage:
 *   node scripts/module-check.mjs [--root <dir>] [--format json|markdown|summary]
 *                                 [--max-findings <n>] [--help]
 *
 * Exit codes: 0 = scan completed; 2 = usage/root error.
 */

import { basename, posix, resolve } from 'node:path'
import { statSync } from 'node:fs'

import {
  SEVERITY_ORDER,
  UsageError,
  clip,
  compareFindings,
  evidenceAt,
  lineAt,
  mdCell,
  parseArgs,
  readText,
  stripComments,
  walkFiles,
} from './lib/util.mjs'

const DDD_LAYERS = new Set(['domain', 'application', 'infrastructure', 'interfaces'])
const LEGACY_LAYERS = new Set([
  'controller',
  'controllers',
  'service',
  'services',
  'repository',
  'repositories',
  'entity',
  'entities',
  'dto',
  'dtos',
  'mapper',
  'mappers',
  'dao',
  'daoimpl',
])
const FRAMEWORK_IMPORT =
  /^import\s+(?:org\.springframework|org\.hibernate|jakarta\.persistence|javax\.persistence|jakarta\.validation|com\.baomidou|com\.fasterxml)/m
const GLOBAL_FRONTEND_DIRS = ['components', 'views', 'stores', 'store', 'api', 'services']
const CONTEXT_ROOTS = ['domains', 'features', 'modules']

const RULES = {
  'MOD-J-001': {
    title: 'Package-by-layer layout without bounded-context modules',
    severity: 'high',
    category: 'ARCH',
    message: 'The backend is organised by technical layer (controller/service/repository/entity) instead of by bounded context, so business capabilities are scattered and boundaries cannot be enforced.',
    fix: 'Plan a package-by-context migration: one package per bounded context containing domain/application/infrastructure/interfaces; move one vertical slice at a time.',
  },
  'MOD-J-002': {
    title: 'Bounded-context module is incomplete',
    severity: 'low',
    category: 'ARCH',
    message: 'A context is missing one or more of the expected layers, so its public/private surface is ambiguous.',
    fix: 'Add the missing layer or document the deliberate subset (for example a read-only context without infrastructure). Keep one context self-contained.',
  },
  'MOD-J-003': {
    title: 'Dependency direction violates the architecture',
    severity: 'high',
    category: 'ARCH',
    message: 'An inner layer depends on a framework, outer layer, or infrastructure. Source dependencies must point inward: interfaces → application → domain; infrastructure implements ports.',
    fix: 'Move the dependency behind a domain/application port implemented in infrastructure; remove the framework import from the inner layer.',
  },
  'MOD-J-004': {
    title: 'Cross-context access to internal types',
    severity: 'high',
    category: 'ARCH',
    message: 'A context imports another context\'s domain/entity/repository/infrastructure types directly instead of its published application/interfaces API.',
    fix: 'Expose an application service/port or an interfaces DTO from the owning context, or publish a domain event; never import another context\'s internals.',
  },
  'MOD-J-005': {
    title: 'Cycle between bounded contexts',
    severity: 'high',
    category: 'ARCH',
    message: 'Contexts depend on each other in a cycle, so they cannot evolve or be extracted independently.',
    fix: 'Break the cycle by introducing a published port/event, moving the shared concept to shared, or splitting the contexts differently; add an ArchUnit slice-cycle test.',
  },
  'MOD-J-006': {
    title: 'Shared/common dumping ground or shared depends on a context',
    severity: 'medium',
    category: 'ARCH',
    message: 'A common/util/helper/base package is accumulating cross-context code, or the shared module imports a bounded context.',
    fix: 'Keep shared limited to stable primitives (ids, money, result, errors); move domain logic back to its context. Shared must not depend on any context.',
  },
  'MOD-J-007': {
    title: 'Package does not match its source path',
    severity: 'low',
    category: 'MAIN',
    message: 'The declared package and the Maven/Gradle source directory disagree, which breaks tooling and module boundary analysis.',
    fix: 'Move the file under src/main/java (or src/test/java) so that the directory path equals the package path.',
  },
  'MOD-J-008': {
    title: 'Java source outside the standard source roots',
    severity: 'low',
    category: 'MAIN',
    message: 'A Java file is outside src/main/java or src/test/java, so it is invisible to the standard build and boundary checks.',
    fix: 'Move the file to the Maven standard directory layout; do not put production sources in the repository root or resources directory.',
  },
  'MOD-J-009': {
    title: 'Bounded-context module exceeds the size budget',
    severity: 'info',
    category: 'ARCH',
    message: 'A context has grown beyond the review budget, which usually means several sub-contexts or responsibilities are fused.',
    fix: 'Check for a second bounded context; split by subdomain or extract a module before adding more features.',
  },
  'MOD-F-001': {
    title: 'Frontend uses global layer folders instead of domain modules',
    severity: 'high',
    category: 'ARCH',
    message: 'Components/views/stores/api are grouped by technical type at src root, so every feature spans the whole tree and cross-feature coupling is unmanaged.',
    fix: 'Create src/domains/<context>/{api,model,stores,components,views,routes.ts}; keep app/ as composition root and shared/ for cross-domain primitives.',
  },
  'MOD-F-002': {
    title: 'Frontend domain module is incomplete',
    severity: 'medium',
    category: 'ARCH',
    message: 'A domain folder is missing its API and/or model segment, so transport and domain types have no clear owner.',
    fix: 'Add domains/<context>/api for typed transport functions and domains/<context>/model for domain types/mappers; keep components/views thin.',
  },
  'MOD-F-003': {
    title: 'Cross-domain deep import',
    severity: 'high',
    category: 'ARCH',
    message: 'A domain imports another domain\'s components/views/stores/model directly instead of its published API module.',
    fix: 'Import only from the owning domain\'s api/ (or explicit public index); move shared code to shared/ or compose in app/.',
  },
  'MOD-F-004': {
    title: 'Cycle between frontend domains',
    severity: 'high',
    category: 'ARCH',
    message: 'Two domain modules import each other, so neither can be developed, tested, or extracted independently.',
    fix: 'Move the shared concept to shared/ or app/, or invert the dependency through an API/event; add an import-boundary lint rule.',
  },
  'MOD-F-005': {
    title: 'Shared/app module depends on a domain (or domain uses a utils dumping ground)',
    severity: 'high',
    category: 'ARCH',
    message: 'shared/ must not import domains; app/ should only compose. Domains importing src/utils|common|helpers creates a hidden shared layer that everything depends on.',
    fix: 'Keep shared free of domain imports; move feature-specific code into its domain. Replace utils/common dumping grounds with named shared modules.',
  },
  'MOD-F-006': {
    title: 'Frontend domain exceeds the size budget',
    severity: 'info',
    category: 'ARCH',
    message: 'A domain has grown beyond the review budget, which often means multiple features are bundled under one folder.',
    fix: 'Split by subdomain or feature; keep one route tree/API surface per domain.',
  },
  'MOD-F-007': {
    title: 'Multiple frontend context roots are mixed',
    severity: 'medium',
    category: 'ARCH',
    message: 'domains/, features/ and modules/ coexist, so the same structural convention is not applied consistently.',
    fix: 'Choose one context-root convention (this pack defaults to domains/) and migrate the others; document the exception.',
  },
}

function finding(ruleId, file, line, evidence, extra = {}) {
  const rule = RULES[ruleId]
  return {
    ruleId,
    title: rule.title,
    severity: rule.severity,
    category: rule.category,
    confidence: extra.confidence ?? 'high',
    file: file.rel,
    line,
    evidence: clip(evidence),
    message: rule.message,
    fix: rule.fix,
    ...extra,
  }
}

function createEmitter(file, raw, stripped, findings, caps = {}) {
  const counts = new Map()
  return (ruleId, index, extra = {}) => {
    const cap = caps[ruleId] ?? 3
    const current = counts.get(ruleId) ?? 0
    if (current >= cap) return
    counts.set(ruleId, current + 1)
    findings.push(finding(ruleId, file, lineAt(stripped, index), evidenceAt(raw, index), extra))
  }
}

function commonPrefix(arrays) {
  if (arrays.length === 0) return []
  let prefix = [...arrays[0]]
  for (const values of arrays.slice(1)) {
    let length = 0
    while (length < prefix.length && length < values.length && prefix[length] === values[length]) length += 1
    prefix = prefix.slice(0, length)
  }
  return prefix
}

function sourceRootOf(rel, kind) {
  const marker = `/src/${kind}/java/`
  const index = rel.indexOf(marker)
  if (index >= 0) return rel.slice(0, index)
  if (rel.startsWith(`src/${kind}/java/`)) return ''
  return null
}

function javaRecords(files, findings) {
  const ddd = []
  const legacy = []
  const unclassified = []
  for (const file of files) {
    if (file.ext !== '.java') continue
    const raw = readText(file.abs)
    if (raw === undefined) continue
    const stripped = stripComments(raw, 'java')
    const pkgMatch = /\bpackage\s+([A-Za-z_][\w.]*)\s*;/.exec(stripped)
    if (pkgMatch === null) continue
    const pkg = pkgMatch[1]
    const segments = pkg.split('.')
    const mainRoot = sourceRootOf(file.rel, 'main')
    const testRoot = sourceRootOf(file.rel, 'test')
    const isMain = mainRoot !== null
    const isTest = testRoot !== null
    if (!isMain && !isTest) {
      const emit = createEmitter(file, raw, stripped, findings)
      emit('MOD-J-008', pkgMatch.index, { evidence: `package ${pkg}` })
      continue
    }
    const layerIndex = segments.findIndex(segment => DDD_LAYERS.has(segment) || LEGACY_LAYERS.has(segment))
    if (layerIndex < 0) {
      unclassified.push({ file, raw, stripped, pkg, segments, isTest })
      continue
    }
    const layer = segments[layerIndex]
    if (DDD_LAYERS.has(layer) && layerIndex > 0) {
      const context = segments[layerIndex - 1]
      ddd.push({
        file,
        raw,
        stripped,
        pkg,
        segments,
        layer,
        context,
        contextPackage: segments.slice(0, layerIndex).join('.'),
        baseSegments: segments.slice(0, layerIndex - 1),
        isTest,
      })
    } else {
      legacy.push({ file, raw, stripped, pkg, segments, layer, isTest })
    }
  }
  return { ddd, legacy, unclassified }
}

function scanJava(files, findings) {
  const { ddd, legacy } = javaRecords(files, findings)
  if (ddd.length === 0 && legacy.length === 0) return { contexts: [], legacy: false, edges: [] }

  const baseSegments = commonPrefix(ddd.map(record => record.baseSegments))
  const basePackage = baseSegments.join('.')
  const contexts = new Map()
  for (const record of ddd) {
    const existing = contexts.get(record.contextPackage) ?? {
      name: record.context,
      pkg: record.contextPackage,
      files: [],
      layers: new Set(),
    }
    existing.files.push(record)
    existing.layers.add(record.layer)
    contexts.set(record.contextPackage, existing)
  }
  const contextPackages = [...contexts.keys()].sort((left, right) => right.length - left.length)
  const contextOfImport = importPath => {
    for (const pkg of contextPackages) {
      if (importPath === pkg || importPath.startsWith(`${pkg}.`)) return { pkg, context: contexts.get(pkg) }
    }
    return null
  }

  // MOD-J-001: legacy global layers.
  if (legacy.length > 0) {
    const first = legacy[0]
    const emit = createEmitter(first.file, first.raw, first.stripped, findings, { 'MOD-J-001': 1 })
    emit('MOD-J-001', first.stripped.indexOf('package'), {
      evidence: `package ${first.pkg}`,
      detail: `${legacy.length} Java file(s) use controller/service/repository/entity layer packages`,
    })
  }

  // MOD-J-002: incomplete contexts.
  for (const context of contexts.values()) {
    const missing = [...DDD_LAYERS].filter(layer => !context.layers.has(layer))
    if (missing.length > 0) {
      const first = context.files[0]
      const emit = createEmitter(first.file, first.raw, first.stripped, findings, { 'MOD-J-002': 1 })
      emit('MOD-J-002', first.stripped.indexOf('package'), {
        evidence: `context ${context.pkg}`,
        detail: `missing layer(s): ${missing.join(', ')}`,
      })
    }
  }

  // Context graph for cycles and cross-context rules.
  const edges = new Map()
  for (const context of contexts.values()) {
    for (const record of context.files) {
      const emit = createEmitter(record.file, record.raw, record.stripped, findings, { 'MOD-J-003': 6, 'MOD-J-004': 6, 'MOD-J-006': 2 })
      const importRegex = /\bimport\s+(?:static\s+)?([\w.]+)\s*;/g
      let importMatch
      while ((importMatch = importRegex.exec(record.stripped)) !== null) {
        const importPath = importMatch[1]
        const index = importMatch.index
        // Dependency direction within the context.
        if (record.layer === 'domain') {
          if (FRAMEWORK_IMPORT.test(record.stripped)) {
            emit('MOD-J-003', index, { evidence: `domain imports framework: ${importPath}` })
          } else if (/\.(?:application|interfaces|infrastructure)\./.test(`.${importPath}.`)) {
            emit('MOD-J-003', index, { evidence: `domain imports outer layer: ${importPath}` })
          }
        } else if (record.layer === 'application' && /\.(?:interfaces|infrastructure)\./.test(`.${importPath}.`)) {
          emit('MOD-J-003', index, { evidence: `application imports outer layer: ${importPath}` })
        } else if (record.layer === 'interfaces' && /\.(?:repository|repositories|entity|entities|dao|mapper|mappers)\./.test(`.${importPath}.`)) {
          emit('MOD-J-003', index, { evidence: `interfaces imports persistence type: ${importPath}` })
        } else if (record.layer === 'infrastructure' && /\.(?:interfaces)\./.test(`.${importPath}.`)) {
          emit('MOD-J-003', index, { evidence: `infrastructure imports the web layer: ${importPath}` })
        }

        const target = contextOfImport(importPath)
        if (target === null) {
          // Shared/common package boundary.
          const sharedMarker = basePackage === '' ? 'shared.' : `${basePackage}.shared.`
          if (record.pkg.startsWith(sharedMarker) && contextPackages.some(pkg => importPath.startsWith(`${pkg}.`))) {
            emit('MOD-J-006', index, { evidence: `${record.pkg} imports ${importPath}` })
          }
          continue
        }
        if (target.pkg === record.contextPackage) continue
        const edgeKey = `${record.contextPackage}->${target.pkg}`
        if (!edges.has(record.contextPackage)) edges.set(record.contextPackage, new Set())
        edges.get(record.contextPackage).add(target.pkg)
        const suffix = importPath === target.pkg ? '' : importPath.slice(target.pkg.length + 1)
        const targetLayer = suffix.split('.')[0]
        if (targetLayer !== 'application' && targetLayer !== 'interfaces') {
          emit('MOD-J-004', index, {
            evidence: `${record.context} imports ${target.context.name}.${suffix || '(root)'}`,
            detail: `cross-context target layer: ${targetLayer || 'unknown'}`,
          })
        }
      }
      // Package/path alignment.
      const expectedSuffix = `${record.pkg.replaceAll('.', '/')}/${basename(record.file.rel)}`
      if (!record.file.rel.endsWith(expectedSuffix)) {
        emit('MOD-J-007', 0, { evidence: `${record.pkg}` })
      }
    }
  }

  // MOD-J-005: context cycles.
  const adjacency = new Map([...contexts.keys()].map(pkg => [pkg, [...(edges.get(pkg) ?? [])]]))
  const visited = new Set()
  const stack = []
  const onStack = new Set()
  const reported = new Set()
  const visit = pkg => {
    visited.add(pkg)
    stack.push(pkg)
    onStack.add(pkg)
    for (const next of adjacency.get(pkg) ?? []) {
      if (!visited.has(next)) visit(next)
      else if (onStack.has(next)) {
        const cycle = stack.slice(stack.indexOf(next)).concat(next)
        const key = [...cycle].sort().join('|')
        if (!reported.has(key)) {
          reported.add(key)
          const first = contexts.get(pkg).files[0]
          findings.push(finding('MOD-J-005', first.file, 1, `cycle: ${cycle.map(name => contexts.get(name).name).join(' -> ')}`))
        }
      }
    }
    stack.pop()
    onStack.delete(pkg)
  }
  for (const pkg of contexts.keys()) if (!visited.has(pkg)) visit(pkg)

  // MOD-J-006: shared/common dumping ground in the backend.
  const dumping = new Map()
  for (const record of ddd) {
    const suffixes = record.segments.slice(baseSegments.length)
    const marker = suffixes.find(segment => ['common', 'util', 'utils', 'helper', 'helpers', 'misc', 'base'].includes(segment))
    if (marker === undefined) continue
    const key = record.pkg.split(`.${marker}`)[0] + `.${marker}`
    const entry = dumping.get(key) ?? { count: 0, first: record }
    entry.count += 1
    dumping.set(key, entry)
  }
  for (const [pkg, entry] of dumping) {
    if (entry.count < 3) continue
    findings.push(
      finding('MOD-J-006', entry.first.file, 1, `${pkg} (${entry.count} files)`, {
        detail: 'common/util/helper package used as a cross-context dumping ground',
      }),
    )
  }

  // MOD-J-009: context size budget.
  for (const context of contexts.values()) {
    const productionFiles = context.files.filter(record => !record.isTest)
    const lines = productionFiles.reduce((sum, record) => sum + record.raw.split('\n').length, 0)
    if (productionFiles.length > 80 || lines > 5000) {
      const first = productionFiles[0] ?? context.files[0]
      findings.push(
        finding('MOD-J-009', first.file, 1, `${context.name}: ${productionFiles.length} files, ${lines} lines`, {
          confidence: 'medium',
        }),
      )
    }
  }

  return {
    contexts: [...contexts.values()].map(context => ({
      name: context.name,
      package: context.pkg,
      files: context.files.length,
      layers: [...context.layers].sort(),
    })),
    legacy: legacy.length > 0,
    edges: [...edges.entries()].map(([from, to]) => ({
      from: contexts.get(from)?.name ?? from,
      to: [...to].map(pkg => contexts.get(pkg)?.name ?? pkg),
    })),
  }
}

function frontendRootOf(rel) {
  const marker = '/src/'
  const index = rel.indexOf(marker)
  if (index >= 0) return { srcRoot: rel.slice(0, index + 4), after: rel.slice(index + 5) }
  if (rel.startsWith('src/')) return { srcRoot: 'src', after: rel.slice(4) }
  return null
}

function scanFrontend(files, findings) {
  const records = []
  const srcRoots = new Map()
  for (const file of files) {
    if (!['.ts', '.tsx', '.js', '.jsx', '.vue'].includes(file.ext)) continue
    const root = frontendRootOf(file.rel)
    if (root === null) continue
    const raw = readText(file.abs)
    if (raw === undefined) continue
    records.push({ file, raw, relative: root.after, srcRoot: root.srcRoot })
    srcRoots.set(root.srcRoot, (srcRoots.get(root.srcRoot) ?? 0) + 1)
  }
  if (records.length === 0) return { contexts: [], root: null, edges: [] }

  // Use the largest src root when a repo contains multiple frontends.
  const srcRoot = [...srcRoots.entries()].sort((left, right) => right[1] - left[1])[0][0]
  const owned = records.filter(record => record.srcRoot === srcRoot)
  const roots = new Set(owned.map(record => record.relative.split('/')[0]))
  const contextRoots = CONTEXT_ROOTS.filter(root => roots.has(root))
  const topLevel = owned.filter(record => record.relative.split('/').length > 1)
  const globalDirs = [...new Set(topLevel.map(record => record.relative.split('/')[0]).filter(segment => GLOBAL_FRONTEND_DIRS.includes(segment)))]

  if (contextRoots.length === 0) {
    if (globalDirs.length > 0) {
      const first = owned.find(record => globalDirs.includes(record.relative.split('/')[0]))
      findings.push(
        finding('MOD-F-001', first.file, 1, `src/${globalDirs.join(', src/')}`, {
          detail: 'no domains/features/modules root; frontend is grouped by technical layer',
        }),
      )
    }
    return { contexts: [], root: srcRoot, edges: [] }
  }

  if (contextRoots.length > 1) {
    const first = owned.find(record => CONTEXT_ROOTS.includes(record.relative.split('/')[0]))
    findings.push(finding('MOD-F-007', first.file, 1, contextRoots.map(root => `src/${root}`).join(', ')))
  }

  const contextRoot = contextRoots.includes('domains') ? 'domains' : contextRoots[0]
  const contextNameOf = relative => {
    const segments = relative.split('/')
    if (segments[0] !== contextRoot || segments.length < 2) return null
    return segments[1]
  }
  const contexts = new Map()
  for (const record of owned) {
    const name = contextNameOf(record.relative)
    if (name === null) continue
    const entry = contexts.get(name) ?? { name, files: [], segments: new Set() }
    entry.files.push(record)
    const segments = record.relative.split('/').slice(2)
    if (segments.length > 0) entry.segments.add(segments[0])
    contexts.set(name, entry)
  }

  if (globalDirs.length > 0) {
    const first = owned.find(record => globalDirs.includes(record.relative.split('/')[0]))
    findings.push(finding('MOD-F-001', first.file, 1, `src/${globalDirs.join(', src/')}`))
  }

  // Missing domain segments.
  for (const context of contexts.values()) {
    const hasApi = context.segments.has('api') || context.segments.has('services')
    const hasModel = context.segments.has('model') || context.segments.has('models') || context.segments.has('types')
    if (!hasApi || !hasModel) {
      const first = context.files[0]
      findings.push(
        finding('MOD-F-002', first.file, 1, `domains/${context.name}`, {
          detail: `missing ${[!hasApi ? 'api' : '', !hasModel ? 'model' : ''].filter(Boolean).join(', ')}`,
        }),
      )
    }
  }

  const edges = new Map()
  for (const context of contexts.values()) {
    for (const record of context.files) {
      const importRegex = /(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g
      let match
      while ((match = importRegex.exec(record.raw)) !== null) {
        const specifier = match[1]
        let resolved = null
        if (specifier.startsWith('@/') || specifier.startsWith('~/')) resolved = specifier.slice(2)
        else if (specifier.startsWith('.')) resolved = posix.normalize(posix.join(posix.dirname(record.relative), specifier))
        if (resolved === null) continue
        const targetContext = contextNameOf(resolved)
        if (targetContext !== null && targetContext !== context.name) {
          const key = context.name
          if (!edges.has(key)) edges.set(key, new Set())
          edges.get(key).add(targetContext)
          const tail = resolved.split('/').slice(2).join('/')
          const publicSurface = tail.startsWith('api/') || ['index.ts', 'index.js', 'index.vue'].includes(tail)
          if (!publicSurface) {
            findings.push(
              finding('MOD-F-003', record.file, lineAt(record.raw, match.index), `from '${specifier}'`, {
                detail: `${context.name} imports ${targetContext}/${tail || '(root)'} directly`,
              }),
            )
          }
        }
        if (record.relative.startsWith('shared/') && targetContext !== null) {
          findings.push(finding('MOD-F-005', record.file, lineAt(record.raw, match.index), `from '${specifier}'`))
        }
        const globalDump = resolved.split('/')[0]
        if (['utils', 'common', 'helpers', 'misc'].includes(globalDump)) {
          findings.push(finding('MOD-F-005', record.file, lineAt(record.raw, match.index), `from '${specifier}'`))
        }
      }
    }
  }

  // MOD-F-005: shared/ must not depend on a domain. Shared files are not
  // part of a domain context, so scan them separately.
  for (const record of owned.filter(item => item.relative.startsWith('shared/'))) {
    const importRegex = /(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g
    let match
    while ((match = importRegex.exec(record.raw)) !== null) {
      const specifier = match[1]
      let resolved = null
      if (specifier.startsWith('@/') || specifier.startsWith('~/')) resolved = specifier.slice(2)
      else if (specifier.startsWith('.')) resolved = posix.normalize(posix.join(posix.dirname(record.relative), specifier))
      if (resolved === null) continue
      if (contextNameOf(resolved) !== null) {
        findings.push(finding('MOD-F-005', record.file, lineAt(record.raw, match.index), `from '${specifier}'`))
      }
    }
  }

  // MOD-F-004: cycles between domains.
  const adjacency = new Map([...contexts.keys()].map(name => [name, [...(edges.get(name) ?? [])]]))
  const visited = new Set()
  const stack = []
  const onStack = new Set()
  const reported = new Set()
  const visit = name => {
    visited.add(name)
    stack.push(name)
    onStack.add(name)
    for (const next of adjacency.get(name) ?? []) {
      if (!visited.has(next)) visit(next)
      else if (onStack.has(next)) {
        const cycle = stack.slice(stack.indexOf(next)).concat(next)
        const key = [...cycle].sort().join('|')
        if (!reported.has(key)) {
          reported.add(key)
          const first = contexts.get(name).files[0]
          findings.push(finding('MOD-F-004', first.file, 1, `cycle: ${cycle.join(' -> ')}`))
        }
      }
    }
    stack.pop()
    onStack.delete(name)
  }
  for (const name of contexts.keys()) if (!visited.has(name)) visit(name)

  // MOD-F-006: domain size budget.
  for (const context of contexts.values()) {
    const production = context.files.filter(record => !/\.(?:test|spec)\.(?:ts|tsx|js|jsx)$/.test(record.file.rel))
    const lines = production.reduce((sum, record) => sum + record.raw.split('\n').length, 0)
    if (production.length > 80 || lines > 5000) {
      findings.push(finding('MOD-F-006', production[0]?.file ?? context.files[0].file, 1, `domains/${context.name}: ${production.length} files, ${lines} lines`, { confidence: 'medium' }))
    }
  }

  return {
    contexts: [...contexts.values()].map(context => ({ name: context.name, files: context.files.length, segments: [...context.segments].sort() })),
    root: srcRoot,
    edges: [...edges.entries()].map(([from, to]) => ({ from, to: [...to] })),
  }
}

/**
 * Scan a repository for module/directory structure violations.
 * @param {string} root
 * @param {ReturnType<import('./lib/util.mjs').walkFiles>['files']} files
 */
export function scanModules(root, files) {
  const findings = []
  const backend = scanJava(files, findings)
  const frontend = scanFrontend(files, findings)
  findings.sort(compareFindings)
  const bySeverity = Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map(level => [level, 0]))
  const byRule = new Map()
  for (const item of findings) {
    bySeverity[item.severity] += 1
    byRule.set(item.ruleId, (byRule.get(item.ruleId) ?? 0) + 1)
  }
  return {
    tool: 'javue-modules',
    schemaVersion: '1',
    generatedAt: new Date().toISOString(),
    root,
    backend,
    frontend,
    findings,
    summary: {
      findings: findings.length,
      bySeverity,
      byRule: [...byRule.entries()].map(([ruleId, count]) => ({ ruleId, count })).sort((left, right) => right.count - left.count || left.ruleId.localeCompare(right.ruleId)),
    },
  }
}

export function renderMarkdown(report) {
  const lines = []
  lines.push(`# Module structure check — ${report.root}`)
  lines.push('')
  lines.push(`- Backend contexts: ${report.backend.contexts.length}; legacy layer layout: ${report.backend.legacy ? 'yes' : 'no'}`)
  lines.push(`- Frontend root: ${report.frontend.root ?? 'n/a'}; domains: ${report.frontend.contexts.length}`)
  lines.push(`- Findings: ${report.summary.findings}`)
  lines.push(`- Severity: ${Object.entries(report.summary.bySeverity).map(([level, count]) => `${level} ${count}`).join(' · ')}`)
  lines.push('')
  if (report.findings.length === 0) {
    lines.push('No module-structure findings. Keep the boundary tests (ArchUnit/Spring Modulith/dependency-cruiser) in CI.')
    lines.push('')
    return lines.join('\n')
  }
  lines.push('| Severity | Rule | Location | Evidence | Fix |')
  lines.push('|---|---|---|---|---|')
  for (const item of report.findings) {
    lines.push(`| ${item.severity} | ${item.ruleId} ${mdCell(item.title)} | ${mdCell(item.file)}:${item.line} | ${mdCell(item.evidence)} | ${mdCell(item.fix)} |`)
  }
  lines.push('')
  lines.push('Migrate one vertical slice per commit; keep behaviour tests and the boundary guard green (see the module-structure remediation playbook).')
  lines.push('')
  return lines.join('\n')
}

const HELP = `javue-modules — read-only Java/Vue module and directory boundary check

Usage:
  node scripts/module-check.mjs [options]

Options:
  --root <dir>          Repository root (default: current directory)
  --format <format>     json (default), markdown, or summary
  --max-findings <n>    Cap reported findings (default: 300)
  --help                Show this help

Checks: Java context-first package layout, global layer packages, dependency
direction, cross-context internal access, cycles, shared/common dumping,
package/path alignment, standard source roots, context size; frontend
domain-first layout, missing domain segments, cross-domain deep imports,
domain cycles, shared/app boundaries, flat global folders, mixed roots, size.

Exit codes: 0 = scan completed; 2 = usage/root error.
`

function main(argv) {
  const { values } = parseArgs(argv, {
    flags: { root: 'string', format: 'string', 'max-findings': 'string' },
    defaults: { root: '.', format: 'json', 'max-findings': '300' },
  })
  if (values.help === true) {
    process.stdout.write(HELP)
    return 0
  }
  if (!['json', 'markdown', 'summary'].includes(values.format)) {
    throw new UsageError(`--format must be json, markdown, or summary, got "${values.format}"`)
  }
  const maxFindings = Number.parseInt(values['max-findings'], 10)
  if (!Number.isInteger(maxFindings) || maxFindings <= 0) throw new UsageError('--max-findings must be a positive integer')
  const root = resolve(values.root)
  const stat = statSync(root, { throwIfNoEntry: false })
  if (stat === undefined || !stat.isDirectory()) throw new UsageError(`root is not a directory: ${root}`)
  const walk = walkFiles(root, { maxFiles: 30000 })
  const report = scanModules(root, walk.files)
  const findings = report.findings.slice(0, maxFindings)
  const output = {
    ...report,
    findings,
    summary: {
      ...report.summary,
      findings: findings.length,
      truncated: report.findings.length > maxFindings,
    },
  }
  if (values.format === 'markdown') process.stdout.write(`${renderMarkdown(output)}\n`)
  else if (values.format === 'summary') process.stdout.write(`${JSON.stringify({ summary: output.summary, backend: output.backend, frontend: { root: output.frontend.root, contexts: output.frontend.contexts } }, null, 2)}\n`)
  else process.stdout.write(`${JSON.stringify(output, null, 2)}\n`)
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`javue-modules: ${error.message}\n\n`)
    process.stderr.write(HELP)
  } else {
    process.stderr.write(`javue-modules: unexpected failure: ${error?.stack ?? error}\n`)
  }
  process.exitCode = 2
}
