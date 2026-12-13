import { handler, json } from "@/server/security/http";
import { capsuleSummary, demoCapsules } from "@/server/services/demo";

export const GET = handler(async () => json({ simulated: true, capsules: demoCapsules().map(capsuleSummary) }));
