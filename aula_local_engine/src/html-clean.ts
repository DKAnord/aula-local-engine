const NAMED_ENTITIES: Record<string, string> = {
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  oslash: "ø",
  Oslash: "Ø",
  aelig: "æ",
  AElig: "Æ",
  aring: "å",
  Aring: "Å",
  eacute: "é",
  Eacute: "É",
  ndash: "–",
  mdash: "—",
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  bull: "•",
  middot: "·",
};

function safeFromCodePoint(cp: number, fallback: string): string {
  if (
    !Number.isInteger(cp) ||
    cp <= 0 ||
    cp > 0x10ffff ||
    (cp >= 0xd800 && cp <= 0xdfff)
  ) {
    return fallback;
  }
  return String.fromCodePoint(cp);
}

function decodeHtmlEntities(raw: string): string {
  return raw.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (full, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        return safeFromCodePoint(Number.parseInt(entity.slice(2), 16), full);
      }
      if (entity.startsWith("#")) {
        return safeFromCodePoint(Number.parseInt(entity.slice(1), 10), full);
      }
      return NAMED_ENTITIES[entity] ?? full;
    },
  );
}

/**
 * Converts HTML from Danish school platforms (EasyIQ, MinUddannelse, Meebook,
 * Docendo, Aula posts/messages) into clean line-preserving plain text.
 */
export function htmlToStructuredText(input: string): string {
  if (!input) return "";
  let s = input
    .replace(/\r\n?/g, "\n")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|li|tr|section|article|blockquote)>/gi, "\n")
    .replace(/<(?:h[1-6])[^>]*>/gi, "\n\n")
    .replace(/<\/(?:h[1-6])>/gi, "\n")
    .replace(/<\/(?:td|th)>/gi, "  ")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, " ");

  s = decodeHtmlEntities(s);

  return s
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Extracts an ISO week label like `2026-W49` from Danish headings ("Uge 49") when absent. */
export function inferIsoWeekFromText(
  text: string,
  todayIso: string,
  fallbackWeekKey: "denne_uge" | "naeste_uge" = "denne_uge",
): string {
  const todayDate = new Date(`${todayIso}T12:00:00Z`);
  const targetDate = new Date(todayDate.getTime());
  if (fallbackWeekKey === "naeste_uge") {
    targetDate.setUTCDate(targetDate.getUTCDate() + 7);
  }
  const fallback = dateToIsoWeek(targetDate);
  const m = /\buge\s*(\d{1,2})\b/i.exec(text);
  if (!m?.[1]) return fallback;
  const weekNum = Number.parseInt(m[1], 10);
  if (weekNum < 1 || weekNum > 53) return fallback;
  const curWeekNum = Number.parseInt(fallback.slice(6), 10);
  let year = Number.parseInt(fallback.slice(0, 4), 10);
  if (weekNum - curWeekNum > 26) year -= 1;
  else if (curWeekNum - weekNum > 26) year += 1;
  return `${year}-W${String(weekNum).padStart(2, "0")}`;
}

function dateToIsoWeek(d: Date): string {
  const tmp = new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
  const dayNum = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(
    ((tmp.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7,
  );
  return `${tmp.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}
