import type { Note, PublicNote, SummarizeResult, TagCount, User } from './types';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(init.headers as Record<string, string> | undefined) };
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(path, { credentials: 'same-origin', ...init, headers });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', '网络异常，请检查网络连接后重试');
  }
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(response.status, error?.code ?? 'REQUEST_FAILED', error?.message ?? `请求失败（${response.status}）`);
  }
  return data as T;
}

export const api = {
  register: (payload: { email: string; password: string; name: string }) =>
    request<{ user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload: { email: string; password: string }) =>
    request<{ user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: User }>('/api/auth/me'),

  listNotes: (params: { q?: string; tag?: string } = {}) => {
    const search = new URLSearchParams();
    if (params.q) search.set('q', params.q);
    if (params.tag) search.set('tag', params.tag);
    const qs = search.toString();
    return request<{ notes: Note[] }>(`/api/notes${qs ? `?${qs}` : ''}`);
  },
  listTags: () => request<{ tags: TagCount[] }>('/api/notes/tags'),
  createNote: (payload: { title: string; content?: string; tags?: string[] }) =>
    request<{ note: Note }>('/api/notes', { method: 'POST', body: JSON.stringify(payload) }),
  updateNote: (
    id: string,
    payload: { title?: string; content?: string; tags?: string[]; pinned?: boolean },
  ) => request<{ note: Note }>(`/api/notes/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteNote: (id: string) => request<void>(`/api/notes/${id}`, { method: 'DELETE' }),
  shareNote: (id: string, isPublic: boolean) =>
    request<{ note: Note }>(`/api/notes/${id}/share`, { method: 'POST', body: JSON.stringify({ public: isPublic }) }),
  summarizeNote: (id: string) => request<SummarizeResult>(`/api/notes/${id}/ai/summarize`, { method: 'POST' }),
  exportUrl: (id: string) => `/api/notes/${id}/export`,

  getPublicNote: (shareId: string) =>
    request<{ note: PublicNote }>(`/api/public/notes/${encodeURIComponent(shareId)}`),
};
