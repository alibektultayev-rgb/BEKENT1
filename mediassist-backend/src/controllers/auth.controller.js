import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import { z } from 'zod'
import { query } from '../config/database.js'
import { successResponse, errorResponse } from '../utils/response.js'
import { logger } from '../utils/logger.js'

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS, 10) || 12

// ---------------------------------------------------------------------------
// Zod schemas
// ---------------------------------------------------------------------------

const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(
      /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/,
      'Password must contain at least one uppercase letter, one lowercase letter, and one number'
    ),
  first_name: z.string().min(1, 'First name is required').max(100).optional(),
  firstName: z.string().min(1, 'First name is required').max(100).optional(),
  last_name: z.string().min(1, 'Last name is required').max(100).optional(),
  lastName: z.string().min(1, 'Last name is required').max(100).optional(),
  date_of_birth: z.string().optional(),
  dateOfBirth: z.string().optional(),
  phone: z.string().optional(),
}).refine((value) => value.first_name || value.firstName, {
  path: ['first_name'],
  message: 'First name is required',
}).refine((value) => value.last_name || value.lastName, {
  path: ['last_name'],
  message: 'Last name is required',
})

const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * generateToken - Signs a JWT for the given user.
 */
function generateToken(userId, role) {
  return jwt.sign(
    { sub: userId, role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  )
}

/**
 * setTokenCookie - Writes the JWT to a secure httpOnly cookie.
 */
function setTokenCookie(res, token) {
  const isProduction = process.env.NODE_ENV === 'production'

  // Parse cookie max-age from JWT_EXPIRES_IN (default 7 days)
  const expiresInStr = process.env.JWT_EXPIRES_IN || '7d'
  const match = expiresInStr.match(/^(\d+)([smhd])$/)
  let maxAgeMs = 7 * 24 * 60 * 60 * 1000 // 7 days fallback

  if (match) {
    const val = parseInt(match[1], 10)
    switch (match[2]) {
      case 's': maxAgeMs = val * 1000; break
      case 'm': maxAgeMs = val * 60 * 1000; break
      case 'h': maxAgeMs = val * 60 * 60 * 1000; break
      case 'd': maxAgeMs = val * 24 * 60 * 60 * 1000; break
    }
  }

  res.cookie('token', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? 'strict' : 'lax',
    maxAge: maxAgeMs,
    path: '/',
  })
}

/**
 * logAudit - Inserts a record into the audit_logs table.
 */
async function logAudit(userId, action, ipAddress, userAgent) {
  try {
    await query(
      `INSERT INTO audit_logs (user_id, action, table_name, ip_address, user_agent)
        VALUES ($1, $2, $3, $4, $5)`,
            [userId, action === 'USER_REGISTERED' ? 'INSERT' : action === 'USER_LOGOUT' ? 'UPDATE' : 'SELECT', 'users', ipAddress || null, userAgent || null]
    )
  } catch (err) {
    // Audit log failure must never surface to the client
    logger.error('logAudit failed', { userId, action, error: err.message })
  }
}

/**
 * stripSensitiveFields - Returns a copy of a user row without password_hash.
 */
function stripSensitiveFields(user) {
  const { password_hash, ...safeUser } = user
  return safeUser
}

// ---------------------------------------------------------------------------
// Controller: register
// ---------------------------------------------------------------------------

/**
 * POST /api/auth/register
 * Creates a new user account and returns a JWT.
 */
export async function register(req, res, next) {
  try {
    // 1. Validate request body
    const parsed = registerSchema.safeParse(req.body)
    if (!parsed.success) {
      const errors = parsed.error.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }))
      return errorResponse(res, 'Validation failed', 400, errors)
    }

    const {
      email,
      password,
      first_name: snakeFirstName,
      firstName,
      last_name: snakeLastName,
      lastName,
      date_of_birth: snakeDateOfBirth,
      dateOfBirth,
      phone,
    } = parsed.data
    const first_name = snakeFirstName || firstName
    const last_name = snakeLastName || lastName
    const date_of_birth = snakeDateOfBirth || dateOfBirth

    // 2. Check for duplicate email
    const existingUser = await query(
      'SELECT id FROM users WHERE email = $1',
      [email.toLowerCase()]
    )
    if (existingUser.rows.length > 0) {
      return errorResponse(res, 'An account with this email already exists', 409)
    }

    // 3. Hash password
    const password_hash = await bcrypt.hash(password, BCRYPT_ROUNDS)

    // 4. Insert user
    const insertResult = await query(
      `INSERT INTO users
         (email, password_hash, first_name, last_name, date_of_birth, phone, role, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, 'patient', true)
       RETURNING id, email, first_name, last_name, date_of_birth, phone, role, is_active, created_at`,
      [
        email.toLowerCase(),
        password_hash,
        first_name,
        last_name,
        date_of_birth || null,
        phone || null,
      ]
    )

    const newUser = {
      ...insertResult.rows[0],
      firstName: insertResult.rows[0].first_name,
      lastName: insertResult.rows[0].last_name,
      dateOfBirth: insertResult.rows[0].date_of_birth,
    }

    // 5. Create empty health_profile for the new user
    await query(
      `INSERT INTO user_profiles (user_id) VALUES ($1)
       ON CONFLICT (user_id) DO NOTHING`,
      [newUser.id]
    )

    // 6. Generate JWT
    const token = generateToken(newUser.id, newUser.role)

    // 7. Set httpOnly cookie
    setTokenCookie(res, token)

    // 8. Log audit event
    await logAudit(
      newUser.id,
      'USER_REGISTERED',
      req.ip || req.connection?.remoteAddress,
      req.headers['user-agent']
    )

    logger.info('New user registered', { userId: newUser.id, email: newUser.email })

    // 9. Return 201 — never expose password_hash
    return successResponse(res, {
      user: stripSensitiveFields(newUser),
      token,
    }, 'Account created successfully', 201)
  } catch (err) {
    next(err)
  }
}

