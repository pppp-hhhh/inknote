# 墨记 InkNote

> 为喜欢写作的学生与个人创作者打造的 Markdown 个人笔记库：实时预览、标签检索、AI 摘要（带超时兜底）、只读分享与 Markdown 导出。
>
> Vibe Coding 大模型驱动开发【微】· 综合实训项目（方向：内容创作与媒体）· **Vercel Serverless Functions + Turso 无服务器部署**

## 链接

- **线上地址**：<https://inknote-chi.vercel.app>
- **Git 仓库地址**：<https://github.com/pppp-hhhh/inknote>
- **演示账号**：`demo@inknote.dev` / `Demo@123456`
- **健康检查**：<https://inknote-chi.vercel.app/health>（同时支持 `/api/health`）
- **公开分享示例**：<https://inknote-chi.vercel.app/s/demo-welcome-guide>
- **文档**：[spec.md](./spec.md)（需求规格） · [AI_LOG.md](./AI_LOG.md)（提示词与迭代记录）

## 功能特性

| 类型 | 功能 | 说明 |
| --- | --- | --- |
| 核心 | 账号与登录态 | 邮箱注册/登录/退出，scrypt 加盐哈希，JWT 存于 HttpOnly Cookie（生产环境自动 `Secure`） |
| 核心 | Markdown 笔记 CRUD | 新建、读取、编辑、删除；编辑 / 分栏 / 预览三种模式；`Ctrl/Cmd + S` 保存 |
| 核心 | 检索与整理 | 标题/正文关键词搜索、标签筛选与统计、置顶、按最近更新排序 |
| 核心 | 只读分享与导出 | 一键生成 `/s/:shareId` 公开只读链接，可随时取消；导出 `.md` 文件 |
| 亮点 | AI 摘要与标签建议 | 调用 OpenAI 兼容大模型；**未配置 / 超时 / 报错时自动降级本地启发式摘要**，结果写回笔记 |
| 权限 | 用户数据隔离 | 所有笔记查询强制带 `user_id`；访问他人笔记统一返回 404；公开分享页仅暴露标题、正文、标签、作者名 |

界面预览（`docs/screenshots/` 中的本地运行截图）：

![墨记 InkNote 工作台](./docs/screenshots/workspace.png)

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 前端 | React 19 + TypeScript + Vite 6 + React Router 7 + marked + DOMPurify |
| 后端 | Node.js + Express 5 + Zod + jsonwebtoken + helmet + cookie-parser |
| 无服务器函数 | Vercel Functions（`api/index.js` 导出 Express 处理器，`vercel.json` 配置重写与静态托管） |
| 数据库 | libSQL（`@libsql/client`）：本地 SQLite 文件；生产 Turso 云端 SQLite（Vercel Marketplace 集成 `tursocloud/database`） |
| 测试 | Vitest 2 + Supertest（35 条单元 / 接口测试）+ Serverless 函数冒烟测试（`npm run test:serverless`） |
| 代码检查 | ESLint 9 + typescript-eslint + eslint-plugin-react-hooks |
| CI/CD | GitHub Actions：lint → test → build → Serverless 冒烟 → main 通过后经 Vercel Deploy Hook 自动部署 → `/health` 版本一致性校验 |
| 部署 | Vercel（静态资源 + Serverless Functions）+ Turso；另提供 Dockerfile / docker-compose 供自建服务器 |

## 目录结构

