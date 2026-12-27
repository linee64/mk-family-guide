import { isAdminRequest, unauthorized } from "@/lib/auth";

export function denyUnlessAdmin(req: Request): Response | null {
  return isAdminRequest(req) ? null : unauthorized();
}

export function methodNotAllowed() {
  return Response.json({ error: "method_not_allowed" }, { status: 405 });
}
