import "server-only";
import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";
import type { Ratio } from "@/lib/frame";

// The SDK reads CLOUDINARY_URL from the environment on its own.
export function cloudinaryConfigured(): boolean {
  const u = process.env.CLOUDINARY_URL ?? "";
  return /^cloudinary:\/\/[^:<]+:[^@<]+@[^<]+$/.test(u);
}

function creds() {
  if (!cloudinaryConfigured()) {
    throw new Error(
      "Cloudinary isn't set up. Add CLOUDINARY_URL to stagely/.env.local and restart the dev server.",
    );
  }
  const c = cloudinary.config();
  return {
    cloudName: c.cloud_name as string,
    apiKey: c.api_key as string,
    apiSecret: c.api_secret as string,
  };
}

export function houseFolder(houseId: string) {
  return `stagely/houses/${houseId}/originals`;
}

/** Signs a browser upload so the file goes straight to Cloudinary. */
export function videoFolder(houseId: string) {
  return `stagely/houses/${houseId}/videos`;
}

export function signUpload(houseId: string, kind: "image" | "video" = "image") {
  const { cloudName, apiKey, apiSecret } = creds();
  const params = {
    timestamp: Math.round(Date.now() / 1000),
    folder: kind === "video" ? videoFolder(houseId) : houseFolder(houseId),
    tags: `stagely,house_${houseId}`,
  };
  const signature = cloudinary.utils.api_sign_request(params, apiSecret);
  return {
    url: `https://api.cloudinary.com/v1_1/${cloudName}/${kind}/upload`,
    fields: { ...params, api_key: apiKey, signature },
  };
}

/**
 * Delivery URL for a photo, sized for the gallery. The cloud name is read from the
 * stored upload URL, so saved photos still show if the API keys change.
 */
