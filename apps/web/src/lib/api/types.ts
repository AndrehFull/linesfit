import type { AiStatus, CoachImage, TimelineDay, BodyScan, CreateBodyScanRequest } from '@linesfit/contracts';
import type {
  BodyInsights, CheckIn, CheckInRequest, CoachMessage, CoachNote, CoachProposal, CompleteWorkoutRequest,
  Consent, ConsentRequest, ConsentState, CreateMealRequest, DecideProposalResponse, Exercise, ExportBundle, Food, HealthResponse,
  InterviewInput, LoginRequest, LogSetRequest, Me, Meal, MealAnalysis, AnalyzeMealRequest, DescribeMealRequest, NutritionDay, Activity, CreateActivityRequest, NutritionMenu, NutritionWeek, UpdateStatus,
  NutritionTargets, Profile, ProgressEntry, ProgressEntryRequest, RegisterRequest, SendCoachMessageResponse,
  StartWorkoutRequest, StatusSignal, Today, TrainingPlan, Workout, WorkoutSet, WorkoutSummary,
  MarkReadResponse, UpdateMeRequest,
} from '@linesfit/contracts';
import type { API_ROUTES } from '@linesfit/contracts';

export type ProposalStatusFilter = CoachProposal['status'];

/**
 * Interface única consumida pelas telas. Implementada por `createHttpApi` (API real)
 * e `createMockApi` (dados em memória). Uma função por rota de `API_ROUTES`.
 */
export interface LinesFitApi {
  health(): Promise<HealthResponse>;
  register(body: RegisterRequest): Promise<Me>;
  login(body: LoginRequest): Promise<Me>;
  logout(): Promise<void>;
  me(): Promise<Me>;
  getProfile(): Promise<Profile>;
  putProfile(body: InterviewInput): Promise<Profile>;
  consent(body: ConsentRequest): Promise<Consent>;
  /** Última decisão por finalidade (finalidades nunca decididas ficam de fora). */
  listConsents(): Promise<ConsentState>;
  generatePlan(): Promise<TrainingPlan>;
  activePlan(): Promise<TrainingPlan | null>;
  listPlans(): Promise<TrainingPlan[]>;
  exercises(): Promise<Exercise[]>;
  today(): Promise<Today>;
  startWorkout(body: StartWorkoutRequest): Promise<Workout>;
  listWorkouts(): Promise<WorkoutSummary[]>;
  getWorkout(id: string): Promise<Workout>;
  logSet(workoutId: string, body: LogSetRequest): Promise<WorkoutSet>;
  deleteSet(workoutId: string, setId: string): Promise<void>;
  cancelWorkout(workoutId: string): Promise<void>;
  completeWorkout(workoutId: string, body: CompleteWorkoutRequest): Promise<Workout>;
  addProgress(body: ProgressEntryRequest): Promise<ProgressEntry>;
  listProgress(): Promise<ProgressEntry[]>;
  checkIn(body: CheckInRequest): Promise<CheckIn>;
  todayCheckIn(): Promise<CheckIn | null>;
  nutritionTargets(): Promise<NutritionTargets | null>;
  nutritionDay(date: string): Promise<NutritionDay>;
  createMeal(body: CreateMealRequest): Promise<Meal>;
  deleteMeal(id: string): Promise<void>;
  analyzeMeal(body: AnalyzeMealRequest): Promise<MealAnalysis>;
  describeMeal(body: DescribeMealRequest): Promise<MealAnalysis>;
  nutritionMenu(): Promise<NutritionMenu>;
  nutritionWeek(): Promise<NutritionWeek>;
  resetMenuChange(id: string): Promise<void>;
  aiStatus(refresh?: boolean): Promise<AiStatus>;
  updateStatus(refresh?: boolean): Promise<UpdateStatus>;
  applyUpdate(): Promise<UpdateStatus>;
  createActivity(body: CreateActivityRequest): Promise<Activity>;
  listActivities(): Promise<Activity[]>;
  deleteActivity(id: string): Promise<void>;
  foods(q: string): Promise<Food[]>;
  status(): Promise<StatusSignal[]>;
  body(): Promise<BodyInsights>;
  coachMessages(params?: { limit?: number; before?: string }): Promise<CoachMessage[]>;
  sendCoach(text: string, images?: CoachImage[]): Promise<SendCoachMessageResponse>;
  markRead(ids?: string[]): Promise<MarkReadResponse>;
  proposals(status?: ProposalStatusFilter): Promise<CoachProposal[]>;
  acceptProposal(id: string): Promise<DecideProposalResponse>;
  rejectProposal(id: string): Promise<DecideProposalResponse>;
  notes(): Promise<CoachNote[]>;
  deleteNote(id: string): Promise<void>;
  weeklyReview(): Promise<SendCoachMessageResponse>;
  timeline(): Promise<TimelineDay[]>;
  createBodyScan(body: CreateBodyScanRequest): Promise<BodyScan>;
  listBodyScans(): Promise<BodyScan[]>;
  deleteBodyScan(id: string): Promise<void>;
  export(): Promise<ExportBundle>;
  deleteAccount(): Promise<void>;
  updateMe(body: UpdateMeRequest): Promise<Me>;
}

export type { UpdateMeRequest };

/** Garante em tempo de compilação que a interface cobre exatamente as rotas do contrato. */
export type RouteName = keyof typeof API_ROUTES;
type _Covers = RouteName extends keyof LinesFitApi ? true : never;
export const ROUTES_COVERED: _Covers = true;
