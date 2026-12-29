import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import { desc, eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  enlacesBookings,
  inventory as inventoryTable,
  resourceRequests,
  tickets as ticketsTable,
} from './src/db/schema.ts';
import { requireAuth, verifyAndSyncBearer, type AuthRequest } from './src/middleware/auth.ts';
import { registerSseClient } from './server/events.ts';
import { ticketsRouter } from './server/services/ticketsService.ts';
import { resourcesRouter } from './server/services/resourcesService.ts';
import { bookingsRouter } from './server/services/bookingsService.ts';
import { commsRouter } from './server/services/commsService.ts';
import { aiRouter } from './server/services/aiService.ts';
import { computeDashboardStats, UNIQUE_ADMIN_EMAIL } from './src/domain/rules.ts';
import type {
  EnlacesBooking,
  InventoryItem,
  ResourceRequest,
  Ticket,
} from './src/domain/types.ts';

const app = express();
app.use(express.json({ limit: '2mb' }));

// --- Auth & Session Gateway (Firebase Auth + Cloud SQL) ---
app.get('/api/auth/status', (_req, res) => {
  res.json({
    adminEmail: UNIQUE_ADMIN_EMAIL,
    authProvider: 'google',
  });
});

app.get('/api/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json({ profile: req.user });
});

// --- Real-Time SSE Stream ---
app.get('/api/events', async (req, res) => {
  const tokenParam = typeof req.query.token === 'string' ? req.query.token.trim() : '';
  if (!tokenParam) {
    res.status(401).json({ error: 'Token requerido para canal en tiempo real.' });
    return;
  }
  try {
    await verifyAndSyncBearer(tokenParam);
    registerSseClient(res);
  } catch {
    res.status(401).json({ error: 'Token inválido para canal en tiempo real.' });
  }
});

// --- Aggregated Real-Time Dashboard ---
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res) => {
  const user = req.user!;
  const isPersonalOnly = user.role === 'user';

  try {
    const tickets = (isPersonalOnly
      ? await db
          .select()
          .from(ticketsTable)
          .where(eq(ticketsTable.requester_id, user.id))
          .orderBy(desc(ticketsTable.created_at))
      : await db.select().from(ticketsTable).orderBy(desc(ticketsTable.created_at))) as unknown as Ticket[];

    const invItems = (isPersonalOnly
      ? []
      : await db.select().from(inventoryTable)) as unknown as InventoryItem[];

    const requests = (isPersonalOnly
      ? await db.select().from(resourceRequests).where(eq(resourceRequests.requester_id, user.id))
      : await db.select().from(resourceRequests)) as unknown as ResourceRequest[];

    const bookings = (isPersonalOnly
      ? await db.select().from(enlacesBookings).where(eq(enlacesBookings.requester_id, user.id))
      : await db.select().from(enlacesBookings)) as unknown as EnlacesBooking[];

    const metrics = computeDashboardStats(tickets, requests, invItems, bookings);
    res.json({ metrics });
  } catch (error) {
    console.error('Failed to compute dashboard metrics:', error);
    res.status(500).json({ error: 'No se pudieron calcular las métricas del panel.' });
  }
});

// --- Modular Domain Microservice Routes ---
app.use('/api/tickets', ticketsRouter);
app.use('/api/resources', resourcesRouter);
app.use('/api/bookings', bookingsRouter);
app.use('/api/comms', commsRouter);
app.use('/api/ai', aiRouter);

app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'Endpoint no encontrado en SIGIT API Gateway.' });
});

async function startServer(): Promise<void> {
  const port = Number(process.env.PORT ?? 3000);
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build dist/index.html not found.');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`SIGIT server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SIGIT server:', err);
  process.exit(1);
});
