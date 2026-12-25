/**
 * Tipos do engine (contrato entre time Coach e time API).
 * O pacote @linesfit/engine ainda não exporta um index com estes tipos, então importamos o
 * arquivo de tipos diretamente (somente tipos: apagado em runtime).
 * TODO(onda 2): trocar por `import type { ... } from '@linesfit/engine'`.
 */
export type {
  CoachContext, CoachRunResult, CoachToolHandlers, EngineApi, GeneratedPlanDraft, HistoryInput, LlmClient,
  NoteDraft, ProposalDraft, SafetyScreenResult,
} from '../../../../packages/engine/src/types.js';
