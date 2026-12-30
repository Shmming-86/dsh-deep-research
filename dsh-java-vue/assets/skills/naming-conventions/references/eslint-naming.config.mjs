/**
 * ESLint flat-config example for the naming-conventions skill (ESLint 9+/10,
 * typescript-eslint 8.x, eslint-plugin-vue 10.x).
 *
 * Install the matching versions first:
 *   pnpm add -D eslint typescript-eslint eslint-plugin-vue vue-eslint-parser
 *
 * Copy the rules you need into the repository's eslint.config.mjs. This file is
 * a reference, not a dependency of the DSH plugin.
 *
 * Coverage:
 *   - variables/functions/params camelCase, types PascalCase, enum members PascalCase
 *   - no `I` prefix for interfaces, no `Type` suffix for aliases
 *   - exported primitive constants in UPPER_SNAKE_CASE
 *   - Vue component definition names PascalCase, multi-word; props camelCase;
 *     events kebab-case; template attributes hyphenated
 *
 * Boolean `is/has/can/should` enforcement uses the type-aware `types: ['boolean']`
 * selector; enable typed linting (parserOptions.project) or the selector will be
 * skipped by typescript-eslint.
 */
import tseslint from 'typescript-eslint'
import vue from 'eslint-plugin-vue'
import vueParser from 'vue-eslint-parser'

const baseNaming = [
  {
    selector: 'default',
    format: ['camelCase'],
    leadingUnderscore: 'forbid',
    trailingUnderscore: 'forbid',
  },
  {
    selector: 'variable',
    format: ['camelCase'],
  },
  {
    selector: 'function',
    format: ['camelCase'],
  },
  {
    selector: 'parameter',
    format: ['camelCase'],
    leadingUnderscore: 'allow',
  },
  {
    selector: 'typeLike',
    format: ['PascalCase'],
  },
  {
    selector: 'interface',
    format: ['PascalCase'],
    custom: { regex: '^I[A-Z]', match: false },
  },
  {
    selector: 'typeAlias',
    format: ['PascalCase'],
    custom: { regex: '(Type|Interface)$', match: false },
  },
  {
    selector: 'enum',
    format: ['PascalCase'],
  },
  {
    selector: 'enumMember',
    format: ['PascalCase'],
  },
  {
    selector: 'typeParameter',
    format: ['PascalCase'],
    custom: { regex: '^([A-Z][0-9]?|[A-Z][a-zA-Z0-9]*T)$', match: true },
  },
  {
    selector: 'variable',
    modifiers: ['exported', 'const'],
    types: ['boolean'],
    format: ['UPPER_CASE'],
  },
  {
    selector: 'variable',
    modifiers: ['exported', 'const'],
    types: ['number', 'string'],
    format: ['UPPER_CASE'],
  },
  {
    selector: 'variable',
    types: ['boolean'],
    format: ['camelCase'],
    prefix: ['is', 'has', 'can', 'should'],
  },
]

export default [
  ...vue.configs['flat/recommended'],
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { sourceType: 'module' },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/naming-convention': ['error', ...baseNaming],
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parser: vueParser,
      parserOptions: {
        parser: tseslint.parser,
        extraFileExtensions: ['.vue'],
        sourceType: 'module',
      },
    },
    plugins: { '@typescript-eslint': tseslint.plugin },
    rules: {
      '@typescript-eslint/naming-convention': ['error', ...baseNaming],
      'vue/multi-word-component-names': 'error',
      'vue/component-definition-name-casing': ['error', 'PascalCase'],
      'vue/component-name-in-template-casing': ['error', 'PascalCase', { registeredComponentsOnly: false }],
      'vue/prop-name-casing': ['error', 'camelCase'],
      'vue/attribute-hyphenation': ['error', 'always'],
      'vue/v-on-event-hyphenation': ['error', 'always'],
      'vue/custom-event-name-casing': ['error', 'kebab-case'],
      'vue/no-reserved-component-names': 'error',
    },
  },
]
