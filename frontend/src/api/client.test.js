import { beforeEach, describe, expect, it, vi } from "vitest";
import { getSessionUsage, getTree, getUsageCalls, getUsageSummary, loadRepo } from "./client";

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});

describe("api client", () => {
  it("loads a repository with retry_failed files", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ file_count: 10 }),
    });

    await loadRepo("https://github.com/owner/repo", "session-1", ["bad.py"]);

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/repo\/load$/),
      expect.objectContaining({
        method: "POST",
        body: expect.stringContaining('"retry_failed":["bad.py"]'),
      }),
    );
  });

  it("loads a repository at an explicitly selected ref", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ file_count: 10, ref: "feature-x" }),
    });

    await loadRepo("https://github.com/owner/repo", "session-1", [], "feature-x");

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/repo\/load$/),
      expect.objectContaining({
        body: expect.stringContaining('"ref":"feature-x"'),
      }),
    );
  });

  it("uses backend detail for API errors", async () => {
    fetch.mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({ detail: "Not found" }),
    });

    await expect(loadRepo("bad", "session-1")).rejects.toThrow("Not found");
  });

  it("uses a fallback for invalid error responses", async () => {
    fetch.mockResolvedValue({
      ok: false,
      json: vi.fn().mockRejectedValue(new Error("invalid JSON")),
    });

    await expect(loadRepo("bad", "session-1")).rejects.toThrow("Failed to load repo");
  });

  it("returns the usage total", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ total: { cost_usd: 1.25 } }),
    });

    await expect(getSessionUsage("session-1")).resolves.toEqual({ cost_usd: 1.25 });
  });

  it("requests usage summaries with grouping and range filters", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ groups: [], total: { calls: 0 } }),
    });

    await getUsageSummary({ groupBy: "day", since: "2026-12-01" });

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/usage\/summary\?group_by=day&since=2026-12-01$/),
    );
  });

  it("requests recent calls with provider, range, and limit filters", async () => {
    fetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ calls: [] }),
    });

    await expect(getUsageCalls({
      limit: 50,
      since: "2026-12-01",
      provider: "openai",
    })).resolves.toEqual([]);

    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/usage\/calls\?limit=50&since=2026-12-01&provider=openai$/),
    );
  });

  it("uses backend detail for tree fetch errors", async () => {
    fetch.mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({ detail: "Session not found" }),
    });

    await expect(getTree("missing")).rejects.toThrow("Session not found");
  });
});
