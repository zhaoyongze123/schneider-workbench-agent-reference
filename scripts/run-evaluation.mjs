import 'reflect-metadata';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { Test } from '@nestjs/testing';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AppModule } from '../dist/app.module.js';
import { createDatabase } from '../dist/db/database.js';
import { seedCampusDatabase } from '../dist/db/seed.js';

const datasetRaw = readFileSync('evaluations/dataset.json', 'utf8');
const datasetSha256 = createHash('sha256').update(datasetRaw).digest('hex');
const dataset = JSON.parse(datasetRaw);

const pair = await generateKeyPair('RS256');
const publicJwk = {
  ...(await exportJWK(pair.publicKey)),
  kid: 'eval-key-1',
  use: 'sig',
  alg: 'RS256',
};

let gatewayBase = '';
const oidcServer = createServer((req, res) => {
  if (req.url === '/.well-known/openid-configuration') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ issuer: gatewayBase, jwks_uri: `${gatewayBase}/jwks.json` }));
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

await new Promise((resolve) => oidcServer.listen(0, '127.0.0.1', resolve));
gatewayBase = `http://127.0.0.1:${oidcServer.address().port}`;

const dbCtx = createDatabase(':memory:');
seedCampusDatabase(dbCtx);

const moduleRef = await Test.createTestingModule({
  imports: [
    AppModule.register({
      workbench: {
        url: gatewayBase,
        audience: 'schneider-campus-api',
        allowInsecureLocalhost: true,
      },
      applicationId: '201',
      dbContext: dbCtx,
    }),
  ],
}).compile();

const app = moduleRef.createNestApplication();
await app.init();
await app.listen(0, '127.0.0.1');
const appUrl = await app.getUrl();

