# Stagely

**AI-powered photo prep for real-estate listings.**

Stagely helps you get a house's listing photos ready to post. You create a house, upload its photos, and Stagely:

- **Sorts the photos** into interior and exterior shots, and tags the room, using Claude's vision.
- **Suggests clean-ups**, such as clutter, cords or bins that could be removed from a shot, and removes them with Cloudinary's generative AI.
- **Virtually stages empty rooms** in one of eight furniture styles: Modern, Scandinavian, Modern farmhouse, Mid-century, Coastal, Traditional, Luxury or Minimal.
- **Keeps every version** of each photo, so you can compare edits and switch back to the original at any time.

## Built with

| Part | What it does |
| --- | --- |
| [Next.js](https://nextjs.org) + React + TypeScript | The web app: pages, components and server actions |
| [Claude API](https://docs.claude.com) (Anthropic) | Looks at photos to sort them and suggest clean-ups |
| [Cloudinary](https://cloudinary.com) | Stores the photos and does the AI editing (object removal, staging) |
| SQLite + [Drizzle ORM](https://orm.drizzle.team) | Local database for houses, photos and versions |
| Zod | Checks the structured answers that come back from Claude |

## Project layout

```
src/
  app/            Pages (houses list, new house, house detail, photo editor)
    actions.ts    Server actions: create houses, upload, sort, clean up, stage
  components/     UI pieces: Uploader, PhotoCard, PhotoStudio
  db/             Database setup and table definitions
  lib/
    claude.ts     Talks to Claude (photo sorting, clean-up suggestions)
    cloudinary.ts Uploads and AI edits through Cloudinary
    staging.ts    The eight staging styles and their prompts
demos/            Stand-alone HTML pages: before/after and model comparison
```

## Running it locally

You'll need [Node.js](https://nodejs.org) 20+, a free [Cloudinary](https://cloudinary.com) account and an [Anthropic API key](https://console.anthropic.com).

```bash
git clone https://github.com/jashthiara1/stagely-ai.git
cd stagely-ai
npm install
cp .env.example .env.local   # then fill in your keys
npm run dev
```

Open http://localhost:3000. The local database is created automatically in `data/` the first time the app runs.

### Environment variables

| Name | Where to get it |
| --- | --- |
| `CLOUDINARY_URL` | Cloudinary console → Settings → API Keys → "API environment variable" |
| `ANTHROPIC_API_KEY` | console.anthropic.com → API keys |
| `DATABASE_URL` (optional) | Defaults to `file:./data/stagely.db` |

Your keys go in `.env.local`, which is listed in `.gitignore`, so it is never uploaded to GitHub.
