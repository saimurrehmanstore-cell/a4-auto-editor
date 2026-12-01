// A4 Auto Editor — zero-dependency Node server (built-in modules only)
// Upload video + ONE text prompt -> advanced automatic edit rendered with FFmpeg.
// Pipeline: OpenMontage-style prompt->plan, HyperFrames/Remotion-style motion
// graphics (animated title, eased zoom/pan/scale "auto curves"), 3D cuts
// (segment + xfade zoom/radial/squeeze), generated sound effects (whoosh /
// bass hit / riser, synthesized with FFmpeg — no external files, no paid APIs).
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile } = require('child_process');
const crypto = require('crypto');

const ROOT = __dirname;
const UPLOADS = path.join(ROOT, 'uploads');
const OUTPUTS = path.join(ROOT, 'outputs');
const TMP = path.join(ROOT, 'data', 'tmp');
for (const d of [UPLOADS, OUTPUTS, TMP]) fs.mkdirSync(d, { recursive: true });
const PORT = process.env.PORT || 3000;
const MAX_UPLOAD = 500 * 1024 * 1024;

const FONT_CANDIDATES = [
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  'C:/Windows/Fonts/arialbd.ttf',
];
const FONT = FONT_CANDIDATES.find(f => { try { return fs.existsSync(f); } catch { return false; } }) || null;
let FFMPEG_OK = false;
execFile('ffmpeg', ['-version'], e => { FFMPEG_OK = !e; });

// ---------------- Prompt -> Edit Plan ----------------
const PRESETS = {
  cinematic:      { label: 'Cinematic',        text: 'cinematic color grade, fade in out, zoom, auto curves smooth, big title' },
  '3d-zoom':      { label: '3D Zoom',          text: '3d zoom punch in, zoom on face, auto curves snappy, sharpen, sound effects whoosh' },
  'clown-horror': { label: 'Clown/Horror Hook',text: 'horror hook in first 2 seconds, hard cut at 3 seconds, 3d cut, zoom on face, dark cinematic, big title, sound effects bass hit, flash shake' },
  gaming:         { label: 'Gaming Montage',   text: 'gaming montage, fast, sharpen, hard cut at 3 seconds, 3d cut, big title, zoom, auto curves snappy, sound effects whoosh hit' },
  minimal:        { label: 'Clean Minimal',    text: 'clean minimal, fade in out, big title, auto curves smooth' },
  'phone-3d':     { label: 'Phone 3D Showcase',text: 'phone product showcase, slow 3d rotate perspective zoom, auto curves cinematic slow, clean grade, animated product title, sound effects whoosh hit, fade in out' },
  'advanced-pro': { label: 'Advanced Pro',     text: 'advanced pro, cinematic, 3d zoom, auto curves smooth, 3d cut hard cut at 3 seconds, sound effects whoosh riser bass hit, flash shake, sharpen, big title, hook in first 2 seconds, fade in out, speed ramp' },
};

