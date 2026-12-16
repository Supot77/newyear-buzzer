import crypto from "node:crypto";

const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
export const ADMIN_COOKIE_NAME = "ny_buzzer_admin";
const DEV_EPHEMERAL_SECRET = crypto.randomBytes(32).toString("hex");

export interface AdminIdentity {
  id: string;
  username: string;
  displayName: string;
}

function signPayload(payloadB64: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

export function createAdminToken(
  secret: string,
  identity: AdminIdentity = { id: "admin", username: "admin", displayName: "Admin" },
  nowMs = Date.now()
): string {
  const payloadB64 = Buffer.from(
    JSON.stringify({
      sub: identity.id,
      username: identity.username,
      displayName: identity.displayName,
      iat: nowMs,
      exp: nowMs + TOKEN_TTL_MS,
    })
  ).toString("base64url");
  const sig = signPayload(payloadB64, secret);
  return `${payloadB64}.${sig}`;
}

export function parseAdminToken(
  token: string | undefined | null,
  secret: string,
  nowMs = Date.now()
): AdminIdentity | null {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [payloadB64, providedSig] = parts;
  const expectedSig = signPayload(payloadB64, secret);
  const a = Buffer.from(providedSig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8")) as {
      sub?: string;
      username?: string;
      displayName?: string;
      exp?: number;
    };
    if (typeof parsed.exp !== "number" || parsed.exp <= nowMs) return null;
    if (!parsed.sub || !parsed.username || !parsed.displayName) return null;
    return {
      id: parsed.sub,
      username: parsed.username,
      displayName: parsed.displayName,
    };
  } catch {
    return null;
  }
}

export function verifyAdminToken(token: string | undefined | null, secret: string, nowMs = Date.now()): boolean {
  return parseAdminToken(token, secret, nowMs) !== null;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey) return false;
  try {
    const expected = Buffer.from(hexKey, "hex");
    const actual = crypto.scryptSync(password, salt, expected.length);
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function createPlayerToken(playerId: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(`player:${playerId}`).digest("base64url");
}

export function verifyPlayerToken(playerId: string, token: string | undefined | null, secret: string): boolean {
  if (!playerId || !token || !secret) return false;
  const expected = createPlayerToken(playerId, secret);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function getAdminSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("ADMIN_SESSION_SECRET must be configured (>= 16 chars) in production");
  }
  return DEV_EPHEMERAL_SECRET;
}