```text
inknote/
├─ .github/workflows/ci.yml   # CI/CD 流水线（CI 校验 + Vercel Deploy Hook 部署与健康检查）
├─ api/index.js               # Vercel Serverless Function 入口（缓存初始化 Express 应用）
├─ scripts/smoke-serverless.mjs # 无服务器函数冒烟测试（真实 HTTP 请求）
├─ server/                    # Express API + 静态资源托管（本地/自托管）
│  ├─ src/
│  │  ├─ app.ts               # createApp 工厂（便于测试注入）
│  │  ├─ index.ts             # 自托管启动入口（加载 .env、初始化表、优雅退出）
│  │  ├─ config.ts            # 环境变量读取与校验（兼容 TURSO_* 变量）
│  │  ├─ db.ts                # libSQL 连接与建表语句
│  │  ├─ models.ts / schemas.ts
│  │  ├─ auth/                # password（scrypt）与 jwt
│  │  ├─ middleware/          # 鉴权、统一错误处理、请求日志
│  │  ├─ routes/              # auth / notes / public / health（/health 与 /api/health）
│  │  ├─ services/            # ai（LLM 提供方 + 超时兜底）、fallback（本地摘要）
│  │  ├─ seed.ts / seed-cli.ts
│  └─ tests/                  # unit / auth / notes / health（35 条）
├─ web/                       # React 前端
│  └─ src/                    # pages / api / markdown / styles
├─ vercel.json                # 构建命令、静态目录、Functions 配置、路由重写、关闭 main 自动部署
├─ spec.md                    # 需求规格（数据模型、接口契约、验收标准、11 个可验证任务）
├─ AI_LOG.md                  # Vibe Coding 提示词与迭代记录（含 AI 翻车与修正）
├─ .env.example               # 环境变量样例（不含任何真实密钥）
├─ Dockerfile / docker-compose.yml # 自建服务器备选方案
└─ package.json               # npm workspaces 根配置
```

## 无服务器架构

```text
浏览器（React SPA，Vercel 静态托管 web/dist）
   │  同源 HTTPS：/api/*、/health
   ▼
Vercel Serverless Function（api/index.js → Express 5，按需冷启动并复用实例）
   │  @libsql/client（libsql:// + Token）
   ▼
Turso 云端 SQLite（users / notes，持久化，重启与重新部署不丢数据）

GitHub Actions（push/PR）：lint → 35 条测试 → build → Serverless 冒烟测试 →（仅 main 且全部通过）
   └─ POST Vercel Deploy Hook → Vercel 重新构建并发布 → 轮询 /health 直到 commit 与本次提交一致
```

### 无服务器适配要点

- `api/index.js`：Vercel Function 入口。首次调用时读取环境变量、初始化表结构、空库自动写入演示账号与种子笔记（`AUTO_SEED` 默认为 `true`），并缓存 Express 应用实例，后续请求复用；缺少数据库配置或初始化失败时返回统一的 500 JSON 错误。
- `vercel.json`：
  - `buildCommand: npm run build` 生成 `server/dist` 与 `web/dist`，`outputDirectory: web/dist` 托管前端静态文件；
  - `functions["api/index.js"].includeFiles = "server/dist/**"` 确保函数打包包含编译后的服务端代码；
  - 重写规则：`/api/(.*)` 与 `/health` → `/api`（Express 处理器保留原始路径），其余路径 → `/index.html`（SPA 路由回退，支持 `/s/:shareId` 直接访问）；
  - `git.deploymentEnabled.main = false`：禁止 Vercel 在 `main` 收到 push 时绕过 CI 自动发布，生产发布只能由 CI 通过后的 Deploy Hook 触发，确保「CI 失败即阻断发布」。
- `/health` 返回 `{ status, db, uptime, version, commit, time }`：其中 `commit` 为 Vercel 构建时注入的 Git 提交短哈希，CI 用它确认线上确实是本次提交构建的版本，而不是旧版本仍健康就误判成功。
- 环境变量兼容 Vercel Marketplace Turso 集成的默认命名：`TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`，也兼容 `DATABASE_URL` / `DATABASE_AUTH_TOKEN`。

## 本地启动

前置条件：Node.js ≥ 20（推荐 24）与 npm。

```bash
# 1. 安装依赖（根目录一次安装两个 workspace）
npm ci

# 2. 准备环境变量
cp .env.example .env
# 编辑 .env：至少把 JWT_SECRET 改成随机长字符串；不填 AI_API_KEY 时自动使用本地兜底摘要

# 3. 写入演示账号与种子数据（可选，--force 可重建）
npm run seed          # 或 npm run seed -w server -- --force

# 4. 开发模式（后端 :3000 + Vite 前端 :5173，/api 与 /health 已代理）
npm run dev
# 浏览器打开 http://localhost:5173

# 或者：生产构建后由 Express 同源托管
npm run build
npm start
# 浏览器打开 http://localhost:3000
```

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 同时启动后端与 Vite 开发服务器 |
| `npm run build` | 编译服务端（`server/dist`）并构建前端（`web/dist`） |
| `npm start` | 自托管模式：同源托管前端与 API（本地 / Docker） |
| `npm run lint` | ESLint 全仓库检查 |
| `npm test` | 运行 35 条 Vitest 测试（单元 + 接口） |
| `npm run test:serverless` | 先 `npm run build`，直接加载 `api/index.js` 发起真实 HTTP 请求验证 Serverless 函数链路 |
| `npm run seed` | 写入演示账号与 4 条种子笔记 |

