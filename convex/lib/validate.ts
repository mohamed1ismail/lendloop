/**
 * Pure validation helpers, unit-tested in tests/validate.test.ts.
 * Used by the Convex mutations so the same rules run server-side every time.
 */

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(s + "T00:00:00Z");
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function validateDateRange(
  startDate: string,
  endDate: string,
  today: string,
): void {
  if (!isValidDateString(startDate) || !isValidDateString(endDate)) {
    throw new Error("Dates must be valid yyyy-mm-dd");
  }
  if (endDate < startDate) throw new Error("End date before start date");
  if (startDate < today) throw new Error("Start date is in the past");
}

export function validateToolInput(fields: {
  name: string;
  condition: string;
  description: string;
}): { name: string; condition: string; description: string } {
  const name = fields.name.trim();
  if (name.length < 2 || name.length > 80) throw new Error("Invalid tool name");
  const condition = fields.condition.trim();
  if (condition.length === 0 || condition.length > 60) {
    throw new Error("Invalid condition");
  }
  const description = fields.description.trim();
  if (description.length > 500) throw new Error("Description too long");
  return { name, condition, description };
}

export interface DatedRequest {
  _id?: unknown;
  status: string;
  startDate: string;
  endDate: string;
}

/** True when an existing request overlaps [startDate, endDate]. */
export function hasDateClash(
  existing: DatedRequest[],
  startDate: string,
  endDate: string,
  opts: { statuses: string[]; excludeId?: unknown } ,
): boolean {
  return existing.some(
    (r) =>
      opts.statuses.includes(r.status) &&
      (opts.excludeId === undefined || r._id !== opts.excludeId) &&
      r.startDate <= endDate &&
      r.endDate >= startDate,
  );
}
