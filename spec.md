# 墨记 InkNote · 需求规格说明书（spec.md）

> 版本：v1.0（2026-12-23）
> 方向：内容创作与媒体 · Markdown 个人笔记库
> 一句话定位：为喜欢写作的学生与个人创作者提供一个「写得爽、找得到、可分享、有 AI 助力」的轻量 Markdown 笔记库。

## 1. 背景与目标

### 1.1 目标用户与核心痛点

- **目标用户**：有持续记录习惯的大学生、考研/考公备考者、个人博客作者与自由创作者（1–3 人小团队协作场景亦可使用）。
- **典型场景**：上课记笔记、读书摘录、备考整理、写公众号/博客草稿。
- **现有做法的痛点**：
  1. 本地 Markdown 编辑器需要自己管文件与备份，换设备就找不到；
  2. 在线文档工具过重，Markdown 语法支持不完整，导出困难；
  3. 笔记多了以后检索困难，标签混乱，复盘成本高；
  4. 想快速得到摘要、提炼标签时，需要复制到另一个 AI 对话窗口，流程割裂。

### 1.2 产品目标

1. 浏览器打开即用，注册后即可写 Markdown，实时预览、自动保存到服务端数据库。
2. 支持标题/正文关键词搜索、标签筛选、置顶，多条笔记也能快速定位。
3. 支持一键生成只读分享链接、导出 `.md` 文件，方便把笔记发给同学或读者。
4. 提供 **AI 摘要与标签建议**（亮点功能），大模型不可用或超时时自动降级到本地启发式兜底，保证核心流程不中断。
5. 完整的工程化交付：自动化测试、GitHub Actions CI/CD、公网部署、健康检查、统一错误处理、日志与回滚说明。

## 2. 用户角色与权限

| 角色 | 能力 |
| --- | --- |
| 游客 | 注册、登录、访问公开分享链接 `GET /s/:shareId`、访问 404 页面 |
| 登录用户 | 对自己名下的笔记进行增删改查、搜索、标签筛选、置顶、分享/取消分享、导出、AI 摘要 |
| 其他用户 | 无法读取、修改、删除他人未公开笔记（接口统一返回 404，避免泄露存在性）；仅能访问他人主动公开的分享链接 |

## 3. 功能需求

### 3.1 核心功能

1. **账号与登录态**：邮箱注册、登录、退出、获取当前用户；密码使用 scrypt 加盐哈希；JWT 存放在 `HttpOnly` Cookie 中。
2. **笔记管理闭环**：新建、读取、编辑、删除；支持标题、Markdown 正文、标签（最多 8 个）、置顶；按「置顶优先 + 最近更新」排序；列表展示摘要与标签。
3. **检索与筛选**：关键词同时匹配标题与正文（大小写不敏感）；可按标签筛选；可与关键词组合。
4. **只读分享与导出**：用户可将笔记设为公开并生成唯一 `shareId`，游客通过 `/s/:shareId` 只读查看；可随时取消分享；登录用户可将笔记导出为 Markdown 文件。

### 3.2 亮点功能

5. **AI 智能摘要与标签建议**：调用 OpenAI 兼容的 Chat Completions 接口，为当前笔记生成 1–2 句摘要和 2–4 个标签建议。
   - 超时（默认 8 秒，`AI_TIMEOUT_MS` 可配）、未配置密钥、网络错误或返回格式非法时，**不报 5xx**，自动降级为本地启发式摘要（提取正文前 120 字 + 话题/标签词），并在响应中标注 `provider: "fallback"` 与 `fallbackReason`。
   - 返回结果写回笔记的 `ai_summary` 字段。

### 3.3 非功能需求

- 统一 JSON 错误响应 `{ "error": { "code", "message" } }`；未知接口返回 404，未知前端路由展示 404 页面；服务端异常统一返回 500 并由错误中间件记录日志。
- 关键输入服务端校验：邮箱格式、密码长度、标题长度、标签数量与长度、分享开关布尔值。
- 密钥全部通过环境变量注入，仓库只保留 `.env.example`；前端代码不包含任何密钥。
- 请求日志（方法、路径、状态码、耗时）输出到标准输出；`/health` 检查数据库连通性，供平台健康检查与监控拨测使用。
- 响应头设置基础安全头（通过 `helmet`），生产环境 Cookie 开启 `Secure`。

## 4. 数据模型

### 4.1 `users` 表

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | TEXT PK | 用户 ID（UUID） |
| `email` | TEXT UNIQUE NOT NULL | 登录邮箱（统一转小写存储） |
| `name` | TEXT NOT NULL | 昵称 |
| `password_hash` | TEXT NOT NULL | `salt:scryptHash` |
| `created_at` | TEXT NOT NULL | ISO 时间 |

### 4.2 `notes` 表

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `id` | TEXT PK | 笔记 ID（UUID） |
| `user_id` | TEXT NOT NULL FK→users.id | 归属用户，所有查询强制带 `user_id` 条件 |
| `title` | TEXT NOT NULL | 标题（1–120 字） |
| `content` | TEXT NOT NULL DEFAULT '' | Markdown 正文（≤ 100000 字） |
| `tags` | TEXT NOT NULL DEFAULT '[]' | JSON 数组字符串（≤ 8 个，每个 1–20 字） |
| `pinned` | INTEGER NOT NULL DEFAULT 0 | 是否置顶（0/1） |
| `is_public` | INTEGER NOT NULL DEFAULT 0 | 是否公开分享（0/1） |
| `share_id` | TEXT UNIQUE | 公开分享 ID（首次公开时生成） |
| `ai_summary` | TEXT | 最近一次 AI/兜底摘要 |
| `ai_summary_provider` | TEXT | `llm` 或 `fallback` |
| `created_at` | TEXT NOT NULL | ISO 时间 |
| `updated_at` | TEXT NOT NULL | ISO 时间 |

