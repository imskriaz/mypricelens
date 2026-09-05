import { getSiteConfig } from "./config";

/** HTTP SMS adapter. OTP text stays in memory and is never persisted or logged. */
export async function sendLoginSms(phone: string, code: string): Promise<boolean> {
  const config = await getSiteConfig();
  const endpoint = String(config["sms.httpUrl"] || process.env.SMS_HTTP_URL || "").trim();
  if (!endpoint) return false;
  try {
    const url = new URL(endpoint);
    if (url.username || url.password || url.hash) return false;
    if (url.protocol !== "https:" && !(url.protocol === "http:" && ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname))) return false;
    const token = String(config["sms.httpToken"] || process.env.SMS_HTTP_TOKEN || "").trim();
    const response = await fetch(url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10_000),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ to: phone, body: `Your MyPriceLens sign-in code is ${code}. It expires in 10 minutes.` }),
    });
    await response.body?.cancel();
    return response.ok;
  } catch { return false; }
}
