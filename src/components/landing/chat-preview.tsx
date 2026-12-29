"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { motion, useReducedMotion } from "motion/react";
import { formatKzt } from "@/lib/format";
import type { LandingDemo, LandingDish } from "@/lib/landing-demo";

type Lang = "ru" | "kz";
type ScenarioId = "company" | "delivery" | "mild";
type Cart = Record<string, number>;

type Bubble = {
  id: string;
  role: "guest" | "ai";
  text: string;
  time: string;
  dishIds?: string[];
};

const SCENARIOS: Array<{ id: ScenarioId; ru: string; kz: string }> = [
  { id: "company", ru: "Компания 4 чел · 15 000 ₸", kz: "4 адам · 15 000 ₸" },
  { id: "delivery", ru: "Умная экономия на доставке", kz: "Жеткізудегі үнем" },
  { id: "mild", ru: "Без острого / аллергии", kz: "Ащысыз / аллергия" },
];

const COPY = {
  ru: {
    demo: "Интерактивное демо",
    status: "онлайн · отвечает по меню",
    restart: "Начать заново",
    add: "+ В корзину",
    cart: "Заказ",
    empty: "Пока пусто. Добавьте блюдо из ответа.",
    total: "Сумма блюд",
    city: "Город",
    free: "бесплатная доставка",
    gap: "до бесплатной",
    courier: "курьер от",
    note: "Демо не отправляет заказ и не подключается к WhatsApp. Цены и названия взяты из меню.",
    replies: {
      company: "Добавьте два блюда в корзину.",
      delivery: "Добавьте оба блюда в корзину.",
      mild: "Добавьте салат и плов.",
    },
  },
  kz: {
    demo: "Интерактивті демо",
    status: "онлайн · мәзір бойынша жауап",
    restart: "Қайта бастау",
    add: "+ Себетке",
    cart: "Тапсырыс",
    empty: "Әзірге бос. Жауаптан тағам қосыңыз.",
    total: "Тағам сомасы",
    city: "Қала",
    free: "тегін жеткізу",
    gap: "тегін жеткізуге",
    courier: "курьер",
    note: "Демо тапсырыс жібермейді және WhatsApp-қа қосылмайды. Баға мен атаулар мәзірден алынған.",
    replies: {
      company: "Екі тағамды себетке қосыңыз.",
      delivery: "Екі тағамды да себетке қосыңыз.",
      mild: "Салат пен палауды қосыңыз.",
    },
  },
} as const;

function dishMap(dishes: LandingDish[]) {
  return new Map(dishes.map((dish) => [dish.id, dish]));
}

function cartLines(cart: Cart, dishes: Map<string, LandingDish>) {
  return Object.entries(cart)
    .filter(([, qty]) => qty > 0)
    .map(([id, qty]) => {
      const dish = dishes.get(id);
      if (!dish) return null;
      return { ...dish, qty, line: dish.price_kzt * qty };
    })
    .filter((row): row is LandingDish & { qty: number; line: number } => Boolean(row));
}

function quotes(cart: Cart, dishes: Map<string, LandingDish>, threshold: number) {
  const byRest = new Map<string, number>();
  for (const line of cartLines(cart, dishes)) {
    byRest.set(line.restaurant, (byRest.get(line.restaurant) ?? 0) + line.line);
  }
  return [...byRest.entries()].map(([restaurant, subtotal]) => ({
    restaurant,
    subtotal,
    free: subtotal >= threshold,
    gap: Math.max(0, threshold - subtotal),
  }));
}