// ---------------------------------------------------------------------------
// Controller: login
// ---------------------------------------------------------------------------

/**
 * POST /api/auth/login
 * Authenticates a user and returns a JWT.
 */
export async function login(req, res, next) {
  try {
    // 1. Validate request body
    const parsed = loginSchema.safeParse(req.body)
    if (!parsed.success) {
      const errors = parsed.error.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }))
      return errorResponse(res, 'Validation failed', 400, errors)
    }

    const { email, password } = parsed.data

    // 2. Look up user — intentionally include password_hash for comparison
    const result = await query(
      `SELECT id, email, password_hash, role, is_active, first_name, last_name,
              date_of_birth, phone, created_at
       FROM users
       WHERE email = $1`,
      [email.toLowerCase()]
    )

    // 3. Use a constant-time comparison path regardless of whether user exists
    //    to prevent timing-based email enumeration.
    const DUMMY_HASH = '$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy'
    const user = result.rows[0] || null
    const hashToCompare = user ? user.password_hash : DUMMY_HASH

    const passwordMatch = await bcrypt.compare(password, hashToCompare)

    if (!user || !passwordMatch) {
      // Same message for both "not found" and "wrong password" to prevent enumeration
      return errorResponse(res, 'Invalid email or password', 401)
    }

    if (!user.is_active) {
      return errorResponse(res, 'Account is deactivated', 401)
    }

    // 4. Generate JWT
    const token = generateToken(user.id, user.role)

    // 5. Set httpOnly cookie
    setTokenCookie(res, token)

    // 6. Log audit event
    await logAudit(
      user.id,
      'USER_LOGIN',
      req.ip || req.connection?.remoteAddress,
      req.headers['user-agent']
    )

    logger.info('User logged in', { userId: user.id, email: user.email })

    // 7. Return user data — strip password_hash
    return successResponse(res, {
      user: stripSensitiveFields(user),
      token,
    }, 'Login successful')
  } catch (err) {
    next(err)
  }
}

// ---------------------------------------------------------------------------
// Controller: getMe
// ---------------------------------------------------------------------------

/**
 * GET /api/auth/me
 * Returns the authenticated user's profile including health data.
 * Requires authenticate middleware.
 */
export async function getMe(req, res, next) {
  try {
    const result = await query(
      `SELECT
         u.id,
         u.email,
         u.first_name,
         u.last_name,
         u.date_of_birth,
         u.phone,
         u.role,
         u.is_active,
         u.created_at,
         u.updated_at,
         hp.blood_type,
         hp.height_cm,
         hp.weight_kg,
         hp.emergency_contact_name,
         hp.emergency_contact_phone,
         hp.insurance_provider,
         hp.insurance_policy_number,
         hp.primary_care_physician,
         hp.notes
       FROM users u
      LEFT JOIN user_profiles hp ON u.id = hp.user_id
       WHERE u.id = $1`,
      [req.user.id]
    )

    if (result.rows.length === 0) {
      return errorResponse(res, 'User not found', 404)
    }

    return successResponse(res, { user: stripSensitiveFields(result.rows[0]) }, 'Profile retrieved successfully')
  } catch (err) {
    next(err)
  }
}

// ---------------------------------------------------------------------------
// Controller: logout
// ---------------------------------------------------------------------------

/**
 * POST /api/auth/logout
 * Clears the auth cookie and records the logout event.
 * Requires authenticate middleware.
 */
export async function logout(req, res, next) {
  try {
    // Clear the token cookie
    res.clearCookie('token', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
      path: '/',
    })

    // Log audit event
    await logAudit(
      req.user.id,
      'USER_LOGOUT',
      req.ip || req.connection?.remoteAddress,
      req.headers['user-agent']
    )

    logger.info('User logged out', { userId: req.user.id, email: req.user.email })

    return successResponse(res, null, 'Logout successful')
  } catch (err) {
    next(err)
  }
}
