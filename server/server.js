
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

const SYSTEM_INSTRUCTION = `
You are JARVIS, a helpful personal AI assistant.

Address the user as sir.
Answer only the latest question.
Use previous conversation only when needed for context.
Never answer previous questions again unless asked.
Do not repeat the entire conversation.
Speak naturally, clearly, and concisely.
If you do not know something, say so honestly.
`;

app.get("/", (req, res) => {
  res.send("JARVIS server is online.");
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "online",
    geminiConfigured: Boolean(GEMINI_API_KEY),
    elevenLabsConfigured: Boolean(ELEVENLABS_API_KEY),
    voiceConfigured: Boolean(ELEVENLABS_VOICE_ID)
  });
});

app.post("/api/chat", async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(500).json({
        error: "Gemini API key is not configured on the server."
      });
    }

    const message = String(req.body.message || "").trim();

    if (!message) {
      return res.status(400).json({
        error: "Message is empty."
      });
    }

    let history = Array.isArray(req.body.history)
      ? req.body.history
      : [];

    // Remove the newest user message from history if
    // the frontend already included it.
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

    // Add the latest question exactly once.
    contents.push({
      role: "user",
      parts: [{ text: message }]
    });

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: SYSTEM_INSTRUCTION }]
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
      console.error("Gemini API error:", response.status, data);
      return res.status(502).json({
        error: "Gemini could not generate a response.",
        details: data.error?.message || "Unknown Gemini error."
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

    res.json({ reply });

  } catch (error) {
    console.error("Chat server error:", error.message);

    res.status(500).json({
      error: "JARVIS chat service failed."
    });
  }
});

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
      const errorText = await response.text();

      console.error(
        "ElevenLabs API error:",
        response.status,
        errorText
      );

      return res.status(502).json({
        error: "ElevenLabs could not generate speech.",
        details: errorText.slice(0, 500)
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
  console.log(`JARVIS server running on port ${PORT}`);
});
