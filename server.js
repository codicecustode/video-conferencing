import "dotenv/config";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { transcribe } from "./localSpeech.js";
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
attachLobby(io, profiles, iceServers);

const upload = multer({ limits: { fileSize: 24 * 1024 * 1024, files: 1 } });
app.post("/transcript", upload.single("audioFile"), async (req, res) => {
  if (!req.file?.size) return res.status(400).json({ error: "An audio recording is required." });
  try {
    res.json({ text: await transcribe(req.file.buffer) });
  } catch (error) {
    console.error("Local transcription failed", error.code || error.name);
    res.status(503).json({
      error:
        "Local transcription could not finish. Check the speech model setup or try a shorter recording.",
    });
  }
});

const port = process.env.PORT || 3000;
server.listen(port, () => console.log("Video calls listening on port", port));
