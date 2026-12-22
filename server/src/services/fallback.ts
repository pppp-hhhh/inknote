const TOPIC_DICT = [
  '学习', '工作', '读书', '灵感', '项目', '会议', '计划', '总结', '生活', '技术',
  '前端', '后端', '设计', '旅行', '健康', '阅读', '教程', '考试', '论文', '复盘',
  '产品', '效率', '英语', '算法', '数据库', 'AI', '笔记', '写作',
];

const STOP_WORDS = new Set([
  'that', 'this', 'with', 'from', 'have', 'will', 'your', 'what', 'about', 'into', 'they', 'them',
  'then', 'than', 'there', 'here', 'were', 'been', 'being', 'should', 'would', 'could', 'which',
  'when', 'where', 'while', 'also', 'just', 'some', 'more', 'most', 'very', 'like', 'make', 'made',
]);

/** 去掉常见 Markdown 语法，得到适合做摘要的纯文本。 */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\|/g, ' ')
    .replace(/^[-:\s]+$/gm, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function fallbackSummary(title: string, content: string, maxLen = 120): string {
  const plain = stripMarkdown(content);
  const prefix = title ? `《${title}》` : '';
  if (!plain) return `${prefix}暂无正文，先记下标题，稍后补充内容。`;
  const text = plain.length > maxLen ? `${plain.slice(0, maxLen).trimEnd()}…` : plain;
  return `${prefix}${text}`;
}

export function fallbackTags(title: string, content: string, existing: string[] = []): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const add = (raw: string) => {
    const tag = raw.trim().replace(/^#+/, '').trim();
    if (!tag || tag.length > 20) return;
    const key = tag.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(tag);
  };

  for (const tag of existing) add(tag);

  const text = `${title}\n${content}`;
  for (const match of text.matchAll(/#([\p{L}\p{N}_-]{2,20})/gu)) add(match[1]);
  // 标题里的主题词优先于正文，更贴近笔记主旨
  for (const topic of TOPIC_DICT) {
    if (title.includes(topic)) add(topic);
  }
  for (const topic of TOPIC_DICT) {
    if (content.includes(topic)) add(topic);
  }

  const words = text.toLowerCase().match(/[a-z][a-z0-9+#.-]{3,}/g) ?? [];
  const freq = new Map<string, number>();
  for (const word of words) {
    if (STOP_WORDS.has(word)) continue;
    freq.set(word, (freq.get(word) ?? 0) + 1);
  }
  const topWords = [...freq.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 3);
  for (const [word] of topWords) add(word);

  return out.slice(0, 5);
}
