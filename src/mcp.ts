import {
  McpServer,
  ToolAnnotations,
  WebStandardStreamableHTTPServerTransport,
  AuthInfo,
  requireBearerAuth,
  getOAuthProtectedResourceMetadataUrl,
} from '@modelcontextprotocol/server';
import { Context } from 'hono';
import { z } from 'zod';
import * as jose from 'jose';
import { AuthService } from './auth';
import { createRepository } from './db';
import { IMemoryRepository } from './repositories/types';
import { MemoryService } from './services/memory';
import { ContextService } from './services/context';
import { EmbeddingService } from './services/embedding';
import {
  AppEnv,
  AuthenticatedContext,
  ContextQueryInputSchema,
  CreateClientInputSchema,
  CreateMemoryInputSchema,
  SearchMemoryInputSchema,
  SensitivityLevel,
  UpdateMemoryInputSchema,
} from './types';

const READ_ANNOTATIONS: ToolAnnotations = {
  title: 'Read memory',
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
};

const WRITE_ANNOTATIONS: ToolAnnotations = {
  title: 'Write memory',
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
};

const DESTRUCTIVE_ANNOTATIONS: ToolAnnotations = {
  title: 'Delete memory',
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
};

const SENSITIVITY_ORDER: Record<SensitivityLevel, number> = {
  low: 0,
  medium: 1,
  high: 2,
  critical: 3,
};

class PmosTokenVerifier {
  constructor(
    private readonly env: AppEnv,
    private readonly baseUrl: string,
  ) {}

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    const secret = new TextEncoder().encode(this.env.JWT_SECRET);
    const appName = this.env.APP_NAME ?? 'personal-memory-os';
    const { payload } = await jose.jwtVerify(token, secret, {
      audience: appName,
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
      typeof maxSensitivity !== 'string' ||
      githubUserId.toString() !== this.env.ALLOWED_GITHUB_USER_ID
    ) {
      throw new Error('Invalid token payload');
    }

    const url = new URL('/mcp', this.baseUrl);
    return {
      token,
      clientId: typeof clientId === 'string' ? clientId : userId,
      scopes: scopes as string[],
      expiresAt: typeof payload.exp === 'number' ? payload.exp : undefined,
      resource: url,
      resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(url),
      extra: {
        userId,
        githubUserId,
        maxSensitivity,
      },
    };
  }
}

async function requireAuth(
  ctx: Context<{ Bindings: AppEnv }>,
  authService: AuthService,
): Promise<AuthenticatedContext | Response> {
  const ip = ctx.req.header('CF-Connecting-IP') ?? 'unknown';
  const allowed = await authService.checkRateLimit(ip);
  if (!allowed) {
    return ctx.text('Rate limit exceeded', 429 as const);
  }

  const url = new URL(ctx.req.url);
  const mcpUrl = new URL('/mcp', `${url.protocol}//${url.host}`);
  const gate = requireBearerAuth({
    verifier: new PmosTokenVerifier(ctx.env, `${url.protocol}//${url.host}`),
    expectedResource: mcpUrl,
    resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
  });

  const authInfo = await gate(ctx.req.raw);
  if (authInfo instanceof Response) return authInfo;

  return {
    userId: (authInfo.extra?.userId as string) ?? authInfo.clientId,
    githubUserId: (authInfo.extra?.githubUserId as number) ?? parseInt(ctx.env.ALLOWED_GITHUB_USER_ID, 10),
    scopes: authInfo.scopes as ('memory:read' | 'memory:write' | 'memory:admin')[],
    clientId: authInfo.clientId,
    isAdmin: authInfo.scopes.includes('memory:admin'),
    maxSensitivity: (authInfo.extra?.maxSensitivity as SensitivityLevel) ?? 'medium',
  };
}

