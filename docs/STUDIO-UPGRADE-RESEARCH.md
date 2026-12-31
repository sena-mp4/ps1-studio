# PS1 Studio — 3D Modeling, Animation & Look-Dev Upgrade Research (v3.1 Blueprint)

## 1. Executive Summary

`ps1-studio` already runs a deterministic Three.js + Playwright + FFmpeg pipeline (`270x480` internal -> 4x nearest upscale to `1080x1920`, pre-CRT selective bloom, Bayer 4x4 dithering, ElevenLabs `/with-timestamps` TTS). The **highest-leverage upgrades** for elevating character beauty, animation quality, and asset craft while keeping **100% deterministic `window.seek(t)`** and **Windows-friendly open-source tooling** are:

1. **Native `sculta-mcp` (`wrong-nebula/sculta` v0.6.0)** — already installed locally alongside `bonedry`, `hullyeah`, `jolteon`, `rootcause`, and `clipen` in `C:\Users\casa\.local\bin\`.
2. **Skinned-Mesh + Bone-Driven Character Architecture** (`THREE.SkinnedMesh` + `CCDIKSolver` / custom analytical two-bone IK + `@pixiv/three-vrm` optional external avatar slot).
3. **Timestamp-Driven Visemes + Morph Targets** (bridging existing ElevenLabs character timestamps or offline `rhubarb-lip-sync` to blendshape mouth targets instead of coarse jaw scaling).
4. **Deterministic Fixed-Step Physics & Secondary Motion** (keeping our pure Verlet cloth/ropes for guaranteed `seek(t)` parity, optionally adding `@dimforge/rapier3d-deterministic-compat` only for rigid-body debris bursts).

---

## 2. Sculta MCP Setup & Versioning Guide

### Official Binary Detected (Case A)
- **Executable:** `C:\Users\casa\.local\bin\sculta-mcp.exe` (`sculta-mcp 0.6.0`, MIT, pure Rust, zero GPU required, ~0.5 ms cold eval).
- **Backup Created:** `C:\Users\casa\.gemini\config\mcp_config.json.bak`
- **Active Config:** `C:\Users\casa\.gemini\config\mcp_config.json` (note: reload/restart Antigravity window to mount newly registered MCP tools; for strict per-project isolation, the `wrong-3d-engine` skill also documents `.agents/mcp_config.json` with `--root .`).

```json
{
  "mcpServers": {
    "sculta": {
      "command": "C:\\Users\\casa\\.local\\bin\\sculta-mcp.exe",
      "args": ["--root", "C:\\dev\\ps1-studio"]
    }
  }
}
```

### Exposed MCP Tools (4 Tools, ~800 Tokens Total)
| Tool | Purpose |
| :--- | :--- |
| `eval` | Runs transactional Sculta-Pipe (`strict=true` auto-rollbacks broken/non-manifold edits), checks `WT=ok NM=0 B=0`, returns bbox/volume/tags diff, optional `out[]` `.glb`/`.png` export. |
| `inspect` | Scene invariants, per-part feature tags, `--lint` contact/thin-wall critique, and language spec lookup (`patterns`, `deform`, `curves`, `uv`, `remesh`, `scene`, `stdlib`, `limits`). |
| `tx` | Copy-on-write snapshot transactions (`checkpoint`, `rollback`, `undo`, `reset`). |
| `export` | Exports `.glb`, `.step`, `.3mf`, `.stl`, `.obj`, `.svg`, `.blend`, or studio `.png` previews (`quad|front|back|right|left|top|iso`, `shaded|section|wire|scale`). |

### Repo Versioning Convention
- **Always commit parametric `.sculta` recipes under `assets/sculta/<name>.sculta`** so geometry stays editable and diffable in Git.
- Export validated watertight meshes (`WT=ok NM=0 B=0`, `<= 1.2 MB`) to `public/models/<name>.glb`.
- **Smoke-Test Result (Live Stdio JSON-RPC):**
  - `initialize` -> `sculta-mcp 0.6.0`, protocol `2024-11-05`
  - `tools/list` -> `eval`, `inspect`, `tx`, `export`
  - `tools/call` (`eval` beveled box) -> `OK [0.55ms] parts=1 V=24 F=26 WT=ok NM=0 B=0 g=0 vol=0.986`

---

## 3. Research Findings by Pillar

### A. 3D Modeling, Sculpting & Conditioning
| Tool / Library | License | Strength | Determinism / Windows Notes |
| :--- | :--- | :--- | :--- |
| **`sculta` / `sculta-mcp` (`0.6.0`)** | MIT | Ultra-fast pure-Rust CSG/loft/tube/extrude CAD engine with strict watertight checks & zero-GPU previews | **Perfect** — local `.exe`, 15 ms cold start, deterministic |
| **`hullyeah` / `hullyeah-mcp` (`0.4.0`)** | MIT | Local Rust mesh conditioner, QEM decimator, UV atlas packer, LOD, convex hulls | **Perfect** — already installed in `C:\Users\casa\.local\bin\` |
| **`rootcause` (`0.1.0`)** | MIT | Local Rust procedural flora, terrain, erosion, biomes | **Perfect** — already installed locally; ideal for organic gnarled oaks & moss |
| **`clipen` (`0.6.0`)** | MIT | Headless 2D vector / SVG / DXF / profile generator feeding Sculta extrusions | **Perfect** — already installed locally |
| **`three-subdivide` (`LoopSubdivision`)** | MIT | Runtime/build-time Loop subdivision on `BufferGeometry` with UV smoothing and edge preservation | **High** — pure JS, great for softening organic silhouettes |
| **`three-bvh-csg` + `three-mesh-bvh`** | MIT | Fast BVH-accelerated booleans, raycasting, terrain ground-snap, and camera-vs-prop occlusion checks | **High** — ideal for zero-clipping camera/clutter safety gates |
| **`@pixiv/three-vrm`** | MIT | Industry-standard VRM 0.x/1.0 humanoid loader, facial expressions, and modular Spring Bones | **High** — enables authoring hero avatars in VRoid Studio (free) with baked smooth topology |
| **Blender Headless / `blender-mcp`** | GPL / MIT wrappers | Unbeatable organic character sculpting, Retopo, UV unwrap, AO baking, Weight Painting | Heavy (~1.3s cold start, large install); best as offline asset author, not render runtime |
| **`jolteon` / `jolteon-mcp` (`0.1.0`)** | MIT | Local OpenPBR CPU/Vulkan path-tracer for offline texture/look-dev reference renders | **Perfect** — great for baking albedo/AO look-dev sheets |

### B. 3D Animation, Rigging & Expressive Acting
| Tool / Library | License | Strength | Determinism / Windows Notes |
| :--- | :--- | :--- | :--- |
| **`bonedry` (`0.2.0`)** | MIT | Local Rust headless rigging, kinematics, XPBD cloth, procedural animation | **Perfect** — already installed locally; natural companion to `sculta` |
| **Three.js `CCDIKSolver` (core addon)** | MIT | Built-in IK solver on `THREE.SkinnedMesh` for exact foot-planting and hand-on-prop contact | **Deterministic** when solved from pure pose targets per `seek(t)` |
| **Two-Bone Analytical IK (custom pure TS)** | In-house | Zero-iteration exact arm/leg bend (eliminates knee popping, zombie arms, and rifle grip drift) | **100% deterministic**, pure math, <100 LOC |
| **Mixamo + Single-GLB NLA Packing** | Free (embedded use) | High-craft mocap cycles (`Idle`, `Walk`, `Aim`, `Smash`, `Sit`, `Collapse`) via `AnimationMixer.setTime(t)` | **100% deterministic** when driven with `mixer.setTime(t)` (never `clock.getDelta()`) |
| **`@pixiv/three-vrm-animation` + `vrm-mixamo-retarget`** | MIT | Retarget Mixamo motion clips cleanly onto VRM humanoid avatars | **High** — zero clipping on properly weighted character rigs |
| **Rhubarb Lip Sync** | MIT | Offline CLI converting MP3/WAV narration -> Preston Blair viseme cues (`A–H`, `X`) JSON | **100% deterministic**, Windows binary available, zero API credits |
| **`wawa-lipsync`** | MIT | Real-time Web Audio API viseme analyzer | Great for live preview; **less suitable** for headless `seek(t)` than ElevenLabs char timestamps or Rhubarb |
| **`threeZboingZboing` / Wiggle Bones** | MIT | Spring-damper secondary motion for hair/cloak bone chains | Must be baked or evaluated deterministically by stepping from fixed `t=0` seed |
| **`@dimforge/rapier3d-deterministic-compat`** | Apache-2.0 | Bit-reproducible WASM rigid-body physics (tumbling bone dice, debris collapse) | **Deterministic** via fixed-step accumulator (heavy WASM payload vs. custom pure TS physics) |

### C. Look-Dev, Shaders & Cinematography (Under the PS1 Lens)
| Tool / Library | License | Strength | Notes |
| :--- | :--- | :--- | :--- |
| **`postprocessing` (PMNDRS) + `n8ao`** | Zlib / MIT | Merged uber-shader passes: `N8AO` grounding contact shadows, selective luminance `Bloom`, custom Bayer/CRT `Effect` | Bigger payoff than raw multi-pass `EffectComposer`; preserves retro crispness |
| **Three.js `CatmullRomCurve3` + FOV Rig** | MIT | Smooth spline camera rails with deterministic `getPointAt(u)` + rack-focus / handheld shake noise seeded by `t` | Zero extra bundle weight; fits our pure `cameraDirector.ts` |
| **Theatre.js** | MIT | Browser GUI timeline/keyframe curve editor for authoring cinematic shots and exporting JSON tracks | Optional authoring tool — JSON tracks stay 100% deterministic in `seek(t)` |
| **Camera-Controls** | MIT | Interactive framing/orbit helper for dev preview mode (`npm run dev`) | Dev-only UX win; keep production shots pure function of `t` |
| **Planar Reflections (`Reflector` / custom RT)** | MIT / In-house | Low-res puddle and floating-water mirror reflections under the PS1 lens | Already implemented in `src/engine/planarReflection.ts` |
| **GPU-Friendly Instanced Clutter + `three-mesh-bvh`** | MIT | Poisson-disk forest floor clutter with value variation and strict camera-near-clip culling | Eliminates lens-hugging boulders/grass permanently |

---

## 4. Ranked Recommendations Matrix

### Tier 1 — Immediate High-Impact Wins (Low Risk, Zero Pipeline Rewrite)
1. **Use `sculta-mcp` + `rootcause` + `hullyeah` CLIs together** for hero props, organic gnarled wood/creatures, and clean LOD/decimation.
2. **Add pure Two-Bone Analytical IK + Hand-Socket Parenting** in TypeScript so hands *always* lock to rifles, spears, rocks, and props (zero floating weapons, zero zombie arms).
3. **Adopt `three-mesh-bvh` for automated geometry checks** (camera-path clearance, clutter-to-lens exclusion, and optional ground-height snapping in tests).
4. **Upgrade ElevenLabs timestamps -> Viseme Morph Targets** (or offline `rhubarb-lip-sync` JSON sidecar) for crisp synced speech without spending extra API credits.

### Tier 2 — Game-Changer Studio Architecture (Medium Effort, Massive Visual Jump)
1. **Move Hero Characters to Properly Weighted `THREE.SkinnedMesh` (VRoid/`.vrm` via `@pixiv/three-vrm` OR `bonedry`-rigged `.glb`)** — permanently eliminates detached limbs, puppet-joint outline rings, and dress/thigh clipping through continuous skinning + bone weights.
2. **Author Reusable Action Library via Mixamo `.glb` Clips + `AnimationMixer.setTime(t)`** — replaces procedural sine-wave walks/swings with cinematic mocap weight while preserving exact `window.seek(t)` determinism.
3. **Bake Ambient Occlusion + Hand-Painted 256×256/512×512 PS1 Textures via `jolteon` / Blender offline** so lighting reads like *Silent Hill 2* / *RE4* even under `270x480` quantization.

### Tier 3 — Experimental Polish (High Flair, Optional)
1. **`postprocessing` + `N8AO`** merged into our existing Bayer + pre-CRT bloom + Light CRT pass for richer contact shadows at the feet and inside stone crevices.
2. **`@dimforge/rapier3d-deterministic-compat`** fixed-step baking for tumbling dice, shattering wood splinters, and construct collapse debris.
3. **Theatre.js JSON Track Export** for visually tweaking tricky horror dolly-zooms and cuts inside `npm run dev`.

---

## 5. Recommended Next 3-Slice Roadmap (Preserving Cached Female Audio)

- **Slice A (v3.2 — Rigged Hero & NPCs):** Import a gothic female stylized presenter (`.vrm` or `bonedry`-rigged `SkinnedMesh` matching the 1:1 bob/dress reference) plus a rigged masculine silhouette template sharing Mixamo clips (`Idle`, `Sit`, `Walk`, `Aim`, `Swing`, `Collapse`) driven strictly via `mixer.setTime(t)`. Keep existing ElevenLabs MP3 cache untouched (`apiCalls=0`).
- **Slice B (v3.3 — Audio-Free Lip-Sync + Grounded Contact AO):** Generate deterministic Rhubarb viseme cues locally from the cached `.wav`/`.mp3` beats (or map ElevenLabs `timings.json` char alignment to vowel/consonant visemes) + integrate `N8AO` / pre-CRT bloom pass tuning.
- **Slice C (v3.4 — Organic World & Destructible Props):** Replace remaining box-based props with `sculta` + `rootcause` + `hullyeah` pipelines and bake deterministic fixed-step debris trajectories into JSON sidecars for zero-cost `seek(t)` playback.

---

## 6. Licensing & Compliance Notes
- All recommended core packages (`sculta`, `hullyeah`, `bonedry`, `rootcause`, `clipen`, `jolteon`, `three-subdivide`, `three-mesh-bvh`, `three-bvh-csg`, `@pixiv/three-vrm`, `rhubarb-lip-sync`, `wawa-lipsync`, `Theatre.js`, `camera-controls`) are **MIT** (or **Apache-2.0** for `rapier3d`, **Zlib** for `postprocessing`).
- Avoid **GSAP** if strict MIT/Apache-only compliance is required (its standard license has commercial SaaS caveats).
- **Determinism Rule:** Any physics, spring bone, or `AnimationMixer` update MUST compute deterministically from `tSec` (via fixed-step reset/bake or `setTime(t)`), never accumulating drift from `requestAnimationFrame` delta.
