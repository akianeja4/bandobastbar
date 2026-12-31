/**
 * Encrypts cached till data at rest. Each prepared user has a key pair; the private half is
 * stored wrapped by their password and held in this tab only while they are unlocked.
 */
const SESSION = "pos-offline-key";
type Bytes = Uint8Array<ArrayBuffer>;
export type Vault = { publicKey: JsonWebKey; salt: Bytes; iv: Bytes; wrapped: ArrayBuffer };
export type Sealed = { sealed: 1; iv: Bytes; data: ArrayBuffer; keys: Record<string, ArrayBuffer> };
const RSA = { name: "RSA-OAEP", hash: "SHA-256" };
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function passwordKey(password: string, salt: Bytes) {
  const base = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 310000, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function remember(user: string, key: ArrayBuffer) {
  sessionStorage.setItem(
    SESSION,
    JSON.stringify({ user, key: btoa(String.fromCharCode(...new Uint8Array(key))) }),
  );
}
function session(): { user: string; key: string } | null {
  return JSON.parse(sessionStorage.getItem(SESSION) ?? "null");
}
export const forget = () => sessionStorage.removeItem(SESSION);
export const unlockedFor = (user: string) => session()?.user === user;

/** Unlocks this user's key, creating it on first use or after a password change. */
export async function openVault(user: string, password: string, old?: Vault): Promise<Vault> {
  if (old) {
    try {
      const key = await passwordKey(password, old.salt);
      remember(
        user,
        await crypto.subtle.decrypt({ name: "AES-GCM", iv: old.iv }, key, old.wrapped),
      );
      return old;
    } catch {
      // Password changed: make a new pair. The till cache is refreshed from the server.
    }
  }
  const pair = await crypto.subtle.generateKey(
    { ...RSA, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) },
    true,
    ["encrypt", "decrypt"],
  );
  const privateKey = await crypto.subtle.exportKey("pkcs8", pair.privateKey);
  const salt = random(16);
  const iv = random(12);
  const wrapped = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await passwordKey(password, salt),
    privateKey,
  );
  remember(user, privateKey);
  return { publicKey: await crypto.subtle.exportKey("jwk", pair.publicKey), salt, iv, wrapped };
}
export async function seal(value: unknown, readers: [string, JsonWebKey][]): Promise<Sealed> {
  const dataKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, true, [
    "encrypt",
  ]);
  const raw = await crypto.subtle.exportKey("raw", dataKey);
  const iv = random(12);
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    dataKey,
    new TextEncoder().encode(JSON.stringify(value)),
  );
  const keys: Sealed["keys"] = {};
  for (const [user, jwk] of readers) {
    const key = await crypto.subtle.importKey("jwk", jwk, RSA, false, ["encrypt"]);
    keys[user] = await crypto.subtle.encrypt(RSA, key, raw);
  }
  return { sealed: 1, iv, data, keys };
}
export const isSealed = (value: unknown): value is Sealed =>
  !!value && (value as Sealed).sealed === 1;
/** Returns undefined while locked. */
export async function unseal(value: Sealed): Promise<unknown> {
  const s = session();
  const wrapped = s && value.keys[s.user];
  if (!s || !wrapped) return undefined;
  try {
    const bytes = Uint8Array.from(atob(s.key), (c) => c.charCodeAt(0));
    const key = await crypto.subtle.importKey("pkcs8", bytes, RSA, false, ["decrypt"]);
    const raw = await crypto.subtle.decrypt(RSA, key, wrapped);
    const dataKey = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: value.iv },
      dataKey,
      value.data,
    );
    return JSON.parse(new TextDecoder().decode(data));
  } catch {
    return undefined;
  }
}
