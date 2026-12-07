"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { GameSpec } from "@/lib/game-factory/schema";
import type { Mesh } from "three";

export default function PlayableGame({ spec, onComplete }: { spec: GameSpec; onComplete?: () => void }) {
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const [answeredCorrectly, setAnsweredCorrectly] = useState<boolean | null>(null);
  const [orderedOptions, setOrderedOptions] = useState<number[]>(spec.questions[0]?.options.map((_, i) => i) || []);
  const [seconds, setSeconds] = useState(30);
  const [paused, setPaused] = useState(false);
  const [finished, setFinished] = useState(false);
  const sceneHost = useRef<HTMLDivElement>(null);
  const chooseRef = useRef<(option: number) => void>(() => undefined);
  const question = spec.questions[index];

  const choose = useCallback((option: number) => {
    if (answer !== null || paused) return;
    setAnswer(option);
    const correct = option === question.answerIndex;
    setAnsweredCorrectly(correct);
    if (correct) setScore((value) => value + 1);
  }, [answer, paused, question.answerIndex]);
  useEffect(() => { chooseRef.current = choose; }, [choose]);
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

  useEffect(() => {
    if (spec.format !== "3d" || !sceneHost.current) return;
    let disposed = false;
    let renderer: import("three").WebGLRenderer | undefined;
    let sceneForCleanup: import("three").Scene | undefined;
    const host = sceneHost.current;
    let frame = 0;
    let observer: ResizeObserver | undefined;
    let cleanClick: (() => void) | undefined;
    void import("three").then((THREE) => {
      if (disposed || !host) return;
      try {
        const scene = new THREE.Scene();
        sceneForCleanup = scene;
        scene.background = new THREE.Color("#eef2ff");
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
        camera.position.set(0, 0.5, 9);
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        host.replaceChildren(renderer.domElement);
        scene.add(new THREE.HemisphereLight(0xffffff, 0x9ca3af, 2));
        const key = new THREE.DirectionalLight(0xffffff, 2.2);
        key.position.set(3, 5, 7);
        scene.add(key);
        const floor = new THREE.Mesh(new THREE.CircleGeometry(2.4, 48), new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.82 }));
        floor.rotation.x = -Math.PI / 2; floor.position.y = -2.1; scene.add(floor);
        const cards: Mesh[] = [];
        const labels = question.options;
        labels.forEach((label, i) => {
          const textureCanvas = document.createElement("canvas");
          textureCanvas.width = 512; textureCanvas.height = 192;
          const ctx = textureCanvas.getContext("2d");
          if (ctx) {
            ctx.fillStyle = ["#4f46e5", "#0891b2", "#7c3aed", "#059669"][i % 4]; ctx.fillRect(0, 0, 512, 192);
            ctx.fillStyle = "#ffffff"; ctx.font = "bold 30px system-ui"; ctx.textAlign = "center";
            const words = label.split(/\s+/); let line = ""; const lines: string[] = [];
            for (const word of words) { const test = line ? `${line} ${word}` : word; if (ctx.measureText(test).width > 450 && line) { lines.push(line); line = word; } else line = test; }
            if (line) lines.push(line);
            const step = 38; const startY = (192 - Math.min(lines.length, 3) * step) / 2 + step;
            lines.slice(0, 3).forEach((item, j) => ctx.fillText(item, 256, startY + j * step));
          }
          const texture = new THREE.CanvasTexture(textureCanvas); texture.colorSpace = THREE.SRGBColorSpace;
          const card = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.9, 0.26), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.48, metalness: 0.08 }));
          card.position.set((i - (labels.length - 1) / 2) * 2.45, -0.6, 0);
          card.rotation.y = (i - (labels.length - 1) / 2) * -0.035;
          card.userData.option = i; cards.push(card); scene.add(card);
        });
        const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2();
        const click = (event: PointerEvent) => {
          const rect = renderer!.domElement.getBoundingClientRect();
          pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
          raycaster.setFromCamera(pointer, camera);
          const hit = raycaster.intersectObjects(cards)[0]?.object;
          if (hit && spec.mechanic !== "sequence") chooseRef.current(hit.userData.option as number);
        };
        renderer.domElement.addEventListener("pointerup", click);
        cleanClick = () => renderer?.domElement.removeEventListener("pointerup", click);
        const resize = () => {
          if (!renderer) return;
          const width = Math.max(host.clientWidth, 1); const height = Math.max(host.clientHeight, 220);
          renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
        };
        observer = new ResizeObserver(resize); observer.observe(host); resize();
        const animate = (time: number) => { if (!renderer) return; cards.forEach((card, i) => { card.position.y = -0.6 + Math.sin(time * 0.0014 + i * 1.4) * 0.12; }); renderer.render(scene, camera); frame = requestAnimationFrame(animate); };
        frame = requestAnimationFrame(animate);
      } catch {
        sceneHost.current?.setAttribute("data-webgl-error", "true");
      }
    });
    return () => {
      disposed = true; cancelAnimationFrame(frame); observer?.disconnect(); cleanClick?.();
      sceneForCleanup?.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const materials = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        materials.forEach((material) => { (material as import("three").Material & { map?: import("three").Texture }).map?.dispose(); material.dispose(); });
      });
      renderer?.dispose(); host?.replaceChildren();
    };
  }, [spec.format, spec.mechanic, index, question.options]);

  if (!question) return <p>No playable questions found.</p>;
  return <div className="gf-player">
    {finished ? <div className="gf-feedback is-correct"><strong>Game complete · Score {score}/{spec.questions.length}</strong><p>You answered every question. Review the explanations or play again.</p><button type="button" onClick={restart}>Play again</button></div> : <>
    <div className="gf-player-top"><span>Question {index + 1} of {spec.questions.length}</span><strong>Score {score}</strong>{spec.mechanic === "challenge" && <strong className={seconds <= 5 ? "gf-timer-low" : ""}>Time {seconds}s</strong>}<button type="button" onClick={() => setPaused((value) => !value)}>{paused ? "Resume" : "Pause"}</button><button type="button" onClick={restart}>Restart</button></div>
    <div className="gf-progress"><span style={{ width: `${((index + 1) / spec.questions.length) * 100}%` }} /></div>
    <h3>{question.prompt}</h3>
    {spec.format === "3d" && <div className="gf-3d-stage" ref={sceneHost} aria-label="Interactive Three.js answer scene" />}
    {spec.format === "3d" && question.type !== "sequence" && <p className="gf-hint">Tap or click a floating answer card, or use the accessible buttons below.</p>}
    {question.type === "sequence" ? <><p className="gf-hint">Arrange the items in the correct order using Move up and Move down.</p><ol className="gf-sequence">{orderedOptions.map((optionIndex, position) => <li key={`${optionIndex}-${position}`}><span>{question.options[optionIndex]}</span><button type="button" disabled={paused || answer !== null || position === 0} onClick={() => moveOption(position, -1)}>Move up</button><button type="button" disabled={paused || answer !== null || position === orderedOptions.length - 1} onClick={() => moveOption(position, 1)}>Move down</button></li>)}</ol>{!paused && answer === null && <button className="gf-submit-sequence" type="button" onClick={submitSequence}>Check order</button>}</> : paused ? <p className="gf-feedback">Game paused.</p> : <div className="gf-options">{question.options.map((option, i) => <button key={`${i}-${option}`} type="button" onClick={() => choose(i)} disabled={answer !== null} className={answer === i ? (i === question.answerIndex ? "is-correct" : "is-wrong") : answer !== null && i === question.answerIndex ? "is-correct" : ""}>{option}</button>)}</div>}
    {answer !== null && !paused && <div className={`gf-feedback ${answeredCorrectly ? "is-correct" : "is-wrong"}`} role="status">{answeredCorrectly ? "Correct! " : "Not quite. "}{question.explanation}<button type="button" onClick={next}>{index + 1 === spec.questions.length ? "Finish game" : "Next question"}</button></div>}
    </>}
  </div>;
}
