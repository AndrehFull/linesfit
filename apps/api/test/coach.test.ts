import { coachMessageSchema, coachNoteSchema, coachProposalSchema, decideProposalResponseSchema } from '@linesfit/contracts';
import { coachMessages, coachNotes, coachProposals } from '@linesfit/database';
import { z } from 'zod';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerUser, testDb, userRow, useTestApp, type Agent } from './helpers.js';

const ctx = useTestApp({ beforeAll, afterAll });
let agent: Agent;
const messageIds: string[] = [];
let proposalId: string;
let noteId: string;

beforeAll(async () => {
  const u = await registerUser(ctx.app, 'Coach');
  agent = u.agent;
  const user = await userRow(u.me.id);
  const owner = { tenantId: user.tenantId, userId: user.id };
  const base = Date.parse('2026-12-01T10:00:00Z');
  for (let i = 0; i < 5; i++) {
    const [m] = await testDb.db.insert(coachMessages).values({
      ...owner, role: i % 2 === 0 ? 'coach' : 'user', trigger: i % 2 === 0 ? 'daily_briefing' : 'user_message',
      content: `mensagem ${i}`, createdAt: new Date(base + i * 60_000),
    }).returning();
    messageIds.push(m!.id);
  }
  const [p] = await testDb.db.insert(coachProposals).values({
    ...owner, kind: 'swap_exercise', title: 'Trocar supino', rationale: 'Estagnação há 3 semanas', evidence: ['e1RM estável'],
    payload: { type: 'swap_exercise', dayKey: 'A', fromExerciseId: 'bench_press', toExerciseId: 'db_bench_press' },
  }).returning();
  proposalId = p!.id;
  await testDb.db.insert(coachProposals).values({
    ...owner, kind: 'deload', title: 'Semana leve', rationale: 'RPE alto', payload: { type: 'deload' }, status: 'accepted', decidedAt: new Date(),
  });
  const [n] = await testDb.db.insert(coachNotes).values({ ...owner, category: 'injury', content: 'Dor no ombro direito em supino' }).returning();
  noteId = n!.id;
});

describe('coach (leitura, propostas, memória)', () => {
  it('lista mensagens com paginação (ordem cronológica)', async () => {
    const page1 = z.array(coachMessageSchema).parse((await agent.get('/v1/coach/messages?limit=2')).body);
    expect(page1.map((m) => m.content)).toEqual(['mensagem 3', 'mensagem 4']);

    const page2 = z.array(coachMessageSchema).parse((await agent.get(`/v1/coach/messages?limit=2&before=${page1[0]!.id}`)).body);
    expect(page2.map((m) => m.content)).toEqual(['mensagem 1', 'mensagem 2']);

    const byDate = z.array(coachMessageSchema).parse(
      (await agent.get(`/v1/coach/messages?before=${encodeURIComponent(page2[0]!.createdAt)}`)).body,
    );
    expect(byDate.map((m) => m.content)).toEqual(['mensagem 0']);

    const all = z.array(coachMessageSchema).parse((await agent.get('/v1/coach/messages')).body);
    expect(all).toHaveLength(5);
    expect(all.every((m) => m.readAt === null)).toBe(true);
  });

  it('marca mensagens como lidas (específicas e todas)', async () => {
    const some = await agent.post('/v1/coach/messages/read').send({ ids: [messageIds[0]] });
    expect(some.status).toBe(200);
    expect(some.body).toEqual({ updated: 1 });
    const rest = await agent.post('/v1/coach/messages/read').send({});
    expect(rest.body).toEqual({ updated: 4 });
    const all = z.array(coachMessageSchema).parse((await agent.get('/v1/coach/messages')).body);
    expect(all.every((m) => m.readAt !== null)).toBe(true);
  });

  it('lista propostas por status e rejeita', async () => {
    const all = z.array(coachProposalSchema).parse((await agent.get('/v1/coach/proposals')).body);
    expect(all).toHaveLength(2);
    const pending = z.array(coachProposalSchema).parse((await agent.get('/v1/coach/proposals?status=pending')).body);
    expect(pending.map((p) => p.id)).toEqual([proposalId]);

    const res = await agent.post(`/v1/coach/proposals/${proposalId}/reject`);
    expect(res.status).toBe(200);
    const decided = decideProposalResponseSchema.parse(res.body);
    expect(decided.proposal.status).toBe('rejected');
    expect(decided.proposal.decidedAt).not.toBeNull();
    expect(decided.plan).toBeNull();

    expect((await agent.post(`/v1/coach/proposals/${proposalId}/reject`)).status).toBe(409);
    expect((await agent.post(`/v1/coach/proposals/${proposalId}/accept`)).status).toBe(501);
  });

  it('lista e apaga notas de memória', async () => {
    const notes = z.array(coachNoteSchema).parse((await agent.get('/v1/coach/notes')).body);
    expect(notes.map((n) => n.id)).toEqual([noteId]);
    expect((await agent.delete(`/v1/coach/notes/${noteId}`)).status).toBe(204);
    expect((await agent.delete(`/v1/coach/notes/${noteId}`)).status).toBe(404);
    expect((await agent.get('/v1/coach/notes')).body).toEqual([]);
  });
});
