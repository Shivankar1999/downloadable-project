import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { appRouter, createContext } from './router';

const app = new Hono();
const allowedOrigins = (process.env.CORS_ORIGINS ?? 'http://localhost:3000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use('/trpc/*', cors({
  origin: allowedOrigins,
  allowHeaders: ['authorization', 'content-type', 'trpc-accept'],
  allowMethods: ['GET', 'POST', 'OPTIONS'],
  maxAge: 600,
}));

app.get('/health', (context) => context.json({ status: 'ok' }));
app.all('/trpc/*', (context) => fetchRequestHandler({
  endpoint: '/trpc',
  req: context.req.raw,
  router: appRouter,
  createContext: () => createContext(context.req.raw),
}));

const port = Number(process.env.PORT ?? 3001);
export default { port, fetch: app.fetch };
