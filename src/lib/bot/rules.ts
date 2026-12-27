import type { OperatorRule } from "../types";
import { fold } from "./normalize";

const FORBIDDEN =
  /скидк|сделай бесплатн|поставь цен|измени цен|новую цену|бесплатно отдай|\d+\s*%|выдум|новое блюдо|нет в меню|добавь блюдо/i;

export function validateRuleText(text: string): { ok: boolean; reason?: string } {
  const t = text.trim();
  if (t.length < 8) return { ok: false, reason: "Правило слишком короткое." };
  if (FORBIDDEN.test(t)) {
    return {
      ok: false,
      reason: "Правило не может менять цены, скидки или добавлять блюда вне меню.",
    };
  }
  return { ok: true };
}

export function applyRules(rules: OperatorRule[], context: string): string[] {
  const applied: string[] = [];
  const ctx = fold(context);
  for (const rule of rules.filter((r) => r.enabled && !r.rejected)) {
    const t = fold(rule.text);
    if (/vip|вип/.test(t) && /банкет|компани|офис|30\s*000|30000|40\s*000/.test(ctx)) {
      applied.push("VIP: оператор просил помечать крупные банкеты.");
    }
    if (/плов/.test(t) && /лимонад/.test(t) && /плов/.test(ctx) && /afsona|афсона/.test(ctx)) {
      applied.push("К плову в AFSONA оператор советует лимонад — только если он есть в меню AFSONA.");
    }
  }
  return applied;
}
