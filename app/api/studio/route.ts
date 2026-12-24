import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getWorkspace, setWorkspace } from "@/lib/session";
import { ensureDemo, listCampaigns, liveEnabled, readCampaign, summarize, toClient } from "@/lib/storage";
import { changeStage, createCampaign, deleteCampaign, errorText, reviewCampaign } from "@/lib/workflow";
import { demoId } from "@/lib/demo";
import type { Stage, StudioEvent } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

const id = z.uuid();
const stage = z.enum(["collect", "research", "idea", "generate"] satisfies Stage[]);
const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), url: z.string().trim().max(500), demo: z.boolean().optional() }),
  z.object({ action: z.literal("delete"), id }),
  z.object({ action: z.literal("step"), id, stage }),
  z.object({ action: z.literal("fallback"), id, stage: z.literal("generate") }),
  z.object({ action: z.literal("edit"), id, variantId: id.optional(),
    headline: z.string().trim().min(1).max(72), cta: z.string().trim().min(1).max(26) }),
  z.object({ action: z.literal("feedback"), id, variantId: id.optional(), feedback: z.string().trim().min(1).max(800) }),
  z.object({ action: z.enum(["approve", "reopen"]), id, variantId: id.optional() }),
]);

export async function GET(request: NextRequest) {
  const owner = getWorkspace(request);
  try {
    await ensureDemo(owner);
    const selected = request.nextUrl.searchParams.get("id");
    const all = await listCampaigns(owner);
    const campaign = all.find((item) => item.id === (selected ?? demoId)) ?? all[0];
    return setWorkspace(NextResponse.json({
      campaign: campaign ? toClient(campaign) : null, campaigns: all.map(summarize), liveEnabled,
    }, { headers: { "Cache-Control": "private, no-store" } }), owner);
  } catch (error) {
    console.error("Studio load failed", error);
    const missingSchema = error instanceof Error && error.cause && typeof error.cause === "object" &&
      "code" in error.cause && ["PGRST205", "PGRST202"].includes(String(error.cause.code));
    const message = missingSchema ? "Campaign storage is not set up yet. Apply the Supabase migration and reconnect."
      : "Could not load the workspace. Check the data connection and try again.";
    return setWorkspace(NextResponse.json({ error: message },
      { status: 503 }), owner);
  }
}

export async function POST(request: NextRequest) {
  const owner = getWorkspace(request);
  const origin = request.headers.get("origin");
  const expectedHost = request.headers.get("host");
  const isForeign = origin && URL.canParse(origin) && new URL(origin).host !== expectedHost;
  if (isForeign) return NextResponse.json({ error: "Request origin is invalid." }, { status: 403 });

  const parsed = payload.safeParse(await request.json().catch(() => null));
  const reply = (value: unknown, status = 200) =>
    setWorkspace(NextResponse.json(value, { status, headers: { "Cache-Control": "private, no-store" } }), owner);
  if (!parsed.success) return reply({ error: "Check the URL, draft text, or feedback and try again." }, 400);

  const data = parsed.data;
  try {
    if (data.action === "create") {
      const campaign = await createCampaign(owner, data.url, Boolean(data.demo));
      return reply({ campaign: toClient(campaign) }, 201);
    }
    if (data.action === "delete") {
      await deleteCampaign(owner, data.id);
      return reply({ deleted: true });
    }
    const campaign = await readCampaign(owner, data.id);
    if (!campaign) return reply({ error: "Campaign not found." }, 404);

    if (data.action === "feedback" || data.action === "approve" || data.action === "reopen") {
      const reviewed = await reviewCampaign(owner, campaign, data.action, data.variantId,
        data.action === "feedback" ? data.feedback : undefined);
      return reply({ campaign: toClient(reviewed) });
    }
    if (data.action === "step" || data.action === "edit" || data.action === "fallback") {
      const encoder = new TextEncoder();
      let canceled = false;
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const send = (event: StudioEvent) => {
            if (!canceled) controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
          };
          try {
            const result = await changeStage(owner, campaign, data.action, (message) => send({ type: "progress", message }),
              data.action === "edit" ? data : undefined, data.action === "edit" ? data.variantId : undefined,
              data.action === "edit" ? undefined : data.stage);
            send({ type: "campaign", campaign: toClient(result) });
          } catch (error) {
            send({ type: "error", message: errorText(error) });
          } finally {
            if (!canceled) controller.close();
          }
        },
        cancel() { canceled = true; },
      });
      return setWorkspace(new NextResponse(stream, {
        headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform",
          "X-Content-Type-Options": "nosniff" },
      }), owner);
    }
    return reply({ error: "Action unavailable." }, 400);
  } catch (error) {
    return reply({ error: errorText(error) }, 400);
  }
}
