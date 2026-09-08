import { createSign } from "node:crypto";
import { readFile } from "node:fs/promises";

type ServiceAccount = { client_email?: string; private_key?: string; token_uri?: string };
type DriveFile = { id?: string; webViewLink?: string };

function encode(value: string): string { return Buffer.from(value).toString("base64url"); }

async function credentials(): Promise<ServiceAccount | null> {
  const raw = process.env.GOOGLE_DRIVE_SERVICE_ACCOUNT_JSON?.trim();
  if (!raw) return null;
  const source = raw.startsWith("@") ? await readFile(raw.slice(1), "utf8") : raw;
  const value = JSON.parse(source) as ServiceAccount;
  if (!value.client_email || !value.private_key) throw new Error("Google Drive service-account credentials are incomplete");
  return value;
}

async function accessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = encode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = encode(JSON.stringify({ iss: account.client_email, scope: "https://www.googleapis.com/auth/drive.file", aud: account.token_uri || "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claim}`);
  const assertion = `${header}.${claim}.${signer.sign(account.private_key!, "base64url")}`;
  const response = await fetch(account.token_uri || "https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Google OAuth token request failed (${response.status})`);
  const payload = await response.json() as { access_token?: string };
  if (!payload.access_token) throw new Error("Google OAuth token response omitted access_token");
  return payload.access_token;
}

/** Upload a proof screenshot from a worker. Returns null when Drive is not configured. */
export async function uploadProofToDrive(input: { name: string; bytes: Buffer; mimeType: string }): Promise<{ id: string; webViewLink: string } | null> {
  const account = await credentials();
  if (!account) return null;
  const token = await accessToken(account);
  const boundary = `pricelens-${Date.now().toString(36)}`;
  const metadata: Record<string, unknown> = { name: input.name, mimeType: input.mimeType };
  const folder = process.env.GOOGLE_DRIVE_FOLDER_ID?.trim();
  if (folder) metadata.parents = [folder];
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}\r\n\r\n`),
    input.bytes,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const response = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": `multipart/related; boundary=${boundary}`, "content-length": String(body.byteLength) }, body, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`Google Drive upload failed (${response.status})`);
  const file = await response.json() as DriveFile;
  if (!file.id) throw new Error("Google Drive upload omitted file id");
  if (process.env.GOOGLE_DRIVE_PUBLIC_PROOFS?.trim().toLowerCase() !== "false") {
    const permission = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}/permissions`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ type: "anyone", role: "reader" }), signal: AbortSignal.timeout(15_000) });
    if (!permission.ok) throw new Error(`Google Drive public permission failed (${permission.status})`);
  }
  return { id: file.id, webViewLink: file.webViewLink || `https://drive.google.com/uc?id=${encodeURIComponent(file.id)}` };
}
