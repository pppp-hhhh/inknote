import { randomUUID } from 'node:crypto';
import type { Db } from './db.js';
import { hashPassword } from './auth/password.js';

export const DEMO_EMAIL = 'demo@inknote.dev';
export const DEMO_PASSWORD = 'Demo@123456';
export const DEMO_NAME = '墨记演示用户';
export const DEMO_SHARE_ID = 'demo-welcome-guide';

interface SeedNote {
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  isPublic: boolean;
  shareId?: string;
  aiSummary?: string;
  aiSummaryProvider?: string;
  minutesAgo: number;
}

const SEED_NOTES: SeedNote[] = [
  {
    title: '欢迎使用墨记 InkNote',
    content: `# 欢迎来到墨记

**墨记** 是一个为写作者准备的 Markdown 个人笔记库：左侧管理你的笔记，右侧专注写作与实时预览。

## 三步上手

1. 在左侧点击 **新建笔记**，写下标题和 Markdown 正文；
2. 用标签给笔记分类，配合搜索与置顶快速定位；
3. 点击 **AI 摘要** 提炼要点，或开启 **公开分享** 把笔记变成只读链接。

> 小提示：按 \`Ctrl / Cmd + S\` 可以快速保存当前笔记。

\`\`\`js
const idea = '把灵感写下来，它才会长大';
console.log(idea);
\`\`\`

#教程 #写作 #笔记`,
    tags: ['教程', '写作', '笔记'],
    pinned: true,
    isPublic: true,
    shareId: DEMO_SHARE_ID,
    aiSummary: '《欢迎使用墨记 InkNote》介绍了墨记的定位与三步上手指引：新建 Markdown 笔记、用标签检索、使用 AI 摘要与只读分享。',
    aiSummaryProvider: 'llm',
    minutesAgo: 5,
  },
  {
    title: '读书笔记 ·《卡片笔记写作法》',
    content: `## 核心观点

- 写作不是从零开始，而是从**已有笔记的连接**中生长出来。
- 每张卡片只记录一个想法，用自己的话重述。
- 定期回顾，把零散卡片串成主题。

## 我的行动

- [ ] 每周整理 3 条闪念笔记
- [ ] 给每条笔记补充来源与标签
- [ ] 月底写一篇主题综述

#读书 #复盘 #写作`,
    tags: ['读书', '复盘', '写作'],
    pinned: false,
    isPublic: false,
    minutesAgo: 60 * 26,
  },
  {
    title: '考研英语复习计划（12 月）',
    content: `## 每周节奏

| 时间 | 任务 | 备注 |
| --- | --- | --- |
| 周一至周五 | 精读真题阅读 2 篇 | 生词整理进 \`vocab.md\` |
| 周六 | 作文模板仿写 1 篇 | 限时 40 分钟 |
| 周日 | 错题复盘 + 单词抽查 | 重点看长难句 |

## 重点提醒

阅读错题要回到原文定位，不要凭印象；翻译题先划分句子结构再动笔。

#学习 #英语 #考试`,
    tags: ['学习', '英语', '考试'],
    pinned: false,
    isPublic: false,
    minutesAgo: 60 * 50,
  },
  {
    title: '周末灵感清单',
    content: `想把笔记库做成个人知识花园：

- 每篇笔记自动推荐相关笔记
- 给公开笔记生成精美长图
- 支持导出整本 PDF

先完成，再完美。今天先把「写作 → 分享」这条链路跑通！

#灵感 #产品 #计划`,
    tags: ['灵感', '产品', '计划'],
    pinned: false,
    isPublic: false,
    minutesAgo: 60 * 72,
  },
];

export interface SeedResult {
  seeded: boolean;
  userId?: string;
  noteCount?: number;
}

/** 写入演示账号与示例笔记；若演示账号已存在且未强制，则跳过。 */
export async function seedDemoData(db: Db, options: { force?: boolean } = {}): Promise<SeedResult> {
  const existing = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [DEMO_EMAIL] });
  const existingRow = existing.rows[0];
  if (existingRow) {
    const userId = String(existingRow.id);
    if (!options.force) return { seeded: false, userId };
    await db.execute({ sql: 'DELETE FROM notes WHERE user_id = ?', args: [userId] });
    await db.execute({ sql: 'DELETE FROM users WHERE id = ?', args: [userId] });
  }

  const userId = randomUUID();
  const now = Date.now();
  const createdAt = new Date(now - 60 * 1000 * 60 * 24 * 7).toISOString();
  await db.execute({
    sql: 'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    args: [userId, DEMO_EMAIL, DEMO_NAME, hashPassword(DEMO_PASSWORD), createdAt],
  });

  for (const note of SEED_NOTES) {
    const stamp = new Date(now - note.minutesAgo * 60 * 1000).toISOString();
    await db.execute({
      sql: `INSERT INTO notes (id, user_id, title, content, tags, pinned, is_public, share_id,
                                ai_summary, ai_summary_provider, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        randomUUID(),
        userId,
        note.title,
        note.content,
        JSON.stringify(note.tags),
        note.pinned ? 1 : 0,
        note.isPublic ? 1 : 0,
        note.shareId ?? null,
        note.aiSummary ?? null,
        note.aiSummaryProvider ?? null,
        stamp,
        stamp,
      ],
    });
  }

  return { seeded: true, userId, noteCount: SEED_NOTES.length };
}

/** 仅在数据库完全没有用户时写入种子数据（生产首次启动可用 AUTO_SEED=true 开启）。 */
export async function seedIfEmpty(db: Db): Promise<SeedResult> {
  const countResult = await db.execute('SELECT COUNT(*) AS count FROM users');
  const count = Number(countResult.rows[0]?.count ?? 0);
  if (count > 0) return { seeded: false };
  return seedDemoData(db);
}
