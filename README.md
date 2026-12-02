# A4 Auto Editor — V2 Ultra

Upload a video, tap a **template** or flip the **effect switches**, write **one text prompt**, and get an advanced automatically-edited video — Adobe-animation style motion graphics, 3D-feel zoom, auto curves (easing), 3D cuts, glitch visuals, spread-out motion, velocity ramps, and generated sound effects. No paid APIs. Render engine: **FFmpeg**.

Inspired by the public GitHub text-to-video editing approach (best ideas mixed together):
- **OpenMontage-style pipeline** — your prompt is parsed into an *edit plan* (shown to you before/while rendering).
- **HyperFrames / Remotion-style motion graphics** — animated big title in the first 2 seconds, eased zoom/pan/scale, transitions.
- **FFmpeg** does the actual rendering on the server.

## How to use (simple)
1. **Upload** a video (mp4 / mov / mkv / webm).
2. **Tap a template** (one tap applies its full settings), and/or flip the **effect switches** ON/OFF — whatever is ON will be in your edit.
3. Or just write a **prompt**, e.g.
   `ultra horror, spread out, glitch, big title "7 Miles High", hard cut at 3 seconds, sound effects`
4. Set duration (default 20s) and format (Vertical 9:16 default, 16:9, 1:1).
5. Click **Preview Edit Plan** to see what the editor understood, then **Edit My Video** → **Download**.

## Templates (V2 — one-tap ready edits)
| Template | What it does |
|---|---|
| 👹 Ultra 3D Horror | Maximum horror: 3D zoom, RGB glitch pulses, film grain, dark vignette, flash + shake, 3D cut at 3s, whoosh + bass hit + riser |
| 🤡 Clown Horror Hook | Scary hook in first 2s, hard 3D cut at 3s, bass hit, flash + shake |
| 📱 Phone 3D Showcase | Slow 3D-feel rotate + perspective zoom, clean grade, animated product title, whoosh + hit — for phone/product videos |
| 🌌 Spread Out Reveal | Starts tight/close, then spreads out to the full wide frame on a smooth auto curve; cinematic + whoosh |
| 📺 Glitch RGB | RGB-split glitch pulses, film grain, snappy zoom, shake, whoosh + bass hit |
| 🎬 Cinematic Ultra | Cinematic grade + grain + vignette, slow cinematic-curve zoom, whoosh |
| 🎮 Gaming Rage | Fast pace, glitch hits, flash, shake, 3D cut, full SFX |
| ⚡ Velocity / Speed Ramp | Velocity edit: normal → 2x fast punch (40–70%) → normal, snappy-curve zoom, whoosh + hit |

Templates are also available via `GET /api/templates` (id, name, description, full settings), and a prompt can request one: `template glitch rgb`, or just include the template name.

## Effect switches (V2 — every switch really changes the render)
- **3D Effects** — 3D-feel zoom (`zoompan`) / showcase `rotate`.
- **Glitch / RGB Split** — `rgbashift` channel split enabled in short pulses: at the cut point and every ~2.5s.
- **Film Grain** — animated temporal noise (`noise=alls=12:allf=t`).
- **Vignette + Dark** — `vignette` + dark edges (horror mood; cinematic grade includes it too).
- **Light Flash** — white `drawbox` flash on the cut (or at the start if there is no cut).
- **Shake** — micro-rotate jitter burst on the cut (subtle continuous shake if there is no cut).
- **Motion** — Move Forward (zoom in), Move Back (zoom out), **Spread Out** (zoom-out reveal: starts at 1.6x close, eases to full frame), Pan Left / Pan Right (zoomed pan) — all shaped by the selected auto curve.
- **Auto Curves** — easing curves on zoom/pan/scale/rotate: `Smooth` (sine ease-in-out), `Snappy` (exponential ease-out), `Cinematic Slow` (gentle sine).
- **3D Cuts** — video split at the cut point, rejoined with `xfade` (`zoomin`, or `radial` / `squeezev` via prompt).
- **Sound Effects** — per-effect toggles: **whoosh** (filtered noise sweep), **bass hit** (55 Hz decaying sine), **riser** (rising tone before the cut) — all synthesized with FFmpeg, mixed in at the cut; works even if the source video is silent (output gets an SFX audio track).
- **Speed** — Normal / Slow Motion (0.75x) / Fast (1.25x) / **Velocity Ramp** (segmented: 0–40% normal, 40–70% at 2x via `setpts`/`atempo`, 70–100% normal; video + audio).

