import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { CoachMessage, CoachNote, CoachProposal, DecideProposalResponse } from '@linesfit/contracts';
import { and, asc, coachMessages, coachNotes, coachProposals, desc, eq, inArray, isNull, lt, type Database, type SQL } from '@linesfit/database';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toCoachMessage, toCoachNote, toCoachProposal } from '../domain/mappers.js';
import { owned } from '../domain/queries.js';

export type ProposalStatus = CoachProposal['status'];

@Injectable()
export class CoachService {
  constructor(@InjectDb() private readonly db: Database) {}

  /**
   * Página de mensagens anteriores a `before` (ISO ou id de mensagem), em ordem cronológica
   * (antigas → recentes), para exibir direto no chat.
   */
  async listMessages(user: AuthUser, q: { limit: number; before?: string | undefined }): Promise<CoachMessage[]> {
    const conditions: SQL[] = [owned(coachMessages, user)];
    if (q.before) {
      const cursor = await this.resolveCursor(user, q.before);
      if (cursor) conditions.push(lt(coachMessages.createdAt, cursor));
    }
    const rows = await this.db.select().from(coachMessages).where(and(...conditions))
      .orderBy(desc(coachMessages.createdAt), desc(coachMessages.id)).limit(q.limit);
    return rows.reverse().map(toCoachMessage);
  }

  private async resolveCursor(user: AuthUser, before: string): Promise<Date | null> {
    if (/^[0-9a-f-]{36}$/i.test(before)) {
      const [row] = await this.db.select({ createdAt: coachMessages.createdAt }).from(coachMessages)
        .where(and(owned(coachMessages, user), eq(coachMessages.id, before))).limit(1);
      if (!row) throw new NotFoundException('Mensagem não encontrada.');
      return row.createdAt;
    }
    return new Date(before);
  }

  /** Marca como lidas as mensagens informadas, ou todas as não lidas. */
  async markRead(user: AuthUser, ids?: string[]): Promise<{ updated: number }> {
    const conditions: SQL[] = [owned(coachMessages, user), isNull(coachMessages.readAt)];
    if (ids && ids.length > 0) conditions.push(inArray(coachMessages.id, ids));
    const rows = await this.db.update(coachMessages).set({ readAt: new Date(), updatedAt: new Date() })
      .where(and(...conditions)).returning({ id: coachMessages.id });
    return { updated: rows.length };
  }

  async listProposals(user: AuthUser, status?: ProposalStatus): Promise<CoachProposal[]> {
    const conditions: SQL[] = [owned(coachProposals, user)];
    if (status) conditions.push(eq(coachProposals.status, status));
    const rows = await this.db.select().from(coachProposals).where(and(...conditions)).orderBy(desc(coachProposals.createdAt));
    return rows.map(toCoachProposal);
  }

  async rejectProposal(user: AuthUser, id: string): Promise<DecideProposalResponse> {
    const [current] = await this.db.select().from(coachProposals).where(and(owned(coachProposals, user), eq(coachProposals.id, id))).limit(1);
    if (!current) throw new NotFoundException('Proposta não encontrada.');
    if (current.status !== 'pending') throw new ConflictException('Esta proposta já foi decidida.');
    const now = new Date();
    const [row] = await this.db.update(coachProposals).set({ status: 'rejected', decidedAt: now, updatedAt: now })
      .where(and(owned(coachProposals, user), eq(coachProposals.id, id), eq(coachProposals.status, 'pending'))).returning();
    if (!row) throw new ConflictException('Esta proposta já foi decidida.');
    return { proposal: toCoachProposal(row), plan: null, targets: null };
  }

  async listNotes(user: AuthUser): Promise<CoachNote[]> {
    const rows = await this.db.select().from(coachNotes).where(owned(coachNotes, user)).orderBy(asc(coachNotes.createdAt));
    return rows.map(toCoachNote);
  }

  async deleteNote(user: AuthUser, id: string): Promise<void> {
    const rows = await this.db.delete(coachNotes).where(and(owned(coachNotes, user), eq(coachNotes.id, id))).returning({ id: coachNotes.id });
    if (rows.length === 0) throw new NotFoundException('Nota não encontrada.');
  }
}
