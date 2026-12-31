import { Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Res } from '@nestjs/common';
import { exportSchema, type ExportBundle } from '@linesfit/contracts';
import { and, asc, coachMessages, coachNotes, coachProposals, desc, eq, interviewResponses, tenants, users, type Database } from '@linesfit/database';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators.js';
import { SessionService } from '../auth/session.service.js';
import type { AuthUser } from '../common/types.js';
import { InjectDb } from '../database/database.module.js';
import { toCoachMessage, toCoachNote, toCoachProposal, toMe, toProfile } from '../domain/mappers.js';
import { findUser, latestInterview, loadActivities, loadBodyScans, listTrainingPlans, loadCheckIns, loadMeals, loadProgress, loadWorkouts, owned } from '../domain/queries.js';
import { loadMenuChanges } from '../plans/menu.service.js';
import { PhotosService } from '../storage/photos.service.js';
import { listConsentHistory } from '../profile/profile.service.js';

@Injectable()
export class AccountService {
  constructor(@InjectDb() private readonly db: Database, private readonly photos: PhotosService) {}

  /** Bundle completo dos dados do usuário (direito de acesso/portabilidade). */
  async export(user: AuthUser): Promise<ExportBundle> {
    const me = await findUser(this.db, user);
    if (!me) throw new NotFoundException('Conta não encontrada.');
    const [interview, plans, workouts, progress, checkIns, meals, messages, notes, proposals, consentHistory, interviews, activities, bodyScans, menuChanges] = await Promise.all([
      latestInterview(this.db, user),
      listTrainingPlans(this.db, user),
      loadWorkouts(this.db, user),
      loadProgress(this.db, user),
      loadCheckIns(this.db, user),
      loadMeals(this.db, user),
      this.db.select().from(coachMessages).where(owned(coachMessages, user)).orderBy(asc(coachMessages.createdAt)),
      this.db.select().from(coachNotes).where(owned(coachNotes, user)).orderBy(asc(coachNotes.createdAt)),
      this.db.select().from(coachProposals).where(owned(coachProposals, user)).orderBy(desc(coachProposals.createdAt)),
      listConsentHistory(this.db, user),
      this.db.select().from(interviewResponses).where(owned(interviewResponses, user)).orderBy(asc(interviewResponses.version)),
      loadActivities(this.db, user),
      loadBodyScans(this.db, user),
      loadMenuChanges(this.db, user),
    ]);
    return exportSchema.parse({
      exportedAt: new Date().toISOString(),
      me: toMe(me),
      profile: toProfile(interview),
      plans,
      workouts,
      progress,
      checkIns,
      meals,
      activities,
      bodyScans,
      menuChanges,
      coachMessages: messages.map(toCoachMessage),
      coachNotes: notes.map(toCoachNote),
      proposals: proposals.map(toCoachProposal),
      consents: consentHistory,
      profileVersions: interviews.map((row) => toProfile(row)),
    });
  }

  /**
   * Exclui o tenant inteiro; FKs com ON DELETE CASCADE removem usuário, sessões e todo dado de domínio.
   * As fotos saem antes: sem a linha no banco não haveria como achar o arquivo depois.
   */
  async delete(user: AuthUser): Promise<void> {
    await this.photos.deleteAll(user);
    await this.db.transaction(async (tx) => {
      const [row] = await tx.select({ id: users.id }).from(users).where(and(eq(users.id, user.userId), eq(users.tenantId, user.tenantId)));
      if (!row) throw new NotFoundException('Conta não encontrada.');
      await tx.delete(tenants).where(eq(tenants.id, user.tenantId));
    });
  }
}

@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService, private readonly sessions: SessionService) {}

  @Get('export')
  async export(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response): Promise<ExportBundle> {
    res.setHeader('Content-Disposition', 'attachment; filename="linesfit-export.json"');
    res.setHeader('Cache-Control', 'no-store');
    return this.account.export(user);
  }

  @Delete()
  @HttpCode(204)
  async remove(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.account.delete(user);
    this.sessions.clearCookie(res);
  }
}

@Module({ controllers: [AccountController], providers: [AccountService] })
export class AccountModule {}
