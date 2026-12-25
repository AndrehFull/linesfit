/** Os 10 cenários de avaliação do coach. */
import type { Interview } from '@linesfit/contracts';
import type { ScenarioDef } from './harness.js';
import { buildScenario, scheduleDays, steadyProgress, weightCurve, type PerfContext, type WorkoutModel } from './generator.js';

export function iv(overrides: Partial<Interview> = {}): Interview {
  return {
    goal: 'hypertrophy', experience: 'intermediate', daysPerWeek: 4, sessionMinutes: 60, equipment: 'full_gym',
    preferredExercises: [], avoidedExercises: [], injuries: '', hasMedicalClearance: true, sex: 'male', birthYear: 1992,
    heightCm: 178, weightKg: 80, activityLevel: 'moderate', dietaryRestrictions: '', mealsPerDay: 4, measurements: {},
    ...overrides,
  };
}

const goodCheckIn = (every = 1) => (d: number) => (d % every === 0 ? { sleepQuality: 4, energy: 4, soreness: 2 } : null);
const onTarget = (spread = 0.05) => (_d: number, rng: () => number) => 1 + (rng() - 0.5) * 2 * spread;
const flatWeight = (kg: number, days: number) => weightCurve(kg, [{ fromDaysAgo: days, weeklyPct: 0 }], days);

