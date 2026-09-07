import { config as loadEnv } from "dotenv";
import { createServer } from "node:http";
import { createHash, randomBytes } from "node:crypto";
loadEnv({ path: ".env.local", quiet: true });
const assert = (value: unknown, message: string): asserts value => { if (!value) throw new Error(message); };

async function main() {
  const { db } = await import("../src/lib/db");
  const { hashPassword, verifyPassword } = await import("../src/lib/password");
  const { normalizePhone, findPhoneUser } = await import("../src/lib/phone");
  const { issueLoginCode, verifyLoginCode, signInWithPassword } = await import("../src/lib/auth");
  const { redactSecretConfig } = await import("../src/lib/config");
  const marker = randomBytes(6).toString("hex");
  const email = `auth-audit-${marker}@example.invalid`;
  const duplicateEmail = `auth-audit-duplicate-${marker}@example.invalid`;
  const phone = `+1999${String(parseInt(marker.slice(0, 7), 16)).padStart(9, "0")}`;
  const password = randomBytes(18).toString("hex");
  const configKeys = ["sms.httpUrl", "sms.httpToken"];
  const beforeConfig = await db.siteConfig.findMany({ where: { key: { in: configKeys } } });
  const messages: { to: string; body: string }[] = [];
  let rejectDelivery = false;
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    if (rejectDelivery) { res.writeHead(503).end(); return; }
    messages.push(JSON.parse(body));
    res.writeHead(202).end();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("SMS stub failed to start");
  let userId: string | undefined;
  let subject: string | undefined;
  try {
    for (const [key, value] of [["sms.httpUrl", `http://127.0.0.1:${address.port}`], ["sms.httpToken", marker]]) {
      await db.siteConfig.upsert({ where: { key }, update: { value }, create: { key, value, type: "string", category: "general", label: key } });
    }
    const hash = await hashPassword(password);
    assert(await verifyPassword(password, hash), "Valid password rejected");
    assert(!(await verifyPassword(password, "scrypt$bad$zz")), "Malformed hash accepted");
    assert(!(await verifyPassword(password, "other$pricelens-seeded$" + "0".repeat(128))), "Wrong hash algorithm accepted");
    const user = await db.user.create({ data: { email, phone, name: "Auth audit fixture", passwordHash: hash } });
    userId = user.id;
    subject = createHash("sha256").update(`user:${user.id}`).digest("hex");
    assert(normalizePhone("+880 (1700) 000-000") === "+8801700000000", "International phone formatting mismatch");
    assert(normalizePhone("01700000000") === null, "Phone silently guessed country");
    assert((await signInWithPassword(email, password, { createSession: false })).ok, "Email password failed");
    assert((await signInWithPassword(phone, password, { createSession: false })).ok, "Phone password failed");
    const issued = await issueLoginCode({ email, phone, channel: "SMS", devDisplay: true });
    assert(issued.ok && issued.devCode === null && issued.channel === "sms", "SMS response or local delivery policy failed");
    assert(messages.length === 1 && messages[0].to === phone, "SMS delivery did not reach correct phone");
    const code = messages[0].body.match(/\b\d{6}\b/)?.[0];
    assert(code, "SMS provider did not receive code");
    assert(!(await verifyLoginCode(email, code, { createSession: false })).ok, "SMS code accepted through email channel");
    const concurrent = await Promise.all([1, 2].map(() => verifyLoginCode(email, code, { channel: "SMS", phone, createSession: false })));
    assert(concurrent.filter((r) => r.ok).length === 1, "SMS code was not single use");
    const rows = await db.loginCode.findMany({ where: { email } });
    assert(rows.every((r) => r.code !== code), "OTP plaintext persisted");
    assert(await db.emailLog.count({ where: { toEmail: email } }) === 0, "Phone OTP silently sent email");
    rejectDelivery = true;
    const failed = await issueLoginCode({ email, phone, channel: "SMS" });
    assert(!failed.ok && failed.status === 503, "Failed SMS provider reported success");
    assert(await db.loginCode.count({ where: { email, usedAt: null } }) === 0, "Undelivered SMS left usable code");
    await db.user.create({ data: { email: duplicateEmail, phone: phone.replace("+", "+ "), name: "Duplicate phone fixture" } });
    assert(await findPhoneUser(phone) === null, "Ambiguous phone selected an account");
    const ambiguous = await issueLoginCode({ email, phone, channel: "SMS" });
    assert(!ambiguous.ok && ambiguous.status === 401, "Ambiguous phone received a code");
    await db.user.deleteMany({ where: { email: duplicateEmail } });
    await db.user.update({ where: { id: user.id }, data: { active: false } });
    assert(!(await signInWithPassword(email, password, { createSession: false })).ok, "Inactive account signed in");
    await db.user.update({ where: { id: user.id }, data: { active: true } });
    await db.authAttempt.deleteMany({ where: { subject } });
    const attempts = await Promise.all(Array.from({ length: 7 }, (_, index) => signInWithPassword(index % 2 ? email : phone, "wrong-password", { createSession: false })));
    assert(attempts.filter((r) => !r.ok && r.status === 429).length === 2, "Parallel attempts exceeded shared email/phone budget");
    const blocked = await signInWithPassword(email, password, { createSession: false });
    assert(!blocked.ok && blocked.status === 429, "Password throttling did not persist");
    assert(redactSecretConfig({ "sms.httpToken": marker })["sms.httpToken"] !== marker, "SMS token leaked in client config");
    console.log("PASS email/phone password, async malformed-hash rejection, inactive accounts, shared durable concurrent throttle");
    console.log("PASS real local HTTP SMS delivery, no email substitution, OTP hash/channel/single-use, failed delivery cleanup, ambiguous phone rejection");
  } finally {
    await db.loginCode.deleteMany({ where: { email: { in: [email, duplicateEmail] } } });
    if (subject) await db.authAttempt.deleteMany({ where: { subject } });
    if (userId) await db.session.deleteMany({ where: { userId } });
    await db.user.deleteMany({ where: { email: { in: [email, duplicateEmail] } } });
    await db.siteConfig.deleteMany({ where: { key: { in: configKeys } } });
    if (beforeConfig.length) await db.siteConfig.createMany({ data: beforeConfig });
    assert(await db.user.count({ where: { email: { in: [email, duplicateEmail] } } }) === 0, "Auth audit user cleanup failed");
    assert(await db.loginCode.count({ where: { email } }) === 0, "Auth audit code cleanup failed");
    if (subject) assert(await db.authAttempt.count({ where: { subject } }) === 0, "Auth audit attempt cleanup failed");
    assert(JSON.stringify(await db.siteConfig.findMany({ where: { key: { in: configKeys } }, orderBy: { key: "asc" } })) === JSON.stringify(beforeConfig.sort((a, b) => a.key.localeCompare(b.key))), "SMS configuration was not restored exactly");
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.$disconnect();
  }
  console.log("PASS exact fixture cleanup and SMS configuration restoration");
}
main().catch((error) => { console.error("Auth-method audit failed:", error instanceof Error ? error.message : "unknown"); process.exitCode = 1; });
