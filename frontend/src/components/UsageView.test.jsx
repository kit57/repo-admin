import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  getUsageCalls: vi.fn(),
  getUsageSummary: vi.fn(),
}));

vi.mock("../api/client", () => api);

import UsageView from "./UsageView";

const summaryTotal = {
  calls: 2,
  errors: 1,
  input_tokens: 1200,
  output_tokens: 300,
  cache_read_tokens: 50,
  cache_write_tokens: 25,
  cost_usd: 0.0123,
  unpriced_calls: 1,
  estimated_calls: 1,
};

const providerGroups = [
  { key: "openai", calls: 1, cost_usd: 0.0123 },
  { key: "unknown-provider", calls: 1, cost_usd: 0 },
];

const calls = [
  {
    id: "call-1",
    started_at: "2026-12-14T10:00:00Z",
    provider: "openai",
    model: "model-a",
    feature: "chat",
    status: "ok",
    input_tokens: 1200,
    output_tokens: 300,
    estimated: true,
    cost_usd: 0.0123,
    latency_ms: 420,
    ttft_ms: 100,
  },
  {
    id: "call-2",
    started_at: "2026-12-13T10:00:00Z",
    provider: "unknown-provider",
    model: "model-b",
    feature: "fallback",
    status: "error",
    input_tokens: 0,
    output_tokens: 0,
    estimated: false,
    cost_usd: null,
    latency_ms: 80,
    ttft_ms: null,
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  api.getUsageSummary.mockImplementation(({ groupBy } = {}) => {
    if (groupBy === "provider") return Promise.resolve({ groups: providerGroups });
    if (groupBy === "model") return Promise.resolve({ groups: [{ key: "openai/model-a", calls: 1, cost_usd: 0.0123 }] });
    if (groupBy === "feature") return Promise.resolve({ groups: [{ key: "chat", calls: 1, cost_usd: 0.0123 }] });
    if (groupBy === "day") return Promise.resolve({ groups: [{ key: "2026-12-14", calls: 1, cost_usd: 0.0123 }] });
    return Promise.resolve({ total: summaryTotal });
  });
  api.getUsageCalls.mockImplementation(({ provider } = {}) =>
    Promise.resolve(provider ? calls.filter(call => call.provider === provider) : calls),
  );
});

describe("UsageView", () => {
  it("shows totals, daily costs, breakdowns, and unpriced/estimated labels", async () => {
    render(<UsageView />);

    expect((await screen.findAllByText("$0.01")).length).toBeGreaterThan(0);
    expect(screen.getByText("1 unpriced call")).toBeInTheDocument();
    expect(screen.getByText("1 call estimated")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Daily cost chart" })).toBeInTheDocument();
    expect(screen.getByText("openai/model-a")).toBeInTheDocument();
    expect(screen.getAllByText("chat").length).toBeGreaterThan(0);
    expect(await screen.findByText("Unpriced")).toBeInTheDocument();
    expect(screen.getByText("Estimated tokens")).toBeInTheDocument();
  });

  it("filters recent calls by provider and status and changes the time range", async () => {
    render(<UsageView />);
    const callsSection = screen.getByRole("heading", { name: "Recent calls" }).closest("section");
    await within(callsSection).findByText(/model-a/);

    fireEvent.change(screen.getByLabelText("Filter calls by provider"), {
      target: { value: "unknown-provider" },
    });
    await waitFor(() => expect(api.getUsageCalls).toHaveBeenLastCalledWith(
      expect.objectContaining({ provider: "unknown-provider" }),
    ));
    expect(await within(callsSection).findByText(/model-b/)).toBeInTheDocument();
    expect(within(callsSection).queryByText(/model-a/)).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Filter calls by status"), {
      target: { value: "ok" },
    });
    expect(within(callsSection).getByText("No calls match these filters.")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Time range"), {
      target: { value: "30d" },
    });
    await waitFor(() => expect(api.getUsageSummary).toHaveBeenCalledWith(
      expect.objectContaining({ groupBy: "day", since: expect.any(String) }),
    ));
  });
});
