"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ImmersiveGameSpec } from "@/lib/game-factory/schema";
import type * as Three from "three";

type SceneApi = { scene: Three.Scene; cube?: Three.Mesh; frame?: Three.Group; avatar?: Three.Mesh; renderer: Three.WebGLRenderer; camera: Three.PerspectiveCamera };
type BuildBeam = { x: number; z: number; angle: number; material: "wood" | "steel" };
const OPPOSITES: Record<string, string> = { Front: "Back", Back: "Front", Left: "Right", Right: "Left", Top: "Bottom", Bottom: "Top" };
const FACES = ["Right", "Left", "Top", "Bottom", "Front", "Back"];
const FACE_PAIRS = [["Front", "Back"], ["Left", "Right"], ["Top", "Bottom"]] as const;

function labelTexture(THREE: typeof import("three"), text: string, color: string) {
  const canvas = document.createElement("canvas"); canvas.width = 512; canvas.height = 160;
  const ctx = canvas.getContext("2d");
  if (ctx) { ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 160); ctx.fillStyle = "#fff"; ctx.font = "bold 34px system-ui"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(text.slice(0, 30), 256, 80); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}
export default function ImmersiveThreeGame({ spec, onComplete }: { spec: ImmersiveGameSpec; onComplete?: () => void }) {
  const host = useRef<HTMLDivElement>(null); const api = useRef<SceneApi | null>(null); const threeRef = useRef<typeof import("three") | null>(null); const completeRef = useRef(onComplete);
  const [missionIndex, setMissionIndex] = useState(0); const [score, setScore] = useState(0); const [notice, setNotice] = useState("Explore the scene and interact with its objects.");
  const [sceneError, setSceneError] = useState("");
  const [selectedObject, setSelectedObject] = useState(""); const [angleType, setAngleType] = useState(""); const [beams, setBeams] = useState(0);
  const [structure, setStructure] = useState<"custom" | "triangle" | "square">("custom");
  const [loadTest, setLoadTest] = useState(0);
  const [placedBeams, setPlacedBeams] = useState<BuildBeam[]>([]); const [selectedMaterial, setSelectedMaterial] = useState<"wood" | "steel">("wood"); const [beamAngle, setBeamAngle] = useState(0);
  const [firstFace, setFirstFace] = useState(""); const [cubeFace, setCubeFace] = useState(""); const [complete, setComplete] = useState(false);
  const explored = useRef(new Set<string>());
  const mission = spec.missions[missionIndex];
  useEffect(() => { completeRef.current = onComplete; }, [onComplete]);

  const advance = useCallback((message: string, points = spec.scoring.correctInteraction) => {
    setNotice(message);
    const finalMission = missionIndex + 1 >= spec.missions.length;
    setScore((value) => value + points + (finalMission ? spec.scoring.completionBonus : 0));
    if (finalMission) { setComplete(true); completeRef.current?.(); }
    else setMissionIndex((current) => current + 1);
    setSelectedObject(""); setAngleType(""); setFirstFace(""); setCubeFace("");
  }, [missionIndex, spec]);

  useEffect(() => {
    const mount = host.current; if (!mount) return;
    let cancelled = false; let raf = 0; let observer: ResizeObserver | undefined; let currentApi: SceneApi | null = null;
    const cleanupFns: Array<() => void> = [];
    void import("three").then((THREE) => {
      if (cancelled || !mount) return;
      threeRef.current = THREE;
      const scene = new THREE.Scene(); scene.background = new THREE.Color("#dceeff");
      const camera = new THREE.PerspectiveCamera(54, 1, 0.1, 120); camera.position.set(0, 5.5, 11); camera.lookAt(0, 1, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.shadowMap.enabled = true; renderer.outputColorSpace = THREE.SRGBColorSpace;
      setSceneError("");
      mount.replaceChildren(renderer.domElement);
      scene.add(new THREE.HemisphereLight(0xffffff, 0x607080, 2)); const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(5, 9, 7); sun.castShadow = true; scene.add(sun);
      const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), new THREE.MeshStandardMaterial({ color: spec.engine === "angle-hunt-classroom" ? 0xd7c6a6 : 0xdce5f0, roughness: 0.9 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.08; floor.receiveShadow = true; scene.add(floor);
      const grid = new THREE.GridHelper(20, 20, 0x8798b1, 0xc7d2e0); grid.position.y = -0.06; scene.add(grid);
      const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2(); const clickables: Three.Object3D[] = [];
      const addBox = (label: string, x: number, y: number, z: number, color: number, size: [number, number, number], metadata: Record<string, string> = {}) => {
        const texture = labelTexture(THREE, label, `#${color.toString(16).padStart(6, "0")}`);
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }));
        mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData = { targetId: label, ...metadata }; scene.add(mesh); clickables.push(mesh); return mesh;
      };
      const addAngleMark = (x: number, y: number, z: number, angle: "acute" | "right" | "obtuse") => {
        const first = { x: -0.48, y: 0 };
        const second = angle === "acute" ? { x: -0.38, y: 0.38 } : angle === "right" ? { x: 0, y: 0.48 } : { x: 0.38, y: 0.38 };
        const lineMaterial = new THREE.LineBasicMaterial({ color: 0xfacc15, linewidth: 4 });
        const makeLine = (points: Three.Vector3[]) => { const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), lineMaterial); scene.add(line); };
        const center = new THREE.Vector3(x, y, z);
        makeLine([center, new THREE.Vector3(x + first.x, y + first.y, z)]); makeLine([center, new THREE.Vector3(x + second.x, y + second.y, z)]);
        const a1 = Math.atan2(first.y, first.x); const a2raw = Math.atan2(second.y, second.x); const a2 = a2raw < a1 ? a2raw + Math.PI * 2 : a2raw;
        const arcPoints: Three.Vector3[] = []; for (let step = 0; step <= 16; step++) { const angleAt = a1 + (a2 - a1) * step / 16; arcPoints.push(new THREE.Vector3(x + Math.cos(angleAt) * 0.2, y + Math.sin(angleAt) * 0.2, z + 0.02)); }
        makeLine(arcPoints);
      };
      let cube: Three.Mesh | undefined; let frame: Three.Group | undefined; let avatar: Three.Mesh | undefined;
      if (spec.engine === "angle-hunt-classroom") {
        addBox("Back wall", 0, 2, -7, 0xf1e7d4, [18, 5, 0.25]); addBox("Left wall", -9, 2, 0, 0xe8d9bf, [0.25, 5, 14]);
        // Classroom props have real volume and sit in a room-like layout; each is an inspectable angle specimen.
        addBox("Desk", -4, 0.7, -2, 0x8b5e3c, [2.2, 1.1, 1.2], { angle: "right" });
        addBox("Book", -1, 0.25, 0, 0x2563eb, [1.6, 0.28, 1.1], { angle: "right" });
        addBox("Open scissors", 2, 0.18, -2, 0x0f9f8f, [1.3, 0.12, 0.15], { angle: "acute" });
        addBox("Open door", 4, 1.5, 1, 0xb45309, [0.2, 3, 1.8], { angle: "obtuse" });
        addBox("Window", 0, 2.1, -4, 0x38bdf8, [2.6, 1.3, 0.12], { angle: "right" });
        addBox("Clock hands", -4, 2, 2, 0x7c3aed, [1.2, 1.2, 0.12], { angle: "acute" });
        addAngleMark(-3.25, 1.38, -2.63, "right"); addAngleMark(-0.28, 0.45, -0.52, "right"); addAngleMark(2.25, 0.55, -2, "acute");
        addAngleMark(4.15, 2.1, 0.05, "obtuse"); addAngleMark(-3.5, 2.6, 1.9, "acute");
        avatar = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.65, 4, 8), new THREE.MeshStandardMaterial({ color: 0xf97316 })); avatar.position.set(0, 0.55, 4); avatar.castShadow = true; scene.add(avatar); camera.position.set(0, 7, 12); camera.lookAt(0, 1, 0);
      } else if (spec.engine === "frame-builder") {
        addBox("Build platform", 0, 0.1, 0, 0x64748b, [8, 0.2, 4]);
        frame = new THREE.Group(); scene.add(frame);
        addBox("Wood beams", -3.2, 0.5, -3.2, 0xa16207, [1.2, 0.45, 0.45], { material: "wood" });
        addBox("Steel beams", -1.5, 0.5, -3.2, 0x64748b, [1.2, 0.45, 0.45], { material: "steel" });
      } else if (spec.engine === "opposite-faces-cube") {
        const materials = FACES.map((face, i) => new THREE.MeshStandardMaterial({ map: labelTexture(THREE, face, ["#2563eb", "#0891b2", "#7c3aed", "#db2777", "#059669", "#d97706"][i]), roughness: 0.48 }));
        cube = new THREE.Mesh(new THREE.BoxGeometry(3.4, 3.4, 3.4), materials); cube.position.set(0, 2.1, 0); cube.castShadow = true; cube.userData.cube = true; scene.add(cube); clickables.push(cube);
      } else {
        spec.missions.forEach((item, i) => {
          const angle = i / spec.missions.length * Math.PI * 2; const x = Math.cos(angle) * 4; const z = Math.sin(angle) * 3;
          const relic = new THREE.Mesh(new THREE.IcosahedronGeometry(0.72, 1), new THREE.MeshStandardMaterial({ color: [0x0f9f8f, 0x7c3aed, 0xf97316, 0x2563eb][i % 4], metalness: 0.22, roughness: 0.35 }));
          relic.position.set(x, 1.1, z); relic.userData = { targetId: item.id, relic: true }; relic.castShadow = true; scene.add(relic); clickables.push(relic);
          addBox(item.title.slice(0, 24), x, 0.28, z, 0x334155, [1.6, 0.35, 0.18], { targetId: item.id });
        });
      }
      currentApi = { scene, cube, frame, avatar, renderer, camera }; api.current = currentApi;
      const onPointer = (event: PointerEvent) => {
        const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(pointer, camera); const hit = raycaster.intersectObjects(clickables, false)[0]; if (!hit) return;
        if (spec.engine === "frame-builder" && hit.object.userData.targetId === "Build platform") {
          const material = mount.dataset.dragMaterial || mount.dataset.selectedMaterial || "wood";
          mount.dispatchEvent(new CustomEvent("edu-place-beam", { detail: { x: THREE.MathUtils.clamp(Math.round(hit.point.x), -3, 3), z: THREE.MathUtils.clamp(Math.round(hit.point.z), -1, 1), material } }));
          mount.dataset.dragMaterial = ""; return;
        }
        if (spec.engine === "frame-builder" && hit.object.userData.targetId === "Build platform") {
          const material = mount.dataset.dragMaterial || mount.dataset.selectedMaterial || "wood";
          mount.dispatchEvent(new CustomEvent("edu-place-beam", { detail: { x: THREE.MathUtils.clamp(Math.round(hit.point.x), -3, 3), z: THREE.MathUtils.clamp(Math.round(hit.point.z), -1, 1), material } }));
          mount.dataset.dragMaterial = ""; return;
        }
        if (hit.object.userData.cube) {
          const faceIndex = Math.floor((hit.face?.materialIndex ?? 0)); const selected = FACES[faceIndex] || "Front"; mount.dataset.selectedFace = selected; mount.dispatchEvent(new CustomEvent("edusphere-face", { detail: selected }));
        } else {
          const targetId = String(hit.object.userData.targetId || ""); mount.dataset.selectedObject = targetId; mount.dispatchEvent(new CustomEvent("edusphere-object", { detail: { targetId, angle: hit.object.userData.angle || "", material: hit.object.userData.material } }));
        }
      };
      renderer.domElement.addEventListener("click", onPointer); cleanupFns.push(() => renderer.domElement.removeEventListener("click", onPointer));
      if (spec.engine === "frame-builder") {
        const onDragStart = (event: PointerEvent) => {
          const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1); raycaster.setFromCamera(pointer, camera);
          const hit = raycaster.intersectObjects(clickables, false)[0]; const material = hit?.object.userData.material;
          if (material === "wood" || material === "steel") { mount.dataset.dragMaterial = material; renderer.domElement.setPointerCapture(event.pointerId); }
        };
        renderer.domElement.addEventListener("pointerdown", onDragStart); cleanupFns.push(() => renderer.domElement.removeEventListener("pointerdown", onDragStart));
      }
      if (spec.engine === "frame-builder") {
        const onDragStart = (event: PointerEvent) => {
          const rect = renderer.domElement.getBoundingClientRect(); pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1); raycaster.setFromCamera(pointer, camera);
          const hit = raycaster.intersectObjects(clickables, false)[0]; const material = hit?.object.userData.material;
          if (material === "wood" || material === "steel") { mount.dataset.dragMaterial = material; renderer.domElement.setPointerCapture(event.pointerId); }
        };
        renderer.domElement.addEventListener("pointerdown", onDragStart); cleanupFns.push(() => renderer.domElement.removeEventListener("pointerdown", onDragStart));
      }
      if (cube) {
        let dragging = false; let lastX = 0; let lastY = 0;
        const down = (event: PointerEvent) => { dragging = true; lastX = event.clientX; lastY = event.clientY; };
        const move = (event: PointerEvent) => { if (!dragging || !cube) return; cube.rotation.y += (event.clientX - lastX) * 0.012; cube.rotation.x += (event.clientY - lastY) * 0.012; lastX = event.clientX; lastY = event.clientY; };
        const up = () => { dragging = false; };
        renderer.domElement.addEventListener("pointerdown", down); renderer.domElement.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
        cleanupFns.push(() => { renderer.domElement.removeEventListener("pointerdown", down); renderer.domElement.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); });
      }
      const keys = new Set<string>(); const keyDown = (event: KeyboardEvent) => keys.add(event.key.toLowerCase()); const keyUp = (event: KeyboardEvent) => keys.delete(event.key.toLowerCase());
      window.addEventListener("keydown", keyDown); window.addEventListener("keyup", keyUp); cleanupFns.push(() => { window.removeEventListener("keydown", keyDown); window.removeEventListener("keyup", keyUp); });
      const moveBy = (event: Event) => { if (!avatar) return; const { dx, dz } = (event as CustomEvent<{dx:number;dz:number}>).detail; avatar.position.x = THREE.MathUtils.clamp(avatar.position.x + dx, -7, 7); avatar.position.z = THREE.MathUtils.clamp(avatar.position.z + dz, -6, 6); };
      mount.addEventListener("edu-move", moveBy); cleanupFns.push(() => mount.removeEventListener("edu-move", moveBy));
      const resize = () => { if (!currentApi) return; const width = Math.max(mount.clientWidth, 1); const height = Math.max(mount.clientHeight, 300); renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); };
      observer = new ResizeObserver(resize); observer.observe(mount); resize();
      const animate = () => {
        if (!currentApi) return;
        if (avatar) {
          const speed = 0.075; if (keys.has("w") || keys.has("arrowup")) avatar.position.z -= speed; if (keys.has("s") || keys.has("arrowdown")) avatar.position.z += speed;
          if (keys.has("a") || keys.has("arrowleft")) avatar.position.x -= speed; if (keys.has("d") || keys.has("arrowright")) avatar.position.x += speed;
          avatar.position.x = THREE.MathUtils.clamp(avatar.position.x, -7, 7); avatar.position.z = THREE.MathUtils.clamp(avatar.position.z, -6, 6);
          camera.position.x += (avatar.position.x - camera.position.x) * 0.018; camera.position.z += (avatar.position.z + 8 - camera.position.z) * 0.018; camera.lookAt(avatar.position.x, 1, avatar.position.z - 2);
        }
        renderer.render(scene, camera); raf = requestAnimationFrame(animate);
      }; animate();
    }).catch((error: unknown) => { if (mount) mount.dataset.webglError = "true"; setSceneError(error instanceof Error ? `3D scene failed to start: ${error.message}` : "3D scene failed to start. This game is not playable in this browser."); });
    return () => {
      cancelled = true; cancelAnimationFrame(raf); observer?.disconnect(); cleanupFns.forEach((cleanup) => cleanup());
      const cleanupApi = currentApi || api.current; cleanupApi?.scene.traverse((object) => {
        const mesh = object as Three.Mesh; mesh.geometry?.dispose(); const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        mats.forEach((material) => { (material as Three.Material & { map?: Three.Texture }).map?.dispose(); material.dispose(); });
      }); cleanupApi?.renderer.dispose(); mount.replaceChildren(); api.current = null;
    };
  }, [spec.engine, spec.missions]);

  useEffect(() => {
    const mount = host.current; const THREE = threeRef.current;
    if (!mount || !THREE || spec.engine !== "frame-builder" || !api.current?.frame) return;
    const group = api.current.frame;
    group.children.forEach((child) => { const mesh = child as Three.Mesh; mesh.geometry.dispose(); const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; materials.forEach((material) => material.dispose()); });
    group.clear();
    const material = new THREE.MeshStandardMaterial({ color: structure === "triangle" ? 0x0f9f8f : structure === "square" ? 0xd97706 : 0x9a6b3f, roughness: 0.65 });
    const deflected = structure === "square" && loadTest > 0;
    const pieces: Array<{ x: number; y: number; z?: number; angle: number; material?: "wood" | "steel" }> = structure === "triangle"
      ? [{ x: 0, y: 0.12, angle: Math.PI / 2 }, { x: -0.7, y: 1.2, angle: 0.52 }, { x: 0.7, y: 1.2, angle: -0.52 }]
      : structure === "square"
        ? [{ x: -1.3, y: 1.4, angle: deflected ? 0.12 : 0 }, { x: 1.3, y: 1.4, angle: deflected ? -0.12 : 0 }, { x: deflected ? 0.35 : 0, y: deflected ? 2.45 : 2.8, angle: Math.PI / 2 }, { x: 0, y: 0, angle: Math.PI / 2 }]
        : placedBeams.map((beam) => ({ x: beam.x, y: 0.42, z: beam.z, angle: beam.angle, material: beam.material }));
    for (const piece of pieces.slice(0, beams)) {
      const beamMaterial = piece.material === "steel" ? new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.65, roughness: 0.3 }) : material.clone();
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.8, 0.2), beamMaterial); beam.position.set(piece.x, piece.y, piece.z || 0); beam.rotation.z = piece.angle; beam.castShadow = true; group.add(beam);
    }
    material.dispose();
  }, [beams, loadTest, placedBeams, spec.engine, structure]);

  useEffect(() => {
    const mount = host.current; if (!mount) return;
    const onObject = (event: Event) => { const detail = (event as CustomEvent<{targetId: string; angle: string; material?: "wood" | "steel"}>).detail; setSelectedObject(detail.targetId); setAngleType(detail.angle); if (detail.material) { setSelectedMaterial(detail.material); mount.dataset.selectedMaterial = detail.material; } if (!explored.current.has(detail.targetId)) { explored.current.add(detail.targetId); setScore((scoreNow) => scoreNow + spec.scoring.exploration); } setNotice(`${detail.targetId} selected. Inspect it and use the mission controls.`); };
    const onFace = (event: Event) => { const face = (event as CustomEvent<string>).detail; setCubeFace(face); setNotice(`${face} face selected on the 3D cube. Rotate and inspect it.`); };
    const onPlace = (event: Event) => { const detail = (event as CustomEvent<{x:number;z:number;material:"wood"|"steel"}>).detail; setStructure("custom"); setBeams((count) => count + 1); setPlacedBeams((current) => [...current, { ...detail, angle: beamAngle }]); setLoadTest(0); setNotice(`${detail.material} beam placed. Add at least three pieces and one diagonal brace before testing the load.`); };
    mount.addEventListener("edusphere-object", onObject); mount.addEventListener("edusphere-face", onFace); mount.addEventListener("edu-place-beam", onPlace);
    return () => { mount.removeEventListener("edusphere-object", onObject); mount.removeEventListener("edusphere-face", onFace); mount.removeEventListener("edu-place-beam", onPlace); };
  }, [beamAngle, spec.engine, spec.scoring.exploration]);

  function classifyAngle(value: string) {
    if (!selectedObject) { setNotice("First explore and select a classroom object in the 3D scene."); return; }
    const missionText = `${mission.title} ${mission.objective} ${mission.target}`.toLowerCase();
    const requested = /\bacute\b/.test(missionText) ? "acute" : /\bobtuse\b/.test(missionText) ? "obtuse" : /\bright\b/.test(missionText) ? "right" : "";
    if (angleType === value && (!requested || requested === value)) advance(`${selectedObject}: ${value} angle found. ${mission.successFeedback}`);
    else { setNotice(`Look carefully at the highlighted corner of ${selectedObject}. Try another angle classification.`); setScore((scoreNow) => Math.max(0, scoreNow - 1)); }
  }
  function movePlayer(dx: number, dz: number) {
    host.current?.dispatchEvent(new CustomEvent("edu-move", { detail: { dx, dz } }));
  }
  function testFrame() {
    if (beams < 3) { setNotice("Add at least three beams before testing the structure."); return; }
    const stable = structure === "triangle" || structure === "custom" && placedBeams.length >= 3 && placedBeams.some((piece) => Math.abs(piece.angle) >= 0.3);
    if (stable) { advance(`The braced structure transfers the load through its sides and holds firm. ${mission.successFeedback}`); }
    else { setLoadTest((value) => value + 1); setNotice("The unbraced square shifts under the load. Add triangular bracing to make the frame stable, then test again."); setScore((scoreNow) => Math.max(0, scoreNow - 2)); }
  }
  function markCubeFace() {
    if (!cubeFace) { setNotice("Rotate the cube and click one of its visible faces first."); return; }
    if (!firstFace) { setFirstFace(cubeFace); setNotice(`${cubeFace} face marked. Rotate the cube and click the face you think is opposite.`); return; }
    const requiredPair = FACE_PAIRS[missionIndex % FACE_PAIRS.length];
    const targetCorrect = firstFace === requiredPair[0] && cubeFace === requiredPair[1] || firstFace === requiredPair[1] && cubeFace === requiredPair[0];
    if (OPPOSITES[firstFace] === cubeFace && targetCorrect) { advance(`${firstFace} and ${cubeFace} are opposite faces. ${mission.successFeedback}`); }
    else if (OPPOSITES[firstFace] === cubeFace) { setNotice(`That is an opposite pair, but this mission is checking the ${requiredPair.join(" and ")} faces. Inspect and compare those faces.`); setFirstFace(""); }
    else { setNotice(`${firstFace} and ${cubeFace} touch along an edge. Choose a face on the other side.`); setFirstFace(""); }
  }
  function completeExpedition() {
    if (!selectedObject) { setNotice("Click a glowing concept artifact in the 3D world to discover it."); return; }
    if (selectedObject !== mission.id) { setNotice("That artifact belongs to another mission. Find the glowing object for this mission."); return; }
    advance(`${mission.title} discovered. ${mission.successFeedback}`, spec.scoring.correctInteraction + spec.scoring.exploration);
  }
  function placeStructure(value: number) { setStructure(value === 3 ? "triangle" : "square"); setBeams(value); setPlacedBeams([]); setLoadTest(0); setNotice(value === 3 ? "A triangular brace is assembled. Apply a load and observe the force path." : "A square frame is assembled without a diagonal brace. Apply a load and observe how it deforms."); }
  function placeBeamByButton() { host.current?.dispatchEvent(new CustomEvent("edu-place-beam", { detail: { x: (placedBeams.length % 3) - 1, z: 0, material: selectedMaterial } })); }
  function selectBeamMaterial(material: "wood" | "steel") { setSelectedMaterial(material); if (host.current) host.current.dataset.selectedMaterial = material; }

  return <div className="gf-player gf-immersive-player">
    <div className="gf-player-top"><span>Mission {Math.min(missionIndex + 1, spec.missions.length)} of {spec.missions.length} · {spec.gameCategory.replaceAll("-", " ")}</span><strong>Score {score}</strong><button type="button" onClick={() => { setMissionIndex(0); setScore(0); setComplete(false); setBeams(0); setPlacedBeams([]); setStructure("custom"); setLoadTest(0); setSelectedObject(""); setFirstFace(""); setCubeFace(""); explored.current.clear(); setNotice("Mission restarted. Explore the 3D world."); }}>Restart</button></div>
    <div className="gf-progress"><span style={{ width: `${(complete ? 1 : missionIndex / spec.missions.length) * 100}%` }}/></div>
    <div className="gf-game-design"><strong>{spec.designDocument.storyline}</strong><span>{spec.designDocument.world}</span></div>
    <div className="gf-3d-stage gf-real-game-stage" ref={host} aria-label={`Interactive Three.js ${spec.gameCategory.replaceAll("-", " ")} game`} />
    {sceneError && <p className="gf-error" role="alert">{sceneError} The game is not marked playable until its Three.js scene loads.</p>}
    <div className="gf-runtime-controls">
      <div><small>Current mission</small><h3>{mission?.title || "All missions complete"}</h3><p>{mission?.objective || spec.completion.winCondition}</p><p className="gf-hint">{notice}</p></div>
      {spec.engine === "angle-hunt-classroom" && <div className="gf-action-row"><span>WASD / arrow keys or the pad to explore · click an object to inspect its highlighted corner</span><div className="gf-movement-pad"><button type="button" aria-label="Move forward" onClick={() => movePlayer(0, -0.8)}>↑</button><button type="button" aria-label="Move left" onClick={() => movePlayer(-0.8, 0)}>←</button><button type="button" aria-label="Move back" onClick={() => movePlayer(0, 0.8)}>↓</button><button type="button" aria-label="Move right" onClick={() => movePlayer(0.8, 0)}>→</button></div>{["acute", "right", "obtuse"].map((angle) => <button type="button" key={angle} onClick={() => classifyAngle(angle)}>{angle} angle</button>)}</div>}
      {spec.engine === "frame-builder" && <div className="gf-action-row"><span>Drag a beam onto the platform or select a material and click to place it. Rotate a piece for diagonal bracing.</span><button type="button" className={selectedMaterial === "wood" ? "is-active" : ""} onClick={() => selectBeamMaterial("wood")}>Select wood beam</button><button type="button" className={selectedMaterial === "steel" ? "is-active" : ""} onClick={() => selectBeamMaterial("steel")}>Select steel beam</button><button type="button" onClick={() => setBeamAngle((angle) => angle ? 0 : 0.52)}>Rotate next beam</button><button type="button" onClick={placeBeamByButton}>Place selected beam</button><button type="button" onClick={() => placeStructure(4)}>Compare square</button><button type="button" onClick={() => placeStructure(3)}>Compare triangle</button><button type="button" onClick={testFrame}>Apply load</button><span>{placedBeams.length || beams} beams · {structure} construction</span></div>}
      {spec.engine === "opposite-faces-cube" && <div className="gf-action-row"><span>Drag to rotate. Click a visible face on the cube; selected face: {cubeFace || "none"}. First marked: {firstFace || "none"}.</span><button type="button" onClick={markCubeFace}>{firstFace ? "Check selected opposite face" : "Mark selected face"}</button></div>}
      {spec.engine === "concept-expedition" && <div className="gf-action-row"><span>Move with WASD or the pad, then click this mission’s glowing concept artifact to collect it.</span><div className="gf-movement-pad"><button type="button" aria-label="Move forward" onClick={() => movePlayer(0, -0.8)}>↑</button><button type="button" aria-label="Move left" onClick={() => movePlayer(-0.8, 0)}>←</button><button type="button" aria-label="Move back" onClick={() => movePlayer(0, 0.8)}>↓</button><button type="button" aria-label="Move right" onClick={() => movePlayer(0.8, 0)}>→</button></div><button type="button" onClick={completeExpedition}>Collect selected discovery</button></div>}
    </div>
    {complete && <div className="gf-feedback is-correct" role="status"><strong>Mission chain complete · {score} points</strong><p>{spec.completion.winCondition}</p><p>Learning outcomes achieved through {spec.missions.length} gameplay missions.</p></div>}
  </div>;
}
