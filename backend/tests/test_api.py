from models import RepoSummary


def test_get_repos_returns_empty_list(api_client):
    response = api_client.get("/repos")

    assert response.status_code == 200
    assert response.json()["repos"] == []


def test_sync_repos_uses_github_client_and_persists_result(api_client, monkeypatch):
    import main

    async def list_repos():
        return [
            RepoSummary(
                id=1,
                full_name="owner/repo",
                owner="owner",
                name="repo",
                html_url="https://github.com/owner/repo",
            ),
        ]

    monkeypatch.setattr(main.github, "list_user_repos", list_repos)
    response = api_client.post("/repos/sync")

    assert response.status_code == 200
    assert [repo["full_name"] for repo in response.json()["repos"]] == ["owner/repo"]


def test_sync_repos_returns_400_when_token_is_missing(api_client, monkeypatch):
    import main

    monkeypatch.delitem(main.github.headers, "Authorization", raising=False)
    response = api_client.post("/repos/sync")

    assert response.status_code == 400
    assert "GITHUB_TOKEN is not set" in response.json()["detail"]


def test_load_repo_reports_partial_indexing_when_files_fail(api_client, monkeypatch):
    import github_client
    import main
    from github_client import TreeResult
    from models import FileFetchFailure, RepoMeta, TreeNode

    async def fake_get_tree(owner, repo, ref=None):
        return TreeResult(
            nodes=[
                TreeNode(path="ok.py", type="blob"),
                TreeNode(path="bad.py", type="blob"),
            ]
        )

    async def fake_get_files(
        owner, repo, tree, max_files=300, retry_failed=None, ref=None
    ):
        class FakeResult(dict):
            def __init__(self):
                super().__init__({"ok.py": "print('ok')"})
                self.summary = github_client.IndexingSummary(
                    complete=False,
                    fetched=1,
                    skipped=0,
                    failed=1,
                    failed_files=[
                        FileFetchFailure(
                            path="bad.py",
                            reason="GitHub returned HTTP 500",
                            category="http",
                        )
                    ],
                )

        return FakeResult()

    async def fake_get_repo_meta(owner, repo):
        return RepoMeta(full_name="owner/repo")

    monkeypatch.setattr(main.github, "get_tree", fake_get_tree)
    monkeypatch.setattr(main.github, "get_files", fake_get_files)
    monkeypatch.setattr(main.github, "get_repo_meta", fake_get_repo_meta)

    response = api_client.post(
        "/repo/load", json={"url": "https://github.com/owner/repo"}
    )

    assert response.status_code == 200
    data = response.json()
    assert data["complete"] is False
    assert data["partial"] is True
    assert data["indexing"]["failed"] == 1
    assert data["failed_files"][0]["path"] == "bad.py"


def test_load_repo_returns_entries_after_index_200(api_client, monkeypatch):
    import main
    from github_client import FileIndexResult, IndexingSummary, TreeResult
    from models import RepoMeta, TreeNode

    nodes = [TreeNode(path=f"src/file-{index}.py", type="blob") for index in range(201)]

    async def fake_get_tree(owner, repo, ref=None):
        return TreeResult(nodes=nodes, truncated=True)

    async def fake_get_files(
        owner, repo, tree, max_files=300, retry_failed=None, ref=None
    ):
        return FileIndexResult(
            {"src/file-200.py": "print('ok')"},
            IndexingSummary(complete=True),
        )

    async def fake_get_repo_meta(owner, repo):
        return RepoMeta(full_name="owner/repo")

    monkeypatch.setattr(main.github, "get_tree", fake_get_tree)
    monkeypatch.setattr(main.github, "get_files", fake_get_files)
    monkeypatch.setattr(main.github, "get_repo_meta", fake_get_repo_meta)

    response = api_client.post(
        "/repo/load",
        json={"url": "https://github.com/owner/repo", "session_id": "large-repo"},
    )

    assert response.status_code == 200
    loaded = response.json()
    assert len(loaded["tree"]) == 201
    assert loaded["tree"][200]["path"] == "src/file-200.py"
    assert loaded["truncated"] is True

    tree_response = api_client.get("/repo/tree/large-repo")
    assert tree_response.status_code == 200
    assert len(tree_response.json()["tree"]) == 201
    assert tree_response.json()["truncated"] is True


