import Link from "next/link";

const wa = "https://wa.me/17372508034?text=join%20twilio-trial";

const stats = [
  ["8", "ресторанов"],
  ["763", "позиции меню"],
  ["60 мин", "минимум до выдачи"],
  ["7 000 / 15 000 ₸", "порог бесплатной доставки"],
] as const;

export default function Home() {
  return (
    <main className="landing">
      <header className="landing-header">
        <div className="landing-brand">
          <h1>MK Family</h1>
          <p className="landing-kicker">Taksim · MK Family · Актобе</p>
        </div>
        <nav className="landing-nav">
          <Link href="/chat">Чат</Link>
          <Link href="/admin">Админ</Link>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-copy">
          <p className="landing-case">Кейс 1 · AI-гид в WhatsApp</p>
          <h2>
            Гость пишет как удобно. Бот отвечает только по меню из <span className="landing-num">763</span> блюд.
          </h2>
          <p className="landing-lead">
            8 ресторанов, русский и казахский, бюджет, часы Актобе UTC+5, доставка и самовывоз.
            Цены, названия и акции не выдумываются: сначала разбор запроса, затем поиск только по актуальному меню.
          </p>
          <div className="landing-actions">
            <Link href="/chat" className="landing-btn landing-btn-ink">
              Live Web-Chat Demo
            </Link>
            <Link href="/admin" className="landing-btn landing-btn-accent">
              Кабинет менеджера
            </Link>
            <a href={wa} className="landing-btn landing-btn-wa">
              WhatsApp Sandbox
            </a>
          </div>
          <p className="landing-note">
            Чтобы открыть песочницу: отправьте <code>join twilio-trial</code> на +1 737 250 8034.
          </p>
        </div>
        <aside className="landing-aside">
          <h3>Что умеет прототип</h3>
          <ul>
            <li>Подбор 1–2 ресторанов и блюд в рамках бюджета и числа гостей.</li>
            <li>Быстрый заказ «до 5 000 ₸», сет на компанию 6–12 человек.</li>
            <li>Корзина из нескольких брендов и подсказка, как сэкономить на доставке.</li>
            <li>Честные отказы, аллергии без гарантий, предупреждение про перец отдельно.</li>
            <li>Заказы, упущенный спрос и правила оператора в кабинете менеджера.</li>
          </ul>
        </aside>
      </section>

      <section className="landing-stats">
        {stats.map(([n, l]) => (
          <div key={l} className="landing-stat">
            <div className="landing-stat-value">{n}</div>
            <div className="landing-stat-label">{l}</div>
          </div>
        ))}
      </section>
    </main>
  );
}
