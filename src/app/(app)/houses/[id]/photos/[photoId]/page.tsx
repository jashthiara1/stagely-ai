import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { getPhotoDetail } from "@/lib/data";
import { cloudinaryConfigured, photoUrl } from "@/lib/cloudinary";
import PhotoStudio, { type StudioVersion } from "@/components/PhotoStudio";
import { timeById } from "@/lib/daylight";
import { styleById } from "@/lib/staging";
import styles from "./photo.module.css";

export async function generateMetadata({
  params,
}: PageProps<"/houses/[id]/photos/[photoId]">): Promise<Metadata> {
  const { id, photoId } = await params;
  const data = await getPhotoDetail(id, photoId);
  if (!data) return { title: "Photo not found" };
  return { title: `${data.photo.room ?? "Photo"}, ${data.house.address}` };
}

export default function PhotoPage({ params }: PageProps<"/houses/[id]/photos/[photoId]">) {
  return (
    <Suspense fallback={<div className={`wrap ${styles.page}`}>Loading photo…</div>}>
      <PhotoDetail params={params} />
    </Suspense>
  );
}

async function PhotoDetail({ params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  const data = await getPhotoDetail(id, photoId);
  if (!data) notFound();
  const { house, photo, versions } = data;

  const original: StudioVersion = {
    id: null,
    kind: "original",
    label: "Original",
    detail: null,
    issues: [],
    parentId: null,
    width: photo.width,
    height: photo.height,
    thumb: photoUrl(photo, { width: 320, aspect: "4:3" }),
    large: photoUrl(photo, { width: 1800 }),
    full: photo.secureUrl,
  };
  // Number each kind on its own: Clean up 1, Clean up 2, Staged 1…
  const counts = { cleanup: 0, staging: 0, time: 0 };
  const names = { cleanup: "Clean up", staging: "Staged", time: "Evening" };
  const edits: StudioVersion[] = versions.map((v) => ({
    id: v.id,
    kind: v.kind,
    label: `${names[v.kind]} ${++counts[v.kind]}`,
    detail:
      v.kind === "staging"
        ? (styleById(v.style)?.name ?? null)
        : v.kind === "time"
          ? (timeById(v.style)?.name ?? null)
          : v.items.join(", ") || null,
    issues: v.issues ?? [],
    parentId: v.parentVersionId,
    width: v.width,
    height: v.height,
    thumb: photoUrl(v, { width: 320, aspect: "4:3" }),
    large: photoUrl(v, { width: 1800 }),
    full: v.secureUrl,
  }));

  const title = photo.room ?? photo.originalFilename ?? "Photo";
  const where = photo.space === "unsorted" ? null : photo.space === "interior" ? "Interior" : "Exterior";

  return (
    <div className={`wrap ${styles.page}`}>
      <nav aria-label="Breadcrumb" className={styles.crumb}>
        <Link href="/houses">Houses</Link>
        <span aria-hidden>/</span>
        <Link href={`/houses/${house.id}`}>{house.address}</Link>
      </nav>
      <header className={styles.head}>
        <h1>{title}</h1>
        {where && <p className={styles.where}>{where} photo</p>}
      </header>

      <PhotoStudio
        photoId={photo.id}
        space={photo.space}
        room={photo.room}
        versions={[original, ...edits]}
        activeId={photo.activeVersionId}
        configured={cloudinaryConfigured()}
      />
    </div>
  );
}
