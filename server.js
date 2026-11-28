import express from 'express';
import multer from 'multer';
import OpenAI from 'openai';
import fs from 'fs'
import dotenv from "dotenv";
dotenv.config();
import { createServer } from 'http'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'
import { Server } from 'socket.io';
const app = express();
const server = createServer(app)

const io = new Server(server)

const upload = multer();

const __dirname = dirname(fileURLToPath(import.meta.url))

const turnConfig = {
    url: process.env.TURN_URL,
    username: process.env.TURN_USERNAME,
    credential: process.env.TURN_PASSWORD
};

app.use(express.static(join(__dirname, 'public')))
app.get('/', (req, res) => {
  //dirname(fileURLToPath(import.meta.url))
  res.sendFile(join(__dirname + '/public' + '/index.html'))
})

io.on('connection', (socket) => {

  socket.emit('iceConfig', turnConfig);

  io.emit('socket-list', Array.from(io.sockets.sockets.keys()))

  console.log("A user is connected with socket ID ---->", socket.id)

  for (const event of ['offer', 'answer', 'ice-candidate', 'hang-up']) {
    socket.on(event, (data) => {
      const peer = io.sockets.sockets.get(data?.to);
      if (peer && peer !== socket) {
        peer.emit(event, { ...data, from: socket.id });
      }
    });
  }

  socket.on('disconnect', (data) => {
    console.log("Disconnection Request Received.")
    console.log("Disconnection Request data", data)
    io.emit('socket-list', Array.from(io.sockets.sockets.keys()))
  })

});


app.post('/transcript', upload.single('audioFile'), async (req, res) => {
  const path = "temp.webm"
  try {
    console.log("[Endpoint transcript hit]")
    const openai = new OpenAI();
    const fileBuffer = req.file.buffer;

    fs.writeFileSync(path, fileBuffer);
    const transcription = await openai.audio.transcriptions.create({
      file: fs.createReadStream(path),
      model: "gpt-4o-transcribe",
    });

    console.log("This is the transcription text-->", transcription.text);

    res.status(200).json({
      text: transcription.text
    })
    fs.unlinkSync(path);
  } catch (err) {
    console.log("[ERROR]-->", err)
    res.status(500).json({ error: err.message });
  } finally {
    // always try to delete the file
    fs.unlink(path, (unlinkErr) => {
      if (unlinkErr) console.log("[UNLINK ERROR]-->", unlinkErr);
      else console.log("Temp file deleted successfully");
    });
  }
})


app.post('/summarizer', async (req, res) => {

  const { text } = req.body;
  const summarizer = new HuggingFaceSummarizer(process.env.HF_TOKEN);
  const summarizedText = await summarizer.summarize(text);

  //call the class for summarization

})


server.listen('3000', () => {
  console.log(dirname(fileURLToPath(import.meta.url)))
  console.log(`[RUNNING] -->  Server is running on port 3000 : http://localhost:3000`)
});
