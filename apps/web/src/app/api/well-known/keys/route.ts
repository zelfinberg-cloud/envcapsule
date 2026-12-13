import { handler, json } from "@/server/security/http";
import { demoKeyId, demoPublicKey } from "@/server/services/demo";

export const GET = handler(async () => json({ keys: [{ kid: demoKeyId, alg: "Ed25519", public_key: demoPublicKey, use: "demo-only (simulated sample capsules)" }] }));
