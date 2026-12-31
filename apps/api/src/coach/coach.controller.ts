import { Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  coachMessageSchema, coachNoteSchema, coachProposalSchema, decideProposalResponseSchema, isoDateTime, markReadRequestSchema, markReadResponseSchema,
  sendCoachMessageRequestSchema, sendCoachMessageResponseSchema, uuidSchema,
  type CoachMessage, type CoachNote, type CoachProposal, type DecideProposalResponse, type MarkReadRequest, type MarkReadResponse,
  type SendCoachMessageRequest, type SendCoachMessageResponse,
} from '@linesfit/contracts';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import type { AuthUser } from '../common/types.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { CoachService } from './coach.service.js';

const messagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: z.union([isoDateTime, uuidSchema]).optional(),
});
const proposalsQuerySchema = z.object({ status: coachProposalSchema.shape.status.optional() });

@Controller('coach')
export class CoachController {
  constructor(private readonly coach: CoachService) {}

  @Get('messages')
  async messages(@CurrentUser() user: AuthUser, @Query(zodPipe(messagesQuerySchema)) q: z.infer<typeof messagesQuerySchema>): Promise<CoachMessage[]> {
    return coachMessageSchema.array().parse(await this.coach.listMessages(user, q));
  }

  /** Mensagem do usuário → coach (triagem de segurança, LLM ou offline). 201 com SendCoachMessageResponse. */
  @Post('messages')
  async send(@CurrentUser() user: AuthUser, @Body(zodPipe(sendCoachMessageRequestSchema)) body: SendCoachMessageRequest): Promise<SendCoachMessageResponse> {
    const outcome = await this.coach.run(user, 'user_message', { userText: body.text, ...(body.images?.length ? { images: body.images } : {}) });
    return sendCoachMessageResponseSchema.parse(outcome ?? { messages: [], proposals: [], mode: 'offline' });
  }

  /** Corpo opcional `{ ids?: uuid[] }`; sem ids marca todas as não lidas. */
  @Post('messages/read')
  @HttpCode(200)
  async markRead(@CurrentUser() user: AuthUser, @Body(zodPipe(markReadRequestSchema)) body: MarkReadRequest): Promise<MarkReadResponse> {
    return markReadResponseSchema.parse(await this.coach.markRead(user, body.ids));
  }

  @Get('proposals')
  async proposals(@CurrentUser() user: AuthUser, @Query(zodPipe(proposalsQuerySchema)) q: z.infer<typeof proposalsQuerySchema>): Promise<CoachProposal[]> {
    return coachProposalSchema.array().parse(await this.coach.listProposals(user, q.status));
  }

  /** Aplica a proposta (nova versão do plano ou novas metas). 200 com DecideProposalResponse. */
  @Post('proposals/:id/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<DecideProposalResponse> {
    return decideProposalResponseSchema.parse(await this.coach.acceptProposal(user, id));
  }

  @Post('proposals/:id/reject')
  @HttpCode(200)
  async reject(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<DecideProposalResponse> {
    return decideProposalResponseSchema.parse(await this.coach.rejectProposal(user, id));
  }

  @Get('notes')
  async notes(@CurrentUser() user: AuthUser): Promise<CoachNote[]> {
    return coachNoteSchema.array().parse(await this.coach.listNotes(user));
  }

  @Delete('notes/:id')
  @HttpCode(204)
  deleteNote(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> {
    return this.coach.deleteNote(user, id);
  }

  /** Revisão semanal manual (mesmo fluxo do cron de domingo 20:00). 409 sem entrevista. */
  @Post('weekly-review')
  @HttpCode(200)
  async weeklyReview(@CurrentUser() user: AuthUser): Promise<SendCoachMessageResponse> {
    const outcome = await this.coach.run(user, 'weekly_review');
    if (!outcome) throw new ConflictException('Complete a entrevista para receber a revisão semanal.');
    return sendCoachMessageResponseSchema.parse(outcome);
  }
}
