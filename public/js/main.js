import { AudioRecorder } from "./audioRecorder.js";

const socket = io();
const element = (id) => document.getElementById(id);
const localVideo = element("localVideo");
const remoteVideo = element("remoteVideo");
const target = element("targetSocketId");
const status = element("status");
const recordBtn = element("recordBtn");
const pauseBtn = element("pauseBtn");
const resumeBtn = element("resumeBtn");
const container = element("videoContainer");

let call = null;
let peers = [];
let localStream = null;
let remoteStream = null;
let mediaRequest = null;
let audioRecorder = null;
let iceServers = [{ urls: "stun:stun.l.google.com:19302" }];

socket.on("iceConfig", (turn) => {
  iceServers = [{ urls: "stun:stun.l.google.com:19302" }];
  if (turn?.url && turn.username && turn.credential) {
    iceServers.push({ urls: turn.url, username: turn.username, credential: turn.credential });
  }
});

function render() {
  const incoming = call?.phase === "incoming";
  element("incoming").hidden = !incoming;
  element("endCallBtn").style.display = call && !incoming ? "inline-block" : "none";
  element("callBtn").style.display = call ? "none" : "inline-block";
  element("callBtn").disabled = !socket.connected || !peers.includes(target.value.trim()) || target.value.trim() === socket.id;
  target.disabled = Boolean(call);
  recordBtn.disabled = !audioRecorder && !(call?.phase === "connected" && remoteStream);
  const list = element("socketList");
  list.replaceChildren();
  for (const id of peers) {
    const item = document.createElement("li");
    if (id === socket.id) {
      item.textContent = id + " (you)";
    } else {
      const button = document.createElement("button");
      button.textContent = id;
      button.disabled = Boolean(call);
      button.onclick = () => { target.value = id; render(); element("callBtn").focus(); };
      item.append(button);
    }
    list.append(item);
  }
}

function updateDevices() {
  for (const [kind, buttonId, iconId, on, off] of [
    ["audio", "toggle-audio", "audio-icon", "Mute microphone", "Unmute microphone"],
    ["video", "toggle-video", "video-icon", "Turn camera off", "Turn camera on"],
  ]) {
    const track = localStream?.getTracks().find((item) => item.kind === kind);
    const button = element(buttonId);
    button.disabled = !track;
    button.setAttribute("aria-label", track?.enabled ? on : off);
    element(iconId).className = "fas fa-" + (kind === "audio" ? "microphone" : "video") + (track?.enabled ? "" : "-slash");
    button.onclick = () => { track.enabled = !track.enabled; updateDevices(); };
  }
}

async function getMedia() {
  if (localStream) return localStream;
  if (!mediaRequest) {
    const request = navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    mediaRequest = request;
    try {
      const stream = await request;
      if (mediaRequest !== request) {
        stream.getTracks().forEach((track) => track.stop());
        return null;
      }
      localVideo.srcObject = localStream = stream;
      updateDevices();
      return stream;
    } finally {
      if (mediaRequest === request) mediaRequest = null;
    }
  }
  return mediaRequest;
}

function signal(event, session, payload = {}) {
  socket.emit(event, { to: session.peer, callId: session.id, ...payload });
}

function finish(message, notify = false) {
  if (notify && call && socket.connected) signal("hang-up", call);
  const pc = call?.pc;
  call = null;
  pc?.close();
  mediaRequest = null;
  localStream?.getTracks().forEach((track) => track.stop());
  localVideo.srcObject = localStream = null;
  remoteVideo.srcObject = remoteStream = null;
  container.classList.remove("call-active", "toggle-swapped");
  status.textContent = message;
  updateDevices();
  render();
}

async function negotiate(session) {
  try {
    const stream = await getMedia();
    if (session !== call) return;
    const pc = session.pc = new RTCPeerConnection({ iceServers });
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    const initialCandidates = [];
    let descriptionSent = false;
    pc.onicecandidate = ({ candidate }) => {
      if (call !== session || !candidate) return;
      if (descriptionSent) signal("ice-candidate", session, { candidate });
      else initialCandidates.push(candidate);
    };
    pc.ontrack = ({ streams }) => {
      if (call !== session) return;
      remoteVideo.srcObject = remoteStream = streams[0];
      render();
    };
    pc.onconnectionstatechange = () => {
      if (call !== session) return;
      if (pc.connectionState === "failed") finish("Connection failed. You can call again.", true);
      if (pc.connectionState === "connected") {
        session.phase = "connected";
        status.textContent = "In a call with " + session.peer;
        container.classList.add("call-active");
        render();
      }
    };
    if (session.offer) await applyRemote(session, session.offer);
    const description = session.offer ? await pc.createAnswer() : await pc.createOffer();
    await pc.setLocalDescription(description);
    if (call !== session) return;
    signal(description.type, session, { [description.type]: pc.localDescription });
    descriptionSent = true;
    for (const candidate of initialCandidates) signal("ice-candidate", session, { candidate });
  } catch {
    if (call === session) finish("Could not start the call. Check camera and microphone access and try again.", true);
  }
}

