import type { ActivityIntensity, ActivityKind } from '@linesfit/contracts';
import type {
  ActivityLevel, CoachNote, Equipment, Experience, Goal, MealType, MuscleGroup, PainLocation, ProposalKind,
  StatusArea, StatusLevel,
} from '@linesfit/contracts';

export const GOAL_LABEL: Record<Goal, string> = {
  hypertrophy: 'Ganhar massa muscular',
  fat_loss: 'Perder gordura',
  recomposition: 'Recomposição corporal',
  strength: 'Ganhar força',
  health: 'Saúde e condicionamento',
};

export const EXPERIENCE_LABEL: Record<Experience, string> = {
  beginner: 'Iniciante',
  intermediate: 'Intermediário',
  advanced: 'Avançado',
};

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  full_gym: 'Academia completa',
  home_dumbbells: 'Halteres em casa',
  bodyweight: 'Peso corporal',
};

export const ACTIVITY_LABEL: Record<ActivityLevel, string> = {
  sedentary: 'Sedentário',
  light: 'Leve',
  moderate: 'Moderado',
  high: 'Alto',
  very_high: 'Muito alto',
};

export const MUSCLE_LABEL: Record<MuscleGroup, string> = {
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  forearms: 'Antebraços',
  core: 'Core',
  glutes: 'Glúteos',
  quads: 'Quadríceps',
  hamstrings: 'Posteriores',
  calves: 'Panturrilhas',
};

export const PAIN_LABEL: Record<PainLocation, string> = {
  shoulder: 'Ombro',
  elbow: 'Cotovelo',
  wrist: 'Punho',
  lower_back: 'Lombar',
  knee: 'Joelho',
  hip: 'Quadril',
  ankle: 'Tornozelo',
  neck: 'Pescoço',
  other: 'Outro',
};

export const MEAL_TYPE_LABEL: Record<MealType, string> = {
  breakfast: 'Café da manhã',
  lunch: 'Almoço',
  snack: 'Lanche',
  dinner: 'Jantar',
  supper: 'Ceia',
  other: 'Outra',
};

export const MEAL_TYPE_ORDER: MealType[] = ['breakfast', 'lunch', 'snack', 'dinner', 'supper', 'other'];

export const STATUS_AREA_LABEL: Record<StatusArea, string> = {
  training: 'Treino',
  nutrition: 'Nutrição',
  recovery: 'Recuperação',
  body: 'Corpo',
};

export const STATUS_LEVEL_LABEL: Record<StatusLevel, string> = {
  on_track: 'No caminho',
  attention: 'Atenção',
  off_track: 'Fora do caminho',
  insufficient_data: 'Poucos dados',
};

export const PROPOSAL_KIND_LABEL: Record<ProposalKind, string> = {
  swap_exercise: 'Troca de exercício',
  adjust_volume: 'Ajuste de volume',
  deload: 'Semana de deload',
  new_block: 'Novo bloco',
  reduce_days: 'Menos dias',
  nutrition_target: 'Meta nutricional',
  other: 'Sugestão',
};

export const NOTE_CATEGORY_LABEL: Record<CoachNote['category'], string> = {
  injury: 'Lesão',
  preference: 'Preferência',
  routine: 'Rotina',
  goal: 'Objetivo',
  nutrition: 'Nutrição',
  other: 'Outro',
};

export const MUSCLE_STATE_LABEL = {
  trained: 'Treinado',
  recovering: 'Recuperando',
  focus: 'Foco do coach',
  idle: 'Sem estímulo',
} as const;

export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = {
  run: 'Corrida', treadmill: 'Esteira', walk: 'Caminhada', bike: 'Bike', elliptical: 'Elíptico', swim: 'Natação', sport: 'Esporte', other: 'Outra',
};
export const INTENSITY_LABEL: Record<ActivityIntensity, string> = { light: 'Leve', moderate: 'Moderada', hard: 'Forte' };
