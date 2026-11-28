export async function openMedia() {
  if (!navigator.mediaDevices) throw new Error("Camera and microphone require HTTPS or localhost.");
  return navigator.mediaDevices.getUserMedia({ video: true, audio: true });
}

export function createPeer({ stream, iceServers, send, onRemoteStream, onState }) {
  const connection = new RTCPeerConnection({ iceServers });
  const candidates = [];
  stream.getTracks().forEach((track) => connection.addTrack(track, stream));

  connection.onicecandidate = ({ candidate }) => {
    if (candidate) send({ candidate });
  };
  connection.ontrack = ({ streams }) => onRemoteStream(streams[0]);
  connection.onconnectionstatechange = () => onState(connection.connectionState);

  async function setLocal(description) {
    await connection.setLocalDescription(description);
    send({ description: connection.localDescription });
  }

  return {
    async offer() {
      await setLocal(await connection.createOffer());
    },
    async receive({ description, candidate }) {
      if (description) {
        await connection.setRemoteDescription(description);
        for (const queued of candidates.splice(0)) await connection.addIceCandidate(queued);
        if (description.type === "offer") await setLocal(await connection.createAnswer());
      } else if (candidate) {
        if (connection.remoteDescription) await connection.addIceCandidate(candidate);
        else candidates.push(candidate);
      }
    },
    close() {
      connection.close();
    },
  };
}
