import 'reflect-metadata';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { Test } from '@nestjs/testing';
import { WorkbenchRegistry } from '@basilos-ai/workbench-sdk/nestjs';
import { AppModule } from '../dist/app.module.js';
import { createDatabase } from '../dist/db/database.js';
import { buildSchneiderOpenApiContract } from '../dist/workbench/contract.js';

function getArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

const outputPath = getArg('--output', 'docs/openapi-contract.json');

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
const contract = buildSchneiderOpenApiContract(registry);
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, JSON.stringify(contract, null, 2) + '\n', 'utf8');
console.log(
  `Exported OpenAPI contract (${Object.keys(contract.paths ?? {}).length} paths) -> ${outputPath}`,
);
await moduleRef.close();
