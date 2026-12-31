'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import type { ActivityLevel, BodyScan, Equipment, Experience, Goal, InterviewInput, Measurements, Sex } from '@linesfit/contracts';
import { interviewSchema } from '@linesfit/contracts';
import { invalidate, useApi } from '@/lib/api/hooks';
import { getApi } from '@/lib/api';
import { friendlyError } from '@/lib/api/errors';
import { ACTIVITY_LABEL, EQUIPMENT_LABEL, EXPERIENCE_LABEL, GOAL_LABEL } from '@/lib/labels';
import { formatCm, formatKg } from '@/lib/format';
import { Button, ProgressSteps, cx } from '@/components/ui/primitives';
import { ChipGroup, DecimalField, Field, OptionList, TextField } from '@/components/ui/inputs';
import { EMPTY_SCAN, ScanForm, ScanResult, isAdult, scanReady, sendScan, type ScanDraft } from '@/components/body/BodyScan';
import { BrandMark, Icon } from '@/components/ui/Icon';

type Draft = {
  goal: Goal | null; experience: Experience | null; daysPerWeek: number | null; sessionMinutes: number | null; equipment: Equipment | null;
  preferredExercises: string[]; avoidedExercises: string[]; injuries: string; hasMedicalClearance: boolean | null;
  sex: Sex | null; birthYear: number | null; heightCm: number | null; weightKg: number | null; activityLevel: ActivityLevel | null;
  measurements: Measurements; dietaryRestrictions: string; mealsPerDay: number;
};

const EMPTY: Draft = {
  goal: null, experience: null, daysPerWeek: null, sessionMinutes: null, equipment: null, preferredExercises: [], avoidedExercises: [],
  injuries: '', hasMedicalClearance: null, sex: null, birthYear: null, heightCm: null, weightKg: null, activityLevel: null,
  measurements: {}, dietaryRestrictions: '', mealsPerDay: 4,
};

const STEPS = ['Objetivo', 'Experiência', 'Rotina', 'Equipamento', 'Exercícios', 'Saúde', 'Corpo', 'Medidas', 'Alimentação', 'Fotos', 'Revisão'] as const;

const MEASURE_FIELDS: Array<{ key: keyof Measurements; label: string; min: number; max: number; how: string }> = [
  { key: 'neckCm', label: 'Pescoço', min: 25, max: 60, how: 'Logo abaixo do pomo de adão.' },
  { key: 'shouldersCm', label: 'Ombros', min: 70, max: 180, how: 'Volta completa na parte mais larga dos ombros.' },
  { key: 'chestCm', label: 'Peito', min: 50, max: 200, how: 'Na linha dos mamilos, após expirar.' },
  { key: 'armCm', label: 'Braço', min: 15, max: 70, how: 'Meio do braço, relaxado.' },
  { key: 'waistCm', label: 'Cintura', min: 40, max: 200, how: 'Na altura do umbigo, sem encolher a barriga.' },
  { key: 'hipCm', label: 'Quadril', min: 50, max: 200, how: 'Na parte mais larga dos glúteos.' },
  { key: 'thighCm', label: 'Coxa', min: 30, max: 100, how: 'Logo abaixo do glúteo.' },
  { key: 'calfCm', label: 'Panturrilha', min: 20, max: 70, how: 'Na parte mais larga.' },
];

function toInput(d: Draft): InterviewInput | null {
  const r = interviewSchema.safeParse(d);
  return r.success ? r.data : null;
}

function stepValid(step: number, d: Draft): boolean {
  switch (step) {
    case 0: return !!d.goal;
    case 1: return !!d.experience;
    case 2: return !!d.daysPerWeek && !!d.sessionMinutes;
    case 3: return !!d.equipment;
    case 5: return d.hasMedicalClearance !== null;
    case 6: return !!d.sex && !!d.birthYear && d.birthYear >= 1920 && d.birthYear <= 2015 && !!d.heightCm && d.heightCm >= 120 && d.heightCm <= 230 && !!d.weightKg && d.weightKg >= 30 && d.weightKg <= 300 && !!d.activityLevel;
    case 7: return MEASURE_FIELDS.every((f) => { const v = d.measurements[f.key]; return v === undefined || (v >= f.min && v <= f.max); });
    case 10: return !!toInput(d);
    default: return true;
  }
}

