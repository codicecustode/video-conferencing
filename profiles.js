import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";

const digest = (token) => createHash("sha256").update(token).digest("hex");
const publicProfile = ({ id, name }) => ({ id, name });

export async function openProfiles(path) {
  const saved = await readFile(path, "utf8").catch((error) => {
    if (error.code === "ENOENT") return "[]";
    throw error;
  });
  let profiles = JSON.parse(saved);
  let pendingWrite = Promise.resolve();

  return {
    authenticate(token) {
      if (typeof token !== "string" || token.length !== 64) return null;
      const profile = profiles.find((entry) => entry.tokenHash === digest(token));
      return profile ? publicProfile(profile) : null;
    },
    list() {
      return profiles.map(publicProfile);
    },
    create(name) {
      const save = pendingWrite.then(async () => {
        const token = randomBytes(32).toString("hex");
        const profile = { id: randomUUID(), name, tokenHash: digest(token) };
        const updated = [...profiles, profile];
        await writeFile(path + ".tmp", JSON.stringify(updated), { mode: 0o600 });
        await rename(path + ".tmp", path);
        profiles = updated;
        return { profile: publicProfile(profile), token };
      });
      pendingWrite = save.catch(() => {});
      return save;
    },
  };
}
