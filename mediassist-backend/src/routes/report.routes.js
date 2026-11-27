import { Router } from 'express'
import { z } from 'zod'
import { authenticate } from '../middleware/auth.middleware.js'
import { query } from '../config/database.js'
import { successResponse, errorResponse, createdResponse } from '../utils/response.js'

const router = Router()
const reportTypes = ['comprehensive', 'medication', 'appointment_history', 'document_summary']
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

router.use(authenticate)

router.get('/', async (req, res, next) => {
  try {
    const result = await query(
      'SELECT id, title, report_type, summary, generated_at, created_at FROM health_reports WHERE user_id = $1 ORDER BY generated_at DESC LIMIT 100',
      [req.user.id]
    )
    return successResponse(res, { reports: result.rows, count: result.rows.length }, 'Reports retrieved')
  } catch (error) {
    return next(error)
  }
})

router.post('/', async (req, res, next) => {
  const parsed = z.object({ report_type: z.enum(reportTypes).default('comprehensive') }).safeParse(req.body || {})
  if (!parsed.success) return errorResponse(res, 'Invalid report type', 400)
  const reportType = parsed.data.report_type
  try {
    const sections = {}
    if (['comprehensive', 'medication'].includes(reportType)) {
      const [profile, history, allergies, medications] = await Promise.all([
        query('SELECT blood_type, height_cm, weight_kg, primary_care_physician FROM user_profiles WHERE user_id = $1', [req.user.id]),
        query('SELECT condition_name, diagnosed_date, status, notes FROM health_records WHERE user_id = $1 ORDER BY diagnosed_date DESC NULLS LAST', [req.user.id]),
        query('SELECT allergen, reaction, severity FROM allergies WHERE user_id = $1 ORDER BY severity DESC', [req.user.id]),
        query('SELECT name, dosage, frequency, start_date, end_date, is_active FROM medications WHERE user_id = $1 ORDER BY is_active DESC, name', [req.user.id]),
      ])
      Object.assign(sections, { profile: profile.rows[0] || null, medical_history: history.rows, allergies: allergies.rows, medications: medications.rows })
    }
    if (['comprehensive', 'appointment_history'].includes(reportType)) {
      const appointments = await query('SELECT doctor_name, specialty, clinic_name, appointment_date, status FROM appointments WHERE user_id = $1 ORDER BY appointment_date DESC LIMIT 100', [req.user.id])
      sections.appointments = appointments.rows
    }
    if (['comprehensive', 'document_summary'].includes(reportType)) {
      const documents = await query('SELECT original_name, document_type, description, upload_date FROM medical_documents WHERE user_id = $1 ORDER BY upload_date DESC LIMIT 100', [req.user.id])
      sections.documents = documents.rows
    }
    const title = `${reportType.replaceAll('_', ' ')} health report`
    const result = await query(
      'INSERT INTO health_reports (user_id, title, report_type, content, summary) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [req.user.id, title, reportType, JSON.stringify(sections), `Generated ${new Date().toISOString()}`]
    )
    return createdResponse(res, { report: result.rows[0] }, 'Report generated')
  } catch (error) {
    return next(error)
  }
})

router.get('/:id', async (req, res, next) => {
  if (!idPattern.test(req.params.id)) return errorResponse(res, 'Invalid report ID', 400)
  try {
    const result = await query('SELECT * FROM health_reports WHERE id = $1 AND user_id = $2', [req.params.id, req.user.id])
    if (!result.rows.length) return errorResponse(res, 'Report not found', 404)
    return successResponse(res, { report: result.rows[0] }, 'Report retrieved')
  } catch (error) {
    return next(error)
  }
})

router.delete('/:id', async (req, res, next) => {
  if (!idPattern.test(req.params.id)) return errorResponse(res, 'Invalid report ID', 400)
  try {
    const result = await query('DELETE FROM health_reports WHERE id = $1 AND user_id = $2 RETURNING id', [req.params.id, req.user.id])
    if (!result.rows.length) return errorResponse(res, 'Report not found', 404)
    return successResponse(res, { id: req.params.id }, 'Report deleted')
  } catch (error) {
    return next(error)
  }
})

export default router