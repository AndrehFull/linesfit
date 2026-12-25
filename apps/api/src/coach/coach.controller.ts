import { Body, ConflictException, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import {
  coachProposalSchema, decideProposalResponseSchema, isoDateTime, sendCoachMessageRequestSchema, sendCoachMessageResponseSchema, uuidSchema,
  type CoachMessage, type CoachNote, type CoachProposal, type DecideProposalResponse, type SendCoachMessageRequest, type SendCoachMessageResponse,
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
const markReadSchema = z.object({ ids: z.array(uuidSchema).max(500).optional() });
const proposalsQuerySchema = z.object({ status: coachProposalSchema.shape.status.optional() });

@Controller('coach')
export class CoachController {
  constructor(private readonly coach: CoachService) {}

  @Get('messages')
  messages(@CurrentUser() user: AuthUser, @Query(zodPipe(messagesQuerySchema)) q: z.infer<typeof messagesQuerySchema>): Promise<CoachMessage[]> {
    return this.coach.listMessages(user, q);
  }

  /** Mensagem do usuário → coach (triagem de segurança, LLM ou offline). 201 com SendCoachMessageResponse. */
  @Post('messages')
  async send(@CurrentUser() user: AuthUser, @Body(zodPipe(sendCoachMessageRequestSchema)) body: SendCoachMessageRequest): Promise<SendCoachMessageResponse> {
    const outcome = await this.coach.run(user, 'user_message', { userText: body.text });
    return sendCoachMessageResponseSchema.parse(outcome ?? { messages: [], proposals: [], mode: 'offline' });
  }

  /** Corpo opcional `{ ids?: uuid[] }`; sem ids marca todas as não lidas. */
  @Post('messages/read')
  @HttpCode(200)
  markRead(@CurrentUser() user: AuthUser, @Body(zodPipe(markReadSchema)) body: z.infer<typeof markReadSchema>): Promise<{ updated: number }> {
    return this.coach.markRead(user, body.ids);
  }

  @Get('proposals')
  proposals(@CurrentUser() user: AuthUser, @Query(zodPipe(proposalsQuerySchema)) q: z.infer<typeof proposalsQuerySchema>): Promise<CoachProposal[]> {
    return this.coach.listProposals(user, q.status);
  }

  /** Aplica a proposta (nova versão do plano ou novas metas). 200 com DecideProposalResponse. */
  @Post('proposals/:id/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<DecideProposalResponse> {
    return decideProposalResponseSchema.parse(await this.coach.acceptProposal(user, id));
  }

  @Post('proposals/:id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<DecideProposalResponse> {
    return this.coach.rejectProposal(user, id);
  }

  @Get('notes')
  notes(@CurrentUser() user: AuthUser): Promise<CoachNote[]> {
    return this.coach.listNotes(user);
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
