import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { coachProposalSchema, isoDateTime, uuidSchema, type CoachMessage, type CoachNote, type CoachProposal, type DecideProposalResponse } from '@linesfit/contracts';
import { z } from 'zod';
import { CurrentUser } from '../auth/decorators.js';
import { NotImplementedYet } from '../common/errors.js';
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

  /** TODO(onda 2): screenUserText → runCoachAgent → salvar mensagens/propostas/uso. */
  @Post('messages')
  send(): never {
    throw new NotImplementedYet('A conversa com o coach');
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

  /** TODO(onda 2): engine.applyProposalToPlan → plans.activateTrainingPlan / metas de nutrição. */
  @Post('proposals/:id/accept')
  accept(@Param('id', UuidPipe) _id: string): never {
    throw new NotImplementedYet('Aceitar propostas');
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

  /** TODO(onda 2): revisão semanal manual (mesmo fluxo do cron de domingo 20:00). */
  @Post('weekly-review')
  weeklyReview(): never {
    throw new NotImplementedYet('A revisão semanal');
  }
}
