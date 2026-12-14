/** Joins leading OCR kerning splits inside Danish salutations (e.g. `K ære forældre` -> `Kære forældre`). */
export declare function normalizeSalutationKerning(text: string): string;
/** Repairs Danish OCR diacritics, `\o` -> `ø`/`b` artifacts, fold splits, and dropped letters outside URLs. */
export declare function fixDanishOcrDiacritics(text: string): string;
