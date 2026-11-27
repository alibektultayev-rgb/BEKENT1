/**
 * Production-grade logger for MediAssist AI.
 *
 * Uses Winston with:
 *  - Daily rotating file transport  (logs/app-YYYY-MM-DD.log)
 *  - Separate rotating error log    (logs/error-YYYY-MM-DD.log)
 *  - Console transport (non-production only)
 *  - Automatic redaction of sensitive fields
 *
 * Exports:
 *  - logger : Winston Logger instance (default export)
 *  - stream : Morgan-compatible stream object
 */

import winston from 'winston';
import DailyRotateFile from 'winston-daily-rotate-file';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// ---------------------------------------------------------------------------
// Sensitive field redaction
// ---------------------------------------------------------------------------

/** Fields whose values must never appear in log output. */
const SENSITIVE_FIELDS = new Set([
  'password',
  'password_hash',
  'passwordHash',
  'token',
  'accessToken',
  'access_token',
  'refreshToken',
  'refresh_token',
  'authorization',
  'Authorization',
  'cookie',
  'Cookie',
  'secret',
  'api_key',
  'apiKey',
  'AI_API_KEY',
  'JWT_SECRET',
  'private_key',
  'privateKey',
  'ssn',
  'creditCard',
  'credit_card',
  'cardNumber',
  'card_number',
  'cvv',
]);

const REDACTED = '[REDACTED]';

/**
 * Recursively walk an object and replace sensitive field values.
 * Returns a new object; does not mutate the original.
 *
 * @param {unknown} obj
 * @param {number}  [depth=0]  - Guard against deeply nested or circular structures.
 * @returns {unknown}
 */
function redact(obj, depth = 0) {
  if (depth > 10) return obj; // depth guard
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== 'object') return obj;

  if (Array.isArray(obj)) {
    return obj.map((item) => redact(item, depth + 1));
  }

  const sanitised = {};
  for (const [key, value] of Object.entries(obj)) {
    if (SENSITIVE_FIELDS.has(key)) {
      sanitised[key] = REDACTED;
    } else if (typeof value === 'object' && value !== null) {
      sanitised[key] = redact(value, depth + 1);
    } else {
      sanitised[key] = value;
    }
  }
  return sanitised;
}

// ---------------------------------------------------------------------------
// Custom Winston format
// ---------------------------------------------------------------------------

const { combine, timestamp, printf, colorize, errors, json } = winston.format;

/** Format for human-readable console output. */
const consoleFormat = combine(
  colorize({ all: true }),
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  errors({ stack: true }),
  printf(({ level, message, timestamp: ts, stack, ...metadata }) => {
    const sanitisedMeta = redact(metadata);
    const metaStr =
      Object.keys(sanitisedMeta).length > 0
        ? `\n  ${JSON.stringify(sanitisedMeta, null, 2)}`
        : '';
    const stackStr = stack ? `\n${stack}` : '';
    return `${ts} [${level}]: ${message}${metaStr}${stackStr}`;
  })
);

/** Format for structured JSON file output. */
const fileFormat = combine(
  timestamp({ format: 'YYYY-MM-DD HH:mm:ss.SSS' }),
  errors({ stack: true }),
  winston.format((info) => {
    // Redact the entire info object before writing to file
    const sanitised = redact(info);
    return sanitised;
  })(),
  json()
);

// ---------------------------------------------------------------------------
// Transport configuration
// ---------------------------------------------------------------------------

const logsDir = path.resolve(__dirname, '../../logs');

/** Combined rotating log — all levels. */
const combinedRotateTransport = new DailyRotateFile({
  filename:     path.join(logsDir, 'app-%DATE%.log'),
  datePattern:  'YYYY-MM-DD',
  zippedArchive: true,
  maxSize:      '20m',
  maxFiles:     '30d',
  format:       fileFormat,
  level:        process.env.LOG_LEVEL || 'info',
});

/** Error-only rotating log. */
const errorRotateTransport = new DailyRotateFile({
  filename:     path.join(logsDir, 'error-%DATE%.log'),
  datePattern:  'YYYY-MM-DD',
  zippedArchive: true,
  maxSize:      '20m',
  maxFiles:     '90d',
  format:       fileFormat,
  level:        'error',
});

combinedRotateTransport.on('rotate', (oldFile, newFile) => {
  logger.info('Log file rotated', { oldFile: path.basename(oldFile), newFile: path.basename(newFile) });
});

errorRotateTransport.on('error', (err) => {
  console.error('[Logger] Error transport failure:', err.message);
});

// ---------------------------------------------------------------------------
// Logger instance
// ---------------------------------------------------------------------------

const transports = [combinedRotateTransport, errorRotateTransport];

if (process.env.NODE_ENV !== 'production') {
  transports.push(
    new winston.transports.Console({
      format: consoleFormat,
      level:  process.env.LOG_LEVEL || 'debug',
    })
  );
}

export const logger = winston.createLogger({
  level:            process.env.LOG_LEVEL || 'info',
  defaultMeta:      { service: 'mediassist-api' },
  transports,
  exitOnError:      false,
  exceptionHandlers: [
    new DailyRotateFile({
      filename:    path.join(logsDir, 'exceptions-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxFiles:    '30d',
      format:      fileFormat,
    }),
  ],
  rejectionHandlers: [
    new DailyRotateFile({
      filename:    path.join(logsDir, 'rejections-%DATE%.log'),
      datePattern: 'YYYY-MM-DD',
      zippedArchive: true,
      maxFiles:    '30d',
      format:      fileFormat,
    }),
  ],
});

// ---------------------------------------------------------------------------
// Morgan-compatible stream
// ---------------------------------------------------------------------------

/**
 * A writable stream that feeds Morgan HTTP access logs into Winston.
 * Usage: app.use(morgan('combined', { stream: stream }));
 */
export const stream = {
  write(message) {
    // Morgan appends a newline; trim it before logging
    logger.http(message.trim());
  },
};

// ---------------------------------------------------------------------------
// Convenience helpers
// ---------------------------------------------------------------------------

/**
 * Log an HTTP request with safe metadata.
 * Never include query parameters or request bodies — those may contain PII.
 *
 * @param {import('express').Request}  req
 * @param {import('express').Response} res
 * @param {number} durationMs
 */
export function logHttpRequest(req, res, durationMs) {
  logger.http('HTTP request', {
    method:    req.method,
    path:      req.path,       // path only — not full URL with query string
    status:    res.statusCode,
    duration:  `${durationMs}ms`,
    userAgent: req.get('User-Agent') || 'unknown',
    ip:        req.ip,
  });
}

export default logger;
