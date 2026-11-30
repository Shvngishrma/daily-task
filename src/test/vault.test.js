// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createVault, decryptText, encryptText } from "../vault.js";

describe("demo encryption", () => {
  it("round-trips text, uses a new IV, and rejects modified ciphertext", async () => {
    const key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    const one = await encryptText(key, "Private thought");
    const two = await encryptText(key, "Private thought");
    expect(one.iv).not.toEqual(two.iv);
    expect(await decryptText(key, one)).toBe("Private thought");
    const damaged = one.ciphertext.slice(0);
    new Uint8Array(damaged)[0] ^= 1;
    await expect(
      decryptText(key, { iv: one.iv, ciphertext: damaged }),
    ).rejects.toThrow();
  });
  it("rejects viewer edits and preserves owner edits after reload", async () => {
    const vault = createVault();
    const notes = await vault.load();
    const viewer = notes.find((n) => n.role === "Viewer");
    await expect(vault.save({ ...viewer, body: "changed" })).rejects.toThrow(
      "Viewer",
    );
    const owner = notes.find((n) => n.role === "Owner");
    await vault.save({ ...owner, body: "A new thought" });
    expect((await vault.load()).find((n) => n.id === owner.id).body).toBe(
      "A new thought",
    );
  });
});
