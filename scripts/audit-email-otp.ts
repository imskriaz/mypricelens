import { config as loadEnv } from "dotenv";
import { createServer, type Server, type Socket } from "node:net";
import { readFile } from "node:fs/promises";

loadEnv({ path: ".env.local", quiet: true });

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function startSmtpStub(): Promise<{ server: Server; port: number; messages: string[]; sockets: Set<Socket> }> {
  const messages: string[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.setEncoding("utf8");
    socket.on("close", () => sockets.delete(socket));
    socket.write("220 localhost PriceLens audit SMTP\r\n");

    let buffer = "";
    let dataMode = false;
    let dataLines: string[] = [];
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (;;) {
        const end = buffer.indexOf("\n");
        if (end < 0) break;
        const line = buffer.slice(0, end).replace(/\r$/, "");
        buffer = buffer.slice(end + 1);

        if (dataMode) {
          if (line === ".") {
            messages.push(dataLines.join("\n"));
            dataLines = [];
            dataMode = false;
            socket.write("250 2.0.0 accepted\r\n");
          } else {
            dataLines.push(line.startsWith("..") ? line.slice(1) : line);
          }
          continue;
        }

        const command = line.toUpperCase();
        if (command.startsWith("EHLO") || command.startsWith("HELO")) {
          socket.write("250-localhost\r\n250-AUTH PLAIN LOGIN\r\n250 PIPELINING\r\n");
        } else if (command.startsWith("AUTH PLAIN")) {
          socket.write("235 2.7.0 authenticated\r\n");
        } else if (command === "AUTH LOGIN") {
          socket.write("334 VXNlcm5hbWU6\r\n");
        } else if (/^[A-Z0-9+/=]+$/.test(line) && line.length > 4) {
          socket.write("235 2.7.0 authenticated\r\n");
        } else if (command.startsWith("MAIL FROM") || command.startsWith("RCPT TO")) {
          socket.write("250 2.1.0 ok\r\n");
        } else if (command === "DATA") {
          dataMode = true;
          socket.write("354 End data with <CR><LF>.<CR><LF>\r\n");
        } else if (command === "RSET" || command === "NOOP") {
          socket.write("250 2.0.0 ok\r\n");
        } else if (command === "QUIT") {
          socket.end("221 2.0.0 bye\r\n");
        } else {
          socket.write("250 2.0.0 ok\r\n");
        }
      }
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("SMTP audit server did not bind to a TCP port"));
        return;
      }
      resolve({ server, port: address.port, messages, sockets });
    });
  });
}

async function closeServer(server: Server, sockets: Set<Socket>): Promise<void> {
  for (const socket of sockets) socket.destroy();
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
}

