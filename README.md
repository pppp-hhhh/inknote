# 墨记 InkNote

> 为喜欢写作的学生与个人创作者打造的 Markdown 个人笔记库：实时预览、标签检索、AI 摘要（带超时兜底）、只读分享与 Markdown 导出。
>
> Vibe Coding 大模型驱动开发【微】· 综合实训项目（方向：内容创作与媒体）

## 链接

- **线上地址**：`【待部署后填写：https://<你的服务>.onrender.com】`
- **Git 仓库地址**：<https://github.com/pppp-hhhh/inknote>
- **演示账号**：`demo@inknote.dev` / `Demo@123456`
- **文档**：[spec.md](./spec.md)（需求规格） · [AI_LOG.md](./AI_LOG.md)（提示词与迭代记录）

> 部署完成后，请把上面「线上地址」和本文档中所有 `【待部署后填写】` 替换为真实地址，并用演示账号登录确认 `https://<域名>/health` 返回 `{"status":"ok","db":"ok",...}`。

## 功能特性

| 类型 | 功能 | 说明 |
| --- | --- | --- |
| 核心 | 账号与登录态 | 邮箱注册/登录/退出，scrypt 加盐哈希，JWT 存于 HttpOnly Cookie |
| 核心 | Markdown 笔记 CRUD | 新建、读取、编辑、删除；编辑 / 分栏 / 预览三种模式；`Ctrl/Cmd + S` 保存 |
| 核心 | 检索与整理 | 标题/正文关键词搜索、标签筛选与统计、置顶、按最近更新排序 |
| 核心 | 只读分享与导出 | 一键生成 `/s/:shareId` 公开只读链接，可随时取消；导出 `.md` 文件 |
| 亮点 | AI 摘要与标签建议 | 调用 OpenAI 兼容大模型；**未配置 / 超时 / 报错时自动降级本地启发式摘要**，结果写回笔记 |
| 权限 | 用户数据隔离 | 所有笔记查询强制带 `user_id`；访问他人笔记统一返回 404；公开分享页仅暴露标题、正文、标签、作者名 |

界面预览（`docs/screenshots/` 中的本地运行截图）：

![墨记 InkNote 工作台](./docs/screenshots/workspace.png)

- 登录页：`/login`（内置演示账号一键填入）
- 工作台：`/app`（左侧列表 + 右侧编辑器）
- 公开分享页：`/s/demo-welcome-guide`（种子数据自带的公开笔记）
- 404 页：任意未知路由

## 技术栈

| 层次 | 技术 |
| --- | --- |
| 前端 | React 19 + TypeScript + Vite 6 + React Router 7 + marked + DOMPurify |
| 后端 | Node.js 24 + Express 5 + Zod + jsonwebtoken + helmet + cookie-parser |
| 数据库 | libSQL（`@libsql/client`）：本地为 SQLite 文件，生产为 Turso 云端 SQLite（同一套代码） |
| 测试 | Vitest 2 + Supertest（35 个单元 / 接口测试） |
| 代码检查 | ESLint 9 + typescript-eslint + eslint-plugin-react-hooks |
| CI/CD | GitHub Actions（lint → test → build → 主分支自动部署） |
| 部署 | Render（Node Web Service）+ Turso；另提供 Dockerfile / docker-compose 供自建服务器 |

## 目录结构

```text
inknote/
├─ .github/workflows/ci.yml   # CI/CD 流水线
├─ server/                    # Express API + 静态资源托管
│  ├─ src/
│  │  ├─ app.ts               # createApp 工厂（便于测试注入）
│  │  ├─ index.ts             # 启动入口（加载 .env、初始化表、优雅退出）
│  │  ├─ config.ts            # 环境变量读取与校验
│  │  ├─ db.ts                # libSQL 连接与建表语句
│  │  ├─ models.ts            # 行 → JSON 映射
│  │  ├─ schemas.ts           # Zod 输入校验
│  │  ├─ auth/                # password（scrypt）与 jwt
│  │  ├─ middleware/          # 鉴权、统一错误处理、请求日志
│  │  ├─ routes/              # auth / notes / public / health
│  │  ├─ services/            # ai（LLM 提供方 + 超时兜底）、fallback（本地摘要）
│  │  ├─ seed.ts              # 种子数据与演示账号
│  │  └─ seed-cli.ts          # npm run seed 入口
│  └─ tests/                  # unit / auth / notes / health（35 条）
├─ web/                       # React 前端
│  └─ src/
│     ├─ pages/               # AuthPage / WorkspacePage / PublicNotePage / NotFoundPage
│     ├─ api.ts               # 统一请求封装与错误处理
│     ├─ markdown.ts          # Markdown 渲染 + DOMPurify 清洗
│     └─ styles.css           # 暖色纸张风格、响应式布局
├─ spec.md                    # 需求规格（数据模型、接口契约、验收标准、11 个可验证任务）
├─ AI_LOG.md                  # Vibe Coding 提示词与迭代记录（含 AI 翻车与修正）
├─ .env.example               # 环境变量样例（不含任何真实密钥）
├─ Dockerfile / docker-compose.yml / render.yaml
└─ package.json               # npm workspaces 根配置
```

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

