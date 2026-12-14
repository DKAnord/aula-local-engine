/** Lookbehind asserting no preceding Unicode letter or digit (`\p{L}\d`). */
export declare const UB_START = "(?<![\\p{L}\\d])";
/** Lookahead asserting no following Unicode letter or digit (`\p{L}\d`). */
export declare const UB_END = "(?![\\p{L}\\d])";
/** Wraps a regex source fragment with Unicode-aware word boundaries. */
export declare function ubWrap(pattern: string): string;
/** Compiles a RegExp while guaranteeing the Unicode (`u`) flag is enabled. */
export declare function ubRegExp(source: string, flags?: string): RegExp;
/** Builds a Unicode-word-bounded alternation RegExp from keyword fragments. */
export declare function wordWrap(keywords: string | readonly string[], flags?: string): RegExp;