async function applyRemote(session, description) {
  await session.pc.setRemoteDescription(description);
  for (const candidate of session.candidates.splice(0)) await session.pc.addIceCandidate(candidate);
}

function matches(data) {
  return call && data.from === call.peer && data.callId === call.id;
}

target.oninput = render;
element("callBtn").onclick = () => {
  if (call || element("callBtn").disabled) return;
  call = { peer: target.value.trim(), id: crypto.randomUUID(), phase: "dialing", candidates: [] };
  status.textContent = "Calling " + call.peer + "…";
  render();
  negotiate(call);
};

socket.on("offer", (data) => {
  const session = { peer: data.from, id: data.callId, offer: data.offer, phase: "incoming", candidates: [] };
  if (call) {
    signal("hang-up", session, { reason: "busy" });
    return;
  }
  call = session;
  status.textContent = "Incoming call from " + call.peer;
  render();
});
element("acceptBtn").onclick = () => {
  if (call?.phase !== "incoming") return;
  call.phase = "connecting";
  status.textContent = "Connecting…";
  render();
  negotiate(call);
};
element("declineBtn").onclick = () => {
  if (!call) return;
  signal("hang-up", call, { reason: "declined" });
  finish("Call declined.");
};
element("endCallBtn").onclick = () => finish("Call ended.", true);

socket.on("answer", async (data) => {
  if (!matches(data) || call.phase !== "dialing") return;
  const session = call;
  session.phase = "connecting";
  status.textContent = "Connecting…";
  try {
    await applyRemote(session, data.answer);
  } catch {
    if (call === session) finish("Could not connect. Try calling again.", true);
  }
});
socket.on("ice-candidate", async (data) => {
  if (!matches(data) || !data.candidate) return;
  if (!call.pc?.remoteDescription) call.candidates.push(data.candidate);
  else {
    try { await call.pc.addIceCandidate(data.candidate); }
    catch (err) { console.warn("Could not add ICE candidate", err.name); }
  }
});
socket.on("hang-up", (data) => {
  if (matches(data)) finish(data.reason === "busy" ? "Participant is busy." : data.reason === "declined" ? "Call declined." : "Call ended.");
});
socket.on("socket-list", (ids) => {
  peers = ids;
  if (call && !ids.includes(call.peer)) finish("Participant left the lobby.");
  else if (!call) status.textContent = ids.length > 1 ? "Select a participant to call." : "Waiting for another participant…";
  render();
});
socket.on("disconnect", () => {
  peers = [];
  finish("Disconnected. Waiting to reconnect…");
});

localVideo.onclick = () => { if (call?.phase === "connected") container.classList.add("toggle-swapped"); };
remoteVideo.onclick = () => container.classList.remove("toggle-swapped");
getMedia().catch(() => {
  if (!call) status.textContent = "Allow camera and microphone access to use video calls.";
});
recordBtn.addEventListener("click", async () => {
  if (!audioRecorder) {
    console.log("Recording strarting......");

    //const { handleRecording } = await import('./webspeech.js');
    //handleRecording(); //this method uses the browser webspeech api for recording

    let combinedStream = new MediaStream([
      ...localStream.getTracks(),
      ...remoteStream.getTracks(),
    ]);
    audioRecorder = new AudioRecorder();
    audioRecorder.startRecording(combinedStream);

    pauseBtn.style.display = "inline-block";
    recordBtn.innerText = "End Recording";
  } else if (audioRecorder) {
    //const { handleStopRecording } = await import('./webspeech.js');
    //handleStopRecording();
    pauseBtn.style.display = "none";
    recordBtn.innerText = "RECORD";
    const stopped = audioRecorder.stopRecording();
    audioRecorder = null;
    resumeBtn.style.display = "none";
    render();
    const blob = await stopped;
    const file = new File([blob], "meetingRecording.webm", {
      type: "audio/webm",
    });
    const formData = new FormData();
    formData.append("audioFile", file);
    const response = await fetch("/transcript", {
      method: "POST",
      body: formData,
    });
  }
});

pauseBtn.addEventListener("click", () => {
  audioRecorder.pauseRecording();

  //after clicking pause button dissappear it
  pauseBtn.style.display = "none";

  // let the pause button dissappear and resume button show
  resumeBtn.style.display = "inline-block";
});
resumeBtn.addEventListener("click", () => {
  audioRecorder.resumeRecording();

  //after clicking resume button dissappear it
  resumeBtn.style.display = "none";

  // let the resume button dissappear and pause button show
  pauseBtn.style.display = "inline-block";
});