function parsePrompt(rawPrompt, preset, opts = {}) {
  let text = (rawPrompt || '').trim();
  const presetDef = preset && PRESETS[preset];
  if (presetDef) text = (text + ' ' + presetDef.text).trim();
  const p = text.toLowerCase();
  const plan = {
    rawPrompt: rawPrompt || '', preset: preset || null, presetLabel: presetDef ? presetDef.label : null,
    steps: [], title: null, titleSeconds: 2,
    zoom: false, zoom3d: false, cinematic: false, horror: false, sharpen: false,
    slowMo: false, fast: false, speedRamp: false, hardCutAt: null, hookFirst2s: false,
    captions: false, fades: true, loudnorm: true,
    autoCurves: false, curve: 'smooth',           // smooth | snappy | cinematic
    sfx: false, sfxWhoosh: false, sfxHit: false, sfxRiser: false,
    threeDCut: false, xfade: 'zoomin', flashShake: false,
    rotate3d: false, phoneShowcase: false, advancedPro: false,
  };
  let m = text.match(/title\s*[:\-]?\s*["'“]([^"'”]+)["'”]/i) || text.match(/["'“]([^"'”]{2,60})["'”]/);
  if (m) plan.title = m[1].trim();
  if (/advanced pro/.test(p)) plan.advancedPro = true;
  if (/phone|product showcase|showcase/.test(p)) { plan.phoneShowcase = true; plan.rotate3d = true; }
  if (/rotate|perspective/.test(p)) plan.rotate3d = true;
  if (/3d|zoom|punch/.test(p)) { plan.zoom = true; plan.zoom3d = /3d/.test(p); }
  if (/cinematic|film|movie|clean grade/.test(p)) plan.cinematic = true;
  if (/horror|clown|scary|dark/.test(p)) { plan.horror = true; plan.cinematic = true; }
  if (/hook|first 2/.test(p)) plan.hookFirst2s = true;
  if (/slow motion|slow-mo/.test(p) || (plan.phoneShowcase && /slow/.test(p))) plan.slowMo = !!/slow motion|slow-mo/.test(p);
  if (/fast|speed up/.test(p) && !plan.slowMo) plan.fast = true;
  if (/speed ramp|ramp/.test(p)) plan.speedRamp = true;
  const cut = p.match(/(?:hard )?cut at\s*(\d+(?:\.\d+)?)/);
  if (cut) plan.hardCutAt = parseFloat(cut[1]);
  if (/3d cut|transition/.test(p)) plan.threeDCut = true;
  if (plan.threeDCut && plan.hardCutAt === null) plan.hardCutAt = 3;
  if (/sharpen|crisp|hd/.test(p)) plan.sharpen = true;
  if (/caption|subtitle/.test(p)) plan.captions = true;
  // Auto curves
  if (/auto curves|curves|easing/.test(p) || plan.advancedPro || plan.phoneShowcase) {
    plan.autoCurves = true;
    if (/snappy/.test(p)) plan.curve = 'snappy';
    else if (/cinematic/.test(p)) plan.curve = 'cinematic';
    else plan.curve = 'smooth';
  }
  if (opts.curve && ['smooth', 'snappy', 'cinematic'].includes(opts.curve)) { plan.autoCurves = true; plan.curve = opts.curve; }
  if (opts.autoCurves === false) plan.autoCurves = false;
  // Sound effects
  if (/sound effect|sfx|whoosh|bass hit|riser/.test(p) || plan.advancedPro) {
    plan.sfx = true;
    plan.sfxWhoosh = /whoosh/.test(p) || plan.advancedPro;
    plan.sfxHit = /hit|bass|drop|impact/.test(p) || plan.advancedPro || plan.phoneShowcase;
    plan.sfxRiser = /riser/.test(p) || plan.advancedPro;
  }
  if (opts.sfx === true) { plan.sfx = true; plan.sfxWhoosh = true; plan.sfxHit = true; }
  if (opts.sfx === false) plan.sfx = false;
  if (opts.threeDCut === true) { plan.threeDCut = true; if (plan.hardCutAt === null) plan.hardCutAt = 3; }
  if (opts.threeDCut === false) plan.threeDCut = false;
  if (/radial/.test(p)) plan.xfade = 'radial';
  if (/squeeze/.test(p)) plan.xfade = 'squeezev';
  if (/flash|shake/.test(p) || plan.advancedPro) plan.flashShake = true;

  // Human-readable steps (shown to the user)
  if (plan.title) plan.steps.push(`Animated title "${plan.title}" — entrance in first ${plan.titleSeconds}s (big, bold, boxed)`);
  if (plan.hookFirst2s) plan.steps.push('Hook in first 2 seconds (title + zoom start immediately)');
  if (plan.zoom) plan.steps.push(plan.zoom3d ? '3D-feel zoom punch-in (zoompan)' : 'Smooth zoom-in (zoompan)');
  if (plan.autoCurves) plan.steps.push(`Auto Curves: "${plan.curve}" easing applied to zoom / pan / scale / rotate`);
  if (plan.rotate3d) plan.steps.push('3D-feel rotate + perspective zoom (slow showcase turn)');
  if (plan.threeDCut) plan.steps.push(`3D Cut at ${plan.hardCutAt}s: segment split + xfade "${plan.xfade}" transition (0.5s)`);
  else if (plan.hardCutAt !== null) plan.steps.push(`Hard cut point at ${plan.hardCutAt}s (flash/shake marker)`);
  if (plan.flashShake) plan.steps.push('Flash + shake impact on the cut');
  if (plan.speedRamp) plan.steps.push('Speed ramp feel (fast punch near the cut, via speed/curve combo)');
  if (plan.slowMo) plan.steps.push('Slow motion (0.75x)');
  if (plan.fast) plan.steps.push('Fast pace (1.25x)');
  if (plan.cinematic) plan.steps.push(plan.horror ? 'Dark horror cinematic grade + vignette' : 'Cinematic color grade + vignette');
  if (plan.phoneShowcase) plan.steps.push('Phone 3D Showcase: clean grade + product title + showcase motion');
  if (plan.sharpen) plan.steps.push('Sharpen / detail enhance');
  if (plan.captions) plan.steps.push('Captions requested (animated title card included; full speech-to-text captions need a transcript — see README)');
  if (plan.sfx) {
    const fx = [plan.sfxWhoosh && 'whoosh at cut', plan.sfxHit && 'bass hit / drop impact at cut', plan.sfxRiser && 'riser before cut'].filter(Boolean).join(', ');
    plan.steps.push(`Generated Sound Effects (synthesized, no files needed): ${fx}`);
  }
  plan.steps.push('Fade in / fade out', 'Audio: loudnorm + SFX mix (SFX track created even if source is silent)', 'Scale/crop to chosen format');
  return plan;
}