def test_retry_merge_preserves_history_and_whole_repo_summary(api_client, monkeypatch):
    import main
    from github_client import FileIndexResult, IndexingSummary, TreeResult
    from models import FileFetchFailure, RepoMeta, TreeNode

    session_id = "retry-summary"
    main.sessions[session_id] = {
        "files": {"ok.py": "print('ok')"},
        "history": [{"role": "user", "content": "previous question"}],
        "sent_chunks": [{"path": "ok.py"}],
        "sent_chunk_keys": {("ok.py", 1, 2)},
        "indexing_summary": IndexingSummary(
            complete=False,
            fetched=1,
            failed=1,
            failed_files=[
                FileFetchFailure(
                    path="bad.py",
                    reason="GitHub returned HTTP 500",
                    category="http",
                )
            ],
            skipped=1,
            skipped_files=["large.bin"],
        ),
    }

    async def fake_get_tree(owner, repo, ref=None):
        return TreeResult(
            nodes=[
                TreeNode(path="ok.py", type="blob"),
                TreeNode(path="bad.py", type="blob"),
                TreeNode(path="large.bin", type="blob"),
            ]
        )

    async def fake_get_files(
        owner, repo, tree, max_files=300, retry_failed=None, ref=None
    ):
        assert retry_failed == ["bad.py"]
        assert ref == "main"
        return FileIndexResult(
            {"bad.py": "print('fixed')"},
            IndexingSummary(
                complete=True,
                fetched=1,
                failed=0,
                failed_files=[],
                skipped=0,
                skipped_files=[],
            ),
        )

    async def fake_get_repo_meta(owner, repo):
        return RepoMeta(full_name="owner/repo")

    monkeypatch.setattr(main.github, "get_tree", fake_get_tree)
    monkeypatch.setattr(main.github, "get_files", fake_get_files)
    monkeypatch.setattr(main.github, "get_repo_meta", fake_get_repo_meta)

    response = api_client.post(
        "/repo/load",
        json={
            "url": "https://github.com/owner/repo",
            "session_id": session_id,
            "retry_failed": ["bad.py"],
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["complete"] is False
    assert data["indexing"]["fetched"] == 2
    assert data["indexing"]["failed"] == 0
    assert data["indexing"]["skipped_files"] == ["large.bin"]

    session = main.sessions[session_id]
    assert session["history"] == [{"role": "user", "content": "previous question"}]
    assert session["sent_chunks"] == [{"path": "ok.py"}]
    assert session["sent_chunk_keys"] == {("ok.py", 1, 2)}


def test_load_repo_uses_ref_from_tree_url_and_returns_commit_sha(
    api_client, monkeypatch
):
    import main
    from github_client import FileIndexResult, IndexingSummary, TreeResult
    from models import RepoMeta, TreeNode

    requested = {}

    async def fake_get_tree(owner, repo, ref=None):
        requested["tree_ref"] = ref
        return TreeResult(
            nodes=[TreeNode(path="README.md", type="blob")], commit_sha="abc123456789"
        )

    async def fake_get_files(
        owner, repo, tree, max_files=300, retry_failed=None, ref=None
    ):
        requested["files_ref"] = ref
        return FileIndexResult({"README.md": "branch content"}, IndexingSummary())

    async def fake_get_repo_meta(owner, repo):
        return RepoMeta(full_name="owner/repo", default_branch="main")

    monkeypatch.setattr(main.github, "get_tree", fake_get_tree)
    monkeypatch.setattr(main.github, "get_files", fake_get_files)
    monkeypatch.setattr(main.github, "get_repo_meta", fake_get_repo_meta)

    response = api_client.post(
        "/repo/load",
        json={
            "url": "https://github.com/owner/repo/tree/feature-x",
            "session_id": "feature-session",
        },
    )

    assert response.status_code == 200
    assert requested == {"tree_ref": "feature-x", "files_ref": "feature-x"}
    assert response.json()["ref"] == "feature-x"
    assert response.json()["commit_sha"] == "abc123456789"
    assert main.sessions["feature-session"]["ref"] == "feature-x"


def test_load_repo_returns_404_for_unknown_ref(api_client, monkeypatch):
    import main
    from github_client import GitHubRefNotFound
    from models import RepoMeta

    async def fake_get_repo_meta(owner, repo):
        return RepoMeta(full_name="owner/repo", default_branch="main")

    async def fake_get_tree(owner, repo, ref=None):
        raise GitHubRefNotFound(f"GitHub ref '{ref}' was not found")

    monkeypatch.setattr(main.github, "get_repo_meta", fake_get_repo_meta)
    monkeypatch.setattr(main.github, "get_tree", fake_get_tree)

    response = api_client.post(
        "/repo/load",
        json={"url": "https://github.com/owner/repo", "ref": "no-such-ref"},
    )

    assert response.status_code == 404
    assert "no-such-ref" in response.json()["detail"]


def test_chat_returns_404_for_unknown_session(api_client):
    response = api_client.post(
        "/chat",
        json={"session_id": "missing", "prompt": "hello"},
    )

    assert response.status_code == 404
