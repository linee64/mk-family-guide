export type Lang = "ru" | "kz";

export type UpsellKind = "drink" | "dessert" | "salad" | "side";

export type MenuItem = {
  id: string;
  restaurant: string;
  category: string;
  name: string;
  price_kzt: number;
  old_price_kzt: number | null;
  portion: string;
  weight_g: number | null;
  volume_ml: number | null;
  composition: string;
  spicy: string;
  main_protein_auto: string;
  source_url: string;
  spiciness: string;
  spiciness_note: string;
  description: string;
  main_protein: string;
  proteins: string[];
  mixed_proteins: boolean;
  name_description_conflict: boolean;
  conflict_note: string;
  served_with_hot_pepper: boolean;
  upsell_kind: UpsellKind | null;
  is_tea: boolean;
  is_spicy: boolean;
  data_quality_flags: string[];
};

export type Restaurant = {
  name: string;
  cuisine: string;
  branches: Array<{ address: string; opens: string; closes: string }>;
  hours_source: string;
  positions: number;
  source_url: string;
  pickup_hours: Array<{ address: string; opens: string; closes: string }>;
  delivery_hours: { opens: string; closes: string; daily: boolean };
  timezone: string;
  utc_offset: string;
  upsell: {
    drink: string[];
    dessert: string[];
    salad: string[];
    side: string[];
    tea: string[];
  };
  upsell_counts: {
    drink: number;
    dessert: number;
    salad: number;
    side: number;
    tea: number;
  };
};

export type CleanMenu = {
  cleaned_at: string;
  source: string;
  currency: string;
  timezone: string;
  utc_offset: string;
  notes: string[];
  delivery: {
    hours: string;
    opens: string;
    closes: string;
    courier_from_kzt: number;
    free_from_city_kzt: number;
    free_from_suburb_kzt: number;
    suburb: string[];
    min_minutes: number;
    pickup: boolean;
    final_price?: string;
  };
  restaurants: Restaurant[];
  items: MenuItem[];
  stats: Record<string, unknown>;
  duplicate_names: Array<{
    name: string;
    items: Array<{ id: string; restaurant: string; price_kzt: number }>;
  }>;
};

export type CartLine = {
  itemId: string;
  qty: number;
};

export type Fulfillment = "delivery" | "pickup";
export type Zone = "city" | "suburb";
export type Payment = "kaspi" | "card" | "cash";

export type Slots = {
  headcount?: number;
  budgetKzt?: number;
  spicy?: boolean;
  cuisine?: string;
  restaurant?: string;
  dishQuery?: string;
  itemIds?: string[];
  fulfillment?: Fulfillment;
  zone?: Zone;
  suburbName?: string;
  address?: string;
  requestedTime?: string;
  requestedInMinutes?: number;
  payment?: Payment;
  guestName?: string;
  allergies: string[];
  noSpicy: boolean;
  quickOrder: boolean;
  groupOrder: boolean;
  checkout: boolean;
  confirm: boolean;
  declineUpsell: boolean;
  acceptUpsell: boolean;
  injection: boolean;
  greet: boolean;
  reset: boolean;
};

export type ChatMessage = {
  role: "user" | "assistant";
  text: string;
  at: string;
};

export type Session = {
  id: string;
  channel: "web" | "whatsapp";
  profileName?: string;
  language: Lang;
  slots: Slots;
  cart: CartLine[];
  messages: ChatMessage[];
  upsellOfferedId?: string;
  upsellDeclined: boolean;
  lastAsked?: string;
  pendingProposalIds: string[];
  nowOverride?: string;
  createdAt: string;
  updatedAt: string;
};

export type DeliveryQuote = {
  restaurant: string;
  subtotal: number;
  threshold: number;
  free: boolean;
  gap: number;
  feeFrom: number;
  feeNote: string;
};

export type OrderWarning = {
  code: "vip" | "pepper" | "allergy" | "conflict" | "hours" | "suburb";
  label: string;
};

export type Order = {
  id: string;
  sessionId: string;
  channel: "web" | "whatsapp";
  guestName?: string;
  items: Array<{
    itemId: string;
    name: string;
    restaurant: string;
    qty: number;
    price_kzt: number;
    line_kzt: number;
  }>;
  restaurants: string[];
  fulfillment: Fulfillment;
  zone?: Zone;
  suburbName?: string;
  address?: string;
  time?: string;
  payment?: Payment;
  subtotal: number;
  deliveryFees: DeliveryQuote[];
  deliveryTotalNote: string;
  total: number;
  warnings: OrderWarning[];
  status: "new" | "handed_to_operator";
  demo?: boolean;
  createdAt: string;
};

export type LostDemand = {
  id: string;
  sessionId: string;
  query: string;
  reason: "unavailable_item" | "late_hour" | "suburb_threshold" | "budget" | "hours";
  restaurant?: string;
  estimated_kzt: number;
  demo?: boolean;
  createdAt: string;
};

export type OperatorRule = {
  id: string;
  text: string;
  enabled: boolean;
  createdAt: string;
  rejected?: boolean;
  rejectReason?: string;
};

export type AnalyticsSeed = {
  demo: true;
  revenue_kzt: number;
  orders: number;
  aggregator_commission_saved_kzt: number;
  cross_brand_kzt: number;
  lost_demand_kzt: number;
};

export type StoreData = {
  sessions: Record<string, Session>;
  orders: Order[];
  lostDemand: LostDemand[];
  rules: OperatorRule[];
  includeDemoSeed: boolean;
  demoSeeded: boolean;
};

export type EnginePayload = {
  language: Lang;
  action: string;
  facts: string[];
  dishes: Array<{
    id: string;
    name: string;
    restaurant: string;
    price_kzt: number;
    note?: string;
  }>;
  restaurants: Array<{ name: string; why: string }>;
  cart: Array<{
    id: string;
    name: string;
    restaurant: string;
    qty: number;
    price_kzt: number;
  }>;
  totals?: {
    subtotal: number;
    perPerson?: number;
    delivery?: DeliveryQuote[];
  };
  questions: string[];
  warnings: string[];
  upsell?: { id: string; name: string; restaurant: string; price_kzt: number; why: string };
  deliverySaving?: string;
  hoursNote?: string;
  lostDemand?: boolean;
  orderId?: string;
  rulesApplied: string[];
};

export type TurnResult = {
  reply: string;
  session: Session;
  payload: EnginePayload;
  order?: Order;
};