function createMcpServer(
  repo: IMemoryRepository,
  authCtx: AuthenticatedContext,
  env: AppEnv,
): McpServer {
  const server = new McpServer({
    name: env.APP_NAME ?? 'personal-memory-os',
    version: '0.1.0',
  });
  const actor = authCtx.userId;
  const embeddingService = new EmbeddingService(env);
  const memoryService = new MemoryService(repo, actor, authCtx.clientId, embeddingService);
  const contextService = new ContextService(repo, actor, authCtx.clientId, embeddingService);

  function assertRead() {
    if (!authCtx.scopes.includes('memory:read') && !authCtx.isAdmin) {
      throw new Error('Insufficient scope: memory:read required');
    }
  }

  function assertWrite() {
    if (!authCtx.scopes.includes('memory:write') && !authCtx.isAdmin) {
      throw new Error('Insufficient scope: memory:write required');
    }
  }

  function assertAdmin() {
    if (!authCtx.isAdmin) {
      throw new Error('Insufficient scope: memory:admin required');
    }
  }

  function assertSensitivity(level: SensitivityLevel) {
    if (SENSITIVITY_ORDER[level] > SENSITIVITY_ORDER[authCtx.maxSensitivity]) {
      throw new Error(`Access denied for sensitivity level ${level}`);
    }
  }

  server.registerTool(
    'get_profile',
    {
      description: 'Returns the authorized identity and permissions of the caller.',
      inputSchema: z.object({}),
      annotations: READ_ANNOTATIONS,
    },
    () => ({
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify({
            userId: authCtx.userId,
            scopes: authCtx.scopes,
            maxSensitivity: authCtx.maxSensitivity,
            clientId: authCtx.clientId,
          }),
        },
      ],
    }),
  );

  server.registerTool(
    'get_memory',
    {
      description: 'Retrieve a single memory by id or by namespace/category/subcategory/logicalKey.',
      inputSchema: z.object({
        id: z.string().uuid().optional(),
        namespace: z.string().optional(),
        category: z.string().optional(),
        subcategory: z.string().optional(),
        logicalKey: z.string().optional(),
      }),
      annotations: READ_ANNOTATIONS,
    },
    async (args: { id?: string; namespace?: string; category?: string; subcategory?: string; logicalKey?: string }) => {
      assertRead();
      let memory = null;
      if (args.id) {
        memory = await memoryService.get(args.id);
      } else if (args.namespace && args.category && args.subcategory && args.logicalKey) {
        memory = await memoryService.getByKey(
          args.namespace,
          args.category,
          args.subcategory,
          args.logicalKey,
        );
      }
      if (!memory) {
        return { content: [{ type: 'text' as const, text: 'Memory not found' }], isError: true };
      }
      assertSensitivity(memory.sensitivityLevel);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(memory) }],
      };
    },
  );

  server.registerTool(
    'search_memory',
    {
      description: 'Search memories by metadata. Encrypted content is not searchable by text.',
      inputSchema: SearchMemoryInputSchema,
      annotations: READ_ANNOTATIONS,
    },
    async (args: {
      namespace?: string;
      category?: string;
      subcategory?: string;
      logicalKey?: string;
      tags?: string[];
      sensitivityLevel?: SensitivityLevel;
      status?: 'active' | 'archived' | 'forgotten';
      query?: string;
      limit: number;
      offset: number;
    }) => {
      assertRead();
      const result = await memoryService.search(args);
      const visible = result.items.filter(
        (m) => SENSITIVITY_ORDER[m.sensitivityLevel] <= SENSITIVITY_ORDER[authCtx.maxSensitivity],
      );
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ items: visible, total: result.total }) }],
      };
    },
  );

  server.registerTool(
    'get_context',
    {
      description: 'Get relevant context memories for a query, respecting a token budget.',
      inputSchema: ContextQueryInputSchema,
      annotations: READ_ANNOTATIONS,
    },
    async (args: {
      query: string;
      namespace?: string;
      categories?: string[];
      tags?: string[];
      maxTokens: number;
      sensitivityLevel?: SensitivityLevel;
    }) => {
      assertRead();
      const result = await contextService.getContext(args, authCtx.maxSensitivity);
      return {
        content: [
          {
            type: 'text' as const,
            text: JSON.stringify({
              memories: result.memories,
              totalTokens: result.totalTokens,
              totalCandidates: result.totalCandidates,
            }),
          },
        ],
      };
    },
  );

  server.registerTool(
    'save_memory',
    {
      description: 'Save a new memory. Fails if a memory with the same logical key exists unless updateIfExists is true.',
      inputSchema: CreateMemoryInputSchema.extend({ updateIfExists: z.boolean().optional() }),
      annotations: WRITE_ANNOTATIONS,
    },
    async (args: {
      namespace: string;
      category: string;
      subcategory: string;
      logicalKey: string;
      title: string;
      content: string | Record<string, unknown>;
      tags: string[];
      source: string;
      sensitivityLevel: SensitivityLevel;
      confidenceLevel: number;
      validUntil: string | null;
      status: 'active' | 'archived' | 'forgotten';
      relationships?: string[];
      updateIfExists?: boolean;
    }) => {
      assertWrite();
      assertSensitivity(args.sensitivityLevel);
      const { updateIfExists, ...input } = args;
      const event = await memoryService.create({ ...input, updateIfExists });
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(event) }],
      };
    },
  );

  server.registerTool(
    'update_memory',
    {
      description: 'Update an existing memory by id. Provide updateReason especially for sensitive or high-confidence memories.',
      inputSchema: UpdateMemoryInputSchema.extend({ id: z.string().uuid() }),
      annotations: WRITE_ANNOTATIONS,
    },
    async (args: {
      id: string;
      title?: string;
      content?: string | Record<string, unknown>;
      tags?: string[];
      source?: string;
      sensitivityLevel?: SensitivityLevel;
      confidenceLevel?: number;
      validUntil?: string | null;
      status?: 'active' | 'archived' | 'forgotten';
      relationships?: string[];
      updateReason?: string;
    }) => {
      assertWrite();
      const { id, ...input } = args;
      const event = await memoryService.update(id, input);
      assertSensitivity(event.memory.sensitivityLevel);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify(event) }],
      };
    },
  );

  server.registerTool(
    'forget_memory',
    {
      description: 'Mark a memory as forgotten (soft delete). Destructive operation.',
      inputSchema: z.object({ id: z.string().uuid() }),
      annotations: DESTRUCTIVE_ANNOTATIONS,
    },
    async (args: { id: string }) => {
      assertWrite();
      await memoryService.forget(args.id);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ success: true }) }],
      };
    },
  );

  server.registerTool(
    'list_categories',
    {
      description: 'List distinct categories in the memory store.',
      inputSchema: z.object({ namespace: z.string().optional() }),
      annotations: READ_ANNOTATIONS,
    },
    async (args: { namespace?: string }) => {
      assertRead();
      const result = args.namespace
        ? await repo.searchMemories({ namespace: args.namespace, limit: 1000, offset: 0 })
        : await repo.searchMemories({ limit: 1000, offset: 0 });
      const categories = [...new Set(result.items.map((m) => m.category))];
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ categories }) }],
      };
    },
  );

  server.registerTool(
    'list_memories',
    {
      description: 'List memories with pagination and optional filters.',
      inputSchema: SearchMemoryInputSchema,
      annotations: READ_ANNOTATIONS,
    },
    async (args: {
      namespace?: string;
      category?: string;
      subcategory?: string;
      logicalKey?: string;
      tags?: string[];
      sensitivityLevel?: SensitivityLevel;
      status?: 'active' | 'archived' | 'forgotten';
      query?: string;
      limit: number;
      offset: number;
    }) => {
      assertRead();
      const result = await memoryService.search(args);
      const visible = result.items.filter(
        (m) => SENSITIVITY_ORDER[m.sensitivityLevel] <= SENSITIVITY_ORDER[authCtx.maxSensitivity],
      );
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ items: visible, total: result.total }) }],
      };
    },
  );

  server.registerTool(
    'get_memory_history',
    {
      description: 'Get the version history of a memory.',
      inputSchema: z.object({ id: z.string().uuid() }),
      annotations: READ_ANNOTATIONS,
    },
    async (args: { id: string }) => {
      assertRead();
      const versions = await memoryService.getHistory(args.id);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ versions }) }],
      };
    },
  );

  server.registerTool(
    'add_relationship',
    {
      description: 'Create a relationship between two memories.',
      inputSchema: z.object({
        sourceId: z.string().uuid(),
        targetId: z.string().uuid(),
        type: z.string().optional(),
      }),
      annotations: WRITE_ANNOTATIONS,
    },
    async (args: { sourceId: string; targetId: string; type?: string }) => {
      assertWrite();
      await memoryService.addRelationship(args.sourceId, args.targetId, args.type);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ success: true }) }],
      };
    },
  );

  server.registerTool(
    'create_client',
    {
      description: 'Create a new authorized MCP client (admin only).',
      inputSchema: CreateClientInputSchema,
      annotations: WRITE_ANNOTATIONS,
    },
    async (args: {
      name: string;
      description?: string;
      scopes: ('memory:read' | 'memory:write' | 'memory:admin')[];
      maxSensitivity: SensitivityLevel;
      allowedNamespaces?: string[];
    }) => {
      assertAdmin();
      const client = await memoryService.createClient(args);
      return {
        content: [{ type: 'text' as const, text: JSON.stringify({ client }) }],
      };
    },
  );

  return server;
}

export async function handleMcpRequest(
  ctx: Context<{ Bindings: AppEnv }>,
  parsedBody?: unknown,
): Promise<Response> {
  const authService = new AuthService(ctx.env);
  const authResult = await requireAuth(ctx, authService);
  if (authResult instanceof Response) return authResult;

  const repo = await createRepository(ctx.env);

  const server = createMcpServer(repo, authResult, ctx.env);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);

  const authInfo: AuthInfo = {
    token: ctx.req.header('Authorization')?.slice(7) ?? '',
    clientId: authResult.clientId ?? authResult.userId,
    scopes: [...authResult.scopes, `sensitivity:${authResult.maxSensitivity}`],
  };

  return transport.handleRequest(ctx.req.raw, {
    parsedBody,
    authInfo,
  });
}
