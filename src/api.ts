import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { zValidator } from '@hono/zod-validator';
import { AuthService } from './auth';
import { createRepository } from './db';
import { OAuthService } from './oauth';
import { MemoryService } from './services/memory';
import { ContextService } from './services/context';
import { EmbeddingService } from './services/embedding';
import {
  AppEnv,
  AuthenticatedContext,
  ClientScope,
  ContextQueryInputSchema,
  CreateClientInputSchema,
  CreateMemoryInputSchema,
  SearchMemoryInputSchema,
  SensitivityLevel,
  UpdateClientOAuthInputSchema,
  UpdateMemoryInputSchema,
} from './types';

type ApiVariables = {
  auth: AuthenticatedContext;
};

const SENSITIVITY_ORDER: Record<SensitivityLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

async function getAuth(
  c: import('hono').Context<{ Bindings: AppEnv; Variables: ApiVariables }>,
): Promise<AuthenticatedContext | Response> {
  const authService = new AuthService(c.env);
  const ip = c.req.header('CF-Connecting-IP') ?? 'unknown';
  const allowed = await authService.checkRateLimit(ip);
  if (!allowed) return c.json({ error: 'Rate limit exceeded' }, 429 as const);

  const authHeader = c.req.header('Authorization');
  const rawBearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const bearerToken = rawBearer.length > 0 ? rawBearer : undefined;
  const cookieToken = getCookie(c, 'pmos_session');
  const token = bearerToken ?? cookieToken;

  if (!token) {
    return c.json({ error: 'Missing or invalid Authorization header' }, 401 as const);
  }

  const result = await authService.verifyToken(token);
  if (!result.success) return c.json({ error: result.error }, result.status as 401 | 403);
  return result.context;
}

function requireScope(ctx: AuthenticatedContext, scope: ClientScope): boolean {
  return ctx.scopes.includes(scope) || ctx.isAdmin;
}

function canAccessSensitivity(ctx: AuthenticatedContext, level: SensitivityLevel): boolean {
  return SENSITIVITY_ORDER[level] <= SENSITIVITY_ORDER[ctx.maxSensitivity];
}

