import type {
  ActionCompletionKind,
  AudienceStream,
  ExtractedAction,
  GearRuleId,
  TimedTimetableLesson,
} from "skole-parser";

export type OnnxGateErrorCode =
  | "model_missing"
  | "model_sha256_mismatch"
  | "init_failed"
  | "inference_failed";

export interface EngineConfig {
  port: number;
  host: string;
  enableOcr: boolean;
  enableOnnxGate: boolean;
  ocrMaxConcurrency: number;
  modelsDir: string;
  modelFilePath?: string;
  apiToken?: string;
  logLevel: "error" | "warn" | "info" | "debug";
}

export interface ChildWeekPlanInput {
  id?: string;
  weekKey: "denne_uge" | "naeste_uge";
  isoWeek?: string;
  provider?: string;
  html?: string;
  text?: string;
}

export interface ChildTimetableLessonInput {
  date: string;
  subject: string;
  start?: string | null;
  end?: string | null;
  note?: string | null;
}

export interface ChildInput {
  name: string;
  institutionType?: "school" | "kindergarten" | "nursery";
  presenceState?: string | null;
  presenceCode?: number;
  pickedUpBy?: string | null;
  weekPlans?: ChildWeekPlanInput[];
  timetableLessons?: ChildTimetableLessonInput[];
  enabledGearRules?: GearRuleId[];
}

export interface PostOrMessageInput {
  id: string;
  kind: "post" | "message";
  child?: string;
  publishedAt?: string;
  title: string;
  html?: string;
  text?: string;
  attachmentTexts?: Array<{ name: string; text: string; isOcr?: boolean }>;
}

export interface ManualNoteInput {
  id: string;
  child?: string;
  publishedAt?: string;
  title?: string;
  text: string;
  isOcr?: boolean;
}

export interface ReconcileRequest {
  today: string;
  isEveningWindow?: boolean;
  checkedOutStates?: string[];
  noisyPresenceStates?: string[];
  useOnnxGate?: boolean;
  children: ChildInput[];
  posts?: PostOrMessageInput[];
  messages?: PostOrMessageInput[];
  notes?: ManualNoteInput[];
}

export interface EnrichedAction extends ExtractedAction {
  stream: AudienceStream;
  completionKind: ActionCompletionKind;
  sourceKey: string;
  producedBy: string;
}

export interface PostSummary {
  id: string;
  kind: "post" | "message";
  child?: string;
  title: string;
  publishedAt?: string;
  relevant: boolean;
  actionCount: number;
  summary: string;
  actionIds: string[];
}

export interface ChildViewState {
  name: string;
  showTomorrow: boolean;
  flipReason: "picked_up" | "evening" | "today";
  activeDay: string;
  activeDayLabel: string;
  isWeekendRollover: boolean;
  pickedUpShort: string | null;
}

export interface ReconcileResponse {
  ok: true;
  parserVersion: string;
  today: string;
  activeDay: string;
  activeDayLabel: string;
  isWeekendRollover: boolean;
  contentHash: string;
  elapsedMs: number;
  onnxGateApplied: boolean;
  onnxSuppressedCount: number;
  onnxRescuedCount: number;
  children: ChildViewState[];
  lessonsByDate: Record<string, Record<string, TimedTimetableLesson[]>>;
  actions: EnrichedAction[];
  husk: EnrichedAction[];
  parentTasks: EnrichedAction[];
  postSummaries: PostSummary[];
}

export interface ParseTextRequest {
  text?: string;
  html?: string;
  today: string;
  child?: string;
  source?: "prose" | "post" | "photo" | "calendar";
  publishedDateIso?: string;
  subjectHint?: string;
  normalizeOcr?: boolean;
  useOnnxGate?: boolean;
}

export interface ParseDocumentRequest {
  filename: string;
  mimeType: string;
  contentBase64: string;
  today: string;
  child?: string;
  publishedDateIso?: string;
  subjectHint?: string;
  useOnnxGate?: boolean;
}

export interface EngineMetrics {
  requests: number;
  ocrJobs: number;
  cacheHits: number;
}

export interface HealthResponse {
  ok: true;
  engine: "aula-local-engine";
  version: string;
  parserVersion: string;
  ocr: {
    enabled: boolean;
    available: boolean;
    languages: string[];
    maxConcurrency: number;
  };
  onnxGate: {
    enabled: boolean;
    available: boolean;
    ready: boolean;
    modelId: string | null;
    error: OnnxGateErrorCode | null;
  };
  metrics: EngineMetrics;
}
