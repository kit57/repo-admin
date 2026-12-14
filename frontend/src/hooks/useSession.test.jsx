import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  loadRepo: vi.fn(),
  streamChat: vi.fn(),
  clearSession: vi.fn(),
  getSessionUsage: vi.fn(),
  getTree: vi.fn(),
}));

vi.mock("../api/client", () => api);

import { useSession } from "./useSession";

beforeEach(() => {
  vi.clearAllMocks();
  api.clearSession.mockResolvedValue(undefined);
  api.getSessionUsage.mockResolvedValue({ cost_usd: 0 });
  api.getTree.mockResolvedValue({ tree: [], truncated: false });
});

describe("useSession", () => {
  it("sets loading and displays a partial index result", async () => {
    api.loadRepo.mockResolvedValue({
      meta: { full_name: "owner/repo" },
      file_count: 12,
      partial: true,
      indexing: { failed: 3, skipped: 2, failed_files: [] },
    });

    const { result } = renderHook(() => useSession());
    let loadPromise;
    act(() => {
      loadPromise = result.current.load("https://github.com/owner/repo");
    });
    expect(result.current.loading).toBe(true);

    await act(async () => {
      await loadPromise;
    });

    expect(result.current.loading).toBe(false);
    expect(result.current.messages[0].content).toContain("Partial index");
  });

  it("resets context when switching repositories", async () => {
    api.loadRepo
      .mockResolvedValueOnce({
        meta: { full_name: "owner/one" },
        file_count: 10,
        partial: false,
        indexing: {},
      })
      .mockResolvedValueOnce({
        meta: { full_name: "owner/two" },
        file_count: 20,
        partial: false,
        indexing: {},
      });

    const { result } = renderHook(() => useSession());
    await act(async () => {
      await result.current.load("https://github.com/owner/one");
    });
    act(() => result.current.addContextFile("src/one.js"));
    expect(result.current.contextFiles).toEqual(["src/one.js"]);

    await act(async () => {
      await result.current.load("https://github.com/owner/two");
    });
    expect(result.current.contextFiles).toEqual([]);
  });

  it("cancels an active chat request", async () => {
    api.loadRepo.mockResolvedValue({
      meta: { full_name: "owner/repo" },
      file_count: 10,
      partial: false,
      indexing: {},
    });
    api.streamChat.mockImplementation((_session, _prompt, _files, _onToken, signal) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    );

    const { result } = renderHook(() => useSession());
    await act(async () => {
      await result.current.load("https://github.com/owner/repo");
    });

    let chatPromise;
    act(() => {
      chatPromise = result.current.chat("hello");
    });
    act(() => result.current.cancelChat());

    await act(async () => {
      await chatPromise;
    });
    expect(result.current.messages.at(-1)).toMatchObject({ cancelled: true, streaming: false });
  });

  it("keeps context and reports load errors", async () => {
    api.loadRepo.mockRejectedValue(new Error("Repository unavailable"));
    const { result } = renderHook(() => useSession());

    await act(async () => {
      expect(await result.current.load("bad-url")).toBeNull();
    });

    expect(result.current.error).toBe("Repository unavailable");
  });

  it("shows a tree fetch error instead of an empty successful load", async () => {
    api.loadRepo.mockResolvedValue({
      meta: { full_name: "owner/repo" },
      file_count: 10,
      partial: false,
      indexing: {},
    });
    api.getTree.mockRejectedValue(new Error("Failed to fetch tree"));
    const { result } = renderHook(() => useSession());

    await act(async () => {
      await result.current.load("https://github.com/owner/repo");
    });

    expect(result.current.error).toBe("Failed to fetch tree");
    expect(result.current.repo).toMatchObject({
      meta: { full_name: "owner/repo" },
      tree: [],
    });
  });

  it("preserves chat messages when retrying failed files", async () => {
    api.loadRepo
      .mockResolvedValueOnce({
        meta: { full_name: "owner/repo" },
        file_count: 10,
        partial: true,
        indexing: {
          failed: 1,
          skipped: 0,
          failed_files: [{ path: "bad.py" }],
        },
      })
      .mockResolvedValueOnce({
        meta: { full_name: "owner/repo" },
        file_count: 11,
        partial: false,
        indexing: { failed: 0, skipped: 0, failed_files: [] },
      });

    const { result } = renderHook(() => useSession());
    await act(async () => {
      await result.current.load("https://github.com/owner/repo");
    });
    act(() => {
      result.current.chat("keep this message");
    });

    await act(async () => {
      await result.current.load("https://github.com/owner/repo", ["bad.py"]);
    });

    expect(result.current.messages.some(message =>
      message.content === "keep this message"
    )).toBe(true);
    expect(result.current.messages.at(-1).content).toContain("Repo loaded");
  });
});
