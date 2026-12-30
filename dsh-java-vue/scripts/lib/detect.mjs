/**
 * Deterministic Java + Vue stack detection.
 *
 * The detector is intentionally heuristic and read-only. It reports what it
 * measured (files, manifests, package segments, dependency coordinates) and
 * marks low-confidence conclusions so a skill can verify them before the user
 * acts on them. It never guesses versions from filenames.
 */

import { basename, readText, toRel } from './util.mjs'

const BUILD_FILE_LIMIT = 30
const PACKAGE_JSON_LIMIT = 120
const VIOLATION_FILE_LIMIT = 400

const CONTROLLER_SEGMENTS = new Set(['controller', 'controllers', 'web', 'rest', 'api', 'endpoint', 'endpoints'])
const SERVICE_SEGMENTS = new Set(['service', 'services', 'usecase', 'usecases', 'facade'])
const REPOSITORY_SEGMENTS = new Set(['repository', 'repositories', 'dao', 'mapper', 'mappers', 'persistence'])
const ENTITY_SEGMENTS = new Set(['entity', 'entities', 'model', 'models', 'aggregate', 'aggregates'])
const DOMAIN_SEGMENTS = new Set(['domain', 'domains'])
const APPLICATION_SEGMENTS = new Set(['application', 'usecase', 'usecases', 'handler', 'handlers', 'command', 'commands', 'query', 'queries'])
const INFRASTRUCTURE_SEGMENTS = new Set(['infrastructure', 'infra', 'adapter', 'adapters'])
const INTERFACE_SEGMENTS = new Set(['interfaces', 'interface', 'adapter', 'adapters', 'ports', 'port'])
const DTO_SEGMENTS = new Set(['dto', 'dtos', 'request', 'response', 'payload', 'payloads', 'vo', 'voes'])

const UI_LIBRARIES = [
  'element-plus',
  'element-ui',
  'ant-design-vue',
  'naive-ui',
  'vuetify',
  'quasar',
  'primevue',
  'arco-design-vue',
  'tdesign-vue',
  'vant',
  'view-ui-plus',
]
const TEST_LIBRARIES = ['vitest', 'jest', 'cypress', 'playwright', '@vue/test-utils', 'mocha']
const STATE_LIBRARIES = ['pinia', 'vuex']

/** Parse the first integer out of a semver range such as `^3.4.21`. */
export function parseMajor(spec) {
  const match = /(\d+)/.exec(String(spec ?? ''))
  return match === null ? null : Number(match[1])
}

/** Normalize common Java version spellings to a bare major version. */
export function normalizeJavaVersion(raw) {
  if (raw === undefined || raw === null) return null
  const value = String(raw).trim().replace(/^1\./, '')
  const match = /^(\d+)/.exec(value)
  return match === null ? null : match[1]
}

/** Compare two dotted numeric versions without a dependency. */
export function compareVersions(left, right) {
  const a = String(left ?? '').split(/[.-]/).map(value => Number.parseInt(value, 10) || 0)
  const b = String(right ?? '').split(/[.-]/).map(value => Number.parseInt(value, 10) || 0)
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) {
    const delta = (a[index] ?? 0) - (b[index] ?? 0)
    if (delta !== 0) return delta
  }
  return 0
}

function firstMatch(text, regexes) {
  for (const regex of regexes) {
    const match = regex.exec(text)
    if (match !== null && match[1] !== undefined) return match[1].trim()
  }
  return null
}

function addUnique(list, value) {
  if (value !== null && value !== undefined && !list.includes(value)) list.push(value)
}

function segmentsOf(file) {
  return file.rel.split('/')
}

function isUnder(relPath, directory) {
  if (directory === '.' || directory === '') return relPath !== directory
  return relPath === directory || relPath.startsWith(`${directory}/`)
}

function depth(relPath) {
  return relPath === '.' ? 0 : relPath.split('/').length
}

function packageName(text) {
  const match = /\bpackage\s+([A-Za-z_][\w.]*)\s*;/.exec(text)
  return match === null ? null : match[1]
}

