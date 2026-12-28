import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";
import { pullBackupFromGist, shouldPullRemoteGist } from "@/lib/gistSync";

describe("v0.2.0 desktop & 2-way sync", () => {
  it("decides when to pull remote Gist based on timestamp skew tolerance", () => {
    const base = 1_750_000_000_000;
    expect(shouldPullRemoteGist(base + 10_000, base)).toBe(true);
    expect(shouldPullRemoteGist(base + 1_500, base)).toBe(false);
    expect(shouldPullRemoteGist(base - 5_000, base)).toBe(false);
    expect(shouldPullRemoteGist(base, undefined)).toBe(true);
    expect(shouldPullRemoteGist(0, base)).toBe(false);
  });

  it("returns updatedAtMs from pullBackupFromGist", async () => {
    const iso = "2026-12-28T08:00:00Z";
    const mockFetch = (async () => ({
      ok: true,
      json: async () => ({
        id: "gist123",
        updated_at: iso,
        html_url: "https://gist.github.com/gist123",
        files: {
          "alokasi-backup.json": {
            content: '{"app":"alokasi","version":2,"data":{}}',
            truncated: false,
          },
        },
      }),
    })) as unknown as typeof fetch;

    const res = await pullBackupFromGist(
      { token: "ghp_test", gistId: "gist123" },
      mockFetch
    );
    expect(res.updatedAt).toBe(iso);
    expect(res.updatedAtMs).toBe(Date.parse(iso));
    expect(CHANGELOG.some((c) => c.version === "0.2.0")).toBe(true);
  });
});
