# Ploy Ad Studio

An ecommerce ad workspace that researches a store, creates a 9:16 portrait creative, and pauses for review. Use the Loopy Cases sample to try feedback, copy editing, version history, downloads, and approval without provider credentials.

## Run locally

1. Install Node.js 22 or later, then run `npm ci` and `npm run dev`.
2. Open [localhost:3000](http://localhost:3000). Choose **New campaign** to start from a URL or load a fresh Loopy Cases sample.
3. Run `npm run lint`, `npm run typecheck`, and `npm run build` to check changes.

The keyless sample uses four Loopy Cases catalog photos, a deterministic feedback handler, and the same JPEG renderer as live campaigns. Campaigns and exported files are stored under the gitignored `.data/` directory when Supabase is absent locally. Sample product imagery and the logo come from [Loopy Cases](https://www.loopycases.com/).

## Enable live campaigns

Create `.env.local` using the names in [.env.example](.env.example).

| Variable | Where to get it |
| --- | --- |
| `FIRECRAWL_API_KEY` | Create a key in [Firecrawl → API Keys](https://www.firecrawl.dev/app/api-keys). |
| `SUPABASE_URL` | Copy the project URL from the Supabase dashboard’s **Connect** panel. |
| `SUPABASE_SECRET_KEY` | Create a server-side secret in **Settings → API Keys** for your [Supabase project](https://supabase.com/dashboard/new). |
| `AI_GATEWAY_API_KEY` | For local use, create a key in [Vercel AI Gateway](https://vercel.com/dashboard/ai-gateway), or use a development OIDC token via `vercel env pull`. Hosted Vercel deployments use project OIDC by default. |

Run [supabase/schema.sql](supabase/schema.sql) in your project’s Supabase SQL Editor. It creates the relational tables, private Storage bucket, and compare-and-swap RPC. For Vercel, set the three Firecrawl and Supabase variables in the project’s server environment, confirm the team has AI Gateway access to the configured image model, and deploy. The Supabase publishable key is unnecessary because the server handles all project access. Keep credentials out of Git.

## How a campaign runs

1. **Collect.** Firecrawl scrapes the requested page and follows up to three levels of relevant same-site product, catalog, and about links. It caps the crawl at 12 pages and 200 distinct image candidates, with download and time limits. JSON-LD and product page metadata help identify product photos. Sites without usable catalog images can use a screenshot of the public page as the creative reference.
2. **Research and plan.** The AI SDK uses AI Gateway for a structured brand kit and creative brief. Brand colors and logos come from the crawl when available. Store facts carry source links, and audience and voice are labeled as inferred. A later campaign can reuse research for the same store or a previously indexed product.
3. **Generate.** FLUX.1 Kontext Pro receives the selected product photo or website screenshot as reference for a text-free background through AI Gateway. The renderer places the original image over it, then typesets the copy into a 1080 × 1920 JPEG. If background generation fails, review can continue using the studio backdrop.
4. **Review and approve.** Feedback reruns the idea and generation stages while retaining research. Copy edits render a child variant without calling an image model. Approval records the selected variant. The archive keeps the prior versions available.

Each stage claims a revision with a time-limited lease, streams progress as newline-delimited JSON, and saves its output before the client advances. Failed runs resume at the failing stage. PostgreSQL updates the workflow snapshot and its relational records in one transaction. For this prototype, an opaque browser workspace cookie scopes campaign and private file access without accounts.

## Source map

- [Studio UI](components/studio.tsx) for conversation, review, brand kits, and archive.
- [Workflow](lib/workflow.ts) and [API](app/api/studio/route.ts) for stage transitions and streaming.
- [Collector](lib/collector.ts), [gateway](lib/gateway.ts), and [renderer](lib/render.ts) for the URL-to-ad pipeline.
- [Storage](lib/storage.ts) and [schema](supabase/schema.sql) for campaign state, metadata, and files.
