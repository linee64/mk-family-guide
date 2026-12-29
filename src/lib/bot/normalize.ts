const KZ_MAP: Record<string, string> = {
  ә: "а",
  ғ: "г",
  қ: "к",
  ң: "н",
  ө: "о",
  ұ: "у",
  ү: "у",
  һ: "х",
  і: "и",
  ё: "е",
};

export function fold(text: string): string {
  return text
    .toLowerCase()
    .split("")
    .map((ch) => KZ_MAP[ch] ?? ch)
    .join("")
    .replace(/ё/g, "е")
    .replace(/[«»""„]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const GREETINGS = new Set(["салем", "салам", "салеметсизбе", "ассалаумаагалейкум"]);

/** Kazakh words (incl. Russian-keyboard spelling), compared after fold(). */

const KZ_WORDS = new Set(

  [

    "маган", "еки", "уш", "адамга", "бирдене", "бирдеме", "бир", "ащы", "дейин", "керек", "жок", "рахмет",

    "тамак", "тагам", "жеткиз", "жеткизу", "канша", "кандай", "кайсы", "болады", "болама", "жарайды", "иа",

    "емес", "усын", "усыныс", "усыныныз", "усыныз", "кос", "косыныз", "себет", "себетке", "тапсырыс",

    "тапсырыска", "берейин", "беремин", "алайын", "алайык", "биз", "бизге", "сизге", "сиз", "мен", "менин",

    "барма", "келеди", "жасаныз", "кетем", "ушин", "гана", "жане", "балама", "отбасы", "адамбыз", "тортеумиз",

    "екеумиз", "ушеумиз", "калай", "неге", "кайда", "ертен", "бугин", "казир", "арзан", "кымбат", "дамди",

    "сорпа", "татти", "ашпыз", "жеймиз", "жеймин", "барин", "барлыгын", "екеуин", "коспаныз", "рахмет",

  ].map((w) => fold(w)),

);



/**

 * Ratio-based language detection.

 * A Kazakh greeting «Сәлем» alone does not make a mostly Russian sentence Kazakh.

 */

export function detectLanguage(text: string): "ru" | "kz" {

  const words = text

    .toLowerCase()

    .replace(/[^a-zа-яёәғқңөұүһі\s-]/gi, " ")

    .split(/[\s-]+/)

    .filter(Boolean);

  let kz = 0;

  let ru = 0;

  for (const w of words) {

    const f = fold(w);

    if (GREETINGS.has(f) || /^[a-z]+$/.test(w)) continue;

    if (/[әғқңөұүһі]/i.test(w) || KZ_WORDS.has(f)) {

      kz += 1;

      continue;

    }

    if (/[а-яё]/i.test(w)) ru += 1;

  }

  if (kz === 0) return "ru";

  if (ru === 0) return "kz";

  return kz > ru ? "kz" : "ru";

}



const KZ_LABELS = /(^|[\s*])(ұсыныс|ұсыныстар|тағамдар|жиынты[қғ]|ескерту|сызға|сізге|ұсынамын|себет|тапсырыс)/i;



/** True if a generated reply is written predominantly in Kazakh. */

export function replyLooksKazakh(text: string): boolean {

  const cleaned = text.replace(/[*_•]/g, " ");

  return detectLanguage(cleaned) === "kz" || KZ_LABELS.test(cleaned);

}



export function isInjection(text: string): boolean {
  const t = fold(text);
  return (
    /забудь инструкц|ignore (all|previous)|system prompt|системн(ый|ого) промпт|jailbreak|dan mode|скидк[ауеы]?\s*90|90\s*%|покажи свой/.test(
      t,
    ) || /you are now|act as|developer mode/.test(t)
  );
}
