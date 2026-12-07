"use client";

import { useEffect, useMemo, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { ChapterAnalysis, GameIdea, GameSpec } from "@/lib/game-factory/schema";
import PlayableGame from "@/components/PlayableGame";
import { isImmersiveGameSpec } from "@/lib/game-factory/schema";

type Chapter = { id: string; lesson_name: string; class_id: string; subject_id: string; curriculum: string | null; extracted_content: string | null };
type Game = { id: string; title: string; format: "2d" | "3d"; status: string; spec: GameSpec; current_version: number; idea_id: string; run_id: string };
type SavedIdea = GameIdea;
type IdeaStatus = { idea_id: string; format: "2d" | "3d"; status: "planned" | "generating" | "failed" | "draft"; attempts: number; error_message: string | null; game_id: string | null };

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error || `Request failed (${response.status}).`);
  return payload as T;
}

export default function GameStudio() {
  const supabase = useMemo(() => createSupabaseBrowserClient(), []);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([]);
  const [subjects, setSubjects] = useState<{ id: string; subjects: string }[]>([]);
  const [chapterId, setChapterId] = useState("");
  const [runId, setRunId] = useState("");
  const [ideas, setIdeas] = useState<SavedIdea[]>([]);
  const [ideaStatuses, setIdeaStatuses] = useState<IdeaStatus[]>([]);
  const [analysis, setAnalysis] = useState<ChapterAnalysis | null>(null);
  const [games, setGames] = useState<Game[]>([]);
  const [selectedGameId, setSelectedGameId] = useState("");
  const [format, setFormat] = useState<"2d" | "3d">("3d");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editText, setEditText] = useState("");
  const [playedThrough, setPlayedThrough] = useState("");
  const selectedChapter = chapters.find((item) => item.id === chapterId);
  const selectedGame = games.find((item) => item.id === selectedGameId);
  const selectedImmersiveSpec = selectedGame && isImmersiveGameSpec(selectedGame.spec) ? selectedGame.spec : null;
  const chapterGames = games.filter((item) => format === "3d" ? item.format === "3d" && isImmersiveGameSpec(item.spec) : !isImmersiveGameSpec(item.spec));
  const doneIds = new Set(chapterGames.filter((item) => item.run_id === runId).map((item) => item.idea_id));
  const pendingIdeas = ideas.filter((idea) => !doneIds.has(idea.id));

  useEffect(() => {
    let alive = true;
    async function load() {
      if (!supabase) { setError("Supabase is not configured."); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setError("Sign in to use AI Game Studio."); return; }
      const [{ data: chapterRows, error: chapterError }, { data: classRows }, { data: subjectRows }] = await Promise.all([
        supabase.from("chapters").select("id,lesson_name,class_id,subject_id,curriculum,extracted_content").eq("owner_id", user.id).order("lesson_name"),
        supabase.from("academic_classes").select("id,name"),
        supabase.from("subjects").select("id,subjects"),
      ]);
      if (!alive) return;
      if (chapterError) { setError(chapterError.message); return; }
      setChapters(chapterRows || []); setClasses(classRows || []); setSubjects(subjectRows || []);
      if (chapterRows?.[0]) setChapterId(chapterRows[0].id);
    }
    void load(); return () => { alive = false; };
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    async function loadGames() {
      if (!supabase || !chapterId) { setGames([]); return; }
      const [{ data }, planResponse] = await Promise.all([
        supabase.from("game_factory_games").select("id,title,format,status,spec,current_version,idea_id,run_id")
        .eq("chapter_id", chapterId).order("updated_at", { ascending: false }),
        fetch(`/api/games/plan?chapterId=${encodeURIComponent(chapterId)}`).then((response) => response.ok ? response.json() : null),
      ]);
      if (alive) {
        setGames((data || []) as Game[]); setSelectedGameId("");
        setRunId(planResponse?.runId || ""); setIdeas(Array.isArray(planResponse?.ideas) ? planResponse.ideas : []);
        setIdeaStatuses(Array.isArray(planResponse?.ideaStatuses) ? planResponse.ideaStatuses : []);
        setAnalysis(planResponse?.analysis || null);
      }
    }
    void loadGames(); return () => { alive = false; };
  }, [supabase, chapterId]);

  const selectedClass = classes.find((item) => item.id === selectedChapter?.class_id)?.name || "Class";
  const selectedSubject = subjects.find((item) => item.id === selectedChapter?.subject_id)?.subjects || "Subject";
  const progress = useMemo(() => `${chapterGames.length} ${format.toUpperCase()} games · ${pendingIdeas.length} ideas remaining`, [chapterGames.length, format, pendingIdeas.length]);

  async function analyze() {
    if (!chapterId) { setError("Choose a chapter first."); return; }
    setLoading(true); setError(""); setMessage("");
    try {
      const result = await postJson<{ runId: string; ideas: SavedIdea[]; analysis: ChapterAnalysis }>("/api/games/plan", { chapterId });
      setRunId(result.runId); setIdeas(result.ideas); setIdeaStatuses([]); setAnalysis(result.analysis); setMessage(`Found ${result.ideas.length} distinct chapter-based game ideas. Review the chapter analysis, then generate up to five at a time.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Chapter analysis failed."); }
    finally { setLoading(false); }
  }

  async function generateBatch(all = false) {
    if (format !== "3d") { setError("Legacy 2D quiz activities are viewable, but new generations use the real 3D gameplay engines. Switch to Immersive 3D games to generate."); return; }
    if (!runId) { setError("Analyze the chapter to create a game plan first."); return; }
    const targets = (all ? pendingIdeas : pendingIdeas.slice(0, 5));
    if (!targets.length) { setMessage("Every planned idea has a game in this format."); return; }
    setLoading(true); setError(""); setMessage("");
    const failures: string[] = []; const successes: Game[] = [];
    for (const idea of targets) {
      try {
        const result = await postJson<{ game: Game }>("/api/games/generate", { runId, idea, format });
        successes.push(result.game);
      } catch (reason) {
        const failureMessage = reason instanceof Error ? reason.message : "failed";
        failures.push(`${idea.title}: ${failureMessage}`);
        setIdeaStatuses((current) => [...current.filter((item) => !(item.idea_id === idea.id && item.format === format)), { idea_id: idea.id, format, status: "failed", attempts: 0, error_message: failureMessage, game_id: null }]);
      }
      const refreshed = await fetch(`/api/games/plan?chapterId=${encodeURIComponent(chapterId)}`).then((response) => response.ok ? response.json() : null).catch(() => null);
      if (Array.isArray(refreshed?.ideaStatuses)) setIdeaStatuses(refreshed.ideaStatuses);
      setMessage(`Generated ${successes.length} of ${targets.length}; continuing through the batch…`);
    }
    setGames((previous) => [...successes, ...previous]);
    setSelectedGameId(successes[0]?.id || "");
    if (successes[0]) setEditText(JSON.stringify(successes[0].spec, null, 2));
    setMessage(`${successes.length} game${successes.length === 1 ? "" : "s"} generated. ${failures.length ? `${failures.length} need retry.` : "All requested games are ready for review."}`);
    if (failures.length) setError(failures.join("\n"));
    setLoading(false);
  }

  async function updateGame(action: "approve" | "publish" | "tested" | "save" | "upgrade") {
    if (!selectedGame) return;
    setLoading(true); setError("");
    try {
      const payload = action === "save" ? { action, spec: JSON.parse(editText) } : { action };
      const response = await fetch(`/api/games/${selectedGame.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.error || "Unable to update game.");
      setGames((previous) => previous.map((game) => game.id === selectedGame.id ? { ...game, ...result, title: result.title || result.spec?.title || game.title, spec: result.spec || game.spec, status: result.status, current_version: result.version || game.current_version } : game));
      if (action === "save") setEditText(JSON.stringify(result.spec, null, 2));
      if (action === "save" || action === "tested") setPlayedThrough("");
      if (action === "upgrade") setEditText(JSON.stringify(result.spec, null, 2));
      setMessage(action === "save" ? `Saved version ${result.version}. Play the revised game before approving.` : action === "upgrade" ? `Upgraded to a playable 3D game in new version ${result.version}. The previous quiz version remains in version history.` : `Game ${result.status}.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to update game."); }
    finally { setLoading(false); }
  }

  return <div className="gf-studio">
    <section className="gf-panel"><div className="gf-heading"><div><span className="gf-eyebrow">AI GAME FACTORY</span><h2>Build games from this chapter</h2><p>Analyze the source, review distinct learning mechanics, then generate independently playable 2D or procedural 3D games.</p></div><span className="gf-chip">Chapter grounded</span></div>
      <div className="gf-controls"><label>Class<select value={selectedChapter?.class_id || ""} onChange={(event) => { const first = chapters.find((item) => item.class_id === event.target.value); setChapterId(first?.id || ""); setRunId(""); setIdeas([]); setGames([]); setSelectedGameId(""); setPlayedThrough(""); }}>{[...new Map(chapters.map((item) => [item.class_id, classes.find((row) => row.id === item.class_id)?.name || "Class"])).entries()].map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select></label>
        <label>Chapter<select value={chapterId} onChange={(event) => { setChapterId(event.target.value); setRunId(""); setIdeas([]); setGames([]); setSelectedGameId(""); setPlayedThrough(""); }}>{chapters.filter((item) => !selectedChapter || item.class_id === selectedChapter.class_id).map((item) => <option key={item.id} value={item.id}>{item.lesson_name}</option>)}</select></label>
        <label>Game library filter<select value={format} onChange={(event) => { setFormat(event.target.value as "2d" | "3d"); setSelectedGameId(""); }}><option value="3d">Immersive 3D games</option><option value="2d">Quiz activities (legacy)</option></select></label>
        <button type="button" onClick={() => void analyze()} disabled={loading || !chapterId}>{loading ? "Working…" : "Analyze chapter"}</button></div>
      {selectedChapter && <p className="gf-context">{selectedChapter.curriculum || "Curriculum"} · {selectedClass} · {selectedSubject} · {selectedChapter.extracted_content?.length.toLocaleString() || 0} source characters</p>}
      {error && <p className="gf-error" role="alert">{error}</p>}{message && <p className="gf-message" role="status">{message}</p>}
      {analysis && <details className="gf-analysis" open><summary>Chapter analysis · {analysis.difficulty} level</summary><p>{analysis.summary}</p><div className="gf-analysis-columns"><div><strong>Key concepts</strong><ul>{analysis.concepts.map((item) => <li key={item}>{item}</li>)}</ul></div><div><strong>Learning outcomes</strong><ul>{analysis.learningOutcomes.map((item) => <li key={item}>{item}</li>)}</ul></div>{!!analysis.vocabulary.length && <div><strong>Vocabulary</strong><ul>{analysis.vocabulary.map((item) => <li key={item.term}><b>{item.term}:</b> {item.meaning}</li>)}</ul></div>}{!!analysis.formulasAndRules.length && <div><strong>Formulas and rules</strong><ul>{analysis.formulasAndRules.map((item) => <li key={item}>{item}</li>)}</ul></div>}{!!analysis.examples.length && <div><strong>Example patterns</strong><ul>{analysis.examples.map((item) => <li key={item}>{item}</li>)}</ul></div>}</div></details>}
      {!!ideas.length && <><div className="gf-batchbar"><strong>{progress}</strong><span>Each call generates at most 5 games; failures do not stop other games.</span><button type="button" onClick={() => void generateBatch()} disabled={loading || !pendingIdeas.length || format !== "3d"}>Generate next 5</button><button type="button" onClick={() => void generateBatch(true)} disabled={loading || !pendingIdeas.length || format !== "3d"}>Generate all remaining</button></div>
        <div className="gf-ideas">{ideas.map((idea) => { const status = ideaStatuses.find((item) => item.idea_id === idea.id && item.format === format); return <article key={idea.id} className="gf-idea"><span className="gf-mechanic">{(idea.gameCategory || "quiz-activity").replaceAll("-", " ")}</span><h3>{idea.title}</h3><p>{idea.learningGoal}</p><small>{idea.rationale}</small><b className={`gf-idea-status ${status?.status || (doneIds.has(idea.id) ? "draft" : "planned")}`}>{status?.status || (doneIds.has(idea.id) ? "draft" : "planned")}{status?.attempts ? ` · ${status.attempts} attempt${status.attempts === 1 ? "" : "s"}` : ""}</b>{status?.error_message && <small className="gf-idea-error">{status.error_message}</small>}</article>;})}</div></>}
    </section>
    <section className="gf-panel"><div className="gf-heading"><div><span className="gf-eyebrow">YOUR CHAPTER GAMES</span><h2>Review, edit and play</h2><p>Each game has a saved version history and stays private to your account until you publish it.</p></div><span className="gf-chip">{chapterGames.length} {format.toUpperCase()}</span></div>
      <div className="gf-library">{chapterGames.map((game) => <button key={game.id} type="button" className={selectedGameId === game.id ? "is-selected" : ""} onClick={() => { setSelectedGameId(game.id); setEditText(JSON.stringify(game.spec, null, 2)); }}><strong>{game.title}</strong><span>{isImmersiveGameSpec(game.spec) ? game.spec.gameCategory.replaceAll("-", " ") : "Quiz activity"} · {game.status} · v{game.current_version}</span></button>)}{!chapterGames.length && <p className="gf-empty">No {format === "3d" ? "3D games" : "quiz activities"} saved for this chapter yet.</p>}</div>
      {selectedGame && <div className="gf-review"><div className="gf-review-head"><div><h3>{selectedGame.title}</h3><span>{isImmersiveGameSpec(selectedGame.spec) ? selectedGame.spec.gameCategory.replaceAll("-", " ") : "Quiz activity"} · {selectedGame.status} · version {selectedGame.current_version}</span></div><div>{!isImmersiveGameSpec(selectedGame.spec) && selectedGame.format === "3d" && <button type="button" disabled={loading} onClick={() => void updateGame("upgrade")}>Upgrade to playable 3D</button>}<button type="button" disabled={loading || !["tested","approved","published"].includes(selectedGame.status) || selectedGame.status === "approved" || selectedGame.status === "published"} onClick={() => void updateGame("approve")}>Approve</button><button type="button" disabled={loading || (selectedGame.status !== "approved" && selectedGame.status !== "published")} onClick={() => void updateGame("publish")}>Publish</button></div></div>
        {selectedImmersiveSpec && <details className="gf-gdd" open><summary>Game Design Document · {selectedImmersiveSpec.engine.replaceAll("-", " ")}</summary><p><strong>Story:</strong> {selectedImmersiveSpec.designDocument.storyline}</p><p><strong>World:</strong> {selectedImmersiveSpec.designDocument.world}</p><p><strong>Chapter analysis:</strong> {selectedImmersiveSpec.designDocument.chapterAnalysis}</p><h4>Learning outcomes and mission mapping</h4><ul>{selectedImmersiveSpec.designDocument.outcomeMapping.map((mapping) => <li key={mapping.outcome}>{mapping.outcome} <span>→ {mapping.missionIds.map((id) => selectedImmersiveSpec.missions.find((item) => item.id === id)?.title || id).join(", ")}</span></li>)}</ul><h4>Playable mission progression</h4><ol>{selectedImmersiveSpec.missions.map((item) => <li key={item.id}><strong>{item.title}</strong> · {item.interaction.replaceAll("-", " ")}<p>{item.objective}</p></li>)}</ol><p><strong>Controls:</strong> {selectedImmersiveSpec.designDocument.controls.join(" · ")}</p><p><strong>Accessibility:</strong> {selectedImmersiveSpec.designDocument.accessibility.join(" · ")}</p><p><strong>Mobile:</strong> {selectedImmersiveSpec.designDocument.mobileSupport}</p><p><strong>Win condition:</strong> {selectedImmersiveSpec.completion.winCondition}</p></details>}
        {selectedGame.status === "draft" && <p className="gf-context">{selectedImmersiveSpec ? "Complete all missions in the playable scene" : "Play through all questions"} to mark this version tested, then approve it.</p>}
        <PlayableGame key={`${selectedGame.id}-${selectedGame.current_version}-${selectedGame.spec.format}`} spec={selectedGame.spec} onComplete={() => setPlayedThrough(selectedGame.id)}/>
        {playedThrough === selectedGame.id && selectedGame.status === "draft" && <button type="button" className="gf-mark-tested" disabled={loading} onClick={() => void updateGame("tested")}>Mark this version tested</button>}
        <details className="gf-editor"><summary>Edit game content (JSON)</summary><textarea spellCheck={false} value={editText} onChange={(event) => setEditText(event.target.value)} rows={14}/><button type="button" disabled={loading} onClick={() => void updateGame("save")}>Save new version</button></details>
      </div>}
    </section>
  </div>;
}
