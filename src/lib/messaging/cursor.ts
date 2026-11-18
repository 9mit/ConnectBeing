import { z } from "zod";

// Preserve Postgres sub-millisecond precision. Legacy date-only cursors still work.
export function parseMessageCursor(value: string): { timestamp: string; id?: string } | null {
  const [timestamp, id, extra] = value.split("|");
  if (extra !== undefined || !timestamp || timestamp.length > 64 ||
    !/^\d{4}-\d{2}-\d{2}[T ][\d:.]+(?:Z|[+-]\d{2}(?::?\d{2})?)$/.test(timestamp) ||
    !Number.isFinite(Date.parse(timestamp)) ||
    (id !== undefined && !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) return null;
  return { timestamp, ...(id ? { id } : {}) };
}

export function encodeMessageCursor(timestamp: string, id: string): string {
  return `${timestamp}|${id}`;
}

export const messageCursorSchema = z.string().max(200).refine(
  value => parseMessageCursor(value) !== null,
  "Invalid message cursor.",
);
