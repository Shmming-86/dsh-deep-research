# 验证报告 — `@shmming/dsh-deep-research`（DSH 0.4.0-rc.2）

本报告汇总对插件 `@shmming/dsh-deep-research`（本目录）针对 **DSH 0.4.0-rc.2** 的验证。
所有自动化验证**不消耗模型 API 配额**、不访问网络、不修改 `~/.dsh`（真实 profile 只读；live
重载验证见 §3.2 的说明）；profile 级验证使用工作区内的 scratch `DSH_HOME`。

- 验证对象：`src/index.js` 891 行，sha256
  `4f2f7241dc439dd92a3ec3f7d25cacb4405d512bc1c85fa7d8f11d6ffa9f347d`
- 包身份：`@shmming/dsh-deep-research@0.3.0`，author `shmming`，
  repository `https://github.com/Shmming-86/dsh-deep-research`
- 兼容声明：`engines.dsh: "^0.4.0-rc.2"`，`engines.node: "^24.22.3 || >=26.13.1"`，
  peer 依赖 `@deepseek-ai/cordis ~4.3.0`、`@deepseek-ai/dsh-tools`/`dsh-subagent`
  `>=0.4.0-rc.2 <0.5.0`、`@deepseek-ai/schemastery ^3.21.0`
- 运行时：`dsh 0.4.0-rc.2`（`$DSH_INSTALL_DIR=/root/.npm/_npx/b86ed90107c62dab/node_modules/@deepseek-ai/dsh`），
  Node `v26.15.1`；已安装 peer：`dsh-tools`/`dsh-subagent` 0.4.0-rc.2、`schemastery` 3.21.0、`cordis` 4.3.0。
  旧安装 `/usr/lib/node_modules/@deepseek-ai/dsh`（0.2.1-rc.3）仍存在，但验证脚本检测并**拒绝**使用它。
- 结论：**通过** — 单元/契约测试 **34/34**；真实 DSH profile 验证 **9/9**；真实
  `dsh plugin add link:` 安装在 0.4 上通过并启动；运行中的 Web GUI 已热重载并注入
  `deep_research` 工具（同时可见同工作区 `dsh-java-vue` 的 11 个技能）；独立迁移审计
  **69 项 → OK 56 / RISK 13 / BUG 0**。

## 0. 证据层级

| 层级 | 证明了什么 | 命令 | 结果 |
|---|---|---|---|
| L1 单元/契约 | 0.4 扁平 subagent spec、JSON-in-text 提取与 schema 校验、预算/取消/错误隔离、配置校验（真实 0.4 `defineTool` + `validateJsonSchemaValue` + 脚本化 async seam） | `node --test test/` | **34/34 PASS**，多次运行一致（~300 ms） |
| L2 真实 profile 组合 | 清单/`dsh.bundle.patch`/行插入/兼容性准入/模块 import/Config schema 投影/`dsh web` 启动/apply 与注册/显示元数据/发布面 | `node scripts/verify-profile.mjs` | **9/9 PASS**（连续两轮） |
| L3 真实安装与运行 | `dsh plugin add link:` 在 0.4 上成功；pnpm 安装副本启动；当前 Web GUI 重新组合后 `deep_research` 工具与技能目录生效 | 见 §3 | **PASS** |
| L4 独立迁移审计 | 0.2.1-rc.3 → 0.4.0-rc.2 的升级指南覆盖、API 映射、逐行审查、残留风险 | [COMPAT-0.4.md](COMPAT-0.4.md) | OK 56 / RISK 13 / BUG 0（无开放 BUG） |

## 1. L1 — 单元/契约测试（34/34）

```bash
cd /data/code/dsh-plugin
npm test                         # = node --test test/；exit 0, tests 34, pass 34, fail 0（~300ms）
node --test --test-reporter=spec test/   # 逐项名称与耗时
```

测试编译/校验**运行中安装**的 0.4 包（`DSH_INSTALL_ROOT` > `DSH_INSTALL_DIR` > PATH 上的 `dsh`
解析出的 0.4 安装 > 旧 `/usr/lib` 兜底），子代理由 **async** 的 0.4 形状假 seam 提供
（扁平 spec；返回 `{ childId, name, messageId?, result, dispose }`；`result = { output, stopReason, diagnostic? }`）。
覆盖：

