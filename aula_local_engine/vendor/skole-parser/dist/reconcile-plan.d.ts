import { type GearRule } from "./daily-driver.ts";
import type { ExtractedAction, TimetableLesson } from "./types.ts";
import { type UgeplanDocLike } from "./ugeplan-signals.ts";
export interface ReconcileMessageLike {
    threadId: string;
    childName?: string;
    publishedAt?: string;
    subject: string;
    bodyText: string;
}
export interface ReconcilePostLike {
    postId: string;
    childName?: string;
    publishedAt?: string;
    title: string;
    bodyText: string;
}
export interface ReconcilePresenceLike {
    childName: string;
    statusCode?: number;
    statusLabel: string;
}
export interface ReconcileFamilyAulaPlanParams {
    todayIso: string;
    calendarLessons: TimetableLesson[];
    calendarOffDates?: Array<{
        child?: string;
        date: string;
    }>;
    weekPlanDocs: UgeplanDocLike[];
    extractedActions: ExtractedAction[];
    threads?: ReconcileMessageLike[];
    posts?: ReconcilePostLike[];
    presence?: ReconcilePresenceLike[];
    gearRules?: GearRule[];
    actionSourceMap?: Record<string, string>;
    actionProducedBy?: Record<string, string>;
}
export interface ReconcileFamilyAulaPlanResult {
    actions: ExtractedAction[];
    silentPeAlerts: ExtractedAction[];
    fallbacks: ExtractedAction[];
    actionSourceMap: Record<string, string>;
    actionProducedBy: Record<string, string>;
}
/**
 * Reconciles Messages/Posts > Ugeplan + "Generelt om ugen" > Fixed Timetable
 * across one or more children, suppressing contradicted gear reminders and
 * sorting results by parent urgency.
 */
export declare function reconcileFamilyAulaPlan(params: ReconcileFamilyAulaPlanParams): ReconcileFamilyAulaPlanResult;
