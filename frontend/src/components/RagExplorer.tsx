"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChildDoc, ParentDoc, RagResult } from "../lib/types";

interface ApiResponse extends RagResult {
  backendUrl?: string;
  error?: string;
}

export default function RagExplorer() {
  const [markdown, setMarkdown] = useState("");
  const [chunkSize, setChunkSize] = useState(120);
  const [chunkOverlap, setChunkOverlap] = useState(25);
  const [topK, setTopK] = useState(2);
  const [query, setQuery] = useState("");
  const [backendUrl, setBackendUrl] = useState("http://127.0.0.1:8000");

  const [showSettings, setShowSettings] = useState(false);
  const [showDocumentEditor, setShowDocumentEditor] = useState(true);
  const [activeTab, setActiveTab] = useState<"flow" | "sections" | "snippets">(
    "flow"
  );
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeParentId, setActiveParentId] = useState<string | null>(null);

  const runPipeline = useCallback(
    async (overrideMarkdown?: string, overrideQuery?: string) => {
      setLoading(true);
      setError(null);

      try {
        const res = await fetch("/api/rag", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            markdown: overrideMarkdown ?? markdown,
            chunkSize,
            chunkOverlap,
            topK,
            query: overrideQuery ?? query,
            backendUrl: backendUrl.trim() || undefined,
          }),
        });

        const json = (await res.json()) as ApiResponse;
        if (!res.ok || json.error) {
          throw new Error(json.error || `Request failed (${res.status})`);
        }
        setData(json);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unable to reach backend");
      } finally {
        setLoading(false);
      }
    },
    [markdown, chunkSize, chunkOverlap, topK, query, backendUrl]
  );

  const loadDefaultFromBackend = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/rag?backendUrl=${encodeURIComponent(backendUrl.trim())}`
      );
      const json = (await res.json()) as { markdown?: string; error?: string };
      if (!res.ok || json.error) {
        throw new Error(json.error || "Failed to load default document");
      }
      const doc = json.markdown ?? "";
      setMarkdown(doc);
      await runPipeline(doc, "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Backend unavailable");
      setLoading(false);
    }
  }, [backendUrl, runPipeline]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const res = await fetch("/api/rag");
        const json = (await res.json()) as {
          markdown?: string;
          error?: string;
        };
        if (cancelled) return;
        if (!res.ok || json.error) {
          setError(
            json.error ||
              "Could not connect to the FastAPI backend on port 8000."
          );
          return;
        }
        const doc = json.markdown ?? "";
        setMarkdown(doc);

        const retrieveRes = await fetch("/api/rag", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            markdown: doc,
            chunkSize: 120,
            chunkOverlap: 25,
            topK: 2,
            query: "",
          }),
        });
        const retrieveJson = (await retrieveRes.json()) as ApiResponse;
        if (cancelled) return;
        if (!retrieveRes.ok || retrieveJson.error) {
          setError(retrieveJson.error || "Failed to query FastAPI backend");
          return;
        }
        setData(retrieveJson);
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not connect to the FastAPI backend."
          );
        }
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  const parentIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    (data?.parentsList ?? []).forEach((p, idx) => map.set(p.parent_id, idx + 1));
    return map;
  }, [data?.parentsList]);

  const matchedScoreMap = useMemo(() => {
    const map = new Map<string, number | undefined>();
    (data?.matchedChildren ?? []).forEach((c) => map.set(c.child_id, c.score));
    return map;
  }, [data?.matchedChildren]);

  const selectedParentIds = useMemo(
    () => new Set((data?.contextsForLlm ?? []).map((p) => p.parent_id)),
    [data?.contextsForLlm]
  );

  const isConnected = Boolean(data && !error);

  const handleCopy = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 selection:bg-indigo-500/30">
      {/* Top Navigation */}
      <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#0B0F17]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-sm font-bold text-white shadow-lg shadow-indigo-500/20">
              S2B
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-base font-semibold tracking-tight text-white">
                  Small-to-Big RAG Studio
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ring-1 ${
                    isConnected
                      ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/25"
                      : "bg-amber-500/10 text-amber-300 ring-amber-500/25"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      isConnected ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
                    }`}
                  />
                  {isConnected ? "Backend Live · :8000" : "Waiting for Backend"}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Search precise snippets, deliver complete sections to your AI.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowDocumentEditor((v) => !v)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
            >
              {showDocumentEditor ? "Hide Source" : "Edit Source"}
            </button>
            <button
              type="button"
              onClick={() => setShowSettings((v) => !v)}
              className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
            >
              {showSettings ? "Close Tuning" : "Tuning & Server"}
            </button>
          </div>
        </div>

        {/* Collapsible Tuning & Server Drawer */}
        {showSettings && (
          <div className="border-t border-white/[0.08] bg-slate-900/70 px-6 py-4">
            <div className="mx-auto grid max-w-7xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Snippet Size</span>
                  <span className="font-mono text-indigo-300">{chunkSize} chars</span>
                </div>
                <input
                  type="range"
                  min={40}
                  max={500}
                  step={10}
                  value={chunkSize}
                  onChange={(e) => setChunkSize(Number(e.target.value))}
                  className="mt-2 w-full accent-indigo-500"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Smaller snippets match specific facts more accurately.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Overlap</span>
                  <span className="font-mono text-indigo-300">
                    {chunkOverlap} chars
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={120}
                  step={5}
                  value={chunkOverlap}
                  onChange={(e) => setChunkOverlap(Number(e.target.value))}
                  className="mt-2 w-full accent-indigo-500"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  Keeps sentences connected across snippet boundaries.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200">Top Matches</span>
                  <span className="font-mono text-indigo-300">{topK} hits</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={8}
                  step={1}
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="mt-2 w-full accent-indigo-500"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  How many child snippets to retrieve before deduplication.
                </p>
              </div>

              <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                <label className="block text-xs font-medium text-slate-200">
                  FastAPI Backend URL
                </label>
                <div className="mt-2 flex gap-2">
                  <input
                    type="url"
                    value={backendUrl}
                    onChange={(e) => setBackendUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8000"
                    className="w-full rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-100 focus:border-indigo-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void loadDefaultFromBackend()}
                    className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Connect
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        {/* Search & Ask Bar */}
        <section className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.04] to-white/[0.015] p-5 shadow-xl shadow-black/20">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runPipeline();
                }}
                placeholder="Ask a question about your document (e.g. 'How often do admin passwords expire?')"
                className="w-full rounded-xl border border-white/10 bg-slate-950/80 px-4 py-3 text-sm text-white placeholder-slate-500 transition focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            <button
              type="button"
              disabled={loading}
              onClick={() => void runPipeline()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-medium text-white shadow-lg shadow-indigo-600/25 transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {loading ? "Searching..." : "Search & Retrieve"}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Try:</span>
            <QuickChip
              label="Password rotation policy"
              onClick={() => {
                const q = "renouvellement mot de passe administrateur";
                setQuery(q);
                void runPipeline(undefined, q);
              }}
            />
            <QuickChip
              label="VPN & FIDO2 MFA"
              onClick={() => {
                const q = "authentification multifacteur FIDO2 VPN";
                setQuery(q);
                void runPipeline(undefined, q);
              }}
            />
            <QuickChip
              label="Default top-2 preview"
              onClick={() => {
                setQuery("");
                void runPipeline(undefined, "");
              }}
            />
          </div>
        </section>

        {/* Disconnected Onboarding Card */}
        {error && (
          <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-sm font-semibold text-amber-200">
                  Backend server is not reachable yet
                </h2>
                <p className="mt-1 text-xs text-amber-200/75">{error}</p>
                <p className="mt-2 font-mono text-xs text-slate-300">
                  cd backend &amp;&amp; venv\Scripts\activate.bat &amp;&amp;
                  uvicorn main:app --reload --port 8000
                </p>
              </div>
              <button
                type="button"
                onClick={() => void loadDefaultFromBackend()}
                className="shrink-0 rounded-xl border border-amber-400/30 bg-amber-500/15 px-4 py-2 text-xs font-medium text-amber-200 transition hover:bg-amber-500/25"
              >
                Retry Connection
              </button>
            </div>
          </section>
        )}

        {/* Main Workspace Grid */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Source Document Editor */}
          {showDocumentEditor && (
            <section className="flex flex-col rounded-2xl border border-white/[0.08] bg-white/[0.02] lg:col-span-4">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Source Document
                  </h2>
                  <p className="text-[11px] text-slate-400">
                    Markdown headers (<code>#</code>, <code>##</code>) define
                    parent sections
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadDefaultFromBackend()}
                  className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
                >
                  Reset
                </button>
              </div>
              <div className="flex flex-1 flex-col p-4">
                <textarea
                  value={markdown}
                  onChange={(e) => setMarkdown(e.target.value)}
                  rows={16}
                  className="w-full flex-1 resize-none rounded-xl border border-white/[0.08] bg-slate-950/70 p-3.5 font-mono text-xs leading-relaxed text-slate-200 focus:border-indigo-500 focus:outline-none"
                  placeholder="# Domain&#10;## Section&#10;Write or paste Markdown here..."
                />
                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-400">
                  <span>{markdown.length} characters</span>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void runPipeline()}
                    className="rounded-lg bg-white/[0.06] px-3 py-1.5 font-medium text-slate-200 transition hover:bg-white/[0.12]"
                  >
                    Re-index &amp; Search
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* Right: Results & Pipeline Inspector */}
          <section
            className={`space-y-5 ${
              showDocumentEditor ? "lg:col-span-8" : "lg:col-span-12"
            }`}
          >
            {/* Narrative Summary Strip */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricPill
                label="Sections"
                value={data?.parentsList.length ?? 0}
                hint="Parent docs"
              />
              <MetricPill
                label="Snippets"
                value={data?.childIndex.length ?? 0}
                hint="Indexed vectors"
              />
              <MetricPill
                label="Matched"
                value={data?.matchedChildren.length ?? 0}
                hint="Top-k hits"
                highlight="amber"
              />
              <MetricPill
                label="Sent to AI"
                value={data?.contextsForLlm.length ?? 0}
                hint="Unique sections"
                highlight="emerald"
              />
            </div>

            {/* AI Context Spotlight */}
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-emerald-200">
                    Context Delivered to the LLM
                  </h2>
                  <p className="text-xs text-emerald-200/70">
                    {data
                      ? `${data.matchedChildren.length} matched snippet(s) expanded into ${data.contextsForLlm.length} deduplicated section(s).`
                      : "Run a search to see the expanded parent context."}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {(data?.contextsForLlm ?? []).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
                    No context retrieved yet.
                  </div>
                ) : (
                  (data?.contextsForLlm ?? []).map((ctx, idx) => (
                    <div
                      key={ctx.parent_id}
                      className="rounded-xl border border-emerald-500/25 bg-slate-950/75 p-4"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                            Section #{parentIndexMap.get(ctx.parent_id) ?? idx + 1}
                          </span>
                          {ctx.breadcrumb && (
                            <span className="text-xs text-slate-400">
                              {ctx.breadcrumb}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleCopy(ctx.content, idx)}
                          className="rounded-md border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-300 transition hover:bg-white/[0.08]"
                        >
                          {copiedIndex === idx ? "Copied" : "Copy"}
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-slate-100">
                        {ctx.content}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Behind the Scenes Tabs */}
            <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
                <div className="flex items-center gap-1 rounded-lg bg-slate-950/70 p-1">
                  <TabButton
                    active={activeTab === "flow"}
                    onClick={() => setActiveTab("flow")}
                    label="Side-by-Side"
                  />
                  <TabButton
                    active={activeTab === "snippets"}
                    onClick={() => setActiveTab("snippets")}
                    label={`Snippets (${data?.childIndex.length ?? 0})`}
                  />
                  <TabButton
                    active={activeTab === "sections"}
                    onClick={() => setActiveTab("sections")}
                    label={`Sections (${data?.parentsList.length ?? 0})`}
                  />
                </div>
                <span className="text-[11px] text-slate-400">
                  Hover any item to highlight its parent-child link
                </span>
              </div>

              <div className="p-4">
                <div
                  className={`grid gap-4 ${
                    activeTab === "flow" ? "md:grid-cols-2" : "grid-cols-1"
                  }`}
                >
                  {(activeTab === "flow" || activeTab === "snippets") && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Searchable Snippets (Child Index)
                      </h3>
                      <div className="max-h-[380px] space-y-2 overflow-y-auto pr-1">
                        {(data?.childIndex ?? []).map((child: ChildDoc, idx) => {
                          const score = matchedScoreMap.get(child.child_id);
                          const isMatched = score !== undefined;
                          const parentNum = parentIndexMap.get(child.parent_id);
                          const isLinked = activeParentId === child.parent_id;

                          return (
                            <div
                              key={child.child_id}
                              onMouseEnter={() =>
                                setActiveParentId(child.parent_id)
                              }
                              onMouseLeave={() => setActiveParentId(null)}
                              className={`rounded-xl border p-3 transition ${
                                isMatched
                                  ? "border-amber-500/50 bg-amber-500/[0.08]"
                                  : "border-white/[0.07] bg-slate-950/60"
                              } ${
                                isLinked ? "ring-2 ring-indigo-500/60" : ""
                              }`}
                            >
                              <div className="mb-1.5 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-medium text-slate-400">
                                  Snippet #{idx + 1} · From Section #{parentNum}
                                </span>
                                {isMatched && (
                                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                                    Match · {(score * 100).toFixed(0)}%
                                  </span>
                                )}
                              </div>
                              <p className="text-xs leading-relaxed text-slate-200">
                                {child.text_for_embedding}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {(activeTab === "flow" || activeTab === "sections") && (
                    <div className="space-y-2.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Document Sections (Parent Store)
                      </h3>
                      <div className="max-h-[380px] space-y-2.5 overflow-y-auto pr-1">
                        {(data?.parentsList ?? []).map(
                          (parent: ParentDoc, idx) => {
                            const isSelected = selectedParentIds.has(
                              parent.parent_id
                            );
                            const isLinked =
                              activeParentId === parent.parent_id;

                            return (
                              <div
                                key={parent.parent_id}
                                onMouseEnter={() =>
                                  setActiveParentId(parent.parent_id)
                                }
                                onMouseLeave={() => setActiveParentId(null)}
                                className={`rounded-xl border p-3.5 transition ${
                                  isSelected
                                    ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                                    : "border-white/[0.07] bg-slate-950/60"
                                } ${
                                  isLinked ? "ring-2 ring-indigo-500/60" : ""
                                }`}
                              >
                                <div className="mb-2 flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-slate-200">
                                    Section #{idx + 1}
                                  </span>
                                  {isSelected && (
                                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                                      Selected for AI
                                    </span>
                                  )}
                                </div>
                                <div className="mb-2 flex flex-wrap gap-1.5">
                                  {parent.metadata.Domaine && (
                                    <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-[11px] text-indigo-300">
                                      {parent.metadata.Domaine}
                                    </span>
                                  )}
                                  {parent.metadata.Section && (
                                    <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[11px] text-sky-300">
                                      {parent.metadata.Section}
                                    </span>
                                  )}
                                </div>
                                <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-300">
                                  {parent.content}
                                </pre>
                              </div>
                            );
                          }
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

function MetricPill({
  label,
  value,
  hint,
  highlight,
}: {
  label: string;
  value: number;
  hint: string;
  highlight?: "amber" | "emerald";
}) {
  const ring =
    highlight === "emerald"
      ? "border-emerald-500/25 bg-emerald-500/[0.05]"
      : highlight === "amber"
      ? "border-amber-500/25 bg-amber-500/[0.05]"
      : "border-white/[0.08] bg-white/[0.02]";

  return (
    <div className={`rounded-xl border px-4 py-3 ${ring}`}>
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-medium text-slate-300">{label}</span>
        <span className="text-xl font-bold tracking-tight text-white">
          {value}
        </span>
      </div>
      <div className="mt-0.5 text-[11px] text-slate-400">{hint}</div>
    </div>
  );
}

function QuickChip({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300 transition hover:border-indigo-400/50 hover:bg-indigo-500/10 hover:text-white"
    >
      {label}
    </button>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md px-3 py-1 text-xs font-medium transition ${
        active
          ? "bg-indigo-600 text-white shadow"
          : "text-slate-400 hover:text-slate-200"
      }`}
    >
      {label}
    </button>
  );
}