- 注册与导出；`defineTool` 编译参数/输出 schema；`validateJsonSchemaValue` 校验；render 投影
- 扁平激活 spec：**不含** `request` / `outputSchema`；`prompt`/`parent`/`signal`/`agentOptions` 顶层；
  `agentOptions.model` 透传与 reviewer 回退
- JSON-in-text 提取：裸对象、pretty、` ```json ` 围栏、无语言围栏、正文包裹、围栏嵌在正文、
  字符串/转义引号中的花括号（诱饵花括号）；**严格根规则**：整条回复是 JSON 时根必须是对象
  （顶层数组/`null`/字符串/数字/布尔一律拒绝，`[{"confirmed":...}]` 不再被内部对象“救回”）
- schema 非法（researcher 缺 `source` → 该问题失败且隔离；planner 缺 `coverage_gaps` → 调用拒绝并带原因）；
  planner 返回零问题
- 非 `completed` 停止原因（`max-tokens` / `refusal`）即使文本是合法 JSON 也判失败/拒绝
- 提示词要求单个 JSON 对象与 schema 字段；无 structured-output 工具指令
- 显式 `questions` 路径、自适应 gap 闭环、规划 + 盲区侦察、`maxParallel` 高水位、
  `maxTotalAgents` 预算/`skipped`、两条取消路径（运行中、发布中）、错误隔离、参数/配置校验
- 辅助：`link-deps` 解析优先级/幂等/缺失时报出所有候选；假 seam 的旧字段守卫

## 2. L2 — 真实 DSH profile 验证（9/9 PASS）

```bash
npm run verify:profile   # = node scripts/verify-profile.mjs；exit 0
# 报告：_verify/profile-report.md / .json
```

脚本从 `DSH_BIN`/PATH 解析 `dsh`、从 `DSH_INSTALL_DIR` 解析安装目录，拒绝旧 0.2.x 安装；
使用一次性 `_verify/home`（工作区内部）。9 项检查：

| # | 检查 | 结果 | 关键证据 |
|---|---|---|---|
| 1 | 前置条件（运行时/安装/reader 版本一致；清单/patch 行/导出） | PASS | dsh 0.4.0-rc.2；`@shmming/dsh-deep-research@0.3.0`；`inject=[tools,subagents]`；`engines.dsh="^0.4.0-rc.2"`；旧 `/usr/lib`（0.2.1-rc.3）被识别且未使用 |
| 2 | 从官方 web 模板初始化 scratch profile | PASS | `_verify/home/profiles/dr`（bundles = dsh-base + dsh-web-app） |
| 3 | 安装（symlink + bundle manifest，无 pnpm/网络） | PASS | profile `node_modules/@shmming/dsh-deep-research -> <repo>`；bundles 追加；`link:` 依赖登记 |
| 4 | `--dump-config` 组合与兼容性准入 | PASS | 根级**恰好一行** `id: dsh-deep-research`（未 disabled、无准入拒绝诊断）；DSH 0.4 基础行 `tool-web`、`subagent`、`subagent-spawn-in-process`、`skill`、`tool-skill`、`tools`、`tool-registry-native` 仍在；`workflow-*` 行已不存在（DSH 0.3 移除）；根行 240 vs 初始化 239。负向探针：把副本改为 `engines.dsh ^0.5.0` 时 loader 打印 `skipping profile bundle ... incompatible with dsh 0.4.0-rc.2` 且无该行 |
| 5 | `--dump-config-schema` 真实 import 并投影 Config | PASS | entry `/239 status=schema`、`configRef=#/$defs/config124`；7 个 Config 字段；默认值 `spawn/4/32`。说明：0.4.0-rc.2 的 schema dump 在**未改动 web 模板**上本就 exit 1（11 条上游诊断，含 `/233–/238` 的 6 条 `unrecognized Loader tree carrier`）；本插件运行与基线诊断逐字节一致，无插件归因错误 |
| 6a | `dsh web` 启动冒烟 | PASS | 监听 3098（~1.2s）；401 auth fence → `?token=` 303 → 认证后 `/` 200（50313 B）；无任何 loader/准入诊断指向本插件；SIGTERM 退出 0 |
| 6b | 激活对照（故意非法配置） | PASS | `--patch` 注入 `maxParallel: 0`：`dsh: warning: 1 entry did not activate` + `dsh-deep-research (@shmming/dsh-deep-research): Error: dsh-deep-research: maxParallel must be a positive integer` + `src/index.js` 栈 → 证明模块被 import 且 apply 在真实 boot 执行 |
| 6c | 真实 boot 下的 apply/注册（插桩副本） | PASS | 见 §2.1 trace：0.4 `dsh-tools` 的 `defineTool` 编译通过，`ctx.tools.get('deep_research')` 解析出参数 `[topic,purpose,questions,depth,synthesize,review]`（required `[topic]`）、输出 `[ok,report,review,rounds,subquestions,completed,failed,skipped]`（required `[ok,report]`）、`execute`/`output.render` 为函数；交付物 sha 前后一致 |
| 7 | 插件显示元数据 + 发布面 | PASS | 官方 `readPluginMeta`（安装派生的 `dsh-app-boot@0.4.0-rc.2`）：title `{en:"Deep Research", zh:"深度研究"}`、en/zh description 与 `locale/*.json` 一致、icon data URL 解码为 758 字节 `assets/icon.svg`；4/4 资源解析且在包根内；`npm pack` 发布面 **15 文件**（必需 11/11 + 4 docs：`COMPAT-0.4.md`、`COMPAT.md`、`CONTRACT.md`、`VERIFICATION.md`；无 `node_modules/_verify/_ref/test/scripts/dsh-java-vue/...`）；`dsh.manifestVersion=1`；`engines.dsh` 接受 0.4.0-rc.2；`engines.node` 接受 v26.15.1；patch 行名 = 包名 |

