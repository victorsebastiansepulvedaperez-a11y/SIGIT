import type { Response } from 'express';

const clients = new Set<Response>();

export function registerSseClient(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, at: new Date().toISOString() })}\n\n`);
  clients.add(res);

  const keepAlive = setInterval(() => {
    if (!res.writableEnded) {
      res.write(`: ping\n\n`);
    }
  }, 25000);

  res.on('close', () => {
    clearInterval(keepAlive);
    clients.delete(res);
  });
}

export function broadcastEvent(eventType: string, payload: Record<string, unknown>): void {
  const data = JSON.stringify({ eventType, payload, at: new Date().toISOString() });
  for (const client of clients) {
    if (!client.writableEnded) {
      client.write(`event: sigit_update\ndata: ${data}\n\n`);
    }
  }
}