function orderText(cart: Cart, dishes: Map<string, LandingDish>, demo: LandingDemo, lang: Lang) {
  const lines = cartLines(cart, dishes);
  const total = lines.reduce((sum, line) => sum + line.line, 0);
  const delivery = quotes(cart, dishes, demo.cityFree);
  if (!lines.length) {
    return lang === "kz" ? "Себет әзірге бос." : "Корзина пока пустая.";
  }
  const items = lines.map((line) => `${line.name} ×${line.qty} · ${line.restaurant} · ${formatKzt(line.line)}`).join("\n");
  const ship = delivery
    .map((row) =>
      row.free
        ? lang === "kz"
          ? `${row.restaurant}: ${formatKzt(row.subtotal)} — қала бойынша тегін жеткізу.`
          : `${row.restaurant}: ${formatKzt(row.subtotal)} — бесплатная доставка по городу.`
        : lang === "kz"
          ? `${row.restaurant}: ${formatKzt(row.subtotal)}. Тегін жеткізуге ${formatKzt(row.gap)} жетпейді. Курьер ${formatKzt(demo.courierFrom)} бастап.`
          : `${row.restaurant}: ${formatKzt(row.subtotal)}. До бесплатной доставки по городу не хватает ${formatKzt(row.gap)}. Курьер от ${formatKzt(demo.courierFrom)}.`,
    )
    .join("\n");
  return lang === "kz"
    ? `Тапсырыс жаңарды:\n${items}\n\nТағам сомасы: ${formatKzt(total)}\n${ship}\nЖеткізу әр мейрамхана бойынша бөлек есептеледі. Соңғы бағаны оператор растайды.`
    : `Заказ обновлён:\n${items}\n\nСумма блюд: ${formatKzt(total)}\n${ship}\nДоставка считается отдельно по каждому ресторану. Итоговую цену подтверждает оператор.`;
}

function script(scenario: ScenarioId, lang: Lang, demo: LandingDemo, dishes: Map<string, LandingDish>): Bubble[] {
  if (scenario === "company") {
    const ids = ["MK009", "MK008", "MK273", "MK302"];
    const sum = ids.reduce((total, id) => total + dishes.get(id)!.price_kzt, 0);
    return [
      {
        id: "g1",
        role: "guest",
        time: "19:02",
        text: lang === "kz" ? "Сәлем! Біз төртеуміз, бюджет 15 000 ₸. Не ұсынасыз?" : "Сәлем! Нас четверо, бюджет 15 000 ₸. Что посоветуете?",
      },
      {
        id: "a1",
        role: "ai",
        time: "19:02",
        dishIds: ids,
        text:
          lang === "kz"
            ? `Төртеуге, 15 000 ₸ дейін мәзірден төрт позиция. Бір-бірден алсаңыз, тағам сомасы ${formatKzt(sum)}. «Донер из курицы» ащы емес, бірақ ащы бұрышпен беріледі. Атауы мен сайт сипаттамасы сәйкес емес — оператор нақтылайды.`
            : `На четверых до 15 000 ₸ подобрал четыре позиции из меню. Если взять по одной, сумма блюд ${formatKzt(sum)}. «Донер из курицы» неострый, но подаётся с острым перцем. Название и описание на сайте расходятся — это уточнит оператор.`,
      },
    ];
  }

  if (scenario === "delivery") {
    const sum = dishes.get("MK273")!.price_kzt + dishes.get("MK302")!.price_kzt;
    const gap = Math.max(0, demo.cityFree - sum);
    return [
      {
        id: "g1",
        role: "guest",
        time: "19:04",
        text:
          lang === "kz"
            ? "AFSONA-дан Цезарь салаты мен чайханский палау. Қала бойынша жеткізу."
            : "Салат «Цезарь» и плов чайханский из AFSONA. Доставка по городу.",
      },
      {
        id: "a1",
        role: "ai",
        time: "19:04",
        dishIds: ["MK273", "MK302"],
        text:
          lang === "kz"
            ? `Екі тағам да AFSONA мәзірінен, бірге ${formatKzt(sum)}. Қала бойынша тегін жеткізу ${formatKzt(demo.cityFree)} бастап, сондықтан ${formatKzt(gap)} жетпейді. Басқа мейрамхананың сомасы бұл шекке қосылмайды.`
            : `Оба блюда из меню AFSONA, вместе ${formatKzt(sum)}. Бесплатная доставка по городу от ${formatKzt(demo.cityFree)}, поэтому не хватает ${formatKzt(gap)}. Сумма другого ресторана к этому порогу не прибавляется.`,
      },
    ];
  }

  return [
    {
      id: "g1",
      role: "guest",
      time: "19:06",
      text: lang === "kz" ? "Ащысыз. Жаңғаққа аллергиям бар." : "Без острого. У меня аллергия на орехи.",
    },
    {
      id: "a1",
      role: "ai",
      time: "19:06",
      dishIds: ["MK273", "MK302", "MK008"],
      text:
        lang === "kz"
          ? `Аллергия бойынша құрамды кепілдей алмаймын: сайт сипаттамалары толық емес. Оператор асүйден нақтылайды. Төменде «неострое» және ащы бұрышсыз берілетін позициялар. «Донер из курицы» ащы бұрышпен беріледі, сондықтан бұл іріктеуге кірмеді.`
          : `По аллергии я не могу гарантировать состав: описания с сайта неполные. Оператор уточнит на кухне. Ниже позиции с отметкой «неострое» и без острого перца в подаче. «Донер из курицы» подаётся с острым перцем, поэтому в эту подборку не вошёл.`,
    },
  ];
}

