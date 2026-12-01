import { describe, expect, it } from "vitest";
import {
  findAlokasiGist,
  GIST_FILENAME,
  pullBackupFromGist,
  pushBackupToGist,
  sanitizeBackupJson,
  verifyGitHubToken,
} from "../gistSync";

describe("Private GitHub Gist sync", () => {
  it("strips local secrets before uploading backup JSON", () => {
    const raw = JSON.stringify({
      app: "alokasi",
      version: 2,
      exportedAt: 1,
      data: {
        settings: [
          {
            id: "default",
            currency: "IDR",
            monthlyAllowance: 3_000_000,
            cycleType: "monthly",
            paydayDay: 1,
            fixedFirstMode: false,
            theme: "oled",
            privacyBlur: false,
            onboardingCompleted: true,
            githubGistToken: "ghp_secret",
            supabaseAccessToken: "sb_secret",
            supabaseRefreshToken: "sb_refresh",
            supabaseAnonKey: "sb_anon",
            geminiApiKey: "AIza_secret",
            updatedAt: 1,
          },
        ],
        transactions: [{ id: "tx_1", amount: 25_000 }],
      },
    });

    const sanitized = JSON.parse(sanitizeBackupJson(raw));
    const s = sanitized.data.settings[0];
    expect(s.githubGistToken).toBeUndefined();
    expect(s.supabaseAccessToken).toBeUndefined();
    expect(s.supabaseRefreshToken).toBeUndefined();
    expect(s.supabaseAnonKey).toBeUndefined();
    expect(s.geminiApiKey).toBeUndefined();
    expect(s.monthlyAllowance).toBe(3_000_000);
    expect(sanitized.data.transactions).toHaveLength(1);
  });

  it("verifies GitHub token and rejects invalid tokens", async () => {
    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ login: "octocat" }), { status: 200 });
    expect(await verifyGitHubToken("ghp_123", okFetch)).toEqual({
      username: "octocat",
    });

    const badFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Bad credentials" }), { status: 401 });
    await expect(verifyGitHubToken("bad", badFetch)).rejects.toThrow("Bad credentials");
  });

  it("finds existing backup gist or returns null", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          { id: "g_other", updated_at: "2026-12-01T00:00:00Z", files: { "notes.md": {} } },
          {
            id: "g_alokasi",
            updated_at: "2026-12-01T10:00:00Z",
            files: { [GIST_FILENAME]: {} },
          },
        ]),
        { status: 200 }
      );

    expect(await findAlokasiGist("ghp_123", mockFetch)).toEqual({
      gistId: "g_alokasi",
      updatedAt: "2026-12-01T10:00:00Z",
    });
  });

  it("creates secret gist on POST and updates on PATCH", async () => {
    let method = "";
    let bodyStr = "";
    const createFetch: typeof fetch = async (_url, init) => {
      method = init?.method ?? "";
      bodyStr = String(init?.body ?? "");
      return new Response(
        JSON.stringify({
          id: "g_new",
          updated_at: "2026-12-01T12:00:00Z",
          html_url: "https://gist.github.com/g_new",
          files: {},
        }),
        { status: 201 }
      );
    };

    const raw = JSON.stringify({ app: "alokasi", version: 2, data: { settings: [] } });
    const created = await pushBackupToGist({ token: "ghp_123" }, raw, createFetch);
    expect(method).toBe("POST");
    expect(JSON.parse(bodyStr).public).toBe(false);
    expect(created.gistId).toBe("g_new");

    const patchFetch: typeof fetch = async (_url, init) => {
      method = init?.method ?? "";
      return new Response(
        JSON.stringify({
          id: "g_new",
          updated_at: "2026-12-01T12:05:00Z",
          html_url: "https://gist.github.com/g_new",
          files: {},
        }),
        { status: 200 }
      );
    };
    await pushBackupToGist({ token: "ghp_123", gistId: "g_new" }, raw, patchFetch);
    expect(method).toBe("PATCH");
  });

  it("pulls inline content and follows raw_url when truncated", async () => {
    const truncatedFetch: typeof fetch = async (url) => {
      if (String(url).includes("gist.githubusercontent.com")) {
        return new Response('{"app":"alokasi","version":2}', { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: "g_1",
          updated_at: "2026-12-01T12:10:00Z",
          html_url: "https://gist.github.com/g_1",
          files: {
            [GIST_FILENAME]: {
              truncated: true,
              raw_url: "https://gist.githubusercontent.com/octocat/g_1/raw/alokasi-backup.json",
            },
          },
        }),
        { status: 200 }
      );
    };

    const pulled = await pullBackupFromGist(
      { token: "ghp_123", gistId: "g_1" },
      truncatedFetch
    );
    expect(pulled.payloadJson).toBe('{"app":"alokasi","version":2}');
  });
});
