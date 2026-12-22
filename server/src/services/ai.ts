import { z } from 'zod';
import { fallbackSummary, fallbackTags } from './fallback.js';

export interface AiNoteInput {
  title: string;
  content: string;
  tags: string[];
}

export interface AiResult {
  summary: string;
  tags: string[];
}

export interface AiProvider {
  summarize(input: AiNoteInput): Promise<AiResult>;
}

export interface SummarizeResult {
  summary: string;
  suggestedTags: string[];
  provider: 'llm' | 'fallback';
  fallbackReason?: string;
}

export interface LlmProviderOptions {
  apiKey: string;
  baseUrl: string;
  model: string;
}

const llmResponseSchema = z.object({
  summary: z.string().trim().min(1).max(300),
  tags: z.array(z.string().trim().min(1).max(20)).max(6).optional().default([]),
});

/** OpenAI 兼容 Chat Completions 提供方（DeepSeek / OpenAI / 通义等均可）。 */
export function createLlmProvider(options: LlmProviderOptions): AiProvider {
  return {
    async summarize(input: AiNoteInput): Promise<AiResult> {
      const endpoint = `${options.baseUrl.replace(/\/+$/, '')}/chat/completions`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({
          model: options.model,
          temperature: 0.3,
          messages: [
            {
              role: 'system',
              content:
                '你是笔记助手。阅读用户的 Markdown 笔记后，只输出严格 JSON：{"summary":"1-2 句中文摘要，不超过 80 字","tags":["2-4 个中文短标签"]}，不要输出 JSON 之外的任何文字。',
            },
            {
              role: 'user',
              content: `标题：${input.title}\n已有标签：${input.tags.join('、') || '无'}\n正文：\n${input.content.slice(0, 6000)}`,
            },
          ],
        }),
      });
      if (!response.ok) {
        throw new Error(`AI 接口返回 HTTP ${response.status}`);
      }
      const data = (await response.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const raw = data.choices?.[0]?.message?.content?.trim() ?? '';
      const cleaned = raw
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/i, '')
        .trim();
      const parsed: unknown = JSON.parse(cleaned);
      const out = llmResponseSchema.parse(parsed);
      return { summary: out.summary, tags: out.tags.slice(0, 5) };
    },
  };
}

/**
 * 带超时与失败兜底的摘要入口：
 * - provider 为空（未配置密钥）→ 本地兜底；
 * - 超过 timeoutMs 或抛错/返回格式非法 → 本地兜底，并以 fallbackReason 说明原因；
 * - 永不向调用方抛出异常，保证「AI 失败不影响记笔记」。
 */
export async function summarizeWithFallback(
  input: AiNoteInput,
  options: { provider?: AiProvider | null; timeoutMs: number },
): Promise<SummarizeResult> {
  const fallback = (reason: string): SummarizeResult => ({
    summary: fallbackSummary(input.title, input.content),
    suggestedTags: fallbackTags(input.title, input.content, input.tags),
    provider: 'fallback',
    fallbackReason: reason,
  });

  if (!options.provider) {
    return fallback('未配置 AI 服务，已使用本地摘要');
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('AI_TIMEOUT')), options.timeoutMs);
    });
    const result = await Promise.race([options.provider.summarize(input), timeout]);
    return {
      summary: result.summary,
      suggestedTags: result.tags.slice(0, 5),
      provider: 'llm',
    };
  } catch (error) {
    const isTimeout = error instanceof Error && error.message === 'AI_TIMEOUT';
    const detail = error instanceof Error ? error.message : '未知错误';
    return fallback(
      isTimeout
        ? `AI 服务超时（>${options.timeoutMs}ms），已使用本地摘要`
        : `AI 服务暂不可用（${detail}），已使用本地摘要`,
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
