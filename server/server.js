
const express = require("express");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 3000;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID =
  process.env.ELEVENLABS_VOICE_ID || "tF1R1MgMSoEOSq7PYN8r";

const GEMINI_MODEL = "gemini-3.5-flash-lite";

const SERVICES = [
  "spotify",
  "calendar",
  "gmail",
  "drive",
  "microphone",
  "camera",
  "internet",
  "notifications"
];

function readPermissions(value) {
  const result = {};

  for (const service of SERVICES) {
    result[service] =
      value && value[service] === true;
  }

  return result;
}

function permissionInstructions(permissions) {
  return SERVICES.map(service => {
    const state = permissions[service]
      ? "USER ENABLED"
      : "USER DISABLED";

    return service + ": " + state;
  }).join("\n");
}

app.get("/", (req, res) => {
  res.send("JARVIS server is online.");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    geminiConfigured: Boolean(GEMINI_API_KEY),
    elevenLabsConfigured: Boolean(ELEVENLABS_API_KEY),
    voiceConfigured: Boolean(ELEVENLABS_VOICE_ID),
    integrations: {
      spotify: false,
      calendar: false,
      gmail: false,
      drive: false,
      androidDevice: false
    }
  });
});

/* =================================
   JARVIS AI CHAT
================================= */

app.post("/api/chat", async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Gemini API key is not configured."
      });
    }

    const message = String(req.body.message || "").trim();

    if (!message) {
      return res.status(400).json({
        error: "Message is empty."
      });
    }

    const permissions = readPermissions(req.body.permissions);

    let history = Array.isArray(req.body.history)
      ? req.body.history
      : [];

    const last = history[history.length - 1];

    if (
      last &&
      last.role === "user" &&
      last.content === message
    ) {
      history = history.slice(0, -1);
    }

    const contents = history
      .slice(-10)
      .filter(item =>
        item &&
        ["user", "assistant", "model"].includes(item.role) &&
        typeof item.content === "string" &&
        item.content.trim()
      )
      .map(item => ({
        role:
          item.role === "assistant" || item.role === "model"
            ? "model"
            : "user",
        parts: [{ text: item.content }]
      }));

    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const systemInstruction = `
You are J.A.R.V.I.S., a capable personal AI assistant.

Address the user as sir.
Speak naturally, clearly, and concisely.
Answer the latest question.
Use conversation history only when useful.
Be honest about your capabilities.

USER PERMISSION PREFERENCES:
${permissionInstructions(permissions)}

IMPORTANT INTEGRATION RULES:
1. Respect every disabled permission.
2. An enabled preference does not mean an account or device is connected.
3. Spotify, Calendar, Gmail, Drive and Android integrations
   are currently not connected to this server.
4. Never claim that you opened an app, read an email,
   changed a calendar event, or controlled the phone
   unless an actual connected tool performed that action.
5. If the user requests an unavailable integration,
   explain that its connection still needs to be configured.
6. Never request passwords, private access tokens,
   or secret API keys in chat.
7. Ask for confirmation before consequential actions
   such as sending messages or changing important data.
`;

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemInstruction }]
          },
          contents,
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 700
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", data);

      return res.status(502).json({
        error: "Gemini could not generate a response."
      });
    }

    const reply = data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.status(502).json({
        error: "Gemini returned an empty response."
      });
    }

    res.json({
      reply,
      permissions
    });

  } catch (error) {
    console.error("Chat server error:", error.message);

    res.status(500).json({
      error: "JARVIS chat service failed."
    });
  }
});

/* =================================
   ELEVENLABS VOICE
================================= */

app.post("/api/tts", async (req, res) => {
  try {
    if (!ELEVENLABS_API_KEY) {
      return res.status(500).json({
        error: "ElevenLabs API key is not configured."
      });
    }

    const text = String(req.body.text || "").trim();

    if (!text) {
      return res.status(400).json({
        error: "Speech text is empty."
      });
    }

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${ELEVENLABS_VOICE_ID}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2"
        })
      }
    );

    if (!response.ok) {
      console.error(
        "ElevenLabs error:",
        response.status,
        await response.text()
      );

      return res.status(502).json({
        error: "ElevenLabs could not generate speech."
      });
    }

    const audio = Buffer.from(
      await response.arrayBuffer()
    );

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audio.length);
    res.send(audio);

  } catch (error) {
    console.error("Voice server error:", error.message);

    res.status(500).json({
      error: "JARVIS voice service failed."
    });
  }
});

app.listen(PORT, () => {
  console.log("JARVIS server running on port " + PORT);
});
