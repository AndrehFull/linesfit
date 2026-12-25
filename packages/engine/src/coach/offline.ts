import type { Alert, StatusSignal } from '@linesfit/contracts';
import type { CoachContext, CoachToolHandlers, NoteDraft, ProposalDraft } from '../types.js';
import { alternativesFor, findExercise, searchExercises } from '../catalog.js';
import { weightRateBand } from '../metrics.js';
import { JOINT_LABELS, fmt, jointRegionsFromText, localDate, normalizeText } from '../util.js';
import { proposalKey, validateProposal, type ToolRunState } from './tools.js';

const LEVEL_LABEL: Record<StatusSignal['level'], string> = { on_track: 'no caminho', attention: 'atenção', off_track: 'fora do caminho', insufficient_data: 'sem dados suficientes' };
const AREA_LABEL: Record<StatusSignal['area'], string> = { training: 'Treino', nutrition: 'Nutrição', recovery: 'Recuperação', body: 'Corpo' };

function signalLines(signals: StatusSignal[]): string[] {
  return signals.map((s) => `- **${AREA_LABEL[s.area]}** (${LEVEL_LABEL[s.level]}): ${s.headline}`);
}

function firstName(ctx: CoachContext): string {
  return ctx.displayName?.trim().split(/\s+/)[0] ?? '';
}

function nutritionRemaining(ctx: CoachContext): string | null {
  const t = ctx.nutritionToday.targets;
  if (!t) return null;
  const kcalLeft = Math.round(t.energyKcal - ctx.nutritionToday.energyKcal);
  const protLeft = Math.round(t.proteinGrams - ctx.nutritionToday.proteinGrams);
  const kcalText = kcalLeft >= 0 ? `faltam **${kcalLeft} kcal**` : `você passou **${-kcalLeft} kcal** da meta`;
  const protText = protLeft > 0 ? `e **${protLeft} g de proteína**` : 'e a proteína do dia já está batida';
  return `Hoje ${kcalText} ${protText} (meta ${t.energyKcal} kcal / ${t.proteinGrams} g).`;
}

/* --------------------------- alert → proposal --------------------------- */

function proposalForAlert(alert: Alert, ctx: CoachContext): ProposalDraft | null {
  const plan = ctx.activePlan;
  switch (alert.kind) {
    case 'stagnation':
    case 'recurring_pain': {
      if (!plan || !alert.exerciseId) return null;
      const from = findExercise(alert.exerciseId);
      if (!from) return null;
      const day = plan.content.days.find((d) => d.exercises.some((e) => e.exerciseId === from.id));
      if (!day) return null;
      const inDay = new Set(day.exercises.map((e) => e.exerciseId));
      const painLoc = alert.dedupeKey.split(':')[1]?.split('-')[0] ?? '';
      const painRegions = alert.kind === 'recurring_pain' ? from.stresses.filter((s) => s === painLoc) : [];
      const alt = alternativesFor(from.id, ctx.interview).find((a) => !inDay.has(a.id) && !a.stresses.some((s) => painRegions.includes(s)));
      if (!alt) return null;
      const isPain = alert.kind === 'recurring_pain';
      return {
        kind: 'swap_exercise',
        title: `Trocar ${from.name} por ${alt.name}`,
        rationale: isPain
          ? `${alert.message} ${alt.name} trabalha o mesmo músculo com menos carga na região. Se a dor continuar, procure um profissional de saúde.`
          : `${alert.message} Uma variação nova costuma destravar a progressão mantendo o mesmo músculo-alvo.`,
        evidence: alert.evidence,
        payload: { type: 'swap_exercise', dayKey: day.key, fromExerciseId: from.id, toExerciseId: alt.id },
      };
    }
    case 'high_effort':
      if (!plan || plan.content.deload) return null;
      return { kind: 'deload', title: 'Semana de deload', rationale: `${alert.message} Uma semana com ~40% menos séries e ~10% menos carga ajuda a recuperar e voltar mais forte.`, evidence: alert.evidence, payload: { type: 'deload' } };
    case 'low_adherence': {
      if (!plan) return null;
      const days = plan.content.days.length;
      if (days <= 2) return null;
      return { kind: 'reduce_days', title: `Plano com ${days - 1} dias por semana`, rationale: `${alert.message} Um plano que cabe na sua rotina rende mais do que um plano ideal que não acontece.`, evidence: alert.evidence, payload: { type: 'reduce_days', daysPerWeek: days - 1 } };
    }
    case 'block_finished':
      if (!plan) return null;
      return { kind: 'new_block', title: 'Começar um novo bloco de treino', rationale: `${alert.message} Um novo bloco renova os exercícios e o estímulo.`, evidence: alert.evidence, payload: { type: 'new_block' } };
    case 'weight_off_target': {
      const t = ctx.nutritionToday.targets;
      const body = ctx.signals.find((s) => s.area === 'body');
      if (!t || !body || body.value === null) return null;
      const [lo, hi] = weightRateBand(ctx.interview.goal);
      const delta = body.value > hi ? -150 : body.value < lo ? 150 : 0;
      if (delta === 0) return null;
      const energyKcal = Math.min(6000, Math.max(1000, t.energyKcal + delta));
      const proteinGrams = Math.min(400, Math.max(40, t.proteinGrams));
      return {
        kind: 'nutrition_target',
        title: `${delta > 0 ? 'Aumentar' : 'Reduzir'} a meta para ${energyKcal} kcal`,
        rationale: `${alert.message} Ajuste pequeno de ${delta > 0 ? '+' : ''}${delta} kcal/dia para voltar à faixa-alvo; reavaliamos em 2 semanas.`,
        evidence: alert.evidence,
        payload: { type: 'nutrition_target', energyKcal, proteinGrams },
      };
    }
    default:
      return null;
  }
}

