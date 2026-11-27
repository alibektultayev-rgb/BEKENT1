import { query } from '../config/database.js'
import { successResponse, errorResponse, createdResponse } from '../utils/response.js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function createCrudController({ table, columns, required = [], orderBy = 'created_at DESC' }) {
  const allowedColumns = new Set(columns)

  function getId(req, res) {
    if (!UUID_PATTERN.test(req.params.id)) {
      errorResponse(res, 'Invalid resource ID', 400)
      return null
    }
    return req.params.id
  }

  return {
    async list(req, res, next) {
      try {
        const result = await query(
          `SELECT * FROM ${table} WHERE user_id = $1 ORDER BY ${orderBy} LIMIT 100`,
          [req.user.id]
        )
        return successResponse(res, { items: result.rows, count: result.rows.length }, 'Resources retrieved')
      } catch (error) {
        return next(error)
      }
    },

    async get(req, res, next) {
      const id = getId(req, res)
      if (!id) return
      try {
        const result = await query(`SELECT * FROM ${table} WHERE id = $1 AND user_id = $2`, [id, req.user.id])
        if (!result.rows.length) return errorResponse(res, 'Resource not found', 404)
        return successResponse(res, { item: result.rows[0] }, 'Resource retrieved')
      } catch (error) {
        return next(error)
      }
    },

    async create(req, res, next) {
      try {
        const entries = Object.entries(req.body || {}).filter(([key, value]) => allowedColumns.has(key) && value !== undefined)
        const provided = new Set(entries.map(([key]) => key))
        const missing = required.filter((key) => !provided.has(key) || req.body[key] === '')
        if (missing.length) return errorResponse(res, `Missing required fields: ${missing.join(', ')}`, 400)
        if (!entries.length) return errorResponse(res, 'No valid fields provided', 400)

        const keys = entries.map(([key]) => key)
        const values = entries.map(([, value]) => value)
        const placeholders = values.map((_, index) => `$${index + 2}`)
        const result = await query(
          `INSERT INTO ${table} (user_id, ${keys.join(', ')}) VALUES ($1, ${placeholders.join(', ')}) RETURNING *`,
          [req.user.id, ...values]
        )
        return createdResponse(res, { item: result.rows[0] }, 'Resource created')
      } catch (error) {
        return next(error)
      }
    },

    async update(req, res, next) {
      const id = getId(req, res)
      if (!id) return
      try {
        const entries = Object.entries(req.body || {}).filter(([key, value]) => allowedColumns.has(key) && value !== undefined)
        if (!entries.length) return errorResponse(res, 'No valid fields provided', 400)
        const assignments = entries.map(([key], index) => `${key} = $${index + 3}`)
        const values = entries.map(([, value]) => value)
        const result = await query(
          `UPDATE ${table} SET ${assignments.join(', ')} WHERE id = $1 AND user_id = $2 RETURNING *`,
          [id, req.user.id, ...values]
        )
        if (!result.rows.length) return errorResponse(res, 'Resource not found', 404)
        return successResponse(res, { item: result.rows[0] }, 'Resource updated')
      } catch (error) {
        return next(error)
      }
    },

    async remove(req, res, next) {
      const id = getId(req, res)
      if (!id) return
      try {
        const result = await query(`DELETE FROM ${table} WHERE id = $1 AND user_id = $2 RETURNING id`, [id, req.user.id])
        if (!result.rows.length) return errorResponse(res, 'Resource not found', 404)
        return successResponse(res, { id }, 'Resource deleted')
      } catch (error) {
        return next(error)
      }
    },
  }
}