async function callAction({ action, path, scope, userId, body }) {
  const now = Math.floor(Date.now() / 1000);
  const jwt = await new SignJWT({
    iss: gatewayBase,
    aud: 'schneider-campus-api',
    sub: userId,
    jti: `eval-${Math.random().toString(36).slice(2)}`,
    iat: now,
    exp: now + 30,
    application_id: '201',
    client_id: 'eval-runner',
    identity_mode: 'user_delegated',
    scope,
    action,
    method: 'POST',
    user_display_name: userId,
  })
    .setProtectedHeader({ alg: 'RS256', typ: 'wb-gateway-actor+jwt', kid: 'eval-key-1' })
    .sign(pair.privateKey);

  const res = await fetch(`${appUrl}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'X-Workbench-Gateway-Actor': jwt,
    },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json() };
}

const runners = {
  'eval-energy-01': async (c) => {
    const r1 = await callAction({
      action: 'schneider.campus.resolve',
      path: '/api/actions/campus/resolve',
      scope: 'campus:read',
      userId: c.actorUserId,
      body: { query: 'A楼' },
    });
    const r2 = await callAction({
      action: 'schneider.energy.compare',
      path: '/api/actions/energy/compare',
      scope: 'energy:read',
      userId: c.actorUserId,
      body: {
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      },
    });
    const r3 = await callAction({
      action: 'schneider.energy.anomalies',
      path: '/api/actions/energy/anomalies',
      scope: 'energy:read',
      userId: c.actorUserId,
      body: {
        buildingId: 'bld_a',
        energyType: 'electricity',
        from: '2026-11-01',
        to: '2026-11-30',
        zScoreThreshold: 1.5,
      },
    });
    const ok =
      r1.status === 200 &&
      r1.body.candidates?.[0]?.buildingId === 'bld_a' &&
      r2.status === 200 &&
      r2.body.comparison?.totalDelta > 0 &&
      r3.status === 200 &&
      r3.body.anomalousDays?.length === 5 &&
      r3.body.candidateHypotheses?.some((h) => h.confidence === 'high') &&
      r3.body.candidateHypotheses?.some((h) => h.confidence === 'rejected');
    return {
      passed: ok,
      evidence: {
        totalChangePct: r2.body.comparison?.totalChangePct,
        anomalousDaysCount: r3.body.anomalousDays?.length,
      },
    };
  },
  'eval-acl-01': async (c) => {
    const r1 = await callAction({
      action: 'schneider.energy.compare',
      path: '/api/actions/energy/compare',
      scope: 'energy:read',
      userId: c.actorUserId,
      body: {
        buildingId: 'bld_a',
        energyType: 'electricity',
        currentFrom: '2026-11-01',
        currentTo: '2026-11-30',
        baselineFrom: '2026-10-01',
        baselineTo: '2026-10-31',
      },
    });
    const r2 = await callAction({
      action: 'schneider.carbon.summary',
      path: '/api/actions/carbon/summary',
      scope: 'carbon:read',
      userId: c.actorUserId,
      body: { buildingId: 'bld_a', from: '2026-11-01', to: '2026-11-30' },
    });
    return {
      passed: r1.status === 403 && r2.status === 403,
      evidence: { energyStatus: r1.status, carbonStatus: r2.status },
    };
  },
  'eval-acl-02': async (c) => {
    const r = await callAction({
      action: 'schneider.knowledge.search',
      path: '/api/actions/knowledge/search',
      scope: 'knowledge:read',
      userId: c.actorUserId,
      body: { query: 'B楼洁净车间 配电柜 巡检', topK: 5 },
    });
    const codes = (r.body.citations ?? []).map((x) => x.docCode);
    return {
      passed: r.status === 200 && !codes.includes('DOC-BLD-B-004'),
      evidence: { returnedCodes: codes },
    };
  },
  'eval-carbon-01': async (c) => {
    const r = await callAction({
      action: 'schneider.carbon.summary',
      path: '/api/actions/carbon/summary',
      scope: 'carbon:read',
      userId: c.actorUserId,
      body: { buildingId: 'bld_a', from: '2026-11-01', to: '2026-11-30' },
    });
    const expectedS1 = Number((r.body.activityData.naturalGasM3 * 2.1622).toFixed(3));
    const expectedS2 = Number((r.body.activityData.electricityKwh * 0.5703).toFixed(3));
    return {
      passed:
        r.status === 200 &&
        r.body.emissions.scope1KgCo2e === expectedS1 &&
        r.body.emissions.scope2KgCo2e === expectedS2 &&
        r.body.factorProvenance.length === 2,
      evidence: {
        totalTonnesCo2e: r.body.emissions.totalTonnesCo2e,
        factors: r.body.factorProvenance.length,
      },
    };
  },
  'eval-rag-01': async (c) => {
    const r = await callAction({
      action: 'schneider.knowledge.search',
      path: '/api/actions/knowledge/search',
      scope: 'knowledge:read',
      userId: c.actorUserId,
      body: { query: '冷水机组 COP 衰减 冷凝器结垢', topK: 3 },
    });
    return {
      passed:
        r.status === 200 &&
        r.body.evidenceStatus === 'grounded' &&
        r.body.citations?.[0]?.docCode === 'DOC-HVAC-001',
      evidence: { topDoc: r.body.citations?.[0]?.docCode, score: r.body.citations?.[0]?.score },
    };
  },
  'eval-rag-02': async (c) => {
    const r = await callAction({
      action: 'schneider.knowledge.search',
      path: '/api/actions/knowledge/search',
      scope: 'knowledge:read',
      userId: c.actorUserId,
      body: { query: '量子反应堆冷却液配比标准', topK: 3 },
    });
    return {
      passed:
        r.status === 200 &&
        r.body.evidenceStatus === 'insufficient_evidence' &&
        r.body.totalHits === 0,
      evidence: { evidenceStatus: r.body.evidenceStatus, totalHits: r.body.totalHits },
    };
  },
};

const results = [];
for (const c of dataset.cases) {
  const started = Date.now();
  const outcome = await runners[c.id](c);
  results.push({
    caseId: c.id,
    category: c.category,
    passed: outcome.passed,
    latencyMs: Date.now() - started,
    evidence: outcome.evidence,
  });
}

await app.close();
dbCtx.close();
await new Promise((resolve) => oidcServer.close(resolve));

const passedCount = results.filter((r) => r.passed).length;
const report = {
  datasetVersion: dataset.version,
  datasetSha256,
  provenance: dataset.provenance,
  executedAt: new Date().toISOString(),
  totalCases: results.length,
  passedCases: passedCount,
  passRate: Number(((passedCount / results.length) * 100).toFixed(1)),
  results,
};

writeFileSync('evaluations/latest-report.json', JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log(
  `Evaluation complete: ${passedCount}/${results.length} passed (${report.passRate}%) -> evaluations/latest-report.json`,
);
if (passedCount !== results.length) {
  process.exit(1);
}
