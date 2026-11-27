import { ZodError } from 'zod'
import { logger } from '../utils/logger.js'
import { errorResponse } from '../utils/response.js'

/**
 * errorHandler - Global Express error-handling middleware.
 * Must be registered AFTER all routes with app.use(errorHandler).
 */
export function errorHandler(err, req, res, next) {
  const isProduction = process.env.NODE_ENV === 'production'

  // --- ZodError: validation failure (400) ---
  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }))
    return res.status(400).json(
      errorResponse('Validation failed', 400, { errors: fieldErrors })
    )
  }

  // --- JWT errors (401) ---
  if (
    err.name === 'JsonWebTokenError' ||
    err.name === 'NotBeforeError'
  ) {
    return res.status(401).json(errorResponse('Invalid authentication token', 401))
  }
  if (err.name === 'TokenExpiredError') {
    return res.status(401).json(errorResponse('Token has expired', 401))
  }

  // --- Multer errors ---
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json(
        errorResponse(
          `File too large. Maximum size is ${process.env.MAX_FILE_SIZE || '10MB'}.`,
          413
        )
      )
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json(
        errorResponse(`Unexpected file field: ${err.field}`, 400)
      )
    }
    return res.status(400).json(errorResponse(err.message, 400))
  }

  // Handle our custom upload file-type rejection (thrown with status 400)
  if (err.isUploadError) {
    return res.status(400).json(errorResponse(err.message, 400))
  }

  // --- PostgreSQL errors ---
  if (err.code) {
    switch (err.code) {
      // Unique violation
      case '23505': {
        // Extract the conflicting column from the detail string when available
        const detail = err.detail || ''
        const match = detail.match(/Key \((.+?)\)=/)
        const field = match ? match[1] : 'field'
        return res.status(409).json(
          errorResponse(`Conflict: ${field} already exists`, 409)
        )
      }
      // Foreign key violation
      case '23503':
        return res.status(400).json(
          errorResponse('Referenced resource does not exist', 400)
        )
      // Not-null violation
      case '23502':
        return res.status(400).json(
          errorResponse(`Missing required field: ${err.column}`, 400)
        )
      // Check violation
      case '23514':
        return res.status(400).json(
          errorResponse('Data failed constraint check', 400)
        )
      default:
        break
    }
  }

  // --- Generic / unexpected errors (500) ---
  const statusCode = err.statusCode || err.status || 500

  if (statusCode >= 500) {
    logger.error('Unhandled server error', {
      message: err.message,
      stack: isProduction ? undefined : err.stack,
      path: req.originalUrl,
      method: req.method,
      userId: req.user?.id,
    })
  }

  const message =
    statusCode < 500
      ? err.message || 'An error occurred'
      : 'Internal server error'

  return res.status(statusCode).json(errorResponse(message, statusCode))
}

/**
 * notFound - 404 handler for unmatched routes.
 * Register BEFORE errorHandler but AFTER all routes.
 */
export function notFound(req, res) {
  return res.status(404).json(
    errorResponse(`Route not found: ${req.method} ${req.originalUrl}`, 404)
  )
}