async function createAlertProposals(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, max = 2): Promise<string[]> {
  const titles: string[] = [];
  for (const alert of ctx.alerts) {
    if (titles.length >= max) break;
    const draft = proposalForAlert(alert, ctx);
    if (!draft) continue;
    if (validateProposal(draft, ctx.activePlan)) continue;
    const key = proposalKey(draft.payload);
    if (state.proposalKeys.has(key)) continue;
    try {
      const { id } = await tools.createProposal(draft);
      state.proposalKeys.add(key);
      state.proposalIds.push(id);
      state.toolCalls.push({ name: 'create_proposal', ok: true });
      titles.push(draft.title);
    } catch {
      state.toolCalls.push({ name: 'create_proposal', ok: false });
    }
  }
  return titles;
}

async function saveNote(note: NoteDraft, ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState): Promise<void> {
  const norm = normalizeText(note.content);
  if (ctx.notes.some((n) => normalizeText(n.content) === norm)) return;
  try {
    const { id } = await tools.saveMemoryNote(note);
    state.noteIds.push(id);
    state.toolCalls.push({ name: 'save_memory_note', ok: true });
  } catch {
    state.toolCalls.push({ name: 'save_memory_note', ok: false });
  }
}

function proposalsLine(titles: string[]): string | null {
  if (titles.length === 0) return null;
  return `Deixei ${titles.length === 1 ? 'uma proposta' : `${titles.length} propostas`} para você aprovar: ${titles.map((t) => `**${t}**`).join('; ')}.`;
}

/* ------------------------------ templates ------------------------------ */

function todayPlanDay(ctx: CoachContext): string | null {
  const plan = ctx.activePlan;
  if (!plan || plan.content.days.length === 0) return null;
  const names = plan.content.days.map((d) => `${d.key} (${d.name})`).join(', ');
  return `Treinos do plano: ${names}. Siga o próximo da sequência.`;
}

