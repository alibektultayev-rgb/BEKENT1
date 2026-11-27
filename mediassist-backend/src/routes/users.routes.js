import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { query } from '../config/database.js'
import { errorResponse, successResponse } from '../utils/response.js'

const router = Router()
const profileFields = [
  'blood_type',
  'height_cm',
  'weight_kg',
  'emergency_contact_name',
  'emergency_contact_phone',
  'insurance_provider',
  'insurance_policy_number',
  'primary_care_physician',
  'notes',
]

router.use(authenticate)

router.get('/profile', async (req, res, next) => {
  try {
    const result = await query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.date_of_birth, u.phone,
              u.role, u.created_at, hp.blood_type, hp.height_cm, hp.weight_kg,
              hp.emergency_contact_name, hp.emergency_contact_phone,
              hp.insurance_provider, hp.insurance_policy_number,
              hp.primary_care_physician, hp.notes
      FROM users u LEFT JOIN user_profiles hp ON hp.user_id = u.id
       WHERE u.id = $1`,
      [req.user.id]
    )
    if (!result.rows.length) return errorResponse(res, 'User not found', 404)
    return successResponse(res, { profile: result.rows[0] }, 'Profile retrieved')
  } catch (error) {
    return next(error)
  }
})

router.put('/profile', async (req, res, next) => {
  const entries = Object.entries(req.body || {}).filter(([key, value]) => profileFields.includes(key) && value !== undefined)
  if (!entries.length) return errorResponse(res, 'No valid profile fields provided', 400)
  try {
    const names = entries.map(([key]) => key)
    const values = entries.map(([, value]) => value)
    const placeholders = values.map((_, index) => `$${index + 2}`)
    const updates = names.map((name, index) => `${name} = $${index + 2}`)
    const result = await query(
      `INSERT INTO user_profiles (user_id, ${names.join(', ')})
       VALUES ($1, ${placeholders.join(', ')})
       ON CONFLICT (user_id) DO UPDATE SET ${updates.join(', ')}
       RETURNING *`,
      [req.user.id, ...values]
    )
    return successResponse(res, { profile: result.rows[0] }, 'Profile updated')
  } catch (error) {
    return next(error)
  }
})

export default router