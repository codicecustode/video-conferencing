export async function groq(path, body, headers = {}) {
  const key = process.env.GROQ_API_KEY?.trim();
  if (!key) throw new GroqError(503, "Set GROQ_API_KEY on the Relay server to enable meeting AI.");
  const response = await fetch("https://api.groq.com/openai/v1/" + path, {
    method: "POST",
    headers: { ...headers, Authorization: "Bearer " + key },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(120000),
  });
  if (response.status === 429)
    throw new GroqError(429, "Groq usage limit reached. Try again after the quota resets.");
  if (response.status === 413)
    throw new GroqError(
      413,
      "This input exceeds the Groq plan limit. Try a shorter recording or transcript.",
    );
  if ([401, 403].includes(response.status))
    throw new GroqError(503, "Check the Groq API key and model access on the Relay server.");
  if (!response.ok)
    throw new GroqError(502, "Groq could not process this request. Please try again.");
  return response.json();
}

class GroqError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function sendAIError(res, error) {
  if (error instanceof GroqError) return res.status(error.status).json({ error: error.message });
  return res.status(502).json({ error: "The meeting AI service could not respond. Try again." });
}
