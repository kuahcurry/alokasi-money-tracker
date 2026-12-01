import { describe, expect, it } from "vitest";
import {
  pullSnapshotFromSupabase,
  pushSnapshotToSupabase,
  signInSupabase,
} from "../supabaseSync";

describe("Supabase cloud sync client", () => {
  it("signs in and extracts session tokens", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          access_token: "tok_abc",
          refresh_token: "ref_xyz",
          user: { id: "user_1", email: "user@example.com" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );

    const session = await signInSupabase(
      "https://demo.supabase.co/",
      "anon_key",
      "user@example.com",
      "secret123",
      mockFetch
    );

    expect(session).toEqual({
      accessToken: "tok_abc",
      refreshToken: "ref_xyz",
      userId: "user_1",
      email: "user@example.com",
    });
  });

  it("pushes and pulls JSON snapshot cleanly", async () => {
    let pushedBody = "";
    const pushFetch: typeof fetch = async (_url, init) => {
      pushedBody = String(init?.body ?? "");
      return new Response(null, { status: 201 });
    };

    const samplePayload = JSON.stringify({ app: "alokasi", version: 2, data: {} });
    await pushSnapshotToSupabase(
      {
        url: "https://demo.supabase.co",
        anonKey: "anon",
        accessToken: "tok",
        userId: "user_1",
      },
      samplePayload,
      pushFetch
    );

    const parsed = JSON.parse(pushedBody) as { user_id: string; payload: { app: string } };
    expect(parsed.user_id).toBe("user_1");
    expect(parsed.payload.app).toBe("alokasi");

    const pullFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify([
          {
            payload: { app: "alokasi", version: 2, data: {} },
            updated_at: "2026-12-01T12:00:00Z",
          },
        ]),
        { status: 200 }
      );

    const pulled = await pullSnapshotFromSupabase(
      {
        url: "https://demo.supabase.co",
        anonKey: "anon",
        accessToken: "tok",
        userId: "user_1",
      },
      pullFetch
    );

    expect(pulled?.updatedAt).toBe("2026-12-01T12:00:00Z");
    expect(JSON.parse(pulled!.payloadJson).app).toBe("alokasi");
  });

  it("throws parsed error message when Supabase returns error", async () => {
    const errFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error_description: "Invalid login credentials" }), {
        status: 400,
      });

    await expect(
      signInSupabase("https://demo.supabase.co", "anon", "a@b.com", "bad", errFetch)
    ).rejects.toThrow("Invalid login credentials");
  });
});
