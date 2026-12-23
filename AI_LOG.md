# AI_LOG.md · 墨记 InkNote 的 Vibe Coding 记录

> 记录方式：每轮先写「我的提示词」，再记录「AI 输出与我的处理（采纳 / 修改 / 放弃及原因）」与「验证证据」。
> 使用的 AI 编程工具：OpenCode CLI（模型：DeepSeek V4.1 Flash，magpie / opencode-go / deepseek-v4.1-flash），以对话式增量修改代码。
> 全部提示词均在本地终端会话中完成，关键节点均形成 Git 提交（哈希见各轮「证据」），可对照仓库历史核验。

---

## 轮次 1：先写规格，明确边界

**我的提示词（摘要）**

> 先不要写代码。为「大学生与个人创作者」设计一个 Markdown 个人笔记库，产品名「墨记 InkNote」，方向是内容创作与媒体。必须覆盖：注册登录、笔记增删改查与 Markdown 预览、关键词搜索/标签筛选/置顶、只读分享链接与导出 `.md`；亮点功能是 AI 摘要与标签建议，并且大模型未配置/超时/报错时要有本地兜底。请产出 `spec.md`：目标用户与痛点、数据模型、接口契约、验收标准，并把实现拆成不少于 6 个可验证的小任务。技术栈我倾向 React + Express + SQLite 系，部署要容易上公网。

**AI 输出与我的处理**

- **采纳**：整体规格结构、`users` / `notes` 两张表、15 个接口的路径与状态码约定、11 个可验证任务（T1–T11）。
- **修改**：
  1. AI 最初列了「回收站 / 双向链接 / 多人协作」等 6 个功能，我判断超出实训周期，删减为 4 个核心功能 + 1 个亮点功能，保证每个都能形成闭环并可测试；
  2. 明确标签上限 8 个、每个 ≤ 20 字，避免前端标签输入无限增长；
  3. 要求兜底响应必须带 `provider` 与 `fallbackReason` 字段，便于测试断言与界面提示；
  4. 要求 `/health` 在数据库不可用时返回 503，而不是始终 200。
- **放弃**：AI 建议的「全文索引表 FTS5」方案——当前笔记数量级用应用层过滤足够，减少 SQLite 方言与部署差异风险。

**证据**：`spec.md`（提交 `017374c`）。

---

## 轮次 2：测试先行，再写服务端（**本轮出现 AI 翻车**）

**我的提示词（摘要）**

> 按 `spec.md` 实现服务端。请**先提交测试、再提交实现**：用 Vitest + Supertest 写单元测试和接口测试，至少覆盖认证、笔记 CRUD、排序/搜索/标签筛选、用户数据隔离、只读分享与取消、Markdown 导出、AI 摘要的成功/未配置/超时/异常四条路径、`/health` 与统一错误处理。实现用 Express 5 + `@libsql/client`，密码用 scrypt，JWT 放 HttpOnly Cookie；应用做成 `createApp` 工厂以便注入测试数据库和模拟 AI 提供方。

**AI 输出与我的处理**

- **采纳**：测试结构与实现代码，先提交测试（`fcd4c21`），再提交实现（`ba29177`）。
- **第一次运行测试结果：17 failed / 18 passed（35 条）**。逐条查看失败原因后处理如下：

