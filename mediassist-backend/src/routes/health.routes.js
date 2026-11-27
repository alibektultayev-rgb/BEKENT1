import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { query } from '../config/database.js'
import { successResponse, errorResponse } from '../utils/response.js'
import { createCrudController } from '../controllers/resource.controller.js'

const router = Router()
const history = createCrudController({
  table: 'health_records',
  columns: ['condition_name', 'diagnosed_date', 'status', 'notes'],
  required: ['condition_name'],
})
const allergies = createCrudController({
  table: 'allergies',
  columns: ['allergen', 'reaction', 'severity'],
  required: ['allergen'],
})
const medications = createCrudController({
  table: 'medications',
  columns: ['name', 'dosage', 'frequency', 'start_date', 'end_date', 'prescribing_doctor', 'notes', 'is_active'],
  required: ['name'],
})

router.use(authenticate)

router.get('/profile', async (req, res, next) => {
  try {
    const result = await query('SELECT * FROM user_profiles WHERE user_id = $1', [req.user.id])
    return successResponse(res, { profile: result.rows[0] || null }, 'Health profile retrieved')
  } catch (error) {
    return next(error)
  }
})

router.put('/profile', async (req, res, next) => {
  const allowed = ['blood_type', 'height_cm', 'weight_kg', 'emergency_contact_name', 'emergency_contact_phone', 'insurance_provider', 'insurance_policy_number', 'primary_care_physician', 'notes']
  const entries = Object.entries(req.body || {}).filter(([key, value]) => allowed.includes(key) && value !== undefined)
  if (!entries.length) return errorResponse(res, 'No valid profile fields provided', 400)
  try {
    const columns = entries.map(([key]) => key)
    const values = entries.map(([, value]) => value)
    const updates = columns.map((key, index) => `${key} = $${index + 2}`)
    const result = await query(
      `INSERT INTO user_profiles (user_id, ${columns.join(', ')}) VALUES ($1, ${values.map((_, index) => `$${index + 2}`).join(', ')}) ON CONFLICT (user_id) DO UPDATE SET ${updates.join(', ')} RETURNING *`,
      [req.user.id, ...values]
    )
    return successResponse(res, { profile: result.rows[0] }, 'Health profile updated')
  } catch (error) {
    return next(error)
  }
})

router.get('/history', history.list)
router.post('/history', history.create)
router.get('/history/:id', history.get)
router.put('/history/:id', history.update)
router.delete('/history/:id', history.remove)
router.get('/allergies', allergies.list)
router.post('/allergies', allergies.create)
router.get('/allergies/:id', allergies.get)
router.put('/allergies/:id', allergies.update)
router.delete('/allergies/:id', allergies.remove)
router.get('/medications', medications.list)
router.post('/medications', medications.create)
router.get('/medications/:id', medications.get)
router.put('/medications/:id', medications.update)
router.delete('/medications/:id', medications.remove)

export default router