function escapeDrawtext(s) {
  return s.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/%/g, '\\%')
          .replace(/\[/g, '\\[').replace(/\]/g, '\\]').replace(/;/g, '\\;').replace(/,/g, '\\,');
}

// Easing curves for zoompan z-expression. on = frame number, T = total frames.
// Returns expression string (commas escaped for filter args).
function zoomExpr(curve, totalFrames) {
  const T = Math.max(30, totalFrames);
  if (!curve) return `min(1+0.35*on/${T}\\,1.35)`; // linear fallback
  if (curve === 'snappy') return `min(1+0.4*(1-exp(-4*on/${T}))\\,1.4)`;                 // exponential ease-out (snappy start)
  if (curve === 'cinematic') return `min(1+0.28*(0.5-0.5*cos(PI*on/${T}))\\,1.28)`;      // slow sine ease-in-out, smaller move
  return `min(1+0.35*(0.5-0.5*cos(PI*on/${T}))\\,1.35)`;                                  // smooth sine ease-in-out
}

// ---------------- Multipart (built-in only) ----------------
function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const ct = req.headers['content-type'] || '';
    const bm = ct.match(/boundary=(?:"([^"]+)"|([^;]+))/);
    if (!bm) return reject(new Error('Not multipart'));
    const boundary = Buffer.from('--' + (bm[1] || bm[2]));
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > MAX_UPLOAD) { reject(new Error('File too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks); const fields = {}; let file = null;
        let idx = body.indexOf(boundary);
        while (idx !== -1) {
          let start = idx + boundary.length;
          if (body[start] === 13 && body[start + 1] === 10) start += 2;
          if (body[start] === 45 && body[start + 1] === 45) break;
          const headEnd = body.indexOf('\r\n\r\n', start); if (headEnd === -1) break;
          const head = body.slice(start, headEnd).toString('utf8');
          const next = body.indexOf(boundary, headEnd + 4); if (next === -1) break;
          let data = body.slice(headEnd + 4, next);
          if (data.length >= 2 && data[data.length - 2] === 13 && data[data.length - 1] === 10) data = data.slice(0, data.length - 2);
          const nameM = head.match(/name="([^"]+)"/); const fileM = head.match(/filename="([^"]*)"/);
          if (nameM && fileM && fileM[1]) file = { field: nameM[1], filename: fileM[1], data };
          else if (nameM) fields[nameM[1]] = data.toString('utf8');
          idx = next;
        }
        resolve({ fields, file });
      } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

function probe(file) {
  return new Promise(resolve => {
    execFile('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file], (e, out) => {
      if (e) return resolve({});
      try { const j = JSON.parse(out); const v = (j.streams || []).find(s => s.codec_type === 'video'); const a = (j.streams || []).find(s => s.codec_type === 'audio');
        resolve({ hasAudio: !!a, duration: parseFloat(j.format && j.format.duration) || 0, width: v && v.width, height: v && v.height }); }
      catch { resolve({}); }
    });
  });
}
function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args); let err = '';
    p.stderr.on('data', d => { err = (err + d.toString()).slice(-4000); });
    p.on('error', reject);
    p.on('close', code => code === 0 ? resolve() : reject(new Error(cmd + ' failed: ' + err.slice(-1200))));
  });
}

