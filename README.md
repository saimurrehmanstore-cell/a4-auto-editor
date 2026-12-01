# A4 Auto Editor

Upload a video, write **one text prompt**, and get an advanced automatically-edited video — Adobe-animation style motion graphics, 3D-feel zoom, auto curves (easing), 3D cuts, and generated sound effects. No paid APIs. Render engine: **FFmpeg**.

Inspired by the public GitHub text-to-video editing approach:
- **OpenMontage-style pipeline** — your prompt is parsed into an *edit plan* (shown to you before/while rendering).
- **HyperFrames / Remotion-style motion graphics** — animated big title in the first 2 seconds, eased zoom/pan/scale, transitions.
- **FFmpeg** does the actual rendering on the server.

## How to use (simple)
1. **Upload** a video (mp4 / mov / mkv / webm).
2. Pick a **style preset** and/or write a **prompt**, e.g.
   `make it cinematic, 3d zoom on face, hook in first 2 seconds, big title "7 Miles High", hard cut at 3 seconds, slow motion, sound effects`
3. Set duration (default 20s) and format (Vertical 9:16 default, 16:9, 1:1).
4. Click **Preview Edit Plan** to see what the editor understood, then **Edit My Video** → **Download**.

## Presets
| Preset | What it does |
|---|---|
| ⭐ Advanced Pro | Everything on: cinematic grade, 3D zoom, auto curves, 3D cut at 3s, whoosh+riser+bass-hit SFX, flash+shake, sharpen, title hook |
| 📱 Phone 3D Showcase | Slow 3D-feel rotate + perspective zoom, clean grade, animated product title, whoosh + hit SFX — for phone/product videos |
| 🎬 Cinematic | Film grade, vignette, smooth-curve zoom, fades |
| 🔍 3D Zoom | Snappy-curve 3D zoom punch-in, sharpen, whoosh |
| 🤡 Clown / Horror Hook | Dark grade, hook title, 3D cut + bass hit + flash/shake at 3s |
| 🎮 Gaming Montage | Fast pace, sharpen, 3D cut, whoosh+hit |
| ✨ Clean Minimal | Clean grade, title, smooth curves, fades |

## Advanced features (A to Z)
- **Auto Curves / 3D curves** — easing curves applied to zoom, pan, scale and rotate animations: `Smooth` (sine ease-in-out), `Snappy` (exponential ease-out), `Cinematic Slow` (gentle sine). Implemented as easing expressions inside FFmpeg `zoompan`/`rotate`.
- **Sound Effects (auto-generated, no files needed)** — synthesized with FFmpeg lavfi and mixed in at the cut point: **whoosh** (filtered noise sweep), **bass hit / drop impact** (55 Hz decaying sine), **riser** (rising tone before the cut). Works even if the source video has **no audio** — the output then gets an SFX audio track.
- **3D Cuts** — the video is split at the cut point and rejoined with an `xfade` transition (`zoomin`, or `radial` / `squeezev` if your prompt asks) for a zoom/perspective-feel cut.
- **Animations** — animated title entrance (slides in, first 2s), white **flash + shake** impact on the cut, fade in/out, speed changes (slow-mo 0.75x / fast 1.25x), speed-ramp keyword support.
- **Grades & motion** — cinematic/horror color grade + vignette, sharpen, 3D-feel zoom (`zoompan`), slow showcase **rotate** for phone/product videos.
- **Audio** — `loudnorm` loudness normalization mixed with SFX; silent sources handled gracefully.

## API
- `GET /api/health` → `{ ok, ffmpeg, font, presets }`
- `POST /api/plan` (JSON: `prompt`, `preset`, `curve`, `autoCurves`, `sfx`, `threeDCut`) → parsed edit plan
- `POST /api/edit` (multipart: `video` file + `prompt`, `preset`, `duration`, `format`, `curve`, `autoCurves`, `sfx`, `threeDCut`) → `{ jobId, plan }`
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
Check `GET /api/health` after deploy — `ffmpeg` must be `true`.
Uploads/outputs are stored on local disk (`uploads/`, `outputs/`) and are **ephemeral** on most cloud hosts — download your edited video promptly; add a volume/object storage for permanence.

## Limitations (honest)
- This is **not** Adobe After Effects/Premiere and does not use their templates or true 3D models — "3D" effects are 2.5D (eased zoom/pan/rotate + xfade zoom transitions) rendered by FFmpeg, which is how the free GitHub editors work too.
- Full speech-to-text **captions** are not generated (no transcription engine / paid API included). The prompt keyword is noted in the plan and the animated title card is rendered; adding Whisper is a future upgrade.
- One cut point (the main cut, default 3s) gets the 3D-cut/SFX/flash treatment per render.
- Rendering is CPU-based; long/large videos are slower on small cloud plans.
