/** Treat user input as literal text rather than SQL LIKE wildcard syntax. */
export function literalSearchPattern(value: string): string {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}
