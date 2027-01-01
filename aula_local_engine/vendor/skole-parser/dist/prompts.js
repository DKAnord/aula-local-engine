function resolveYearContext(todayText) {
    const match = /(\d{4})-(\d{2})-(\d{2})/.exec(todayText);
    if (match?.[1] && match[2]) {
        const year = Number(match[1]);
        const month = Number(match[2]);
        return { year, isAugToDec: month >= 8 };
    }
    const now = new Date();
    return {
        year: now.getUTCFullYear(),
        isAugToDec: now.getUTCMonth() + 1 >= 8,
    };
}
function formatDanishDateRule(todayText, compact) {
    const { year, isAugToDec } = resolveYearContext(todayText);
    const nextYear = year + 1;
    if (compact) {
        return isAugToDec
            ? `Dansk dato DD/MM (aug-dec=${year}, jan-jun=${nextYear}).`
            : `Dansk dato DD/MM (jan-jul=${year}).`;
    }
    if (isAugToDec) {
        return `- Dansk datoformat: DD/MM = dag/måned (fx 27/11 = ${year}-11-27, 1/12 = ${year}-12-01, 14/1 = ${nextYear}-01-14). Datoer i jan–jun tilhører ${nextYear} (aug–dec = ${year}). Brug ALDRIG amerikansk MM/DD.`;
    }
    return `- Dansk datoformat: DD/MM = dag/måned (fx 15/3 = ${year}-03-15, 25/6 = ${year}-06-25). Datoer i jan–jul tilhører i år (${year}). Brug ALDRIG amerikansk MM/DD.`;
}
export function buildTextExtractionPrompt(params) {
    const dateRule = formatDanishDateRule(params.today, false);
    const hintBlock = params.groundingHint?.trim()
        ? `${params.groundingHint.trim()}\n\n`
        : "";
    return `Du er et præcist dansk udtræksværktøj til skoletasken.
I dag er ${params.today} (${params.weekLabel}).
Kilde: ${params.sourceLabel}

Udtræk KUN konkrete ting forældre eller barn skal huske, medbringe, tilmelde, betale, afhente eller ændre i skemaet.

Returnér KUN gyldig JSON i præcis dette format (uden ekstra tekst før eller efter):
{
  "items": [
    {
      "date_text": "Dato/ugedag ordret fra teksten eller null",
      "date": "YYYY-MM-DD eller null",
      "deadline": "YYYY-MM-DD eller null",
      "type": "husk | tur | foedselsdag | betaling | svarfrist | aendring",
      "title": "Kort dansk handling (maks 60 tegn)",
      "time_place": "Klokkeslæt og sted ordret eller null",
      "rsvp_or_pay": "Beløb, MobilePay/telefon, SU-frist eller link ordret eller null",
      "quote": "1-2 korte sætninger ORDRET fra teksten — OMSKRIV IKKE"
    }
  ]
}

STRENGE REGLER:
- Ignorér rutinelektier (læsebogen s. X, arbejdsbog s. X), almindelig undervisning og tilbageblik på tidligere ture. Tag KUN særlige afleveringer med deadline og fysiske ting der skal medbringes.
- Saml alt om samme begivenhed på samme dato i ÉT objekt.
${dateRule}
- Brug ALDRIG "Afsendt"-datoen som "date" eller "deadline", og bland ALDRIG datoer på tværs af opslag.
- Hvis teksten siger "senest", "inden", "sidste frist", "deadline" eller "SU", SKAL fristen i "deadline" (YYYY-MM-DD).
- Udelad alt der er overstået før i dag (medmindre der er en fremtidig frist).
- Brug JSON null — ALDRIG strengen "null". Opfind ALDRIG datoer eller opgaver.
- Valg af "type":
  - foedselsdag: KUN børnefødselsdag / klassefødselsdag
  - betaling: KUN når der skal betales penge (kr., MobilePay, klassekasse)
  - svarfrist: tilmelding, SU eller indskrivning uden betaling
  - aendring: aflysning, ingen idræt, lukket salatbar eller byttet skema
  - tur: udflugt eller besøg ud af huset
  - husk: alt andet der skal medbringes, afhentes eller huskes

${hintBlock}TEKST:
${params.chunkText}`;
}
export function buildCompactExtractionPrompt(params) {
    const dateRule = formatDanishDateRule(params.today, true);
    const hintBlock = params.groundingHint?.trim()
        ? `${params.groundingHint.trim()}\n\n`
        : "";
    return `Udtræk KUN konkrete ting at huske, medbringe, tilmelde, betale eller ændre i skemaet.
I dag: ${params.today} (${params.weekLabel}) · Kilde: ${params.sourceLabel}
Regler: Ignorér rutinelektier (læs s. X), almindelige timer og tilbageblik. ${dateRule} Frist/senest/SU -> "deadline" (YYYY-MM-DD). Brug JSON null.
Returnér KUN kompakt JSON på ÉN enkelt linje uden linjeskift eller mellemrum:
{"items":[{"date_text":null,"date":"YYYY-MM-DD|null","deadline":"YYYY-MM-DD|null","type":"husk|tur|foedselsdag|betaling|svarfrist|aendring","title":"Kort dansk titel","time_place":null,"rsvp_or_pay":null,"quote":"Ordret citat"}]}

${hintBlock}TEKST:
${params.chunkText}`;
}
export function buildImageExtractionPrompt(params) {
    const dateRule = formatDanishDateRule(params.today, false);
    return `Du er et præcist dansk udtræksværktøj til skoletasken.
I dag er ${params.today} (${params.weekLabel}).

Svar i PRÆCIS to sektioner — først ren tekst under "OCR:", derefter én gyldig \`\`\`json\`\`\` kodeblok:

OCR:
[Skriv al synlig dansk tekst på billedet ORDRET her — bevar æ, ø, å, datoer, klokkeslæt, adresser, beløb (fx 200 kr.), MobilePay (fx 1234AB), telefonnumre (fx 12345678), links og QR-tekst.]

\`\`\`json
{
  "items": [
    {
      "date_text": "Dato/ugedag ordret fra teksten eller null",
      "date": "YYYY-MM-DD eller null",
      "deadline": "YYYY-MM-DD eller null",
      "type": "husk | tur | foedselsdag | betaling | svarfrist | aendring",
      "title": "Kort dansk handling (maks 60 tegn)",
      "time_place": "Klokkeslæt og sted/adresse ordret eller null",
      "rsvp_or_pay": "SU-nummer, beløb, MobilePay, frist eller link (fx \\"SU på 12345678 / 200 kr. MobilePay 1234AB\\") eller null",
      "quote": "1-2 korte sætninger ORDRET fra OCR-teksten — OMSKRIV IKKE"
    }
  ]
}
\`\`\`

STRENGE REGLER:
- Skriv ALTID hele "OCR:"-sektionen først, og udtræk derefter "items" udelukkende fra OCR-teksten.
- Én invitation om ÉN begivenhed SKAL samles i ÉT objekt (opdel IKKE tidspunkt, sted, mad, stemning og SU i flere objekter).
- Hvis sedlen har flere uafhængige datoer eller emner (fx klassekasse-betaling OG separate kalenderdatoer), lav ét objekt pr. adskilt opgave/dato.
- Ignorér ren hyggesnak ("vi glæder os til...").
${dateRule}
- Hvis teksten siger "senest", "inden", "sidste frist", "deadline" eller "SU", SKAL fristen i "deadline" (YYYY-MM-DD).
- Brug JSON null — ALDRIG strengen "null". Opfind ALDRIG datoer.
- Valg af "type": foedselsdag (KUN børnefødselsdag) | betaling (KUN penge/MobilePay/klassekasse) | svarfrist (SU/tilmelding uden betaling) | aendring (aflysning/skemaændring) | tur (udflugt) | husk (alt andet).`;
}
