import type { ErrorRequestHandler, NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(400, 'VALIDATION_ERROR', first?.message ?? '参数校验失败');
  }
  return result.data;
}

export const requestLogger: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  const startedAt = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    const time = new Date().toISOString();
    console.log(
      `[${time}] ${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs.toFixed(1)}ms ip=${req.ip ?? '-'}`,
    );
  });
  next();
};

function isApiRequest(req: Request): boolean {
  return req.path.startsWith('/api') || req.path === '/health';
}

export const notFoundHandler: RequestHandler = (req: Request, res: Response) => {
  if (isApiRequest(req)) {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: '接口不存在' } });
    return;
  }
  res.status(404).type('html').send(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>404 · 页面不存在</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f1e7;color:#2b2620}main{text-align:center}h1{font-size:72px;margin:0;color:#b4552d}p{color:#6b6257}a{color:#b4552d}</style></head>
<body><main><h1>404</h1><p>页面走丢了，回到首页继续记录吧。</p><a href="/">返回墨记首页</a></main></body></html>`);
};

function sendErrorPage(res: Response, status: number, title: string, message: string): void {
  res.status(status).type('html').send(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f6f1e7;color:#2b2620}main{text-align:center}h1{font-size:56px;margin:0;color:#b4552d}p{color:#6b6257}a{color:#b4552d}</style></head>
<body><main><h1>${title}</h1><p>${message}</p><a href="/">返回墨记首页</a></main></body></html>`);
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) => {
  if (res.headersSent) return;

  if (error instanceof HttpError) {
    if (isApiRequest(req)) {
      res.status(error.status).json({ error: { code: error.code, message: error.message } });
    } else {
      sendErrorPage(res, error.status, String(error.status), error.message);
    }
    return;
  }

  const bodyError = error as { type?: string; status?: number };
  if (bodyError?.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'INVALID_JSON', message: '请求体不是合法的 JSON' } });
    return;
  }
  if (bodyError?.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '请求体过大' } });
    return;
  }

  if (process.env.NODE_ENV !== 'test') {
    console.error(`[error] ${req.method} ${req.originalUrl}`, error);
  }
  if (isApiRequest(req)) {
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: '服务器内部错误，请稍后重试' } });
  } else {
    sendErrorPage(res, 500, '500', '服务器开小差了，请稍后重试。');
  }
};