const ADD_IDS: Record<ScenarioId, string[]> = {
  company: ["MK273", "MK302"],
  delivery: ["MK273", "MK302"],
  mild: ["MK273", "MK302"],
};

export function ChatPreview({ demo }: { demo: LandingDemo }) {
  const reduce = useReducedMotion();
  const dishes = useMemo(() => dishMap(demo.dishes), [demo.dishes]);
  const [lang, setLang] = useState<Lang>("ru");
  const [scenario, setScenario] = useState<ScenarioId>("company");
  const [messages, setMessages] = useState<Bubble[]>([]);
  const [cart, setCart] = useState<Cart>({});
  const [readyForReply, setReadyForReply] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [playId, setPlayId] = useState(0);
  const threadRef = useRef<HTMLDivElement>(null);
  const playRef = useRef(0);
  const cartRef = useRef<Cart>({});
  const followThread = useRef(false);
  const copy = COPY[lang];

  function reset(nextScenario = scenario, nextLang = lang) {
    playRef.current += 1;
    setScenario(nextScenario);
    setLang(nextLang);
    setMessages([]);
    cartRef.current = {};
    setCart({});
    setReadyForReply(false);
    setConfirmed(false);
    followThread.current = false;
    setPlayId((value) => value + 1);
  }

  useEffect(() => {
    const token = playRef.current;
    const steps = script(scenario, lang, demo, dishes);
    if (reduce) {
      setMessages(steps);
      setReadyForReply(true);
      return;
    }
    setMessages(steps.slice(0, 1));
    setReadyForReply(false);
    let index = 1;
    const timer = window.setInterval(() => {
      if (playRef.current !== token) {
        window.clearInterval(timer);
        return;
      }
      const step = steps[index];
      if (!step) {
        window.clearInterval(timer);
        setReadyForReply(true);
        return;
      }
      setMessages((rows) => [...rows, step]);
      index += 1;
    }, 700);
    return () => window.clearInterval(timer);
  }, [demo, dishes, lang, playId, reduce, scenario]);

  useEffect(() => {
    if (!followThread.current) {
      threadRef.current?.scrollTo({ top: 0 });
      return;
    }
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  }, [messages, reduce]);

  function changeQty(id: string, next: number) {
    followThread.current = true;
    setCart((current) => {
      const qty = Math.max(0, Math.min(20, next));
      const copyCart = { ...current };
      if (qty === 0) delete copyCart[id];
      else copyCart[id] = qty;
      cartRef.current = copyCart;
      return copyCart;
    });
  }

  function confirmAdd() {
    if (confirmed) return;
    followThread.current = true;
    const ids = ADD_IDS[scenario];
    const next = { ...cartRef.current };
    for (const id of ids) next[id] = Math.max(1, next[id] ?? 0);
    cartRef.current = next;
    setCart(next);
    setConfirmed(true);
    setReadyForReply(false);
    const guest: Bubble = {
      id: "g2",
      role: "guest",
      time: scenario === "mild" ? "19:07" : scenario === "delivery" ? "19:05" : "19:03",
      text: copy.replies[scenario],
    };
    setMessages((rows) => [...rows, guest]);
    const token = playRef.current;
    window.setTimeout(() => {
      if (playRef.current !== token) return;
      setMessages((rows) => [
        ...rows,
        {
          id: "a2",
          role: "ai",
          time: guest.time,
          text: orderText(cartRef.current, dishes, demo, lang),
        },
      ]);
    }, reduce ? 0 : 650);
  }

  const lines = cartLines(cart, dishes);
  const total = lines.reduce((sum, line) => sum + line.line, 0);
  const delivery = quotes(cart, dishes, demo.cityFree);

  return (
    <aside className="wa-demo" aria-label="Интерактивное демо переписки MK Family">
      <div className="wa-demo-toolbar">
        <div className="wa-scenarios" role="tablist" aria-label="Сценарии демо">
          {SCENARIOS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={scenario === item.id}
              className={`wa-scenario ${scenario === item.id ? "is-active" : ""}`}
              onClick={() => reset(item.id, lang)}
            >
              {lang === "kz" ? item.kz : item.ru}
            </button>
          ))}
        </div>
        <div className="wa-lang" role="group" aria-label="Язык демо">
          <button type="button" className={lang === "ru" ? "is-active" : ""} aria-pressed={lang === "ru"} onClick={() => reset(scenario, "ru")}>
            RU
          </button>
          <button type="button" className={lang === "kz" ? "is-active" : ""} aria-pressed={lang === "kz"} onClick={() => reset(scenario, "kz")}>
            KZ
          </button>
        </div>
      </div>

      <div className="wa-phone">
        <header className="wa-head">
          <div className="wa-avatar" aria-hidden="true">MK</div>
          <div className="wa-head-copy">
            <strong>MK Family AI-гид</strong>
            <p>
              <span className="wa-dot" />
              {copy.status}
            </p>
            <span className="wa-demo-badge">{copy.demo}</span>
          </div>
          <button type="button" className="wa-restart" onClick={() => reset()}>
            {copy.restart}
          </button>
        </header>

        <div className="wa-thread" ref={threadRef}>
          {messages.map((message) => (
            <motion.div
              key={`${scenario}-${lang}-${message.id}`}
              className={`wa-row ${message.role === "guest" ? "is-guest" : "is-ai"}`}
              initial={reduce ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22 }}
            >
              <div className={`wa-bubble ${message.role === "guest" ? "wa-guest" : "wa-ai"}`}>
                <p>{message.text}</p>
                {message.dishIds ? (
                  <div className="wa-dishes">
                    {message.dishIds.map((id) => {
                      const dish = dishes.get(id);
                      if (!dish) return null;
                      const qty = cart[id] ?? 0;
                      return (
                        <article key={id} className="wa-dish">
                          <Image src={dish.photo} alt={`${dish.name}, ${dish.restaurant}`} width={44} height={44} priority />
                          <div>
                            <strong>{dish.name}</strong>
                            <span>
                              {dish.restaurant} · {formatKzt(dish.price_kzt)}
                              {dish.portion ? ` · ${dish.portion}` : ""}
                            </span>
                          </div>
                          {qty === 0 ? (
                            <button type="button" className="wa-add" onClick={() => changeQty(id, 1)}>
                              {copy.add}
                            </button>
                          ) : (
                            <div className="wa-stepper">
                              <button type="button" aria-label={`Уменьшить ${dish.name}`} onClick={() => changeQty(id, qty - 1)}>
                                −
                              </button>
                              <b>{qty}</b>
                              <button type="button" aria-label={`Увеличить ${dish.name}`} onClick={() => changeQty(id, qty + 1)}>
                                +
                              </button>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                ) : null}
                <time>{message.time}</time>
              </div>
            </motion.div>
          ))}
        </div>

        {readyForReply ? (
          <div className="wa-replies">
            <button type="button" className="wa-reply" onClick={confirmAdd}>
              {copy.replies[scenario]}
            </button>
          </div>
        ) : null}

        <div className="wa-cart" aria-live="polite">
          <div className="wa-cart-head">
            <strong>{copy.cart}</strong>
            <span>{formatKzt(total)}</span>
          </div>
          {lines.length === 0 ? (
            <p>{copy.empty}</p>
          ) : (
            <ul>
              {lines.map((line) => (
                <li key={line.id}>
                  <span>
                    {line.name} ×{line.qty}
                  </span>
                  <b>{formatKzt(line.line)}</b>
                </li>
              ))}
            </ul>
          )}
          {delivery.map((row) => (
            <p key={row.restaurant} className="wa-cart-ship">
              {row.restaurant}: {row.free ? copy.free : `${copy.gap} ${formatKzt(row.gap)}`} · {copy.city} {formatKzt(demo.cityFree)} · {copy.courier}{" "}
              {formatKzt(demo.courierFrom)}
            </p>
          ))}
        </div>
      </div>
      <p className="wa-note">{copy.note}</p>
    </aside>
  );
}
