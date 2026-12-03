import winston from "winston";

const customLevels = {
  levels: {
    error: 0,
    warn: 1,
    info: 2,
    http: 3,
    debug: 4,
  },
  colors: {
    error: "red",
    warn: "yellow",
    info: "green",
    http: "cyan",
    debug: "white",
  },
};

winston.addColors(customLevels.colors);

// "2026-12-03 15:20:31" in IST (the old split/reverse mixed the time into the date: "2026 15:20:31-12-03")
const istParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const istTimestamp = () => {
  const p = Object.fromEntries(istParts.formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
};

// Extra fields passed to the logger (logger.error('msg', { status, userId })) are printed as JSON
// after the message; before, they were silently dropped.
const safeJson = (value) => {
  try {
    return JSON.stringify(value);
  } catch {
    return '[unserializable details]';
  }
};

const logFormat = winston.format.printf(
  ({ timestamp, level, message, stack, ...meta }) => {
    const details = Object.keys(meta).length ? ` | ${safeJson(meta)}` : '';
    // A stack already starts with the message, so only repeat the message when there are details
    const text = stack ? (details ? `${message}${details}\n${stack}` : stack) : `${message}${details}`;
    return `${timestamp} [${level}]: ${text}`;
  }
);

const logger = winston.createLogger({
  levels: customLevels.levels,
  level: process.env.NODE_ENV === "development" ? "debug" : "http",

  format: winston.format.combine(
    winston.format.errors({ stack: true }),
    winston.format.timestamp({
      format: istTimestamp,
    }),
    logFormat
  ),

  transports: [
    // Console writes are synchronous on Windows and stall the server under load, so in
    // production only the log files are written (set LOG_TO_CONSOLE=true to keep the console).
    ...(process.env.NODE_ENV === "production" && process.env.LOG_TO_CONSOLE !== "true" ? [] : [new winston.transports.Console({
      format: winston.format.combine(
        winston.format.colorize({ all: true }),
        winston.format.errors({ stack: true }),
        winston.format.timestamp({
          format: istTimestamp,
        }),
        logFormat
      ),
    })]),

    new winston.transports.File({
      filename: "logs/error.log",
      level: "error",
    }),

    new winston.transports.File({
      filename: "logs/combined.log",
    }),
  ],
});

export default logger;