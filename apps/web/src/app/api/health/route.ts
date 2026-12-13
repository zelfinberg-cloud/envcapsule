import { handler, json } from "@/server/security/http";
import { demoCapsules } from "@/server/services/demo";

export const GET = handler(async () => json({ status: "ok", capsules: demoCapsules().length, version: "0.1.0" }));
