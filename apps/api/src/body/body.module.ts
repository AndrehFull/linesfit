import {
  BadRequestException, Body, ConflictException, Controller, Delete, ForbiddenException, Get, HttpCode, Injectable, Logger, Module,
  NotFoundException, Param, Post, Res, ServiceUnavailableException, UnprocessableEntityException,
} from '@nestjs/common';
import { createBodyScanRequestSchema, interviewSchema, type BodyScan, type BodyScanResult } from '@linesfit/contracts';
import { and, bodyScans, eq, progressEntries, type Database } from '@linesfit/database';
import { analyzeBodyPhotos, BODY_PROMPT_VERSION, calorieProposal, laggingProposals, photosOnlyResult } from '@linesfit/engine';
import type { Response } from 'express';
import type { z } from 'zod';
import { AiUsageService } from '../ai/ai-usage.service.js';
import { LlmRegistry } from '../ai/llm.registry.js';
import { CurrentUser } from '../auth/decorators.js';
import { CoachModule } from '../coach/coach.module.js';
import { CoachToolsFactory } from '../coach/coach-tools.factory.js';
import { cleanJpeg } from '../common/jpeg.js';
import { KeyedMutex } from '../common/keyed-mutex.js';
import { safeErrorMessage } from '../common/safe-error.js';
import { localDate } from '../common/time.js';
import type { AuthUser } from '../common/types.js';
import { UuidPipe } from '../common/uuid.pipe.js';
import { zodPipe } from '../common/zod-validation.pipe.js';
import { InjectDb } from '../database/database.module.js';
import { HistoryService } from '../history/history.service.js';
import { latestInterview, loadBodyScans, loadProgress, owned } from '../domain/queries.js';
import { ProfileModule } from '../profile/profile.module.js';
import { ProfileService } from '../profile/profile.service.js';
import { PhotosService } from '../storage/photos.service.js';

type ScanInput = z.output<typeof createBodyScanRequestSchema>;
/** cada análise custa; ninguém precisa de mais que isso num dia */
export const MAX_SCANS_PER_DAY = 6;

@Injectable()
export class BodyService {
  private readonly logger = new Logger('Body');
  private readonly runs = new KeyedMutex();

  constructor(
    @InjectDb() private readonly db: Database, private readonly photos: PhotosService, private readonly profile: ProfileService,
    private readonly llm: LlmRegistry, private readonly aiUsage: AiUsageService, private readonly coachTools: CoachToolsFactory,
    private readonly history: HistoryService,
  ) {}

  list(user: AuthUser): Promise<BodyScan[]> { return loadBodyScans(this.db, user); }

  create(user: AuthUser, input: ScanInput): Promise<BodyScan> {
    return this.runs.run(user.userId, () => this.scan(user, input));
  }