### 2.1 真实 boot 的 apply/注册 trace（一次性插桩副本，非交付物）

`_verify/instrumented-trace.jsonl`（0.4 运行）：

```json
{"event":"apply","tools":"object","subagents":"object","config":{"childProvider":"spawn","maxParallel":4,"maxTotalAgents":32}}
{"event":"registered","tool":"deep_research","hasOutputSchema":true,"definition":{"parametersType":"object","parameterProperties":["topic","purpose","questions","depth","synthesize","review"],"parameterRequired":["topic"],"outputProperties":["ok","report","review","rounds","subquestions","completed","failed","skipped"],"outputRequired":["ok","report"]}}
```

即：loader 导入 ESM 模块 → `inject: ['tools','subagents']` 在真实 0.4 web 组合根部满足 →
schemastery Config 默认值生效 → `ctx.tools.register(defineTool(...))` 执行 → 工具可解析且
schema 在 0.4 `dsh-tools` 下编译通过。`_verify/instrumented` 为一次性副本（gitignore）；交付物
`src/index.js` 在插桩前后 sha256 均为 `4f2f7241…`。

## 3. L3 — 真实安装、启动与运行中 GUI 重载

### 3.1 `dsh plugin add link:` 在 DSH 0.4 上

```bash
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --from-default-profile web --dump-config
DSH_HOME=$PWD/_verify/install040 dsh plugin --profile drx add link:$PWD
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --dump-config | grep -A1 'id: dsh-deep-research'
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --port 3218 --no-open
```

- pnpm 12.6.0 安装成功（exit 0）；profile 记录 `@shmming/dsh-deep-research: link:<repo>`，
  `dsh.profile.bundles` 自动追加；`--dump-config` 出现 `- id: dsh-deep-research /
  name: '@shmming/dsh-deep-research'`；启动后 HTTP 401（正常 auth fence），stdout/stderr 无任何
  插件相关诊断，`node_modules/@shmming/dsh-deep-research` 解析到本工作区。
- 该操作经过 DSH 0.4 的 `engines.dsh` 兼容性检查与 bundle patch 校验（对比 §2 的负向准入探针）。

### 3.2 运行中的 Web GUI 热重载（live）

