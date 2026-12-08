import "server-only";

/**
 * Retrouve une variable d'environnement même si Vercel lui a ajouté un préfixe
 * (ex. STORAGE_DATABASE_URL, INVENTAIRE_BLOB_READ_WRITE_TOKEN).
 */
function findEnv(...suffixes: string[]): { name: string; value: string } | null {
  for (const s of suffixes) {
    if (process.env[s]) return { name: s, value: process.env[s]! };
  }
  for (const s of suffixes) {
    const key = Object.keys(process.env).find((k) => k.endsWith("_" + s) && process.env[k]);
    if (key) return { name: key, value: process.env[key]! };
  }
  return null;
}

export const dbEnv = () => findEnv("DATABASE_URL", "POSTGRES_URL");
export const blobEnv = () => findEnv("BLOB_READ_WRITE_TOKEN");

export class ConfigError extends Error {}
