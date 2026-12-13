import { openDatabase } from "./db";
import { config } from "./config";
import { SqliteRepository, type Repository } from "./repository";

const g = globalThis as unknown as { __ecapRepo?: { path: string; repo: Repository } };

/** Process-wide repository (one SQLite connection per database path). Used only for billing state. */
export async function getRepository(): Promise<Repository> {
  const path = config.databasePath;
  if (!g.__ecapRepo || g.__ecapRepo.path !== path) g.__ecapRepo = { path, repo: new SqliteRepository(openDatabase(path)) };
  return g.__ecapRepo.repo;
}

export function resetRepository(): void { g.__ecapRepo = undefined; }
