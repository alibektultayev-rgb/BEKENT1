import { ZodError } from 'zod'
import { errorResponse } from '../utils/response.js'

/**
 * Formats Zod validation errors into a consistent array of { field, message } objects.
 * @param {ZodError} zodError
 * @returns {{ field: string, message: string }[]}
 */
function formatZodErrors(zodError) {
  return zodError.issues.map((e) => ({
    field: e.path.join('.') || '_root',
    message: e.message,
  }))
}

/**
 * validate - Validates req.body against the given Zod schema.
 *
 * Uses safeParse so errors are caught without throwing.
 * On success, replaces req.body with the parsed (coerced) data.
 *
 * @param {import('zod').ZodTypeAny} schema
 * @returns {import('express').RequestHandler}
 */
export function validate(schema) {
  return function (req, res, next) {
    const result = schema.safeParse(req.body)

    if (!result.success) {
      const errors = formatZodErrors(result.error)
      return res.status(400).json(
        errorResponse('Validation failed', 400, { errors })
      )
    }

    // Replace req.body with the parsed (and coerced/defaulted) value
    req.body = result.data
    next()
  }
}

/**
 * validateQuery - Validates req.query against the given Zod schema.
 *
 * On success, replaces req.query with the parsed data.
 *
 * @param {import('zod').ZodTypeAny} schema
 * @returns {import('express').RequestHandler}
 */
export function validateQuery(schema) {
  return function (req, res, next) {
    const result = schema.safeParse(req.query)

    if (!result.success) {
      const errors = formatZodErrors(result.error)
      return res.status(400).json(
        errorResponse('Query validation failed', 400, { errors })
      )
    }

    Object.defineProperty(req, 'query', { configurable: true, value: result.data })
    next()
  }
}

/**
 * validateParams - Validates req.params against the given Zod schema.
 *
 * On success, replaces req.params with the parsed data.
 *
 * @param {import('zod').ZodTypeAny} schema
 * @returns {import('express').RequestHandler}
 */
export function validateParams(schema) {
  return function (req, res, next) {
    const result = schema.safeParse(req.params)

    if (!result.success) {
      const errors = formatZodErrors(result.error)
      return res.status(400).json(
        errorResponse('Parameter validation failed', 400, { errors })
      )
    }

    req.params = result.data
    next()
  }
}