升级前，`/root/.dsh/logs/plugin-manager-restart.log` 记录了启动时跳过本插件与 `dsh-java-vue-skill`
（旧 `engines.dsh >=0.2.1-rc.2 <0.3.0` 不兼容 0.4.0-rc.2）。两个插件升级后，向
`/root/.dsh/profiles/web/cordis.patch.yml` 追加一行 YAML 注释触发 HMR 重新组合（内容值未变；
该文件在工作区外，经审批写入）。重载结果（运行时注入到当前会话）：

- **`deep_research` 工具 schema 被注入本会话工具列表**（`Updated Tool Schemas`），描述/参数与
  `src/index.js` 一致 → 插件 0.3.0 已被运行中的 GUI 加载并注册；
- **技能目录更新**：`java-vue`、`java-vue-stack`、`java-vue-audit`、`java-vue-refactor`、
  `java-vue-review`、`git-workflow`、`naming-conventions`、`module-structure`、`java-backend`、
  `vue-frontend`、`ddd-architecture` 共 11 个技能出现在 `<available_skills>` → 同工作区
  `dsh-java-vue`（0.5.0）同时生效。
- GUI 在重载后仍正常响应（401 auth fence）。

> 该步骤会改动用户的 profile patch 一行注释（已保留，可安全删除）；不属于离线验证脚本的一部分。

## 4. L4 — 独立迁移审计（COMPAT-0.4.md）

[COMPAT-0.4.md](COMPAT-0.4.md)（304 行）由独立审计代理完成，针对 `src/index.js`
sha256 `4f2f7241…`（891 行）：

- **升级路径**：0.2.1-rc.3 → 0.4.0-rc.2 共 254 条升级指南项；**37 条全文读取**、217 条仅索引摘要、
  1 条属目标版本之后（`v0.4.0-rc.2/new-text-file-permissions`）；无任何影响本插件所用表面的指南被遗漏。
- **§2 API 映射** 22 行 → OK 20 / RISK 2 / BUG 0；**§3 逐行审查** 47 行 → OK 36 / RISK 11 / BUG 0；
  **合计 OK 56 / RISK 13 / BUG 0**（无开放 BUG）。
- 关键结论：`startActivation` 扁平 spec 与 0.4 `SubagentActivationSpec` 完全匹配；从不发送
  `request`/`outputSchema`/`structured`；结果按 `output` 文本 + `stopReason` + `diagnostic` 处理；
  角色 JSON 由 `extractJsonObject`/严格根规则解析并由真实 `validateJsonSchemaValue` 校验；两个 schema
  均通过 `assertObjectJsonSchema`；`defineTool` 编译不变 DSL；`engines.dsh ^0.4.0-rc.2` 接受
  0.4.0-rc.2/rc.3/0.4.0/0.4.1/0.4.1-alpha.1，拒绝 0.5.0/0.3/0.2；`engines.node` 与 DSH 0.4 匹配。
- 主要残留 RISK（详见文档，均为低风险/已记录）：首个可解析对象优先（多对象回复中若第一个对象
  schema 不合法会失败，不会尝试后续对象）；严格 `additionalProperties:false` 而提示词未要求“不要额外字段”；
  未传 `maxDepth`（根注册工具对子代理可见，存在嵌套调用可能）；`maxParallel` 未与
  `maxActiveSubagents`(8) 联动、启动失败（容量/无效模型）会中止整次调用；提示词点名
  `web_search`/`web_fetch` 而非 PTC/chat preset 的工具形态；对花括号密集文本的提取复杂度。
- 审计期间 Lead 修复的一处问题：**顶层数组根被内部对象“救回”**（`[{"confirmed":...}]` 曾被接受）；
  已实现严格整条回复根规则并由测试锁定。审计另指出 `cordis.patch.yml` 旧注释（workflowEngine 在
  0.4 已移除）→ 已更正注释（不影响代码 sha）。

## 5. 本轮迁移/优化改动（相对 0.2.x）

