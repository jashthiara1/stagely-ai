import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getReelData, type ReelSource } from "@/lib/data";
import { cloudinaryConfigured, photoUrl, videoDownloadUrl } from "@/lib/cloudinary";
import { timeById } from "@/lib/daylight";
import { styleById } from "@/lib/staging";
import ReelStudio, { type StudioShot } from "@/components/ReelStudio";
import styles from "../photos/[photoId]/photo.module.css";

export async function generateMetadata({ params }: PageProps<"/houses/[id]/video">): Promise<Metadata> {
  const { id } = await params;
  const data = await getReelData(id);
  return { title: data ? `Listing video, ${data.house.address}` : "House not found" };
}

export default function VideoPage({ params }: PageProps<"/houses/[id]/video">) {
  return (
    <Suspense fallback={<div className={`wrap ${styles.page}`}>Loading video…</div>}>
      <Video params={params} />
    </Suspense>
  );
}

/** Big enough to fill a 1920px tall frame without softening. */
const FRAME = { width: 2600 };

function toShot(s: ReelSource): StudioShot {
  const style = "style" in s.after ? s.after.style : null;
  const detail =
    s.kind === "staged"
      ? (styleById(style)?.name ?? null)
      : s.kind === "relit"
        ? `Day to ${timeById(style)?.name.toLowerCase() ?? "evening"}`
        : null;
  return {
    id: s.photo.id,
    label: s.photo.room ?? (s.kind === "staged" ? "Interior" : "Exterior"),
    detail,
    before: s.before ? photoUrl(s.before, FRAME) : null,
    after: photoUrl(s.after, FRAME),
    thumb: photoUrl(s.after, { width: 160, aspect: "1:1" }),
  };
}

async function Video({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await getReelData(id);
  if (!data) notFound();
  const { house, rooms, exteriors, videos } = data;

  return (
    <div className={`wrap ${styles.page}`}>
      <nav aria-label="Breadcrumb" className={styles.crumb}>
        <Link href="/houses">Houses</Link>
        <span aria-hidden>/</span>
        <Link href={`/houses/${house.id}`}>{house.address}</Link>
      </nav>
      <header className={styles.head}>
        <h1>Listing video</h1>
        <p className={styles.where}>Vertical, for Reels, TikTok and Shorts</p>
      </header>

      <ReelStudio
        houseId={house.id}
        address={house.address}
        city={house.city}
        rooms={rooms.map(toShot)}
        exteriors={exteriors.map(toShot)}
        videos={videos.map((v) => ({
          id: v.id,
          title: v.title,
          rooms: v.rooms,
          duration: v.duration,
          url: v.secureUrl,
          download: videoDownloadUrl(v),
        }))}
        configured={cloudinaryConfigured()}
      />
    </div>
  );
}
