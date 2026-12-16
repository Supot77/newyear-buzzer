import { describe, expect, it } from "vitest";
import {
  createAdminToken,
  createPlayerToken,
  hashPassword,
  parseAdminToken,
  verifyAdminToken,
  verifyPassword,
  verifyPlayerToken,
} from "@/lib/admin-auth";

describe("admin-auth and player-token", () => {
  const secret = "test-secret-key-32-chars-minimum";

  it("creates, parses, and verifies a valid admin token before expiry", () => {
    const now = 1_700_000_000_000;
    const token = createAdminToken(secret, { id: "adm-1", username: "staff01", displayName: "พี่บอส" }, now);
    expect(verifyAdminToken(token, secret, now + 60_000)).toBe(true);
    expect(parseAdminToken(token, secret, now + 60_000)).toEqual({
      id: "adm-1",
      username: "staff01",
      displayName: "พี่บอส",
    });
  });

  it("rejects tampered or expired admin tokens", () => {
    const now = 1_700_000_000_000;
    const token = createAdminToken(secret, { id: "adm-1", username: "staff01", displayName: "พี่บอส" }, now);
    expect(verifyAdminToken(`${token}x`, secret, now + 1000)).toBe(false);
    expect(verifyAdminToken(token, secret, now + 13 * 60 * 60 * 1000)).toBe(false);
    expect(parseAdminToken(token, secret, now + 13 * 60 * 60 * 1000)).toBeNull();
  });

  it("hashes and verifies passwords with scrypt", () => {
    const hash = hashPassword("party2027!");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("party2027!", hash)).toBe(true);
    expect(verifyPassword("wrong-pass", hash)).toBe(false);
    expect(verifyPassword("party2027!", "invalid-format")).toBe(false);
  });

  it("creates and verifies playerToken bound to playerId", () => {
    const pid = "11111111-1111-4111-8111-111111111111";
    const tok = createPlayerToken(pid, secret);
    expect(verifyPlayerToken(pid, tok, secret)).toBe(true);
    expect(verifyPlayerToken("22222222-2222-4222-8222-222222222222", tok, secret)).toBe(false);
  });
});
