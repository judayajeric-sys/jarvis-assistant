
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const app = express();

app.use(helmet());

app.use(cors({
  origin: [
    "https://judayajeric-sys.github.io",
    "http://localhost:3000"
  ]
}));

app.use(express.json({ limit: "1mb" }));

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30
});

app.use("/api/", limiter);

const GEMINI_KEY = process.env.GEMINI_API_KEY;
const ELEVEN_KEY = process.env.ELEVENLABS_API_KEY;
const VOICE_ID =
  process.env.ELEVENLABS_VOICE_ID ||
  "tF1R1MgMSoEOSq7PYN8r";

app.get("/", (req, res) => {
  res.send("JARVIS server is online.");
});

// AI CHAT
app.post("/api/chat", async (req, res) => {
  try {
    if (!GEMINI_KEY) {
      return res.status(500).json({
        error: "Gemini API key is not configured."
      });
    }

    const message = req.body.message || req.body.text;

    if (!message || typeof message !== "string") {
      return res.status(400).json({
        error: "Message is required."
      });
    }

    const history = Array.isArray(req.body.history)
      ? req.body.history.slice(-12)
      : [];

    const contents = [];

    for (const item of history) {
      if (
        item &&
        ["user", "model"].includes(item.role) &&
        typeof item.content === "string"
      ) {
        contents.push({
          role: item.role,
          parts: [{ text: item.content }]
        });
      }
    }

    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" +
        encodeURIComponent(GEMINI_KEY),
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are JARVIS, a highly intelligent personal AI assistant. Always answer the user's latest question directly. Understand the full conversation, but never let old messages override the latest request. If a question is unclear, ask for clarification instead of guessing. Never invent facts. Speak naturally, politely, and concisely. Address the user as sir. Respond in the same language the user uses."}]},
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
        error: "The AI service could not respond."
      });
    }

    const reply =
      data.candidates?.[0]?.content?.parts
        ?.map(part => part.text || "")
        .join("")
        .trim();

    if (!reply) {
      return res.status(502).json({
        error: "The AI returned an empty response."
      });
    }

    res.json({ reply });

  } catch (error) {
    console.error("Chat error:", error);
    res.status(500).json({
      error: "JARVIS encountered an error."
    });
  }
});

// ELEVENLABS VOICE
app.post("/api/tts", async (req, res) => {
  try {
    if (!ELEVEN_KEY) {
      return res.status(500).json({
        error: "ElevenLabs API key is not configured."
      });
    }

    const text = req.body.text;

    if (
      !text ||
      typeof text !== "string" ||
      text.length > 3000
    ) {
      return res.status(400).json({
        error: "Valid text is required."
      });
    }

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(VOICE_ID)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": ELEVEN_KEY,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.8,
            style: 0.25,
            use_speaker_boost: true
          }
        })
      }
    );

    if (!response.ok) {
      console.error("ElevenLabs error:", await response.text());
      return res.status(502).json({
        error: "Voice generation failed."
      });
    }

    const audio = Buffer.from(
      await response.arrayBuffer()
    );

    res.set("Content-Type", "audio/mpeg");
    res.send(audio);

  } catch (error) {
    console.error("Voice error:", error);
    res.status(500).json({
      error: "JARVIS voice service encountered an error."
    });
  }
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`JARVIS server running on port ${PORT}`);
});
