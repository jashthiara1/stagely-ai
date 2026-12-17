import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getHouse, type PhotoWithActive } from "@/lib/data";
import { cloudinaryConfigured, photoUrl, ROOMS } from "@/lib/cloudinary";
import type { Space } from "@/db/schema";
import { timeById } from "@/lib/daylight";
import Uploader from "@/components/Uploader";
import PhotoCard, { type PhotoView } from "@/components/PhotoCard";
import DeleteHouseButton from "@/components/DeleteHouseButton";
import styles from "./house.module.css";

export async function generateMetadata({ params }: PageProps<"/houses/[id]">): Promise<Metadata> {
  const { id } = await params;
  const data = await getHouse(id);
  return { title: data?.house.address ?? "House not found" };
}

export default function HousePage({ params }: PageProps<"/houses/[id]">) {
  return (
    <Suspense fallback={<div className={`wrap ${styles.page}`}>Loading house…</div>}>
      <House params={params} />
    </Suspense>
  );
}

function toView(p: PhotoWithActive): PhotoView {
  const shown = p.active ?? p;
  return {
    id: p.id,
    space: p.space,
    room: p.room,
    spaceSource: p.spaceSource,
    filename: p.originalFilename,
    width: shown.width,
    height: shown.height,
    thumb: photoUrl(shown, { width: 720, aspect: "4:3" }),
    large: photoUrl(shown, { width: 2000 }),
    original: shown.secureUrl,
    edit: p.active
      ? p.active.kind === "staging"
        ? { tag: "Virtually staged", detail: "Virtually staged" }
        : p.active.kind === "time"
          ? { tag: timeById(p.active.style)?.name ?? "Relit", detail: "Changed from day with Day to night" }
          : { tag: "Cleaned", detail: `Removed: ${p.active.items.join(", ")}` }
      : null,
    editHref: `/houses/${p.houseId}/photos/${p.id}`,
  };
}

const SECTIONS: { space: Space; title: string; empty: string }[] = [
  { space: "unsorted", title: "Needs sorting", empty: "" },
  { space: "exterior", title: "Exterior", empty: "No exterior photos yet." },
  { space: "interior", title: "Interior", empty: "No interior photos yet." },
];

async function House({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getHouse(id);
  if (!data) notFound();
  const { house, photos } = data;
  const configured = cloudinaryConfigured();
  const counts = {
    unsorted: photos.filter((p) => p.space === "unsorted").length,
    exterior: photos.filter((p) => p.space === "exterior").length,
    interior: photos.filter((p) => p.space === "interior").length,
  };

  return (
    <div className={`wrap ${styles.page}`}>
      <nav aria-label="Breadcrumb" className={styles.crumb}>
        <Link href="/houses">Houses</Link>
      </nav>

      <header className={styles.head}>
        <div>
          <h1>{house.address}</h1>
          {house.city && <p className={styles.city}>{house.city}</p>}
          {house.notes && <p className={styles.notes}>{house.notes}</p>}
        </div>
        <div className={styles.headActions}>
          {photos.length > 0 && (
            <Link href={`/houses/${house.id}/video`} className="btn btn-quiet">
              Listing video
            </Link>
          )}
          <DeleteHouseButton houseId={house.id} photoCount={photos.length} />
        </div>
      </header>

      <Uploader houseId={house.id} configured={configured} />

      {photos.length > 0 && (
        <nav aria-label="Photo groups" className={styles.jump}>
          {SECTIONS.filter((s) => s.space !== "unsorted" || counts.unsorted > 0).map((s) => (
            <a key={s.space} href={`#${s.space}`} className={s.space === "unsorted" ? styles.jumpAttention : undefined}>
              {s.title} <span>{counts[s.space]}</span>
            </a>
          ))}
        </nav>
      )}

      {SECTIONS.map((s) => {
        const list = photos.filter((p) => p.space === s.space);
        if (s.space === "unsorted" && list.length === 0) return null;
        if (photos.length === 0) return null;
        return (
          <section key={s.space} id={s.space} className={styles.section} aria-labelledby={`${s.space}-title`}>
            <h2 id={`${s.space}-title`}>
              {s.title} <span className={styles.count}>{list.length}</span>
            </h2>
            {s.space === "unsorted" && (
              <p className={styles.sectionNote}>Stagely couldn’t tell where these were taken. Mark each one.</p>
            )}
            {list.length === 0 ? (
              <p className={styles.sectionEmpty}>{s.empty}</p>
            ) : (
              <ul className={styles.grid}>
                {list.map((p) => (
                  <li key={p.id}>
                    <PhotoCard photo={toView(p)} rooms={ROOMS} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