export function OnboardingScreen() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [d, setD] = useState<Draft>(EMPTY);
  const [focusMeasure, setFocusMeasure] = useState<keyof Measurements | null>(null);
  const [phase, setPhase] = useState<'form' | 'generating' | 'scan' | 'error'>('form');
  const [draft, setDraft] = useState<ScanDraft>(EMPTY_SCAN);
  const [scan, setScan] = useState<BodyScan | null>(null);
  const [scanError, setScanError] = useState<unknown>(null);
  const [error, setError] = useState<unknown>(null);
  const [custom, setCustom] = useState({ preferred: '', avoided: '' });
  const profile = useApi('profile', (api) => api.getProfile());
  const exercises = useApi('exercises', (api) => api.exercises());

  // pré-preenche com entrevista existente
  useEffect(() => {
    const iv = profile.data?.interview;
    if (iv) setD({ ...EMPTY, ...iv, measurements: { ...iv.measurements } });
  }, [profile.data]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const valid = stepValid(step, d);
  const exerciseNames = useMemo(() => (exercises.data ?? []).filter((e) => !d.equipment || e.equipment.includes(d.equipment)).map((e) => e.name), [exercises.data, d.equipment]);

  async function finish() {
    const input = toInput(d);
    if (!input) return;
    setPhase('generating');
    setError(null);
    const started = Date.now();
    try {
      const api = getApi();
      await api.putProfile(input);
      await api.generatePlan();
      if (draft.photos.length) {
        // o plano já existe: se a avaliação falhar, ele não se perde
        await runScan();
        return;
      }
      const wait = Math.max(0, 2600 - (Date.now() - started));
      await new Promise((r) => setTimeout(r, wait));
      await invalidate('me', 'today', 'profile', 'plan', 'plans', 'body', 'status', 'targets', 'nutrition', 'coach');
      router.replace('/');
    } catch (e) {
      setError(e);
      setPhase('error');
    }
  }

  async function runScan() {
    setPhase('generating');
    setScanError(null);
    try {
      setScan(await sendScan(draft, d.measurements));
    } catch (e) {
      setScanError(e);
    }
    setPhase('scan');
  }

  async function leave() {
    await invalidate();
    router.replace('/');
  }

  if (phase === 'generating') return <Generating photos={draft.photos.length > 0} />;
  if (phase === 'scan') return (
    <main className="flow">
      <section className="flow__body reveal">
        <Step title={scan ? 'Sua avaliação' : 'Seu plano está pronto'} sub={scan ? 'Seu ponto de partida. Repita a cada 4 semanas para comparar.' : 'Só a avaliação das fotos não deu certo.'}>
          {scan ? <ScanResult scan={scan} sex={d.sex ?? 'male'} /> : <p className="field__error" role="alert">{friendlyError(scanError)}</p>}
        </Step>
      </section>
      <footer className="flow__foot">
        {scan ? null : <Button variant="ghost" onClick={() => void runScan()}>Tentar de novo</Button>}
        <Button variant="primary" size="lg" block onClick={() => void leave()}>Ver meu plano</Button>
      </footer>
      {scan ? null : <p className="tiny faint">Você também pode refazer as fotos depois, em Evolução.</p>}
    </main>
  );

  const next = () => {
    if (!valid || (step === 9 && !scanReady(draft))) return;
    if (step === STEPS.length - 1) void finish();
    else {
      setStep(step + 1);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <main className="flow">
      <header className="flow__head">
        <div className="row-between">
          <button type="button" className="btn btn--ghost btn--icon" onClick={() => setStep(Math.max(0, step - 1))} disabled={step === 0} aria-label="Etapa anterior">
            <Icon name="chevronLeft" />
          </button>
          <span className="eyebrow">{step + 1}/{STEPS.length} · {STEPS[step]}</span>
          <span style={{ width: 44 }} />
        </div>
        <ProgressSteps total={STEPS.length} current={step} />
      </header>

      <section className="flow__body reveal" key={step} aria-live="polite">
        {step === 0 && (
          <Step title="Qual é o seu objetivo principal?" sub="Isso define volume, metas de calorias e como medimos seu progresso.">
            <OptionList label="Objetivo" value={d.goal} onChange={(v) => set('goal', v)} options={[
              { value: 'hypertrophy', title: GOAL_LABEL.hypertrophy, desc: 'Superávit leve, foco em volume e progressão de carga.' },
              { value: 'fat_loss', title: GOAL_LABEL.fat_loss, desc: 'Déficit moderado preservando massa magra.' },
              { value: 'recomposition', title: GOAL_LABEL.recomposition, desc: 'Manutenção calórica, perder gordura e ganhar músculo.' },
              { value: 'strength', title: GOAL_LABEL.strength, desc: 'Cargas altas nos básicos, menos repetições.' },
              { value: 'health', title: GOAL_LABEL.health, desc: 'Constância, mobilidade e bem-estar.' },
            ]} />
          </Step>
        )}
        {step === 1 && (
          <Step title="Quanta experiência você tem com musculação?">
            <OptionList label="Experiência" value={d.experience} onChange={(v) => set('experience', v)} options={[
              { value: 'beginner', title: EXPERIENCE_LABEL.beginner, desc: 'Menos de 6 meses treinando com regularidade.' },
              { value: 'intermediate', title: EXPERIENCE_LABEL.intermediate, desc: '6 meses a 3 anos, conhece os exercícios básicos.' },
              { value: 'advanced', title: EXPERIENCE_LABEL.advanced, desc: 'Mais de 3 anos, progride devagar e controla a técnica.' },
            ]} />
          </Step>
        )}
        {step === 2 && (
          <Step title="Como é a sua rotina?" sub="Seja realista: constância vale mais que volume.">
            <Field label="Dias de treino por semana">
              <ChipGroup label="Dias por semana" value={d.daysPerWeek ? [String(d.daysPerWeek)] : []} onChange={(v) => set('daysPerWeek', Number(v[0]))} options={['2', '3', '4', '5', '6'].map((x) => ({ value: x, label: `${x} dias` }))} />
            </Field>
            <Field label="Duração de cada treino">
              <ChipGroup label="Duração" value={d.sessionMinutes ? [String(d.sessionMinutes)] : []} onChange={(v) => set('sessionMinutes', Number(v[0]))} options={['30', '45', '60', '75', '90'].map((x) => ({ value: x, label: `${x} min` }))} />
            </Field>
          </Step>
        )}
        {step === 3 && (
          <Step title="Onde você vai treinar?">
            <OptionList label="Equipamento" value={d.equipment} onChange={(v) => set('equipment', v)} options={[
              { value: 'full_gym', title: EQUIPMENT_LABEL.full_gym, desc: 'Barras, máquinas, polias e halteres.' },
              { value: 'home_dumbbells', title: EQUIPMENT_LABEL.home_dumbbells, desc: 'Par de halteres e um banco.' },
              { value: 'bodyweight', title: EQUIPMENT_LABEL.bodyweight, desc: 'Sem equipamento.' },
            ]} />
          </Step>
        )}
        {step === 4 && (
          <Step title="Exercícios que você gosta ou quer evitar" sub="Opcional. O coach respeita isso ao montar e ajustar o plano.">
            <Field label="Preferidos">
              <ChipGroup size="sm" multiple label="Exercícios preferidos" value={d.preferredExercises} onChange={(v) => set('preferredExercises', v.slice(0, 30))}
                options={[...new Set([...exerciseNames.slice(0, 14), ...d.preferredExercises])].filter((n) => !d.avoidedExercises.includes(n)).map((n) => ({ value: n, label: n }))} />
              <AddCustom value={custom.preferred} onChange={(v) => setCustom({ ...custom, preferred: v })} onAdd={(v) => set('preferredExercises', [...new Set([...d.preferredExercises, v])])} label="Adicionar preferido" />
            </Field>
            <Field label="Evitar">
              <ChipGroup size="sm" multiple label="Exercícios a evitar" value={d.avoidedExercises} onChange={(v) => set('avoidedExercises', v.slice(0, 30))}
                options={[...new Set([...exerciseNames.slice(0, 14), ...d.avoidedExercises])].filter((n) => !d.preferredExercises.includes(n)).map((n) => ({ value: n, label: n }))} />
              <AddCustom value={custom.avoided} onChange={(v) => setCustom({ ...custom, avoided: v })} onAdd={(v) => set('avoidedExercises', [...new Set([...d.avoidedExercises, v])])} label="Adicionar exercício a evitar" />
            </Field>
          </Step>
        )}
        {step === 5 && (
          <Step title="Saúde e lesões" sub="Isso protege você: o coach evita movimentos que estressam regiões sensíveis.">
            <Field label="Lesões, dores ou limitações (opcional)" htmlFor="inj">
              <textarea id="inj" className="textarea" maxLength={1000} placeholder="Ex.: ombro direito incomoda acima da cabeça; hérnia lombar em 2022…" value={d.injuries} onChange={(e) => set('injuries', e.target.value)} />
            </Field>
            <Field label="Você tem liberação médica para atividade física intensa?">
              <OptionList label="Liberação médica" value={d.hasMedicalClearance === null ? null : d.hasMedicalClearance ? 'yes' : 'no'} onChange={(v) => set('hasMedicalClearance', v === 'yes')} options={[
                { value: 'yes', title: 'Sim, estou liberado(a)', desc: 'Ou não tenho nenhuma condição que exija acompanhamento.' },
                { value: 'no', title: 'Não / estou em acompanhamento', desc: 'Vamos começar com intensidade conservadora.' },
              ]} />
            </Field>
            {d.hasMedicalClearance === false ? (
              <p className="notice"><Icon name="shield" size={18} /> Recomendamos conversar com seu médico antes de treinar. O plano será conservador e o coach não prescreve nada para condições clínicas.</p>
            ) : null}
          </Step>
        )}
        {step === 6 && (
          <Step title="Seus dados corporais" sub="Usados para calcular gasto calórico e as proporções do seu holograma.">
            <Field label="Sexo biológico">
              <ChipGroup label="Sexo" value={d.sex ? [d.sex] : []} onChange={(v) => set('sex', v[0] as Sex)} options={[{ value: 'female', label: 'Feminino' }, { value: 'male', label: 'Masculino' }]} />
            </Field>
            <div className="grid-cards">
              <TextField label="Ano de nascimento" inputMode="numeric" maxLength={4} placeholder="1993" value={d.birthYear ?? ''} onChange={(e) => set('birthYear', e.target.value ? Number(e.target.value.replace(/\D/g, '')) : null)}
                error={d.birthYear && (d.birthYear < 1920 || d.birthYear > 2015) ? 'Entre 1920 e 2015' : null} />
              <DecimalField label="Altura" unit="cm" value={d.heightCm} onChange={(v) => set('heightCm', v)} min={120} max={230} placeholder="175" />
              <DecimalField label="Peso" unit="kg" value={d.weightKg} onChange={(v) => set('weightKg', v)} min={30} max={300} placeholder="75" />
            </div>
            <Field label="Nível de atividade fora do treino">
              <OptionList label="Atividade" value={d.activityLevel} onChange={(v) => set('activityLevel', v)} options={[
                { value: 'sedentary', title: ACTIVITY_LABEL.sedentary, desc: 'Trabalho sentado, pouca caminhada.' },
                { value: 'light', title: ACTIVITY_LABEL.light, desc: 'Caminha um pouco no dia a dia.' },
                { value: 'moderate', title: ACTIVITY_LABEL.moderate, desc: 'Em pé boa parte do dia ou ~8 mil passos.' },
                { value: 'high', title: ACTIVITY_LABEL.high, desc: 'Trabalho físico ou mais de 12 mil passos.' },
                { value: 'very_high', title: ACTIVITY_LABEL.very_high, desc: 'Trabalho pesado + esportes.' },
              ]} />
            </Field>
          </Step>
        )}
        {step === 7 && (
          <Step title="Medidas com fita (opcional)" sub="Com fita métrica, medidas reais deixam o holograma fiel ao seu corpo. Pode pular e preencher depois.">
            <div className="measure">
              <MeasureGuide focus={focusMeasure} values={d.measurements} />
              <div className="measure__fields">
                {MEASURE_FIELDS.map((f) => (
                  <div key={f.key} onFocus={() => setFocusMeasure(f.key)} onBlur={() => setFocusMeasure(null)}>
                    <DecimalField label={f.label} unit="cm" hint={f.how} min={f.min} max={f.max} value={d.measurements[f.key] ?? null}
                      onChange={(v) => setD((x) => {
                        const m = { ...x.measurements };
                        if (v === null) delete m[f.key];
                        else m[f.key] = v;
                        return { ...x, measurements: m };
                      })} />
                  </div>
                ))}
              </div>
            </div>
          </Step>
        )}
        {step === 8 && (
          <Step title="Alimentação" sub="Para montar metas e sugestões que caibam na sua rotina.">
            <Field label="Refeições por dia">
              <ChipGroup label="Refeições por dia" value={[String(d.mealsPerDay)]} onChange={(v) => set('mealsPerDay', Number(v[0]))} options={['2', '3', '4', '5', '6'].map((x) => ({ value: x, label: x }))} />
            </Field>
            <Field label="Restrições, alergias ou preferências (opcional)" htmlFor="diet">
              <textarea id="diet" className="textarea" maxLength={500} placeholder="Ex.: intolerância à lactose, vegetariano, não gosto de peixe…" value={d.dietaryRestrictions} onChange={(e) => set('dietaryRestrictions', e.target.value)} />
            </Field>
          </Step>
        )}
        {step === 9 && (
          <Step title="Avaliação por fotos (opcional)" sub="Estima seu percentual de gordura e suas medidas, mostra o que priorizar e deixa o holograma com o seu corpo.">
            {isAdult(d.birthYear) ? <ScanForm draft={draft} onChange={setDraft} /> : <p className="muted">A avaliação por foto é só para maiores de 18 anos. Seu plano funciona normalmente sem ela.</p>}
            {isAdult(d.birthYear) && (!d.measurements.waistCm || !d.measurements.neckCm) ? <p className="small muted">Dica: com cintura e pescoço medidos na fita (duas etapas atrás), o percentual fica mais preciso.</p> : null}
          </Step>
        )}
        {step === 10 && (
          <Step title="Revise antes de gerar" sub="Você pode editar tudo depois no perfil.">
            <dl className="kv review">
              <dt>Objetivo</dt><dd>{d.goal ? GOAL_LABEL[d.goal] : '—'}</dd>
              <dt>Experiência</dt><dd>{d.experience ? EXPERIENCE_LABEL[d.experience] : '—'}</dd>
              <dt>Rotina</dt><dd>{d.daysPerWeek} dias · {d.sessionMinutes} min</dd>
              <dt>Equipamento</dt><dd>{d.equipment ? EQUIPMENT_LABEL[d.equipment] : '—'}</dd>
              <dt>Corpo</dt><dd>{d.heightCm ? formatCm(d.heightCm) : '—'} · {formatKg(d.weightKg)}</dd>
              <dt>Atividade</dt><dd>{d.activityLevel ? ACTIVITY_LABEL[d.activityLevel] : '—'}</dd>
              <dt>Medidas</dt><dd>{Object.keys(d.measurements).length} de 8</dd>
              <dt>Fotos</dt><dd>{draft.photos.length ? `${draft.photos.length} de 3` : 'Sem fotos'}</dd>
              <dt>Refeições/dia</dt><dd>{d.mealsPerDay}</dd>
              <dt>Liberação médica</dt><dd>{d.hasMedicalClearance ? 'Sim' : 'Não'}</dd>
            </dl>
            {d.injuries ? <p className="small muted"><strong>Lesões:</strong> {d.injuries}</p> : null}
            {!toInput(d) ? <p className="field__error">Há campos obrigatórios faltando. Volte às etapas anteriores.</p> : null}
          </Step>
        )}
        {phase === 'error' ? (
          <p className="field__error" role="alert">Não foi possível gerar seu plano: {friendlyError(error)}</p>
        ) : null}
      </section>

      <footer className="flow__foot">
        {step === 7 ? <Button variant="ghost" onClick={() => setStep(step + 1)}>Pular</Button> : null}
        <Button variant="primary" size="lg" block onClick={next} disabled={!valid || (step === 9 && !scanReady(draft))} icon={step === STEPS.length - 1 ? 'sparkle' : undefined}>
          {step === STEPS.length - 1 ? (phase === 'error' ? 'Tentar novamente' : 'Gerar meu plano') : 'Continuar'}
        </Button>
      </footer>
    </main>
  );
}

function Step({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="stack-lg">
      <div className="stack-sm">
        <h1 className="flow__title">{title}</h1>
        {sub ? <p className="muted">{sub}</p> : null}
      </div>
      <div className="stack">{children}</div>
    </div>
  );
}

function AddCustom({ value, onChange, onAdd, label }: { value: string; onChange: (v: string) => void; onAdd: (v: string) => void; label: string }) {
  const add = () => {
    const v = value.trim().slice(0, 80);
    if (v) { onAdd(v); onChange(''); }
  };
  return (
    <div className="row" style={{ marginTop: 8 }}>
      <input className="input" aria-label={label} placeholder="Outro exercício…" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} />
      <Button variant="secondary" iconOnly icon="plus" onClick={add} aria-label={label} />
    </div>
  );
}

