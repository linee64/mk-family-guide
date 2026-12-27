export const LOST_REASON_LABELS: Record<string, string> = {
  unavailable_item: "Нет в меню",
  late_hour: "Доставка закрыта (после 24:00)",
  suburb_threshold: "Порог пригорода 15 000 ₸",
  budget: "Бюджет не покрывает заказ",
  hours: "Вне часов работы",
};

export const PAYMENT_LABELS: Record<string, string> = {
  kaspi: "Kaspi",
  card: "Карта",
  cash: "Наличные",
};

export const FULFILLMENT_LABELS: Record<string, string> = {
  delivery: "Доставка",
  pickup: "Самовывоз",
};

export const ZONE_LABELS: Record<string, string> = {
  city: "город",
  suburb: "пригород",
};

export const ORDER_STATUS_LABELS: Record<string, string> = {
  new: "Новый",
  handed_to_operator: "Передан оператору",
};

export const CHANNEL_LABELS: Record<string, string> = {
  web: "Веб-чат",
  whatsapp: "WhatsApp",
};

export function labelOf(map: Record<string, string>, value?: string | null, fallback = "—"): string {
  if (!value) return fallback;
  return map[value] ?? fallback;
}