| 项 | 旧（0.2.1-rc.3） | 新（0.4.0-rc.2） | 证据 |
|---|---|---|---|
| 子代理调用 | `startActivation({ request: { prompt, parent, outputSchema } })` | 扁平 `{ provider, label, delivery, signal, prompt, parent, agentOptions? }` | `dsh-subagent` 0.4 README/types；升级指南 `v0.3.0-rc.4/subagent-results` |
| 结构化结果 | subagent `outputSchema` → `result.structured` | 提示词要求在最终文本返回单个 JSON 对象；本地提取 + `validateJsonSchemaValue` 校验；严格对象根 | `src/index.js` `parseStructuredOutput` 等；`@deepseek-ai/dsh-tools` 导出 |
| 停止原因 | 仅区分 `completed` | `completed` 才按成功；`error`/`aborted`/`max-tokens`/`refusal` 失败并写明原因 | 0.4 `SubagentStopReason` |
| 兼容声明 | `engines.dsh >=0.2.1-rc.2 <0.3.0`；node `^22.19 \|\| >=24`；peers 0.2.x | `engines.dsh ^0.4.0-rc.2`；node `^24.22.3 \|\| >=26.13.1`；peers 0.4.x | DSH 0.4 包清单 + 升级指南 |
| 测试/校验 | 20 单测 / 8 profile 检查 / 9 项 DSH 0.2 硬编码 | 34 单测 / 9 profile 检查 / 运行时解析 `DSH_BIN`+`DSH_INSTALL_DIR` | `test/`、`scripts/verify-profile.mjs` |
| 文档 | 0.2.x 审计 | 新增 `docs/COMPAT-0.4.md`、更新 CONTRACT/README/VERIFICATION/CHANGELOG（0.3.0）、`COMPAT.md` 标注历史范围 | 本仓库 |

历史修复（0.2.x 轮次，仍保留在代码与测试中）：BUG-1 `startActivation` 未 `await`（致命）、
BUG-2 `questions` 双重包装、RISK-05 disposal 加固、许可证 BUG-P1（上游 MIT 声明逐字保留）。
本轮新增修复：严格 JSON 根规则（见 §4）、`cordis.patch.yml` 过时注释、测试 helper 的 PATH 解析兜底。

## 6. 未覆盖项（明确声明）

- **未做真实模型端到端调用**（0 API 配额消耗）：真实子代理的 JSON 合规率、`deep_research` 完整
  研究流程的模型侧行为未验证；工具注册、schema 编译、编排逻辑、JSON 提取/校验、取消/预算均通过
  真实 0.4 `defineTool`/`validateJsonSchemaValue` + 假 async seam + 真实 profile boot 验证。
- 未验证 DSH `0.4.1-alpha.1` 及更高版本（`engines.dsh ^0.4.0-rc.2` 在 semver 上接受 0.4.1/0.4.1-alpha.1，
  但仅针对 0.4.0-rc.2 运行）；0.2.x 不再受 0.3.0 支持。
- 未在真实 PTC / chat preset 下实测子代理的工具形态（提示词仍点名 `web_search`/`web_fetch`）；
  未验证其它 profile（tui/sdk）及 Node 24。
- 未执行 npm publish、市场索引上架、tarball 安装；仅 `npm pack --dry-run`（15 文件）与
  `dsh plugin add link:` 本地安装。
- 同工作区的 `dsh-java-vue/`（v0.5.0，11 技能，65 项自测）由其独立会话迁移；本轮仅从运行中
  技能目录确认其 11 个技能已加载，未在此重复审计其内容。

## 7. 复现命令

```bash
cd <repo>          # 本次验证时为 /data/code/dsh-plugin

# L1 单元/契约（离线、无模型调用）
npm test

# L2 真实 DSH 0.4 profile（scratch DSH_HOME、无网络/凭据）
npm run verify:profile
cat _verify/profile-report.md

# L3 真实安装（scratch profile）与启动
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --from-default-profile web --dump-config
DSH_HOME=$PWD/_verify/install040 dsh plugin --profile drx add link:$PWD
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --dump-config | grep -A1 'id: dsh-deep-research'
DSH_HOME=$PWD/_verify/install040 dsh --profile drx --port 3218 --no-open

# L4 审计
sed -n '1,80p' docs/COMPAT-0.4.md
```