| 失败现象（测试真实输出） | 根因分析 | 我的处理 | 对应提交 |
| --- | --- | --- | --- |
| `auth.test.ts` 中「注册成功…」和「正确密码登录…」在访问 `/me` 时 `expected 401 to be 200`；连带 `notes.test.ts` 大量 401 | **AI 翻车**：AI 首版把认证 Cookie 写死为 `secure: true`（见下方翻车证据 A），本地/测试环境走 HTTP，浏览器与 Supertest 都不会回传 `Secure` Cookie | **保留测试、修改实现**：`secure: config.nodeEnv === 'production'`，`clearCookie` 同步修正 | `42f25cd` |
| `fallbackSummary` 测试 `expected 127 to be less than or equal to 126` | AI 写的测试边界少算了标题前缀 `《长文测试》` 的 6 个字符与省略号 1 个字符（实现本身是 120 字截断，合理） | 修改测试断言为 `120 + 标题前缀长度 + 1` | `57cb440` |
| `fallbackTags` 期望包含「英语」但实际前 5 个是 学习/前端/考研/计划/阅读 | AI 的兜底标签按固定词典顺序扫描全文，标题里的「英语」被正文里的「计划/阅读」挤出前 5，摘要标签与标题主旨不符 | **修改实现**：先扫描标题主题词，再扫描正文 + 哈希标签 | `57cb440` |
| 标签统计接口返回 `复盘`、`前端` 顺序与测试期望相反 | 测试期望是我本机 `zh_CN` 环境下的 `localeCompare` 结果，AI 未考虑跨平台差异（这一隐患在轮次 5 的 CI 中再次真实爆发） | 先修正本地测试期望；随后在轮次 5 改为确定性的码点排序 | `b93a742` → `4f9cdc9` |

- 修复后 **4 个测试文件、35 条测试全部通过**；`npm run lint`、`npm run build` 通过。
- 另在 `tsc` 构建时发现 `input.content` 可能为 `undefined` 的类型错误，补默认值后解决（`ca20a31`）。

**翻车证据 A（AI 出错 → 被测试捕获 → 修正）**

- 错误代码（`server/src/routes/auth.ts`，提交 `ba29177`）：
  ```ts
  res.cookie(COOKIE_NAME, token, { httpOnly: true, sameSite: 'lax', secure: true, maxAge: ..., path: '/' });
  ```
- 测试捕获输出（节选，`npx vitest run tests/auth.test.ts`）：
  ```text
  FAIL  tests/auth.test.ts > 认证接口 /api/auth > 注册成功返回 201、用户信息与 HttpOnly Cookie，且不泄露密码哈希
  AssertionError: expected 401 to be 200 // Object.is equality
  ❯ tests/auth.test.ts:28:23
       27|     const me = await agent.get('/api/auth/me');
       28|     expect(me.status).toBe(200);
  ```
- 修正（提交 `42f25cd`）：
  ```diff
  - secure: true,
  + secure: config.nodeEnv === 'production',
  ```
- 结论：AI 默认把「生产安全配置」套用到所有环境，导致本地 HTTP 登录态丢失；先写的接口测试（`/me` 必须 200）第一时间拦住了它。这条测试也防止以后有人再把 `Secure` 写死。

---

## 轮次 3：前端与端到端验证

**我的提示词（摘要）**

> 在接口全部通过的基础上实现前端（React 19 + TypeScript + Vite + React Router）：登录/注册页、工作台（侧边栏搜索、标签筛选、笔记列表；右侧标题、编辑/分栏/预览、标签 chips、置顶、导出、删除、AI 摘要卡片、公开分享栏），以及游客可见的 `/s/:shareId` 只读页和 404 页。视觉希望是暖色纸张 + 宋体标题的写作工具感，桌面 1440×900 与手机 390×844 都要好用。Markdown 渲染必须防 XSS。

**AI 输出与我的处理**

- **采纳**：全部页面、`marked + DOMPurify` 渲染、`api.ts` 统一错误处理、响应式布局（≤860px 侧边栏改抽屉）。
- **修改**：
  1. AI 初版把默认视图设为「预览」，我改成默认「分栏」，写作时能同时看到 Markdown 与排版；
  2. 要求 AI 在 AI 摘要卡片上明确区分「大模型生成 / 本地兜底」并展示 `fallbackReason`，让降级对用户透明；
  3. 新增标签 chips 与「AI 建议标签一键采纳」，让亮点功能真正回到写作流里。
