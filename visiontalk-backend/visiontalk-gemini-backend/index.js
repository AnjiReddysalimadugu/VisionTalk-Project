import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const app = express();

// CORS - production ready
const allowedOrigins = [
  process.env.FRONTEND_URL,
  "http://localhost:5173",
  "http://localhost:3000",
].filter(Boolean); // Remove undefined values

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) return callback(null, true);
      if (origin.endsWith(".vercel.app")) return callback(null, true);
      return callback(new Error("Not allowed by CORS"));
    },
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Output-Language",
      "X-Conversation-Id",
      "X-Mode",
    ],
  })
);

app.options("*", cors());

app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 8080;

// Gemini key: set GEMINI_API_KEY (recommended) or GOOGLE_API_KEY
// SECURITY: Never log or expose the API key
const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
<<<<<<< HEAD
if (!apiKey) {
  console.error("❌ ERROR: GEMINI_API_KEY is missing!");
  console.error("Please set GEMINI_API_KEY in your .env file.");
  console.error("Get your API key from: https://aistudio.google.com/app/apikey");
  process.exit(1);
}

// Verify API key is not empty string
if (apiKey.trim().length === 0) {
  console.error("❌ ERROR: GEMINI_API_KEY is empty!");
  console.error("Please set a valid GEMINI_API_KEY in your .env file.");
=======

if (!apiKey || apiKey.trim().length === 0) {
  console.error("❌ ERROR: GEMINI_API_KEY or GOOGLE_API_KEY is missing/empty!");
  console.error("Please set GEMINI_API_KEY or GOOGLE_API_KEY in your .env file.");
>>>>>>> 974bd04 (test)
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

function parseDataUrl(dataUrl) {
  const match = /^data:(.+);base64,(.*)$/.exec(dataUrl || "");
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

app.get("/health", (_req, res) => res.json({ ok: true, model: MODEL }));

app.post("/api/visiontalk", async (req, res) => {
  try {
    const { imageBase64, question, history } = req.body || {};

    if (!imageBase64 || typeof imageBase64 !== "string") {
      return res.status(400).json({ error: "imageBase64 (data URL) is required" });
    }
    if (!question || typeof question !== "string") {
      return res.status(400).json({ error: "question is required" });
    }

    const img = parseDataUrl(imageBase64);
    if (!img) {
      return res.status(400).json({
        error: "Invalid imageBase64. Expected data:image/png;base64,...."
      });
    }

    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m) =>
              m &&
              (m.role === "user" || m.role === "assistant") &&
              typeof m.content === "string"
          )
          .slice(-12)
      : [];

    const contents = [];

    // System instruction (kept as user-role text as you did)
    contents.push({
      role: "user",
      parts: [
        {
          text:
            "You are VisionTalk, a helpful assistant for visually impaired users. " +
            "Be clear and structured. If you see hazards (traffic, stairs, fire, sharp objects), warn clearly. " +
            "If reading text, preserve formatting and mention uncertain words. " +
            "\n\n⚠️ CRITICAL LANGUAGE RULE: " +
            "If the user's question contains a language instruction (like 'CRITICAL: You MUST answer ONLY in...'), " +
            "you MUST follow that instruction EXACTLY. Respond ONLY in the specified language."
        }
      ]
    });

    for (const m of safeHistory) {
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      });
    }

    contents.push({
      role: "user",
      parts: [
        { text: question },
        {
          inlineData: {
            mimeType: img.mimeType,
            data: img.data
          }
        }
      ]
    });

    const result = await ai.models.generateContent({
      model: MODEL,
      contents
    });

    const answerText = result?.text || "";
    if (!answerText.trim()) {
      return res.status(500).json({ error: "Gemini returned empty response." });
    }

    return res.json({ answer: answerText });
  } catch (err) {
    const msg = err?.message || "Server error";
    console.error("Gemini error:", msg);
    return res.status(500).json({ error: msg });
  }
});

<<<<<<< HEAD
export default app;
=======
app.listen(PORT, () => {
  console.log(`✅ Backend running on http://localhost:${PORT}`);
  console.log(`✅ Model: ${MODEL}`);
});
>>>>>>> 974bd04 (test)
