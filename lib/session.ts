import { randomUUID } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const workspaceCookie = "ploy_workspace";
export const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function getWorkspace(request: NextRequest) {
  const current = request.cookies.get(workspaceCookie)?.value;
  return current && uuid.test(current) ? current : randomUUID();
}

export function setWorkspace(response: NextResponse, owner: string) {
  response.cookies.set(workspaceCookie, owner, {
    httpOnly: true, sameSite: "lax", secure: process.env.VERCEL === "1",
    path: "/", maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}
