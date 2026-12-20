import { Hono } from 'hono';
import { getCookie } from 'hono/cookie';
import { z } from 'zod';
import { AuthService } from './auth';
import { createRepository } from './db';
import { AppEnv, ClientScope, CreateClientInputSchema, SensitivityLevel, UpdateClientOAuthInputSchema } from './types';

const OAUTH_REQUEST_TTL_SECONDS = 600;
const OAUTH_CODE_TTL_SECONDS = 600;
const CLIENT_SECRET_LENGTH = 64;

function generateSecret(length: number): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length * 2));
  return btoa(String.fromCharCode(...bytes))
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, length);
}

async function sha256Base64Url(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return base64UrlEncode(new Uint8Array(digest));
}

function base64UrlEncode(buffer: Uint8Array): string {
  let binary = '';
  for (const byte of buffer) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function parseScopeString(scope: string | undefined): string[] {
  if (!scope) return [];
  return scope
    .split(' ')
    .map((s) => s.trim())
    .filter(Boolean);
}

const AuthorizeQuerySchema = z.object({
  response_type: z.literal('code'),
  client_id: z.string().uuid(),
  redirect_uri: z.string().url(),
  scope: z.string().optional(),
  state: z.string().optional(),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal('S256'),
});

type AuthorizeQuery = z.infer<typeof AuthorizeQuerySchema>;

type PendingOAuthRequest = {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  state?: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
};

type OAuthCodeEntry = PendingOAuthRequest & {
  userId: string;
  githubUserId: number;
  maxSensitivity: SensitivityLevel;
};

export class OAuthService {
  constructor(
    private readonly env: AppEnv,
    private readonly auth: AuthService,
  ) {}

  private async repository() {
    return createRepository(this.env);
  }

  async createClient(input: z.infer<typeof CreateClientInputSchema>) {
    const repo = await this.repository();
    const client = await repo.createClient(input);
    const plainSecret = generateSecret(CLIENT_SECRET_LENGTH);
    const clientSecretHash = await sha256Base64Url(plainSecret);
    await repo.updateClientOAuth(client.id, { clientSecretHash });
    return { client, plainSecret };
  }

  async updateClient(id: string, data: z.infer<typeof UpdateClientOAuthInputSchema>) {
    const repo = await this.repository();
    await repo.updateClientOAuth(id, { redirectUris: data.redirectUris });
  }

  async rotateSecret(id: string) {
    const repo = await this.repository();
    const client = await repo.getClient(id);
    if (!client || client.revokedAt) throw new Error('Client not found or revoked');
    const plainSecret = generateSecret(CLIENT_SECRET_LENGTH);
    const clientSecretHash = await sha256Base64Url(plainSecret);
    await repo.updateClientOAuth(id, { clientSecretHash });
    return { client, plainSecret };
  }

  async getClient(id: string) {
    const repo = await this.repository();
    return repo.getClient(id);
  }

  async authorize(baseUrl: string, params: AuthorizeQuery, sessionToken?: string): Promise<{ redirect: string }> {
    const repo = await this.repository();
    const client = await repo.getClientWithSecret(params.client_id);
    if (!client || client.revokedAt) {
      return this.errorRedirect(params.redirect_uri, 'invalid_client', params.state);
    }

    const allowedUris = client.redirectUris ?? [];
    if (allowedUris.length === 0 || !allowedUris.includes(params.redirect_uri)) {
      return this.errorRedirect(params.redirect_uri, 'invalid_redirect_uri', params.state);
    }

    const requestedScopes = parseScopeString(params.scope);
    const allowedScopes = new Set<string>([...client.scopes, 'mcp']);
    if (!requestedScopes.every((s) => allowedScopes.has(s))) {
      return this.errorRedirect(params.redirect_uri, 'invalid_scope', params.state);
    }

    const requestId = generateSecret(32);
    const pending: PendingOAuthRequest = {
      clientId: params.client_id,
      redirectUri: params.redirect_uri,
      scopes: requestedScopes,
      state: params.state,
      codeChallenge: params.code_challenge,
      codeChallengeMethod: params.code_challenge_method,
    };
    await this.env.AUTH_KV.put(`oauth:req:${requestId}`, JSON.stringify(pending), {
      expirationTtl: OAUTH_REQUEST_TTL_SECONDS,
    });

    if (sessionToken) {
      const verify = await this.auth.verifyToken(sessionToken);
      if (verify.success) {
        return { redirect: `${baseUrl}/oauth/continue?req=${encodeURIComponent(requestId)}` };
      }
    }

    return {
      redirect: `${baseUrl}/auth/github/login?oauth_request=${encodeURIComponent(requestId)}`,
    };
  }

  async continueRequest(baseUrl: string, requestId: string, sessionToken: string): Promise<{ redirect: string }> {
    const stored = await this.env.AUTH_KV.get(`oauth:req:${requestId}`);
    if (!stored) {
      return { redirect: `${baseUrl}/web?oauth_error=invalid_request` };
    }
    await this.env.AUTH_KV.delete(`oauth:req:${requestId}`);
    const pending = JSON.parse(stored) as PendingOAuthRequest;

    const verify = await this.auth.verifyToken(sessionToken);
    if (!verify.success) {
      return this.errorRedirect(pending.redirectUri, 'access_denied', pending.state);
    }

    const repo = await this.repository();
    const client = await repo.getClient(pending.clientId);
    if (!client || client.revokedAt) {
      return this.errorRedirect(pending.redirectUri, 'invalid_client', pending.state);
    }

    const code = generateSecret(48);
    const entry: OAuthCodeEntry = {
      ...pending,
      userId: verify.context.userId,
      githubUserId: verify.context.githubUserId,
      maxSensitivity: client.maxSensitivity,
    };
    await this.env.AUTH_KV.put(`oauth:code:${code}`, JSON.stringify(entry), {
      expirationTtl: OAUTH_CODE_TTL_SECONDS,
    });

    const redirect = new URL(pending.redirectUri);
    redirect.searchParams.set('code', code);
    if (pending.state) redirect.searchParams.set('state', pending.state);
    return { redirect: redirect.toString() };
  }

  async token(body: Record<string, unknown>): Promise<Record<string, unknown>> {
    const grantType = body.grant_type;
    if (grantType !== 'authorization_code') {
      return this.oauthError('unsupported_grant_type', 400);
    }

    const code = typeof body.code === 'string' ? body.code : '';
    const redirectUri = typeof body.redirect_uri === 'string' ? body.redirect_uri : '';
    const codeVerifier = typeof body.code_verifier === 'string' ? body.code_verifier : '';
    const clientId = typeof body.client_id === 'string' ? body.client_id : '';
    const clientSecret = typeof body.client_secret === 'string' ? body.client_secret : '';

    if (!code || !redirectUri || !codeVerifier || !clientId) {
      return this.oauthError('invalid_request', 400);
    }

    const stored = await this.env.AUTH_KV.get(`oauth:code:${code}`);
    if (!stored) return this.oauthError('invalid_grant', 400);
    await this.env.AUTH_KV.delete(`oauth:code:${code}`);

    const entry = JSON.parse(stored) as OAuthCodeEntry;
    if (entry.clientId !== clientId || entry.redirectUri !== redirectUri) {
      return this.oauthError('invalid_grant', 400);
    }

    const repo = await this.repository();
    const client = await repo.getClientWithSecret(clientId);
    if (!client || client.revokedAt) return this.oauthError('invalid_client', 401);

    if (client.clientSecretHash) {
      const providedHash = await sha256Base64Url(clientSecret);
      if (providedHash !== client.clientSecretHash) {
        return this.oauthError('invalid_client', 401);
      }
    }

    const challenge = await sha256Base64Url(codeVerifier);
    if (challenge !== entry.codeChallenge) {
      return this.oauthError('invalid_grant', 400);
    }

    const scopes = entry.scopes.length > 0 ? entry.scopes : client.scopes;
    const accessToken = await this.auth.issueAccessToken({
      userId: entry.userId,
      githubUserId: entry.githubUserId,
      scopes: scopes as ClientScope[],
      clientId: entry.clientId,
      isAdmin: scopes.includes('memory:admin'),
      maxSensitivity: entry.maxSensitivity,
    });

    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: 60 * 60 * 24 * 7,
      scope: scopes.join(' '),
    };
  }

  authorizationServerMetadata(baseUrl: string): Record<string, unknown> {
    return {
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      scopes_supported: ['mcp', 'memory:read', 'memory:write'],
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code'],
      token_endpoint_auth_methods_supported: ['client_secret_post', 'client_secret_basic'],
      code_challenge_methods_supported: ['S256'],
    };
  }

  private errorRedirect(redirectUri: string, error: string, state?: string): { redirect: string } {
    const url = new URL(redirectUri);
    url.searchParams.set('error', error);
    if (state) url.searchParams.set('state', state);
    return { redirect: url.toString() };
  }

  private oauthError(error: string, status: number): { error: string; status: number } {
    return { error, status };
  }
}

