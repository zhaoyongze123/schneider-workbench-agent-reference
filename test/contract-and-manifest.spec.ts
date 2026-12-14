import { readFileSync } from 'node:fs';
import { Test } from '@nestjs/testing';
import { describe, expect, it } from 'vitest';
import { parse as parseYaml } from 'yaml';
import { WorkbenchRegistry } from '@basilos-ai/workbench-sdk/nestjs';
import { AppModule } from '../src/app.module.js';
import { createDatabase } from '../src/db/database.js';
import { buildSchneiderOpenApiContract } from '../src/workbench/contract.js';

describe('OpenAPI Contract & Plugin Manifest Parity', () => {
  it('keeps WorkbenchRegistry, OpenAPI contract, and manifest.yaml 100% synchronized', async () => {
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
    const openApi = buildSchneiderOpenApiContract(registry);
    const yamlDoc = parseYaml(
      readFileSync('plugin/Schneider_Campus_app_v1.0.0/manifest.yaml', 'utf8'),
    ) as { actions: Array<{ key: string; url: string; method: string; requiredScopes: string[] }> };

    expect(runtimeManifest.apis.length).toBe(7);
    expect(Object.keys(openApi.paths ?? {}).length).toBe(7);
    expect(yamlDoc.actions.length).toBe(7);

    for (const api of runtimeManifest.apis) {
      const yamlAction = yamlDoc.actions.find((a) => a.key === api.id);
      expect(yamlAction).toBeDefined();
      expect(yamlAction!.url.replace('{{base}}', '')).toBe(api.path);
      expect(yamlAction!.method).toBe(api.method);
      expect(yamlAction!.requiredScopes).toEqual(api.scopes);
    }

    await moduleRef.close();
  });
});
