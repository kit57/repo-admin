import { useState } from "react";
import FileTree from "./components/FileTree";
import ChatPanel from "./components/ChatPanel";
import InfoPanel from "./components/InfoPanel";
import RepoList from "./components/RepoList";
import UsageView from "./components/UsageView";
import { useSession } from "./hooks/useSession";

export default function App() {
  const {
    repo, messages, loading, error, usage,
    contextFiles, addContextFile, removeContextFile,
    load, chat, cancelChat,
  } = useSession();

  const [repoUrl, setRepoUrl] = useState("");
  const [repoRef, setRepoRef] = useState("");
  const [activeFile, setActiveFile] = useState(null);
  const [view, setView] = useState("repos"); // "repos" | "chat" | "usage"
  const [openingUrl, setOpeningUrl] = useState(null);
  const [failedOpenUrl, setFailedOpenUrl] = useState(null);

  const openRepo = async (url, retryFailed = []) => {
    setOpeningUrl(url);
    setFailedOpenUrl(null);
    setRepoUrl(url);
    try {
      const loadedRepo = await load(url, retryFailed, repoRef.trim() || undefined);
      if (loadedRepo) {
        if (repo?.meta.full_name?.toLowerCase() !== loadedRepo.meta.full_name.toLowerCase()) {
          setActiveFile(null);
        }
        setView("chat");
      } else {
        setFailedOpenUrl(url);
      }
    } finally {
      setOpeningUrl(null);
    }
  };

  const retryFailedFiles = () => {
    if (!repoUrl || !repo?.indexing?.failed_files?.length) return;
    openRepo(repoUrl, repo.indexing.failed_files.map(file => file.path));
  };

  const handleLoad = (e) => {
    e.preventDefault();
    if (repoUrl.trim()) openRepo(repoUrl.trim());
  };

  const handleFileSelect = (path) => {
    setActiveFile(path);
    addContextFile(path);
  };

  const isStreaming = messages.some(m => m.streaming);

  return (
    <>
      {/* Top bar */}
      <div className="topbar">
        <div className="logo">Repo<span>AI</span></div>
        <nav className="view-tabs">
          <button className={view === "repos" ? "active" : ""} onClick={() => setView("repos")}>Repos</button>
          <button className={view === "chat" ? "active" : ""} onClick={() => setView("chat")}>Chat</button>
          <button className={view === "usage" ? "active" : ""} onClick={() => setView("usage")}>Usage</button>
        </nav>
        {view !== "usage" && <form onSubmit={handleLoad} style={{ display: "flex", gap: 8, flex: 1, maxWidth: 760 }}>
          <div className="repo-input-wrap" style={{ flex: 1 }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
              <path d="M9 18c-4.51 2-5-2-7-2" />
            </svg>
            <input
              type="text"
              placeholder="https://github.com/owner/repository"
              value={repoUrl}
              onChange={e => setRepoUrl(e.target.value)}
            />
          </div>
          <input
            className="repo-ref-input"
            type="text"
            aria-label="Branch, tag, or commit"
            placeholder="Branch / tag / SHA"
            value={repoRef}
            onChange={e => setRepoRef(e.target.value)}
          />
          <button className="load-btn" type="submit" disabled={loading}>
            {loading ? "Loading…" : "Load"}
          </button>
        </form>}

        {view !== "usage" && <div className="status-badge">
          {loading ? (
            <span>Opening repository…</span>
          ) : error ? (
            <span style={{ color: "#f87171", fontSize: 11 }}>⚠ {error}</span>
          ) : repo ? (
            <>
              <div className="dot" />
              {repo.partial ? "partial index" : "indexed"} · {repo.file_count?.toLocaleString()} files
              <span className="loaded-ref" title={repo.commit_sha || undefined}>
                {repo.ref || "default"} · {repo.commit_sha ? repo.commit_sha.slice(0, 7) : "SHA unavailable"}
              </span>
              {repo.truncated && (
                <span style={{ color: "#fbbf24", marginLeft: 8 }}>
                  GitHub returned a truncated file tree
                </span>
              )}
              {repo.partial && repo.indexing?.failed_files?.length > 0 && (
                <button type="button" onClick={retryFailedFiles} style={{ marginLeft: 8 }} className="load-btn small">
                  Retry failed
                </button>
              )}
            </>
          ) : (
            <span style={{ color: "var(--text3)", fontSize: 11 }}>no repo loaded</span>
          )}
        </div>}
      </div>

      {/* Main layout */}
      {view === "usage" ? (
        <UsageView />
      ) : view === "repos" ? (
        <RepoList
          onOpen={openRepo}
          openingUrl={openingUrl}
          openError={failedOpenUrl ? error : null}
          onRetryOpen={() => failedOpenUrl && openRepo(failedOpenUrl)}
        />
      ) : (
        <div className="main">
          <FileTree
            tree={repo?.tree || []}
            onSelect={handleFileSelect}
            activeFile={activeFile}
          />
          <ChatPanel
            messages={messages}
            onSend={chat}
            onCancel={cancelChat}
            contextFiles={contextFiles}
            onRemoveContext={removeContextFile}
            disabled={!repo || isStreaming}
          />
          <InfoPanel
            repo={repo}
            messages={messages}
            contextFiles={contextFiles}
            usage={usage}
          />
        </div>
      )}
    </>
  );
}