- **验证**：用 Playwright 驱动 Chrome 在真实构建产物上走完核心闭环：
  - 演示账号登录 → 9 条端到端断言全部通过：AI 摘要（未配置 Key 时正确显示「本地兜底」）、新建笔记、Markdown 预览含标题/代码块、公开分享、无痕上下文访问分享页、取消分享后分享 API 返回 404、搜索命中 1 条、删除笔记、刷新后数据仍在（4 条种子笔记）；390px 宽度下无横向溢出；
  - 验证过程中我的检查脚本曾误把 `/s/:shareId` 页面 HTTP 200 当作「取消分享后仍可访问」，实际该路径是 SPA 入口，应检查 `GET /api/public/notes/:shareId`（返回 404）与页面错误态（显示「无法访问这篇笔记」）——修正的是验证脚本，不是产品代码；
  - 截图保存在本地 `docs/screenshots/`（不随源码 zip 分发，报告中使用）。

**证据**：提交 `4f715d0`；本地截图 `01-login` / `02-workspace` / `03-ai-summary` / `04-editor` / `05-share-bar` / `06-public` / `07-notfound`。

---

## 轮次 4：CI/CD 流水线与部署方案

**我的提示词（摘要）**

> 写 `.github/workflows/ci.yml`：push 到 main 与 PR 时跑 lint、测试、构建并上传产物；main 分支 CI 通过后触发部署并轮询线上 `/health`。部署目标我打算用 Render，但 Render 免费实例没有持久磁盘，请给出能保证重启后数据仍在的方案和最简步骤，同时给出 Docker/VPS 备选方案与 README。

**AI 输出与我的处理**

- **采纳**：两段式流水线（`ci` → `deploy`）、`workflow_dispatch`、`RENDER_DEPLOY_HOOK_URL` 与 `APP_URL` 两个 Secret、部署后 30×10s 健康检查、`render.yaml` + `Dockerfile` + `docker-compose.yml`。
- **修正 AI 的方案 B（设计层面的翻车/纠偏）**：AI 最初给的 Render 方案直接把 SQLite 文件写在实例本地磁盘上。我指出免费实例重启/重新部署会清空文件系统，数据会丢，不符合「重启后数据仍在」。最终改为 **libSQL 远程库 Turso**：代码层用 `@libsql/client` 同时支持 `file:` 与 `libsql://`，本地零配置、线上免费持久化；并增加 `AUTO_SEED=true` 让首次启动自动写入演示账号与种子数据。该改动在部署阶段落地（`server/src/db.ts`、`server/src/seed.ts`、`render.yaml` 已就绪）。
- **改造测试可移植性**：在 `deploy` 阶段未配置 Secret 时输出 GitHub Notice 并跳过，避免 main 被误标红。

**证据**：提交 `22246fb`；工作流 `.github/workflows/ci.yml`；README「CI/CD 流水线」「部署上线」「故障恢复与回滚」章节。

---

## 轮次 5：真实 CI 失败与修复（**第二次翻车，被 CI 捕获**）

**我的提示词（摘要）**

> 代码已推到 GitHub。请观察 main 上第一次流水线运行结果；如果失败，读日志定位原因并修复，保留可复查的运行记录。修好后给 main 开启分支保护，要求 `Lint · Test · Build` 通过才能合并。

**AI 输出与我的处理**

- 首次 push（提交 `22246fb`）触发运行 **#1（run 51111754399）失败**：本机 35 条测试全过，但 Ubuntu runner 上 `标签统计返回当前用户各标签的笔记数量` 断言失败。日志节选：
  ```text
  AssertionError: expected [ { name: '学习', count: 3 }, …(2) ] to deeply equal [ { name: '学习', count: 3 }, …(2) ]
  - "name": "复盘"
  + "name": "前端"
  ❯ tests/notes.test.ts:134:27
  ```
- **根因**：同数量标签的次级排序使用 `String.prototype.localeCompare`，结果依赖运行环境的 ICU/locale（本机中文排序 vs GitHub Actions Ubuntu 默认排序不同）。这正是 AI 生成代码里典型的环境相关脆弱点。
- **修复（提交 `4f9cdc9`）**：改为与平台无关的码点比较：
  ```ts
  const tags = [...counts.values()].sort(
    (a, b) => b.count - a.count || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
  );
  ```
  同步把测试期望恢复为码点序（学习、前端、复盘），本地 `npm test` 35/35 通过。
