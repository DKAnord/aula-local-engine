import { UB_END, UB_START, ubRegExp, wordWrap } from "./unicode-boundary.js";
const SHORT_IMPERATIVE_CORE_RE = ubRegExp(String.raw `^(?:(?:husk\s+(?:gerne\s+)?(?:at\s+)?|venligst\s+|gerne\s+)?(?:skriv(?:e)?\s+(?:jer|dig|sig)\s+på(?:\s+(?:sedlen|listen))?|tilmeld(?:e)?\s+(?:jer|dig|sig|barnet|jeres\s+barn)|meld(?:e)?\s+(?:jer|dig|tilbage|afbud)|giv(?:e)?\s+(?:os\s+|mig\s+)?besked|svar(?:e)?(?:\s+(?:os|gerne|snarest|hurtigst\s+muligt))?|udfyld(?:e)?\s+(?:sedlen|skemaet)|aflever(?:e)?\s+(?:sedlen|den)))\s*[.!]*$`, "i");
const CLOCK_AND_DATE_STRIP_RE = ubRegExp(String.raw `(?:${UB_START}(?:fra\s+)?kl\.?\s*\d{1,2}(?:[:.]\d{2})?(?:\s*[-–]\s*\d{1,2}(?:[:.]\d{2})?)?|(?:${UB_START}d\.?\s*)?\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?)`, "gi");
const TIL_TOPIC_RE = ubRegExp(String.raw `${UB_START}til\s+(?:(?:den|det|de|en|et|vores|klassens|skolens|årets)\s+)?((?:fælles\s+|store\s+|årlige\s+)?\p{L}[\p{L}-]{3,}(?:\s+\p{L}[\p{L}-]{2,})?)${UB_END}`, "gi");
const EVENT_VERB_TOPIC_RE = ubRegExp(String.raw `${UB_START}(?:holder|har|er\s+der|skal\s+(?:vi|klassen|børnene|eleverne)\s+(?:have|på))\s+(?:(?:klassen|vi|skolen|børnene|eleverne|forældrerådet|stuen)\s+)?(?:(?:en|et|den|det|vores|klassens)\s+)?((?:fælles\s+|store\s+|årlige\s+)?\p{L}[\p{L}-]{3,}(?:\s+\p{L}[\p{L}-]{2,})?)${UB_END}`, "i");
const KNOWN_EVENT_NOUN_RE = wordWrap([
    "fælles\\s+morgenmad\\w*",
    "morgenmad\\w*",
    "julefrokost\\w*",
    "julehygge\\w*",
    "juleklip\\w*",
    "julemarked\\w*",
    "juleafslutning\\w*",
    "julegudstjeneste\\w*",
    "forældrekaffe\\w*",
    "forældremøde\\w*",
    "forældrefest\\w*",
    "klassefest\\w*",
    "skolefest\\w*",
    "sommerfest\\w*",
    "vinterfest\\w*",
    "bedsteforældredag\\w*",
    "fællesspisning\\w*",
    "lejrskole\\w*",
    "udflugt\\w*",
    "lucia(?:\\s*optog\\w*)?",
    "fastelavn\\w*",
    "skole-?hjem(?:-?samtale\\w*)?",
    "trivselsarrangement\\w*",
]);
const TRAILING_TOPIC_NOISE_RE = /\s+(?:mandag|tirsdag|onsdag|torsdag|fredag|lørdag|søndag|i|på|ved|kl|fra|med|for|om|som|og|der|er|d|den|det|en|et)$/i;
const GENERIC_TOPIC_STOPWORDS = new Set([
    "noget",
    "seddel",
    "sedlen",
    "listen",
    "opgave",
    "opgaven",
    "skolen",
    "klassen",
    "børnene",
    "eleverne",
    "forældre",
    "forældrene",
    "hjem",
    "tid",
    "at",
    "lave",
    "komme",
    "hjælpe",
    "alle",
    "jer",
    "os",
    "dem",
    "det",
    "den",
]);
function cleanTopicPhrase(raw) {
    let phrase = raw
        .replace(/\s+/g, " ")
        .replace(/[.,!?:;]+$/, "")
        .trim();
    for (let i = 0; i < 3; i += 1) {
        const next = phrase.replace(TRAILING_TOPIC_NOISE_RE, "").trim();
        if (next === phrase)
            break;
        phrase = next;
    }
    if (phrase.length < 4)
        return null;
    const words = phrase.toLowerCase().split(/\s+/);
    if (words.every((w) => GENERIC_TOPIC_STOPWORDS.has(w)))
        return null;
    if (words[0] && GENERIC_TOPIC_STOPWORDS.has(words[0]))
        return null;
    return phrase;
}
/** True when a segment is a short contextless imperative (e.g. "HUSK at skrive jer på.") lacking its own event topic. */
export function isShortContextlessImperative(seg) {
    const clean = seg.replace(/\s+/g, " ").trim();
    if (!clean || clean.length > 48)
        return false;
    return SHORT_IMPERATIVE_CORE_RE.test(clean);
}
/** Extracts a concise event/topic noun phrase (e.g. "fælles morgenmad") from a preceding sentence. */
export function extractPrecedingTopicNoun(prevSeg) {
    const cleaned = prevSeg
        .replace(CLOCK_AND_DATE_STRIP_RE, " ")
        .replace(/\s+/g, " ")
        .trim();
    if (!cleaned)
        return null;
    let lastTilTopic = null;
    for (const m of cleaned.matchAll(TIL_TOPIC_RE)) {
        if (!m[1])
            continue;
        const candidate = cleanTopicPhrase(m[1]);
        if (candidate)
            lastTilTopic = candidate;
    }
    if (lastTilTopic)
        return lastTilTopic;
    const verbMatch = EVENT_VERB_TOPIC_RE.exec(cleaned);
    if (verbMatch?.[1]) {
        const candidate = cleanTopicPhrase(verbMatch[1]);
        if (candidate)
            return candidate;
    }
    const knownMatch = KNOWN_EVENT_NOUN_RE.exec(cleaned);
    return knownMatch?.[0] ? cleanTopicPhrase(knownMatch[0]) : null;
}
/** Prefixes a short contextless imperative with the preceding sentence's topic noun so titles stay self-explanatory. */
export function carryShortImperativeTopic(seg, prevSeg) {
    if (!prevSeg || !isShortContextlessImperative(seg))
        return null;
    const topic = extractPrecedingTopicNoun(prevSeg);
    if (!topic)
        return null;
    const segLow = seg.toLowerCase();
    const topicCore = topic.toLowerCase().split(/\s+/).at(-1) ?? "";
    if (topicCore.length >= 4 && segLow.includes(topicCore.slice(0, 5))) {
        return null;
    }
    const capTopic = topic.charAt(0).toUpperCase() + topic.slice(1);
    return `${capTopic}: ${seg.replace(/\s+/g, " ").trim()}`;
}