/** Dependency coordinates in a Maven POM or Gradle build file. */
function detectFeatures(text) {
  const features = {
    web: null,
    persistence: [],
    database: [],
    messaging: [],
    security: [],
    testing: [],
    mapping: [],
    docs: [],
    cache: [],
    batch: false,
    cloud: false,
  }
  if (/spring-boot-starter-webflux/.test(text)) features.web = 'spring-webflux'
  else if (/spring-boot-starter-web\b/.test(text)) features.web = 'spring-mvc'
  else if (/spring-boot-starter-jersey/.test(text)) features.web = 'jax-rs'

  if (/spring-boot-starter-data-jpa|hibernate-core/.test(text)) addUnique(features.persistence, 'jpa')
  if (/mybatis-plus/.test(text)) addUnique(features.persistence, 'mybatis-plus')
  else if (/mybatis-spring-boot-starter|org\.mybatis|mybatis\b/.test(text)) addUnique(features.persistence, 'mybatis')
  if (/spring-boot-starter-data-jdbc|spring-boot-starter-jdbc/.test(text)) addUnique(features.persistence, 'jdbc')
  if (/spring-boot-starter-data-mongodb/.test(text)) addUnique(features.persistence, 'mongodb')
  if (/spring-boot-starter-data-elasticsearch/.test(text)) addUnique(features.persistence, 'elasticsearch')
  if (/spring-boot-starter-data-redis/.test(text)) addUnique(features.persistence, 'redis')

  for (const [pattern, name] of [
    [/mysql-connector|mysql:mysql/, 'mysql'],
    [/postgresql|org\.postgresql/, 'postgresql'],
    [/\bh2\b/, 'h2'],
    [/mongodb-driver|spring-boot-starter-data-mongodb/, 'mongodb'],
    [/spring-boot-starter-data-redis|lettuce|jedis/, 'redis'],
    [/ojdbc|oracle/, 'oracle'],
    [/mssql-jdbc|sqlserver/, 'sqlserver'],
    [/spring-boot-starter-data-elasticsearch/, 'elasticsearch'],
  ]) {
    if (pattern.test(text)) addUnique(features.database, name)
  }

  if (/spring-kafka/.test(text)) addUnique(features.messaging, 'kafka')
  if (/spring-boot-starter-amqp|rabbitmq/.test(text)) addUnique(features.messaging, 'rabbitmq')
  if (/rocketmq/.test(text)) addUnique(features.messaging, 'rocketmq')
  if (/pulsar/.test(text)) addUnique(features.messaging, 'pulsar')

  if (/spring-boot-starter-security/.test(text)) addUnique(features.security, 'spring-security')
  if (/sa-token/.test(text)) addUnique(features.security, 'sa-token')
  if (/shiro/.test(text)) addUnique(features.security, 'shiro')
  if (/spring-security-oauth2|oauth2-resource-server/.test(text)) addUnique(features.security, 'oauth2')
  if (/jjwt|java-jwt|nimbus-jose-jwt/.test(text)) addUnique(features.security, 'jwt')

  if (/junit-jupiter|spring-boot-starter-test/.test(text)) addUnique(features.testing, 'junit5')
  if (/junit:junit/.test(text)) addUnique(features.testing, 'junit4')
  if (/testcontainers/.test(text)) addUnique(features.testing, 'testcontainers')
  if (/mockito/.test(text)) addUnique(features.testing, 'mockito')
  if (/assertj/.test(text)) addUnique(features.testing, 'assertj')

  if (/mapstruct/.test(text)) addUnique(features.mapping, 'mapstruct')
  if (/springdoc/.test(text)) addUnique(features.docs, 'springdoc')
  if (/springfox|swagger-annotations/.test(text)) addUnique(features.docs, 'swagger')

  if (/spring-boot-starter-cache/.test(text)) addUnique(features.cache, 'spring-cache')
  if (/caffeine/.test(text)) addUnique(features.cache, 'caffeine')
  if (/spring-boot-starter-batch/.test(text)) features.batch = true
  if (/spring-cloud-starter|org\.springframework\.cloud/.test(text)) features.cloud = true
  return features
}

/** Extract Maven version and Java-version facts from a POM. */
function parsePom(text) {
  const parentBlocks = [...text.matchAll(/<parent>([\s\S]*?)<\/parent>/g)].map(match => match[1])
  let springBootVersion = null
  for (const block of parentBlocks) {
    if (/spring-boot-starter-parent/.test(block)) {
      springBootVersion = /<version>\s*([^<\s]+)\s*<\/version>/.exec(block)?.[1] ?? null
      break
    }
  }
  springBootVersion ??= firstMatch(text, [
    /<artifactId>\s*spring-boot-dependencies\s*<\/artifactId>\s*<version>\s*([^<\s]+)\s*<\/version>/,
    /<version>\s*([^<\s]+)\s*<\/version>\s*<artifactId>\s*spring-boot-dependencies\s*<\/artifactId>/,
    /<spring-boot\.version>\s*([^<\s]+)\s*<\/spring-boot\.version>/,
    /spring-boot-maven-plugin[\s\S]{0,400}?<version>\s*([^<\s]+)\s*<\/version>/,
  ])
  const javaVersion = firstMatch(text, [
    /<java\.version>\s*([^<\s]+)\s*<\/java\.version>/,
    /<maven\.compiler\.(?:source|target|release)>\s*([^<\s]+)\s*<\/maven\.compiler\.(?:source|target|release)>/,
    /<maven\.compiler\.release>\s*([^<\s]+)\s*<\/maven\.compiler\.release>/,
  ])
  let artifactId = null
  const withoutParent = text.replace(/<parent>[\s\S]*?<\/parent>/g, '')
  artifactId = /<artifactId>\s*([^<\s]+)\s*<\/artifactId>/.exec(withoutParent)?.[1]?.trim() ?? null
  const packaging = /<packaging>\s*([^<\s]+)\s*<\/packaging>/.exec(text)?.[1]?.trim() ?? 'jar'
  const modules = [...text.matchAll(/<module>\s*([^<\s]+)\s*<\/module>/g)].map(match => match[1].trim())
  return { springBootVersion, javaVersion: normalizeJavaVersion(javaVersion), artifactId, packaging, modules }
}

