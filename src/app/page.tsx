import Image from "next/image";
import Link from "next/link";
import { AnimatedStat } from "@/components/landing/animated-stat";
import { ChatPreview } from "@/components/landing/chat-preview";
import { formatKzt, loadMenu } from "@/lib/menu";
import { dishById, loadLandingDemo } from "@/lib/landing-demo";

const wa = "https://wa.me/17372508034";

export default function Home() {
  const menu = loadMenu();
  const demo = loadLandingDemo();
  const doner = dishById(demo.dishes, "MK009");
  const pilaf = dishById(demo.dishes, "MK008");
  const caesar = dishById(demo.dishes, "MK273");
  const plov = dishById(demo.dishes, "MK302");
  const kuyrdak = dishById(demo.dishes, "MK306");
  const tashkent = dishById(demo.dishes, "MK329");
  const afsonaTotal = caesar.price_kzt + plov.price_kzt;
  const cityGap = demo.cityFree - afsonaTotal;
  const companyTotal = doner.price_kzt + pilaf.price_kzt + caesar.price_kzt + plov.price_kzt;
  const featured = [doner, pilaf, caesar, plov, kuyrdak, tashkent];

  return (
    <main className="landing">
      <div className="topbar">
        <div className="shell">
        <header className="site-header">
          <Link href="/" className="brand-lockup">
            <strong>MK Family</strong>
            <span>AI-гид и кабинет · Актобе</span>
          </Link>
          <nav className="app-nav" aria-label="Основная навигация">
            <Link href="/" className="app-nav-link is-active">Главная</Link>
            <Link href="/chat" className="app-nav-link">Чат</Link>
            <Link href="/admin" className="app-nav-link">Кабинет</Link>
          </nav>
        </header>
        </div>
      </div>

      <div className="shell">
        <section className="hero">
          <div className="hero-copy">
            <h1>
              <span>Гость заказывает<br />из 8 ресторанов.</span>
              <span>Менеджер видит спрос<br />в одном кабинете.</span>
            </h1>
            <p className="hero-lead">
              AI-гид отвечает в WhatsApp и веб-чате только по {demo.itemCount} позициям меню.
              Гость собирает заказ, менеджер видит спрос без выдуманных блюд и цен.
            </p>
            <div className="hero-actions">
              <Link href="/chat" className="ui-btn ui-btn-primary">Попробовать AI-гид</Link>
              <Link href="/admin" className="ui-btn ui-btn-secondary">Кабинет менеджера</Link>
            </div>
            <a href={wa} className="hero-wa">Написать в WhatsApp</a>
          </div>
          <ChatPreview demo={demo} />
        </section>

        <section className="stats" aria-label="Реальные цифры сети">
          <div className="stat">
            <div className="stat-value"><AnimatedStat value={demo.restaurantCount} /></div>
            <div className="stat-label">ресторанов MK Family</div>
          </div>
          <div className="stat">
            <div className="stat-value"><AnimatedStat value={demo.itemCount} /></div>
            <div className="stat-label">позиций в меню</div>
          </div>
          <div className="stat">
            <div className="stat-value"><AnimatedStat value={demo.cityFree} suffix=" ₸" /></div>
            <div className="stat-label">бесплатная доставка по городу от</div>
          </div>
          <div className="stat">
            <div className="stat-value">~<AnimatedStat value={30} suffix="%" /></div>
            <div className="stat-label">оценка экономии на комиссии агрегаторов</div>
          </div>
        </section>

        <section className="section" aria-label="Рестораны MK Family">
          <h2>8 ресторанов сети</h2>
          <p className="section-lead">Названия, кухни, адреса и часы взяты из актуальной базы. Доставка работает {demo.hours}.</p>
          <div className="places-grid">
            {menu.restaurants.map((restaurant) => (
              <article key={restaurant.name} className="ui-card place">
                <span className="place-cuisine"><span className="ui-badge ui-badge-neutral">{restaurant.cuisine}</span></span>
                <h3>{restaurant.name}</h3>
                <p>{restaurant.positions} позиций</p>
                <ul>
                  {restaurant.branches.map((branch) => (
                    <li key={branch.address}>
                      <span>{branch.address}</span>
                      <b>{branch.opens}–{branch.closes}</b>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <section className="section">
          <h2>Как AI подбирает блюда</h2>
          <p className="section-lead">
            Ответ строится только по {demo.itemCount} позициям. Если блюда нет в меню, гид его не предлагает.
          </p>
          <div className="reason-grid">
            <article className="ui-card panel">
              <h3>Без выдуманных позиций</h3>
              <p>Название, ресторан и цена берутся из базы. Если название и описание на сайте расходятся, гид передаёт уточнение оператору.</p>
            </article>
            <article className="ui-card panel">
              <h3>Русский и казахский</h3>
              <p>Гость может писать по-русски или по-казахски. Кабинет отдельно считает язык живых диалогов.</p>
            </article>
            <article className="ui-card panel">
              <h3>Острота и аллергии</h3>
              <p>У каждой позиции есть отметка «острое» или «неострое». При аллергии гид не гарантирует состав и просит оператора уточнить на кухне.</p>
            </article>
          </div>
        </section>

        <section className="section">
          <h2>Примеры из меню</h2>
          <p className="section-lead">Карточки показывают реальные блюда, рестораны и цены. На четверых эти четыре порции дают {formatKzt(companyTotal)}.</p>
          <div className="dish-showcase">
            {featured.map((dish) => (
              <article key={dish.id} className="ui-card showcase-card">
                <Image src={dish.photo} alt={`${dish.name}, ${dish.restaurant}`} width={640} height={400} />
                <div>
                  <span>{dish.restaurant}</span>
                  <h3>{dish.name}</h3>
                  <p>{dish.portion || "порция по меню"} · {dish.spiciness}</p>
                  <strong>{formatKzt(dish.price_kzt)}</strong>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section className="section">
          <h2>Расчёт доставки</h2>
          <p className="section-lead">
            Порог считается отдельно по каждому ресторану: {formatKzt(demo.cityFree)} по городу
            и {formatKzt(demo.suburbFree)} в пригород. Курьер от {formatKzt(demo.courierFrom)}.
          </p>
          <div className="split">
            <article className="ui-card panel">
              <h3>Порог по ресторанам</h3>
              <div className="meter">
                <div className="meter-row">
                  <span>{doner.restaurant}, {doner.name}</span>
                  <b>{formatKzt(doner.price_kzt)}</b>
                </div>
                <div className="meter-track">
                  <i style={{ width: `${Math.min(100, (doner.price_kzt / demo.cityFree) * 100)}%` }} />
                </div>
                <div className="meter-row">
                  <span>{caesar.restaurant}, салат и плов</span>
                  <b>{formatKzt(afsonaTotal)}</b>
                </div>
                <div className="meter-track">
                  <i style={{ width: `${Math.min(100, (afsonaTotal / demo.cityFree) * 100)}%` }} />
                </div>
                <p className="meter-note">
                  {caesar.name} и {plov.name} из AFSONA дают {formatKzt(afsonaTotal)}. До бесплатной доставки по городу не хватает {formatKzt(cityGap)}.
                  Донер из Taksim считается отдельной доставкой.
                </p>
              </div>
            </article>
            <article className="ui-card panel">
              <h3>Стол на компанию</h3>
              <p className="section-lead">
                Для 6–12 гостей бот собирает сет из реального меню. Чек от {formatKzt(25000)} помечается как VIP.
              </p>
              <p className="meter-note">
                {tashkent.name} · {formatKzt(tashkent.price_kzt)} уже выше порога VIP. Пригород: Нур-Сити, Келешек и Заречный, бесплатно от {formatKzt(demo.suburbFree)}.
              </p>
            </article>
          </div>
        </section>

        <section className="section">
          <h2>Кабинет менеджера</h2>
          <p className="section-lead">
            Обзор, заказы, меню, AI-аналитика, упущенный спрос и правила бота. Пока живых заказов нет, кабинет показывает нули.
          </p>
          <article className="ui-card dash-preview">
            <div className="dash-chrome">
              <span>Обзор</span>
              <span>Заказы</span>
              <span>Меню</span>
              <span>AI-аналитика</span>
            </div>
            <div className="dash-preview-grid">
              {[
                ["Заказы", "0"],
                ["Выручка", "0 ₸"],
                ["Средний чек", "0 ₸"],
                ["Упущенный спрос", "0"],
              ].map(([label, value]) => (
                <div key={label} className="kpi">
                  <span>{label}</span>
                  <strong>{value}</strong>
                </div>
              ))}
            </div>
            <p className="dash-empty">Пустые состояния остаются честными: демо-сид в кабинете можно включить отдельно и он всегда помечен.</p>
            <Link href="/admin" className="ui-btn ui-btn-secondary">Открыть кабинет</Link>
          </article>
        </section>

        <section className="section">
          <h2>AI-аналитика спроса</h2>
          <p className="section-lead">
            Кабинет собирает упущенный спрос, язык диалогов и заказы. Пока живых сессий нет, счётчики остаются нулевыми.
          </p>
          <div className="reason-grid">
            <article className="ui-card panel">
              <h3>Упущенный спрос</h3>
              <p className="analytics-zero">0</p>
              <p>Запросы, на которые меню не ответило, попадают в журнал. Сумма не выдумывается интерфейсом.</p>
            </article>
            <article className="ui-card panel">
              <h3>Язык диалогов</h3>
              <p className="analytics-zero">RU 0 · KZ 0</p>
              <p>Распределение считается только по живым сессиям. Сейчас живых диалогов нет.</p>
            </article>
            <article className="ui-card panel">
              <h3>Комиссия агрегаторов</h3>
              <p className="analytics-zero">~30%</p>
              <p>Это оценка экономии, если заказ идёт через свой канал, а не через агрегатор. Это не выручка кабинета.</p>
            </article>
          </div>
        </section>

        <section className="section final-cta">
          <h2>Проверьте гид на реальном меню</h2>
          <p className="section-lead">Откройте веб-чат или кабинет менеджера. WhatsApp остаётся дополнительным каналом.</p>
          <div className="hero-actions">
            <Link href="/chat" className="ui-btn ui-btn-primary">Попробовать AI-гид</Link>
            <Link href="/admin" className="ui-btn ui-btn-secondary">Кабинет менеджера</Link>
          </div>
        </section>
      </div>

      <footer className="site-footer">
        <div className="shell site-footer-row">
          <div>
            <strong>MK Family</strong>
            <p>Актобе · 8 ресторанов · меню из открытой базы aktobefood.kz</p>
          </div>
          <div className="site-nav">
            <Link href="/chat">AI-гид</Link>
            <Link href="/admin">Кабинет</Link>
            <a href={wa}>WhatsApp</a>
          </div>
        </div>
      </footer>
    </main>
  );
}
