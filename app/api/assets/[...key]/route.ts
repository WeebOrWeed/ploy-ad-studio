import { NextRequest, NextResponse } from "next/server";
import { uuid, workspaceCookie } from "@/lib/session";
import { listCampaigns, readAsset, readCampaign } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const [workspace, campaign, file] = key;
  if (key.length !== 3 || !uuid.test(workspace) || !uuid.test(campaign)
    || workspace !== request.cookies.get(workspaceCookie)?.value || !/^[0-9a-f]{20}\.(jpg|png)$/.test(file)) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const path = key.join("/");
    const source = await readCampaign(workspace, campaign);
    if (!source && !(await listCampaigns(workspace)).some((item) => item.assets.some((asset) => asset.path === path))) {
      return new NextResponse(null, { status: 404 });
    }
    const blob = await readAsset(path);
    return new NextResponse(new Uint8Array(blob), {
      headers: {
        "Content-Type": file.endsWith(".png") ? "image/png" : "image/jpeg",
        "Content-Disposition": request.nextUrl.searchParams.has("download") ? 'attachment; filename="ploy-ad.jpg"' : "inline",
        "Cache-Control": "private, no-cache",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
