import { Hono } from 'hono';
import { oauthMetadataResponse } from '@modelcontextprotocol/server';
import { createApiApp } from './api';
import { AuthService, createAuthRouter } from './auth';
import { createRepository } from './db';
import { handleMcpRequest } from './mcp';
import { createOAuthRouter, OAuthService } from './oauth';
import { EmbeddingJobService } from './services/embeddingJobs';
import { createWebApp } from './web';
import { AppEnv } from './types';

function buildApp(env: AppEnv): Hono<{ Bindings: AppEnv }> {
  const app = new Hono<{ Bindings: AppEnv }>();
  const authService = new AuthService(env);
  const oauthService = new OAuthService(env, authService);

  // MCP endpoint: per-request stateless server
  app.all('/mcp', async (c) => {
    const contentType = c.req.header('content-type') ?? '';
    let parsedBody: unknown;
    if (c.req.method === 'POST' && contentType.includes('application/json')) {
      parsedBody = await c.req.json().catch(() => undefined);
    }
    return handleMcpRequest(c, parsedBody);
  });

  // OAuth routes (authorization server)
  app.route('/oauth', createOAuthRouter(oauthService, authService));

  // OAuth routes (legacy web login)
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
    const url = new URL(request.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const mcpUrl = new URL('/mcp', baseUrl);

    const oauthMetadata = {
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      scopes_supported: ['mcp', 'memory:read', 'memory:write'],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256'],
    };

    // OAuth discovery documents for remote MCP (RFC 9728 / RFC 8414)
    const appName = env.APP_NAME ?? 'Personal Memory OS';
    const metadataResponse = oauthMetadataResponse(request, {
      resourceServerUrl: mcpUrl,
      oauthMetadata,
      scopesSupported: ['mcp', 'memory:read', 'memory:write'],
      resourceName: appName,
    });
    if (metadataResponse) {
      return metadataResponse;
    }

    // Some MCP clients request the protected resource metadata without the server path.
    if (url.pathname === '/.well-known/oauth-protected-resource' && request.method === 'GET') {
      return new Response(
        JSON.stringify({
          resource: mcpUrl.href,
          authorization_servers: [baseUrl],
          scopes_supported: ['mcp', 'memory:read', 'memory:write'],
          resource_name: appName,
        }),
        {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
        },
      );
    }

    return buildApp(env).fetch(request, env, ctx);
  },

  async scheduled(event: ScheduledEvent, env: AppEnv, ctx: ExecutionContext): Promise<void> {
    const repo = await createRepository(env);

    if (event.cron === '0 3 * * *') {
      const retentionDays = parseInt(env.AUDIT_RETENTION_DAYS ?? '120', 10);
      const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000).toISOString();
      ctx.waitUntil(
        repo.purgeAuditLogs(cutoff).then((deleted) => {
          console.log(`Purged ${deleted} audit logs older than ${cutoff}`);
        }),
      );
      return;
    }

    const service = new EmbeddingJobService(repo, env);
    ctx.waitUntil(service.processPendingJobs(10));
  },
};