- 重新推送后运行 **#2（run 51112040120）成功**：`Lint · Test · Build`（26s）与 `Deploy to Production`（3s）均为绿色；由于我尚未在 Render 创建服务并配置 `RENDER_DEPLOY_HOOK_URL`，部署步骤按设计输出 Notice「未配置 RENDER_DEPLOY_HOOK_URL，仅完成 CI 校验」并跳过，未伪造线上部署。
- 已通过 GitHub API 为 `main` 开启分支保护：`Require status checks to pass`，必过检查为 `Lint · Test · Build`（strict），禁止强推与删除分支——流水线失败时无法合并到 main，部署任务也因 `needs: ci` 不会执行，即「失败阻断发布」。
- **结论**：测试应在与 CI 相同的环境下可复现；涉及排序、时间、路径、编码的逻辑要显式指定规则，不能依赖本机默认行为。

**证据**：
- 失败运行：<https://github.com/pppp-hhhh/inknote/actions/runs/51111754399>（提交 `22246fb`）
- 修复提交：`4f9cdc9`
- 成功运行：<https://github.com/pppp-hhhh/inknote/actions/runs/51112040120>

---

## 轮次 6：部署配置与文档收尾

**我的提示词（摘要）**

> 补齐 README（在线地址、本地启动、环境变量、测试、CI/CD、Render+Turso 部署步骤、Docker 方案、回滚步骤）与 `.env.example`，确保仓库和源码压缩包里没有任何 `.env`、数据库文件或密钥；整理 `AI_LOG.md` 与实训报告。部署由我自己在 Render 上完成，请把需要我填写的占位位置标清楚。

**AI 输出与我的处理**

- **采纳**：README、`.env.example`、`.dockerignore`、`render.yaml` 与回滚步骤文档。
- **修改**：AI 曾建议把 `JWT_SECRET` 等写进 `docker-compose.yml` 的 `environment` 里方便启动，我改为统一走 `.env` + 平台环境变量（`env_file`），保证仓库里只有 `.env.example`。
- **待我本人完成（不伪造）**：在 Render 创建 Blueprint 服务、绑定 Turso、配置 `RENDER_DEPLOY_HOOK_URL` 与 `APP_URL`，然后把线上地址、首页与 `/health` 截图补进 README 和实训报告第 1.5 / 6.3 / 7 章。
- **验证**：`git status` 干净；`.env`、`data/*.db`、`node_modules`、`dist` 均被 `.gitignore` 忽略；`npm test` 35/35 通过；`npm run lint`、`npm run build` 通过。

---

## 迭代节奏回顾

1. 规格（`017374c`）→ 测试（`fcd4c21`）→ 实现（`ba29177`）→ 修复失败测试（`42f25cd`、`57cb440`、`b93a742`、`ca20a31`）→ 前端（`4f715d0`）→ CI 与部署配置（`22246fb`）→ CI 真实失败后修复（`4f9cdc9`）→ 文档与报告。
2. 每次提交只做一件事，提交信息使用 `feat:` / `fix:` / `test:` / `ci:` / `chore:` 前缀；两次真实失败（本地 17 个测试失败、GitHub Actions 首次运行失败）都保留了日志与修复提交，未修改或删除历史。
3. 我从 AI 协作里得到的最重要经验：**AI 写得快，但「环境假设」最容易出错**（`secure: true`、`localeCompare`、免费实例磁盘持久性）；把验收标准写成可执行测试并在真实 CI 环境跑一遍，是成本最低的纠错方式。

---

## 轮次 7：改用无服务器部署（Vercel Functions + Turso，真实上线）

**我的提示词（摘要）**