/** Extract Spring Boot and Java versions from a Gradle build script. */
function parseGradle(text) {
  const springBootVersion = firstMatch(text, [
    /id\s*\(?\s*['"]org\.springframework\.boot['"]\s*\)?\s*version\s*['"]([^'"]+)['"]/,
    /org\.springframework\.boot['"]?\s*version\s*['"]([^'"]+)['"]/,
    /springBootVersion\s*=\s*['"]([^'"]+)['"]/,
  ])
  const javaVersion = firstMatch(text, [
    /JavaLanguageVersion\.of\(\s*(\d+)\s*\)/,
    /sourceCompatibility\s*=\s*(?:JavaVersion\.VERSION_)?['"]?(\d+(?:_\d+)?)['"]?/,
    /targetCompatibility\s*=\s*(?:JavaVersion\.VERSION_)?['"]?(\d+(?:_\d+)?)['"]?/,
  ])
  const artifactId =
    firstMatch(text, [/rootProject\.name\s*=\s*['"]([^'"]+)['"]/, /archivesBaseName\s*=\s*['"]([^'"]+)['"]/]) ??
    null
  return { springBootVersion, javaVersion: normalizeJavaVersion(javaVersion), artifactId, packaging: 'jar', modules: [] }
}

function hasAny(segments, set) {
  return segments.some(segment => set.has(segment))
}

/** Analyze Java sources of one module: package layers and DDD boundary violations. */
function analyzeJava(module, javaFiles) {
  const layers = {
    javaFiles: 0,
    lines: 0,
    controller: 0,
    service: 0,
    repository: 0,
    entity: 0,
    dto: 0,
    config: 0,
    domain: 0,
    application: 0,
    infrastructure: 0,
    interfaces: 0,
  }
  const violations = []
  let javaxImports = 0
  for (const file of javaFiles) {
    const text = readText(file.abs)
    if (text === undefined) continue
    layers.javaFiles += 1
    layers.lines += text.split('\n').length
    const pkg = packageName(text)
    const segments = pkg === null ? segmentsOf(file) : pkg.split('.')
    const className = basename(file.rel, '.java')
    if (hasAny(segments, CONTROLLER_SEGMENTS) || /Controller$/.test(className)) layers.controller += 1
    if (hasAny(segments, SERVICE_SEGMENTS) || /Service$/.test(className)) layers.service += 1
    if (hasAny(segments, REPOSITORY_SEGMENTS) || /(Repository|Mapper|Dao|DAO)$/.test(className)) layers.repository += 1
    if (hasAny(segments, ENTITY_SEGMENTS) || /Entity$/.test(className)) layers.entity += 1
    if (hasAny(segments, DTO_SEGMENTS)) layers.dto += 1
    if (hasAny(segments, new Set(['config', 'configuration']))) layers.config += 1
    if (hasAny(segments, DOMAIN_SEGMENTS)) layers.domain += 1
    if (hasAny(segments, APPLICATION_SEGMENTS)) layers.application += 1
    if (hasAny(segments, INFRASTRUCTURE_SEGMENTS)) layers.infrastructure += 1
    if (hasAny(segments, INTERFACE_SEGMENTS)) layers.interfaces += 1
    if (/\bimport\s+javax\./.test(text)) javaxImports += 1
    if (layers.javaFiles > VIOLATION_FILE_LIMIT) continue
    if (hasAny(segments, DOMAIN_SEGMENTS) && /\bimport\s+(?:org\.springframework|org\.hibernate|jakarta\.persistence|javax\.persistence|com\.baomidou|com\.fasterxml)/.test(text)) {
      violations.push({ kind: 'domain-imports-framework', file: file.rel })
    }
    if (
      (hasAny(segments, CONTROLLER_SEGMENTS) || /Controller$/.test(className)) &&
      /\bimport\s+[\w.]*\.(?:repository|repositories|dao|mapper|mappers)\.[\w.*]+;/.test(text)
    ) {
      violations.push({ kind: 'controller-imports-repository', file: file.rel })
    }
  }
  return { layers, violations, javaxImports }
}

/** Detect whether a module follows the DDD layout from package counts. */
function classifyLayout(layers) {
  const hasDomain = layers.domain > 0
  const hasApplication = layers.application > 0
  const hasInfrastructure = layers.infrastructure > 0
  const hasInterfaces = layers.interfaces > 0
  if (hasDomain && hasApplication && (hasInfrastructure || hasInterfaces)) {
    return { layout: 'ddd', confidence: 'high', evidence: [`domain:${layers.domain} application:${layers.application} infrastructure:${layers.infrastructure}`] }
  }
  if (hasDomain || hasApplication) {
    return { layout: 'partial', confidence: 'medium', evidence: [`domain:${layers.domain} application:${layers.application} infrastructure:${layers.infrastructure}`] }
  }
  if (layers.controller + layers.service + layers.repository > 0) {
    return { layout: 'legacy', confidence: 'high', evidence: [`controller:${layers.controller} service:${layers.service} repository:${layers.repository}`] }
  }
  return { layout: 'unknown', confidence: 'low', evidence: ['no known layer package segments'] }
}

/** Read package.json facts relevant to a Vue application. */
function analyzePackage(packageFile, pkgData, files) {
  const deps = { ...(pkgData.dependencies ?? {}), ...(pkgData.devDependencies ?? {}) }
  const dir = packageFile.rel === 'package.json' ? '.' : packageFile.rel.slice(0, -'/package.json'.length)
  const vueSpec = deps.vue ?? null
  const nuxtSpec = deps.nuxt ?? null
  const vuetify = deps.vuetify ?? null
  const major = vueSpec !== null ? parseMajor(vueSpec) : nuxtSpec !== null ? parseMajor(nuxtSpec) : null
  let framework = null
  if (nuxtSpec !== null) framework = (major ?? 2) >= 3 ? 'vue3' : 'vue2'
  else if (vueSpec !== null) framework = (major ?? 3) >= 3 ? 'vue3' : 'vue2'
  else if (deps['@vue/composition-api'] !== undefined) framework = 'vue2'
  const buildTool = nuxtSpec !== null ? 'nuxt' : deps.vite !== undefined ? 'vite' : deps['@vue/cli-service'] !== undefined ? 'vue-cli' : deps.webpack !== undefined ? 'webpack' : null
  const language =
    deps.typescript !== undefined ||
    files.some(file => isUnder(file.rel, dir) && (file.base === 'tsconfig.json' || /\.tsx?$/.test(file.rel)))
      ? 'typescript'
      : 'javascript'
  const routerSpec = deps['vue-router'] ?? null
  const router =
    routerSpec === null
      ? nuxtSpec !== null
        ? 'nuxt-router'
        : null
      : `vue-router@${parseMajor(routerSpec) ?? '?'}`
  const state = STATE_LIBRARIES.filter(name => deps[name] !== undefined)
  const ui = UI_LIBRARIES.filter(name => deps[name] !== undefined)
  const http = ['axios', 'ofetch', 'ky'].filter(name => deps[name] !== undefined)
  const testing = TEST_LIBRARIES.filter(name => deps[name] !== undefined)
  const fileCount = files.filter(file => isUnder(file.rel, dir) && /\.(vue|ts|tsx|js|jsx)$/.test(file.rel)).length
  let packageManager = null
  if (files.some(file => isUnder(file.rel, dir) && file.base === 'pnpm-lock.yaml')) packageManager = 'pnpm'
  else if (files.some(file => isUnder(file.rel, dir) && file.base === 'package-lock.json')) packageManager = 'npm'
  else if (files.some(file => isUnder(file.rel, dir) && file.base === 'yarn.lock')) packageManager = 'yarn'
  else if (files.some(file => isUnder(file.rel, dir) && file.base === 'bun.lockb')) packageManager = 'bun'
  return {
    path: dir,
    name: typeof pkgData.name === 'string' ? pkgData.name : null,
    framework,
    vueVersion: vueSpec,
    buildTool,
    language,
    router,
    state,
    ui,
    http,
    testing,
    packageManager,
    fileCount,
    private: pkgData.private === true,
    workspaces: pkgData.workspaces !== undefined,
  }
}

function readJson(text) {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function moduleOfJavaFile(rel, moduleDirs) {
  let best = null
  for (const dir of moduleDirs) {
    if (!isUnder(rel, dir)) continue
    if (best === null || depth(dir) > depth(best)) best = dir
  }
  return best
}

/**
 * Detect the backend and frontend stack of a repository.
 * @param {string} root - absolute repository root.
 * @param {ReturnType<import('./util.mjs').walkFiles>['files']} files - files from `walkFiles`.
 * @param {{ skipped?: object, truncated?: boolean }} [meta]
 */
export function detectStack(root, files, meta = {}) {
  const buildFiles = files
    .filter(file => file.base === 'pom.xml' || file.base === 'build.gradle' || file.base === 'build.gradle.kts')
    .slice(0, BUILD_FILE_LIMIT)
  const packageFiles = files.filter(file => file.base === 'package.json').slice(0, PACKAGE_JSON_LIMIT)
  const javaFiles = files.filter(file => file.ext === '.java')
  const vueFiles = files.filter(file => file.ext === '.vue')

  /** @type {Array<Record<string, unknown>>} */
  const modules = []
  /** @type {Array<Record<string, unknown>>} */
  const backendModules = []
  for (const buildFile of buildFiles) {
    const text = readText(buildFile.abs)
    if (text === undefined) continue
    const dir = buildFile.rel === buildFile.base ? '.' : buildFile.rel.slice(0, -(`/${buildFile.base}`).length)
    const facts = buildFile.base === 'pom.xml' ? parsePom(text) : parseGradle(text)
    const build = buildFile.base === 'pom.xml' ? 'maven' : 'gradle'
    const features = detectFeatures(text)
    backendModules.push({
      path: dir,
      artifactId: facts.artifactId,
      packaging: facts.packaging,
      build,
      javaVersion: facts.javaVersion,
      springBootVersion: facts.springBootVersion,
      frameworks: features,
      layers: null,
      ddd: null,
      violations: [],
      javaxImports: 0,
    })
  }
  const moduleDirs = backendModules.map(module => module.path)
  for (const module of backendModules) {
    const owned = javaFiles.filter(file => moduleOfJavaFile(file.rel, moduleDirs) === module.path)
    const analysis = analyzeJava(module, owned)
    module.layers = analysis.layers
    module.violations = analysis.violations
    module.javaxImports = analysis.javaxImports
    module.ddd = classifyLayout(analysis.layers)
  }
  // A child module inherits Java/Spring Boot versions from its parent POM.
  for (const module of backendModules) {
    if (module.springBootVersion === null || module.javaVersion === null) {
      const parent = backendModules
        .filter(candidate => candidate !== module && isUnder(module.path, candidate.path))
        .sort((left, right) => depth(right.path) - depth(left.path))[0]
      if (parent !== undefined) {
        module.springBootVersion ??= parent.springBootVersion
        module.javaVersion ??= parent.javaVersion
      }
    }
  }
  // Java sources without any build file: still report a backend with unknown build.
  if (backendModules.length === 0 && javaFiles.length > 0) {
    const analysis = analyzeJava({ path: '.' }, javaFiles)
    backendModules.push({
      path: '.',
      artifactId: null,
      packaging: null,
      build: 'unknown',
      javaVersion: null,
      springBootVersion: null,
      frameworks: detectFeatures(''),
      layers: analysis.layers,
      ddd: classifyLayout(analysis.layers),
      violations: analysis.violations,
      javaxImports: analysis.javaxImports,
    })
  }

  const withJava = backendModules.filter(module => module.layers.javaFiles > 0)
  const backendPresent = withJava.length > 0
  const primaryBackend = withJava[0] ?? backendModules[0] ?? null
  const common = values => {
    const counts = new Map()
    for (const value of values) {
      if (value === null || value === undefined || value === '') continue
      counts.set(value, (counts.get(value) ?? 0) + 1)
    }
    return [...counts.entries()].sort((left, right) => right[1] - left[1] || String(left[0]).localeCompare(String(right[0])))[0]?.[0] ?? null
  }
  const union = key => {
    const result = []
    for (const module of backendModules) for (const value of module.frameworks[key] ?? []) addUnique(result, value)
    return result
  }
  const backend = backendPresent || backendModules.length > 0
    ? {
        build: common(backendModules.map(module => module.build)),
        javaVersion: common(backendModules.map(module => module.javaVersion)),
        springBootVersion: backendModules
          .map(module => module.springBootVersion)
          .filter(Boolean)
          .sort(compareVersions)
          .at(-1) ?? null,
        modules: backendModules,
        aggregate: {
          web: common(backendModules.map(module => module.frameworks.web)),
          persistence: union('persistence'),
          database: union('database'),
          messaging: union('messaging'),
          security: union('security'),
          testing: union('testing'),
          mapping: union('mapping'),
          docs: union('docs'),
          cache: union('cache'),
          batch: backendModules.some(module => module.frameworks.batch),
          cloud: backendModules.some(module => module.frameworks.cloud),
          multiModule: backendModules.length > 1,
          javaFiles: withJava.reduce((sum, module) => sum + module.layers.javaFiles, 0),
          lines: withJava.reduce((sum, module) => sum + module.layers.lines, 0),
          javaxImports: withJava.reduce((sum, module) => sum + module.javaxImports, 0),
        },
      }
    : null

  /** @type {Array<Record<string, unknown>>} */
  const frontendPackages = []
  for (const packageFile of packageFiles) {
    const text = readText(packageFile.abs)
    if (text === undefined) continue
    const data = readJson(text)
    if (data === undefined) continue
    const deps = { ...(data.dependencies ?? {}), ...(data.devDependencies ?? {}) }
    const isVue = deps.vue !== undefined || deps.nuxt !== undefined || deps['@vue/composition-api'] !== undefined
    if (!isVue) continue
    frontendPackages.push(analyzePackage(packageFile, data, files))
  }
  frontendPackages.sort((left, right) => right.fileCount - left.fileCount || String(left.path).localeCompare(String(right.path)))
  const primaryFrontend = frontendPackages[0] ?? null
  const workspaceRoot = packageFiles.find(file => file.rel === 'package.json')
  const workspaceData = workspaceRoot === undefined ? undefined : readJson(readText(workspaceRoot.abs) ?? '')
  const monorepo =
    frontendPackages.length > 1 ||
    files.some(file => file.base === 'pnpm-workspace.yaml') ||
    (workspaceData !== undefined && workspaceData.workspaces !== undefined)
  const frontend = frontendPackages.length > 0 || vueFiles.length > 0
    ? {
        framework: primaryFrontend?.framework ?? (vueFiles.length > 0 ? 'vue-unknown' : null),
        version: primaryFrontend?.vueVersion ?? null,
        buildTool: primaryFrontend?.buildTool ?? null,
        language: primaryFrontend?.language ?? null,
        router: primaryFrontend?.router ?? null,
        state: [...new Set(frontendPackages.flatMap(pkg => pkg.state))],
        ui: [...new Set(frontendPackages.flatMap(pkg => pkg.ui))],
        http: [...new Set(frontendPackages.flatMap(pkg => pkg.http))],
        testing: [...new Set(frontendPackages.flatMap(pkg => pkg.testing))],
        packageManager: common(frontendPackages.map(pkg => pkg.packageManager)),
        monorepo,
        packages: frontendPackages,
        vueFiles: vueFiles.length,
      }
    : null

  // DDD maturity over every backend module.
  const layerTotals = { domain: 0, application: 0, infrastructure: 0, interfaces: 0 }
  for (const module of withJava) {
    for (const key of Object.keys(layerTotals)) layerTotals[key] += module.layers[key] ?? 0
  }
  const legacyTotals = withJava.reduce(
    (sum, module) => ({
      controller: sum.controller + module.layers.controller,
      service: sum.service + module.layers.service,
      repository: sum.repository + module.layers.repository,
      entity: sum.entity + module.layers.entity,
    }),
    { controller: 0, service: 0, repository: 0, entity: 0 },
  )
  const violations = withJava.flatMap(module => module.violations).slice(0, 20)
  let score = 0
  if (layerTotals.domain > 0) score += 35
  if (layerTotals.application > 0) score += 25
  if (layerTotals.infrastructure > 0) score += 20
  if (layerTotals.interfaces > 0) score += 10
  if (layerTotals.domain > 0) score += violations.some(value => value.kind === 'domain-imports-framework') ? 0 : 10
  score = Math.min(100, score)
  const maturity = score >= 80 ? 'adopted' : score >= 55 ? 'partial' : score >= 25 ? 'emerging' : 'none'
  const detectedLayers = Object.keys(layerTotals).filter(key => layerTotals[key] > 0)
  const missingLayers = Object.keys(layerTotals).filter(key => layerTotals[key] === 0)
  const ddd = backendPresent
    ? {
        maturity,
        score,
        detectedLayers,
        missingLayers,
        violations,
        evidence: [
          `domain:${layerTotals.domain} application:${layerTotals.application} infrastructure:${layerTotals.infrastructure} interfaces:${layerTotals.interfaces}`,
          `legacy controller:${legacyTotals.controller} service:${legacyTotals.service} repository:${legacyTotals.repository} entity:${legacyTotals.entity}`,
          ...(violations.length > 0 ? [`${violations.length} boundary violation sample(s)`] : []),
        ],
      }
    : null

  const testsPresent =
    files.some(file => /\/src\/test\//.test(file.rel) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file.rel) || /(?:Test|Tests|IT)\.java$/.test(file.rel)) ||
    (frontend?.testing?.length ?? 0) > 0
  const ci = files.some(file => file.rel.startsWith('.github/workflows/'))
    ? 'github-actions'
    : files.some(file => file.base === '.gitlab-ci.yml')
      ? 'gitlab'
      : files.some(file => file.base === 'Jenkinsfile')
        ? 'jenkins'
        : 'none'
  const containers = files.some(file => file.base === 'Dockerfile' || file.base === 'docker-compose.yml' || file.base === 'docker-compose.yaml')
    ? 'docker'
    : 'none'
  const buildManagers = [backend?.build, frontend?.packageManager].filter(value => value !== null && value !== undefined && value !== 'unknown')

  const projectKind = backendPresent && frontend !== null ? 'fullstack' : backendPresent ? 'backend' : frontend !== null ? 'frontend' : 'unknown'
  const projectName = primaryBackend?.artifactId ?? primaryFrontend?.name ?? basename(root) ?? null

  const risks = []
  if (backend !== null) {
    const bootMajor = parseMajor(backend.springBootVersion)
    if (bootMajor !== null && bootMajor <= 2) {
      risks.push({
        id: 'STACK-001',
        severity: 'high',
        title: 'Spring Boot 2.x is out of open-source support; plan a 3.x migration',
        evidence: `spring-boot ${backend.springBootVersion}; migration needs jakarta.* namespace and Java 17+`,
      })
    }
    if (bootMajor !== null && bootMajor >= 3 && backend.aggregate.javaxImports > 0) {
      risks.push({
        id: 'STACK-002',
        severity: 'high',
        title: 'Spring Boot 3 project still imports javax.* classes',
        evidence: `${backend.aggregate.javaxImports} Java file(s) import javax.*; compile/runtime failure after upgrade`,
      })
    }
    if (bootMajor !== null && bootMajor >= 3 && backend.javaVersion !== null && Number(backend.javaVersion) < 17) {
      risks.push({
        id: 'STACK-003',
        severity: 'high',
        title: 'Spring Boot 3 requires Java 17 or newer',
        evidence: `detected Java ${backend.javaVersion} with Spring Boot ${backend.springBootVersion}`,
      })
    } else if (backend.javaVersion !== null && Number(backend.javaVersion) < 17) {
      risks.push({
        id: 'STACK-004',
        severity: 'medium',
        title: 'Legacy Java runtime detected',
        evidence: `Java ${backend.javaVersion}; Java 17/21 upgrade unblocks records, pattern matching, and current libraries`,
      })
    }
    if (ddd !== null && ddd.maturity === 'none' && legacyTotals.controller + legacyTotals.service + legacyTotals.repository > 0) {
      risks.push({
        id: 'STACK-005',
        severity: 'medium',
        title: 'Package-by-layer codebase without domain boundaries',
        evidence: `legacy layers present, no domain/application/infrastructure packages detected`,
      })
    }
    if (violations.length > 0) {
      risks.push({
        id: 'STACK-006',
        severity: 'high',
        title: 'DDD dependency-direction violations detected',
        evidence: violations.slice(0, 3).map(value => `${value.kind} in ${value.file}`).join('; '),
      })
    }
  }
  if (frontend !== null) {
    if (frontend.framework === 'vue2') {
      risks.push({
        id: 'STACK-007',
        severity: 'high',
        title: 'Vue 2 reached end of life (2023-12-31)',
        evidence: `vue ${frontend.version ?? '2.x'}; plan Vue 3 migration (Composition API, Vite, Pinia)`,
      })
    }
    if (frontend.language === 'javascript') {
      risks.push({ id: 'STACK-008', severity: 'low', title: 'Frontend has no TypeScript', evidence: 'no typescript dependency or tsconfig found' })
    }
    if (frontend.state.length > 1) {
      risks.push({ id: 'STACK-009', severity: 'low', title: 'Multiple state libraries detected', evidence: frontend.state.join(', ') })
    }
  }
  if (!testsPresent) {
    risks.push({ id: 'STACK-010', severity: 'medium', title: 'No tests detected', evidence: 'no test sources, test framework, or test script found' })
  }

  const nextSteps = []
  if (projectKind !== 'unknown') {
    nextSteps.push(`node scripts/audit-scan.mjs --root ${root === process.cwd() ? '.' : '<repo>'} --format json`)
    nextSteps.push('Load skill `java-vue-audit` and interpret the findings, then produce the prioritised report.')
  }
  if (ddd !== null && ddd.maturity !== 'adopted') {
    nextSteps.push('Load skill `java-vue-refactor` and write a context-first, behaviour-preserving migration plan.')
  }
  if (projectKind === 'unknown') {
    nextSteps.push('No Java or Vue project detected; confirm --root points at the repository root.')
  }

  const modulesOut = [
    ...backendModules.map(module => ({
      path: module.path,
      kind: 'backend',
      build: module.build,
      framework: module.springBootVersion === null ? 'java' : 'spring-boot',
      version: module.springBootVersion,
    })),
    ...frontendPackages.map(pkg => ({
      path: pkg.path,
      kind: 'frontend',
      build: pkg.buildTool,
      framework: pkg.framework === null ? 'vue' : pkg.framework,
      version: pkg.vueVersion,
    })),
  ]

  return {
    tool: 'javue-stack',
    schemaVersion: '1',
    generatedAt: new Date().toISOString(),
    root,
    project: {
      kind: projectKind,
      name: projectName,
      modules: modulesOut,
    },
    backend,
    frontend,
    ddd,
    conventions: {
      tests: testsPresent ? 'present' : 'absent',
      ci,
      containers,
      build: buildManagers.length === 0 ? 'none' : buildManagers.join('+'),
    },
    risks,
    nextSteps,
    scans: {
      filesScanned: files.length,
      javaFiles: javaFiles.length,
      vueFiles: vueFiles.length,
      skipped: meta.skipped ?? { symlinks: 0, tooLarge: 0, unreadable: 0 },
      truncated: meta.truncated === true,
    },
  }
}

/** Render a stack profile as a human-readable Markdown brief. */
export function renderStackMarkdown(profile) {
  const lines = []
  const lines_ = lines
  lines_.push(`# Stack profile — ${profile.project.name ?? profile.root}`)
  lines_.push('')
  lines_.push(`- Kind: **${profile.project.kind}**`)
  lines_.push(`- Root: \`${profile.root}\``)
  lines_.push(`- Files scanned: ${profile.scans.filesScanned} (Java ${profile.scans.javaFiles}, Vue ${profile.scans.vueFiles})`)
  lines_.push('')
  if (profile.backend !== null) {
    const backend = profile.backend
    lines_.push('## Backend')
    lines_.push('')
    lines_.push('| Fact | Value |')
    lines_.push('|---|---|')
    lines_.push(`| Build | ${backend.build ?? 'unknown'} |`)
    lines_.push(`| Java | ${backend.javaVersion ?? 'undetected'} |`)
    lines_.push(`| Spring Boot | ${backend.springBootVersion ?? 'undetected'} |`)
    lines_.push(`| Web | ${backend.aggregate.web ?? 'undetected'} |`)
    lines_.push(`| Persistence | ${backend.aggregate.persistence.join(', ') || 'none'} |`)
    lines_.push(`| Database | ${backend.aggregate.database.join(', ') || 'none'} |`)
    lines_.push(`| Messaging | ${backend.aggregate.messaging.join(', ') || 'none'} |`)
    lines_.push(`| Security | ${backend.aggregate.security.join(', ') || 'none'} |`)
    lines_.push(`| Testing | ${backend.aggregate.testing.join(', ') || 'none'} |`)
    lines_.push('')
    lines_.push('| Module | Layout | Java files | Controller | Service | Repository | Domain | Application |')
    lines_.push('|---|---|---|---|---|---|---|---|')
    for (const module of backend.modules) {
      const layers = module.layers ?? {}
      lines_.push(
        `| ${module.path} | ${module.ddd?.layout ?? 'unknown'} | ${layers.javaFiles ?? 0} | ${layers.controller ?? 0} | ${layers.service ?? 0} | ${layers.repository ?? 0} | ${layers.domain ?? 0} | ${layers.application ?? 0} |`,
      )
    }
    lines_.push('')
  }
  if (profile.frontend !== null) {
    const frontend = profile.frontend
    lines_.push('## Frontend')
    lines_.push('')
    lines_.push('| Fact | Value |')
    lines_.push('|---|---|')
    lines_.push(`| Framework | ${frontend.framework ?? 'undetected'} |`)
    lines_.push(`| Vue | ${frontend.version ?? 'undetected'} |`)
    lines_.push(`| Build tool | ${frontend.buildTool ?? 'undetected'} |`)
    lines_.push(`| Language | ${frontend.language ?? 'undetected'} |`)
    lines_.push(`| Router | ${frontend.router ?? 'none'} |`)
    lines_.push(`| State | ${frontend.state.join(', ') || 'none'} |`)
    lines_.push(`| UI | ${frontend.ui.join(', ') || 'none'} |`)
    lines_.push(`| HTTP | ${frontend.http.join(', ') || 'none'} |`)
    lines_.push(`| Testing | ${frontend.testing.join(', ') || 'none'} |`)
    lines_.push('')
    lines_.push('| Package | Path | Vue | Build | Files |')
    lines_.push('|---|---|---|---|---|')
    for (const pkg of frontend.packages) {
      lines_.push(`| ${pkg.name ?? '(unnamed)'} | ${pkg.path} | ${pkg.vueVersion ?? '?'} | ${pkg.buildTool ?? '?'} | ${pkg.fileCount} |`)
    }
    lines_.push('')
  }
  if (profile.ddd !== null) {
    lines_.push('## DDD maturity')
    lines_.push('')
    lines_.push(`**${profile.ddd.maturity}** (score ${profile.ddd.score}/100) — detected: ${profile.ddd.detectedLayers.join(', ') || 'none'}; missing: ${profile.ddd.missingLayers.join(', ') || 'none'}`)
    lines_.push('')
    for (const evidence of profile.ddd.evidence) lines_.push(`- ${evidence}`)
    if (profile.ddd.violations.length > 0) {
      lines_.push('')
      lines_.push('Boundary violations (sample):')
      for (const violation of profile.ddd.violations.slice(0, 8)) lines_.push(`- ${violation.kind}: \`${violation.file}\``)
    }
    lines_.push('')
  }
  lines_.push('## Risks')
  lines_.push('')
  if (profile.risks.length === 0) lines_.push('None detected.')
  else {
    lines_.push('| Id | Severity | Risk | Evidence |')
    lines_.push('|---|---|---|---|')
    for (const risk of profile.risks) lines_.push(`| ${risk.id} | ${risk.severity} | ${risk.title} | ${String(risk.evidence).replaceAll('|', '\\|')} |`)
  }
  lines_.push('')
  lines_.push('## Next steps')
  lines_.push('')
  for (const step of profile.nextSteps) lines_.push(`- ${step}`)
  lines_.push('')
  return lines_.join('\n')
}
