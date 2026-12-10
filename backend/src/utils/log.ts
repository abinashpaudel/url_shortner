export type LogLevel = 'info' | 'warn' | 'error';

/**
 * Writes one structured JSON line to stdout (captured by CloudWatch in Lambda).
 * Never pass request or response bodies, tokens, or other secrets in `fields`.
 */
export function log(level: LogLevel, fields: Record<string, unknown>): void {
  console.log(JSON.stringify({ level, ...fields }));
}
