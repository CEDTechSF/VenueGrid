const { createLogger, transports, format } = require('winston');
const path = require('path');

const logDir = path.join(__dirname, '..', 'logs');

const logger = createLogger({
  level: process.env.LOG_LEVEL || 'debug',
  format: format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json()
  ),
  transports: [
    new transports.Console({
      level: process.env.CONSOLE_LOG_LEVEL || 'debug',
      format: format.combine(format.colorize(), format.simple())
    }),
    new transports.File({ filename: path.join(logDir, 'server.log'), level: process.env.FILE_LOG_LEVEL || 'info' })
  ],
  exitOnError: false
});

function logDebug(event, details) {
  try {
    if (process.env.NODE_ENV === 'production' && !process.env.DEBUG) return;
    const safe = Object.assign({}, details || {});
    if (typeof safe.secret !== 'undefined') safe.secret = '[REDACTED]';
    logger.debug({ event, details: safe });
  } catch (e) {
    // swallow logging errors
  }
}

module.exports = { logger, logDebug };
