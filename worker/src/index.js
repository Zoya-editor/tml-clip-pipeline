const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

export default {
  async fetch(request, env) {
    const headers = { ...CORS, "Content-Type": "application/json; charset=utf-8" };
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "POST") return new Response(JSON.stringify({ error: "Use POST /analyze" }), { status: 405, headers });
    const url = new URL(request.url);
    if (url.pathname !== "/analyze") return new Response(JSON.stringify({ error: "Not found" }), { status: 404, headers });
    try {
      if (!env.APP_TOKEN || request.headers.get("Authorization") !== "Bearer " + env.APP_TOKEN) throw new Error("Unauthorized: set the private app token in the page and Worker settings.");
      if (!env.GEMINI_API_KEY) throw new Error("Backend setup incomplete: GEMINI_API_KEY secret is missing.");
      const body = await request.json();
      const videoId = getVideoId(body.videoUrl || "");
      if (!videoId) throw new Error("Please provide a valid public YouTube URL.");
      const video = await getCaptions(videoId);
      const chunks = makeChunks(video.segments, 22000, 1800);
      if (!chunks.length) throw new Error("No usable captions were found for this video.");
      if (chunks.length > 8) throw new Error("This episode transcript is unusually long for the current free-tier setup. Try a shorter episode.");
      const clips = [];
      for (let i = 0; i < chunks.length; i++) {
        const found = await findMoments(chunks[i], env);
        clips.push(...found);
      }
      const unique = dedupe(clips).sort((a,b) => a.startSeconds - b.startSeconds);
      return new Response(JSON.stringify({
        videoId, title: video.title, language: video.language,
        durationSeconds: video.durationSeconds,
        transcript: video.segments,
        clips: unique,
        message: unique.length ? "Analysis complete. Review every candidate before publishing." : "No strong clip candidates were identified."
      }), { headers });
    } catch (error) {
      return new Response(JSON.stringify({ error: error.message || "Analysis failed." }), { status: 400, headers });
    }
  }
};

function getVideoId(raw) {
  try {
    const u = new URL(raw);
    let id = "";
    if (u.hostname === "youtu.be") id = u.pathname.split("/").filter(Boolean)[0] || "";
    else if (u.hostname.endsWith("youtube.com")) id = u.pathname === "/watch" ? u.searchParams.get("v") : (u.pathname.match(/^\/(?:shorts|embed|live)\/([^/?]+)/) || [])[1] || "";
    return /^[\w-]{11}$/.test(id) ? id : null;
  } catch { return null; }
}

