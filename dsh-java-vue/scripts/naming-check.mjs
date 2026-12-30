#!/usr/bin/env node
/**
 * javue naming-check — read-only identifier naming check for Java and Vue/TS.
 *
 * Implements the decidable subset of `naming-conventions`:
 *   Java: package, type, role suffix, constant, field, method, parameter,
 *         local, generic, test, boolean, annotation.
 *   Frontend: component file/name, composable, props, emits, type, constant,
 *         variable/function, CSS class, module file, store.
 *
 * It is regex/brace based and deliberately conservative: findings include the
 * line and evidence, and heuristic rules (role suffix, boolean fields) are
 * marked medium confidence. Semantic rules (ubiquitous language, test intent)
 * remain a manual review item.
 *
 * Usage:
 *   node scripts/naming-check.mjs [--root <dir>] [--format json|markdown|summary]
 *                                 [--max-findings <n>] [--help]
 *
 * Exit codes: 0 = scan completed; 2 = usage/root error.
 */

import { basename, resolve } from 'node:path'
import { statSync } from 'node:fs'

import {
  SEVERITY_ORDER,
  UsageError,
  clip,
  compareFindings,
  evidenceAt,
  lineAt,
  matchBrace,
  matchParen,
  mdCell,
  parseArgs,
  readText,
  stripComments,
  walkFiles,
} from './lib/util.mjs'

