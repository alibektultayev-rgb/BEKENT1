import jwt from 'jsonwebtoken'
import { query } from '../config/database.js'
import { errorResponse } from '../utils/response.js'
import { logger } from '../utils/logger.js'

/**
 * authenticate - JWT authentication middleware.
 * Extracts token from Authorization header (Bearer) or httpOnly cookie.
 * Verifies token, looks up user in DB, and attaches req.user = { id, email, role }.
 */
export async function authenticate(req, res, next) {
  try {
    let token = null

    // 1. Try Authorization: Bearer <token>
    const authHeader = req.headers['authorization']
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim()
    }

    // 2. Fall back to httpOnly cookie
    if (!token && req.cookies && req.cookies.token) {
      token = req.cookies.token
    }

    if (!token) {
      return res.status(401).json(errorResponse('Authentication token required', 401))
    }

    // Verify signature and expiry
    let payload
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET)
    } catch (jwtErr) {
      if (jwtErr.name === 'TokenExpiredError') {
        return res.status(401).json(errorResponse('Token has expired', 401))
      }
      return res.status(401).json(errorResponse('Invalid authentication token', 401))
    }

    const userId = payload.sub || payload.userId
    if (!userId) {
      return res.status(401).json(errorResponse('Invalid token payload', 401))
    }

    // Fetch user from DB — only the columns we need
    const result = await query(
      'SELECT id, email, role, is_active FROM users WHERE id = $1',
      [userId]
    )

    if (result.rows.length === 0) {
      return res.status(401).json(errorResponse('User not found', 401))
    }

    const user = result.rows[0]

    if (!user.is_active) {
      return res.status(401).json(errorResponse('Account is deactivated', 401))
    }

    // Attach lightweight user object to request
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role,
    }

    next()
  } catch (err) {
    logger.error('authenticate middleware error', { error: err.message, stack: err.stack })
    next(err)
  }
}

/**
 * authorize - Role-based access control middleware factory.
 * @param  {...string} roles - Allowed roles (e.g. 'admin', 'doctor', 'patient')
 * @returns {Function} Express middleware
 */
export function authorize(...roles) {
  return function (req, res, next) {
    if (!req.user) {
      return res.status(401).json(errorResponse('Authentication required', 401))
    }

    if (!roles.includes(req.user.role)) {
      logger.warn('Unauthorized access attempt', {
        userId: req.user.id,
        userRole: req.user.role,
        requiredRoles: roles,
        path: req.originalUrl,
        method: req.method,
      })
      return res.status(403).json(
        errorResponse(
          `Access denied. Required role(s): ${roles.join(', ')}`,
          403
        )
      )
    }

    next()
  }
}
