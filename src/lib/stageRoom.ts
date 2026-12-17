import "server-only";
import sharp from "sharp";
import { checkStaging } from "@/lib/claude";
import { deleteAsset, fetchForRelight, generateStaged, uploadEdit, type GenerationQuota } from "@/lib/cloudinary";
import { frameDrift, frameGap, matchFrame, nearestRatio, padToRatio, restoreFrame } from "@/lib/frame";

type Source = { publicId: string; assetId: string; secureUrl: string; width: number; height: number };
type Asset = Awaited<ReturnType<typeof uploadEdit>>;

/** Anything past this share of the photo is worth correcting. */
const MOVED = 0.003;
/** Past this, the model left out too much of the room to trust the result. */
const MISSING = 0.08;

/**
 * Stages a room without changing the room: gives the model a shape it can return, puts the result
 * back in the original's frame, then checks that nothing was built, removed or resized.
 * Problems come back as short sentences. An empty list means it passed.
 */
export async function stageRoom(opts: {
  source: Source;
  prompt: string;
  houseId: string;
  photoId: string;
  versionId: string;
}): Promise<{ asset: Asset; quota: GenerationQuota | null; issues: string[] }> {
  const { source, houseId, photoId } = opts;
  const original = await fetchForRelight(source);
  const { width = source.width, height = source.height } = await sharp(original).metadata();
  const ratio = nearestRatio(width, height);
  const padded = await padToRatio(original, ratio);

  // The padded copy is only for the model, so it's deleted as soon as the model is done.
  const sent = padded ? await uploadEdit(padded, { houseId, photoId, tag: "padded" }) : null;
  let made;
  try {
    made = await generateStaged({
      assetId: sent?.assetId ?? source.assetId,
      ratio,
      prompt: padded
        ? `${opts.prompt} The plain grey bars at the edges of image [1] are only padding, not part of the room. Leave them plain grey and put nothing in them.`
        : opts.prompt,
      houseId,
      versionId: opts.versionId,
    });
  } finally {
    if (sent) await deleteAsset(sent.publicId).catch((e) => console.warn("[stagely] couldn't delete the padded copy", e));
  }

  // The credits are spent by now, so from here a failure adds a warning instead of losing the photo.
  let asset: Asset = made.asset;
  const issues: string[] = [];
  try {
    const staged = await fetchForRelight(made.asset);
    const frame = await matchFrame(original, staged);
    if (!frame) {
      issues.push("The staged photo doesn't line up with the original, so the room may have changed.");
    } else {
      if (frameGap(frame) > MISSING) issues.push("Part of the room was left out of the staged photo.");
      if (padded || frameDrift(frame) > MOVED) {
        asset = await uploadEdit(await restoreFrame(original, staged, frame), { houseId, photoId, tag: "staging" });
        await deleteAsset(made.asset.publicId).catch((e) => console.warn("[stagely] couldn't delete the first copy", e));
      }
    }
  } catch (e) {
    console.warn("[stagely] lining up the staged photo failed", e);
    issues.push("Stagely couldn't line this up with the original. The room may look bigger than it is.");
  }

  try {
    issues.push(...(await checkStaging(source, asset)));
  } catch (e) {
    console.warn("[stagely] checking the staged photo failed", e);
    issues.push("Stagely couldn't check this photo for changes to the house. Compare it with the original yourself.");
  }
  return { asset, quota: made.quota, issues };
}
