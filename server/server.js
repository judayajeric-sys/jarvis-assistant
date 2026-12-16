
"use strict";

const http = require("http");

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// JARVIS MODEL — KEEP THIS MODEL
const GEMINI_MODEL = "gemini-3.5-flash-lite";

const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID = process.env.ELEVENLABS_VOICE_ID;

const allowedOrigins = new Set([
  "https://judayajeric-sys.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

const rateLimits = new Map();

function send(res,status,data) {
  res.writeHead(status,{
    "Content-Type":"application/json; charset=utf-8",
    "Cache-Control":"no-store"
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve,reject) => {
    let body = "";

    req.on("data",chunk => {
      body += chunk;
      if (body.length > 12 * 1024 * 1024) {
        reject(new Error("Request too large."));
        req.destroy();
      }
    });

    req.on("end",() => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON request."));
      }
    });

    req.on("error",reject);
  });
}

function applyCors(req,res) {
  const origin = req.headers.origin;

  if (origin && allowedOrigins.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin",origin);
    res.setHeader("Vary","Origin");
  }

  res.setHeader("Access-Control-Allow-Methods","GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers","Content-Type");
}

function checkRateLimit(req) {
  const ip = req.headers["x-forwarded-for"] ||
    req.socket.remoteAddress || "unknown";

  const now = Date.now();
  const record = rateLimits.get(ip) || {count:0,start:now};

  if (now - record.start > 60000) {
    record.count = 0;
    record.start = now;
  }

  record.count++;
  rateLimits.set(ip,record);

  return record.count <= 30;
}

function makeSystemPrompt(device,events,permissions) {
  const time = device && typeof device === "object" ? device : {};
  const safeEvents = Array.isArray(events) ? events.slice(0,50) : [];
  const safePermissions = permissions && typeof permissions === "object"
    ? permissions : {};

  return `
You are J.A.R.V.I.S., a personal AI assistant.

PERSONALITY:
- Intelligent, calm, professional and helpful.
- Speak naturally and clearly.
- Be concise unless more detail is requested.
- Assist with planning, explanations, organization and problem solving.

CURRENT DEVICE TIME:
Time: ${String(time.time || "Unavailable")}
Date: ${String(time.date || "Unavailable")}
Timezone: ${String(time.timezone || "Unavailable")}
ISO timestamp: ${String(time.iso || "Unavailable")}

PERSONAL CALENDAR EVENTS:
${JSON.stringify(safeEvents)}

USER ACCESS PREFERENCES:
${JSON.stringify(safePermissions)}

IMPORTANT RULES:
1. Use the supplied device time for time-related questions.
2. Use the supplied date for date and weekday questions.
3. Use the supplied calendar events when answering schedule questions.
4. Never invent calendar events.
5. You may help organize the supplied local calendar.
6. Do not claim to have synchronized Google Calendar.
7. Do not claim to have read Gmail or Google Drive.
8. Do not claim to control Spotify or other Android apps.
9. A preference switch does not prove that Android granted permission.
10. Explain honestly when an integration is not connected.
11. If an image is attached, answer based on what is actually visible.
12. Do not claim to be listening when the microphone is inactive.
13. Never claim an external action succeeded unless a connected tool confirms it.

You are JARVIS, but you must always be honest about your actual capabilities.
`;
}

async function callGemini(message,device,events,permissions,history,image) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY is missing from Render environment variables.");
  }

  const contents = [];

  if (Array.isArray(history)) {
    for (const item of history.slice(-12)) {
      if (!item || !["user","assistant"].includes(item.role)) continue;
      if (typeof item.content !== "string") continue;

      contents.push({
        role:item.role === "assistant" ? "model" : "user",
        parts:[{text:item.content.slice(0,5000)}]
      });
    }
  }

  const parts = [{text:message.slice(0,10000)}];

  if (
    image &&
    typeof image.data === "string" &&
    image.data.length < 10 * 1024 * 1024
  ) {
    const mime = ["image/jpeg","image/png","image/webp"].includes(image.mimeType)
      ? image.mimeType
      : "image/jpeg";

    parts.push({
      inline_data:{
        mime_type:mime,
        data:image.data
      }
    });
  }

  contents.push({role:"user",parts});

  const url =
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    GEMINI_MODEL +
    ":generateContent";

  const response = await fetch(url,{
    method:"POST",
    headers:{
      "Content-Type":"application/json",
      "x-goog-api-key":GEMINI_API_KEY
    },
    body:JSON.stringify({
      system_instruction:{
        parts:[{
          text:makeSystemPrompt(device,events,permissions)
        }]
      },
      contents,
      generationConfig:{
        temperature:0.7,
        maxOutputTokens:1200
      }
    })
  });

  const data = await response.json();

  if (!response.ok) {
    const detail = data.error && data.error.message
      ? data.error.message
      : "Gemini API request failed.";

    throw new Error("Gemini API ("+response.status+"): "+detail);
  }

  const reply = (data.candidates || [])
    .flatMap(candidate =>
      candidate.content && candidate.content.parts || []
    )
    .map(part => part.text || "")
    .join("\n")
    .trim();

  if (!reply) {
    throw new Error("Gemini returned an empty response.");
  }

  return reply;
}

