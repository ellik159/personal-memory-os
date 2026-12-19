import { Hono } from 'hono';
import { createApiApp } from './api';
import { AuthService, createAuthRouter } from './auth';
import { handleMcpRequest } from './mcp';
import { createWebApp } from './web';
import { AppEnv } from './types';

function buildApp(env: AppEnv): Hono<{ Bindings: AppEnv }> {
  const app = new Hono<{ Bindings: AppEnv }>();
  const authService = new AuthService(env);

  // MCP endpoint: per-request stateless server
  app.all('/mcp', async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let parsedBody: unknown;
    if (c.req.method === 'POST' && contentType.includes('application/json')) {
      parsedBody = await c.req.json().catch(() => undefined);
    }
    return handleMcpRequest(c, parsedBody);
  });

  // OAuth routes
  app.route('/auth', createAuthRouter(authService));

  // API REST
  app.route('/', createApiApp());

  // Web panel
  app.route('/', createWebApp());

  // Health check
  app.get('/health', (c) => c.json({ status: 'ok', version: '0.1.0' }));

  return app;
}

export default {
  async fetch(request: Request, env: AppEnv, ctx: ExecutionContext): Promise<Response> {
    return buildApp(env).fetch(request, env, ctx);
  },
};