> 把部署方式从 Render 常驻 Web Service 改为**无服务器部署**：前端静态托管 + 无服务器函数处理 `/api/*` 与 `/health`，数据库继续用 libSQL 协议接 Turso 云端 SQLite，保证函数冷启动、重启与重新部署后数据仍在。请完成代码适配、CI/CD 部署步骤与文档更新，并实际部署上线、截取线上证据。

**AI 输出与我的处理**

- **采纳并落地**：
  1. 新增 `api/index.js` 作为 Vercel Serverless Function 入口：首次调用加载配置、建表、空库自动写入演示账号与种子数据，并缓存 Express 应用实例；未配置数据库时返回统一 JSON 500。
  2. 新增 `vercel.json`：`buildCommand: npm run build`、`outputDirectory: web/dist`、`functions` 指定 `api/index.js` 并包含 `server/dist/**`、重写 `/api/(.*)` 与 `/health` 到 `/api`、其余路径回退 `/index.html`；同时设置 `git.deploymentEnabled.main=false`，禁止 Vercel 绕过 CI 自动发布，生产发布只能由 CI 通过后的 Deploy Hook 触发。
  3. `/health` 与 `/api/health` 返回数据库探活结果并附带部署 `commit`（来自 `VERCEL_GIT_COMMIT_SHA`）；CI 部署后轮询 `/health`，只有 `commit` 与本次提交一致才判定部署成功，避免旧版本健康导致的误判。
  4. 环境变量兼容 Vercel Marketplace Turso 集成自动注入的 `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`。
  5. 新增 `scripts/smoke-serverless.mjs` 与 `npm run test:serverless`，直接加载 `api/index.js` 发起真实 HTTP 请求验证 10 项核心行为，并接入 GitHub Actions 的 CI 阶段。
  6. 实际部署记录：通过 Vercel CLI 登录并创建项目 `inknote`（团队 `phs-projects-74eb0c0b`）；在 Vercel Marketplace 安装 Turso Cloud 集成（数据库 `inknote-turso`）自动注入数据库凭据；添加 `JWT_SECRET` 环境变量；首次 `vercel --prod` 部署后修复了两处问题：① `vercel.json` 中显式 `runtime: "nodejs22.x"` 被平台拒绝（报错 `Function Runtimes must have a valid version`），移除后由项目 Node 版本自动匹配；② `api/[...path].js` 未被路由到函数，改为 `api/index.js` + 显式重写规则后正常。随后配置 Vercel Deploy Hook 并写入 GitHub Secret `VERCEL_DEPLOY_HOOK_URL`、`APP_URL`，main 分支 CI 通过后自动触发生产部署且健康检查按 commit 校验通过。
- **线上验证结果**：
  - 线上地址：<https://inknote-chi.vercel.app>；Git 仓库：<https://github.com/pppp-hhhh/inknote>
  - `GET /health` → `{"status":"ok","db":"ok","uptime":...,"version":"1.0.0","commit":"..."}`；
  - 演示账号 `demo@inknote.dev / Demo@123456` 可登录并读取 4 条种子笔记；登录响应 Cookie 包含 `HttpOnly; Secure; SameSite=Lax`；
  - 线上完成新建笔记 → 搜索命中 → AI 摘要（未配置 `AI_API_KEY`，返回 `provider: "fallback"`）→ 公开分享 → 游客读取 → 导出 `.md` → 删除后分享接口 404，数据持久化在 Turso；
  - 真实 CI/CD 记录：CI 全部步骤通过后 Deploy Job 依次执行「触发 Vercel 生产部署（Deploy Hook）」与「部署后健康检查（/health 且版本一致）」，两个 Job 均为绿色。
- **待改进**：`AI_API_KEY` 尚未配置（线上摘要走本地兜底，属设计内行为）；后续可补充 UptimeRobot 外部拨测与一次线上 Rollback 演练记录。

**证据**：提交 `17d6bb1`（Vercel 无服务器适配与冒烟测试）、`2d0e7d4`（兼容 Marketplace Turso 环境变量）、`931d0b7`（/health commit 与 Deploy Hook 校验）；GitHub Actions 运行记录与线上截图见 README / 实训报告。
