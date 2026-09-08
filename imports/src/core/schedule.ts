import { createHash } from "node:crypto";

export type HarvestSchedule = {
  syncIntervalHours: number;
  scheduleTimezone: string;
  scheduleWindowStart: string;
  scheduleWindowEnd: string;
  scheduleJitterMinutes: number;
  scheduleMaxRetries: number;
  scheduleRetryCount: number;
  scheduleBackoffMinutes: number;
};

function minuteOfDay(value: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return 0;
  return Math.min(23, Number(match[1])) * 60 + Math.min(59, Number(match[2]));
}

export function isWithinScheduleWindow(now: Date, schedule: Pick<HarvestSchedule, "scheduleTimezone" | "scheduleWindowStart" | "scheduleWindowEnd">): boolean {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: schedule.scheduleTimezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
  } catch {
    return false;
  }
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  const current = hour * 60 + minute;
  const start = minuteOfDay(schedule.scheduleWindowStart);
  const end = minuteOfDay(schedule.scheduleWindowEnd);
  if (start === end) return true;
  return start < end ? current >= start && current <= end : current >= start || current <= end;
}

function stableJitterMinutes(shopId: string, completedAt: Date, maximum: number): number {
  if (maximum <= 0) return 0;
  const day = completedAt.toISOString().slice(0, 10);
  const value = createHash("sha256").update(`${shopId}:${day}`).digest().readUInt32BE(0);
  return value % (maximum + 1);
}

export function nextScheduledRun(
  shopId: string,
  completedAt: Date,
  status: string,
  schedule: HarvestSchedule,
): { nextSyncAt: Date; scheduleRetryCount: number } {
  const succeeded = status === "SUCCESS" || status === "PARTIAL";
  if (succeeded) {
    const jitterMinutes = stableJitterMinutes(shopId, completedAt, Math.max(0, schedule.scheduleJitterMinutes));
    return {
      nextSyncAt: new Date(completedAt.getTime() + Math.max(1, schedule.syncIntervalHours) * 3_600_000 + jitterMinutes * 60_000),
      scheduleRetryCount: 0,
    };
  }

  const nextRetry = schedule.scheduleRetryCount + 1;
  if (nextRetry <= Math.max(0, schedule.scheduleMaxRetries)) {
    const backoff = Math.min(24 * 60, Math.max(1, schedule.scheduleBackoffMinutes) * 2 ** Math.max(0, nextRetry - 1));
    return { nextSyncAt: new Date(completedAt.getTime() + backoff * 60_000), scheduleRetryCount: nextRetry };
  }

  return {
    nextSyncAt: new Date(completedAt.getTime() + Math.max(1, schedule.syncIntervalHours) * 3_600_000),
    scheduleRetryCount: 0,
  };
}

export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

export function isValidClock(value: string): boolean {
  return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}
