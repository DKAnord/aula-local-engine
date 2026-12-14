import { coerceNullString } from "./danish-date.js";
function isRawRecord(val) {
    return typeof val === "object" && val !== null && !Array.isArray(val);
}
/** Escape unescaped newlines, tabs, and control chars inside JSON string literals. */
export function escapeRawControlCharsInJsonStrings(input) {
    const out = [];
    let inString = false;
    let escaped = false;
    for (let i = 0; i < input.length; i += 1) {
        const ch = input[i] ?? "";
        if (!inString) {
            if (ch === '"')
                inString = true;
            out.push(ch);
            continue;
        }
        if (escaped) {
            out.push(ch);
            escaped = false;
            continue;
        }
        if (ch === "\\") {
            out.push(ch);
            escaped = true;
            continue;
        }
        if (ch === '"') {
            out.push(ch);
            inString = false;
            continue;
        }
        if (ch === "\r") {
            if (input[i + 1] === "\n")
                i += 1;
            out.push("\\n");
            continue;
        }
        if (ch === "\n") {
            out.push("\\n");
            continue;
        }
        if (ch === "\t") {
            out.push("\\t");
            continue;
        }
        if (ch.charCodeAt(0) < 0x20) {
            out.push(" ");
            continue;
        }
        out.push(ch);
    }
    return out.join("");
}
function extractJsonSlice(raw) {
    const jsonFence = /```json\s*([\s\S]*?)(?:```|$)/i.exec(raw);
    if (jsonFence?.[1])
        return jsonFence[1].trim();
    const genericFence = /```\s*([\s\S]*?)(?:```|$)/.exec(raw);
    if (genericFence?.[1])
        return genericFence[1].trim();
    const objIdx = raw.indexOf("{");
    const arrIdx = raw.indexOf("[");
    let start = -1;
    if (objIdx >= 0 && arrIdx >= 0)
        start = Math.min(objIdx, arrIdx);
    else
        start = Math.max(objIdx, arrIdx);
    if (start < 0)
        return null;
    const endChar = raw[start] === "[" ? "]" : "}";
    const end = raw.lastIndexOf(endChar);
    return end > start
        ? raw.slice(start, end + 1).trim()
        : raw.slice(start).trim();
}
function salvageTruncatedItems(sanitizedJson) {
    const itemsKeyMatch = /"items"\s*:\s*\[/.exec(sanitizedJson);
    let scanFrom = 0;
    if (itemsKeyMatch) {
        scanFrom = itemsKeyMatch.index + itemsKeyMatch[0].length;
    }
    else {
        const arrStart = sanitizedJson.indexOf("[");
        if (arrStart >= 0)
            scanFrom = arrStart + 1;
    }
    const salvaged = [];
    let inString = false;
    let escaped = false;
    let depth = 0;
    let objStart = -1;
    for (let i = scanFrom; i < sanitizedJson.length; i += 1) {
        const ch = sanitizedJson[i] ?? "";
        if (inString) {
            if (escaped)
                escaped = false;
            else if (ch === "\\")
                escaped = true;
            else if (ch === '"')
                inString = false;
            continue;
        }
        if (ch === '"') {
            inString = true;
            continue;
        }
        if (ch === "{") {
            if (depth === 0)
                objStart = i;
            depth += 1;
        }
        else if (ch === "}" && depth > 0) {
            depth -= 1;
            if (depth === 0 && objStart >= 0) {
                try {
                    const parsed = JSON.parse(sanitizedJson.slice(objStart, i + 1));
                    if (isRawRecord(parsed))
                        salvaged.push(parsed);
                }
                catch {
                    // Ignore malformed individual object fragment.
                }
                objStart = -1;
            }
        }
    }
    return salvaged;
}
export function parseLlmResponse(raw) {
    const ocrHeaderMatch = /(?:^|\n)\s*OCR:\s*\n?([\s\S]*?)\n\s*```json(?![\p{L}\d])/iu.exec(raw);
    const ocrFromHeader = ocrHeaderMatch?.[1]
        ? coerceNullString(ocrHeaderMatch[1])
        : null;
    const jsonSlice = extractJsonSlice(raw);
    if (!jsonSlice) {
        return {
            ocrText: ocrFromHeader,
            items: [],
            parseError: "No JSON payload found in LLM response",
        };
    }
    const sanitized = escapeRawControlCharsInJsonStrings(jsonSlice);
    try {
        const parsed = JSON.parse(sanitized);
        if (Array.isArray(parsed)) {
            return {
                ocrText: ocrFromHeader,
                items: parsed.filter(isRawRecord),
            };
        }
        if (typeof parsed === "object" && parsed !== null) {
            const rec = parsed;
            const ocrText = ocrFromHeader ?? coerceNullString(rec.ocr_text);
            const items = Array.isArray(rec.items)
                ? rec.items.filter(isRawRecord)
                : [];
            return { ocrText, items };
        }
        return {
            ocrText: ocrFromHeader,
            items: [],
            parseError: "Parsed JSON was neither an object nor an array",
        };
    }
    catch (err) {
        const parseError = err instanceof Error ? err.message : String(err);
        let ocrText = ocrFromHeader;
        if (!ocrText) {
            const ocrFieldMatch = /"ocr_text"\s*:\s*"((?:\\.|[^"\\])*)"/.exec(sanitized);
            if (ocrFieldMatch?.[1]) {
                try {
                    ocrText = coerceNullString(JSON.parse(`"${ocrFieldMatch[1]}"`));
                }
                catch {
                    ocrText = coerceNullString(ocrFieldMatch[1]);
                }
            }
        }
        return {
            ocrText,
            items: salvageTruncatedItems(sanitized),
            parseError,
        };
    }
}
