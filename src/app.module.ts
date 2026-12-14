import { Module, type DynamicModule } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import type { WorkbenchOptions } from '@basilos-ai/workbench-sdk';
import { WorkbenchModule } from '@basilos-ai/workbench-sdk/nestjs';
import { CampusAccessPolicy, DB_CONTEXT } from './authz/campus-access.policy.js';
import { ZodExceptionFilter } from './common/zod-exception.filter.js';
import { createDatabase, type DatabaseContext } from './db/database.js';
import { CampusService } from './domain/campus/campus.service.js';
import { CarbonService } from './domain/carbon/carbon.service.js';
import { EnergyAnalyticsService } from './domain/energy/energy-analytics.service.js';
import { KnowledgeRagService } from './domain/knowledge/knowledge-rag.service.js';
import { ReportService } from './domain/report/report.service.js';
import { CampusActionsController } from './workbench/action-campus.controller.js';
import { CarbonActionsController } from './workbench/action-carbon.controller.js';
import { EnergyActionsController } from './workbench/action-energy.controller.js';
import { KnowledgeActionsController } from './workbench/action-knowledge.controller.js';
import { ReportActionsController } from './workbench/action-report.controller.js';
import { HealthController } from './workbench/health.controller.js';
import { SCHNEIDER_SCOPE_NAMES } from './workbench/scope-names.js';

export interface AppConfig {
  workbench: WorkbenchOptions;
  applicationId: string;
  dbPath?: string;
  dbContext?: DatabaseContext;
}

@Module({})
export class AppModule {
  static register(config: AppConfig): DynamicModule {
    const dbCtx = config.dbContext ?? createDatabase(config.dbPath ?? ':memory:');
    return {
      module: AppModule,
      imports: [
        WorkbenchModule.forRoot({
          ...config.workbench,
          contractOnly: true,
          scopeNames: SCHNEIDER_SCOPE_NAMES,
        }),
      ],
      controllers: [
        HealthController,
        CampusActionsController,
        EnergyActionsController,
        CarbonActionsController,
        KnowledgeActionsController,
        ReportActionsController,
      ],
      providers: [
        { provide: APP_FILTER, useClass: ZodExceptionFilter },
        { provide: DB_CONTEXT, useValue: dbCtx },
        CampusAccessPolicy,
        CampusService,
        EnergyAnalyticsService,
        CarbonService,
        KnowledgeRagService,
        ReportService,
      ],
      exports: [DB_CONTEXT, CampusAccessPolicy],
    };
  }
}
