import uuid

from pydantic import BaseModel, Field, field_validator


class FileFetchFailure(BaseModel):
    path: str
    reason: str
    category: str = "unknown"


class IndexingSummary(BaseModel):
    complete: bool = True
    fetched: int = 0
    skipped: int = 0
    failed: int = 0
    failed_files: list[FileFetchFailure] = Field(default_factory=list)
    skipped_files: list[str] = Field(default_factory=list)
    excluded: int = 0
    excluded_files: list[str] = Field(default_factory=list)


class LoadRepoRequest(BaseModel):
    url: str
    ref: str | None = None
    session_id: str = ""
    max_files: int = 300
    retry_failed: list[str] = Field(default_factory=list)

    @field_validator("session_id", mode="before")
    @classmethod
    def set_session_id(cls, v):
        return v or str(uuid.uuid4())

    @field_validator("url")
    @classmethod
    def validate_url(cls, v):
        if "github.com" not in v:
            raise ValueError("Only GitHub URLs are supported")
        return v.strip().rstrip("/")


class ChatRequest(BaseModel):
    session_id: str
    prompt: str
    context_files: list[str] = []  # filenames to prioritize in context
    provider: str | None = None  # overrides LLM_PROVIDER for this request
    model: str | None = None  # overrides the provider's default model


class TreeNode(BaseModel):
    path: str
    type: str  # "blob" | "tree"
    size: int | None = None


class RepoMeta(BaseModel):
    full_name: str
    description: str | None = None
    stars: int = 0
    forks: int = 0
    open_issues: int = 0
    default_branch: str = "main"
    language: str | None = None
    languages: dict[str, int] = {}
    last_push: str | None = None


class LoadRepoResponse(BaseModel):
    session_id: str
    file_count: int
    ref: str | None = None
    commit_sha: str | None = None
    complete: bool = True
    partial: bool = False
    tree: list[TreeNode]
    meta: RepoMeta
    provider: str
    model: str
    indexing: IndexingSummary = Field(default_factory=IndexingSummary)
    failed_files: list[FileFetchFailure] = Field(default_factory=list)
    skipped_files: list[str] = Field(default_factory=list)
    truncated: bool = False


class ProviderInfo(BaseModel):
    name: str
    default_model: str
    configured: bool


class ProvidersResponse(BaseModel):
    default_provider: str
    default_model: str
    fallback_providers: list[str]
    providers: list[ProviderInfo]


class TreeResponse(BaseModel):
    tree: list[TreeNode]
    repo: str
    owner: str
    truncated: bool = False


class RepoSummary(BaseModel):
    id: int
    full_name: str
    owner: str
    name: str
    description: str | None = None
    html_url: str
    private: bool = False
    fork: bool = False
    archived: bool = False
    language: str | None = None
    stars: int = 0
    forks: int = 0
    open_issues: int = 0
    default_branch: str | None = None
    pushed_at: str | None = None
    updated_at: str | None = None
    synced_at: str | None = None


class RepoListResponse(BaseModel):
    repos: list[RepoSummary]
    synced_at: str | None = None


class LLMCall(BaseModel):
    id: str
    request_id: str
    started_at: str
    provider: str
    model: str
    feature: str
    session_id: str | None = None
    attempt: int
    status: str  # "ok" | "error" | "cancelled"
    error: str | None = None
    input_tokens: int
    output_tokens: int
    cache_read_tokens: int
    cache_write_tokens: int
    estimated: bool
    cost_usd: float | None = None  # None when the model has no known price
    latency_ms: float
    ttft_ms: float | None = None


class LLMCallsResponse(BaseModel):
    calls: list[LLMCall]


class UsageStats(BaseModel):
    calls: int
    errors: int
    input_tokens: int
    output_tokens: int
    cache_read_tokens: int
    cache_write_tokens: int
    cost_usd: float  # sum over priced calls
    unpriced_calls: (
        int  # calls whose model has no known price (not included in cost_usd)
    )
    estimated_calls: int
    avg_latency_ms: float | None = None
    avg_ttft_ms: float | None = None


class UsageGroup(UsageStats):
    key: str | None = None


class UsageSummaryResponse(BaseModel):
    group_by: str | None = None
    total: UsageStats
    groups: list[UsageGroup]