async function main() {
  const { db } = await import("../src/lib/db");
  const {
    REDACTED_CONFIG_VALUE,
    applyAdminConfigUpdates,
    getSiteConfig,
    isOtpDevDisplayEnabled,
    redactSecretConfig,
  } = await import("../src/lib/config");
  const { getEmailReadiness, sendEmail, deliverQueuedEmails } = await import("../src/lib/email");
  const { issueLoginCode, verifyLoginCode } = await import("../src/lib/auth");
  const { verifyPassword } = await import("../src/lib/password");
  const { LOCAL_ACCOUNT_EMAIL } = await import("../src/lib/local-account");

  const auditStartedAt = new Date();
  const tag = `email-otp-audit-${Date.now().toString(36)}`;
  const sentAddress = `${tag}@example.invalid`;
  const otpAddress = `${tag}-otp@example.invalid`;
  const unavailableAddress = `${tag}-unavailable@example.invalid`;
  const rateAddress = `${tag}-rate@example.invalid`;
  const addresses = [sentAddress, otpAddress, unavailableAddress, rateAddress];
  const originalRows = await db.siteConfig.findMany({ where: { key: { startsWith: "email." } } });
  const originalOutbox = await db.emailLog.findMany({ where: { status: { in: ["QUEUED", "FAILED"] } } });
  const environmentKeys = [
    "EMAIL_API_KEY", "EMAIL_API_URL", "EMAIL_FROM", "EMAIL_REPLY_TO",
    "SMTP_HOST", "SMTP_PORT", "SMTP_SECURE", "SMTP_USER", "SMTP_PASSWORD", "SMTP_ALLOW_INSECURE_LOOPBACK",
  ] as const;
  const originalEnvironment = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
  let smtp: Awaited<ReturnType<typeof startSmtpStub>> | null = null;

  try {
    // Keep the drain audit scoped to its own messages. Restore these leases in
    // finally so existing queued mail never reaches the audit SMTP receiver.
    await db.emailLog.updateMany({
      where: { id: { in: originalOutbox.map((row) => row.id) } },
      data: { lastAttemptAt: new Date(Date.now() + 3600_000) },
    });
    for (const key of environmentKeys) process.env[key] = "";
    process.env.SMTP_ALLOW_INSECURE_LOOPBACK = "true";
    smtp = await startSmtpStub();

    await applyAdminConfigUpdates({
      "email.transport": "smtp",
      "email.from": "PriceLens Audit <audit@example.invalid>",
      "email.smtpHost": "127.0.0.1",
      "email.smtpPort": smtp.port,
      "email.smtpSecure": false,
      "email.smtpUser": "audit-user",
      "email.smtpPassword": "audit-password-not-for-output",
      "email.smtpReplyTo": "reply@example.invalid",
    });

    const configured = await getEmailReadiness();
    assert(configured.configured && configured.transport === "smtp", "SMTP readiness did not become configured");
    process.env.SMTP_PORT = "1";
    process.env.SMTP_SECURE = "true";

    const direct = await sendEmail({ to: sentAddress, subject: "SMTP regression", body: "SMTP delivery body" });
    assert(direct.status === "SENT", `Expected SMTP SENT, got ${direct.status}`);
    const directRow = await db.emailLog.findUnique({ where: { id: direct.id } });
    assert(directRow?.status === "SENT", "SMTP delivery was not persisted as SENT");
    assert(smtp.messages.some((message) => message.includes("SMTP delivery body")), "SMTP server did not receive the message body");

    const queuedRow = await db.emailLog.create({ data: {
      toEmail: sentAddress, subject: "Concurrent outbox", body: "Concurrent outbox regression", kind: "SYSTEM", status: "QUEUED",
    } });
    await Promise.all([deliverQueuedEmails(100), deliverQueuedEmails(100)]);
    const drainedRow = await db.emailLog.findUniqueOrThrow({ where: { id: queuedRow.id } });
    assert(drainedRow.status === "SENT" && drainedRow.attempts === 1, "Concurrent outbox drains did not claim delivery once");
    assert(smtp.messages.filter((message) => message.includes("Concurrent outbox regression")).length === 1, "Concurrent outbox drains delivered duplicate messages");

    const retryRow = await db.emailLog.create({ data: {
      toEmail: sentAddress, subject: "Outbox retry", body: "Outbox retry regression", kind: "SYSTEM", status: "FAILED",
      attempts: 1, lastAttemptAt: new Date(Date.now() - 6 * 60_000),
    } });
    await deliverQueuedEmails(100);
    const retried = await db.emailLog.findUniqueOrThrow({ where: { id: retryRow.id } });
    assert(retried.status === "SENT" && retried.attempts === 2, "Failed outbox message was not retried after the delay");

    const rawConfig = await getSiteConfig();
    assert(rawConfig["email.smtpPassword"] === "audit-password-not-for-output", "SMTP secret was not stored server-side");
    const redacted = redactSecretConfig(rawConfig);
    assert(redacted["email.smtpPassword"] === REDACTED_CONFIG_VALUE, "SMTP secret was not redacted");
    assert(!JSON.stringify(redacted).includes("audit-password-not-for-output"), "Redacted config serialized the SMTP secret");
    await applyAdminConfigUpdates({ "email.smtpPassword": "" });
    assert((await getSiteConfig())["email.smtpPassword"] === "audit-password-not-for-output", "Blank admin value erased the SMTP secret");
    await applyAdminConfigUpdates({ "email.smtpPassword": REDACTED_CONFIG_VALUE });
    assert((await getSiteConfig())["email.smtpPassword"] === "audit-password-not-for-output", "Redaction marker replaced the SMTP secret");

    const missingPhone = await issueLoginCode({ email: otpAddress, purpose: "LOGIN", devDisplay: false });
    assert(!missingPhone.ok && missingPhone.status === 400 && /phone/i.test(missingPhone.error), "New account did not require phone");
    assert(await db.loginCode.count({ where: { email: otpAddress } }) === 0, "Missing-phone request persisted an OTP");
    assert(await db.user.count({ where: { email: otpAddress } }) === 0, "Missing-phone request created a user");
    const invalidPhone = await issueLoginCode({ email: otpAddress, phone: "12", purpose: "LOGIN", devDisplay: false });
    assert(!invalidPhone.ok && invalidPhone.status === 400, "Invalid new-account phone was accepted");

    const mismatchedPassword = await issueLoginCode({
      email: otpAddress,
      name: "OTP Audit User",
      phone: "+8801700000099",
      password: "audit-password",
      passwordConfirmation: "different-password",
      purpose: "LOGIN",
      devDisplay: false,
    });
    assert(!mismatchedPassword.ok && mismatchedPassword.status === 400, "Mismatched registration passwords were accepted");
    assert(await db.loginCode.count({ where: { email: otpAddress } }) === 0, "Invalid registration persisted an OTP");

    const issued = await issueLoginCode({
      email: otpAddress,
      name: "OTP Audit User",
      phone: "+8801700000099",
      password: "audit-password",
      passwordConfirmation: "audit-password",
      purpose: "LOGIN",
      devDisplay: true,
    });
    assert(issued.ok, `Configured OTP request failed: ${"error" in issued ? issued.error : "unknown"}`);
    assert(issued.devCode === null, "Non-local OTP response exposed a development code");
    assert(issued.deliveryStatus === "SENT", `Expected OTP email SENT, got ${issued.deliveryStatus}`);
    assert(await db.loginCode.count({ where: { email: otpAddress, usedAt: null } }) === 1, "Delivered OTP was not persisted");
    assert(smtp.messages.some((message) => message.includes("Your MyPriceLens sign-in code")), "SMTP server did not receive the OTP email");
    const deliveredCode = [...smtp.messages].reverse().map((message) => message.match(/sign-in code is (\d{6})/i)?.[1]).find(Boolean);
    assert(deliveredCode, "Could not recover the delivered audit code from the SMTP stub");
    const otpLogs = await db.emailLog.findMany({ where: { toEmail: otpAddress } });
    assert(otpLogs.every((row) => row.body === "[redacted one-time sign-in message]"), "OTP plaintext reached the durable outbox");
    const concurrent = await Promise.all([
      verifyLoginCode(otpAddress, deliveredCode, { createSession: false }),
      verifyLoginCode(otpAddress, deliveredCode, { createSession: false }),
    ]);
    assert(concurrent.filter((result) => result.ok).length === 1, "One-time code was accepted more than once concurrently");
    const createdUser = await db.user.findUnique({ where: { email: otpAddress } });
    assert(createdUser?.phone === "+8801700000099", "New account did not persist the required phone");
    assert(createdUser?.name === "OTP Audit User", "New account did not persist the required name");
    assert(await verifyPassword("audit-password", createdUser?.passwordHash ?? "otp"), "Verified registration did not persist its password hash");

    for (let index = 0; index < 4; index++) {
      const replacement = await issueLoginCode({ email: rateAddress, phone: "+8801700000077" });
      assert(replacement.ok, "OTP rate limit rejected an allowed replacement");
    }
    const lastSlot = await Promise.all(Array.from({ length: 3 }, () => issueLoginCode({ email: rateAddress, phone: "+8801700000077" })));
    assert(lastSlot.filter((result) => result.ok).length === 1, "Concurrent requests exceeded the hourly OTP limit");
    assert(lastSlot.filter((result) => !result.ok && result.status === 429).length === 2, "OTP replacements did not count toward the hourly limit");
    assert(await db.loginCode.count({ where: { email: rateAddress } }) === 5, "OTP limit persisted more than five hourly reservations");

    assert(isOtpDevDisplayEnabled({ "auth.otpDevDisplay": true }, "development", LOCAL_ACCOUNT_EMAIL), "Local OTP display should honor typed true in development");
    assert(!isOtpDevDisplayEnabled({ "auth.otpDevDisplay": true }, "development", "admin@pricelens.com"), "Former local address can expose an OTP");
    assert(!isOtpDevDisplayEnabled({ "auth.otpDevDisplay": true }, "development", otpAddress), "Arbitrary account can expose an OTP");
    assert(!isOtpDevDisplayEnabled({ "auth.otpDevDisplay": false }, "development", LOCAL_ACCOUNT_EMAIL), "Development OTP display ignored typed false");
    assert(!isOtpDevDisplayEnabled({ "auth.otpDevDisplay": true }, "production", LOCAL_ACCOUNT_EMAIL), "Production OTP display did not fail closed");

    const firstLocal = await issueLoginCode({ email: LOCAL_ACCOUNT_EMAIL, purpose: "LOGIN", devDisplay: true });
    const secondLocal = await issueLoginCode({ email: LOCAL_ACCOUNT_EMAIL, purpose: "LOGIN", devDisplay: true });
    assert(firstLocal.ok && /^\d{6}$/.test(firstLocal.devCode ?? ""), "Seeded local account did not expose its development OTP");
    assert(secondLocal.ok && /^\d{6}$/.test(secondLocal.devCode ?? ""), "Replacement local OTP was not exposed");
    const oldResult = await verifyLoginCode(LOCAL_ACCOUNT_EMAIL, firstLocal.devCode ?? "", { createSession: false });
    const newestResult = await verifyLoginCode(LOCAL_ACCOUNT_EMAIL, secondLocal.devCode ?? "", { createSession: false });
    assert(!oldResult.ok && newestResult.ok, "Replacement OTP did not invalidate the older code");

    await applyAdminConfigUpdates({}, ["email.smtpPassword"]);
    await applyAdminConfigUpdates({ "email.smtpHost": "", "email.from": "" });
    const unavailable = await getEmailReadiness();
    assert(!unavailable.configured, "Incomplete SMTP configuration was reported ready");
    const failedClosed = await issueLoginCode({
      email: unavailableAddress,
      phone: "+8801700000088",
      purpose: "LOGIN",
      devDisplay: false,
    });
    assert(!failedClosed.ok && failedClosed.status === 503, "OTP did not fail closed without delivery");
    assert(await db.loginCode.count({ where: { email: unavailableAddress, usedAt: null } }) === 0, "Undelivered OTP remained live");
    const queued = await db.emailLog.findFirst({ where: { toEmail: unavailableAddress }, orderBy: { createdAt: "desc" } });
    assert(queued?.status === "DISCARDED", "Unavailable OTP email was not discarded with its unusable code");

    const routeFiles = [
      "src/app/api/auth/otp/request/route.ts",
      "src/app/api/reports/route.ts",
      "src/app/api/comments/route.ts",
      "src/app/api/products/community/route.ts",
      "src/app/api/source-submissions/route.ts",
      "src/app/api/tickets/route.ts",
    ];
    for (const path of routeFiles) {
      const source = await readFile(path, "utf8");
      assert(source.includes("isOtpDevDisplayEnabled(config, process.env.NODE_ENV,"), `${path} does not pass environment and email to the typed OTP policy`);
      assert(!source.includes('auth.otpDevDisplay"] !== "false"'), `${path} still contains the string-comparison bug`);
    }

    console.log("PASS SMTP delivery persisted SENT and reached a real TCP SMTP server");
    console.log("PASS admin SMTP port and TLS settings override environment defaults");
    console.log("PASS concurrent outbox drains deliver once and failed messages retry after their delay");
    console.log("PASS SMTP password stayed server-only and survived blank/redacted saves");
    console.log("PASS typed OTP policy covers all six routes and production is fail-closed");
    console.log("PASS password-backed registration requires name, matching passwords, and persists only a password hash after verification");
    console.log("PASS local development toast code, replacement invalidation, and atomic one-time verification");
    console.log("PASS replaced codes count toward the hourly OTP limit and concurrent reservations cannot exceed it");
    console.log("PASS undelivered OTP codes are removed and the redacted outbox attempt is marked DISCARDED");
  } finally {
    if (smtp) await closeServer(smtp.server, smtp.sockets).catch(() => {});
    await db.loginCode.deleteMany({ where: { email: { in: addresses } } }).catch(() => {});
    await db.emailLog.deleteMany({ where: { toEmail: { in: addresses } } }).catch(() => {});
    await db.user.deleteMany({ where: { email: { in: addresses } } }).catch(() => {});
    await db.loginCode.deleteMany({ where: { email: LOCAL_ACCOUNT_EMAIL, createdAt: { gte: auditStartedAt } } }).catch(() => {});
    await db.emailLog.deleteMany({ where: { toEmail: LOCAL_ACCOUNT_EMAIL, createdAt: { gte: auditStartedAt } } }).catch(() => {});
    for (const row of originalOutbox) {
      await db.emailLog.update({ where: { id: row.id }, data: { lastAttemptAt: row.lastAttemptAt } });
    }
    await db.siteConfig.deleteMany({ where: { key: { startsWith: "email." } } }).catch(() => {});
    if (originalRows.length) {
      await db.siteConfig.createMany({
        data: originalRows.map((row) => ({
          key: row.key,
          value: row.value,
          type: row.type,
          category: row.category,
          label: row.label,
          hint: row.hint,
          updatedAt: row.updatedAt,
        })),
      }).catch(() => {});
    }
    for (const key of environmentKeys) {
      const value = originalEnvironment[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    assert(await db.loginCode.count({ where: { email: { in: addresses } } }) === 0, "OTP audit code cleanup left rows");
    assert(await db.emailLog.count({ where: { toEmail: { in: addresses } } }) === 0, "OTP audit outbox cleanup left rows");
    assert(await db.user.count({ where: { email: { in: addresses } } }) === 0, "OTP audit user cleanup left rows");
    await db.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