## Presets (V1, still working)
| Preset | What it does |
|---|---|
| ⭐ Advanced Pro | Everything on: cinematic grade, 3D zoom, auto curves, 3D cut at 3s, whoosh+riser+bass-hit SFX, flash+shake, sharpen, title hook |
| 📱 Phone 3D Showcase | Slow 3D-feel rotate + perspective zoom, clean grade, animated product title, whoosh + hit SFX |
| 🎬 Cinematic | Film grade, vignette, smooth-curve zoom, fades |
| 🔍 3D Zoom | Snappy-curve 3D zoom punch-in, sharpen, whoosh |
| 🤡 Clown / Horror Hook | Dark grade, hook title, 3D cut + bass hit + flash/shake at 3s |
| 🎮 Gaming Montage | Fast pace, sharpen, 3D cut, whoosh+hit |
| ✨ Clean Minimal | Clean grade, title, smooth curves, fades |

## Prompt keywords
`ultra, horror, cinematic, glitch, rgb, grain, vignette, spread out, move forward, move back, pan left, pan right, shake, flash, 3d zoom, 3d cut, hard cut at 3 seconds, slow motion, fast, velocity / speed ramp, rotate, perspective, sharpen, sound effects, whoosh, riser, bass hit, auto curves (smooth/snappy/cinematic), template <name>`, and a title in quotes: `big title "My Title"`. When several motions are requested, the earliest one in the prompt is the main motion and the rest are noted in the plan.

## API
- `GET /api/health` → `{ ok, app, version: "2.0", ffmpeg, font, presets, templates: 8, effects: [...] }`
- `GET /api/templates` → `{ templates: [{ id, name, icon, description, preset, settings }] }`
- `POST /api/plan` (JSON: `prompt`, `preset`, `template`, effect fields) → parsed edit plan
- `POST /api/edit` (multipart: `video` file + `prompt`, `preset`, `template`, `duration`, `format`, `curve`, `autoCurves`, `threeDCut`, `motion`, `speed`, and effect booleans `fx3d, glitch, grain, vignette, flash, shake, sfx, sfxWhoosh, sfxHit, sfxRiser`) → `{ jobId, plan }`
- `GET /api/jobs/:id` → job status / output
- `GET /outputs/<file>` → download the edited mp4

## Run locally
```bash
npm start          # no dependencies to install — Node built-ins only
# open http://localhost:3000
```
Requires Node ≥ 18 and **FFmpeg + ffprobe on PATH**.

## Deploy on Railway (important: FFmpeg)
The app needs FFmpeg in the cloud image. Railway's default Nixpacks Node image may **not** include it. Options:
- Add a `nixpacks.toml`:
  ```toml
  [phases.setup]
  aptPkgs = ["ffmpeg"]
  ```
  (or nixPkgs = ["ffmpeg"]), **or**
- Use a Dockerfile based on `node:20` with `RUN apt-get update && apt-get install -y ffmpeg fonts-dejavu-core`.
Check `GET /api/health` after deploy — `ffmpeg` must be `true` and `version` should be `"2.0"`.
Uploads/outputs are stored on local disk (`uploads/`, `outputs/`) and are **ephemeral** on most cloud hosts — download your edited video promptly; add a volume/object storage for permanence.

## Limitations (honest)
- This is **not** Adobe After Effects/Premiere and does not use their templates or true 3D models — "3D" effects are 2.5D (eased zoom/pan/rotate + xfade zoom transitions) rendered by FFmpeg, which is how the free GitHub editors work too.
- Full speech-to-text **captions** are not generated (no transcription engine / paid API included). The prompt keyword is noted in the plan and the animated title card is rendered; adding Whisper is a future upgrade.
- One cut point (the main cut, default 3s) gets the 3D-cut/SFX/flash treatment per render. The velocity ramp is a 3-segment ramp (not per-frame continuous), and it is skipped when a 3D cut is also used.
- Glitch is applied as timed pulses, not a constant shift (a constant RGB shift looks like a broken file, not an edit).
- Rendering is CPU-based; long/large videos are slower on small cloud plans. Film grain increases output file size.