# 或者：生产构建后由后端同源托管
npm run build
npm start
# 浏览器打开 http://localhost:3000
```

### 常用命令

| 命令 | 作用 |
| --- | --- |
| `npm run dev` | 同时启动后端与 Vite 开发服务器 |
| `npm run build` | 编译服务端（`server/dist`）并构建前端（`web/dist`） |
| `npm start` | 以生产模式启动，同源托管前端与 API |
| `npm run lint` | ESLint 全仓库检查 |
| `npm test` | 运行 35 条 Vitest 测试（单元 + 接口） |
| `npm run seed` | 写入演示账号与 4 条种子笔记 |

## 环境变量

| 变量 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `PORT` | 否 | `3000` | 服务监听端口 |
| `NODE_ENV` | 否 | `development` | `production` 时 Cookie 开启 `Secure` |
| `DATABASE_URL` | 否 | `file:./data/inknote.db` | 本地 SQLite 文件，或 Turso 的 `libsql://...` 地址 |
| `DATABASE_AUTH_TOKEN` | 生产 Turso 必填 | — | Turso 数据库令牌 |
| `JWT_SECRET` | **是** | — | JWT 签名密钥（生产环境至少 16 位） |
| `AUTO_SEED` | 否 | `false` | `true` 时数据库为空自动写入演示数据（Render 首次启动用） |
| `AI_API_KEY` | 否 | — | OpenAI 兼容接口密钥；留空即走本地兜底摘要 |
| `AI_BASE_URL` | 否 | `https://api.deepseek.com/v1` | 大模型接口地址 |
| `AI_MODEL` | 否 | `deepseek-chat` | 模型名 |
| `AI_TIMEOUT_MS` | 否 | `8000` | AI 请求超时时间（毫秒），超时自动降级 |

> 安全约定：`.env` 已被 `.gitignore` 忽略，不会进入仓库与源码压缩包；前端只通过同源 `/api` 访问后端，不包含任何密钥。`JWT_SECRET`、`DATABASE_AUTH_TOKEN`、`AI_API_KEY` 只配置在部署平台的环境变量中。

## 测试

```bash
npm test
```

- `server/tests/unit.test.ts`：scrypt 哈希与 JWT、Markdown 兜底摘要/标签、LLM 响应解析与超时/异常兜底（单元）
- `server/tests/auth.test.ts`：注册/登录/退出/me、重复邮箱、参数校验、伪造 Cookie（接口）
- `server/tests/notes.test.ts`：笔记 CRUD、排序与搜索筛选、标签统计、**用户数据隔离**、分享/取消分享、导出、AI 摘要三种路径（接口）
- `server/tests/health.test.ts`：`/health`、API 404、页面 404、非法 JSON、统一 500、数据库故障 503

当前结果：**4 个测试文件、35 条测试全部通过**。

## CI/CD 流水线

工作流文件：`.github/workflows/ci.yml`，名称 `CI/CD Pipeline`。

- **触发条件**：`push` 到 `main`；针对 `main` 的 `pull_request`。
- **CI 阶段（`Lint · Test · Build`）**：安装依赖 → `npm run lint` → `npm test` → `npm run build` → 上传 `server/dist` 与 `web/dist` 产物。任一步失败即流水线失败，PR 无法合入（配合分支保护）。
- **部署阶段（`Deploy to Production`）**：仅在 `main` 的 push 且 CI 全部通过后运行：
  1. 读取仓库 Secret `RENDER_DEPLOY_HOOK_URL`，调用 Render Deploy Hook 触发自动部署；
  2. 读取 Secret `APP_URL`，轮询 `$APP_URL/health`（最多 30 次 × 10 秒），健康检查失败则部署任务失败，不宣布上线成功。
- 未配置这两个 Secret 时，部署步骤会输出 notice 并跳过（CI 仍完整执行）。

### 启用自动部署（首次部署后操作）

1. 在 Render 创建服务后，进入 **Settings → Deploy Hook** 复制 Hook 地址；
2. 在 GitHub 仓库 **Settings → Secrets and variables → Actions** 新建：
   - `RENDER_DEPLOY_HOOK_URL` = Render Deploy Hook 地址
   - `APP_URL` = 你的线上地址（如 `https://inknote-xxxx.onrender.com`，不要以 `/` 结尾）
3. 在 **Settings → Branches** 为 `main` 开启分支保护并勾选 `Require status checks to pass`，选择 `Lint · Test · Build`；
4. 手动重跑一次 `main` 上的流水线（Actions → CI/CD Pipeline → Run workflow 或推送一个空提交），即可看到 `Deploy to Production` 绿色通过。

## 部署上线

### 方案 A（推荐）：Render + Turso（免费）

1. **创建 Turso 数据库**（生产持久化，避免免费实例重启丢数据）：
   ```bash
   # 安装 turso CLI 后
   turso auth signup
   turso db create inknote
   turso db show inknote --url          # 得到 libsql://... 地址 → DATABASE_URL
   turso db tokens create inknote       # 得到令牌 → DATABASE_AUTH_TOKEN
   ```
   也可以直接在 <https://turso.tech> 控制台创建数据库并生成 Token。
