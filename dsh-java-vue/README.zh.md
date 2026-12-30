# @shmming/dsh-java-vue-skill

面向 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）的 **Java + Vue 全栈技能包**。
包含 11 个技能和 5 个只读、零依赖的确定性扫描器：

- **自动识别**当前 Java/Spring Boot + Vue 技术栈（版本、模块、DDD 成熟度、升级风险）；
- **审计存量代码**（规则化 finding + 语义审查），输出按优先级排序的报告；
- **按 DDD 渐进重构**：先写行为固化测试，再按纵向切片迁移，最后用构建/测试门禁验收；
- **审查 diff/PR**：跨端契约、正确性、安全、DDD 边界、测试，给出是否可合并的结论；
- **Git 规范**：每个验收通过的切片立即提交、Conventional Commits、小 PR、分支/发布/密钥卫生；
- **命名规范**：Java/Vue 包、类、方法、变量、组件、props/emits、CSS 等可判定硬规则；
- **模块与目录**：按限界上下文划分模块、依赖方向、公共/内部边界、循环依赖，以及按切片整改；
- 以及 Spring Boot 后端与 Vue 3 前端的实现级 playbook。

设计参考了高口碑开源 skill 的机制（superpowers 的流程顺序与验证纪律、Java/Vue 框架感知检查清单），
内容全部原创，不复制文本。见 [docs/REFERENCES.md](docs/REFERENCES.md)。

## 安装

```bash
# 本地绝对路径安装，然后重启 profile
dsh plugin --profile web add link:/data/code/dsh-plugin/dsh-java-vue
dsh --profile web
```

也可以在 Web UI 的插件页从本地目录安装。插件只依赖根组合提供的 `skills` 服务（官方 `web`、`headless`
组合都有），没有运行时 npm 依赖。

要求：**DSH `^0.4.0-rc.2`**（已在 0.4.0-rc.2 验证），Node `^22.19 || >=24`。
插件只使用 `ctx.skills.registerProvider`；DSH 0.4 升级指南审阅、API 面、重载方式与版本验证见
[docs/DSH-COMPAT.md](docs/DSH-COMPAT.md)。本地 link 的 bundle 修改文件后，调用 `plugin_manager`
的 `set_plugin`（`enabled: true`）即可重新组合；DSH 0.4 在已启用时也会 recompose。

## 技能一览

| 技能 | 用途 |
|---|---|
| `java-vue` | 路由：识别 → 审计 → 重构，或评审；给出默认流水线与红线 |
| `java-vue-stack` | 技术栈画像：构建、版本、模块、框架、DDD 成熟度、风险 |
| `java-vue-audit` | 存量代码审计：确定性 finding + 语义审查 + 优先级报告 |
| `java-vue-refactor` | DDD 优先重构：固化测试、切片、验证门禁、回滚 |
| `java-vue-review` | diff/PR 评审：阻塞项结论 + 跨端契约漂移检查 |
| `git-workflow` | 每个验收切片立即提交；Conventional Commits、分支、PR 大小、发布与密钥卫生 |
| `naming-conventions` | Java/Vue 标识符硬性命名规则：允许/禁止写法、Checkstyle/ESLint 配置与只读校验 |
| `module-structure` | 上下文优先的模块/目录布局、依赖/循环规则与整改 playbook |
| `java-backend` | Java 17/21 + Spring Boot 3 实现：handler、聚合、适配器、测试 |
| `vue-frontend` | Vue 3 + TypeScript 实现：领域模块、API 层、store、测试 |
| `ddd-architecture` | DDD 战略/战术：限界上下文、聚合、领域事件、迁移决策 |

技能按需加载：`SKILL.md` 控制在约 260 行内，细节放到 `references/`，避免一次性灌满上下文。

## 扫描器

两个 CLI 都只用 Node 标准库、只读，输出契约见 [docs/CONTRACTS.md](docs/CONTRACTS.md)。

```bash
# 技术栈画像
node scripts/stack-detect.mjs --root /path/to/repo --format json
node scripts/stack-detect.mjs --root /path/to/repo --format markdown

# 代码审计：44 条确定性规则（JV* / FE* / X*），支持严重级与类别过滤
node scripts/audit-scan.mjs --root /path/to/repo --format json
node scripts/audit-scan.mjs --root /path/to/repo --format markdown --severity high

# Git 卫生：未提交改动大小、密钥/构建产物、提交/分支/PR 大小、提交信息
node scripts/git-check.mjs --root /path/to/repo --base main --conventional

# 命名规范：按 naming-conventions 规则检查 Java/Vue 标识符
node scripts/naming-check.mjs --root /path/to/repo --format json

# 模块结构：包/上下文布局、边界、循环依赖、前端 domain
node scripts/module-check.mjs --root /path/to/repo --format json
```

