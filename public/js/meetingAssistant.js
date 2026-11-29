import { element } from "./view.js";

let transcript = "";
let session;
let voice;
let listening = false;
let speech;

function speak(text) {
  if (!window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  speech = new SpeechSynthesisUtterance(text);
  window.speechSynthesis.speak(speech);
}

function stopMic() {
  if (voice?.state === "recording") voice.stop();
}

export function setMeetingTranscript(text) {
  if (text && text === transcript) return;
  session?.abort();
  session = new AbortController();
  stopMic();
  voice = null;
  listening = false;
  window.speechSynthesis?.cancel();
  transcript = text;
  element("assistant").hidden = !text;
  element("items").replaceChildren();
  element("question").value = "";
  element("answer").textContent = "";
  element("evidence").textContent = "";
  element("ai-status").textContent = "";
  element("actions-status").textContent = "";
  element("read-answer").hidden = true;
  element("find-actions").hidden = false;
  element("find-actions").disabled = false;
  setAsking(false);
}

async function request(mode, data, signal) {
  const response = await fetch("/meeting-ai/" + mode, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ transcript, ...data }),
    signal,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request failed. Please try again.");
  return result;
}

function actionCard(item) {
  const card = document.createElement("form");
  card.className = "action-card";
  for (const [key, title] of [
    ["task", "Task"],
    ["owner", "Owner"],
    ["due", "Due"],
  ]) {
    const label = document.createElement("label");
    label.textContent = title;
    const input = document.createElement("input");
    input.value = item[key];
    input.required = key === "task";
    input.placeholder = "Unspecified";
    label.append(input);
    card.append(label);
  }
  const quote = document.createElement("blockquote");
  quote.textContent = item.quote;
  const keep = document.createElement("button");
  keep.className = "button primary";
  keep.textContent = "Keep";
  const dismiss = document.createElement("button");
  dismiss.type = "button";
  dismiss.className = "button";
  dismiss.textContent = "Dismiss";
  dismiss.onclick = () => card.remove();
  card.onsubmit = (event) => {
    event.preventDefault();
    const kept = keep.textContent === "Keep";
    card.querySelectorAll("input").forEach((input) => {
      input.readOnly = kept;
    });
    keep.textContent = kept ? "Edit" : "Keep";
    card.dataset.kept = String(kept);
  };
  card.append(quote, keep, dismiss);
  return card;
}

element("find-actions").onclick = async () => {
  const { signal } = session;
  const button = element("find-actions");
  button.disabled = true;
  element("actions-status").textContent = "Finding commitments…";
  try {
    const { items } = await request("actions", {}, signal);
    if (signal.aborted) return;
    element("items").replaceChildren(...items.map(actionCard));
    element("actions-status").textContent = items.length
      ? "Review the suggestions below."
      : "No explicit commitments found.";
    if (items.length) button.hidden = true;
  } catch (error) {
    if (!signal.aborted) element("actions-status").textContent = error.message;
  } finally {
    if (!signal.aborted) button.disabled = false;
  }
};

function setAsking(busy) {
  element("ask").disabled = busy;
  element("question").disabled = busy;
  element("voice-question").disabled = busy && !listening;
  element("voice-question").textContent = listening ? "Finish question" : "Ask by voice";
}

async function ask(question, aloud, signal) {
  if (!question.trim() || signal.aborted) return;
  setAsking(true);
  window.speechSynthesis?.cancel();
  element("answer").textContent = "";
  element("evidence").textContent = "";
  element("read-answer").hidden = true;
  element("ai-status").textContent = "Checking the transcript…";
  try {
    const result = await request("question", { question }, signal);
    if (signal.aborted) return;
    element("answer").textContent = result.answer;
    element("evidence").textContent = result.quote;
    element("read-answer").hidden = !window.speechSynthesis;
    element("ai-status").textContent = "";
    if (aloud) speak(result.answer);
  } catch (error) {
    if (!signal.aborted) element("ai-status").textContent = error.message;
  } finally {
    if (!signal.aborted) setAsking(false);
  }
}

element("question-form").onsubmit = (event) => {
  event.preventDefault();
  ask(element("question").value.trim(), false, session.signal);
};
element("read-answer").onclick = () => speak(element("answer").textContent);

element("voice-question").onclick = async () => {
  if (listening) {
    stopMic();
    return;
  }
  const { signal } = session;
  let stream;
  let timer;
  setAsking(true);
  window.speechSynthesis?.cancel();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (signal.aborted) return;
    const recorder = new MediaRecorder(stream);
    voice = recorder;
    const chunks = [];
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    const captured = new Promise((resolve, reject) => {
      recorder.onstop = resolve;
      recorder.onerror = () => reject(new Error("Microphone recording failed."));
    });
    recorder.start();
    listening = true;
    setAsking(true);
    element("ai-status").textContent = "Listening. Choose Finish question when you’re done.";
    timer = setTimeout(() => {
      if (recorder.state === "recording") recorder.stop();
    }, 60000);
    await captured;
    clearTimeout(timer);
    stream.getTracks().forEach((track) => track.stop());
    if (signal.aborted) return;
    listening = false;
    setAsking(true);
    element("ai-status").textContent = "Transcribing your question…";
    const form = new FormData();
    const mime = recorder.mimeType;
    const extension = mime.includes("mp4") ? "m4a" : mime.includes("ogg") ? "ogg" : "webm";
    form.append("audioFile", new Blob(chunks, { type: mime }), "question." + extension);
    const response = await fetch("/transcript", { method: "POST", body: form, signal });
    const result = await response.json();
    if (signal.aborted) return;
    if (!response.ok || !result.text?.trim())
      throw new Error(result.error || "No speech detected. Try again or type a question.");
    element("question").value = result.text;
    await ask(result.text, true, signal);
  } catch (error) {
    if (!signal.aborted)
      element("ai-status").textContent =
        error.name === "NotAllowedError"
          ? "Microphone access was denied. You can type your question."
          : error.message;
  } finally {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => track.stop());
    if (!signal.aborted) {
      listening = false;
      voice = null;
      setAsking(false);
    }
  }
};

element("voice-question").hidden = !navigator.mediaDevices?.getUserMedia || !window.MediaRecorder;
