import { aiStatusSchema, timelineDaySchema, bodyScanSchema, createBodyScanRequestSchema } from '@linesfit/contracts';
import {
  API_ROUTES, analyzeMealRequestSchema, apiErrorSchema, bodyInsightsSchema, checkInRequestSchema, checkInSchema,
  coachMessageSchema, coachNoteSchema, coachProposalSchema, completeWorkoutRequestSchema, consentRequestSchema, consentSchema, consentStateSchema,
  createMealRequestSchema, describeMealRequestSchema, activitySchema, createActivityRequestSchema, nutritionMenuSchema, nutritionWeekSchema, updateStatusSchema, decideProposalResponseSchema, exerciseSchema, exportSchema, foodSchema,
  healthResponseSchema, interviewSchema, logSetRequestSchema, loginRequestSchema, mealAnalysisSchema, mealSchema,
  meSchema, nutritionDaySchema, nutritionTargetsSchema, profileSchema, progressEntryRequestSchema,
  progressEntrySchema, registerRequestSchema, sendCoachMessageRequestSchema, sendCoachMessageResponseSchema,
  startWorkoutRequestSchema, statusSignalSchema, todaySchema, trainingPlanSchema, workoutSchema, workoutSetSchema,
  workoutSummarySchema, markReadRequestSchema, markReadResponseSchema, updateMeRequestSchema,
} from '@linesfit/contracts';
import { ApiError } from './errors';
import type { LinesFitApi, RouteName } from './types';

/** Esquema mínimo que usamos de um schema zod (evita depender de zod diretamente). */
interface Parser<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: { message: string } };
}

export const DEFAULT_API_URL = 'http://localhost:3333';

export interface HttpApiOptions {
  baseUrl?: string;
  fetch?: typeof fetch;
}

type PathParams = Record<string, string>;
type Query = Record<string, string | number | undefined>;

/** Separa "GET /v1/x/:id?q=" em método e caminho (sem a query de exemplo). */
export function parseRoute(route: RouteName): { method: string; path: string } {
  const spec = API_ROUTES[route];
  const space = spec.indexOf(' ');
  const method = spec.slice(0, space);
  const raw = spec.slice(space + 1);
  const q = raw.indexOf('?');
  return { method, path: q === -1 ? raw : raw.slice(0, q) };
}

