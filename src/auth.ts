import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { AppEnv, AuthenticatedContext, ClientScope, SensitivityLevel } from './types';
import * as jose from 'jose';

const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
const OAUTH_STATE_TTL_SECONDS = 600; // 10 minutos
const RATE_LIMIT_WINDOW_SECONDS = 60;
const RATE_LIMIT_MAX_REQUESTS = 60;

const SENSITIVITY_ORDER: Record<SensitivityLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

export type AuthEnv = AppEnv;

export type AuthResult =
  | { success: true; context: AuthenticatedContext }
  | { success: false; error: string; status: number };

export class AuthService {
  constructor(private readonly env: AuthEnv) {}

  private appName(): string {
    return this.env.APP_NAME ?? 'personal-memory-os';
  }

  async createLoginUrl(
    baseUrl: string,
    redirectPath = '/web',
    oauthRequestId?: string,
  ): Promise<{ url: string; state: string }> {
    const state = this.generateSecret(32);
    const { clientId, redirectUri } = this.githubConfig(baseUrl);

    await this.env.AUTH_KV.put(
      `oauth:state:${state}`,
      JSON.stringify({ redirectPath, oauthRequestId }),
      { expirationTtl: OAUTH_STATE_TTL_SECONDS },
    );

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      state,
      scope: 'read:user user:email',
    });
    return { url: `https://github.com/login/oauth/authorize?${params.toString()}`, state };
  }

  async handleCallback(
    baseUrl: string,
    code: string,
    state: string,
  ): Promise<{ token: string; redirectPath: string; oauthRequestId?: string } | null> {
    const stored = await this.env.AUTH_KV.get(`oauth:state:${state}`);
    if (!stored) return null;
    await this.env.AUTH_KV.delete(`oauth:state:${state}`);

    const { redirectPath, oauthRequestId } = JSON.parse(stored) as {
      redirectPath: string;
      oauthRequestId?: string;
    };
    const { clientId, clientSecret, redirectUri } = this.githubConfig(baseUrl);

    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const tokenData: { access_token?: string; error?: string } = await tokenRes.json();
    if (!tokenData.access_token) return null;

    const userRes = await fetch('https://api.github.com/user', {
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': this.appName(),
        'X-GitHub-Api-Version': '2022-11-28',
      },
    });
    if (!userRes.ok) return null;
    const user: { id: number; login: string } = await userRes.json();

    if (user.id.toString() !== this.env.ALLOWED_GITHUB_USER_ID) {
      return null;
    }

    const token = await this.issueToken({
      userId: `github:${user.id}`,
      githubUserId: user.id,
      scopes: ['memory:read', 'memory:write', 'memory:admin'],
      clientId: null,
      isAdmin: true,
      maxSensitivity: 'critical',
    });

    return { token, redirectPath, oauthRequestId };
  }

  async issueAccessToken(context: AuthenticatedContext): Promise<string> {
    return this.issueToken(context);
  }

  async verifyToken(token: string): Promise<AuthResult> {
    try {
      const secret = new TextEncoder().encode(this.env.JWT_SECRET);
      const { payload } = await jose.jwtVerify(token, secret, {
        audience: this.appName(),
        issuer: this.appName(),
      });

      const userId = payload.sub;
      const githubUserId = payload.github_id;
      const scopes = payload.scopes;
      const clientId = payload.client_id;
      const maxSensitivity = payload.max_sensitivity;

      if (
        typeof userId !== 'string' ||
        typeof githubUserId !== 'number' ||
        !Array.isArray(scopes) ||
        typeof maxSensitivity !== 'string'
      ) {
        return { success: false, error: 'Invalid token payload', status: 401 };
      }

      if (githubUserId.toString() !== this.env.ALLOWED_GITHUB_USER_ID) {
        return { success: false, error: 'User not authorized', status: 403 };
      }

      return {
        success: true,
        context: {
          userId,
          githubUserId,
          scopes: scopes as ClientScope[],
          clientId: typeof clientId === 'string' ? clientId : null,
          isAdmin: (scopes as string[]).includes('memory:admin'),
          maxSensitivity: maxSensitivity as SensitivityLevel,
        },
      };
    } catch {
      return { success: false, error: 'Invalid or expired token', status: 401 };
    }
  }

  async issueClientToken(
    clientId: string,
    requestedScopes: ClientScope[],
  ): Promise<string | null> {
    // Client tokens are issued via admin API only; this method signs a token for an existing client.
    const repo = await this.repository();
    const client = await repo.getClient(clientId);
    if (!client || client.revokedAt) return null;

    const granted = requestedScopes.filter((s) => client.scopes.includes(s));
    if (granted.length === 0) return null;

    return this.issueToken({
      userId: `github:${this.env.ALLOWED_GITHUB_USER_ID}`,
      githubUserId: parseInt(this.env.ALLOWED_GITHUB_USER_ID, 10),
      scopes: granted,
      clientId: client.id,
      isAdmin: granted.includes('memory:admin'),
      maxSensitivity: client.maxSensitivity,
    });
  }

  async checkRateLimit(identifier: string): Promise<boolean> {
    const key = `rate:${identifier}`;
    const current = await this.env.AUTH_KV.get(key);
    const count = current ? parseInt(current, 10) : 0;
    if (count >= RATE_LIMIT_MAX_REQUESTS) return false;
    await this.env.AUTH_KV.put(key, (count + 1).toString(), {
      expirationTtl: RATE_LIMIT_WINDOW_SECONDS,
    });
    return true;
  }

  hasScope(ctx: AuthenticatedContext, scope: ClientScope): boolean {
    return ctx.scopes.includes(scope) || ctx.isAdmin;
  }

  canAccessSensitivity(ctx: AuthenticatedContext, level: SensitivityLevel): boolean {
    return SENSITIVITY_ORDER[level] <= SENSITIVITY_ORDER[ctx.maxSensitivity];
  }

  private githubConfig(baseUrl: string) {
    return {
      clientId: this.env.GITHUB_CLIENT_ID,
      clientSecret: this.env.GITHUB_CLIENT_SECRET,
      redirectUri: `${baseUrl}/auth/github/callback`,
    };
  }

  private generateSecret(length: number): string {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return btoa(String.fromCharCode(...bytes)).replace(/[^a-zA-Z0-9]/g, '').slice(0, length);
  }

  private async issueToken(ctx: Omit<AuthenticatedContext, 'isAdmin'> & { isAdmin: boolean }): Promise<string> {
    const secret = new TextEncoder().encode(this.env.JWT_SECRET);
    const scopes: string[] = (ctx.scopes as string[]).includes('mcp')
      ? ctx.scopes.map((s) => s)
      : [...ctx.scopes, 'mcp'];
    return new jose.SignJWT({
      github_id: ctx.githubUserId,
      scopes,
      client_id: ctx.clientId,
      max_sensitivity: ctx.maxSensitivity,
    })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(ctx.userId)
      .setAudience(this.appName())
      .setIssuer(this.appName())
      .setIssuedAt()
      .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
      .sign(secret);
  }

  private async repository() {
    const { createRepository } = await import('./db');
    return createRepository(this.env);
  }
}

