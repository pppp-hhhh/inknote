import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ gfm: true, breaks: true });

/** 将 Markdown 渲染为经过 XSS 清洗的 HTML（禁止脚本、事件属性等）。 */
export function renderMarkdown(markdown: string): string {
  const raw = marked.parse(markdown, { async: false }) as string;
  return DOMPurify.sanitize(raw, { USE_PROFILES: { html: true } });
}

/** 将 Markdown 粗略转为纯文本摘要，用于列表预览。 */
export function toExcerpt(markdown: string, maxLength = 72): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~`|[\]-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!plain) return '还没有正文，点击开始写作…';
  return plain.length > maxLength ? `${plain.slice(0, maxLength)}…` : plain;
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = `${sameYear ? '' : `${date.getFullYear()}年`}${date.getMonth() + 1}月${date.getDate()}日`;
  return `${datePart} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