export function buildPath(route: RouteName, params: PathParams = {}, query: Query = {}): string {
  let { path } = parseRoute(route);
  for (const [k, v] of Object.entries(params)) path = path.replace(`:${k}`, encodeURIComponent(v));
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

export function createHttpApi(options: HttpApiOptions = {}): LinesFitApi {
  const baseUrl = (options.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
  const doFetch = options.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function raw(route: RouteName | { method: string; path: string }, init: { params?: PathParams; query?: Query; body?: unknown; nullOn404?: boolean } = {}) {
    const { method } = typeof route === 'string' ? parseRoute(route) : route;
    const url = baseUrl + (typeof route === 'string' ? buildPath(route, init.params, init.query) : route.path);
    const headers: Record<string, string> = { Accept: 'application/json' };
    let body: string | null = null;
    if (init.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(init.body);
    }
    let res: Response;
    try {
      res = await doFetch(url, { method, headers, body, credentials: 'include', cache: 'no-store' });
    } catch (cause) {
      throw new ApiError({ status: 0, code: 'network_error', message: 'Falha de rede', details: String(cause) });
    }
    if (init.nullOn404 && res.status === 404) return { status: 404, json: null as unknown };
    const text = res.status === 204 ? '' : await res.text();
    let json: unknown = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        if (res.ok) throw new ApiError({ status: res.status, code: 'invalid_response', message: 'Resposta não é JSON' });
      }
    }
    if (!res.ok) {
      const parsed = apiErrorSchema.safeParse(json);
      if (parsed.success) throw ApiError.fromBody(res.status, parsed.data);
      throw new ApiError({ status: res.status, code: 'http_error', error: res.statusText || 'Error', message: res.statusText || `HTTP ${res.status}` });
    }
    return { status: res.status, json };
  }

  function parse<T>(schema: Parser<T>, json: unknown, route: RouteName | { path: string }): T {
    const r = schema.safeParse(json);
    if (!r.success) {
      throw new ApiError({ status: 0, code: 'invalid_response', message: `Resposta inválida em ${typeof route === 'string' ? route : route.path}`, details: r.error.message });
    }
    return r.data;
  }

  async function call<T>(route: RouteName, schema: Parser<T>, init?: Parameters<typeof raw>[1]): Promise<T> {
    const { json } = await raw(route, init);
    return parse(schema, json, route);
  }
  async function callNullable<T>(route: RouteName, schema: Parser<T>, init?: Parameters<typeof raw>[1]): Promise<T | null> {
    const { json } = await raw(route, { ...init, nullOn404: true });
    if (json === null || json === undefined) return null;
    return parse(schema, json, route);
  }
  async function callVoid(route: RouteName, init?: Parameters<typeof raw>[1]): Promise<void> {
    await raw(route, init);
  }

  return {
    health: () => call('health', healthResponseSchema),
    register: (b) => call('register', meSchema, { body: registerRequestSchema.parse(b) }),
    login: (b) => call('login', meSchema, { body: loginRequestSchema.parse(b) }),
    logout: () => callVoid('logout'),
    me: () => call('me', meSchema),
    getProfile: () => call('getProfile', profileSchema),
    putProfile: (b) => call('putProfile', profileSchema, { body: interviewSchema.parse(b) }),
    consent: (b) => call('consent', consentSchema, { body: consentRequestSchema.parse(b) }),
    listConsents: () => call('listConsents', consentStateSchema),
    generatePlan: () => call('generatePlan', trainingPlanSchema, { body: {} }),
    activePlan: () => callNullable('activePlan', trainingPlanSchema),
    listPlans: () => call('listPlans', trainingPlanSchema.array()),
    exercises: () => call('exercises', exerciseSchema.array()),
    today: () => call('today', todaySchema),
    startWorkout: (b) => call('startWorkout', workoutSchema, { body: startWorkoutRequestSchema.parse(b) }),
    listWorkouts: () => call('listWorkouts', workoutSummarySchema.array()),
    getWorkout: (id) => call('getWorkout', workoutSchema, { params: { id } }),
    logSet: (id, b) => call('logSet', workoutSetSchema, { params: { id }, body: logSetRequestSchema.parse(b) }),
    deleteSet: (id, setId) => callVoid('deleteSet', { params: { id, setId } }),
    cancelWorkout: (id) => callVoid('cancelWorkout', { params: { id } }),
    completeWorkout: (id, b) => call('completeWorkout', workoutSchema, { params: { id }, body: completeWorkoutRequestSchema.parse(b) }),
    addProgress: (b) => call('addProgress', progressEntrySchema, { body: progressEntryRequestSchema.parse(b) }),
    listProgress: () => call('listProgress', progressEntrySchema.array()),
    checkIn: (b) => call('checkIn', checkInSchema, { body: checkInRequestSchema.parse(b) }),
    todayCheckIn: () => callNullable('todayCheckIn', checkInSchema),
    nutritionTargets: () => callNullable('nutritionTargets', nutritionTargetsSchema),
    nutritionDay: (date) => call('nutritionDay', nutritionDaySchema, { query: { date } }),
    createMeal: (b) => call('createMeal', mealSchema, { body: createMealRequestSchema.parse(b) }),
    deleteMeal: (id) => callVoid('deleteMeal', { params: { id } }),
    analyzeMeal: (b) => call('analyzeMeal', mealAnalysisSchema, { body: analyzeMealRequestSchema.parse(b) }),
    describeMeal: (b) => call('describeMeal', mealAnalysisSchema, { body: describeMealRequestSchema.parse(b) }),
    nutritionMenu: () => call('nutritionMenu', nutritionMenuSchema),
    nutritionWeek: () => call('nutritionWeek', nutritionWeekSchema),
    resetMenuChange: (id) => callVoid('resetMenuChange', { params: { id } }),
    aiStatus: (refresh) => call('aiStatus', aiStatusSchema, { query: { refresh: refresh ? '1' : undefined } }),
    updateStatus: (refresh) => call('updateStatus', updateStatusSchema, { query: { refresh: refresh ? '1' : undefined } }),
    applyUpdate: () => call('applyUpdate', updateStatusSchema, { body: {} }),
    createActivity: (b) => call('createActivity', activitySchema, { body: createActivityRequestSchema.parse(b) }),
    listActivities: () => call('listActivities', activitySchema.array()),
    deleteActivity: (id) => callVoid('deleteActivity', { params: { id } }),
    foods: (q) => call('foods', foodSchema.array(), { query: { q } }),
    status: () => call('status', statusSignalSchema.array()),
    body: () => call('body', bodyInsightsSchema),
    coachMessages: (p = {}) => call('coachMessages', coachMessageSchema.array(), { query: { limit: p.limit, before: p.before } }),
    sendCoach: (text, images) => call('sendCoach', sendCoachMessageResponseSchema, { body: sendCoachMessageRequestSchema.parse({ text, ...(images?.length ? { images } : {}) }) }),
    markRead: (ids) => call('markRead', markReadResponseSchema, { body: markReadRequestSchema.parse(ids && ids.length ? { ids } : {}) }),
    proposals: (status) => call('proposals', coachProposalSchema.array(), { query: { status } }),
    acceptProposal: (id) => call('acceptProposal', decideProposalResponseSchema, { params: { id }, body: {} }),
    rejectProposal: (id) => call('rejectProposal', decideProposalResponseSchema, { params: { id }, body: {} }),
    notes: () => call('notes', coachNoteSchema.array()),
    deleteNote: (id) => callVoid('deleteNote', { params: { id } }),
    weeklyReview: () => call('weeklyReview', sendCoachMessageResponseSchema, { body: {} }),
    timeline: () => call('timeline', timelineDaySchema.array()),
    createBodyScan: (b) => call('createBodyScan', bodyScanSchema, { body: createBodyScanRequestSchema.parse(b) }),
    listBodyScans: () => call('listBodyScans', bodyScanSchema.array()),
    deleteBodyScan: (id) => callVoid('deleteBodyScan', { params: { id } }),
    export: () => call('export', exportSchema),
    deleteAccount: () => callVoid('deleteAccount'),
    updateMe: (b) => call('updateMe', meSchema, { body: updateMeRequestSchema.parse(b) }),
  };
}
