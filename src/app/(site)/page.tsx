import Link from "next/link";
import RoomReveal from "@/components/landing/RoomReveal";
import StageDemo from "@/components/landing/StageDemo";
import DuskSection from "@/components/landing/DuskSection";
import Storyboard from "@/components/landing/Storyboard";

const img = (name: string) => `/landing/${name}.webp`;

function Logo() {
  return (
    <>
      <span className="mark" data-mark="arc" aria-hidden="true" />
      Stagely
    </>
  );
}

// The links to /houses turn prefetching off: the app has its own root layout, and
// prefetching across the two makes the dev server reload this page over and over.
export default function LandingPage() {
  return (
    <>
      <header className="nav nav--centre">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <a className="nav__logo" href="#top">
            <Logo />
          </a>
          <nav className="nav__links" aria-label="Main">
            {[
              ["Staging", "#staging"],
              ["Dusk", "#dusk"],
              ["Video", "#video"],
              ["Photos", "#photos"],
            ].map(([word, href]) => (
              <div className="nav__item" key={word}>
                <a className="nav__link" href={href}>
                  {word}
                </a>
              </div>
            ))}
          </nav>
          <div className="nav__actions">
            <Link prefetch={false} className="nav__link" href="/houses">
              Houses
            </Link>
            <Link prefetch={false} className="btn btn--primary" href="/houses/new">
              Start staging
            </Link>
          </div>
          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M2 5h14M2 13h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        <section className="hero hero--split" data-enter="" aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5 lp-hero">
                <h1 id="hero-h">Virtual staging for listing agents</h1>
                <p className="hero__lead">
                  Upload photos of an empty house. Stagely furnishes the rooms in eight styles, turns the exterior to
                  dusk and makes the vertical video.
                </p>
                <div className="btn-row">
                  <Link prefetch={false} className="btn btn--primary" href="/houses/new">
                    Start staging
                  </Link>
                  <a className="btn btn--secondary" href="#video">
                    See the video
                  </a>
                </div>
                <dl className="hero-facts lp-facts">
                  <div>
                    <dt>Furniture</dt>
                    <dd>8 styles</dd>
                  </div>
                  <div>
                    <dt>Exterior</dt>
                    <dd>Golden hour, dusk, night</dd>
                  </div>
                  <div>
                    <dt>Video</dt>
                    <dd>1080 × 1920 MP4</dd>
                  </div>
                </dl>
              </div>
              <div className="hero__media span-6 start-7">
                <RoomReveal
                  empty={img("dining-empty")}
                  staged={img("dining-staged")}
                  alt="A dining room with a cedar ceiling and glass doors to the water, empty on one side and furnished with an oak table and ten chairs on the other"
                  tags={["Empty", "Virtually staged"]}
                  width={1800}
                  height={1930}
                  sizes="(min-width: 1024px) 50vw, 100vw"
                  start={30}
                  intro
                />
              </div>
            </div>
          </div>
        </section>

        <section className="section ground-surface" id="staging" aria-labelledby="staging-h">
          <div className="wrap lp-fill">
            <div className="grid lp-head">
              <h2 className="span-5" id="staging-h">
                Furnished rooms from one photo
              </h2>
              <p className="span-6 start-7">
                Choose the room and a style, and the full-size photo is ready in 20 to 60 seconds. Press Stage room to see it
                happen on this one.
              </p>
            </div>
            <StageDemo empty={img("foyer-empty")} staged={img("foyer-staged")} />
          </div>
        </section>

        <DuskSection />

        <section className="section" id="video" aria-labelledby="video-h">
          <div className="wrap">
            <Storyboard
              heading="A vertical video for Reels and TikTok"
              text="Your staged rooms become an 11-second video with the address and open house time, ready to download as an MP4."
            />
          </div>
        </section>

        <section className="section ground-surface lp-photos" id="photos" aria-labelledby="photos-h">
          <div className="wrap lp-fill">
            <div className="section-head">
              <h2 id="photos-h">Every photo in the listing, ready to post</h2>
            </div>
            <div className="grid lp-cards">
              <article className="card card--row card--open span-4">
                <h3>Clears furniture and clutter</h3>
                <p>Type what should go, or let Stagely list what it sees in a lived-in room.</p>
                <div className="panel lp-panel">
                  <RoomReveal
                    empty={img("before-clean")}
                    staged={img("after-clean")}
                    alt="The same great room with its sofa, chair and rug, and cleared to the bare floor"
                    tags={["Before", "Cleared"]}
                    width={1200}
                    height={984}
                    sizes="(min-width: 1280px) 30vw, (min-width: 1024px) 45vw, 100vw"
                    start={50}
                  />
                </div>
              </article>

              <article className="card card--row card--open span-4">
                <h3>Sorts interior and exterior photos</h3>
                <p>Drop in the whole shoot. Stagely looks at each photo, names the room and files it.</p>
                <div
                  className="panel lp-panel lp-panel--ui"
                  role="img"
                  aria-label="Three photos sorted into exterior and interior, each with its room name"
                >
                  <div className="ui lp-sort" aria-hidden="true">
                    <b>Exterior</b>
                    <div className="lp-sort__row">
                      <Thumb src="thumb-lake-dusk" name="Front" />
                    </div>
                    <b>Interior</b>
                    <div className="lp-sort__row">
                      <Thumb src="thumb-great" name="Living room" />
                      <Thumb src="thumb-foyer" name="Entry" />
                    </div>
                  </div>
                </div>
              </article>

              <article className="card card--row card--open span-4">
                <h3>Keeps every original photo</h3>
                <p>Each edit is saved as a new version, so the photo you uploaded is always there.</p>
                <div
                  className="panel lp-panel lp-panel--ui"
                  role="img"
                  aria-label="Versions of one exterior photo: the original, golden hour and dusk"
                >
                  <div className="ui lp-versions" aria-hidden="true">
                    {[
                      ["thumb-lake-day", "Original", "As uploaded"],
                      ["thumb-lake-golden", "Evening 1", "Golden hour"],
                      ["thumb-lake-dusk", "Evening 2", "Dusk"],
                    ].map(([src, name, note], i) => (
                      <div className={i === 2 ? "is-on" : undefined} key={name}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={img(src)} alt="" width={64} height={64} loading="lazy" />
                        <span>
                          <b>{name}</b>
                          {note}
                        </span>
                        {i === 2 && <em>In gallery</em>}
                      </div>
                    ))}
                  </div>
                </div>
              </article>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer closing" id="contact" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta close--word">
            <div className="section-head--split">
              <div>
                <h2 id="close-h">Stage your next listing</h2>
                <p className="t-lead">Add the address, drop in the photos and pick a style.</p>
              </div>
              <Link prefetch={false} className="btn btn--primary" href="/houses/new">
                Start staging
              </Link>
            </div>
            <p className="close__word" aria-hidden="true">
              <Logo />
            </p>
          </div>
          <div className="closing__links">
            <div className="grid">
              <div className="span-6 stack-4">
                <p className="footer__lede">Virtual staging, dusk photos and listing videos for real estate agents.</p>
              </div>
              <div className="span-2 footer__col start-7 lp-col">
                <h3>Edit</h3>
                <ul>
                  <li>
                    <a href="#staging">Staging</a>
                  </li>
                  <li>
                    <a href="#dusk">Dusk</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col lp-col">
                <h3>Share</h3>
                <ul>
                  <li>
                    <a href="#video">Video</a>
                  </li>
                  <li>
                    <a href="#photos">Photos</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col lp-col">
                <h3>App</h3>
                <ul>
                  <li>
                    <Link prefetch={false} href="/houses">Houses</Link>
                  </li>
                </ul>
              </div>
            </div>
            <div className="footer__legal">
              <span>&copy; 2026 Stagely</span>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}

function Thumb({ src, name }: { src: string; name: string }) {
  return (
    <span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={img(src)} alt="" width={140} height={96} loading="lazy" />
      {name}
    </span>
  );
}
