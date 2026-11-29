export function createRecording(streams) {
  const context = new AudioContext();
  const destination = context.createMediaStreamDestination();
  const sources = streams
    .filter((stream) => stream.getAudioTracks().length)
    .map((stream) => {
      const source = context.createMediaStreamSource(stream);
      source.connect(destination);
      return source;
    });

  let recorder;
  try {
    recorder = new MediaRecorder(destination.stream);
    recorder.start();
  } catch (error) {
    context.close();
    throw error;
  }
  const chunks = [];
  const result = new Promise((resolve, reject) => {
    recorder.ondataavailable = ({ data }) => {
      if (data.size) chunks.push(data);
    };
    recorder.onstop = () => resolve(new Blob(chunks, { type: recorder.mimeType }));
    recorder.onerror = ({ error }) => reject(error);
  }).finally(() => {
    sources.forEach((source) => source.disconnect());
    destination.stream.getTracks().forEach((track) => track.stop());
    context.close();
  });
  return { recorder, result };
}
