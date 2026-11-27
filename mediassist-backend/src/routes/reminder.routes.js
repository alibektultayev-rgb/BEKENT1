import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { createCrudController } from '../controllers/resource.controller.js'

const router = Router()
const reminders = createCrudController({
  table: 'reminders',
  columns: ['type', 'title', 'description', 'remind_at', 'is_recurring', 'recurrence_pattern', 'is_active', 'related_appointment_id', 'related_medication_id'],
  required: ['type', 'title', 'remind_at'],
  orderBy: 'remind_at ASC',
})

router.use(authenticate)
router.get('/', reminders.list)
router.post('/', reminders.create)
router.get('/:id', reminders.get)
router.put('/:id', reminders.update)
router.delete('/:id', reminders.remove)

export default router