export function photoUrl(
  photo: { publicId: string; secureUrl: string },
  opts: { width?: number; aspect?: string } = {},
) {
  const cloudName = photo.secureUrl.match(/res\.cloudinary\.com\/([^/]+)\//)?.[1];
  return cloudinary.url(photo.publicId, {
    secure: true,
    ...(cloudName ? { cloud_name: cloudName } : {}),
    transformation: [
      opts.aspect
        ? { width: opts.width ?? 800, aspect_ratio: opts.aspect, crop: "fill", gravity: "auto" }
        : { width: opts.width ?? 1600, crop: "limit" },
      { fetch_format: "auto", quality: "auto" },
    ],
  });
}

export async function deleteAsset(publicId: string, kind: "image" | "video" = "image") {
  creds();
  await cloudinary.uploader.destroy(publicId, { invalidate: true, resource_type: kind });
}

export const ROOMS = {
  interior: [
    "Living room",
    "Kitchen",
    "Dining room",
    "Bedroom",
    "Bathroom",
    "Office",
    "Entry",
    "Hallway",
    "Laundry",
    "Basement",
    "Other room",
  ],
  exterior: ["Front", "Back", "Yard", "Pool", "Patio", "Aerial", "Street view", "Other outside"],
} as const;

/* ---------- Clean up: remove objects from a photo ---------- */

export const MAX_CLEANUP_ITEMS = 6;

/** Keeps item names that are safe inside a Cloudinary prompt: letters, numbers, spaces, - and '. */
export function cleanItemNames(items: unknown, limit = MAX_CLEANUP_ITEMS): string[] {
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const name = String(raw ?? "")
      .replace(/[^\p{L}\p{N} '\-]/gu, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out.slice(0, limit);
}

/**
 * Removes the named objects with Cloudinary generative remove (e_gen_remove), waits for
 * the result, and saves it as a new asset in the house's edits folder.
 */
export async function removeObjects(opts: {
  sourcePublicId: string;
  items: string[];
  houseId: string;
  photoId: string;
}) {
  creds();
  // Sent as a raw string: the SDK's { effect } form rewrites spaces and Cloudinary rejects it.
  const transformation = `e_gen_remove:prompt_(${opts.items.join(";")});multiple_true;remove-shadow_true`;

  // Start the removal. Generative effects finish in the background.
  const started = await cloudinary.uploader.explicit(opts.sourcePublicId, {
    type: "upload",
    eager: [{ raw_transformation: transformation }],
  });
  const failed = started.eager?.[0]?.status === "failed";
  if (failed) {
    console.warn("[stagely] gen_remove failed", started.eager?.[0]?.internal_reason);
    throw new Error("Cloudinary couldn't clean this photo. Try naming the objects differently.");
  }
  const derived: string | undefined = started.eager?.[0]?.secure_url;
  if (!derived) throw new Error("Cloudinary didn't start the clean up. Try again.");
  const derivedUrl = derived.replace(/ /g, "%20");

  // Cloudinary answers 423 while it is still working. Wait up to 2 minutes.
  const deadline = Date.now() + 120_000;
  for (;;) {
    const res = await fetch(derivedUrl, { method: "HEAD", cache: "no-store" });
    if (res.ok) break;
    if (res.status !== 423) {
      const why = res.headers.get("x-cld-error");
      throw new Error(why ? `Cloudinary couldn't clean this photo: ${why}` : `Cloudinary couldn't clean this photo (${res.status}).`);
    }
    if (Date.now() > deadline) throw new Error("The clean up is taking too long. Try again in a minute.");
    await new Promise((r) => setTimeout(r, 3000));
  }

  // Save the result as its own asset so later edits and staging start from it.
  const saved = await cloudinary.uploader.upload(derivedUrl, {
    folder: `stagely/houses/${opts.houseId}/edits`,
    tags: ["stagely", `house_${opts.houseId}`, `photo_${opts.photoId}`, "cleanup"],
  });
  return {
    publicId: saved.public_id as string,
    assetId: saved.asset_id as string,
    secureUrl: saved.secure_url as string,
    width: saved.width as number,
    height: saved.height as number,
  };
}

/* ---------- Staging: furnish a room with image generation ---------- */

export type GenerationQuota = { used: number; remaining: number; limit: number };

/**
 * Sends the photo and the staging prompt to Cloudinary's image-to-image generation and
 * saves the result as a new asset in the house's staged folder.
 */
export async function generateStaged(opts: {
  assetId: string;
  ratio: Ratio;
  prompt: string;
  houseId: string;
  versionId: string;
}) {
  const { cloudName, apiKey, apiSecret } = creds();
  const res = await fetch(`https://api.cloudinary.com/v2/generate/${cloudName}/image_to_image`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${apiKey}:${apiSecret}`).toString("base64"),
    },
    body: JSON.stringify({
      prompt: opts.prompt,
      reference_images: [{ source_type: "managed_asset", asset_id: opts.assetId }],
      image_size: { aspect_ratio: opts.ratio, resolution: "2K" },
      format: "jpeg",
      target: { target_type: "managed_asset", public_id: `stagely/houses/${opts.houseId}/staged/${opts.versionId}` },
    }),
    signal: AbortSignal.timeout(240_000),
  });

  const body = await res.json().catch(() => null);
  if (!res.ok) {
    console.warn("[stagely] staging failed", res.status, JSON.stringify(body));
    const message: string = body?.error?.message ?? "";
    if (/quota|limit|credit/i.test(message)) {
      throw new Error("You've used this month's image generation credits in Cloudinary.");
    }
    throw new Error(message ? `Cloudinary couldn't stage this photo: ${message}` : `Cloudinary couldn't stage this photo (${res.status}).`);
  }

  const asset = body?.data?.assets?.[0];
  const stored = asset?.storage;
  if (!stored?.public_id || !stored?.secure_url) {
    console.warn("[stagely] staging returned no image", JSON.stringify(body));
    throw new Error("Cloudinary didn't return a staged image. Try again.");
  }
  const q = body?.limits?.addons_quota?.find((x: { type?: string }) => x.type === "image_generation");
  const quota: GenerationQuota | null = q
    ? { used: Number(q.used_by_request ?? 0), remaining: Number(q.remaining ?? 0), limit: Number(q.limit ?? 0) }
    : null;
  return {
    asset: {
      publicId: stored.public_id as string,
      assetId: stored.asset_id as string,
      secureUrl: stored.secure_url as string,
      width: Number(asset.width),
      height: Number(asset.height),
    },
    quota,
  };
}

/* ---------- Day to night: find the sky, then save the relit photo ---------- */

// Both files come through Cloudinary's transformations, so they share one size and orientation.
const RELIGHT_SIZE = "c_limit,w_4000,h_4000";

/** Outlines the sky as a black and white image. Returns null if the photo has no sky in it. */
export async function skyMaskUrl(photo: { publicId: string; secureUrl: string }): Promise<string | null> {
  const { cloudName } = creds();
  const url = `https://res.cloudinary.com/${cloudName}/image/upload/c_limit,w_2000,h_2000/e_extract:prompt_the%20sky;mode_mask/f_png/${photo.publicId}`;
  const deadline = Date.now() + 120_000;
  while (Date.now() < deadline) {
    const res = await fetch(url, { method: "HEAD", cache: "no-store" });
    if (res.ok) return url;
    const reason = res.headers.get("x-cld-error") ?? "";
    if (res.status === 400 && /invalid input for extract/i.test(reason)) return null;
    if (res.status !== 423 && res.status !== 420) {
      console.warn("[stagely] finding the sky failed", res.status, reason);
      throw new Error("Cloudinary couldn't find the sky in this photo. Try again.");
    }
    await new Promise((r) => setTimeout(r, 2500));
  }
  throw new Error("Finding the sky is taking longer than usual. Try again in a minute.");
}

/** The photo at full size, ready to relight. */
export async function fetchForRelight(photo: { publicId: string }) {
  const { cloudName } = creds();
  const res = await fetch(
    `https://res.cloudinary.com/${cloudName}/image/upload/${RELIGHT_SIZE}/f_jpg,q_95/${photo.publicId}`,
    { cache: "no-store" },
  );
  if (!res.ok) throw new Error("Couldn't load the photo from Cloudinary. Try again.");
  return Buffer.from(await res.arrayBuffer());
}

/** Saves an image made by Stagely as a new asset in the house's edits folder. */
export async function uploadEdit(image: Buffer, opts: { houseId: string; photoId: string; tag: string }) {
  creds();
  const saved = await new Promise<UploadApiResponse>((resolve, reject) => {
    cloudinary.uploader
      .upload_stream(
        {
          folder: `stagely/houses/${opts.houseId}/edits`,
          tags: ["stagely", `house_${opts.houseId}`, `photo_${opts.photoId}`, opts.tag],
        },
        (error, result) => (result ? resolve(result) : reject(new Error(error?.message ?? "The upload failed."))),
      )
      .end(image);
  });
  return {
    publicId: saved.public_id,
    assetId: saved.asset_id as string,
    secureUrl: saved.secure_url,
    width: saved.width,
    height: saved.height,
  };
}

/* ---------- Videos ---------- */

/** A link that downloads the video as an MP4, whatever the browser recorded. */
export function videoDownloadUrl(video: { secureUrl: string; format: string }) {
  const asMp4 = video.format === "mp4" ? "" : "f_mp4,vc_h264/";
  return video.secureUrl
    .replace("/upload/", `/upload/${asMp4}fl_attachment:listing-video/`)
    .replace(/\.\w+$/, ".mp4");
}
