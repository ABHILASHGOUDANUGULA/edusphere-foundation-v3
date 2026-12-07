# Game Factory architecture change

## What changed

The previous generator stored a list of questions and used a Three.js canvas to display floating answer cards. That made a question activity look like a 3D game. New generations now require a versioned immersive design document, chapter outcome mapping, mission progression, an implemented engine, controls, scoring, and win conditions. The strict validator rejects quiz-shaped output from the immersive generation route.

The app uses the Three.js dependency already installed in this project. The runtime now has four procedural scene engines:

- **Angle Hunt classroom:** classroom props, a movable player, keyboard and on-screen movement, inspectable angle objects, and classification missions.
- **Frame Builder:** construction controls place actual 3D beams, with square-vs-triangle comparison, a load response, scoring, and retry.
- **Opposite Faces Detective:** a labeled 3D cube that can be rotated by pointer, faces selected on the cube itself, and staged opposite-pair missions.
- **Concept Expedition:** a 3D space with mission-specific artifacts to find and collect.

Generated design documents are visible with each saved game. Existing question-based records still load as **Quiz activity** and do not display a fake Three.js answer-card scene. For a legacy 3D quiz, **Upgrade to playable 3D** asks the configured AI to redesign it from its chapter and saves the result as a new game version; the earlier version row is retained.

## Important setup

Game generation and per-idea status tracking still rely on the existing Supabase tables and policies. In particular, `supabase/migrations/0014_game_idea_jobs.sql` must be present in the connected database for idea-level status and retries. This workspace has no connected database, so migration state and live AI generation were not verified here. Do not re-run SQL against production without checking the live migration/table state first.

The implemented set is deliberately limited to gameplay engines that exist in code. The category vocabulary also names simulation, physics, 2D arcade/puzzle, and interactive model activities, but those categories are not yet generated as native games. The app does not label a quiz as one of those types. Three.js is used directly; React Three Fiber, Drei, and Rapier were not installed. The frame load response is a small deterministic learning simulation, not a general rigid-body physics engine.

## Verification limits

Automated tests check category/engine matching, mission structure, full outcome-to-mission mapping, legacy quiz classification, and rejection of question-only immersive specs. TypeScript, lint, and build checks pass. A headless Edge play-through verified the Angle Hunt WebGL scene, clicking three classroom objects, angle classification, mission progression, and completion. The browser run for Frame Builder and Opposite Faces did not complete, so those controls still need a play test in the user's browser.
