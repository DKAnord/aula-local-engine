export declare const SCHOOL_THEME_DAY_RE: RegExp;
export declare const SOFT_CLOTHING_PREP_RE: RegExp;
/** True when text carries a concrete explicit date or single non-recurring weekday. */
export declare function hasConcreteDateOrWeekday(text: string): boolean;
/** True for dated or timed Danish school theme/special-event days (excluding habitual schedules and past recaps). */
export declare function hasTimedOrDatedThemeDayCue(text: string, hasInheritedDate?: boolean): boolean;
/** True for soft practical/outdoor clothing prep cues anchored to a concrete date, weekday, or inherited event date. */
export declare function hasAnchoredSoftClothingPrepCue(text: string, hasInheritedDate?: boolean): boolean;
/** Combined cue check for dated/timed school theme days and anchored soft clothing prep. */
export declare function hasThemeDayOrClothingPrepCue(text: string, hasInheritedDate?: boolean): boolean;
/** True when an undated soft clothing-prep sentence continues a preceding dated event in the same paragraph. */
export declare function isSoftClothingPrepContinuation(segment: string, prevSegment: string): boolean;
/** Hard-anchor predicate protecting dated school theme days and practical clothing prep from ONNX noise suppression. */
export declare function isHardAnchoredThemeDayOrPrep(text: string): boolean;
/** Formats a concise title for long theme-day segments so truncation never drops the theme day or clothing prep. */
export declare function buildThemeDayTitle(segment: string, type: string): string | null;
