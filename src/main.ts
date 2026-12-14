import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { createDatabase } from './db/database.js';
import { seedCampusDatabase } from './db/seed.js';
import { loadWorkbenchConfig } from './workbench/config.js';

async function bootstrap() {
  const wbConfig = loadWorkbenchConfig(process.env);
  const dbPath = process.env.SCHNEIDER_DB_PATH ?? './data/schneider-campus.sqlite';
  const dbCtx = createDatabase(dbPath);

  if (process.env.SCHNEIDER_SEED_DEMO !== 'false') {
    seedCampusDatabase(dbCtx);
  }

  const app = await NestFactory.create(
    AppModule.register({
      workbench: wbConfig.workbench,
      applicationId: wbConfig.applicationId,
      dbContext: dbCtx,
    }),
  );

  const port = Number(process.env.PORT ?? 3210);
  await app.listen(port, '127.0.0.1');
  console.log(`Schneider Campus Agent Reference listening on http://127.0.0.1:${port}`);
}

bootstrap().catch((err) => {
  console.error(err);
  process.exit(1);
});
