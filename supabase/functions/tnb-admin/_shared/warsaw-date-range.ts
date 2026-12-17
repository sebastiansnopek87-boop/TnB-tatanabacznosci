const WARSAW_OFFSET = new Intl.DateTimeFormat("en-US", {
  timeZone: "Europe/Warsaw",
  timeZoneName: "longOffset",
});

function midnightUtc(date: string): Date {
  const probe = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(probe.getTime()) || probe.toISOString().slice(0, 10) !== date) {
    throw new RangeError("Invalid calendar date.");
  }
  const offset = WARSAW_OFFSET.formatToParts(probe).find((part) => part.type === "timeZoneName")?.value;
  if (!offset || !/^GMT[+-]\d{2}:\d{2}$/.test(offset)) {
    throw new Error("Unable to resolve Europe/Warsaw UTC offset.");
  }
  return new Date(`${date}T00:00:00.000${offset.slice(3)}`);
}

function nextDate(date: string): string {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

export function warsawDayRange(date: string): { start: string; end: string } {
  const start = midnightUtc(date);
  const end = new Date(midnightUtc(nextDate(date)).getTime() - 1);
  return { start: start.toISOString(), end: end.toISOString() };
}
