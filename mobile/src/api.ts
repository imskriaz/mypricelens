export type Product = { slug: string; name: string; emoji: string; unit: string; bestPrice: number | null; bestShop?: { name: string } | null };
export type Offer = { id: string; title: string; unit: string; quantity: number; askingPrice: number; status: string; producer: { name: string }; bidCount: number };

const base = (process.env.EXPO_PUBLIC_API_URL || "http://127.0.0.1:3012").replace(/\/$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${base}${path}`, { ...init, headers: { accept: "application/json", ...(init?.headers ?? {}) } });
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(response.status === 401 ? "Please sign in to continue." : response.status === 429 ? "Please wait a moment before trying again." : "We could not complete your request. Please try again.");
  return json as T;
}

export const api = {
  health: () => request<{ ok: boolean; database: string }>("/api"),
  search: (country: string, q: string) => request<{ items: Product[] }>(`/api/search?country=${encodeURIComponent(country)}&q=${encodeURIComponent(q)}`),
  product: (country: string, slug: string) => request<{ product: Product }>(`/api/country/${encodeURIComponent(country)}/product/${encodeURIComponent(slug)}`),
  offers: (country: string) => request<{ offers: Offer[] }>(`/api/exchange?country=${encodeURIComponent(country)}`),
  requestOtp: (email: string, name: string) => request<{ devCode: string | null }>("/api/auth/otp/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, name, devDisplay: true }) }),
  verifyOtp: (email: string, code: string) => request<{ ok: boolean }>("/api/auth/otp/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email, code }) }),
};