export function createAuthRouter(auth: AuthService): Hono<{ Bindings: AuthEnv }> {
  const router = new Hono<{ Bindings: AuthEnv }>();

  router.get('/github/login', async (c) => {
    const redirectPath = c.req.query('redirect') ?? '/web';
    const oauthRequestId = c.req.query('oauth_request') ?? undefined;
    const url = new URL(c.req.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const { url: redirectUrl } = await auth.createLoginUrl(baseUrl, redirectPath, oauthRequestId);
    return c.redirect(redirectUrl);
  });

  router.get('/github/callback', async (c) => {
    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!code || !state) return c.text('Missing OAuth parameters', 400);

    const url = new URL(c.req.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    const result = await auth.handleCallback(baseUrl, code, state);
    if (!result) {
      console.log('[auth] callback failed: handleCallback returned null');
      return c.text('Authentication failed', 401);
    }

    console.log('[auth] callback success for user', result.token.slice(0, 10) + '...');

    if (result.oauthRequestId) {
      return c.redirect(`/oauth/continue?req=${encodeURIComponent(result.oauthRequestId)}`);
    }

    setCookie(c, 'pmos_session', result.token, {
      httpOnly: true,
      secure: true,
      sameSite: 'None',
      path: '/',
      maxAge: TOKEN_TTL_SECONDS,
    });

    return c.redirect(result.redirectPath);
  });

  router.post('/logout', (c) => {
    deleteCookie(c, 'pmos_session', { path: '/' });
    return c.json({ success: true });
  });

  router.get('/me', async (c) => {
    const token = getCookie(c, 'pmos_session');
    if (!token) {
      console.log('[auth] /me: no pmos_session cookie found');
      return c.json({ authenticated: false }, 401 as const);
    }
    console.log('[auth] /me: cookie found, verifying');
    const result = await auth.verifyToken(token);
    if (!result.success) {
      console.log('[auth] /me: token verification failed:', result.error);
      return c.json({ authenticated: false, error: result.error }, result.status as 401 | 403);
    }
    console.log('[auth] /me: authenticated');
    return c.json({ authenticated: true, userId: result.context.userId, scopes: result.context.scopes });
  });

  return router;
}

export async function extractAuth(
  auth: AuthService,
  request: Request,
): Promise<AuthResult> {
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    return auth.verifyToken(authHeader.slice(7));
  }
  return { success: false, error: 'Missing authorization', status: 401 };
}