/** Guia visual: silhueta com as linhas de medição; destaca a medida em foco. */
function MeasureGuide({ focus, values }: { focus: keyof Measurements | null; values: Measurements }) {
  const marks: Array<{ key: keyof Measurements; y: number; x1: number; x2: number; side?: 'arm' | 'leg' }> = [
    { key: 'neckCm', y: 52, x1: 88, x2: 112 },
    { key: 'shouldersCm', y: 66, x1: 58, x2: 142 },
    { key: 'chestCm', y: 86, x1: 70, x2: 130 },
    { key: 'armCm', y: 98, x1: 40, x2: 62, side: 'arm' },
    { key: 'waistCm', y: 122, x1: 74, x2: 126 },
    { key: 'hipCm', y: 146, x1: 70, x2: 130 },
    { key: 'thighCm', y: 170, x1: 72, x2: 98, side: 'leg' },
    { key: 'calfCm', y: 226, x1: 76, x2: 96, side: 'leg' },
  ];
  return (
    <svg className="measure__guide" viewBox="0 0 200 290" role="img" aria-label="Guia de onde medir com a fita">
      <g fill="rgba(61,224,255,0.06)" stroke="rgba(61,224,255,0.45)" strokeWidth="1.2" strokeLinejoin="round">
        <ellipse cx="100" cy="28" rx="15" ry="19" />
        <path d="M92 46 L92 56 L62 64 Q52 68 50 82 L42 140 L48 142 L60 92 L66 120 L70 150 L72 196 L76 270 L92 270 L96 196 L100 160 L104 196 L108 270 L124 270 L128 196 L130 150 L134 120 L140 92 L152 142 L158 140 L150 82 Q148 68 138 64 L108 56 L108 46 Z" />
      </g>
      {marks.map((m) => {
        const on = focus === m.key;
        const has = values[m.key] !== undefined;
        return (
          <g key={m.key} className={cx('measure__mark', on && 'is-on', has && 'has')}>
            <line x1={m.x1} x2={m.x2} y1={m.y} y2={m.y} strokeDasharray={has ? undefined : '3 3'} />
            <circle cx={m.x2} cy={m.y} r={on ? 3.5 : 2.2} />
          </g>
        );
      })}
    </svg>
  );
}

const GEN_STEPS = ['Lendo sua entrevista', 'Calculando volume semanal por músculo', 'Selecionando exercícios', 'Definindo cargas iniciais e progressão', 'Calculando metas de calorias e macros', 'Calibrando o holograma'];

function Generating({ photos }: { photos: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setI((x) => Math.min(GEN_STEPS.length - 1, x + 1)), 450);
    return () => window.clearInterval(id);
  }, []);
  return (
    <main className="generating" role="status" aria-live="polite">
      <div className="generating__orb" aria-hidden="true">
        <span /><span /><span />
        <BrandMark size={56} />
      </div>
      <h1>Gerando seu plano</h1>
      {photos ? <p className="muted">Analisando também suas fotos. Pode levar até um minuto.</p> : null}
      <ul className="generating__steps">
        {GEN_STEPS.map((s, k) => (
          <li key={s} data-state={k < i ? 'done' : k === i ? 'active' : 'todo'}>
            <Icon name={k < i ? 'check' : 'sparkle'} size={16} />
            {s}
          </li>
        ))}
      </ul>
    </main>
  );
}
