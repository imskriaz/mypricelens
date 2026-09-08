import dns from "node:dns/promises";
import net from "node:net";

function privateIp(address: string): boolean {
  const value = address.toLowerCase().replace(/^\[|\]$/g, "");
  if (net.isIP(value) === 4) {
    const [a, b] = value.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (net.isIP(value) === 6) {
    const mapped = value.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
    if (mapped) return privateIp(mapped);
    return value === "::" || value === "::1" || value.startsWith("fc") || value.startsWith("fd") ||
      /^fe[89ab]/.test(value) || value.startsWith("ff");
  }
  return false;
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid page URL"); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error("Only public HTTP(S) URLs are permitted");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (privateIp(host)) throw new Error("Private network targets are not allowed");
  const addresses = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true });
  if (!addresses.length || addresses.some(({ address }) => privateIp(address))) throw new Error("Page host resolves to a private network address");
  return url;
}
