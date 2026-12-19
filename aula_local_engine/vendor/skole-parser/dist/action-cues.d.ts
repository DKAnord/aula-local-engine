export declare const OUTAGE_CHANGE_CUE_SOURCE: string;
export declare const EXTRA_EXCURSION_CUE_SOURCE: string;
export declare const HANDIN_DELIVERABLE_SOURCE = "(?:\\p{L}*(?:opgave\\w*|anmeldelse\\w*|rapport\\w*|projekt\\w*|stil(?:en|e|ene)?|lektie\\w*|bog(?:en)?|b\u00F8ger\\w*|sed(?:del|len|ler\\w*)|h\u00E6fte\\w*|mappe\\w*|skema\\w*|erkl\u00E6ring\\w*)|(?:produkt\\w*|freml\u00E6ggelse\\w*|pr\u00E6sentation\\w*|samtaleark\\w*|kopiark\\w*|ipad(?:'?en|s|en)?|chromebook\\w*|computer\\w*|tablet\\w*|oplader\\w*))";
export declare const ASSIGNMENT_HANDIN_CUE_SOURCE: string;
export declare const ASSIGNMENT_HANDIN_CUE_RE: RegExp;
/** Fast-path check for Danish school deliverable hand-in cues (`aflevere`/`afleveres`/`aflevering af <deliverable>`). */
export declare function hasAssignmentHandinCue(text: string): boolean;
export declare const PARENT_SIGNUP_CUE_SOURCE: string;
export declare const MONTHLY_GENITIVE_BRING_SOURCE: string;
export declare const KOMMENTER_DEADLINE_SOURCE: string;
export declare const ROUTINE_HOMEWORK_RE: RegExp;
export declare const LOST_AND_FOUND_DEADLINE_SOURCE: string;
export declare const HARD_DEADLINE_RE: RegExp;
export declare const ACTION_CUE_RE: RegExp;
export declare const ACTION_CUE_NON_BDAY_RE: RegExp;
export declare const TOPIC_SPLIT_RE: RegExp;
export declare const MENU_DOC_RE: RegExp;
export declare const MENU_SHOP_ONLY_RE: RegExp;
export declare const PHOTO_EVENT_CUE_RE: RegExp;
