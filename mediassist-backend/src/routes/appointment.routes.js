import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { createCrudController } from '../controllers/resource.controller.js'

const router = Router()
const appointments = createCrudController({
  table: 'appointments',
  columns: ['doctor_name', 'specialty', 'clinic_name', 'appointment_date', 'duration_minutes', 'status', 'notes', 'preparation_notes'],
  required: ['doctor_name', 'appointment_date'],
  orderBy: 'appointment_date DESC',
})

router.use(authenticate)
router.get('/', appointments.list)
router.post('/', appointments.create)
router.get('/:id', appointments.get)
router.put('/:id', appointments.update)
router.delete('/:id', appointments.remove)

export default router