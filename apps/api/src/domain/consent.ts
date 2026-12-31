import { ForbiddenException } from '@nestjs/common';
import { and, consents, desc, eq, type Database } from '@linesfit/database';
import type { AuthUser } from '../common/types.js';
import { owned } from './queries.js';

/** 403 sem consentimento `ai_analysis` vigente (vale a decisão mais recente). */
export async function requireAiConsent(db: Database, user: AuthUser): Promise<void> {
  const [consent] = await db.select({ decision: consents.decision }).from(consents)
    .where(and(owned(consents, user), eq(consents.purpose, 'ai_analysis')))
    .orderBy(desc(consents.decidedAt), desc(consents.createdAt)).limit(1);
  if (consent?.decision !== 'granted') {
    throw new ForbiddenException('Autorize a análise por IA (consentimento ai_analysis) para analisar refeições.');
  }
}
