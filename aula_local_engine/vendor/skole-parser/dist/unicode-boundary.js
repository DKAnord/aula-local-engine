/** Lookbehind asserting no preceding Unicode letter or digit (`\p{L}\d`). */
export const UB_START = "(?<![\\p{L}\\d])";
/** Lookahead asserting no following Unicode letter or digit (`\p{L}\d`). */
export const UB_END = "(?![\\p{L}\\d])";
/** Wraps a regex source fragment with Unicode-aware word boundaries. */
export function ubWrap(pattern) {
    return `${UB_START}(?:${pattern})${UB_END}`;
}
function expandUnicodeWordToken(source) {
    if (!source.includes("\\w"))
        return source;
    let out = "";
    let inClass = false;
    let classStart = -1;
    for (let i = 0; i < source.length; i++) {
        const ch = source[i] ?? "";
        if (ch === "\\" && i + 1 < source.length) {
            const next = source[i + 1] ?? "";
            out +=
                next === "w" ? (inClass ? "\\p{L}\\d_" : "[\\p{L}\\d_]") : ch + next;
            i++;
            continue;
        }
        if (!inClass && ch === "[") {
            inClass = true;
            classStart = i;
        }
        else if (inClass &&
            ch === "]" &&
            i !== classStart + 1 &&
            !(source[classStart + 1] === "^" && i === classStart + 2)) {
            inClass = false;
        }
        out += ch;
    }
    return out;
}
/** Compiles a RegExp while guaranteeing the Unicode (`u`) flag is enabled. */
export function ubRegExp(source, flags = "i") {
    const normalizedFlags = flags.includes("u") ? flags : `${flags}u`;
    return new RegExp(expandUnicodeWordToken(source), normalizedFlags);
}
/** Builds a Unicode-word-bounded alternation RegExp from keyword fragments. */
export function wordWrap(keywords, flags = "i") {
    const pattern = typeof keywords === "string" ? keywords : keywords.join("|");
    return ubRegExp(ubWrap(pattern), flags);
}