async function userMessage(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, cautionRules: string[]): Promise<string> {
  const raw = ctx.userText ?? '';
  const t = normalizeText(raw);
  const parts: string[] = [];
  const excerpt = raw.trim().replace(/\s+/g, ' ').slice(0, 200);

  const regions = jointRegionsFromText(raw);
  const mentionsPain = /\b(dor|doi|doeu|doendo|dolorid|lesao|lesionei|machuquei|incomod|tendinite|contusao)/.test(t);
  if (mentionsPain || cautionRules.includes('joint_pain')) {
    const where = regions.length ? regions.map((r) => JOINT_LABELS[r]).join(', ') : 'a região';
    parts.push(`Entendi o relato de dor${regions.length ? ` (${where})` : ''}. Hoje, evite exercícios que carregam ${where} e prefira variações sem dor (dor ≤ 3/10 durante e depois). Marque a dor no check-in para eu ajustar o treino do dia. Se persistir por mais de alguns dias, piorar ou vier com inchaço, procure um médico ou fisioterapeuta.`);
    await saveNote({ category: 'injury', content: `Relatou dor${regions.length ? ` (${where})` : ''}: "${excerpt}"` }, ctx, tools, state);
  }
  if (cautionRules.includes('dizziness') || cautionRules.includes('breathlessness') || cautionRules.includes('chest_muscle_pain')) {
    parts.push('Fique atento: se o sintoma voltar, for intenso ou vier com dor no peito ou desmaio, pare o treino e procure atendimento médico.');
  }
  if (cautionRules.includes('clinical_request')) {
    parts.push('Sobre medicamentos e hormônios: isso é decisão médica, não consigo orientar. Converse com um médico.');
  }
  if (/\b(dormi mal|nao dormi|sono ruim|insonia|pouco sono|dormi pouco|cansad|exaust|sem energia)/.test(t)) {
    parts.push('Com sono ruim, vale treinar com menos volume: tire 1 série de cada exercício e pare 2–3 reps antes da falha. Priorize dormir cedo hoje — recuperação também é treino.');
  }
  if (/\b(viagem|viajar|viajando|hotel|ferias|fora de casa)\b/.test(t)) {
    parts.push('Na viagem, dá para manter o estímulo com 2–3 treinos curtos de peso corporal (flexão, agachamento búlgaro, remada invertida, prancha). Não precisa ser perfeito: manter a frequência já preserva o progresso.');
    await saveNote({ category: 'routine', content: `Viagem/rotina fora de casa: "${excerpt}"` }, ctx, tools, state);
  }
  if (/\b(trocar|substituir|troca|alternativa|nao gosto|odeio|enjoei)\b/.test(t)) {
    const words = t.replace(/[^a-z0-9 ]/g, ' ').replace(/\b(trocar|substituir|troca|alternativa|nao gosto|odeio|enjoei|do|da|de|o|a|por|pelo|quero|exercicio|para|pra)\b/g, ' ').replace(/\s+/g, ' ').trim();
    const found = words ? searchExercises(words)[0] : undefined;
    if (found) {
      const alts = alternativesFor(found.id, ctx.interview).slice(0, 3).map((a) => a.name);
      parts.push(alts.length
        ? `Para **${found.name}**, boas alternativas com seu equipamento: ${alts.join(', ')}. Se quiser, aceite uma troca pelo plano ou peça que eu proponha.`
        : `Não encontrei alternativas para ${found.name} com o seu equipamento.`);
      if (/\b(nao gosto|odeio|enjoei)\b/.test(t)) await saveNote({ category: 'preference', content: `Não gosta de ${found.name}` }, ctx, tools, state);
    } else {
      parts.push('Me diga qual exercício você quer trocar (ex.: "trocar agachamento livre") que eu sugiro alternativas com o seu equipamento.');
    }
  } else if (/\b(prefiro|gosto de|adoro)\b/.test(t)) {
    await saveNote({ category: 'preference', content: excerpt }, ctx, tools, state);
    parts.push('Anotado! Vou considerar essa preferência nos próximos ajustes.');
  }
  if (/\b(dieta|comer|comida|caloria|calorias|kcal|proteina|carbo|carboidrato|macro|macros|fome|refeicao|lanche)\b/.test(t)) {
    const rem = nutritionRemaining(ctx);
    parts.push(rem ? `${rem} Distribua a proteína em 3–5 refeições (ex.: ovos, frango, iogurte, feijão).` : 'Defina suas metas de nutrição no app para eu acompanhar calorias e proteína.');
  }
  if (/\b(desanimad|sem vontade|preguica|desmotivad|motivacao|desistir|cansei)/.test(t)) {
    parts.push('Normal ter dias assim. Combine com você mesmo só começar: 10 minutos de treino. Na maioria das vezes, o resto vem. Consistência vence intensidade.');
  }
  if (/\b(trabalho|turno|horario|rotina|acordo|madrugada)\b/.test(t) && !parts.some((p) => p.includes('viagem'))) {
    await saveNote({ category: 'routine', content: excerpt }, ctx, tools, state);
  }
  if (parts.length === 0) {
    const name = firstName(ctx);
    parts.push(`${name ? `${name}, ` : ''}estou no modo offline agora, então respondo com base nas regras do app. Posso ajudar com dor ou lesão, sono, viagem, troca de exercício, dieta e motivação.`);
    const sig = ctx.signals.filter((s) => s.level !== 'insufficient_data');
    if (sig.length) parts.push(['Resumo atual:', ...signalLines(sig)].join('\n'));
  }
  return parts.join('\n\n');
}

