import { handler, HttpError } from "@/server/security/http";
import { capsuleBundle, getCapsule } from "@/server/services/demo";

export const GET = handler(async (_req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params;
  const c = getCapsule(id);
  if (!c) throw new HttpError(404, "NOT_FOUND", "Unknown capsule.");
  const bytes = capsuleBundle(c);
  return new Response(bytes as BodyInit, { headers: { "content-type": "application/x-tar", "content-disposition": "attachment; filename=\"" + c.id + ".capsule\"", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
});
