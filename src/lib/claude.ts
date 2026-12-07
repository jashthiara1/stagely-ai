import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { cleanItemNames, photoUrl, ROOMS } from "@/lib/cloudinary";

/*
 * Claude looks at photos and answers questions about them: where a photo was taken
 * (sorting) and what could be removed (clean-up suggestions). It never changes a photo;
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
function imageBlock(photo: PhotoRef) {
  return {
    type: "image" as const,
    source: { type: "url" as const, url: photoUrl(photo, { width: 1024 }) },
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

async function ask<T extends z.ZodType>(photo: PhotoRef, prompt: string, schema: T): Promise<z.infer<T> | null> {
  try {
    const response = await getClient().beta.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      // Simple looking-and-labelling work: low effort is fast and cheap.
      output_config: { effort: "low", format: zodOutputFormat(schema) },
      // If a safety check ever declines the request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      messages: [{ role: "user", content: [imageBlock(photo), { type: "text", text: prompt }] }],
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
