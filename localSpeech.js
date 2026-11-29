import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const worker = fileURLToPath(new URL("./transcribe.py", import.meta.url));
const interpreter =
  process.platform === "win32" ? "./.venv/Scripts/python.exe" : "./.venv/bin/python";
const python = process.env.RELAY_PYTHON || fileURLToPath(new URL(interpreter, import.meta.url));

export function transcribe(audio) {
  return new Promise((resolve, reject) => {
    const child = spawn(python, [worker], {
      stdio: ["pipe", "pipe", "ignore"],
      windowsHide: true,
      timeout: 600000,
      env: { ...process.env, HF_HUB_OFFLINE: "1" },
    });
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error("Local speech worker failed"));
      try {
        resolve(JSON.parse(output).text);
      } catch (error) {
        reject(error);
      }
    });
    child.stdin.end(audio);
  });
}