索引：`idx_notes_user_updated(user_id, updated_at DESC)`。

## 5. 接口契约

基础路径：`/api`。认证方式：`inknote_token` HttpOnly Cookie（JWT，7 天有效）。
错误响应统一格式：`{ "error": { "code": "STRING", "message": "中文提示" } }`。

| 方法 | 路径 | 鉴权 | 请求体 / 查询 | 成功响应 |
| --- | --- | --- | --- | --- |
| GET | `/health` | 否 | — | `200 { status:"ok", db:"ok", uptime, version }` |
| POST | `/api/auth/register` | 否 | `{ email, password, name }` | `201 { user }` + Set-Cookie |
| POST | `/api/auth/login` | 否 | `{ email, password }` | `200 { user }` + Set-Cookie |
| POST | `/api/auth/logout` | 否 | — | `204` + 清 Cookie |
| GET | `/api/auth/me` | 是 | — | `200 { user }` |
| GET | `/api/notes` | 是 | `?q=&tag=&pinned=1` | `200 { notes: Note[] }` |
| GET | `/api/notes/tags` | 是 | — | `200 { tags: [{ name, count }] }` |
| POST | `/api/notes` | 是 | `{ title, content?, tags? }` | `201 { note }` |
| GET | `/api/notes/:id` | 是 | — | `200 { note }` / `404` |
| PUT | `/api/notes/:id` | 是 | `{ title?, content?, tags?, pinned? }` | `200 { note }` / `404` |
| DELETE | `/api/notes/:id` | 是 | — | `204` / `404` |
| POST | `/api/notes/:id/share` | 是 | `{ public: boolean }` | `200 { note }`（含 `shareId`） |
| GET | `/api/notes/:id/export` | 是 | — | `200 text/markdown` 附件（文件名 `标题.md`） |
| POST | `/api/notes/:id/ai/summarize` | 是 | — | `200 { summary, suggestedTags, provider, fallbackReason? }` |
| GET | `/api/public/notes/:shareId` | 否 | — | `200 { note: { title, content, tags, authorName, updatedAt } }` / `404` |

`Note` 字段：`id, title, content, tags: string[], pinned: boolean, isPublic: boolean, shareId: string|null, aiSummary: string|null, aiSummaryProvider: string|null, createdAt, updatedAt`。

状态码约定：`400` 参数校验失败，`401` 未登录/密码错误，`404` 资源不存在或无权访问，`409` 邮箱已注册，`500` 服务器内部错误。

## 6. 验收标准

1. 未登录访问 `/api/notes` 返回 401；用户 B 读取/修改/删除用户 A 的笔记返回 404，且数据不被改动。
2. 注册→新建笔记→搜索/标签筛选→置顶→公开分享→游客访问 `/s/:shareId`→取消分享后游客访问 404，全流程可用。
3. 关闭分享或删除笔记后，原分享链接立即失效。
4. 未配置 `AI_API_KEY`、AI 请求超时或报错时，摘要接口仍返回 200，`provider` 为 `fallback` 且带有 `fallbackReason`。
5. `npm run lint`、`npm test`、`npm run build` 在本地与 GitHub Actions 中全部通过。
6. `/health` 在数据库可用时返回 `{"status":"ok","db":"ok",...}`；数据库不可用时返回 503。
7. 仓库不包含 `.env`、数据库文件、`node_modules`；`.env.example` 字段完整。
8. 首页页面对未知路由展示 404 页面；未知 `/api/*` 返回统一 JSON 404。

## 7. 可验证小任务清单

| 序号 | 小任务 | 验收标准 |
| --- | --- | --- |
| T1 | 初始化仓库、`.env.example`、`.gitignore`、数据库 schema 与连接封装 | `npm ci` 可装依赖；`createDb + initSchema` 可创建两张表；`.env.example` 完整 |
| T2 | 认证模块：注册/登录/退出/me、scrypt 哈希、JWT Cookie、校验 | `auth.test.ts` 覆盖注册 201、重复邮箱 409、错误密码 401、me 200/未登录 401 全部通过 |
| T3 | 笔记 CRUD 与标签/分页排序 | `notes.test.ts` 覆盖增删改查、校验失败 400、置顶排序通过 |
| T4 | 搜索、标签筛选与用户数据隔离 | 关键词/标签组合筛选正确；用户 B 访问 A 的笔记返回 404 |
| T5 | 只读分享链接、取消分享与 Markdown 导出 | 公开后游客可读；取消/删除后 404；导出响应头与内容正确 |
| T6 | AI 摘要与标签建议 + 超时/异常本地兜底 | 成功路径 `provider=llm`；无密钥、超时、异常路径 `provider=fallback` 且 200 |
| T7 | 统一错误处理、`/health` 与请求日志 | 未知 API 返回 JSON 404；异常返回 JSON 500；`/health` 正常 200、库故障 503 |
| T8 | 前端（Vite + React）：登录/注册、工作台、Markdown 预览、分享页、404 页 | 浏览器完成核心闭环，界面在 1440×900 与 390×844 下布局可用 |
| T9 | 种子数据与演示账号 | `npm run seed` 后可登录 `demo@inknote.dev / Demo@123456`，含 4 条示例笔记与 1 条公开笔记 |
| T10 | GitHub Actions CI/CD：lint → test → build → 主分支自动部署；失败阻断 | PR 流水线失败时合并被阻断；修复后通过；main 合并后自动触发部署步骤 |
| T11 | 无服务器部署配置与文档：`vercel.json`、`api/index.js`、Dockerfile、README、部署/回滚说明 | 按 README 可完成本地启动与 Vercel + Turso 无服务器部署；`/health` 与回滚步骤可执行 |