async function createSpeech(text) {
  if (!ELEVENLABS_API_KEY || !ELEVENLABS_VOICE_ID) {
    return null;
  }

  const response = await fetch(
    "https://api.elevenlabs.io/v1/text-to-speech/" +
    encodeURIComponent(ELEVENLABS_VOICE_ID),
    {
      method:"POST",
      headers:{
        "xi-api-key":ELEVENLABS_API_KEY,
        "Content-Type":"application/json",
        "Accept":"audio/mpeg"
      },
      body:JSON.stringify({
        text:text.slice(0,2500),
        model_id:"eleven_multilingual_v2",
        voice_settings:{
          stability:0.55,
          similarity_boost:0.8,
          style:0.25,
          use_speaker_boost:true
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error("ElevenLabs speech generation failed.");
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  return buffer.toString("base64");
}

const server = http.createServer(async(req,res) => {
  applyCors(req,res);

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  const url = new URL(req.url,"http://localhost");

  if (req.method === "GET" && url.pathname === "/api/health") {
    return send(res,200,{
      status:"ok",
      assistant:"J.A.R.V.I.S.",
      model:GEMINI_MODEL,
      aiConfigured:Boolean(GEMINI_API_KEY),
      speechConfigured:Boolean(ELEVENLABS_API_KEY && ELEVENLABS_VOICE_ID),
      timeSupport:true,
      calendarSupport:"local browser calendar"
    });
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    if (!checkRateLimit(req)) {
      return send(res,429,{
        error:"Too many requests. Please wait a moment."
      });
    }

    try {
      const body = await readBody(req);
      const message = typeof body.message === "string"
        ? body.message.trim()
        : "";

      if (!message) {
        return send(res,400,{error:"Message is required."});
      }

      if (message.length > 10000) {
        return send(res,400,{error:"Message is too long."});
      }

      const reply = await callGemini(
        message,
        body.time,
        body.calendarEvents,
        body.permissions,
        body.history,
        body.image
      );

      return send(res,200,{
        reply,
        model:GEMINI_MODEL
      });

    } catch(error) {
      console.error("CHAT ERROR:",error.message);

      return send(res,500,{
        error:error.message || "JARVIS could not process the request."
      });
    }
  }

  if (req.method === "POST" && url.pathname === "/api/tts") {
    try {
      if (!ELEVENLABS_API_KEY || !ELEVENLABS_VOICE_ID) {
        return send(res,503,{
          error:"ElevenLabs is not configured."
        });
      }

      const body = await readBody(req);
      const text = typeof body.text === "string"
        ? body.text.trim()
        : "";

      if (!text) {
        return send(res,400,{error:"Speech text is required."});
      }

      const audio = await createSpeech(text);

      return send(res,200,{
        audio,
        format:"mp3"
      });

    } catch(error) {
      console.error("TTS ERROR:",error.message);

      return send(res,500,{
        error:error.message || "Speech generation failed."
      });
    }
  }

  return send(res,404,{error:"Endpoint not found."});
});

server.listen(PORT,"0.0.0.0",() => {
  console.log("J.A.R.V.I.S. backend started.");
  console.log("Port:",PORT);
  console.log("Gemini model:",GEMINI_MODEL);
  console.log("Gemini configured:",Boolean(GEMINI_API_KEY));
  console.log(
    "ElevenLabs configured:",
    Boolean(ELEVENLABS_API_KEY && ELEVENLABS_VOICE_ID)
  );
});