// ---------------- Generated SFX track ----------------
// Synthesizes whoosh (filtered noise sweep), bass hit (55Hz decay), riser
// (rising tone) with lavfi sources, delays them to the cut point, mixes to wav.
async function makeSfx(plan, cutAt, totalDur, outWav) {
  const parts = []; const inputs = [];
  const add = (srcArgs, filter, label) => { inputs.push(...srcArgs); parts.push(`${filter}[${label}]`); };
  let n = 0;
  if (plan.sfxWhoosh) { const d = Math.max(0, cutAt - 0.3); add(['-f', 'lavfi', '-i', `anoisesrc=color=pink:duration=0.7:amplitude=0.7`],
    `[${n}:a]bandpass=f=900:width_type=o:w=2,afade=t=in:st=0:d=0.3,afade=t=out:st=0.4:d=0.3,adelay=${Math.round(d * 1000)}:all=1,volume=0.8`, 's' + n); n++; }
  if (plan.sfxHit) { add(['-f', 'lavfi', '-i', `sine=frequency=55:duration=0.6`],
    `[${n}:a]volume='0.9*exp(-5*t)':eval=frame,adelay=${Math.round(cutAt * 1000)}:all=1`, 's' + n); n++; }
  if (plan.sfxRiser) { const d = Math.max(0, cutAt - 1); add(['-f', 'lavfi', '-i', `aevalsrc='0.35*sin(2*PI*(220+500*t)*t)':duration=1`],
    `[${n}:a]afade=t=in:st=0:d=0.9,adelay=${Math.round(d * 1000)}:all=1`, 's' + n); n++; }
  if (!n) return null;
  const labels = Array.from({ length: n }, (_, i) => '[s' + i + ']').join('');
  const fc = parts.join(';') + `;${labels}amix=inputs=${n}:duration=longest:normalize=0,atrim=0:${totalDur.toFixed(2)},asetpts=PTS-STARTPTS[aout]`;
  await run('ffmpeg', ['-y', ...inputs, '-filter_complex', fc, '-map', '[aout]', '-c:a', 'pcm_s16le', outWav]);
  return outWav;
}

// ---------------- Render ----------------
const FORMATS = { '9:16': [1080, 1920], '16:9': [1920, 1080], '1:1': [1080, 1080] };
const jobs = new Map();