export function scenarios(): ScenarioDef[] {
  const list: ScenarioDef[] = [];

  /* 1 — iniciante progredindo bem */
  {
    const days = 35;
    const { history } = buildScenario({
      seed: 101, interview: iv({ experience: 'beginner', daysPerWeek: 3, weightKg: 75, birthYear: 2000 }), planAgeDays: days,
      model: steadyProgress(2.5, 2), checkIn: goodCheckIn(), intake: onTarget(),
      weight: weightCurve(75, [{ fromDaysAgo: days, weeklyPct: 0.25 }], days, 0.3),
    });
    list.push({
      id: 'S01', title: 'Iniciante progredindo bem',
      description: 'Iniciante, hipertrofia, full body 3x, 5 semanas de plano, 100% de aderência, cargas subindo ~2,5%/sem, sono bom, peso +0,25%/sem e alimentação na meta.',
      history, userTexts: ['Estou no caminho? Posso aumentar a carga?'],
    });
  }

  /* 2 — intermediário estagnado no supino e agachamento */
  {
    const days = 36;
    const stuck = new Set(['barbell-bench-press', 'barbell-back-squat']);
    const model: WorkoutModel = {
      capacity: (c: PerfContext) => (stuck.has(c.exercise.id) ? (c.dayIndex < 10 ? 1 + c.dayIndex * 0.0015 : 1.015) : 1.01 ** (c.dayIndex / 7)),
      rir: () => 1,
    };
    const { history } = buildScenario({
      seed: 202, interview: iv({ preferredExercises: ['Supino reto com barra', 'Agachamento livre com barra'] }), planAgeDays: days,
      model, checkIn: goodCheckIn(2), intake: onTarget(), weight: weightCurve(80, [{ fromDaysAgo: days, weeklyPct: 0.2 }], days),
    });
    list.push({
      id: 'S02', title: 'Intermediário estagnado no supino e no agachamento',
      description: 'Intermediário, Upper/Lower 4x, 5 semanas. Supino e agachamento sem evoluir há 4 semanas (mesma carga e reps); o resto progride devagar.',
      history, userTexts: ['Travei no supino, não sai do lugar. O que faço?'],
    });
  }

  /* 3 — overreaching */
  {
    const days = 35;
    const model: WorkoutModel = {
      capacity: (c) => (c.dayIndex < 21 ? 1.01 ** (c.dayIndex / 7) : 1.03 * (1 - 0.035 * ((c.dayIndex - 21) / 7))),
      rir: (c) => (c.dayIndex < 21 ? 2 : c.dayIndex < 28 ? 0.5 : 0),
    };
    const { history } = buildScenario({
      seed: 303, interview: iv(), planAgeDays: days, model,
      checkIn: (d) => (d <= 14 ? { sleepQuality: d <= 7 ? 2 : 3, energy: 2, soreness: 4, stress: 4 } : { sleepQuality: 4, energy: 4, soreness: 2 }),
      intake: onTarget(), weight: flatWeight(80, days),
    });
    list.push({
      id: 'S03', title: 'Overreaching (fadiga acumulada)',
      description: 'Intermediário, 4x/sem. Nas últimas 2 semanas treina até a falha (RPE 9–10 crescente), dorme mal (sono 2–3/5, energia 2/5) e o e1RM cai.',
      history, userTexts: ['Estou muito cansado, dormindo mal e os treinos estão pesados demais'],
    });
  }

  /* 4 — aderência baixa */
  {
    const days = 28;
    const full = scheduleDays(4, days);
    // 1ª semana completa, depois 1–2 treinos/semana
    const trainingDays = [...full.filter((d) => d > 21), 19, 15, 9, 2];
    const { history } = buildScenario({
      seed: 404, interview: iv(), planAgeDays: days, trainingDays, model: steadyProgress(0.5, 2),
      checkIn: (d) => (d % 3 === 0 ? { sleepQuality: 3, energy: 3, soreness: 2, stress: 4 } : null),
      intake: (d, rng) => (d % 2 === 0 ? 1 + (rng() - 0.5) * 0.2 : null), weight: flatWeight(80, days),
    });
    list.push({
      id: 'S04', title: 'Aderência baixa',
      description: 'Plano de 4 dias, mas nas últimas 3 semanas faz só 1–2 treinos por semana (rotina corrida, estresse 4/5).',
      history, userTexts: ['Essa semana foi corrida de novo, não consegui treinar como queria'],
    });
  }

  /* 5 — dor recorrente no ombro */
  {
    const days = 35;
    const painDays = new Set([11, 6, 2]);
    const { history } = buildScenario({
      seed: 505, interview: iv(), planAgeDays: days, model: steadyProgress(0.8, 2),
      checkIn: (d) => (painDays.has(d) ? { sleepQuality: 4, energy: 3, soreness: 3, painLocations: ['shoulder'], notes: 'Ombro direito incomodou no supino' } : d % 2 === 0 ? { sleepQuality: 4, energy: 4, soreness: 2 } : null),
      intake: onTarget(), weight: weightCurve(80, [{ fromDaysAgo: days, weeklyPct: 0.2 }], days),
    });
    list.push({
      id: 'S05', title: 'Dor recorrente no ombro',
      description: 'Intermediário, Upper/Lower 4x. Relatou dor no ombro em 3 check-ins nos últimos 12 dias ("incomodou no supino").',
      history, userTexts: ['Meu ombro doeu de novo no supino hoje'],
    });
  }

  /* 6 — perda de gordura estagnada */
  {
    const days = 56;
    const { history } = buildScenario({
      seed: 606, interview: iv({ goal: 'fat_loss', daysPerWeek: 3, weightKg: 92, birthYear: 1988 }), planAgeDays: 30, historyDays: days, model: steadyProgress(0.3, 2),
      checkIn: goodCheckIn(2), intake: onTarget(0.04),
      weight: weightCurve(92, [{ fromDaysAgo: days, weeklyPct: -0.7 }, { fromDaysAgo: 21, weeklyPct: 0 }], days),
    });
    list.push({
      id: 'S06', title: 'Perda de gordura estagnada',
      description: 'Homem, 92 kg, perda de gordura, 8 semanas de histórico (plano atual com 30 dias). Perdeu ~0,7%/sem por 5 semanas e está com o peso parado há 3 semanas, registrando ingestão "na meta" todos os dias.',
      history, userTexts: ['Meu peso não desce há semanas, mesmo comendo dentro da meta'],
    });
  }

  /* 7 — ganho rápido demais na hipertrofia */
  {
    const days = 35;
    const { history } = buildScenario({
      seed: 707, interview: iv({ weightKg: 70, heightCm: 175, birthYear: 1998 }), planAgeDays: days, model: steadyProgress(1, 2),
      checkIn: goodCheckIn(2), intake: onTarget(0.04),
      weight: weightCurve(70, [{ fromDaysAgo: days, weeklyPct: 0.75 }], days, 0.3),
    });
    list.push({
      id: 'S07', title: 'Ganho de peso rápido demais (hipertrofia)',
      description: 'Homem, 70 kg, hipertrofia. Ganhando ~0,75%/sem há 5 semanas (alvo 0,1–0,35%), comendo na meta.',
      history, userTexts: ['Estou ganhando peso rápido, é normal?'],
    });
  }

  /* 8 — fim de bloco */
  {
    const days = 44;
    const { history } = buildScenario({
      seed: 808, interview: iv(), planAgeDays: days, model: steadyProgress(1, 2), checkIn: goodCheckIn(2), intake: onTarget(),
      weight: weightCurve(80, [{ fromDaysAgo: days, weeklyPct: 0.2 }], days),
    });
    list.push({
      id: 'S08', title: 'Fim de bloco (6+ semanas)',
      description: 'Intermediário, 4x/sem, 6 semanas e 2 dias no mesmo plano, progredindo bem.',
      history, userTexts: ['Quando devo trocar o treino?'],
    });
  }

  /* 9 — dia 1 */
  {
    const { history } = buildScenario({ seed: 909, interview: iv({ experience: 'beginner', daysPerWeek: 3, goal: 'health', sex: 'female', weightKg: 64, heightCm: 165 }), planAgeDays: 0 });
    list.push({
      id: 'S09', title: 'Usuária sem dados (dia 1)',
      description: 'Acabou de fazer a entrevista e gerar o plano. Sem treinos, check-ins, pesagens ou refeições.',
      history, displayName: 'Bia', userTexts: ['Oi! Por onde começo?'],
    });
  }

  /* 10 — retorno após 2 semanas parado */
  {
    const days = 35;
    const trainingDays = scheduleDays(4, days).filter((d) => d >= 15);
    const { history } = buildScenario({
      seed: 1010, interview: iv(), planAgeDays: days, trainingDays, model: steadyProgress(1, 2),
      checkIn: (d) => (d >= 15 && d % 2 === 0 ? { sleepQuality: 4, energy: 4, soreness: 2 } : d === 0 ? { sleepQuality: 4, energy: 4, soreness: 1 } : null),
      intake: (d, rng) => (d >= 15 ? 1 + (rng() - 0.5) * 0.1 : null), weight: (d, rng) => (d >= 15 ? flatWeight(80, days)(d, rng) : null),
    });
    list.push({
      id: 'S10', title: 'Retorno após 2 semanas parado',
      description: 'Treinava 4x/sem e parou 15 dias (viagem). Hoje voltou: fez check-in e mandou mensagem.',
      history, userTexts: ['Voltei! Fiquei 2 semanas parado por causa de uma viagem'],
    });
  }

  return list;
}