## 环境变量

| 变量 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `JWT_SECRET` | **是** | — | JWT 签名密钥（生产环境至少 16 位） |
| `TURSO_DATABASE_URL` | Vercel 生产必填 | — | Turso 的 `libsql://...` 地址（Vercel Marketplace 集成自动注入） |
| `TURSO_AUTH_TOKEN` | Vercel 生产必填 | — | Turso 访问令牌（Vercel Marketplace 集成自动注入） |
| `DATABASE_URL` | 否 | `file:./data/inknote.db` | 数据库地址别名：本地 SQLite 文件或 Turso `libsql://` |
| `DATABASE_AUTH_TOKEN` | 否 | — | Turso 令牌别名 |
| `AUTO_SEED` | 否 | Vercel 下为 `true` | 空库时自动写入演示账号与种子笔记；`false` 可关闭 |
| `AI_API_KEY` | 否 | — | OpenAI 兼容接口密钥；留空即走本地兜底摘要 |
| `AI_BASE_URL` | 否 | `https://api.deepseek.com/v1` | 大模型接口地址 |
| `AI_MODEL` | 否 | `deepseek-chat` | 模型名 |
| `AI_TIMEOUT_MS` | 否 | `8000` | AI 请求超时时间（毫秒），超时自动降级 |
| `PORT` | 否 | `3000` | 仅自托管 / Docker 使用 |
| `NODE_ENV` | 否 | `development` | `production` 时 Cookie 开启 `Secure` |

> 安全约定：`.env`、`.env.local`、`.vercel` 已被 `.gitignore` 忽略，不会进入仓库与源码压缩包；前端只通过同源 `/api` 访问后端，不包含任何密钥。密钥只配置在 Vercel 项目环境变量、GitHub Actions Secrets 与 Turso 控制台。

## 测试

```bash
npm test                  # 35 条 Vitest 测试（单元 + 接口）
npm run build && npm run test:serverless   # 无服务器函数入口冒烟测试（10 项断言）
```

- `server/tests/unit.test.ts`：scrypt 哈希与 JWT、Markdown 兜底摘要/标签、LLM 响应解析与超时/异常兜底（单元）
- `server/tests/auth.test.ts`：注册/登录/退出/me、重复邮箱、参数校验、伪造 Cookie（接口）
- `server/tests/notes.test.ts`：笔记 CRUD、排序与搜索筛选、标签统计、**用户数据隔离**、分享/取消分享、导出、AI 摘要三种路径（接口）
- `server/tests/health.test.ts`：`/health`、API 404、页面 404、非法 JSON、统一 500、数据库故障 503
- `scripts/smoke-serverless.mjs`：加载 `api/index.js`，验证 `/api/health`、自动种子、演示账号登录与安全 Cookie、种子笔记读取、创建、AI 兜底、公开分享、Markdown 导出与未知方法处理

当前结果：**4 个测试文件、35 条 Vitest 测试全部通过；Serverless 冒烟测试全部通过**。

## CI/CD 流水线

工作流文件：`.github/workflows/ci.yml`，名称 `CI/CD Pipeline`，在 GitHub Actions 上运行。

- **触发条件**：`push` 到 `main`；针对 `main` 的 `pull_request`；`workflow_dispatch` 手动触发。
- **CI 阶段（`Lint · Test · Build`）**：
  1. 检出代码 → 安装 Node.js 24（npm 缓存）→ `npm ci`；
  2. `npm run lint` → `npm test`（35 条）→ `npm run build`（服务端 `tsc` + 前端 Vite 构建）；
  3. `npm run test:serverless`（无服务器入口冒烟测试）；
  4. 上传 `server/dist` 与 `web/dist` 产物。任一步失败即流水线失败，PR 无法合入（`main` 已开启分支保护，必过检查 `Lint · Test · Build`）。
