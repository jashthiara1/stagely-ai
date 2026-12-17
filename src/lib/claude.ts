import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { cleanItemNames, photoUrl, ROOMS } from "@/lib/cloudinary";
import type { Scene } from "@/lib/daylight";

/*
 * Claude looks at photos and answers questions about them: where a photo was taken
 * (sorting), what could be removed (clean-up suggestions) and where the lights are (day to night). It never changes a photo;
 * Cloudinary does all the editing.
 *
 * Credentials: ANTHROPIC_API_KEY in stagely/.env.local (or an `ant auth login` profile).
 */

const MODEL = "claude-opus-5-5";

let client: Anthropic | null = null;
function getClient() {
  client ??= new Anthropic();
  return client;
}

type PhotoRef = { publicId: string; secureUrl: string };

/** A 1024px copy keeps the image cheap to send while staying sharp enough to read. */
function imageBlock(photo: PhotoRef, width: number) {
  return {
    type: "image" as const,
    source: { type: "url" as const, url: photoUrl(photo, { width }) },
  };
}

/** Turns an API failure into a sentence the agent can act on. */
function explain(e: unknown): Error {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return new Error("Claude isn't connected. Add ANTHROPIC_API_KEY to stagely/.env.local and restart the app.");
  }
  if (e instanceof Anthropic.RateLimitError) return new Error("Claude is busy. Try again in a minute.");
  if (e instanceof Anthropic.APIError) return new Error(`Claude couldn't look at the photo (${e.status}).`);
  if (e instanceof Error && /api key|apiKey|authentication/i.test(e.message)) {
    return new Error("Claude isn't connected. Add ANTHROPIC_API_KEY to stagely/.env.local and restart the app.");
  }
  return e instanceof Error ? e : new Error("Claude couldn't look at the photo.");
}

async function ask<T extends z.ZodType>(
  photo: PhotoRef | PhotoRef[],
  prompt: string,
  schema: T,
  width = 1024,
  effort: "low" | "medium" = "low",
): Promise<z.infer<T> | null> {
  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      // Simple looking-and-labelling work: low effort is fast and cheap.
      output_config: { effort, format: zodOutputFormat(schema) },
      // If a safety check ever declines the request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: [...[photo].flat().map((p) => imageBlock(p, width)), { type: "text", text: prompt }] }],
    });
    if (response.stop_reason === "refusal") {
      console.warn("[stagely] Claude declined", response.stop_details);
      return null;
    }
    return (response.parsed_output as z.infer<T> | null) ?? null;
  } catch (e) {
    console.warn("[stagely] Claude request failed", e);
    throw explain(e);
  }
}

const ALL_ROOMS = [...ROOMS.interior, ...ROOMS.exterior] as [string, ...string[]];

const Classification = z.object({
  space: z.enum(["interior", "exterior"]),
  room: z.enum(ALL_ROOMS).nullable(),
});

/** Interior or exterior, and which room or area. Returns null if Claude can't say. */
export async function classifyPhoto(
  photo: PhotoRef,
): Promise<{ space: "interior" | "exterior"; room: string | null } | null> {
  const result = await ask(
    photo,
    "This is a real estate listing photo. Say whether it was taken inside the house (interior) " +
      "or outside it (exterior), and which room or area it shows. Interior rooms: " +
      ROOMS.interior.join(", ") +
      ". Exterior areas: " +
      ROOMS.exterior.join(", ") +
      ". Pick a room that matches the space you chose, or null if none fits.",
    Classification,
  );
  if (!result) return null;
  const fits = result.room && (ROOMS[result.space] as readonly string[]).includes(result.room);
  return { space: result.space, room: fits ? result.room : null };
}

const Suggestions = z.object({ items: z.array(z.string()) });

/** Movable items or clutter an agent might want removed. [] if there's nothing obvious. */
export async function suggestClutter(photo: PhotoRef, space: "interior" | "exterior" | "unsorted") {
  const where = space === "exterior" ? "outside a house" : space === "interior" ? "inside a house" : "at a house";
  const result = await ask(
    photo,
    `This is a real estate listing photo taken ${where}. List the movable items or clutter ` +
      `a listing agent might want removed before publishing it, such as a TV, bar stools, boxes, ` +
      `cords, toys, trash bins or personal items. Leave out walls, floors, windows, doors, cabinets, ` +
      `counters, fireplaces, built-in fixtures, plants in the ground and the sky. Give at most 8 ` +
      `short names an image editor would understand, like "TV" or "bar stools". ` +
      `Return an empty list if there is nothing to remove.`,
    Suggestions,
  );
  return result ? cleanItemNames(result.items, 8) : [];
}

const Changes = z.object({ changes: z.array(z.string()) });

/** Compares a staged photo with the one it came from. Lists changes to the house itself, or [] if there are none. */
export async function checkStaging(before: PhotoRef, after: PhotoRef): Promise<string[]> {
  const result = await ask(
    [before, after],
    "The first photo is a real room for sale. The second is the same photo after virtual staging, which may only add " +
      "movable furniture and decor. Buyers rely on the second photo, so find anything about the house itself that is " +
      "different. Go through the walls, half walls, windows, doors, openings, stairs, railings, beams, ceiling, " +
      "fireplace, built-ins, light fixtures, vents, floor and wall finishes one at a time, and look for parts that " +
      "were added, removed, moved, resized or restyled. A doorway that has turned into a plain wall counts. " +
      "Ignore furniture, rugs, lamps, plants, wall art, televisions, watermarks, sharpness and small differences in " +
      "light or colour. Ignore parts of the house that are only hidden behind furniture. " +
      "Give each real change as one short plain sentence, like \"A half wall was added behind the bench.\" " +
      "List at most 5, most serious first. Return an empty list if the house is the same.",
    Changes,
    1568,
    "medium",
  );
  if (!result) throw new Error("Claude couldn't compare the photos.");
  return result.changes.map((c) => c.replace(/\s+/g, " ").trim().slice(0, 160)).filter(Boolean).slice(0, 5);
}

const Corner = z.object({ x: z.number(), y: z.number() });
const SceneAnswer = z.object({
  panes: z.array(z.object({ topLeft: Corner, topRight: Corner, bottomRight: Corner, bottomLeft: Corner })),
  lamps: z.array(Corner),
});

/** Where the windows and outdoor lights are in an exterior photo, so they can be lit at dusk. */
export async function findLights(photo: PhotoRef & { width: number; height: number }): Promise<Scene> {
  // Positions come back in pixels of the copy Claude sees, so that size has to be exact.
  const width = Math.min(1600, photo.width);
  const height = Math.round((photo.height * width) / photo.width);
  const result = await ask(
    photo,
    `This real estate photo is ${width} by ${height} pixels. Find the glass of every window, glazed door and ` +
      "glazed door pane on the main house. For each one give the four corners of the visible glass in pixels. " +
      "Leave out the frame and trim, and stop at anything in front of the glass, such as a column, railing or shrub. " +
      "Give each sash its own entry. Also give the centre of every outdoor light fixture fixed to the house, " +
      "or an empty list if none is visible.",
    SceneAnswer,
    width,
  );
  if (!result) throw new Error("Claude couldn't find the windows in this photo. Try again.");
  const at = (c: { x: number; y: number }): [number, number] => [
    Math.min(1, Math.max(0, c.x / width)),
    Math.min(1, Math.max(0, c.y / height)),
  ];
  return {
    panes: result.panes.slice(0, 80).map((p) => [at(p.topLeft), at(p.topRight), at(p.bottomRight), at(p.bottomLeft)]),
    lamps: result.lamps.slice(0, 20).map(at),
  };
}
