import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: "15mb" }));

const PORT = process.env.PORT || 8080;

// Gemini key: set GEMINI_API_KEY (recommended) or GOOGLE_API_KEY
// SECURITY: Never log or expose the API key
const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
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
  process.exit(1);
}

const ai = new GoogleGenAI({ apiKey });

// Vision-capable model (configurable)
const MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";

/**
 * Helper: Convert Data URL -> { mimeType, data(base64) }
 * Accepts: "data:image/png;base64,AAAA..."
 */
function parseDataUrl(dataUrl) {
  const match = /^data:(.+);base64,(.*)$/.exec(dataUrl || "");
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

app.get("/health", (_req, res) => res.json({ ok: true }));

/**
 * POST /api/visiontalk
 * body: {
 *  imageBase64: string (data URL),
 *  question: string,
 *  history?: [{role:"user"|"assistant", content:string}]
 * }
 */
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
        error: "Invalid imageBase64. Expected a data URL like data:image/png;base64,...."
      });
    }

    // Safe logging (do NOT log full base64)
    console.log(`[Request] Question length: ${question.length}, Image MIME: ${img.mimeType}, Model: ${MODEL}`);

    // Keep last N turns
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

    // Build conversation as Gemini "contents"
    // Each item is: { role: "user"|"model", parts: [{text:...}] }
    const contents = [];

    // Check if question starts with language instruction
    const hasLanguageInstruction = question.includes("CRITICAL:") || question.includes("MUST answer ONLY");
    
    // Add system instruction - language enforcement is CRITICAL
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
            "you MUST follow that instruction EXACTLY. " +
            "Respond ONLY in the specified language. Do NOT use any other language. " +
            "This is MANDATORY and takes highest priority."
        }
      ]
    });

    // Add prior chat
    for (const m of safeHistory) {
      contents.push({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      });
    }

    // Add current user message with image + question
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

    // Debug log: Question
    console.log("Question:", question);

    // Call Gemini generateContent
    const result = await ai.models.generateContent({
      model: MODEL,
      contents
    });

    // IMPORTANT: Extract response using result.text (not candidates parsing)
    const answerText = result?.text || "";

    // Debug log: Gemini response
    console.log("Gemini response:", result?.text);

    // Safe logging
    console.log(`[Response] Result text length: ${answerText.length}`);

    // If result.text is empty, return 500 error
    if (!answerText || answerText.trim().length === 0) {
      console.error("Gemini returned empty response.");
      return res.status(500).json({ error: "Gemini returned empty response." });
    }

    return res.json({ answer: answerText });
  } catch (err) {
    // Helpful error output (quota/model errors etc.)
    const msg = err?.message || "Server error";
    console.error("Gemini error:", msg);

    // Gemini errors can be quota/rate-limit too; return readable message
    return res.status(500).json({ error: msg });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Gemini backend running on http://localhost:${PORT}`);
  console.log(`✅ Model: ${MODEL}`);
  console.log(`✅ API key configured (length: ${apiKey.length} chars)`);
  // SECURITY: Never log the actual API key value
});
