import { useEffect, useMemo, useState } from "react";
import { getUsageCalls, getUsageSummary } from "../api/client";

const RANGES = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "all", label: "All time" },
];

const STATUSES = ["all", "ok", "error", "cancelled"];

function getSince(range) {
  if (range === "all") return undefined;
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - (range === "7d" ? 7 : 30));
  return date.toISOString().slice(0, 10);
}

function formatCost(cost) {
  if (cost < 0.01) return `$${cost.toFixed(4)}`;
  return `$${cost.toFixed(2)}`;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function formatDuration(value) {
  return value == null ? "—" : `${Math.round(value)} ms`;
}

function StatCard({ label, value, note }) {
  return (
    <article className="usage-stat-card">
      <div className="usage-stat-label">{label}</div>
      <div className="usage-stat-value">{value}</div>
      {note && <div className="usage-stat-note">{note}</div>}
    </article>
  );
}

function Breakdown({ title, groups }) {
  return (
    <section className="usage-section">
      <h2>{title}</h2>
      {groups.length === 0 ? (
        <p className="usage-empty">No calls in this range.</p>
      ) : (
        <ul className="usage-breakdown">
          {groups.map(group => (
            <li key={group.key || "unknown"}>
              <span className="usage-breakdown-key">{group.key || "Unknown"}</span>
              <span className="usage-breakdown-detail">
                {formatCost(group.cost_usd)} · {formatNumber(group.calls)} calls
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function UsageView() {
  const [range, setRange] = useState("7d");
  const [summaries, setSummaries] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [summaryError, setSummaryError] = useState(null);
  const [calls, setCalls] = useState([]);
  const [callsLoading, setCallsLoading] = useState(true);
  const [callsError, setCallsError] = useState(null);
  const [provider, setProvider] = useState("");
  const [status, setStatus] = useState("all");
  const since = useMemo(() => getSince(range), [range]);

  useEffect(() => {
    let active = true;
    Promise.all([
      getUsageSummary({ since }),
      getUsageSummary({ groupBy: "provider", since }),
      getUsageSummary({ groupBy: "model", since }),
      getUsageSummary({ groupBy: "feature", since }),
      getUsageSummary({ groupBy: "day", since }),
    ]).then(([total, providers, models, features, days]) => {
      if (active) setSummaries({ total: total.total, providers: providers.groups, models: models.groups, features: features.groups, days: days.groups });
    }).catch(error => {
      if (active) setSummaryError(error.message);
    }).finally(() => {
      if (active) setSummaryLoading(false);
    });

    return () => {
      active = false;
    };
  }, [since]);

  useEffect(() => {
    let active = true;
    getUsageCalls({ since, provider: provider || undefined, limit: 100 })
      .then(data => {
        if (active) setCalls(data);
      })
      .catch(error => {
        if (active) setCallsError(error.message);
      })
      .finally(() => {
        if (active) setCallsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [since, provider]);

  const filteredCalls = status === "all"
    ? calls
    : calls.filter(call => call.status === status);
  const maxDailyCost = Math.max(...(summaries?.days || []).map(day => day.cost_usd), 0);
  const dailyGroups = [...(summaries?.days || [])].sort((a, b) => a.key.localeCompare(b.key));
  const providerGroups = summaries?.providers || [];
  const total = summaries?.total;
  const cachedTokens = (total?.cache_read_tokens || 0) + (total?.cache_write_tokens || 0);
  const errorRate = total?.calls ? `${((total.errors / total.calls) * 100).toFixed(1)}%` : "—";

  const handleRangeChange = event => {
    setSummaryLoading(true);
    setSummaryError(null);
    setSummaries(null);
    setCallsLoading(true);
    setCallsError(null);
    setRange(event.target.value);
  };

  const handleProviderChange = event => {
    setCallsLoading(true);
    setCallsError(null);
    setProvider(event.target.value);
  };

  return (
    <main className="usage-view">
      <header className="usage-header">
        <div>
          <h1>Usage &amp; cost</h1>
          <p>LLM activity across all repositories and sessions.</p>
        </div>
        <label className="usage-range">
          Time range
          <select aria-label="Time range" value={range} onChange={handleRangeChange}>
            {RANGES.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
      </header>

      {summaryError && <div className="usage-error" role="alert">{summaryError}</div>}
      {summaryLoading ? (
        <p className="usage-state">Loading usage summary…</p>
      ) : summaryError ? null : (
        <>
          <section className="usage-stats" aria-label="Usage totals">
            <StatCard
              label="Cost"
              value={formatCost(total.cost_usd)}
              note={total.unpriced_calls
                ? `${formatNumber(total.unpriced_calls)} unpriced ${total.unpriced_calls === 1 ? "call" : "calls"}`
                : "Known model prices"}
            />
            <StatCard label="Calls" value={formatNumber(total.calls)} />
            <StatCard label="Error rate" value={errorRate} note={`${formatNumber(total.errors)} errors`} />
            <StatCard
              label="Input tokens"
              value={`${total.estimated_calls ? "~" : ""}${formatNumber(total.input_tokens)}`}
              note={total.estimated_calls
                ? `${formatNumber(total.estimated_calls)} ${total.estimated_calls === 1 ? "call" : "calls"} estimated`
                : "Uncached input"}
            />
            <StatCard label="Output tokens" value={formatNumber(total.output_tokens)} />
            <StatCard label="Cached tokens" value={formatNumber(cachedTokens)} note="Read + write" />
          </section>

          <div className="usage-overview-grid">
            <section className="usage-section usage-chart-section">
              <h2>Daily cost</h2>
              {dailyGroups.length === 0 ? (
                <p className="usage-empty">No calls in this range.</p>
              ) : (
                <div className="usage-chart" role="img" aria-label="Daily cost chart">
                  {dailyGroups.map(day => {
                    const height = maxDailyCost > 0 ? Math.max((day.cost_usd / maxDailyCost) * 100, 2) : 2;
                    return (
                      <div className="usage-chart-column" key={day.key} title={`${day.key}: ${formatCost(day.cost_usd)}`}>
                        <span className="usage-chart-value">{formatCost(day.cost_usd)}</span>
                        <div className="usage-chart-track">
                          <div className="usage-chart-bar" style={{ height: `${height}%` }} />
                        </div>
                        <span className="usage-chart-date">{day.key.slice(5)}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
            <Breakdown title="By provider" groups={providerGroups} />
            <Breakdown title="By model" groups={summaries.models || []} />
            <Breakdown title="By feature" groups={summaries.features || []} />
          </div>
        </>
      )}

      <section className="usage-section usage-calls-section">
        <div className="usage-calls-heading">
          <div>
            <h2>Recent calls</h2>
            <p>Showing up to 100 calls for this range.</p>
          </div>
          <div className="usage-filters">
            <label>
              Provider
              <select aria-label="Filter calls by provider" value={provider} onChange={handleProviderChange}>
                <option value="">All providers</option>
                {providerGroups.map(group => (
                  <option key={group.key} value={group.key}>{group.key}</option>
                ))}
              </select>
            </label>
            <label>
              Status
              <select aria-label="Filter calls by status" value={status} onChange={event => setStatus(event.target.value)}>
                {STATUSES.map(value => (
                  <option key={value} value={value}>{value === "all" ? "All statuses" : value}</option>
                ))}
              </select>
            </label>
          </div>
        </div>
        {callsError && <div className="usage-error" role="alert">{callsError}</div>}
        {callsLoading ? (
          <p className="usage-state">Loading recent calls…</p>
        ) : callsError ? null : filteredCalls.length === 0 ? (
          <p className="usage-empty">No calls match these filters.</p>
        ) : (
          <div className="usage-table-wrap">
            <table className="usage-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Provider / model</th>
                  <th>Feature</th>
                  <th>Status</th>
                  <th>Tokens in / out</th>
                  <th>Cost</th>
                  <th>Latency</th>
                  <th>TTFT</th>
                </tr>
              </thead>
              <tbody>
                {filteredCalls.map(call => (
                  <tr key={call.id}>
                    <td className="usage-mono">{new Date(call.started_at).toLocaleString()}</td>
                    <td>{call.provider} / {call.model}</td>
                    <td>{call.feature}</td>
                    <td><span className={`usage-status ${call.status}`}>{call.status}</span></td>
                    <td className="usage-mono">{call.estimated ? "~" : ""}{formatNumber(call.input_tokens)} / {formatNumber(call.output_tokens)}</td>
                    <td className="usage-mono">
                      {call.cost_usd == null ? "Unpriced" : formatCost(call.cost_usd)}
                      {call.estimated && <span className="usage-call-note">Estimated tokens</span>}
                    </td>
                    <td className="usage-mono">{formatDuration(call.latency_ms)}</td>
                    <td className="usage-mono">{formatDuration(call.ttft_ms)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
