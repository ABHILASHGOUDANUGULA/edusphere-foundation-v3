"use client";

import { useMemo, useState } from "react";
import { interactiveWorksheetSchema, type InteractiveWorksheet } from "@/lib/ai/interactive-worksheet";
import { CheckCircle2, CircleHelp, RotateCcw, XCircle } from "lucide-react";

type Activity = InteractiveWorksheet["activities"][number];

function matchAnswer(activity: Activity, value: unknown) {
  if (activity.type === "choice") return value === activity.answerIndex;
  if (activity.type === "fill") {
    const answer = String(value || "").trim().toLocaleLowerCase();
    return [activity.answer, ...activity.acceptedAnswers].some((item) => item.trim().toLocaleLowerCase() === answer);
  }
  if (activity.type === "matching") {
    const selected = value as Record<string, string> | undefined;
    return activity.pairs.every((pair) => selected?.[pair.left] === pair.right);
  }
  const selectedOrder = value as number[] | undefined;
  return Boolean(selectedOrder && selectedOrder.length === activity.answerOrder.length && selectedOrder.every((item, index) => item === activity.answerOrder[index]));
}

export default function InteractiveWorksheet({ content }: { content: string }) {
  const parsed = useMemo(() => {
    try { return interactiveWorksheetSchema.safeParse(JSON.parse(content) as unknown); }
    catch { return { success: false as const, error: null }; }
  }, [content]);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [hints, setHints] = useState<Record<string, boolean>>({});
  const worksheet = parsed.success ? parsed.data : null;
  const complete = worksheet?.activities.filter((activity) => checked[activity.id]).length || 0;
  const score = worksheet?.activities.filter((activity) => checked[activity.id] && matchAnswer(activity, answers[activity.id])).length || 0;

  function updateAnswer(id: string, value: unknown) {
    setAnswers((current) => ({ ...current, [id]: value }));
    setChecked((current) => ({ ...current, [id]: false }));
  }

  if (!worksheet) return <div className="iw-error" role="alert">This saved interactive worksheet could not be validated. Open the draft editor and regenerate it.</div>;

  return <section className="iw-workbook" aria-label="Interactive worksheet">
    <header className="iw-header"><div><span className="iw-eyebrow">INTERACTIVE WORKSHEET</span><h2>{worksheet.title}</h2><p>{worksheet.instructions}</p></div><div className="iw-progress"><strong>{complete}/{worksheet.activities.length}</strong><span>checked · {score} correct</span><progress value={complete} max={worksheet.activities.length}/></div></header>
    <div className="iw-activities">{worksheet.activities.map((activity, index) => {
      const isChecked = Boolean(checked[activity.id]);
      const correct = isChecked && matchAnswer(activity, answers[activity.id]);
      const selectedOrder = activity.type === "ordering" ? (answers[activity.id] as number[] | undefined) || activity.items.map((_, itemIndex) => itemIndex) : [];
      return <article className="iw-card" key={activity.id}>
        <div className="iw-card-title"><span>{index + 1}</span><div><h3>{activity.prompt}</h3><small>{activity.type === "choice" ? "Choose one answer" : activity.type === "fill" ? "Type your answer" : activity.type === "matching" ? "Match each item" : "Put the items in order"}</small></div></div>
        {activity.type === "choice" && <fieldset className="iw-options"><legend className="iw-sr-only">Choose an answer</legend>{activity.options.map((option, optionIndex) => <label key={`${activity.id}-${optionIndex}`} className={answers[activity.id] === optionIndex ? "is-selected" : ""}><input type="radio" name={activity.id} checked={answers[activity.id] === optionIndex} onChange={() => updateAnswer(activity.id, optionIndex)}/>{option}</label>)}</fieldset>}
        {activity.type === "fill" && <label className="iw-fill"><span className="iw-sr-only">Your answer</span><input value={String(answers[activity.id] || "")} onChange={(event) => updateAnswer(activity.id, event.target.value)} placeholder="Write your answer"/></label>}
        {activity.type === "matching" && <div className="iw-matches">{activity.pairs.map((pair) => <label key={`${activity.id}-${pair.left}`}><strong>{pair.left}</strong><select aria-label={`Match ${pair.left}`} value={(answers[activity.id] as Record<string, string> | undefined)?.[pair.left] || ""} onChange={(event) => updateAnswer(activity.id, { ...(answers[activity.id] as Record<string, string> | undefined), [pair.left]: event.target.value })}><option value="">Choose a match</option>{activity.pairs.map((option) => <option key={option.right} value={option.right}>{option.right}</option>)}</select></label>)}</div>}
        {activity.type === "ordering" && <ol className="iw-order-list">{selectedOrder.map((itemIndex, orderIndex) => <li key={`${activity.id}-${itemIndex}`}><span>{activity.items[itemIndex]}</span><div><button type="button" aria-label={`Move ${activity.items[itemIndex]} up`} disabled={orderIndex === 0} onClick={() => { const next = [...selectedOrder]; [next[orderIndex - 1], next[orderIndex]] = [next[orderIndex], next[orderIndex - 1]]; updateAnswer(activity.id, next); }}>↑</button><button type="button" aria-label={`Move ${activity.items[itemIndex]} down`} disabled={orderIndex === selectedOrder.length - 1} onClick={() => { const next = [...selectedOrder]; [next[orderIndex + 1], next[orderIndex]] = [next[orderIndex], next[orderIndex + 1]]; updateAnswer(activity.id, next); }}>↓</button></div></li>)}</ol>}
        <div className="iw-actions"><button type="button" className="iw-check" onClick={() => setChecked((current) => ({ ...current, [activity.id]: true }))} disabled={activity.type === "fill" ? !String(answers[activity.id] || "").trim() : activity.type === "choice" ? typeof answers[activity.id] !== "number" : activity.type === "matching" ? activity.pairs.some((pair) => !(answers[activity.id] as Record<string, string> | undefined)?.[pair.left]) : false}>Check answer</button>{activity.hint && <button type="button" className="iw-hint" onClick={() => setHints((current) => ({ ...current, [activity.id]: !current[activity.id] }))}><CircleHelp size={15}/>{hints[activity.id] ? "Hide hint" : "Show hint"}</button>}{isChecked && <span className={correct ? "iw-correct" : "iw-incorrect"}>{correct ? <CheckCircle2 size={16}/> : <XCircle size={16}/>} {correct ? "Correct" : "Try again"}</span>}</div>
        {hints[activity.id] && activity.hint && <p className="iw-hint-text">Hint: {activity.hint}</p>}
        {isChecked && <p className="iw-explanation">{activity.explanation}</p>}
      </article>;
    })}</div>
    <button type="button" className="iw-reset" onClick={() => { setAnswers({}); setChecked({}); setHints({}); }}><RotateCcw size={15}/> Restart worksheet</button>
  </section>;
}