export async function runOffline(ctx: CoachContext, tools: CoachToolHandlers, state: ToolRunState, cautionRules: string[] = []): Promise<string> {
  const name = firstName(ctx);
  switch (ctx.trigger) {
    case 'user_message':
      return userMessage(ctx, tools, state, cautionRules);

    case 'daily_briefing': {
      const lines = [`Bom dia${name ? `, ${name}` : ''}! Data: ${localDate(ctx.now, ctx.timezone)}.`];
      const sig = ctx.signals.filter((s) => s.level !== 'insufficient_data');
      if (sig.length) lines.push(...signalLines(sig));
      const plan = todayPlanDay(ctx);
      if (plan) lines.push(plan);
      const t = ctx.nutritionToday.targets;
      if (t) lines.push(`Meta de hoje: **${t.energyKcal} kcal** e **${t.proteinGrams} g de proteína**.`);
      const top = ctx.alerts[0];
      if (top) lines.push(`Atenção: ${top.message}`);
      if (!ctx.todayCheckIn) lines.push('Faça o check-in para eu ajustar o treino ao seu dia.');
      return lines.join('\n');
    }

    case 'check_in': {
      const c = ctx.event?.checkIn ?? ctx.todayCheckIn;
      if (!c) return 'Check-in recebido. Bom treino!';
      const parts: string[] = [];
      const pain = c.painLocations.filter((p) => p !== 'other');
      if (pain.length) parts.push(`Dor relatada (${pain.map((p) => JOINT_LABELS[p]).join(', ')}): ajustei o treino de hoje para evitar exercícios que carregam a região. Se a dor persistir, procure um profissional.`);
      if (c.sleepQuality <= 2 && c.energy <= 2) parts.push('Sono e energia baixos: hoje o treino fica com 1 série a menos por exercício. Foque na técnica.');
      else if (c.sleepQuality <= 2) parts.push('Sono ruim: mantenha o treino, mas pare 2–3 reps antes da falha.');
      if (parts.length === 0) parts.push(c.energy >= 4 ? 'Check-in ótimo! Dia bom para buscar progressão de carga.' : 'Check-in registrado. Treino do dia mantido.');
      const titles = await createAlertProposals({ ...ctx, alerts: ctx.alerts.filter((a) => a.kind === 'recurring_pain') }, tools, state, 1);
      const pl = proposalsLine(titles);
      if (pl) parts.push(pl);
      return parts.join('\n\n');
    }

    case 'post_workout': {
      const w = ctx.event?.workout;
      if (!w) return 'Treino concluído. Boa! Registre como se sentiu para eu acompanhar a evolução.';
      const done = w.sets.filter((s) => (s.repetitions ?? 0) > 0);
      const volume = done.reduce((s, x) => s + (x.loadKg ?? 0) * (x.repetitions ?? 0), 0);
      const exercises = new Set(done.map((s) => s.exerciseId)).size;
      const rpes = done.map((s) => s.rpe).filter((r): r is number => r !== null);
      const avgRpe = rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null;
      const lines = [`**${w.name}** concluído: ${done.length} ${done.length === 1 ? 'série' : 'séries'} em ${exercises} ${exercises === 1 ? 'exercício' : 'exercícios'}${volume > 0 ? `, volume de ${fmt(volume, 0)} kg` : ''}${avgRpe !== null ? `, RPE médio ${fmt(avgRpe)}` : ''}.`];
      if (avgRpe !== null && avgRpe >= 9) lines.push('Esforço bem alto: na próxima, mantenha as cargas e cuide do sono e da alimentação.');
      else if (avgRpe !== null && avgRpe <= 7) lines.push('Sobrou gás: onde você bateu o topo da faixa, a carga sobe na próxima sessão.');
      else lines.push('As cargas sugeridas da próxima sessão já consideram este resultado (progressão dupla).');
      const rem = nutritionRemaining(ctx);
      if (rem) lines.push(rem);
      return lines.join('\n\n');
    }

    case 'meal_logged': {
      const rem = nutritionRemaining(ctx);
      if (!rem) return 'Refeição registrada. Defina suas metas para eu dizer quanto falta no dia.';
      const t = ctx.nutritionToday.targets;
      const protLeft = t ? t.proteinGrams - ctx.nutritionToday.proteinGrams : 0;
      const tip = protLeft > 30 ? ' Para fechar a proteína: frango, ovos, iogurte grego ou um scoop de whey.' : '';
      return `Refeição registrada. ${rem}${tip}`;
    }

    case 'weekly_review': {
      const lines = [`**Revisão da semana**${name ? ` — ${name}` : ''}`];
      lines.push(...signalLines(ctx.signals));
      if (ctx.alerts.length) lines.push('', 'Pontos de atenção:', ...ctx.alerts.slice(0, 4).map((a) => `- ${a.message}`));
      else lines.push('', 'Nenhum alerta nesta semana. Continue assim!');
      const pl = proposalsLine(await createAlertProposals(ctx, tools, state));
      if (pl) lines.push('', pl);
      return lines.join('\n');
    }

    case 'alert': {
      if (ctx.alerts.length === 0) return 'Nenhum alerta ativo no momento.';
      const lines = ctx.alerts.slice(0, 3).map((a) => `- ${a.message}${a.evidence[0] ? ` (${a.evidence[0]})` : ''}`);
      const pl = proposalsLine(await createAlertProposals(ctx, tools, state));
      const out = ['Detectei alguns pontos nos seus dados:', ...lines];
      if (pl) out.push('', pl);
      if (ctx.alerts.some((a) => a.kind === 'recurring_pain')) out.push('', 'Sobre a dor recorrente: se continuar, procure um médico ou fisioterapeuta.');
      return out.join('\n');
    }
  }
}
