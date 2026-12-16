
import express from "express";
import cors from "cors";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

const PORT = process.env.PORT || 3000;

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const ELEVENLABS_API_KEY = process.env.ELEVENLABS_API_KEY;
const ELEVENLABS_VOICE_ID =
  process.env.ELEVENLABS_VOICE_ID || "tF1R1MgMSoEOSq7PYN8r";

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";

app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "JARVIS backend",
    model: GEMINI_MODEL,
    internetSearch: true
  });
});

/* JARVIS AI + GOOGLE SEARCH */

app.post("/api/chat", async (req, res) => {
  try {
    if (!GEMINI_API_KEY) {
      return res.status(503).json({
        error: "GEMINI_API_KEY is not configured"
      });
    }

    const message = String(req.body?.message || "").slice(0, 4000);

    if (!message.trim()) {
      return res.status(400).json({
        error: "Message is required"
      });
    }

    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-10)
      : [];

    const currentDateTime = req.body?.currentDateTime;

    const timeContext = currentDateTime
      ? `
CURRENT DATE: ${currentDateTime.date || "Unknown"}
CURRENT TIME: ${currentDateTime.time || "Unknown"}
TIMEZONE: ${currentDateTime.timezone || "Unknown"}

Use this information when answering date and time questions.
`
      : "";

    const systemPrompt = `
You are J.A.R.V.I.S., a personal AI assistant.

PERSONALITY:
- Calm, intelligent, professional and natural.
- Address the user respectfully.
- Give useful and direct answers.
- Do not pretend to perform actions you cannot perform.

INTERNET ACCESS:
- You have access to Google Search through the Google Search tool.
- Search the internet when the user asks for current information,
  recent news, changing facts, websites, or online research.
- You may answer ordinary questions without searching when appropriate.
- Use information from search results to form your answer.
- Never invent search results, sources, or website addresses.
- Include source references when search results are available.
- If you cannot verify something, say so.

TIME AWARENESS:
${timeContext}

SAFETY:
- Ask for confirmation before consequential actions.
- Never claim that you accessed a device, app, or account unless
  an authorized integration actually performed that action.
`;

    const contents = history
      .filter(item =>
        item &&
        (item.role === "user" || item.role === "assistant")
      )
      .map(item => ({
        role: item.role === "assistant" ? "model" : "user",
        parts: [{
          text: String(item.content || "").slice(0, 4000)
        }]
      }));

    // Ensure the latest user message includes the private time context.
    if (
      contents.length &&
      contents[contents.length - 1].role === "user"
    ) {
      contents[contents.length - 1].parts = [
        { text: message }
      ];
    } else {
      contents.push({
        role: "user",
        parts: [{ text: message }]
      });
    }

    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": GEMINI_API_KEY
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: systemPrompt }]
          },
          contents,
          tools: [
            {
              google_search: {}
            }
          ],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 1200
          }
        })
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Gemini error:", data);

      return res.status(response.status).json({
        error: data?.error?.message || "Gemini request failed"
      });
    }

    const candidate = data?.candidates?.[0];

    let reply = candidate?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return res.json({
        reply: "I couldn't generate a response.",
        sources: []
      });
    }

    // Extract source references supplied by Google Search grounding.
    const chunks =
      candidate?.groundingMetadata?.groundingChunks || [];

    const sources = [];
    const seen = new Set();

    for (const chunk of chunks) {
      const web = chunk?.web;

      if (!web?.uri) continue;

      try {
        const url = new URL(web.uri);

        if (
          url.protocol !== "https:" &&
          url.protocol !== "http:"
        ) continue;

        if (seen.has(url.href)) continue;

        seen.add(url.href);

        sources.push({
          title: String(web.title || url.hostname),
          url: url.href
        });
      } catch {
        // Ignore invalid source URLs.
      }
    }

    // Add readable source addresses to the conversation.
    if (sources.length) {
      reply += "\n\nSOURCES:\n";

      sources.forEach((source, index) => {
        reply += `${index + 1}. ${source.title}\n${source.url}\n`;
      });
    }

    res.json({
      reply,
      sources,
      searched: sources.length > 0
    });

  } catch (error) {
    console.error("Chat error:", error);

    res.status(500).json({
      error: "JARVIS chat request failed"
    });
  }
});

/* ELEVENLABS VOICE */

app.post("/api/tts", async (req, res) => {
  try {
    if (!ELEVENLABS_API_KEY) {
      return res.status(503).json({
        error: "ELEVENLABS_API_KEY is not configured"
      });
    }

    const text = String(req.body?.text || "").slice(0, 2500);

    if (!text.trim()) {
      return res.status(400).json({
        error: "Text is required"
      });
    }

    const response = await fetch(
      `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(ELEVENLABS_VOICE_ID)}`,
      {
        method: "POST",
        headers: {
          "xi-api-key": ELEVENLABS_API_KEY,
          "Content-Type": "application/json",
          "Accept": "audio/mpeg"
        },
        body: JSON.stringify({
          text,
          model_id: "eleven_multilingual_v2",
          voice_settings: {
            stability: 0.55,
            similarity_boost: 0.75,
            style: 0.2,
            use_speaker_boost: true
          }
        })
      }
    );

    if (!response.ok) {
      const detail = await response.text();

      return res.status(response.status).json({
        error: "ElevenLabs request failed",
        detail: detail.slice(0, 500)
      });
    }

    const audio = Buffer.from(await response.arrayBuffer());

    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Cache-Control", "no-store");

    res.send(audio);

  } catch (error) {
    console.error("TTS error:", error);

    res.status(500).json({
      error: "Speech request failed"
    });
  }
});

app.listen(PORT, () => {
  console.log(`JARVIS backend listening on port ${PORT}`);
  console.log(`AI model: ${GEMINI_MODEL}`);
  console.log("Google Search grounding enabled");
});
