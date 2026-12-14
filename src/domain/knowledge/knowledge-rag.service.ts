import { Inject, Injectable } from '@nestjs/common';
import { CampusAccessPolicy, DB_CONTEXT, type ResolvedCampusUser } from '../../authz/campus-access.policy.js';
import type { DatabaseContext } from '../../db/database.js';
import { knowledgeChunks, knowledgeDocs } from '../../db/schema.js';

function tokenize(text: string): string[] {
  const ascii = text.toLowerCase().match(/[a-z0-9_-]{2,}/g) ?? [];
  const cjkRuns = text.match(/[\u4e00-\u9fff]{2,}/g) ?? [];
  const cjkBigrams: string[] = [];
  for (const run of cjkRuns) {
    cjkBigrams.push(run);
    for (let i = 0; i < run.length - 1; i++) {
      cjkBigrams.push(run.slice(i, i + 2));
    }
  }
  return Array.from(new Set([...ascii, ...cjkBigrams]));
}

@Injectable()
export class KnowledgeRagService {
  constructor(
    @Inject(DB_CONTEXT) private readonly dbCtx: DatabaseContext,
    private readonly policy: CampusAccessPolicy,
  ) {}

  searchKnowledge(
    user: ResolvedCampusUser,
    input: {
      query: string;
      category?: 'ems_policy' | 'hvac_manual' | 'meter_spec' | 'carbon_standard';
      buildingId?: string;
      topK?: number;
    },
  ) {
    const startedAt = Date.now();
    if (input.buildingId) {
      this.policy.assertBuildingAccess(
        user,
        input.buildingId,
        'schneider.knowledge.search',
        startedAt,
      );
    }

    const topK = Math.min(Math.max(input.topK ?? 3, 1), 10);
    const docs = this.dbCtx.db.select().from(knowledgeDocs).all();
    const docById = new Map(docs.map((d) => [d.id, d]));
    const allChunks = this.dbCtx.db.select().from(knowledgeChunks).all();

    // FTS5 match scores when query has valid tokens
    const ftsScoreByChunk = new Map<string, number>();
    const safeTerms = input.query
      .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter((t) => t.length >= 2)
      .slice(0, 8);

    if (safeTerms.length > 0) {
      const matchExpr = safeTerms.map((t) => `"${t}"`).join(' OR ');
      try {
        const ftsRows = this.dbCtx.sqlite
          .prepare(
            'SELECT chunk_id, bm25(knowledge_chunks_fts) AS rank FROM knowledge_chunks_fts WHERE knowledge_chunks_fts MATCH ? LIMIT 20',
          )
          .all(matchExpr) as Array<{ chunk_id: string; rank: number }>;
        for (const r of ftsRows) {
          ftsScoreByChunk.set(r.chunk_id, Math.max(0.1, 1 / (1 + Math.abs(r.rank))));
        }
      } catch {
        // Ignore FTS syntax edge cases and rely on bigram overlap
      }
    }

    const queryTokens = tokenize(input.query);
    const ranked = allChunks
      .map((chunk) => {
        const doc = docById.get(chunk.docId);
        if (!doc) return null;
        if (input.category && doc.category !== input.category) return null;
        if (input.buildingId && doc.buildingId && doc.buildingId !== input.buildingId) return null;
        // Strict document-level ACL: building-scoped docs require building access
        if (doc.buildingId && !user.accessibleBuildingIds.includes(doc.buildingId)) return null;

        const haystack = `${doc.title} ${chunk.sectionTitle} ${chunk.content} ${chunk.keywords}`.toLowerCase();
        const overlapCount = queryTokens.filter((t) => haystack.includes(t)).length;
        const ftsScore = ftsScoreByChunk.get(chunk.id) ?? 0;
        const score = Number((overlapCount * 0.35 + ftsScore).toFixed(3));
        if (ftsScore === 0 && overlapCount < 2) return null;
        if (score < 0.6) return null;

        return {
          docCode: doc.docCode,
          title: doc.title,
          category: doc.category,
          version: doc.version,
          buildingScope: doc.buildingId ?? 'campus_wide',
          sectionTitle: chunk.sectionTitle,
          score,
          excerpt: chunk.content,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);

    const evidenceStatus = ranked.length > 0 ? 'grounded' : 'insufficient_evidence';

    this.policy.recordAudit({
      actorWorkbenchId: user.workbenchUserId,
      actorUserId: user.id,
      actionId: 'schneider.knowledge.search',
      resourceType: 'knowledge_base',
      resourceId: input.query.slice(0, 64),
      decision: 'allow',
      reason: `${evidenceStatus}:${ranked.length}`,
      latencyMs: Date.now() - startedAt,
    });

    return {
      query: input.query,
      evidenceStatus,
      totalHits: ranked.length,
      citations: ranked,
      ...(ranked.length === 0
        ? {
            guidance:
              '知识库中未检索到与该问题直接相关的受控文档片段，请勿基于常识猜测，建议补充查询关键词或联系园区运维团队。',
          }
        : {}),
    };
  }
}
