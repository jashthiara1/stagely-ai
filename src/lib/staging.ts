// Shared by the staging page (to show choices) and the server (to write the prompt).

export type StyleId =
  | "modern"
  | "scandinavian"
  | "farmhouse"
  | "midcentury"
  | "coastal"
  | "traditional"
  | "luxury"
  | "minimal";

export type StagingStyle = {
  id: StyleId;
  name: string;
  /** What an agent sees under the name. */
  blurb: string;
  /** Three colours that hint at the palette, for the style picker. */
  swatch: [string, string, string];
  /** What the image model is told. */
  prompt: string;
};

export const STYLES: StagingStyle[] = [
  {
    id: "modern",
    name: "Modern",
    blurb: "Clean lines, soft neutrals",
    swatch: ["#e9e6e1", "#8c8f93", "#2b2d30"],
    prompt:
      "modern: clean-lined low-profile furniture, a neutral palette of warm white, greige and charcoal, matte black and brushed metal accents, simple abstract art",
  },
  {
    id: "scandinavian",
    name: "Scandinavian",
    blurb: "Light oak, white, cosy textiles",
    swatch: ["#f3efe7", "#d2b48c", "#9aa5a0"],
    prompt:
      "Scandinavian: light oak furniture, white and soft grey upholstery, wool and linen textiles, simple forms, a few green plants",
  },
  {
    id: "farmhouse",
    name: "Modern farmhouse",
    blurb: "Warm wood, linen, cream",
    swatch: ["#efe6d6", "#a47b52", "#7f8c74"],
    prompt:
      "modern farmhouse: warm reclaimed-wood pieces, cream linen upholstery, woven baskets, black metal accents, sage and cream tones",
  },
  {
    id: "midcentury",
    name: "Mid-century",
    blurb: "Walnut, tapered legs, warm accents",
    swatch: ["#e8dcc8", "#7a4a2a", "#c98a2b"],
    prompt:
      "mid-century modern: walnut furniture with tapered legs, a low sofa, mustard and teal accent pieces, globe or arc lamps",
  },
  {
    id: "coastal",
    name: "Coastal",
    blurb: "Airy whites, sand, soft blue",
    swatch: ["#f6f3ec", "#d9c6a5", "#8fb0c6"],
    prompt:
      "coastal: airy white and sand-coloured upholstery, rattan and light wood, soft blue accents, natural textures",
  },
  {
    id: "traditional",
    name: "Traditional",
    blurb: "Classic shapes, rich wood",
    swatch: ["#efe4d2", "#6e4b33", "#7c2f2f"],
    prompt:
      "traditional: classic rolled-arm sofa and wingback chairs, rich dark wood tables, a patterned area rug, warm brass lamps",
  },
  {
    id: "luxury",
    name: "Luxury",
    blurb: "Velvet, marble, brass",
    swatch: ["#ece7e1", "#b08d57", "#1f3b3a"],
    prompt:
      "contemporary luxury: velvet and boucle upholstery, marble and brass surfaces, sculptural accent chairs, layered rugs, statement table lamps",
  },
  {
    id: "minimal",
    name: "Minimal",
    blurb: "Few pieces, lots of space",
    swatch: ["#f7f7f5", "#d6d4cf", "#111214"],
    prompt:
      "minimal: only a few essential, well-proportioned pieces in white, stone and black, leaving plenty of open floor",
  },
];

/** What a staged room of each type usually needs. */
export const ROOM_FURNITURE: Record<string, string> = {
  "Living room": "a sofa, one or two accent chairs, a coffee table, an area rug, a side table with a lamp and wall art",
  Kitchen: "bar stools if there is an island or counter overhang, a bowl of fruit and a few simple counter accessories",
  "Dining room": "a dining table sized to the room with chairs, a centrepiece and a rug under the table",
  Bedroom: "a bed with layered bedding and pillows, two nightstands with lamps, an area rug and a dresser or bench",
  Bathroom: "folded towels, a small plant and a few tidy accessories",
  Office: "a desk, a desk chair, a bookshelf or credenza and a lamp",
  Entry: "a console table with a lamp or mirror, a bench and a runner rug",
  Hallway: "a slim runner rug and a piece of wall art",
  Laundry: "a basket and a few neatly arranged supplies",
  Basement: "a sectional sofa, a media console, a rug and floor lamps",
  "Other room": "furniture that suits the room's likely use",
};

export const STAGING_ROOMS = Object.keys(ROOM_FURNITURE);

export const MAX_STAGING_NOTES = 200;

export function styleById(id: string | null | undefined) {
  return STYLES.find((s) => s.id === id) ?? null;
}

/** The instruction sent to the image model. [1] is the photo being staged. */
export function stagingPrompt(opts: { room: string; style: StagingStyle; notes?: string | null }) {
  const furniture = ROOM_FURNITURE[opts.room] ?? ROOM_FURNITURE["Other room"];
  const notes = opts.notes?.trim() ? ` Also: ${opts.notes.trim()}.` : "";
  return (
    `Virtually stage the room in image [1] for a real estate listing. It is a ${opts.room.toLowerCase()}. ` +
    `Furnish it in this style, ${opts.style.prompt}. Add ${furniture}.${notes} ` +
    `Keep everything that is part of the house exactly as it is: walls and wall colour, windows, doors, trim, ` +
    `floors, ceiling, light fixtures, built-ins, outlets, the view through the windows, and the camera position, ` +
    `lens and perspective. Do not move, remove, crop or restyle any part of the architecture. ` +
    `Do not zoom in or out: whatever touches each edge of image [1] must touch the same edge at the same place. ` +
    `Add only movable furniture and decor. Never build anything: no new walls, half walls, partitions, columns, ` +
    `windows, doors, fireplaces or built-ins, even to put furniture against. If a piece has no wall behind it, ` +
    `stand it free or leave it out. Keep every doorway, opening, window and staircase clear and visible. ` +
    `Furniture must be realistically scaled to the room, rest on the floor with natural contact shadows, ` +
    `leave walkways clear, and match the direction and colour of the existing light. ` +
    `Photorealistic, like professional real estate photography. No people, no text, no watermarks.`
  );
}
