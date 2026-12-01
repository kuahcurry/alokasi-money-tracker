import { describe, expect, it } from "vitest";
import { checkForApkUpdate, compareSemver, isAllowedUpdateUrl } from "../updater";

describe("isAllowedUpdateUrl", () => {
  it("allows HTTPS GitHub release and CDN asset URLs", () => {
    expect(
      isAllowedUpdateUrl(
        "https://github.com/kuahcurry/alokasi-money-tracker/releases/download/v1.0.12/Alokasi-v1.0.12.apk"
      )
    ).toBe(true);
    expect(
      isAllowedUpdateUrl(
        "https://objects.githubusercontent.com/github-production-release-asset-2e65be/example.apk"
      )
    ).toBe(true);
  });

  it("blocks insecure HTTP or non-GitHub URLs", () => {
    expect(
      isAllowedUpdateUrl("http://github.com/kuahcurry/alokasi-money-tracker/app.apk")
    ).toBe(false);
    expect(isAllowedUpdateUrl("https://evil.example.com/fake.apk")).toBe(false);
    expect(isAllowedUpdateUrl("not-a-url")).toBe(false);
  });
});

describe("compareSemver", () => {
  it("compares semantic versions accurately", () => {
    expect(compareSemver("1.0.0", "v1.0.2")).toBe(-1);
    expect(compareSemver("1.2.0", "1.10.0")).toBe(-1);
    expect(compareSemver("1.0.5", "v1.0.5")).toBe(0);
    expect(compareSemver("2.0.0", "1.9.9")).toBe(1);
  });
});

describe("checkForApkUpdate", () => {
  it("detects newer APK release on GitHub Releases", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          tag_name: "v1.0.12",
          html_url: "https://github.com/user/repo/releases/tag/v1.0.12",
          published_at: "2026-12-01T12:00:00Z",
          body: "Added native biometrics",
          assets: [
            {
              name: "Alokasi-v1.0.12.apk",
              browser_download_url:
                "https://github.com/user/repo/releases/download/v1.0.12/Alokasi-v1.0.12.apk",
            },
          ],
        }),
        { status: 200 }
      );

    const info = await checkForApkUpdate("user/repo", "1.0.10", mockFetch);
    expect(info.hasUpdate).toBe(true);
    expect(info.latestVersion).toBe("1.0.12");
    expect(info.apkUrl).toContain("Alokasi-v1.0.12.apk");
  });

  it("reports up-to-date when current version matches release", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          tag_name: "v1.0.12",
          html_url: "https://github.com/user/repo/releases/tag/v1.0.12",
          published_at: "2026-12-01T12:00:00Z",
          assets: [],
        }),
        { status: 200 }
      );

    const info = await checkForApkUpdate("user/repo", "1.0.12", mockFetch);
    expect(info.hasUpdate).toBe(false);
  });
});
