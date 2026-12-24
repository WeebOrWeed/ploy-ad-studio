import { NextRequest, NextResponse } from "next/server";
import { uuid, workspaceCookie } from "@/lib/session";
import { readAsset } from "@/lib/storage";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const [workspace, campaign, file] = key;
  if (key.length !== 3 || !uuid.test(workspace) || !uuid.test(campaign)
    || workspace !== request.cookies.get(workspaceCookie)?.value || !/^[0-9a-f]{20}\.(jpg|png)$/.test(file)) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const blob = await readAsset(key.join("/"));
    return new NextResponse(new Uint8Array(blob), {
      headers: {
        "Content-Type": file.endsWith(".png") ? "image/png" : "image/jpeg",
        "Content-Disposition": request.nextUrl.searchParams.has("download") ? 'attachment; filename="ploy-ad.jpg"' : "inline",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse(null, { status: 404 });
  }
}
