import { CapsuleError } from "./crypto/errors.js";

const SEGMENT_BAD = /[\u0000-\u001f\\]/;

/** Accepts only relative POSIX paths without traversal. Throws on anything else. */
export function assertSafePath(p: string): string {
  if (typeof p !== "string" || p.length === 0 || p.length > 1024) throw new CapsuleError("UNSAFE_PATH", "Invalid path.");
  if (p.startsWith("/") || /^[a-zA-Z]:/.test(p) || SEGMENT_BAD.test(p)) throw new CapsuleError("UNSAFE_PATH", "Path must be relative POSIX: " + JSON.stringify(p));
  const segs = p.split("/");
  for (const s of segs) if (s === "" || s === "." || s === "..") throw new CapsuleError("UNSAFE_PATH", "Path traversal or empty segment: " + JSON.stringify(p));
  if (segs[0] === ".envcapsule") throw new CapsuleError("UNSAFE_PATH", "The .envcapsule directory is never part of a snapshot.");
  return p;
}

export const DEFAULT_IGNORE = ["node_modules/", ".git/", ".envcapsule/", ".venv/", "__pycache__/", ".next/", ".DS_Store"];
/** Files that commonly hold secrets. They are never read; only their paths are recorded as redacted. */
export const SECRET_FILE_PATTERNS = [".env", ".env.*", "*.pem", "*.key", "*.p12", "*.pfx", "id_rsa*", "id_ed25519*", ".npmrc", ".netrc", "credentials.json"];
export const LOCKFILES = ["package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "requirements.txt", "poetry.lock", "uv.lock", "Pipfile.lock", "Cargo.lock", "go.sum", "Gemfile.lock", "composer.lock"];
const SECRET_NAME = /(SECRET|TOKEN|PASSW|API_?KEY|PRIVATE|CREDENTIAL|AUTH|COOKIE|DSN|_KEY$)/i;

export function globToRegExp(glob: string): RegExp {
  return new RegExp("^" + glob.split("*").map((s) => s.replace(/[.+?^$(){}|[\]\\]/g, "\\$&")).join("[^/]*") + "$");
}

/** "dir/" ignores a directory anywhere; patterns without "/" match the basename; others match the full path. */
export function matchesAny(path: string, patterns: string[], isDir = false): boolean {
  const base = path.split("/").pop() ?? path;
  for (const pat of patterns) {
    if (pat.endsWith("/")) {
      const name = pat.slice(0, -1);
      if (isDir && globToRegExp(name).test(base)) return true;
      if (path.split("/").slice(0, -1).some((s) => globToRegExp(name).test(s))) return true;
    } else if (pat.includes("/")) {
      if (globToRegExp(pat).test(path)) return true;
    } else if (globToRegExp(pat).test(base)) return true;
  }
  return false;
}

export function isSecretName(name: string): boolean { return SECRET_NAME.test(name); }