function createApiRouter(): Hono<{ Bindings: AppEnv; Variables: ApiVariables }> {
  const api = new Hono<{ Bindings: AppEnv; Variables: ApiVariables }>();

  api.use(async (c, next) => {
    const auth = await getAuth(c);
    if (auth instanceof Response) return auth;
    c.set('auth', auth);
    return next();
  });

  api.get('/me', (c) => {
    const auth = c.get('auth');
    return c.json({ userId: auth.userId, scopes: auth.scopes, maxSensitivity: auth.maxSensitivity });
  });

  // Memories
  api.get('/memories', zValidator('query', SearchMemoryInputSchema), async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const query = c.req.valid('query');
    const result = await service.search(query);
    const visible = result.items.filter((m) => canAccessSensitivity(auth, m.sensitivityLevel));
    return c.json({ items: visible, total: result.total });
  });

  api.post(
    '/memories',
    zValidator('json', CreateMemoryInputSchema.extend({ updateIfExists: z.boolean().optional() })),
    async (c) => {
      const auth = c.get('auth');
      if (!requireScope(auth, 'memory:write')) return c.json({ error: 'Forbidden' }, 403 as const);

      const repo = await createRepository(c.env);
      const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
      const body = c.req.valid('json');
      const { updateIfExists, ...input } = body;
      if (!canAccessSensitivity(auth, input.sensitivityLevel ?? 'medium')) {
        return c.json({ error: 'Sensitivity level not allowed' }, 403 as const);
      }
      const event = await service.create({ ...input, updateIfExists });
      return c.json(event, { status: event.action === 'created' ? 201 : 200 });
    },
  );

  api.get('/memories/:id', async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const memory = await service.get(id);
    if (!memory) return c.json({ error: 'Not found' }, 404 as const);
    if (!canAccessSensitivity(auth, memory.sensitivityLevel)) return c.json({ error: 'Forbidden' }, 403 as const);
    return c.json(memory);
  });

  api.patch('/memories/:id', zValidator('json', UpdateMemoryInputSchema), async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:write')) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const input = c.req.valid('json');
    if (input.sensitivityLevel && !canAccessSensitivity(auth, input.sensitivityLevel)) {
      return c.json({ error: 'Sensitivity level not allowed' }, 403 as const);
    }
    const event = await service.update(id, input);
    return c.json(event);
  });

  api.delete('/memories/:id', async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:write')) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    await service.forget(id);
    return c.json({ success: true });
  });

  api.get('/memories/:id/versions', async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const versions = await service.getHistory(id);
    return c.json({ versions });
  });

  api.post(
    '/memories/:id/relationships',
    zValidator('json', z.object({ targetId: z.string().uuid(), type: z.string().optional() })),
    async (c) => {
      const auth = c.get('auth');
      if (!requireScope(auth, 'memory:write')) return c.json({ error: 'Forbidden' }, 403 as const);

      const id = c.req.param('id');
      const body = c.req.valid('json');
      const repo = await createRepository(c.env);
      const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
      await service.addRelationship(id, body.targetId, body.type);
      return c.json({ success: true });
    },
  );

  api.post('/search', zValidator('json', SearchMemoryInputSchema), async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const body = c.req.valid('json');
    const result = await service.search(body);
    const visible = result.items.filter((m) => canAccessSensitivity(auth, m.sensitivityLevel));
    return c.json({ items: visible, total: result.total });
  });

  api.post('/context', zValidator('json', ContextQueryInputSchema), async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const repo = await createRepository(c.env);
    const service = new ContextService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const body = c.req.valid('json');
    const result = await service.getContext(body, auth.maxSensitivity);
    return c.json(result);
  });

  api.get('/categories', async (c) => {
    const auth = c.get('auth');
    if (!requireScope(auth, 'memory:read')) return c.json({ error: 'Forbidden' }, 403 as const);

    const namespace = c.req.query('namespace');
    const repo = await createRepository(c.env);
    const result = namespace
      ? await repo.searchMemories({ namespace, limit: 1000, offset: 0 })
      : await repo.searchMemories({ limit: 1000, offset: 0 });
    const categories = [...new Set(result.items.map((m) => m.category))];
    return c.json({ categories });
  });

  // Clients
  api.get('/clients', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    return c.json({ clients: await service.listClients() });
  });

  api.post('/clients', zValidator('json', CreateClientInputSchema), async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    const body = c.req.valid('json');
    const client = await service.createClient(body);
    return c.json({ client }, 201 as const);
  });

  api.post('/clients/:id/revoke', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const repo = await createRepository(c.env);
    const service = new MemoryService(repo, auth.userId, auth.clientId, new EmbeddingService(c.env));
    await service.revokeClient(id);
    return c.json({ success: true });
  });

  api.post('/clients/:id/token', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const authService = new AuthService(c.env);
    const token = await authService.issueClientToken(id, ['memory:read', 'memory:write', 'memory:admin']);
    if (!token) return c.json({ error: 'Client not found or revoked' }, 404 as const);
    return c.json({ token });
  });

  api.patch(
    '/clients/:id/oauth',
    zValidator('json', UpdateClientOAuthInputSchema),
    async (c) => {
      const auth = c.get('auth');
      if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

      const id = c.req.param('id');
      const oauthService = new OAuthService(c.env, new AuthService(c.env));
      await oauthService.updateClient(id, c.req.valid('json'));
      return c.json({ success: true });
    },
  );

  api.post('/clients/:id/secret', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const id = c.req.param('id');
    const oauthService = new OAuthService(c.env, new AuthService(c.env));
    const result = await oauthService.rotateSecret(id);
    return c.json({ clientId: result.client.id, clientSecret: result.plainSecret });
  });

  // Audit
  api.get('/audit', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const limit = Math.min(parseInt(c.req.query('limit') ?? '50', 10), 200);
    const offset = parseInt(c.req.query('offset') ?? '0', 10);
    const repo = await createRepository(c.env);
    const logs = await repo.listAuditLogs(limit, offset);
    return c.json({ logs });
  });

  api.post('/audit/purge', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const retentionDays = parseInt(c.env.AUDIT_RETENTION_DAYS ?? '120', 10);
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
    const repo = await createRepository(c.env);
    const deleted = await repo.purgeAuditLogs(cutoff);
    await repo.logAudit('audit:purge', auth.userId, auth.clientId, null, { retentionDays, cutoff, deleted });
    return c.json({ deleted, retentionDays, cutoff });
  });

  // Export / Import
  api.post('/export', async (c) => {
    const auth = c.get('auth');
    if (!auth.isAdmin) return c.json({ error: 'Forbidden' }, 403 as const);

    const encrypted = c.req.query('plain') !== 'true';
    const repo = await createRepository(c.env);
    const result = await repo.searchMemories({ limit: 10000, offset: 0 });
    return c.json({
      schemaVersion: '1.0',
      encrypted,
      count: result.items.length,
      memories: encrypted ? undefined : result.items,
      note: encrypted
        ? 'Encrypted export not yet implemented in v1. Use plain=true for a readable export or backup TiDB directly.'
        : undefined,
    });
  });

  return api;
}

export function createApiApp(): Hono<{ Bindings: AppEnv }> {
  const app = new Hono<{ Bindings: AppEnv }>();
  app.route('/api/v1', createApiRouter());
  return app;
}
