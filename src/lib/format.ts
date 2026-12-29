export function formatKzt(n: number): string {
  return `${Math.round(n).toLocaleString("ru-RU")} ₸`;
}
