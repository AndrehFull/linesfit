import type { EngineApi } from './types.js';
import { EXERCISES, alternativesFor, findExercise, searchExercises } from './catalog.js';
import { applyProposalToPlan, generateTrainingPlan } from './plan.js';
import { adjustDayForCheckIn, suggestLoads } from './progression.js';
import { computeMetricLines, computeMuscleStates, computeStatusSignals, detectAlerts, estimateOneRepMax, streakWeeks, weightTrend } from './metrics.js';
import { computeNutritionTargets } from './nutrition.js';
import { FOODS, searchFoods } from './foods.js';
import { analyzeMealPhoto } from './meal-analysis.js';
import { screenUserText } from './safety.js';
import { createOpenRouterClient } from './llm/openrouter.js';
import { createMockLlm } from './llm/mock.js';
import { runCoachAgent } from './coach/agent.js';
import { COACH_PROMPT_VERSION } from './coach/prompts.js';

export * from './types.js';

export {
  EXERCISES, findExercise, searchExercises, alternativesFor,
  generateTrainingPlan, applyProposalToPlan, suggestLoads, adjustDayForCheckIn,
  estimateOneRepMax, computeStatusSignals, detectAlerts, computeMuscleStates, computeMetricLines, weightTrend, streakWeeks,
  computeNutritionTargets, FOODS, searchFoods, analyzeMealPhoto,
  screenUserText,
  createOpenRouterClient, createMockLlm, runCoachAgent, COACH_PROMPT_VERSION,
};

// extra helpers (not part of EngineApi, but useful for the API layer)
export { lastPerformance, formatPerformance } from './progression.js';
export { estimateDayMinutes, MINUTES_PER_SET } from './plan.js';
export { bestFoodMatch, findFood } from './foods.js';
export { energyFloorKcal } from './nutrition.js';
export { localDate, isoWeekKey } from './util.js';
export { toolDefinitions } from './coach/tools.js';
export { MOCK_THROW, type MockLlmClient } from './llm/mock.js';

/** compile-time check that every EngineApi member is implemented with the right signature */
export const engine: EngineApi = {
  EXERCISES, findExercise, searchExercises, alternativesFor,
  generateTrainingPlan, applyProposalToPlan, suggestLoads, adjustDayForCheckIn,
  estimateOneRepMax, computeStatusSignals, detectAlerts, computeMuscleStates, computeMetricLines, weightTrend, streakWeeks,
  computeNutritionTargets, FOODS, searchFoods, analyzeMealPhoto,
  screenUserText,
  createOpenRouterClient, createMockLlm, runCoachAgent, COACH_PROMPT_VERSION,
};
