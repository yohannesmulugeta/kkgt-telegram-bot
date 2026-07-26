export type Logger = {
  info: (message: string, meta?: Record<string, unknown>) => void;
  warn: (message: string, meta?: Record<string, unknown>) => void;
  error: (message: string, meta?: Record<string, unknown>) => void;
};

function write(level: string, message: string, meta?: Record<string, unknown>) {
  const safeMeta = meta ? JSON.stringify(meta) : "";
  process.stderr.write(`${JSON.stringify({ level, message, ts: new Date().toISOString() })}${safeMeta ? ` ${safeMeta}` : ""}\n`);
}

export const logger: Logger = {
  info: (message, meta) => write("info", message, meta),
  warn: (message, meta) => write("warn", message, meta),
  error: (message, meta) => write("error", message, meta),
};

