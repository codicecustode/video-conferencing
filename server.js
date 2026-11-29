import "dotenv/config";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { groq, sendAIError } from "./groq.js";
import { Server } from "socket.io";
import { attachLobby } from "./lobby.js";
import { meetingAssistant } from "./meetingAssistant.js";
import { openProfiles } from "./profiles.js";

const root = dirname(fileURLToPath(import.meta.url));
const app = express();
const server = createServer(app);
const io = new Server(server);
const profiles = await openProfiles(process.env.PROFILES_FILE || join(root, ".profiles.json"));
const iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
if (process.env.TURN_URL && process.env.TURN_USERNAME && process.env.TURN_PASSWORD) {
  iceServers.push({
    urls: process.env.TURN_URL,
    username: process.env.TURN_USERNAME,
    credential: process.env.TURN_PASSWORD,
  });
}

app.use(express.static(join(root, "public")));
app.use("/meeting-ai", meetingAssistant);
app.get("/features/recording", (_req, res) => {
  res.set("Cache-Control", "no-store").json({ enabled: Boolean(process.env.GROQ_API_KEY?.trim()) });
});
attachLobby(io, profiles, iceServers);

const upload = multer({ limits: { fileSize: 24 * 1024 * 1024, files: 1 } });
app.post("/transcript", upload.single("audioFile"), async (req, res) => {
  if (!req.file?.size) return res.status(400).json({ error: "An audio recording is required." });
  try {
    const form = new FormData();
    form.append(
      "file",
      new Blob([req.file.buffer], { type: req.file.mimetype }),
      req.file.originalname,
    );
    form.append("model", "whisper-large-v3-turbo");
    const result = await groq("audio/transcriptions", form);
    res.json({ text: result.text });
  } catch (error) {
    sendAIError(res, error);
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log("Video calls listening on port", port));
