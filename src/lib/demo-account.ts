/** The single seeded account used for local multi-role testing. */
export const DEMO_ACCOUNT_EMAIL = "admin@mypricelens.com";

export function isDemoAccountEmail(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === DEMO_ACCOUNT_EMAIL;
}
