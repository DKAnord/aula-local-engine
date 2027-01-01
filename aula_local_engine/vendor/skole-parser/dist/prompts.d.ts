export declare function buildTextExtractionPrompt(params: {
    today: string;
    weekLabel: string;
    sourceLabel: string;
    chunkText: string;
    groundingHint?: string | undefined;
}): string;
export declare function buildCompactExtractionPrompt(params: {
    today: string;
    weekLabel: string;
    sourceLabel: string;
    chunkText: string;
    groundingHint?: string | undefined;
}): string;
export declare function buildImageExtractionPrompt(params: {
    today: string;
    weekLabel: string;
}): string;