async function getCaptions(id) {
  const page = await fetch("https://www.youtube.com/watch?v=" + id, {
    headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125 Safari/537.36", "Accept-Language": "en-US,en;q=0.9" }
  });
  if (!page.ok) throw new Error("YouTube did not return the video page. Try again later.");
  const html = await page.text();
  const playerMatch = html.match(/ytInitialPlayerResponse\s*=\s*(\{.*?\})\s*;\s*var/s);
  let player;
  if (playerMatch) { try { player = JSON.parse(playerMatch[1]); } catch {} }
  if (!player) {
    const marker = html.indexOf('"captionTracks":');
    if (marker < 0) throw new Error("YouTube captions are unavailable for this video, or YouTube blocked this request.");
    const start = html.indexOf("[", marker);
    let depth = 0, end = -1, quoted = false, escaped = false;
    for (let i = start; i < html.length; i++) {
      const c = html[i];
      if (quoted) { if (escaped) escaped = false; else if (c === "\\") escaped = true; else if (c === '"') quoted = false; continue; }
      if (c === '"') quoted = true;
      else if (c === "[") depth++;
      else if (c === "]" && --depth === 0) { end = i + 1; break; }
    }
    if (end < 0) throw new Error("Could not read YouTube caption metadata.");
    player = { captions: { playerCaptionsTracklistRenderer: { captionTracks: JSON.parse(html.slice(start, end)) } }, videoDetails: {} };
  }
  const renderer = player.captions?.playerCaptionsTracklistRenderer;
  const tracks = renderer?.captionTracks || [];
  if (!tracks.length) throw new Error("This video has no captions available.");
  const track = [...tracks].sort((a,b) => {
    const score = t => ((t.languageCode || "").startsWith("en") ? 10 : 0) + (t.kind === "asr" ? 0 : 2);
    return score(b) - score(a);
  })[0];
  const captionUrl = new URL(track.baseUrl);
  captionUrl.searchParams.set("fmt", "json3");
  const response = await fetch(captionUrl.toString(), { headers: { "User-Agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error("Could not retrieve the caption track.");
  const data = await response.json();
  const segments = (data.events || []).filter(e => e.segs && Number.isFinite(e.tStartMs)).map(e => ({
    start: Math.max(0, e.tStartMs / 1000),
    end: Math.max(0, (e.tStartMs + (e.dDurationMs || 2000)) / 1000),
    text: e.segs.map(s => s.utf8 || "").join("").replace(/\s+/g, " ").trim()
  })).filter(s => s.text);
  if (!segments.length) throw new Error("The caption track was empty.");
  return {
    title: player.videoDetails?.title || "YouTube video",
    durationSeconds: Number(player.videoDetails?.lengthSeconds || 0),
    language: track.languageCode || "unknown",
    segments
  };
}

function makeChunks(segments, maxChars, overlapChars) {
  const out = [];
  let current = [], size = 0;
  for (const seg of segments) {
    const line = { ...seg };
    const n = line.text.length + 30;
    if (size + n > maxChars && current.length) {
      out.push(current);
      let carry = [], carrySize = 0;
      for (let i = current.length - 1; i >= 0 && carrySize < overlapChars; i--) {
        carry.unshift(current[i]); carrySize += current[i].text.length + 30;
      }
      current = carry; size = carrySize;
    }
    current.push(line); size += n;
  }
  if (current.length) out.push(current);
  return out;
}

async function findMoments(segments, env) {
  const start = segments[0].start, end = segments[segments.length - 1].end;
  const transcript = segments.map(s => "[" + stamp(s.start) + "] " + s.text).join("\n");
  const prompt = `You are an expert short-form podcast/video editor. Find every genuinely useful short-form clip in this transcript section. Look for funny exchanges, surprising facts, unusual opinions, debates, strong reactions, personal stories, memorable explanations and complete mini-stories. Do not force clips from weak material. Preserve enough setup and payoff; avoid contextless punchlines, dead air and repeated points. Prefer 20-90 seconds; allow up to 120 seconds only when the full thought needs it. This section covers absolute episode time ${stamp(start)} to ${stamp(end)}. Return ONLY valid JSON: {"clips":[{"title":"short compelling title","start":"HH:MM:SS","end":"HH:MM:SS","category":"Funny|Story|Debate|Opinion|Fact|Reaction|Other","reason":"why it works","hook":"opening line or hook","score":1}]}. Times must be absolute episode timestamps inside this section and align to transcript lines. Include all strong candidates, not just a fixed number. Score 1-10. Transcript:\n${transcript}`;
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + env.GEMINI_API_KEY, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } })
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || "AI analysis request failed. Check the Gemini API key and quota.");
  const raw = data.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("") || "";
  let parsed;
  try { parsed = JSON.parse(raw); } catch { throw new Error("AI returned an unreadable response. Please retry."); }
  return (parsed.clips || []).map(c => {
    const a = toSeconds(c.start), b = toSeconds(c.end);
    if (a === null || b === null || b <= a || a < start - 3 || b > end + 3) return null;
    return { ...c, startSeconds: a, endSeconds: b, durationSeconds: b - a };
  }).filter(Boolean);
}
function toSeconds(s) {
  if (typeof s !== "string") return null;
  const p = s.split(":").map(Number);
  if (p.length !== 3 || p.some(n => !Number.isFinite(n))) return null;
  return p[0] * 3600 + p[1] * 60 + p[2];
}
function stamp(n) {
  n = Math.floor(n);
  return [Math.floor(n/3600), Math.floor(n%3600/60), n%60].map(v => String(v).padStart(2,"0")).join(":");
}
function dedupe(clips) {
  const sorted = clips.sort((a,b) => (b.score || 0) - (a.score || 0));
  const kept = [];
  for (const c of sorted) if (!kept.some(k => Math.abs(k.startSeconds-c.startSeconds)<18 && Math.abs(k.endSeconds-c.endSeconds)<25)) kept.push(c);
  return kept;
}
