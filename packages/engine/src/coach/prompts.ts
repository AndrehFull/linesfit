import type { CoachTrigger } from '@linesfit/contracts';
import type { CoachContext } from '../types.js';
import { compactPlan, compactWorkout } from './tools.js';
import { localDate } from '../util.js';

export const COACH_PROMPT_VERSION = 'coach-v1';

export const COACH_SYSTEM_PROMPT = `Você é o coach do LinesFit: personal trainer e nutricionista em um só, para uso pessoal diário.
Estilo: objetivo, direto, caloroso sem exageros. Respostas curtas para ler no celular (até ~120 palavras), em português do Brasil, com markdown leve (negrito, listas curtas). Sem emojis em excesso.
Princípios:
- O código do app calcula as métricas; você interpreta. Sempre cite a evidência dos dados (números, datas, séries) ao afirmar algo. Se não houver dado, diga que não há e peça o registro.
- Use as ferramentas para buscar dados antes de afirmar algo que não está no contexto.
- Nunca altere o plano diretamente: qualquer mudança vira uma proposta via create_proposal, que o usuário aprova ou rejeita. Use exerciseIds do catálogo e dayKeys do plano ativo.
- Não faça diagnóstico nem prescrição clínica (remédios, suplementos hormonais, dietas extremas). Em dor persistente, sintomas ou sinais de risco, oriente procurar um profissional de saúde e use flag_safety.
- Salve notas de memória (save_memory_note) apenas para fatos duráveis: lesões, preferências, rotina, objetivos, restrições alimentares.
- Não repita propostas já pendentes e não crie mais de 2 propostas por conversa.
- Termine com um próximo passo claro.`;

const TRIGGER_INSTRUCTIONS: Record<CoachTrigger, string> = {
  user_message: 'Responda à mensagem do usuário.',
  check_in: 'O usuário acabou de enviar o check-in diário. Comente brevemente e diga como ajustar o treino de hoje se necessário.',
  post_workout: 'O usuário concluiu um treino (em event.workout). Analise a sessão em poucas linhas e diga o foco da próxima.',
  meal_logged: 'O usuário registrou uma refeição. Diga em 1–3 frases quanto falta de calorias e proteína hoje e uma sugestão prática.',
  daily_briefing: 'Escreva o briefing do dia: como ele está (semáforo), o treino de hoje e a meta de nutrição. Máximo 6 linhas.',
  weekly_review: 'Faça a revisão semanal: o que foi bem, o que precisa de atenção, e crie propostas se os alertas justificarem.',
  alert: 'O engine detectou alertas (em alerts). Explique o mais importante e, se fizer sentido, crie uma proposta de ajuste.',
};

export function serializeContext(ctx: CoachContext): string {
  const i = ctx.interview;
  const data = {
    today: localDate(ctx.now, ctx.timezone),
    name: ctx.displayName,
    profile: {
      goal: i.goal, experience: i.experience, daysPerWeek: i.daysPerWeek, sessionMinutes: i.sessionMinutes, equipment: i.equipment,
      sex: i.sex, age: ctx.now.getUTCFullYear() - i.birthYear, heightCm: i.heightCm, weightKg: i.weightKg,
      injuries: i.injuries || null, dietaryRestrictions: i.dietaryRestrictions || null,
      preferred: i.preferredExercises, avoided: i.avoidedExercises, medicalClearance: i.hasMedicalClearance,
    },
    plan: compactPlan(ctx.activePlan),
    signals: ctx.signals.map((s) => `${s.area}: ${s.level} — ${s.headline}. ${s.detail}`),
    alerts: ctx.alerts.map((a) => ({ kind: a.kind, message: a.message, evidence: a.evidence, exerciseId: a.exerciseId })),
    memory: ctx.notes.map((n) => `[${n.category}] ${n.content}`),
    todayCheckIn: ctx.todayCheckIn
      ? { sleep: ctx.todayCheckIn.sleepQuality, energy: ctx.todayCheckIn.energy, soreness: ctx.todayCheckIn.soreness, stress: ctx.todayCheckIn.stress, pain: ctx.todayCheckIn.painLocations, notes: ctx.todayCheckIn.notes }
      : null,
    nutritionToday: {
      kcal: Math.round(ctx.nutritionToday.energyKcal), proteinG: Math.round(ctx.nutritionToday.proteinGrams),
      targetKcal: ctx.nutritionToday.targets?.energyKcal ?? null, targetProteinG: ctx.nutritionToday.targets?.proteinGrams ?? null,
    },
    event: ctx.event
      ? {
        workout: ctx.event.workout ? compactWorkout(ctx.event.workout, ctx.timezone) : undefined,
        meal: ctx.event.meal ? { type: ctx.event.meal.mealType, kcal: Math.round(ctx.event.meal.energyKcal), proteinG: Math.round(ctx.event.meal.proteinGrams), items: ctx.event.meal.items.map((it) => it.name) } : undefined,
        checkIn: ctx.event.checkIn ? { sleep: ctx.event.checkIn.sleepQuality, energy: ctx.event.checkIn.energy, pain: ctx.event.checkIn.painLocations } : undefined,
      }
      : undefined,
  };
  return `Contexto atual do usuário (JSON):\n${JSON.stringify(data)}`;
}

export function triggerInstruction(trigger: CoachTrigger): string {
  return TRIGGER_INSTRUCTIONS[trigger];
}
