import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import dotenv from "dotenv";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import { GoogleGenerativeAI } from "@google/generative-ai";

dotenv.config();
const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(bodyParser.json());

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

// Simple language detection (Devanagari / Hindi characters)
function detectLanguage(text) {
  const hindiPattern = /[\u0900-\u097F]/;
  return hindiPattern.test(text) ? "hindi" : "english";
}

// Load local knowledge base (can be multiple files)
function loadKnowledgeBase() {
  const kbDir = path.join(__dirname, "knowledge");
  if (!fs.existsSync(kbDir)) return [];

  const files = fs.readdirSync(kbDir);
  const knowledge = files
    .filter((f) => f.endsWith(".txt"))
    .map((file) => {
      const content = fs.readFileSync(path.join(kbDir, file), "utf8");
      return { file, content };
    });
  return knowledge;
}

// Simple retrieval: find relevant sections by keyword match
function retrieveRelevantInfo(query, knowledgeBase) {
  const lowerQuery = query.toLowerCase();
  const relevant = knowledgeBase.filter((doc) =>
    doc.content.toLowerCase().includes(lowerQuery)
  );
  if (relevant.length === 0) return "No specific information found in the knowledge base.";
  return relevant.map((r) => r.content).join("\n\n");
}

app.post("/ask", async (req, res) => {
  try {
    const { query } = req.body;
    console.log("🌾 User Query:", query);

    if (!query) return res.status(400).json({ error: "Query is required" });

    const language = detectLanguage(query);
    console.log(`🌐 Detected Language: ${language}`);

    // Load knowledge base
    const knowledgeBase = loadKnowledgeBase();
    const retrievedInfo = retrieveRelevantInfo(query, knowledgeBase);

    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });

    // RAG prompt: include retrieved info
    const prompt =
      language === "hindi"
        ? `आप एक कृषि सहायक AI हैं। नीचे दी गई जानकारी को ध्यान में रखें और किसान के प्रश्न का सरल हिंदी में उत्तर दें।\n\nसंदर्भ जानकारी:\n${retrievedInfo}\n\nप्रश्न: ${query}`
        : `You are an agricultural AI assistant. Use the following information to answer the farmer's question in simple English.\n\nReference Information:\n${retrievedInfo}\n\nQuestion: ${query}`;

    const result = await model.generateContent({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
    });

    const answer = result.response.text();
    console.log("✅ AI Response:", answer);
    res.json({ answer });
  } catch (error) {
    console.error("❌ Gemini API Error:", error.message || error);
    res.status(500).json({ error: "Failed to fetch AI response" });
  }
});

app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
