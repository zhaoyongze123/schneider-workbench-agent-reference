import { createServer, type Server } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module.js';
import { createDatabase, type DatabaseContext } from '../../src/db/database.js';
import { seedCampusDatabase } from '../../src/db/seed.js';

export interface GatewayFixture {
  baseUrl: string;
  audience: string;
  signActor: (options: {
    action: string;
    method?: string;
    scope: string;
    userId?: string;
    identityMode?: 'application' | 'user_delegated';
    expOffsetSeconds?: number;
    audience?: string;
  }) => Promise<string>;
  close: () => Promise<void>;
}

export async function startGatewayFixture(audience = 'schneider-campus-api'): Promise<GatewayFixture> {
  const pair = await generateKeyPair('RS256');
  const publicJwk = {
    ...(await exportJWK(pair.publicKey)),
    kid: 'schneider-test-key-1',
    use: 'sig',
    alg: 'RS256',
  };

  let baseUrl = '';

  const server: Server = createServer((req, res) => {
    if (req.url === '/.well-known/openid-configuration') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(
        JSON.stringify({
          issuer: baseUrl,
          jwks_uri: `${baseUrl}/jwks.json`,
          token_endpoint: `${baseUrl}/token`,
        }),
      );
      return;
    }
    if (req.url === '/jwks.json') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ keys: [publicJwk] }));
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind gateway fixture');
  }
  baseUrl = `http://127.0.0.1:${address.port}`;

  return {
    baseUrl,
    audience,
    signActor: async ({
      action,
      method = 'POST',
      scope,
      userId,
      identityMode = 'user_delegated',
      expOffsetSeconds = 30,
      audience: audOverride,
    }) => {
      const now = Math.floor(Date.now() / 1000);
      return new SignJWT({
        iss: baseUrl,
        aud: audOverride ?? audience,
        sub: userId ?? '201',
        jti: `jti-${Math.random().toString(36).slice(2)}`,
        iat: now,
        exp: now + expOffsetSeconds,
        application_id: '201',
        client_id: 'workbench-runtime',
        identity_mode: identityMode,
        scope,
        action,
        method,
        ...(userId ? { user_id: userId, user_display_name: userId } : {}),
      })
        .setProtectedHeader({
          alg: 'RS256',
          typ: 'wb-gateway-actor+jwt',
          kid: 'schneider-test-key-1',
        })
        .sign(pair.privateKey);
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export async function createTestApp(gateway: GatewayFixture): Promise<{
  app: INestApplication;
  dbCtx: DatabaseContext;
}> {
  const dbCtx = createDatabase(':memory:');
  seedCampusDatabase(dbCtx);

  const moduleRef = await Test.createTestingModule({
    imports: [
      AppModule.register({
        workbench: {
          url: gateway.baseUrl,
          audience: gateway.audience,
          allowInsecureLocalhost: true,
        },
        applicationId: '201',
        dbContext: dbCtx,
      }),
    ],
  }).compile();

  const app = moduleRef.createNestApplication();
  await app.init();
  return { app, dbCtx };
}
