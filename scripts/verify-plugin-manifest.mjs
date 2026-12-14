import 'reflect-metadata';
import { readFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { parse as parseYaml } from 'yaml';
import { WorkbenchRegistry } from '@basilos-ai/workbench-sdk/nestjs';
import { AppModule } from '../dist/app.module.js';
import { createDatabase } from '../dist/db/database.js';

const manifestPath = 'plugin/Schneider_Campus_app_v1.0.0/manifest.yaml';
const manifestDoc = parseYaml(readFileSync(manifestPath, 'utf8'));

const moduleRef = await Test.createTestingModule({
  imports: [
    AppModule.register({
      workbench: {
        url: 'http://127.0.0.1:8080',
        audience: 'schneider-campus-api',
        allowInsecureLocalhost: true,
      },
      applicationId: '201',
      dbContext: createDatabase(':memory:'),
    }),
  ],
}).compile();
await moduleRef.init();

const registry = moduleRef.get(WorkbenchRegistry);
const runtimeManifest = registry.getManifest();

const runtimeById = new Map(runtimeManifest.apis.map((a) => [a.id, a]));
const yamlByKey = new Map((manifestDoc.actions ?? []).map((a) => [a.key, a]));

const errors = [];
if (runtimeById.size !== yamlByKey.size) {
  errors.push(`Action count mismatch: runtime=${runtimeById.size}, yaml=${yamlByKey.size}`);
}

for (const [id, api] of runtimeById.entries()) {
  const y = yamlByKey.get(id);
  if (!y) {
    errors.push(`Missing action in manifest.yaml: ${id}`);
    continue;
  }
  const yPath = String(y.url).replace('{{base}}', '');
  if (yPath !== api.path) errors.push(`${id} path mismatch: ${yPath} !== ${api.path}`);
  if (y.method !== api.method) errors.push(`${id} method mismatch: ${y.method} !== ${api.method}`);
  if (y.identityMode !== api.identities[0]) {
    errors.push(`${id} identityMode mismatch: ${y.identityMode} !== ${api.identities.join(',')}`);
  }
  const yScopes = [...(y.requiredScopes ?? [])].sort().join(',');
  const rScopes = [...api.scopes].sort().join(',');
  if (yScopes !== rScopes) errors.push(`${id} scopes mismatch: ${yScopes} !== ${rScopes}`);
}

await moduleRef.close();

if (errors.length > 0) {
  console.error('Manifest parity check FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log(`Manifest parity OK: ${runtimeById.size} Actions verified against ${manifestPath}`);
