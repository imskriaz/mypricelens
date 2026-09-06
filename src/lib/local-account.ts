/** The seeded local account used for development and release verification. */
export const LOCAL_ACCOUNT_EMAIL = "info@mypricelens.com";

export function isLocalAccountEmail(value: unknown): boolean {
  return String(value ?? "").trim().toLowerCase() === LOCAL_ACCOUNT_EMAIL;
}