| 扫描器 | 能力 |
|---|---|
| `stack-detect.mjs` | Maven/Gradle + Spring Boot/Java 版本，持久化/消息/安全/测试栈，Maven/Gradle 多模块与 pnpm/npm/yarn workspace，Vue 2/3 + 路由/状态/UI/HTTP/测试，包结构，DDD 成熟度与依赖方向违规，EOL/升级风险 |
| `git-check.mjs` | 未提交/分支/单次提交过大、暂存密钥或构建产物、缺少 `.gitignore`、分支落后、提交信息不规范、直接在 trunk 开发 |
| `naming-check.mjs` | 包/类型/角色后缀/常量/字段/方法/参数/局部变量/泛型/测试/布尔命名；Vue 组件/composable/props/emits/类型/常量/CSS/store 命名 |
| `module-check.mjs` | 分层/全局层包、上下文完整性、依赖方向、跨上下文内部访问、循环依赖、shared/common 堆放、包路径；前端全局层、跨域深导入、domain 循环 |
| `audit-scan.mjs` | Controller 直连 Repository、Controller 业务逻辑、上帝 Service、字段注入、Entity 出 HTTP 边界、吞异常、SQL 拼接、MyBatis `${}`、N+1、缺校验、CORS 通配、硬编码密钥、DDD 边界违规、Vue3 中使用 Options API、组件内直连 HTTP、`v-html`、`v-for` 缺 key、上帝 store 等 |

扫描器是确定性的"地板"，审计技能再补充正则看不见的内容：领域不变量、契约漂移、安全上下文、可测试性。

## DDD 默认架构

所有技能以 [docs/DDD-BASELINE.md](docs/DDD-BASELINE.md) 为目标布局：

- 后端：先按限界上下文分包，再 `interfaces → application → domain`，`infrastructure` 做适配器；
  `domain` 不 import 框架；
- 前端：`domains/<context>/{api,model,stores,components,views,routes.ts}`，组件与传输层之间必须有一层
  类型化 API（防腐层）；
- 迁移：行为保持的纵向切片，先写固化测试，加 ArchUnit（或等价）边界守卫，每片都有构建/测试证据，并在验收后立即提交一次 Git。
- 命名：ASCII 英文标识符、领域术语一致、角色后缀真实，一个仓库只保留一套约定（`naming-conventions`）。
- 模块：先上下文后分层、依赖方向可执行、无上下文循环、shared 只做汇聚；整改按切片进行（`module-structure`）。

若仓库已有自洽的变体（六边形、Clean、模块化单体），技能会映射到既有布局，而不是强推改名。

## 示例

> 审计这个仓库：`/data/code/dsh-plugin/dsh-java-vue/test/fixtures/legacy-mvc`

预期流程：`java-vue` → `java-vue-stack`（Boot 2.7/Java 8、Vue 3、DDD 未采用）→ `java-vue-audit`
（约 45 条 finding，按优先级排序）→ `java-vue-refactor`（切片计划，每片一次提交）。干净的
`test/fixtures/ddd-modular` 参考仓库审计结果为 0 条。完整演示见 [docs/DEMO.md](docs/DEMO.md)。

## 设计参考

- `obra/superpowers` — 流程顺序、red flags、完成前验证；
- `jeffallan/claude-skills` Java Architect — 框架感知的 Java 检查覆盖基准；
- `awesome-skills/code-review-skill` — 严重级 + file:line 绑定的评审结构；
- Spring Boot 3、Vue 3、Pinia、ArchUnit、RFC 7807 官方文档。

声明（未复制文本、无官方背书）见 [docs/REFERENCES.md](docs/REFERENCES.md)。

## 测试与验证

```bash
node --test test/*.test.mjs            # 单元 + 夹具扫描 + git/naming/module 检查 + 技能 lint
node scripts/stack-detect.mjs --root test/fixtures/legacy-mvc --format markdown
node scripts/audit-scan.mjs --root test/fixtures/ddd-modular --format json   # 0 findings
node scripts/git-check.mjs --root . --base main --conventional                # 提交卫生
```

## 目录结构

```
src/                 Cordis 插件：技能 provider（零依赖）
assets/skills/       11 个 SKILL.md + 按需加载的 references
scripts/             stack-detect.mjs、audit-scan.mjs、git-check.mjs、naming-check.mjs、module-check.mjs、共享库
test/                单元、夹具、技能 lint 测试
docs/                契约、DDD 基线、写作规范、参考、演示
locale/, icon.svg    bundle 展示资源
cordis.patch.yml     profile bundle patch（插入一个根行）
```

## 局限

- 识别是启发式的：由 BOM/parent 管理、扫描器无法解析的版本会显示为 `null`，技能要求先核实再迁移。
- 审计规则是静态的；运行时问题（真实查询数、生产配置、数据状态）需要报告中的 verify 步骤。
- 技能包面向 Java/Spring Boot 后端 + Vue 前端；其他 JVM 框架或 React 不在范围内。
- Git 规范是默认建议：仓库已有明确规范时以其为准；只有团队使用 Conventional Commits 时才加 `--conventional`。

## License

MIT。