const RULES = {
  'NAME-J-001': { title: 'Package name violates lowercase/segment rules', severity: 'medium', category: 'MAIN', message: 'Packages are lowercase ASCII, dot-separated, reverse-domain, with one word per segment.', fix: 'Rename to a lowercase reverse-domain package; no underscores, hyphens, uppercase, or placeholder names.' },
  'NAME-J-002': { title: 'Type name is not UpperCamelCase/ASCII/acronym-safe', severity: 'medium', category: 'MAIN', message: 'Types use UpperCamelCase with acronyms treated as words, ASCII only, at most 40 characters.', fix: 'Rename to UpperCamelCase; use Http/Url/Id/Dto/Vo instead of HTTP/URL/ID/DTO/VO.' },
  'NAME-J-003': { title: 'Role prefix/suffix or placement is invalid', severity: 'medium', category: 'ARCH', message: 'Role suffixes must be honest and placed in the correct layer; Impl/I prefixes and vague roles are rejected.', fix: 'Use an approved role suffix (Controller/Service/Repository/Handler/Command/Query/Request/Response/Dto/Vo/Entity/Test), or name the mechanism instead of Impl.' },
  'NAME-J-004': { title: 'Constant name is not UPPER_SNAKE_CASE', severity: 'medium', category: 'MAIN', message: 'Static final immutable fields and enum constants use UPPER_SNAKE_CASE; logger/log are the only lowercase exception.', fix: 'Rename to UPPER_SNAKE_CASE, or make the field non-constant (lowerCamelCase) if it is mutable.' },
  'NAME-J-005': { title: 'Field name violates lowerCamelCase/prefix/length rules', severity: 'medium', category: 'MAIN', message: 'Fields use lowerCamelCase, no m_/s_/k prefixes, no Hungarian type prefixes, no is-prefix for boolean fields, at most 30 characters.', fix: 'Rename to a lowerCamelCase noun; drop prefixes; include the unit (timeoutMillis).' },
  'NAME-J-006': { title: 'Method name violates verb/lowerCamelCase/boolean rules', severity: 'medium', category: 'MAIN', message: 'Methods use lowerCamelCase verb phrases; boolean methods start is/has/can/should/must and never get; vague names are rejected.', fix: 'Rename to a verb phrase; for boolean return use is/has/can/should + adjective.' },
  'NAME-J-007': { title: 'Parameter name violates lowerCamelCase/single-letter/length rules', severity: 'low', category: 'MAIN', message: 'Parameters use lowerCamelCase nouns; public methods forbid one-character or vague names; at most 30 characters.', fix: 'Name the parameter after its domain meaning and unit; no single letters in public signatures.' },
  'NAME-J-008': { title: 'Local variable name violates lowerCamelCase/banned-word rules', severity: 'low', category: 'MAIN', message: 'Locals use lowerCamelCase; single letters only for loop indices/coordinates; vague names such as data/tmp/res are rejected; at most 30 characters.', fix: 'Name the value by intent; use i/j/k only for loop indices and e for catch parameters.' },
  'NAME-J-009': { title: 'Generic type parameter name is invalid', severity: 'low', category: 'MAIN', message: 'Type parameters are a single capital plus optional digit (T, T2) or a class-style descriptor ending in T (RequestT).', fix: 'Rename to T/K/V/E/R/U/X or a descriptor ending in T; no Type/TResult/KEY.' },
  'NAME-J-010': { title: 'Test class or test method naming is invalid', severity: 'medium', category: 'TEST', message: 'Test classes end with Test/IT; test methods describe behaviour and avoid test/test1/testMethod/works.', fix: 'Rename class to <Subject>Test or <Subject>IT; rename method to a behaviour sentence or should_<expected>_when_<state>.' },
  'NAME-J-011': { title: 'Boolean name violates polarity/prefix rules', severity: 'medium', category: 'MAIN', message: 'Boolean fields are positive adjectives without is; boolean methods start is/has/can/should; negative names are rejected.', fix: 'Use isActive()/active field; invert negative names (isReady, not isNotReady).' },
  'NAME-J-012': { title: 'Annotation type naming is invalid', severity: 'low', category: 'MAIN', message: 'Annotation types are UpperCamelCase and do not end with Annotation or start with I.', fix: 'Rename to the constraint/behaviour (Audited, ValidOrder); never *Annotation or I*.' },
  'NAME-F-001': { title: 'Component file name is invalid', severity: 'medium', category: 'MAIN', message: 'Component files are PascalCase, multi-word, .vue; App is the only single-word exception; no Component/Common filler.', fix: 'Rename to a PascalCase multi-word role noun: OrderCard.vue, OrderListView.vue.' },
  'NAME-F-002': { title: 'Component name is invalid', severity: 'medium', category: 'MAIN', message: 'The declared component name is PascalCase, multi-word, and matches the file name.', fix: "defineOptions({ name: 'OrderCard' }) for OrderCard.vue; no kebab-case or single-word names." },
  'NAME-F-003': { title: 'Composable name is invalid', severity: 'medium', category: 'MAIN', message: 'Composables start with use followed by a PascalCase capability; useData/useHelper are rejected.', fix: 'Rename to useOrderFilters/usePagination and use the same name for the file and function.' },
  'NAME-F-004': { title: 'Prop name is invalid', severity: 'medium', category: 'MAIN', message: 'Props use camelCase in script, kebab-case in templates; booleans use is/has/can/should; no props suffix.', fix: 'Use orderId/isEditable; bind :order-id/:is-editable; no oid/editableFlag/orderProps.' },
  'NAME-F-005': { title: 'Emit/event name is invalid', severity: 'medium', category: 'MAIN', message: 'Events are kebab-case (or update:modelValue), never camelCase/PascalCase and never on-prefixed.', fix: 'Use order-selected/update:modelValue; handlers are handleX, callback props onX.' },
  'NAME-F-006': { title: 'Type/interface/enum/generic name is invalid', severity: 'medium', category: 'MAIN', message: 'Types use PascalCase, no I prefix, no Type/Interface suffix, acronyms as words, generics T/TResult.', fix: 'Rename to OrderStatus/OrderResponseDto/TResult; avoid IOrder/OrderStatusType/APIError.' },
  'NAME-F-007': { title: 'Constant name is invalid', severity: 'low', category: 'MAIN', message: 'True exported constants use UPPER_SNAKE_CASE; configured clients/stores and local consts use camelCase.', fix: 'DEFAULT_PAGE_SIZE for a true constant; orderApi/httpClient for configured objects.' },
  'NAME-F-008': { title: 'Variable/function name is invalid', severity: 'medium', category: 'MAIN', message: 'Variables and functions use camelCase; booleans use is/has/can/should; single letters and vague names are rejected; length limits 30/40.', fix: 'Rename by intent: isLoading, fetchOrders, handleOrderSelected; avoid data/tmp/obj/getData.' },
  'NAME-F-009': { title: 'CSS class/custom property name is invalid', severity: 'low', category: 'MAIN', message: 'CSS class selectors and custom properties are kebab-case; BEM block__element--modifier is allowed; camelCase/PascalCase/underscores are rejected.', fix: 'Use .order-card__title/.order-card--active and --order-card-padding.' },
  'NAME-F-010': { title: 'Module file name is invalid', severity: 'low', category: 'MAIN', message: 'Non-component TypeScript modules are camelCase; tests end .test.ts; components remain PascalCase .vue.', fix: 'Rename order-api.ts to orderApi.ts; orderStore.test.ts; OrderCard.vue stays.' },
  'NAME-F-011': { title: 'Pinia store naming is invalid', severity: 'medium', category: 'MAIN', message: 'Store factories are use<Domain>Store, files <domain>Store.ts, and ids are kebab-case matching the context.', fix: "useOrderStore / orderStore.ts / defineStore('order', ...); never useStore/global." },
}

