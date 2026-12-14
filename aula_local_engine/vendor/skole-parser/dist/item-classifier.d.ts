import type { ItemType } from "./types.ts";
export declare const LEAD_DAYS_BY_TYPE: Record<ItemType, number>;
/** Classifies a Danish school action item while guarding proceeds-only `klassekasse` chatter against false `betaling`. */
export declare function classifyItemType(text: string, llmType?: string | null): ItemType;
