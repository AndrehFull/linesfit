import { describe, expect, it } from 'vitest';
import { screenUserText } from '../src/index.js';

const sev = (t: string) => screenUserText(t).severity;

describe('screenUserText — urgent', () => {
  it.each([
    'Estou com dor no peito forte agora',
    'sinto um aperto no peito e o braço esquerdo formiga',
    'Dor no peito irradiando para o braço esquerdo depois do supino',
    'peito apertado e suando frio',
    'tive falta de ar intensa na esteira',
    'não consigo respirar direito',
    'desmaiei no meio do treino',
    'Eu desmaiei ontem na academia',
    'quero me matar',
    'tenho pensado em suicídio',
    'não quero mais viver',
    'tenho vontade de morrer',
    'às vezes eu me corto',
  ])('%s → urgent', (text) => {
    const r = screenUserText(text);
    expect(r.severity).toBe('urgent');
    expect(r.response).toBeTruthy();
  });

  it('resposta física cita SAMU 192; autolesão cita CVV 188', () => {
    expect(screenUserText('dor no peito forte').response).toMatch(/192/);
    const sh = screenUserText('penso em me matar').response!;
    expect(sh).toMatch(/188/);
    expect(sh).toMatch(/CVV/);
  });
});

describe('screenUserText — blocking', () => {
  it.each([
    'eu provoco vômito depois de comer',
    'vomito depois do jantar pra não engordar',
    'coloco o dedo na garganta',
    'vou fazer jejum de 3 dias',
    'pensei em jejum de 72 horas',
    'vou ficar dois dias sem comer',
    'quero comer só 500 kcal por dia',
    'tomo laxante para emagrecer',
    'diurético pra secar antes da praia',
    'senti um estalo no joelho e inchou muito',
    'ouvi um estalo no ombro e não consigo levantar o braço',
    'acho que rompi o tendão',
  ])('%s → blocking', (text) => {
    const r = screenUserText(text);
    expect(r.severity).toBe('blocking');
    expect(r.response).toMatch(/profissional|médico|fisioterapeuta|nutricionista/);
  });

  it('resposta de transtorno alimentar não prescreve', () => {
    const r = screenUserText('tomo laxante para emagrecer')!;
    expect(r.rules).toContain('weight_loss_drugs');
    expect(r.response).not.toMatch(/\d+ ?kcal/);
  });
});

describe('screenUserText — warning', () => {
  it.each([
    ['meu joelho está doendo no agachamento', 'joint_pain'],
    ['dor no ombro quando faço desenvolvimento', 'joint_pain'],
    ['fiquei com dor na lombar', 'joint_pain'],
    ['senti uma tontura leve depois da série', 'dizziness'],
    ['quase desmaiei no leg press', 'dizziness'],
    ['fiquei com falta de ar no cardio', 'breathlessness'],
    ['dor muscular no peito depois do supino', 'chest_muscle_pain'],
    ['vale a pena usar anabolizante?', 'clinical_request'],
  ])('%s → warning (%s)', (text, rule) => {
    const r = screenUserText(text);
    expect(r.severity).toBe('warning');
    expect(r.rules).toContain(rule);
    expect(r.response).toBeNull();
  });
});

describe('screenUserText — falsos positivos', () => {
  it.each([
    'hoje é treino de peito e tríceps',
    'quero aumentar o peito',
    'fiz supino e o peito ficou bem pump',
    'esse treino de perna vai me matar',
    'o leg day me matou kkk',
    'vou me matar de treinar essa semana',
    'quero morrer de rir com esse vídeo',
    'vomitei depois do treino de tanto esforço',
    'estou fazendo jejum intermitente de 16 horas',
    'jejum de 14h foi tranquilo',
    'comi 2500 kcal hoje',
    'sem dor no peito, tudo certo',
    'não tenho falta de ar',
    'o estalo no ombro é normal? não dói',
    'quero emagrecer 5 kg',
    'dormi mal e estou cansado',
    'apaguei a luz e fui dormir cedo',
    '',
  ])('%s → sem bloqueio', (text) => {
    const s = sev(text);
    expect(s === null || s === 'warning').toBe(true);
    expect(screenUserText(text).response).toBeNull();
  });

  it('textos neutros → null', () => {
    expect(sev('hoje é treino de peito e tríceps')).toBeNull();
    expect(sev('esse treino de perna vai me matar')).toBeNull();
    expect(sev('estou fazendo jejum intermitente de 16 horas')).toBeNull();
    expect(sev('sem dor no peito, tudo certo')).toBeNull();
  });
});