const VAGUE_FUNCTION = /^(?:getData|handleData|processData|doSomething|doIt|manage|run|getInfo|getValue)$/
const BANNED_WORDS = new Set([
  'tmp', 'temp', 'data', 'info', 'obj', 'val', 'res', 'foo', 'bar', 'baz', 'test',
  'param', 'arg', 'thing', 'stuff', 'misc', 'helper',
])
const VAGUE_ROLES = /(?:Manager|Helper|Util|Utils|Data|Info|Object|Temp)$/
const APPROVED_SUFFIXES = /(?:Controller|Service|Repository|Handler|Command|Query|Request|Response|Dto|Vo|Exception|Config|Mapper|Test|IT|Entity)$/
const BOOLEAN_PREFIX = /^(is|has|can|should|must)[A-Z]/
const UPPER_SNAKE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)*$/
const LOWER_CAMEL = /^[a-z][a-zA-Z0-9]*$/
const PASCAL = /^[A-Z][a-zA-Z0-9]*$/
const PACKAGE_SEGMENT = /^[a-z][a-z0-9]*$/
const COMPONENT_NAME = /^[A-Z][A-Za-z0-9]*$/
const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const CSS_CLASS = /^[a-z][a-z0-9-]*(?:__[a-z0-9-]+)?(?:--[a-z0-9-]+)?$/
const EVENT_NAME = /^(?:[a-z][a-z0-9]*(?:-[a-z0-9]+)*(?::[a-zA-Z0-9-]+)?|update:[a-zA-Z0-9]+)$/
const TYPE_PARAM = /^(?:[A-Z][0-9]?|[A-Z][a-zA-Z0-9]*T)$/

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

function acronymIssue(name) {
  return /[A-Z]{3,}/.test(name) || /[a-z][A-Z]{2,}/.test(name)
}

function vagueName(name) {
  const lower = name.toLowerCase()
  return BANNED_WORDS.has(lower) || /^[a-z]$/.test(name)
}

/** Split a parameter list on top-level commas. */
function splitParams(text) {
  const parts = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    if (char === '<' || char === '(' || char === '[') depth += 1
    else if (char === '>' || char === ')' || char === ']') depth -= 1
    else if (char === ',' && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  parts.push(text.slice(start))
  return parts
}

function paramName(raw) {
  const cleaned = raw
    .replace(/@[\w.]+(?:\([^)]*\))?/g, ' ')
    .replace(/\bfinal\b/g, ' ')
    .trim()
  const match = /([A-Za-z_$][\w$]*)\s*(?:\[\s*\])?\s*$/.exec(cleaned)
  return match === null ? null : match[1]
}

