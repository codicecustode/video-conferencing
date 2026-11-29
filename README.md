
  # 🎥 AI-Powered Video Conferencing App

  A real-time video conferencing web application built using WebRTC, Socket.IO, and Node.js, enhanced with hosted transcription, action items and voice Q&A.

  ---

  ## 🚀 Features

  ### 🔹 Real-Time Communication
  - Peer-to-peer video & audio calls using WebRTC
  - Socket.IO signaling server
  - STUN + TURN (coturn) support
  - Named contacts with online, offline, and in-call status
  - Incoming call ringtone, accept/decline controls, and unanswered call timeout
  - Camera and microphone activate after the call is accepted

  ### 🔹 Media Controls
  - Mute / unmute microphone
  - Enable / disable camera
  - Local preview during the call

  ### 🔹 Meeting Recording
  - Record combined audio (local + remote)
  - Pause & resume recording
  - Export as `.webm`

  ### 🔹 AI Transcription
  - Hosted speech recognition with Groq Whisper
  - Meeting Q&A and action items generated with Groq

  ---

  ## 🧠 Tech Stack

  **Frontend**
  - HTML, CSS, JavaScript (ES Modules)
  - WebRTC, MediaRecorder API
  - Socket.IO Client

  **Backend**
  - Node.js (ESM)
  - Express
  - Socket.IO
  - Multer
  - Groq hosted inference

  **Infrastructure**
  - STUN (Google)
  - TURN (Coturn)

  ```

  ## 📂 Project Structure

  video-conferencing/
  ├── public/
  │   ├── index.html
  │   └── js/
  │       ├── main.js
  │       ├── audioRecorder.js
  │       └── socket.io.js
  ├── server.js
  ├── groq.js
  ├── package.json
  ├── .gitignore
  └── README.md

  ```

  ## ⚙️ Environment Variables

  PORT=3000  

  TURN_URL=turn:your-turn-server:3478  
  TURN_USERNAME=your_turn_username  
  TURN_PASSWORD=your_turn_password  


  ---

  ## 🛠️ Setup

  npm install  
  npm run dev  

  Open http://localhost:3000 and enter a display name. Open a second browser profile or a private window to test calls with a different name. The same browser profile remembers your name and uses one active tab. Click **Enable ringtone** on a returning visit if your browser requires a fresh interaction for sound. Camera and microphone access require HTTPS when running outside localhost.

  The server stores profiles in `.profiles.json` by default. Set `PROFILES_FILE` to a writable path to keep contacts across server restarts or deployments. The JSON store is designed for a single server process.

  ---

  ## 🎙️ Recording & Transcription Flow

  1. Start recording during a call
  2. Local + remote audio merged
  3. Audio uploaded to `/transcript`
  4. The server sends the recording to Groq for transcription
  5. Transcript returned as JSON

  ---

  ## 🔌 API

  POST /transcript  
  multipart/form-data → audioFile  

  Response:
  {
    "text": "Transcribed meeting text"
  }

  ---

  ## 🧪 TODO

  - UI for meeting summaries
  - Auto-summarization
  - Multi-user calls
  - Chat support
  - Persistent meeting history

  ---

  ## 👨‍💻 Author

  Aman Kumar Singh  
  Backend Engineer | Node.js | WebRTC | AI Systems

  ---

  ## 📄 License

  ISC License

## Meeting assistant

After recording a call, choose **Transcribe** to unlock the assistant. **Find action items** extracts commitments with supporting excerpts. Review the task, owner and due date, then keep, edit or dismiss the suggestion. Reviewed items stay in the current page session.

Ask a question by typing or choose **Ask by voice**, speak, then choose **Finish question**. Relay sends the short audio clip for transcription and uses the meeting transcript to answer. Voice questions end automatically after one minute. The browser reads voice answers aloud when speech synthesis is available. Typed questions also have a read-aloud control.

### Hosted AI setup

Create a key in the [Groq Console](https://console.groq.com/keys) using a Free Plan organization. Set `GROQ_API_KEY` in the server environment or the project's ignored `.env` file and restart the server. No Python installation or model download is required. Relay sends audio to Whisper Large V3 Turbo and transcripts and questions to GPT-OSS 20B on Groq. Your browser reads answers aloud. Calls work without a key. Recording is enabled when the server has a Groq API key configured. Provider authentication and quota errors are reported when transcription is requested.

The account's Groq plan determines billing and quotas. Stay on the Free Plan for free usage. See [Groq rate limits](https://console.groq.com/docs/rate-limits).
