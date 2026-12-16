const BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export async function loadRepo(url, sessionId, retryFailed = [], ref) {
  const payload = { url, session_id: sessionId, max_files: 300 };
  if (retryFailed.length) {
    payload.retry_failed = retryFailed;
  }
  if (ref) payload.ref = ref;

  const res = await fetch(`${BASE}/repo/load`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return jsonOrThrow(res, "Failed to load repo");
}

async function jsonOrThrow(res, fallback) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || fallback);
  }
  return res.json();
}

export async function listRepos() {
  return jsonOrThrow(await fetch(`${BASE}/repos`), "Failed to list repos");
}

export async function syncRepos() {
  return jsonOrThrow(await fetch(`${BASE}/repos/sync`, { method: "POST" }), "Failed to sync repos");
}

export async function getTree(sessionId) {
  const res = await fetch(`${BASE}/repo/tree/${sessionId}`);
  return jsonOrThrow(res, "Failed to fetch tree");
}

export async function getSessionUsage(sessionId) {
  const params = new URLSearchParams({ session_id: sessionId });
  const data = await jsonOrThrow(await fetch(`${BASE}/usage/summary?${params}`), "Failed to fetch usage");
  return data.total;
}

export async function getUsageSummary({ groupBy, since } = {}) {
  const params = new URLSearchParams();
  if (groupBy) params.set("group_by", groupBy);
  if (since) params.set("since", since);
  const query = params.toString();
  return jsonOrThrow(
    await fetch(`${BASE}/usage/summary${query ? `?${query}` : ""}`),
    "Failed to fetch usage summary",
  );
}

export async function getUsageCalls({ limit = 100, since, provider } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (since) params.set("since", since);
  if (provider) params.set("provider", provider);
  const data = await jsonOrThrow(
    await fetch(`${BASE}/usage/calls?${params}`),
    "Failed to fetch recent usage calls",
  );
  return data.calls;
}

/**
 * Stream a chat response. Calls onToken for each streamed chunk.
 * Returns the full response string.
 */
export async function streamChat(sessionId, prompt, contextFiles, onToken, signal) {
  const res = await fetch(`${BASE}/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      session_id: sessionId,
      prompt,
      context_files: contextFiles,
    }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json();
    throw new Error(err.detail || "Chat request failed");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value, { stream: true });
    full += chunk;
    onToken(chunk);
  }

  return full;
}

export async function clearSession(sessionId) {
  await fetch(`${BASE}/session/${sessionId}`, { method: "DELETE" });
}