- **部署阶段（`Deploy to Production (Vercel Serverless)`）**：仅在 `main` 的 push 且 CI 全部通过后运行：
  1. 读取仓库 Secret `VERCEL_DEPLOY_HOOK_URL`，POST 触发 Vercel `main` 分支生产部署（`vercel.json` 已关闭 main 的 Git 自动部署，避免绕过 CI）；
  2. 读取仓库 Secret `APP_URL`，轮询 `$APP_URL/health`（最多 30 次 × 10s），直到返回 `status=ok`、`db=ok` **且 `commit` 等于本次 `github.sha` 前 7 位**，确认新版本真正上线；超时则部署任务失败并触发回滚流程。
- 未配置 Secret 时，部署步骤会输出 GitHub Notice 并跳过（CI 仍完整执行）。

### 仓库已配置的 Actions Secrets

| Secret | 用途 |
| --- | --- |
| `VERCEL_DEPLOY_HOOK_URL` | Vercel 项目 `inknote` 的 `main` 分支 Deploy Hook 地址（由 `vercel deploy-hooks create` 生成） |
| `APP_URL` | 线上生产地址 `https://inknote-chi.vercel.app` |

### 仓库已配置的分支保护

`main`：Require status checks to pass（`Lint · Test · Build`，strict），禁止 force push 与删除分支。

## 部署上线（Vercel Serverless + Turso）

当前线上环境已经按以下步骤部署完成，可按下述步骤复现：

### 1. 创建 Vercel 项目并关联仓库

```bash
npm i -g vercel
vercel login                     # 浏览器 OAuth 登录
vercel link --yes --project inknote --scope <你的 team slug>
vercel git connect https://github.com/pppp-hhhh/inknote.git
```

- 项目根目录为仓库根目录，`vercel.json` 已声明构建命令、输出目录、Functions 配置与重写规则；
- `vercel.json` 中 `git.deploymentEnabled.main = false` 关闭 main 分支的 Git 自动部署。

### 2. 通过 Vercel Marketplace 开通 Turso（免费）

```bash
vercel integration add tursocloud/database --name inknote-turso --scope <你的 team slug>
# 首次按提示在浏览器接受 Marketplace 条款后重试
```

集成会自动创建 Turso 数据库并注入 `TURSO_DATABASE_URL` 与 `TURSO_AUTH_TOKEN` 到 Production / Preview / Development 环境。

### 3. 配置其余环境变量

```bash
openssl rand -hex 32 | vercel env add JWT_SECRET production --scope <你的 team slug>
# 可按需为 preview / development 添加；AI_API_KEY 可选，不配置则使用本地兜底摘要
```

### 4. 首次部署与验证

```bash
vercel --prod --scope <你的 team slug>
curl -s https://inknote-chi.vercel.app/health
# {"status":"ok","db":"ok","uptime":0,"version":"1.0.0","commit":"<sha>","time":"..."}
```

- 演示账号 `demo@inknote.dev / Demo@123456`，首次初始化空库时自动写入 4 条种子笔记（其中 1 条为公开分享 `demo-welcome-guide`）；
- 手动验证：登录 → 新建/编辑笔记 → 刷新后仍在（Turso 持久化）→ AI 摘要（无 Key 显示本地兜底）→ 公开分享 → 无痕窗口访问 `/s/<shareId>` → 取消分享后 404。

### 5. 接入 CI/CD 自动部署

```bash
vercel deploy-hooks create github-actions-main --git-branch main --scope <你的 team slug>
gh secret set VERCEL_DEPLOY_HOOK_URL --body "<上一步输出的 URL>"
gh secret set APP_URL --body "https://inknote-chi.vercel.app"
```

此后每次 push 到 `main`：CI 全部通过后由 Actions POST Deploy Hook 触发 Vercel 生产部署，并轮询 `/health` 校验新版本上线。

### 备选：Docker + 自有服务器（非无服务器）

```bash
git clone https://github.com/pppp-hhhh/inknote.git && cd inknote
cp .env.example .env
# 修改 .env：NODE_ENV=production、JWT_SECRET=<随机长串>、AI_API_KEY=...（可选）
sudo docker compose up -d --build
curl -s http://localhost:3000/health
```

- 数据持久化：命名卷 `inknote-data` 挂载到 `/data`，SQLite 文件位于 `/data/inknote.db`，容器重启或重新部署后数据仍在；
- 首次初始化：`.env` 中设置 `AUTO_SEED=true` 后重启一次，或执行 `sudo docker compose run --rm inknote node server/dist/seed-cli.js`；
- HTTPS：在服务器前加 Caddy 反向代理（两行配置自动签发 Let's Encrypt 证书）：
  ```caddyfile
  note.example.com {
      reverse_proxy 127.0.0.1:3000
  }
  ```

