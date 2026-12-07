"use client";

import { useCallback, useEffect, useState } from "react";
import { isImmersiveGameSpec, type GameSpec, type LegacyGameSpec } from "@/lib/game-factory/schema";
import ImmersiveThreeGame from "@/components/ImmersiveThreeGame";

export default function PlayableGame({ spec, onComplete }: { spec: GameSpec; onComplete?: () => void }) {
  if (isImmersiveGameSpec(spec)) return <ImmersiveThreeGame spec={spec} onComplete={onComplete}/>;
  return <LegacyQuizGame spec={spec} onComplete={onComplete}/>;
}

function LegacyQuizGame({ spec, onComplete }: { spec: LegacyGameSpec; onComplete?: () => void }) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [answeredCorrectly, setAnsweredCorrectly] = useState<boolean | null>(null);
  const [orderedOptions, setOrderedOptions] = useState<number[]>(spec.questions[0]?.options.map((_, i) => i) || []);
  const [seconds, setSeconds] = useState(30);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  const question = spec.questions[index];

  const choose = useCallback((option: number) => {
    if (answer !== null || paused) return;
    setAnswer(option);
    const correct = option === question.answerIndex;
    setAnsweredCorrectly(correct);
    if (correct) setScore((value) => value + 1);
  }, [answer, paused, question.answerIndex]);
  useEffect(() => {
    if (spec.mechanic !== "challenge" || paused || finished || answer !== null) return;
    const timer = window.setInterval(() => {
      if (seconds <= 1) { setSeconds(0); setAnswer(-1); setAnsweredCorrectly(false); }
      else setSeconds((value) => value - 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [spec.mechanic, paused, finished, answer, seconds]);
  function submitSequence() {
    if (answer !== null || paused) return;
    const correct = orderedOptions.every((option, i) => option === question.answerOrder?.[i]);
    setAnswer(0); setAnsweredCorrectly(correct);
    if (correct) setScore((value) => value + 1);
  }
  function moveOption(position: number, delta: number) {
    setOrderedOptions((current) => {
      const target = position + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current]; [next[position], next[target]] = [next[target], next[position]]; return next;
    });
  }
  function restart() {
    setIndex(0); setScore(0); setAnswer(null); setAnsweredCorrectly(null); setPaused(false); setFinished(false); setSeconds(30);
    setOrderedOptions(spec.questions[0]?.options.map((_, i) => i) || []);
  }
  function next() {
    if (index + 1 < spec.questions.length) {
      setIndex((value) => value + 1); setAnswer(null); setAnsweredCorrectly(null); setSeconds(30);
      setOrderedOptions(spec.questions[index + 1].options.map((_, i) => i));
    }
    else { setFinished(true); onComplete?.(); }
  }



  if (!question) return <p>No playable questions found.</p>;
  return <div className="gf-player">
    {spec.format === "3d" && <p className="gf-legacy-game-label">Quiz activity · this saved version has no interactive 3D game world. Use “Upgrade to playable 3D” to create a new version.</p>}
    {finished ? <div className="gf-feedback is-correct"><strong>Game complete · Score {score}/{spec.questions.length}</strong><p>You answered every question. Review the explanations or play again.</p><button type="button" onClick={restart}>Play again</button></div> : <>
    <div className="gf-player-top"><span>Question {index + 1} of {spec.questions.length}</span><strong>Score {score}</strong>{spec.mechanic === "challenge" && <strong className={seconds <= 5 ? "gf-timer-low" : ""}>Time {seconds}s</strong>}<button type="button" onClick={() => setPaused((value) => !value)}>{paused ? "Resume" : "Pause"}</button><button type="button" onClick={restart}>Restart</button></div>
    <div className="gf-progress"><span style={{ width: `${((index + 1) / spec.questions.length) * 100}%` }} /></div>
    <h3>{question.prompt}</h3>
    {question.type === "sequence" ? <><p className="gf-hint">Arrange the items in the correct order using Move up and Move down.</p><ol className="gf-sequence">{orderedOptions.map((optionIndex, position) => <li key={`${optionIndex}-${position}`}><span>{question.options[optionIndex]}</span><button type="button" disabled={paused || answer !== null || position === 0} onClick={() => moveOption(position, -1)}>Move up</button><button type="button" disabled={paused || answer !== null || position === orderedOptions.length - 1} onClick={() => moveOption(position, 1)}>Move down</button></li>)}</ol>{!paused && answer === null && <button className="gf-submit-sequence" type="button" onClick={submitSequence}>Check order</button>}</> : paused ? <p className="gf-feedback">Game paused.</p> : <div className="gf-options">{question.options.map((option, i) => <button key={`${i}-${option}`} type="button" onClick={() => choose(i)} disabled={answer !== null} className={answer === i ? (i === question.answerIndex ? "is-correct" : "is-wrong") : answer !== null && i === question.answerIndex ? "is-correct" : ""}>{option}</button>)}</div>}
    {answer !== null && !paused && <div className={`gf-feedback ${answeredCorrectly ? "is-correct" : "is-wrong"}`} role="status">{answeredCorrectly ? "Correct! " : "Not quite. "}{question.explanation}<button type="button" onClick={next}>{index + 1 === spec.questions.length ? "Finish game" : "Next question"}</button></div>}
    </>}
  </div>;
}
