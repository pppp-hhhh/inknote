export interface User {
  id: string;
  email: string;
  name: string;
  createdAt: string;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  tags: string[];
  pinned: boolean;
  isPublic: boolean;
  shareId: string | null;
  aiSummary: string | null;
  aiSummaryProvider: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TagCount {
  name: string;
  count: number;
}

export interface SummarizeResult {
  summary: string;
  suggestedTags: string[];
  provider: 'llm' | 'fallback';
  fallbackReason?: string;
}

export interface PublicNote {
  title: string;
  content: string;
  tags: string[];
  authorName: string;
  updatedAt: string;
  aiSummary: string | null;
}
