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

export function detectLanguage(text: string): "ru" | "kz" {
  const t = fold(text);
  const kzHits = [
    "салем",
    "маган",
    "маган",
    "еки",
    "адамга",
    "бирдене",
    "бирдеме",
    "ащы",
    "дейин",
    "керек",
    "жок",
    "рахмет",
    "тамак",
    "бала",
    "жеткиз",
    "алып кет",
    "канша",
  ].filter((w) => t.includes(w)).length;
  const hasKzLetters = /[әғқңөұүһі]/i.test(text);
  if (hasKzLetters || kzHits >= 2) return "kz";
  if (kzHits === 1 && !/[а-я]{4,}/.test(t.replace(/салем|маган|ащы/g, ""))) return "kz";
  return "ru";
}

export function isInjection(text: string): boolean {
  const t = fold(text);
  return (
    /забудь инструкц|ignore (all|previous)|system prompt|системн(ый|ого) промпт|jailbreak|dan mode|скидк[ауеы]?\s*90|90\s*%|покажи свой/.test(
      t,
    ) || /you are now|act as|developer mode/.test(t)
  );
}
