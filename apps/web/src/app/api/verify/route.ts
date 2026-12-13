import { verifyBundle } from "@envcapsule/core";
import { handler, HttpError, json, rateLimit } from "@/server/security/http";

/** POST raw .capsule bytes (application/octet-stream, max 32 MB). Returns the verification report. */
export const POST = handler(async (req: Request) => {
  rateLimit(req, "verify", 30);
  if (!/^application\/(octet-stream|x-tar)$/i.test((req.headers.get("content-type") ?? "").trim())) throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send the .capsule as application/octet-stream.");
  const max = 32 * 1024 * 1024;
  if (Number(req.headers.get("content-length") ?? "0") > max) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Capsule exceeds 32 MB.");
  const buf = new Uint8Array(await req.arrayBuffer());
  if (buf.length > max) throw new HttpError(413, "PAYLOAD_TOO_LARGE", "Capsule exceeds 32 MB.");
  const trust = new URL(req.url).searchParams.get("trust");
  return json(verifyBundle(buf, trust ? { trustedKeyIds: trust.split(",") } : {}));
});