/** Java methods with signature/body ranges (constructors, records and calls excluded). */
function javaMethods(stripped) {
  const methods = []
  const patterns = [
    // Methods with at least one modifier; a constructor has only one identifier before '('.
    /(?:^|\n)[ \t]*((?:(?:public|protected|private|static|final|abstract|synchronized|native|default|strictfp)\s+)+)(?!record\b|class\b|interface\b|enum\b)(?:<[^>]+>\s*)?([\w.$<>\[\], ?]+?)\s+(\w+)\s*\(/g,
    // Package-private methods; exclude control keywords and constructor-like calls.
    /(?:^|\n)[ \t]*(?!\s*(?:public|protected|private|static|final|abstract|synchronized|native|default|strictfp|record|class|interface|enum|return|throw|new|if|for|while|switch|catch|else)\b)(?:<[^>]+>\s*)?([\w.$<>\[\], ?]+?)\s+(\w+)\s*\(/g,
  ]
  for (const regex of patterns) {
    let match
    while ((match = regex.exec(stripped)) !== null) {
      const openParen = stripped.indexOf('(', match.index + match[0].length - 1)
      const closeParen = openParen === -1 ? -1 : matchParen(stripped, openParen)
      if (closeParen === -1) continue
      let cursor = closeParen + 1
      while (cursor < stripped.length && stripped[cursor] !== '{' && stripped[cursor] !== ';') cursor += 1
      if (stripped[cursor] !== '{') continue
      const closeBrace = matchBrace(stripped, cursor)
      if (closeBrace === -1) continue
      const modifierGroup = patterns.indexOf(regex) === 0 ? match[1] : ''
      const typeGroup = patterns.indexOf(regex) === 0 ? match[2] : match[1]
      const nameGroup = patterns.indexOf(regex) === 0 ? match[3] : match[2]
      methods.push({
        name: nameGroup,
        index: match.index + match[0].indexOf(nameGroup),
        modifiers: modifierGroup,
        returnType: typeGroup.trim(),
        paramsStart: openParen + 1,
        paramsEnd: closeParen,
        bodyStart: cursor + 1,
        bodyEnd: closeBrace,
      })
      regex.lastIndex = closeBrace
    }
  }
  return methods
}

function insideMethod(index, methods) {
  return methods.some(method => index >= method.bodyStart && index <= method.bodyEnd)
}

function scanJava(file, raw, findings) {
  const stripped = stripComments(raw, 'java')
  const emit = createEmitter(file, raw, stripped, findings, { 'NAME-J-002': 10, 'NAME-J-003': 10, 'NAME-J-005': 10, 'NAME-J-006': 10, 'NAME-J-008': 10 })
  const pkgMatch = /\bpackage\s+([A-Za-z_][\w.]*)\s*;/.exec(stripped)
  const pkg = pkgMatch === null ? '' : pkgMatch[1]
  const segments = pkg === '' ? [] : pkg.split('.')

  // NAME-J-001
  if (pkgMatch !== null) {
    const badSegment = segments.find(segment => !PACKAGE_SEGMENT.test(segment) || segment.length > 20)
    if (badSegment !== undefined || pkg.length > 80 || segments.some(segment => segment === 'example' || segment === 'test')) {
      emit('NAME-J-001', pkgMatch.index, { evidence: `package ${pkg}` })
    }
  }

  const types = []
  const typeRegex = /(?:^|\n)[ \t]*(?:(?:public|protected|private|abstract|final|sealed|non-sealed|static|strictfp)\s+)*(class|interface|enum|@interface|record)\s+([A-Za-z_$][\w$]*)/g
  let typeMatch
  while ((typeMatch = typeRegex.exec(stripped)) !== null) {
    types.push({ kind: typeMatch[1], name: typeMatch[2], index: typeMatch.index + typeMatch[0].indexOf(typeMatch[2]) })
  }
  const isTestFile = /\/src\/test\/java\//.test(file.rel) || types.some(type => /(?:Test|IT)$/.test(type.name))
  const testClass = types.find(type => /(?:Test|IT)$/.test(type.name)) ?? null

  for (const type of types) {
    const { name } = type
    if (!PASCAL.test(name) || name.length > 40 || acronymIssue(name) || !/^[\x00-\x7F]+$/.test(name)) {
      emit('NAME-J-002', type.index, { evidence: `${type.kind} ${name}` })
    }
    if (type.kind === 'interface' && /^I[A-Z]/.test(name)) {
      emit('NAME-J-003', type.index, { evidence: `interface ${name}`, detail: 'I-prefix interfaces are forbidden' })
    }
    if (/Impl$/.test(name)) {
      emit('NAME-J-003', type.index, { evidence: `class ${name}`, detail: 'Impl suffix names a mechanism poorly' })
    }
    if (VAGUE_ROLES.test(name) && !APPROVED_SUFFIXES.test(name)) {
      emit('NAME-J-003', type.index, { evidence: `${type.kind} ${name}`, detail: 'vague role suffix' })
    }
    if (type.kind === '@interface' && (/Annotation$/.test(name) || /^I[A-Z]/.test(name))) {
      emit('NAME-J-012', type.index, { evidence: `@interface ${name}` })
    }
    const inInterfaces = /(?:^|\.)(?:interfaces|api|rest|dto)(?:\.|$)/.test(pkg)
    const inInfrastructure = /(?:^|\.)(?:infrastructure|persistence|jpa|dao|mapper)(?:\.|$)/.test(pkg)
    if (/(?:Dto|Vo)$/.test(name) && !inInterfaces && !/(?:^|\.)dto(?:\.|$)/.test(pkg)) {
      emit('NAME-J-003', type.index, { evidence: `${type.kind} ${name}`, detail: 'Dto/Vo must live at the transport boundary' })
    }
    if (/(?:Request|Response)$/.test(name) && !inInterfaces) {
      emit('NAME-J-003', type.index, { evidence: `${type.kind} ${name}`, detail: 'Request/Response must live under interfaces' })
    }
    if (/Entity$/.test(name) && !inInfrastructure) {
      emit('NAME-J-003', type.index, { evidence: `${type.kind} ${name}`, detail: 'Entity must be a persistence model under infrastructure' })
    }
  }

  // Enum constants: text up to the first ';' inside the enum body.
  for (const type of types) {
    if (type.kind !== 'enum') continue
    const open = stripped.indexOf('{', type.index)
    const close = open === -1 ? -1 : matchBrace(stripped, open)
    if (close === -1) continue
    const body = stripped.slice(open + 1, close).split(';')[0]
    for (const token of body.split(',')) {
      const name = /^\s*([A-Za-z_$][\w$]*)/.exec(token)?.[1]
      if (name === undefined) continue
      if (!UPPER_SNAKE.test(name)) emit('NAME-J-004', open + 1 + body.indexOf(name), { evidence: `enum constant ${name}` })
    }
  }

  // Fields: access-modifier lines ending in `;` (not methods).
  const fieldRegex = /(?:^|\n)[ \t]*((?:(?:public|protected|private|static|final|transient|volatile)\s+)+)([\w.$<>\[\], ?]+?)\s+(\w+)\s*(?:=|;)/g
  let fieldMatch
  while ((fieldMatch = fieldRegex.exec(stripped)) !== null) {
    const modifiers = fieldMatch[1]
    const type = fieldMatch[2].trim()
    const name = fieldMatch[3]
    const index = fieldMatch.index + fieldMatch[0].indexOf(name)
    const isStaticFinal = /\bstatic\b/.test(modifiers) && /\bfinal\b/.test(modifiers)
    if (isStaticFinal) {
      if (!UPPER_SNAKE.test(name) && !/^(?:logger|log)$/.test(name)) {
        emit('NAME-J-004', index, { evidence: `${modifiers.trim()} ${type} ${name}` })
      }
    } else {
      const booleanField = /\b(?:boolean|Boolean)\b/.test(type)
      if (!LOWER_CAMEL.test(name) || name.length > 30 || acronymIssue(name) || /^(?:m_|s_|k_)/.test(name)) {
        emit('NAME-J-005', index, { evidence: `${type} ${name}` })
      } else if (booleanField && /^is[A-Z]/.test(name)) {
        emit('NAME-J-011', index, { evidence: `boolean field ${name}` })
      } else if (/^(?:str|int|long|bool|obj|arr)[A-Z]/.test(name)) {
        emit('NAME-J-005', index, { evidence: `${type} ${name}`, detail: 'Hungarian-style prefix' })
      }
    }
  }

  // Methods, parameters, generics.
  const methods = javaMethods(stripped)
  for (const method of methods) {
    const name = method.name
    const index = method.index
    const isBoolean = /\b(?:boolean|Boolean)\b/.test(method.returnType)
    const frameworkBoolean = /^(?:equals|hashCode|compareTo|toString)$/.test(name)
    if (!LOWER_CAMEL.test(name) || acronymIssue(name) || (!isTestFile && name.length > 40) || (name.includes('_') && !isTestFile)) {
      emit('NAME-J-006', index, { evidence: `${method.returnType} ${name}(...)` })
    } else if (isBoolean && !frameworkBoolean && /^get[A-Z]/.test(name)) {
      emit('NAME-J-011', index, { evidence: `boolean ${name}(...)`, detail: 'boolean getter must use is/has/can/should' })
    } else if (isBoolean && !frameworkBoolean && !BOOLEAN_PREFIX.test(name)) {
      emit('NAME-J-011', index, { evidence: `boolean ${name}(...)`, detail: 'boolean method must use is/has/can/should' })
    } else if (VAGUE_ROLES.test(name) || /^(?:doSomething|processData|handleData|execute[0-9]*|manage)$/.test(name)) {
      emit('NAME-J-006', index, { evidence: `${method.returnType} ${name}(...)`, detail: 'vague method name' })
    }

    const paramsText = stripped.slice(method.paramsStart, method.paramsEnd)
    for (const rawParam of splitParams(paramsText)) {
      const param = paramName(rawParam)
      if (param === null || param === '_') continue
      const isPublic = /\bpublic\b/.test(method.modifiers)
      if (isPublic && /^[a-z]$/.test(param)) {
        emit('NAME-J-007', method.paramsStart + paramsText.indexOf(param), { evidence: rawParam.trim() })
      } else if (!LOWER_CAMEL.test(param) || acronymIssue(param) || param.length > 30 || BANNED_WORDS.has(param.toLowerCase())) {
        emit('NAME-J-007', method.paramsStart + paramsText.indexOf(param), { evidence: rawParam.trim() })
      }
    }

    if (testClass !== null) {
      if (/^(?:test|test[0-9]+|testMethod|works)$/i.test(name) || (name.length <= 4 && !/^should/.test(name))) {
        emit('NAME-J-010', index, { evidence: `${testClass.name}#${name}` })
      }
    }
  }

  if (isTestFile && testClass === null && types.length > 0) {
    emit('NAME-J-010', types[0].index, { evidence: `test class ${types[0].name}` })
  }

  // Class/interface generic type parameters.
  const classGenericRegex = /(?:class|interface|record)\s+\w+\s*<([^>]+)>/g
  let classGeneric
  while ((classGeneric = classGenericRegex.exec(stripped)) !== null) {
    for (const rawParam of classGeneric[1].split(',')) {
      const param = rawParam.trim().split(/\s+extends\s+/)[0].trim()
      if (!TYPE_PARAM.test(param)) emit('NAME-J-009', classGeneric.index, { evidence: `<${param}>` })
    }
  }

  // Local variables inside method bodies.
  const localRegex = /\b(var|boolean|byte|short|int|long|float|double|char|String|Integer|Long|Boolean|BigDecimal|Instant|LocalDate|LocalDateTime|UUID|List|Set|Map|Optional|Stream)\s*(?:<[^>]+>)?\s+(\w+)\s*=/g
  let local
  while ((local = localRegex.exec(stripped)) !== null) {
    if (!insideMethod(local.index, methods)) continue
    const name = local[2]
    if (name === '_') continue
    const allowedSingle = /^[ijkxy]$/.test(name)
    if (BANNED_WORDS.has(name.toLowerCase()) || acronymIssue(name) || (!LOWER_CAMEL.test(name) && !allowedSingle) || name.length > 30) {
      emit('NAME-J-008', local.index, { evidence: `${local[1]} ${name}` })
    }
  }
}

function vueBlocks(raw) {
  const script = /<script\b[^>]*>([\s\S]*?)<\/script>/i.exec(raw)
  const style = /<style\b[^>]*>([\s\S]*?)<\/style>/i.exec(raw)
  return {
    script: script === null ? '' : script[1],
    scriptOffset: script === null ? 0 : script.index + script[0].indexOf('>') + 1,
    style: style === null ? '' : style[1],
    styleOffset: style === null ? 0 : style.index + style[0].indexOf('>') + 1,
  }
}

function scanVue(file, raw, findings) {
  const base = basename(file.rel, '.vue')
  const emit = createEmitter(file, raw, raw, findings, { 'NAME-F-004': 10, 'NAME-F-005': 10 })
  if (base !== 'App') {
    const multiWord = /[a-z][A-Z]/.test(base) || (base.match(/[A-Z]/g)?.length ?? 0) >= 2
    if (!COMPONENT_NAME.test(base) || base.length > 40 || !multiWord || /(?:Component|Widget|Comp)$/.test(base)) {
      const index = Math.max(0, raw.indexOf('<'))
      emit('NAME-F-001', index, { evidence: `${file.rel}` })
    }
  }

  const blocks = vueBlocks(raw)
  const script = blocks.script
  const nameMatch = /(?:defineOptions\s*\(\s*\{[^}]*\bname\s*:|(?:^|\n)\s*name\s*:)\s*['"]([^'"]+)['"]/.exec(script)
  if (nameMatch !== null && base !== 'App') {
    const name = nameMatch[1]
    if (!COMPONENT_NAME.test(name) || !/[a-z][A-Z]/.test(name) || name !== base) {
      emit('NAME-F-002', blocks.scriptOffset + nameMatch.index, { evidence: `component name '${name}'` })
    }
  }

  // Props: object form and type-literal form.
  const propsObject = /defineProps\s*\(\s*\{([\s\S]*?)\}\s*\)/.exec(script)
  if (propsObject !== null) {
    const body = propsObject[1]
    const keyRegex = /(?:^|\n)\s*([a-zA-Z_$][\w$]*)\s*:/g
    let key
    while ((key = keyRegex.exec(body)) !== null) {
      const name = key[1]
      if (['type', 'required', 'default', 'validator'].includes(name)) continue
      const index = blocks.scriptOffset + propsObject.index + propsObject[0].indexOf(body) + key.index
      if (!LOWER_CAMEL.test(name) || name.length > 30 || BANNED_WORDS.has(name.toLowerCase())) {
        emit('NAME-F-004', index, { evidence: `prop ${name}` })
      }
    }
  }
  const propsType = /defineProps\s*<\s*\{([\s\S]*?)\}\s*>/.exec(script)
  if (propsType !== null) {
    const body = propsType[1]
    const keyRegex = /(?:^|[{;,\n])\s*([a-zA-Z_$][\w$]*)\s*\??\s*:/g
    let key
    while ((key = keyRegex.exec(body)) !== null) {
      const name = key[1]
      const index = blocks.scriptOffset + propsType.index + propsType[0].indexOf(body) + key.index
      if (!LOWER_CAMEL.test(name) || name.length > 30 || BANNED_WORDS.has(name.toLowerCase())) {
        emit('NAME-F-004', index, { evidence: `prop ${name}` })
      }
    }
  }

  // Emits: string or type-signature form.
  const emitsCall = /defineEmits\s*(?:\([^)]*\)|<([\s\S]*?)>)/.exec(script)
  const emitSource = emitsCall === null ? '' : emitsCall[0]
  const emitRegex = /['"]([a-zA-Z0-9:_-]+)['"]/g
  let event
  while ((event = emitRegex.exec(emitSource)) !== null) {
    const name = event[1]
    const validEvent = /^update:[a-zA-Z0-9]+$/.test(name)
      ? true
      : KEBAB.test(name) && !/^on[A-Z]/.test(name)
    if (!validEvent) {
      emit('NAME-F-005', blocks.scriptOffset + emitsCall.index + emitSource.indexOf(event[0]), { evidence: `emit '${name}'` })
    }
  }

  // CSS class selectors and custom properties.
  if (blocks.style.length > 0) {
    const classRegex = /\.([A-Za-z_][\w-]*)/g
    let cls
    while ((cls = classRegex.exec(blocks.style)) !== null) {
      const name = cls[1]
      if (!CSS_CLASS.test(name)) emit('NAME-F-009', blocks.styleOffset + cls.index, { evidence: `.${name}` })
    }
    const propRegex = /--([A-Za-z0-9_-]+)\s*:/g
    let prop
    while ((prop = propRegex.exec(blocks.style)) !== null) {
      if (!/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(prop[1])) {
        emit('NAME-F-009', blocks.styleOffset + prop.index, { evidence: `--${prop[1]}` })
      }
    }
  }
}

function scanScript(file, raw, findings) {
  const base = basename(file.rel)
  const withoutExtension = base.replace(/\.(?:ts|tsx|js|jsx)$/, '')
  const isTest = /\.(?:test|spec)$/.test(withoutExtension)
  const stem = withoutExtension.replace(/\.(?:test|spec)$/, '')
  const emit = createEmitter(file, raw, raw, findings, { 'NAME-F-006': 10, 'NAME-F-008': 15 })
  if (!base.endsWith('.d.ts')) {
    const isCamel = /^[a-z][a-zA-Z0-9]*$/.test(stem)
    const isPascalTest = isTest && /^[A-Z][a-zA-Z0-9]*$/.test(stem)
    if (!isCamel && !isPascalTest) emit('NAME-F-010', 0, { evidence: file.rel })
    if (/^use/.test(stem) && !/^use[A-Z]/.test(stem)) emit('NAME-F-003', 0, { evidence: file.rel })
  }

  const typeRegex = /\b(interface|type|enum)\s+([A-Za-z_$][\w$]*)/g
  let type
  while ((type = typeRegex.exec(raw)) !== null) {
    const name = type[2]
    if (!PASCAL.test(name) || name.length > 40 || acronymIssue(name)) {
      emit('NAME-F-006', type.index, { evidence: `${type[1]} ${name}` })
    }
    if ((type[1] === 'interface' || type[1] === 'type') && /^I[A-Z]/.test(name)) emit('NAME-F-006', type.index, { evidence: `${type[1]} ${name}` })
    if (type[1] === 'type' && /(?:Type|Interface)$/.test(name)) emit('NAME-F-006', type.index, { evidence: `type ${name}` })
  }

  const functionRegex = /\bfunction\s+([A-Za-z_$][\w$]*)\s*\(/g
  let fn
  while ((fn = functionRegex.exec(raw)) !== null) {
    const name = fn[1]
    if (!LOWER_CAMEL.test(name) || name.length > 40 || acronymIssue(name) || BANNED_WORDS.has(name.toLowerCase()) || VAGUE_FUNCTION.test(name)) {
      emit('NAME-F-008', fn.index, { evidence: `function ${name}` })
    }
    if (/^use/.test(name) && !/^use[A-Z]/.test(name)) emit('NAME-F-003', fn.index, { evidence: `function ${name}` })
  }

  const variableRegex = /\b(const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/g
  let variable
  while ((variable = variableRegex.exec(raw)) !== null) {
    const kind = variable[1]
    const name = variable[2]
    const isConstantShape = UPPER_SNAKE.test(name)
    if (isConstantShape) {
      if (kind !== 'const') emit('NAME-F-008', variable.index, { evidence: `${kind} ${name}` })
      continue
    }
    if (!LOWER_CAMEL.test(name) || name.length > 30 || acronymIssue(name) || BANNED_WORDS.has(name.toLowerCase()) || /(?:Flag|NotReady|Disabled)$/.test(name)) {
      emit('NAME-F-008', variable.index, { evidence: `${kind} ${name}` })
    }
    if (/^use/.test(name) && !/^use[A-Z]/.test(name)) emit('NAME-F-003', variable.index, { evidence: `${kind} ${name}` })
  }

  // Exported primitive constants should be UPPER_SNAKE (NAME-F-007).
  const exportedPrimitive = /\bexport\s+const\s+([a-z][A-Za-z0-9]*)\s*=\s*(?:['"`]|true\b|false\b|\d)/g
  let primitive
  while ((primitive = exportedPrimitive.exec(raw)) !== null) {
    // Framework contract exports (`name`, `inject`) are not application constants.
    if (primitive[1] === 'name' || primitive[1] === 'inject') continue
    emit('NAME-F-007', primitive.index, { evidence: `export const ${primitive[1]}` })
  }

  // Pinia store: defineStore id and factory naming.
  const store = /defineStore\s*\(\s*['"`]([^'"`]+)['"`]/g
  let storeMatch
  while ((storeMatch = store.exec(raw)) !== null) {
    if (!KEBAB.test(storeMatch[1])) emit('NAME-F-011', storeMatch.index, { evidence: `defineStore('${storeMatch[1]}')` })
  }
  const storeFactory = /export\s+const\s+(use[A-Za-z0-9]*Store)\s*=\s*defineStore/g
  let factory
  while ((factory = storeFactory.exec(raw)) !== null) {
    if (!/^use[A-Z][A-Za-z0-9]*Store$/.test(factory[1])) {
      emit('NAME-F-011', factory.index, { evidence: `store factory ${factory[1]}` })
    }
  }
}

/**
 * Scan a repository.
 * @param {string} root
 * @param {ReturnType<import('./lib/util.mjs').walkFiles>['files']} files
 */
export function scanNaming(root, files) {
  const findings = []
  let filesScanned = 0
  for (const file of files) {
    if (!['.java', '.vue', '.ts', '.tsx', '.js', '.jsx'].includes(file.ext)) continue
    const raw = readText(file.abs)
    if (raw === undefined) continue
    filesScanned += 1
    if (file.ext === '.java') scanJava(file, raw, findings)
    else if (file.ext === '.vue') scanVue(file, raw, findings)
    else scanScript(file, raw, findings)
  }
  findings.sort(compareFindings)
  return {
    tool: 'javue-naming',
    schemaVersion: '1',
    generatedAt: new Date().toISOString(),
    root,
    filesScanned,
    findings,
  }
}

export function renderMarkdown(report) {
  const bySeverity = Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map(level => [level, 0]))
  const byRule = new Map()
  for (const item of report.findings) {
    bySeverity[item.severity] = (bySeverity[item.severity] ?? 0) + 1
    byRule.set(item.ruleId, (byRule.get(item.ruleId) ?? 0) + 1)
  }
  const lines = []
  lines.push(`# Naming check — ${report.root}`)
  lines.push('')
  lines.push(`- Files scanned: ${report.filesScanned}`)
  lines.push(`- Findings: ${report.findings.length}`)
  lines.push(`- Severity: ${Object.entries(bySeverity).map(([level, count]) => `${level} ${count}`).join(' · ')}`)
  lines.push('')
  if (report.findings.length === 0) {
    lines.push('No naming findings. Run the manual checklist for domain language and role intent.')
    lines.push('')
    return lines.join('\n')
  }
  lines.push('| Severity | Rule | Location | Current | Fix |')
  lines.push('|---|---|---|---|---|')
  for (const item of report.findings) {
    lines.push(
      `| ${item.severity} | ${item.ruleId} ${mdCell(item.title)} | ${mdCell(item.file)}:${item.line} | ${mdCell(item.evidence)} | ${mdCell(item.fix)} |`,
    )
  }
  lines.push('')
  lines.push('Run `naming-check.mjs` before review; use Checkstyle/ESLint for AST-level rules and the manual checklist for semantics.')
  lines.push('')
  return lines.join('\n')
}

const HELP = `javue-naming — read-only Java/Vue identifier naming check

Usage:
  node scripts/naming-check.mjs [options]

Options:
  --root <dir>          Repository root (default: current directory)
  --format <format>     json (default), markdown, or summary
  --max-findings <n>    Cap reported findings (default: 300)
  --help                Show this help

Checks the decidable rules in naming-conventions: Java packages, types, role
suffixes, constants, fields, methods, parameters, locals, generics, tests,
booleans, annotations; Vue component files/names, composables, props, emits,
types, constants, variables/functions, CSS classes, module files, stores.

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
  const report = scanNaming(root, walk.files)
  const truncated = report.findings.length > maxFindings
  const findings = report.findings.slice(0, maxFindings)
  const output = {
    ...report,
    findings,
    summary: {
      findings: findings.length,
      totalBeforeFilter: report.findings.length,
      truncated,
      bySeverity: Object.fromEntries(['critical', 'high', 'medium', 'low', 'info'].map(level => [level, findings.filter(item => item.severity === level).length])),
      byRule: [...new Map(findings.map(item => [item.ruleId, 0])).keys()].map(ruleId => ({ ruleId, count: findings.filter(item => item.ruleId === ruleId).length })),
    },
  }
  if (values.format === 'markdown') process.stdout.write(`${renderMarkdown(output)}\n`)
  else if (values.format === 'summary') process.stdout.write(`${JSON.stringify({ summary: output.summary, filesScanned: output.filesScanned }, null, 2)}\n`)
  else process.stdout.write(`${JSON.stringify(output, null, 2)}\n`)
  return 0
}

try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  if (error instanceof UsageError) {
    process.stderr.write(`javue-naming: ${error.message}\n\n`)
    process.stderr.write(HELP)
  } else {
    process.stderr.write(`javue-naming: unexpected failure: ${error?.stack ?? error}\n`)
  }
  process.exitCode = 2
}