export function createOAuthRouter(oauth: OAuthService, _auth: AuthService): Hono<{ Bindings: AppEnv }> {
  const router = new Hono<{ Bindings: AppEnv }>();

  function baseUrl(c: import('hono').Context<{ Bindings: AppEnv }>): string {
    const url = new URL(c.req.url);
    return `${url.protocol}//${url.host}`;
  }

  router.get('/authorize', async (c) => {
    const parse = AuthorizeQuerySchema.safeParse(c.req.query());
    if (!parse.success) {
      const redirectUri = c.req.query('redirect_uri');
      if (redirectUri) {
        const url = new URL(redirectUri);
        url.searchParams.set('error', 'invalid_request');
        const state = c.req.query('state');
        if (state) url.searchParams.set('state', state);
        return c.redirect(url.toString());
      }
      return c.json({ error: 'invalid_request' }, 400);
    }
    const sessionToken = getCookie(c, 'pmos_session');
    const result = await oauth.authorize(baseUrl(c), parse.data, sessionToken ?? undefined);
    return c.redirect(result.redirect);
  });

  router.get('/continue', async (c) => {
    const reqId = c.req.query('req');
    if (!reqId) return c.text('Missing request id', 400);
    const sessionToken = getCookie(c, 'pmos_session');
    if (!sessionToken) {
      return c.redirect(`/auth/github/login?oauth_request=${encodeURIComponent(reqId)}`);
    }
    const result = await oauth.continueRequest(baseUrl(c), reqId, sessionToken);
    return c.redirect(result.redirect);
  });

  router.post('/token', async (c) => {
    let body: Record<string, unknown> = {};
    const contentType = c.req.header('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        body = await c.req.json<Record<string, unknown>>();
      } catch {
        return c.json({ error: 'invalid_request' }, 400);
      }
    } else {
      const form = await c.req.parseBody();
      body = Object.fromEntries(Object.entries(form));
    }
    const authHeader = c.req.header('Authorization');
    if (authHeader?.startsWith('Basic ')) {
      const decoded = atob(authHeader.slice(6));
      const [user, pass] = decoded.split(':');
      body.client_id = user;
      body.client_secret = pass;
    }
    const result = await oauth.token(body);
    if ('status' in result) {
      return c.json({ error: result.error }, result.status as 400 | 401);
    }
    return c.json(result);
  });

  return router;
}
