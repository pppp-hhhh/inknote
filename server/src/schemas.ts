import { z } from 'zod';

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('邮箱格式不正确').max(120, '邮箱过长'),
  password: z.string().min(8, '密码至少 8 位').max(72, '密码最多 72 位'),
  name: z.string().trim().min(1, '昵称不能为空').max(30, '昵称最多 30 个字符'),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('邮箱格式不正确'),
  password: z.string().min(1, '请输入密码'),
});

export const tagsSchema = z
  .array(z.string())
  .max(8, '最多添加 8 个标签')
  .transform((arr, ctx) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of arr) {
      const tag = raw.trim().replace(/^#+/, '').trim();
      if (!tag) continue;
      if (tag.length > 20) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: '单个标签最多 20 个字符' });
        return z.NEVER;
      }
      const key = tag.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(tag);
      }
    }
    return out;
  });

const titleSchema = z.string().trim().min(1, '标题不能为空').max(120, '标题最多 120 个字符');
const contentSchema = z.string().max(100000, '正文最多 100000 个字符');

export const createNoteSchema = z.object({
  title: titleSchema,
  content: contentSchema.optional().default(''),
  tags: tagsSchema.optional().default([]),
});

export const updateNoteSchema = z
  .object({
    title: titleSchema.optional(),
    content: contentSchema.optional(),
    tags: tagsSchema.optional(),
    pinned: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, { message: '至少提供一个要更新的字段' });

export const shareSchema = z.object({
  public: z.boolean({ required_error: 'public 字段必填', invalid_type_error: 'public 必须为布尔值' }),
});