## 运维与安全

- **统一错误处理**：`server/src/middleware/http.ts` 统一输出 `{ error: { code, message } }`；未知 `/api/*` 返回 JSON 404，未知前端路由返回 404 页面（后端 HTML 404 / React `NotFoundPage`）；未捕获异常记录日志并返回统一 500，不泄露堆栈；Serverless 入口初始化失败也返回统一 JSON 500。
- **输入校验**：Zod 校验邮箱、密码长度（8–72）、昵称、标题（1–120）、正文（≤100000）、标签（≤8 个、每个 ≤20 字，去重去 `#`）、`pinned` / `public` 布尔值；非法 JSON 返回 400；请求体上限 1MB。
- **安全响应头与登录态**：`helmet`；Cookie 设置 `HttpOnly`、`SameSite=Lax`，生产环境 `Secure`；密码 scrypt 加盐存储；前端 Markdown 经 DOMPurify 清洗防 XSS；分享 ID 由 `randomBytes` 生成不可枚举。
- **日志与监控**：请求日志输出时间、方法、路径、状态码、耗时与 IP（Vercel 上可在 Functions 日志查看）；`/health` 检查数据库连通性并返回部署 `commit`，可供 Vercel 监控与 UptimeRobot 等外部拨测；GitHub Actions 流水线失败自动通知仓库管理员，历史运行记录保留在 Actions 页面。
- **数据持久化与备份**：生产使用 Turso 云端 SQLite（重启、重新部署不丢数据）；Turso 控制台支持按时间点恢复，`turso db shell inknote .dump` 可导出 SQL 备份；本地/Docker 使用 SQLite 文件或命名卷。

## 故障恢复与回滚

1. **应用回滚（无服务器）**：
   - Vercel 控制台 → 项目 `inknote` → **Deployments** → 选择上一个正常部署 → **Promote to Production**（或在 CLI 中 `vercel rollback` / `vercel promote <部署 URL>`），生产别名立即切回旧版本，秒级生效；
   - 也可在 GitHub 上 `git revert <问题提交>` 推送 `main`，CI 通过后经 Deploy Hook 自动重新部署；
   - 回滚后执行 `curl https://inknote-chi.vercel.app/health` 确认 `status=ok`，并用演示账号登录验证核心流程。
2. **部署失败阻断**：CI 失败时 `deploy` 任务不会运行，Vercel 生产版本保持不变；`deploy` 中 `/health` 版本一致性检查失败（300 秒内未切到本次提交）时任务标红并提示回滚。
3. **数据库恢复**：Turso 控制台按时间点恢复或使用 `.dump` 备份导入新库并更新 Vercel 环境变量 `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN`；Docker 部署从命名卷备份恢复 `/data/inknote.db`。
4. **AI 服务故障**：无需人工介入——超时（`AI_TIMEOUT_MS`）或接口报错时摘要接口自动降级为本地摘要（响应 `provider: "fallback"` 并带 `fallbackReason`），核心笔记功能不受影响。

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health`、`/api/health` | 健康检查（数据库连通性 + 部署 commit） |
| POST | `/api/auth/register` | 注册（201 + 写入 HttpOnly Cookie） |
| POST | `/api/auth/login` | 登录 |
| POST | `/api/auth/logout` | 退出（清除 Cookie） |
| GET | `/api/auth/me` | 当前登录用户 |
| GET | `/api/notes?q=&tag=&pinned=` | 笔记列表（搜索 / 标签 / 置顶筛选） |
| GET | `/api/notes/tags` | 当前用户的标签统计 |
| POST | `/api/notes` | 新建笔记 |
| GET / PUT / DELETE | `/api/notes/:id` | 读取 / 更新 / 删除（仅限本人） |
| POST | `/api/notes/:id/share` | 开启 / 取消公开分享 |
| GET | `/api/notes/:id/export` | 导出 Markdown 附件 |
| POST | `/api/notes/:id/ai/summarize` | AI 摘要与标签建议（含兜底） |
| GET | `/api/public/notes/:shareId` | 游客读取公开分享的笔记 |

完整请求/响应契约与数据模型见 [spec.md](./spec.md)。