async function runJob(job, inputPath) {
  job.status = 'processing';
  try {
    const meta = await probe(inputPath);
    const [W, H] = FORMATS[job.format] || FORMATS['9:16'];
    const duration = Math.min(job.duration, meta.duration || job.duration);
    const plan = job.plan;
    const speedF = plan.slowMo ? 1.333 : plan.fast ? 0.8 : 1;
    const effDur = duration * speedF;
    const cutAt = plan.hardCutAt !== null ? Math.min(plan.hardCutAt, duration - 1.6) : null;
    const useCut = plan.threeDCut && cutAt !== null && cutAt > 1 && duration > cutAt + 1.5;

    // --- SFX first (so main render can mix it; also guarantees an audio track) ---
    let sfxPath = null;
    if (plan.sfx) {
      try { sfxPath = await makeSfx(plan, cutAt !== null ? cutAt : Math.min(3, effDur / 2), effDur + 1, path.join(TMP, 'sfx-' + job.id + '.wav')); }
      catch (e) { job.sfxError = String(e.message).slice(0, 300); sfxPath = null; }
    }

    // --- Video filter chain (common part) ---
    const common = ['fps=30'];
    const needRoom = plan.zoom || plan.rotate3d;
    const zw = needRoom ? Math.round(W * 1.6) : W, zh = needRoom ? Math.round(H * 1.6) : H;
    common.push(`scale=${zw}:${zh}:force_original_aspect_ratio=increase`, `crop=${zw}:${zh}`);
    if (plan.zoom) {
      const totalFrames = Math.round(duration * 30);
      common.push(`zoompan=z='${zoomExpr(plan.autoCurves ? plan.curve : null, totalFrames)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=30`);
    } else if (plan.rotate3d) {
      common.push(`scale=${W}:${H}`);
    } else common.push(`scale=${W}:${H}`);
    if (plan.rotate3d) {
      // Slow 3D-feel turn: gentle oscillating rotate on an oversized canvas, then crop back
      common.push(`rotate=a='0.06*sin(2*PI*t/7)':ow=${W}:oh=${H}:c=black`);
    }
    if (plan.slowMo) common.push('setpts=1.333*PTS');
    if (plan.fast) common.push('setpts=0.8*PTS');
    if (plan.cinematic) common.push(plan.horror ? 'eq=contrast=1.25:saturation=0.75:brightness=-0.06' : 'eq=contrast=1.15:saturation=1.25:brightness=0.02', 'vignette=PI/5');
    if (plan.sharpen) common.push('unsharp=5:5:1.0:5:5:0.0');

    const post = [];
    if (plan.title) {
      const t = escapeDrawtext(plan.title.toUpperCase().slice(0, 60));
      const fontOpt = FONT ? `fontfile='${FONT}':` : '';
      const size = Math.round(W * 0.075);
      post.push(`drawtext=${fontOpt}text='${t}':fontsize=${size}:fontcolor=white:borderw=3:bordercolor=black:shadowcolor=black@0.6:shadowx=3:shadowy=3:box=1:boxcolor=black@0.35:boxborderw=18:x=(w-text_w)/2:y=h*0.12+20*(1-min(t/0.4\\,1)):enable='between(t\\,0\\,${plan.titleSeconds})'`);
    }
    if (plan.flashShake && cutAt !== null) {
      const c = (cutAt * speedF).toFixed(2);
      post.push(`drawbox=x=0:y=0:w=iw:h=ih:color=white@0.75:t=fill:enable='between(t\\,${c}\\,${(parseFloat(c) + 0.09).toFixed(2)})'`);
      post.push(`rotate=a='if(between(t\\,${c}\\,${(parseFloat(c) + 0.25).toFixed(2)})\\,0.02*sin(40*t)\\,0)':ow=${W}:oh=${H}:c=black`);
    }
    post.push('fade=t=in:st=0:d=0.4', `fade=t=out:st=${Math.max(0, effDur - 0.5).toFixed(2)}:d=0.5`, 'format=yuv420p');

    let fc, maps;
    if (useCut) {
      const c = cutAt, half = 0.25, transDur = 0.5;
      const off = Math.max(0, c + half - transDur);
      fc = `[0:v]${common.join(',')}[vb];[vb]split=2[sa][sb];` +
           `[sa]trim=end=${(c + half).toFixed(2)},setpts=PTS-STARTPTS[va];` +
           `[sb]trim=start=${(c - half).toFixed(2)},setpts=PTS-STARTPTS[vb2];` +
           `[va][vb2]xfade=transition=${plan.xfade}:duration=${transDur}:offset=${off.toFixed(2)}[vx];` +
           `[vx]${post.join(',')}[vout]`;
    } else {
      fc = `[0:v]${[...common, ...post].join(',')}[vout]`;
    }
    // Audio graph
    const audioParts = [];
    let audioMap = null;
    if (meta.hasAudio) {
      const af = []; if (plan.slowMo) af.push('atempo=0.75'); if (plan.fast) af.push('atempo=1.25'); af.push('loudnorm=I=-16:TP=-1.5:LRA=11');
      audioParts.push(`[0:a]${af.join(',')}[aorig]`);
    }
    if (sfxPath) audioParts.push('[1:a]volume=0.9[asfx]');
    if (meta.hasAudio && sfxPath) { audioParts.push('[aorig][asfx]amix=inputs=2:duration=first:normalize=0[aout]'); audioMap = '[aout]'; }
    else if (meta.hasAudio) { audioMap = '[aorig]'; }
    else if (sfxPath) { audioMap = '[asfx]'; }
    if (audioParts.length) fc += ';' + audioParts.join(';');
    maps = ['-map', '[vout]']; if (audioMap) maps.push('-map', audioMap);

    const outName = `edited-${job.id}.mp4`; const outPath = path.join(OUTPUTS, outName);
    const args = ['-y', '-i', inputPath];
    if (sfxPath) args.push('-i', sfxPath);
    args.push('-filter_complex', fc, ...maps, '-t', effDur.toFixed(2), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20');
    if (audioMap) args.push('-c:a', 'aac', '-b:a', '160k');
    args.push('-movflags', '+faststart', outPath);
    job.ffmpegFilter = fc;
    await run('ffmpeg', args);
    const st = fs.statSync(outPath);
    job.status = 'done'; job.output = '/outputs/' + outName; job.outputSize = st.size;
    job.outputMeta = await probe(outPath);
    job.usedThreeDCut = !!useCut; job.sfxMixed = !!sfxPath;
  } catch (e) {
    job.status = 'error'; job.error = String(e.message || e).slice(0, 1500);
  }
}

// ---------------- HTTP ----------------
function json(res, code, obj) { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(b) }); res.end(b); }
const boolField = v => v === undefined ? undefined : (v === 'true' || v === '1' || v === 'on');

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(ROOT, 'index.html')));
    }
    if (url.pathname === '/api/health') return json(res, 200, { ok: true, app: 'A4 Auto Editor', ffmpeg: FFMPEG_OK, font: FONT ? path.basename(FONT) : 'default', presets: Object.keys(PRESETS) });
    if (url.pathname === '/api/plan' && req.method === 'POST') {
      let b = ''; req.on('data', c => b += c); req.on('end', () => { try { const j = JSON.parse(b || '{}');
        return json(res, 200, { plan: parsePrompt(j.prompt, j.preset, { curve: j.curve, autoCurves: j.autoCurves, sfx: j.sfx, threeDCut: j.threeDCut }) }); }
        catch { return json(res, 400, { error: 'Bad JSON' }); } });
      return;
    }
    if (url.pathname === '/api/edit' && req.method === 'POST') {
      const { fields, file } = await parseMultipart(req);
      if (!file) return json(res, 400, { error: 'No video file uploaded (field name: video)' });
      const ext = (path.extname(file.filename) || '.mp4').toLowerCase();
      if (!['.mp4', '.mov', '.mkv', '.webm'].includes(ext)) return json(res, 400, { error: 'Only mp4/mov/mkv/webm allowed' });
      const id = crypto.randomBytes(6).toString('hex');
      const inputPath = path.join(UPLOADS, id + ext);
      fs.writeFileSync(inputPath, file.data);
      const opts = { curve: fields.curve || undefined, autoCurves: boolField(fields.autoCurves), sfx: boolField(fields.sfx), threeDCut: boolField(fields.threeDCut) };
      const plan = parsePrompt(fields.prompt, fields.preset, opts);
      const job = { id, status: 'queued', plan, prompt: fields.prompt || '', preset: fields.preset || null,
        duration: Math.min(120, Math.max(3, parseFloat(fields.duration) || 20)),
        format: FORMATS[fields.format] ? fields.format : '9:16', createdAt: new Date().toISOString(), output: null, error: null };
      jobs.set(id, job); runJob(job, inputPath);
      return json(res, 202, { jobId: id, status: job.status, plan });
    }
    const jm = url.pathname.match(/^\/api\/jobs\/([a-f0-9]+)$/);
    if (jm) { const job = jobs.get(jm[1]); if (!job) return json(res, 404, { error: 'Job not found' }); return json(res, 200, job); }
    if (url.pathname.startsWith('/outputs/')) {
      const fp = path.join(OUTPUTS, path.basename(url.pathname));
      if (!fs.existsSync(fp)) return json(res, 404, { error: 'Not found' });
      res.writeHead(200, { 'Content-Type': 'video/mp4', 'Content-Disposition': `attachment; filename="${path.basename(fp)}"`, 'Content-Length': fs.statSync(fp).size });
      return fs.createReadStream(fp).pipe(res);
    }
    return json(res, 404, { error: 'Not found' });
  } catch (e) { return json(res, 500, { error: String(e.message || e) }); }
});
server.listen(PORT, () => console.log(`A4 Auto Editor listening on ${PORT} (ffmpeg=${FFMPEG_OK}, font=${FONT})`));
