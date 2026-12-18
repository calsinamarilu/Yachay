import express from "express";
import { GoogleGenAI } from "@google/genai";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: "25mb" }));
app.use(express.static(__dirname));

const MODEL_NAME = process.env.GEMINI_MODEL || "gemini-3.8-flash";

function getClient() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error("Falta configurar GEMINI_API_KEY en Render.");
  }
  return new GoogleGenAI({ apiKey: key });
}

app.post("/api/chat-stream", async (req, res) => {
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");

  try {
    const { contents = [], systemInstruction } = req.body;
    const recentContents = Array.isArray(contents) ? contents.slice(-6) : [];
    const ai = getClient();

    const stream = await ai.models.generateContentStream({
      model: MODEL_NAME,
      contents: recentContents,
      config: { systemInstruction }
    });

    for await (const chunk of stream) {
      const piece = chunk?.text || "";
      if (piece) {
        res.write(`data: ${JSON.stringify({ delta: piece })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    res.write(`data: ${JSON.stringify({ error: err.message || "Error al generar respuesta." })}\n\n`);
    res.end();
  }
});

app.post("/api/chat", async (req, res) => {
  try {
    const { contents = [], systemInstruction } = req.body;
    const recentContents = Array.isArray(contents) ? contents.slice(-6) : [];
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: recentContents,
      config: { systemInstruction }
    });
    res.json({ text: response.text?.trim() || "" });
  } catch (err) {
    res.status(500).json({ error: err.message || "Error al generar respuesta." });
  }
});

app.post("/api/transcribe", async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body;
    const ai = getClient();
    const response = await ai.models.generateContent({
      model: MODEL_NAME,
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType: mimeType || "audio/webm", data: audioBase64 } },
            {
              text: "Transcribe exactamente lo que se dice en el audio (puede estar en Quechua Sureño, Aimara o Español). Devuelve solo el texto transcrito, sin explicaciones ni comillas."
            }
          ]
        }
      ]
    });
    res.json({ text: response.text?.trim() || "" });
  } catch (err) {
    res.status(500).json({ error: err.message || "Error al transcribir audio." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Rimay & Aru (${MODEL_NAME}) corriendo en puerto ${PORT}`);
});