  private async scan(user: AuthUser, input: ScanInput): Promise<BodyScan> {
    const consents = await this.profile.consentState(user);
    const granted = (p: string) => consents.some((c) => c.purpose === p && c.decision === 'granted');
    const mayAnalyze = granted('ai_analysis');
    const mayStore = granted('photo_storage');
    if (!mayAnalyze && !mayStore) throw new ForbiddenException('Autorize a análise por IA ou o armazenamento das fotos.');

    const row = await latestInterview(this.db, user);
    if (!row) throw new ConflictException('Complete a entrevista antes da avaliação corporal.');
    const interview = interviewSchema.parse(row.responses);
    // só o ano é conhecido: no ano em que faz 18 ainda pode ter 17
    if (new Date().getUTCFullYear() - interview.birthYear <= 18) throw new ForbiddenException('A avaliação por foto é só para maiores de 18 anos.');
    const date = localDate(user.timezone);
    if ((await this.list(user)).filter((s) => s.date === date).length >= MAX_SCANS_PER_DAY) throw new ConflictException('Você já fez várias avaliações hoje. Tente amanhã.');

    const photos = input.photos.map((p) => {
      const clean = cleanJpeg(Buffer.from(p.imageBase64.replace(/^data:[^,]*,/, ''), 'base64'));
      if (!clean || clean.width < 200 || clean.height < 300 || clean.width > 4000 || clean.height > 4000) throw new BadRequestException('Foto inválida: envie um JPEG de corpo inteiro.');
      return { view: p.view, ...clean };
    });
    const weightKg = (await loadProgress(this.db, user, { limit: 30 })).find((p) => p.weightKg !== null)?.weightKg ?? interview.weightKg;
    const base = { tape: input.tape, sex: interview.sex, heightCm: interview.heightCm, weightKg };

    let result: BodyScanResult;
    let aiRunId: string | null = null;
    if (mayAnalyze) {
      const llm = this.llm.body();
      const { outcome, usage, latencyMs } = await analyzeBodyPhotos({ ...base, llm, photos: photos.map((p) => ({ view: p.view, base64: p.data.toString('base64'), width: p.width, height: p.height })) });
      aiRunId = await this.aiUsage.log(user, { task: 'body_scan', provider: llm?.provider ?? null, model: llm?.model ?? null, promptVersion: BODY_PROMPT_VERSION, usage, latencyMs, succeeded: outcome.status === 'ok' });
      if (outcome.status === 'unavailable' || outcome.status === 'refused') this.logger.warn(`análise corporal falhou: ${safeErrorMessage(new Error(outcome.reason))}`);
      if (outcome.status === 'unusable') throw new UnprocessableEntityException(outcome.message);
      if (outcome.status === 'refused' && !mayStore) throw new UnprocessableEntityException('O serviço de IA não aceitou analisar estas fotos. Repetir as mesmas não deve mudar isso; as medidas com fita continuam valendo.');
      if (outcome.status === 'unavailable' && !mayStore) throw new ServiceUnavailableException('Não consegui analisar agora. Tente de novo em instantes.');
      result = outcome.status === 'ok' ? outcome.result : photosOnlyResult(base, outcome.status === 'refused'
        ? 'O serviço de IA não aceitou analisar estas fotos. Elas estão guardadas para o antes e depois, e as medidas com fita continuam valendo.'
        : 'A análise não respondeu agora, mas suas fotos estão guardadas. Refaça a avaliação quando quiser.');
    } else {
      result = photosOnlyResult(base, 'Fotos guardadas sem análise, porque a análise por IA está desligada no seu perfil.');
    }

    const proposals = await this.propose(user, result);
    const [scan] = await this.db.insert(bodyScans).values({
      tenantId: user.tenantId, userId: user.userId, aiRunId, confidence: result.confidence, date, result: { ...result, proposals }, requiresReview: false,
    }).returning();
    if (mayStore) {
      try {
        await this.photos.save(user, scan!.id, photos);
      } catch (error) {
        this.logger.error(`foto não guardada: ${safeErrorMessage(error)}`);
        const notes = [...result.notes, 'Não consegui guardar todas as fotos desta vez.'];
        await this.db.update(bodyScans).set({ result: { ...result, proposals, notes } }).where(eq(bodyScans.id, scan!.id));
      }
    }
    if (Object.keys(input.tape).length) {
      await this.db.insert(progressEntries).values({ tenantId: user.tenantId, userId: user.userId, recordedAt: new Date(), measurements: input.tape, notes: null, weightKg: null });
    }
    return (await this.list(user)).find((s) => s.id === scan!.id)!;
  }

  private async propose(user: AuthUser, result: BodyScanResult): Promise<number> {
    if (result.status !== 'complete') return 0;
    const history = await this.history.load(user);
    if (!history) return 0;
    const { activePlan, interview, nutritionTargets } = history;
    const calories = nutritionTargets ? calorieProposal(result, interview.sex, interview.goal, nutritionTargets) : null;
    const drafts = [...(activePlan ? laggingProposals(result, activePlan.content) : []), ...(calories ? [calories] : [])];
    const tools = this.coachTools.create(user);
    for (const draft of drafts) await tools.createProposal(draft);
    return drafts.length;
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const [scan] = await this.db.select({ id: bodyScans.id }).from(bodyScans).where(and(owned(bodyScans, user), eq(bodyScans.id, id)));
    if (!scan) throw new NotFoundException('Avaliação não encontrada.');
    await this.photos.deleteForScan(user, id);
    await this.db.delete(bodyScans).where(and(owned(bodyScans, user), eq(bodyScans.id, id)));
  }
}

@Controller('body')
export class BodyController {
  constructor(private readonly body: BodyService, private readonly photos: PhotosService) {}

  @Post('scans')
  create(@CurrentUser() user: AuthUser, @Body(zodPipe(createBodyScanRequestSchema)) body: ScanInput): Promise<BodyScan> {
    return this.body.create(user, body);
  }

  @Get('scans')
  list(@CurrentUser() user: AuthUser): Promise<BodyScan[]> { return this.body.list(user); }

  @Delete('scans/:id')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string): Promise<void> { return this.body.remove(user, id); }

  /** Só o dono logado vê; não fica em cache. */
  @Get('photos/:id')
  async photo(@CurrentUser() user: AuthUser, @Param('id', UuidPipe) id: string, @Res() res: Response): Promise<void> {
    const data = await this.photos.read(user, id);
    res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-site', 'Content-Security-Policy': "default-src 'none'" }).send(data);
  }
}

@Module({ imports: [CoachModule, ProfileModule], controllers: [BodyController], providers: [BodyService] })
export class BodyModule {}