2. **在 Render 部署**：
   - 打开 <https://dashboard.render.com> → **New → Blueprint**，选择仓库 `pppp-hhhh/inknote`（仓库内已有 `render.yaml`）；
   - 按提示填写 `DATABASE_URL`、`DATABASE_AUTH_TOKEN`（`JWT_SECRET` 由 Render 自动生成，`AUTO_SEED=true` 会在首次启动时自动写入演示账号与 4 条种子笔记）；
   - `AI_API_KEY` 可选：不填则使用本地兜底摘要；
   - 等待部署完成，访问 Render 分配的 `https://<service>.onrender.com`。
3. **验证**：
   ```bash
   curl -s https://<service>.onrender.com/health
   # {"status":"ok","db":"ok","uptime":...,"version":"1.0.0","time":"..."}
   ```
   浏览器用 `demo@inknote.dev / Demo@123456` 登录，新建一条笔记并刷新页面确认持久化。
4. **接入 CI/CD 自动部署**：按上一节配置 `RENDER_DEPLOY_HOOK_URL` 与 `APP_URL`，并把线上地址填回 README 与实训报告。

### 方案 B：Docker + 自有服务器

```bash
# 服务器需安装 Docker 与 Docker Compose 插件
git clone https://github.com/pppp-hhhh/inknote.git && cd inknote
cp .env.example .env
# 修改 .env：NODE_ENV=production、JWT_SECRET=<随机长串>、AI_API_KEY=...（可选）
sudo docker compose up -d --build
curl -s http://localhost:3000/health
```

- 数据持久化：命名卷 `inknote-data` 挂载到容器 `/data`，SQLite 文件位于 `/data/inknote.db`，容器重启或重新部署后数据仍在。
- 首次初始化：在 `.env` 中设置 `AUTO_SEED=true` 后重启一次即自动写入演示数据；或执行 `sudo docker compose run --rm inknote node server/dist/seed-cli.js` 手动写入种子数据。
- HTTPS / 域名：建议在服务器前加 Caddy 或 Nginx 反向代理并申请证书（Caddy 两行配置即可自动签发 Let's Encrypt 证书）：
  ```caddyfile
  note.example.com {
      reverse_proxy 127.0.0.1:3000
  }
  ```
- 自动部署可选：在 GitHub Actions 中增加 SSH 步骤执行 `git pull && docker compose up -d --build && curl -fsS http://127.0.0.1:3000/health`。

## 运维与安全

- **统一错误处理**：`server/src/middleware/http.ts` 统一输出 `{ error: { code, message } }`；未知 `/api/*` 返回 JSON 404，未知前端路由返回 404 页面（后端 HTML 404 / 前端 `/NotFoundPage`）；未捕获异常记录日志并返回统一 500，不泄露堆栈。
- **输入校验**：Zod 校验邮箱、密码长度（8–72）、昵称、标题（1–120）、正文（≤100000）、标签（≤8 个、每个 ≤20 字，去重去 `#`）、`pinned` / `public` 布尔值；非法 JSON 返回 400。
- **安全响应头**：`helmet`；Cookie 设置 `HttpOnly`、`SameSite=Lax`，生产环境 `Secure`；密码 scrypt 加盐存储；前端 Markdown 经 DOMPurify 清洗防 XSS。
- **日志与监控**：请求日志输出时间、方法、路径、状态码、耗时与 IP；`/health` 同时检查数据库连通性，可供 Render 健康检查、UptimeRobot 等外部拨测（免费套餐每 5 分钟访问一次 `/health`）。
- **数据备份**：Turso 支持 `turso db shell inknote .dump > backup.sql` 导出；SQLite 文件部署可定期复制 `/data/inknote.db`。
- **健康检查口径**：数据库不可用时 `/health` 返回 503 与 `{"status":"error","db":"error"}`。

## 故障恢复与回滚

1. **应用回滚（推荐）**：Render 控制台 → 服务 → **Deploys** → 选择上一个正常版本 → **Rollback to this deploy**；或在 GitHub 上 `git revert <问题提交>` 推送到 `main`，流水线自动重新部署。回滚后用 `curl https://<域名>/health` 与演示账号登录确认。
2. **数据库恢复**：Turso 控制台创建数据库副本/按备份恢复，或将 `backup.sql` 导入新库并更新 `DATABASE_URL` 后重新部署；本地 Docker 部署直接从卷备份恢复 `/data/inknote.db`。
3. **部署失败**：CI 失败时 `deploy` 任务不会执行，线上保持上一版本；`deploy` 中健康检查失败时任务标红且不宣布上线成功，按第 1 步回滚。
4. **AI 服务故障**：无需人工介入——`AI_TIMEOUT_MS` 超时或接口报错时，摘要接口自动降级为本地摘要（响应 `provider: "fallback"` 并带 `fallbackReason`），核心笔记功能不受影响。

## 接口一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查（含数据库连通性） |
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
