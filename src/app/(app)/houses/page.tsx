import { Suspense } from "react";
import Link from "next/link";
import { listHouses } from "@/lib/data";
import { photoUrl } from "@/lib/cloudinary";
import styles from "./page.module.css";

export default function HomePage() {
  return (
    <div className={`wrap ${styles.page}`}>
      <div className={styles.head}>
        <h1>Houses</h1>
      </div>
      <Suspense fallback={<p className={styles.loading}>Loading houses…</p>}>
        <HouseGrid />
      </Suspense>
    </div>
  );
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

async function HouseGrid() {
  const houses = await listHouses();

  if (houses.length === 0) {
    return (
      <div className={styles.empty}>
        <h2>Add your first house</h2>
        <p>Create a house for each listing, then upload its photos. Stagely sorts them into interior and exterior shots.</p>
        <Link href="/houses/new" className="btn btn-primary">
          New house
        </Link>
      </div>
    );
  }

  return (
    <ul className={styles.grid}>
      {houses.map((h) => (
        <li key={h.id}>
          <Link href={`/houses/${h.id}`} className={styles.card}>
            <div className={styles.cover}>
              {h.cover ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoUrl(h.cover.active ?? h.cover, { width: 640, aspect: "3:2" })} alt="" loading="lazy" />
              ) : (
                <span className={styles.noPhotos}>No photos yet</span>
              )}
            </div>
            <div className={styles.meta}>
              <h2 className={styles.address}>{h.address}</h2>
              {h.city && <p className={styles.city}>{h.city}</p>}
              <p className={styles.counts}>
                {plural(h.photoCount, "photo")}
                {h.unsortedCount > 0 && <span className={styles.attention}>{h.unsortedCount} to sort</span>}
              </p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
