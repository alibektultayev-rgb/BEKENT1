import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { createCrudController } from '../controllers/resource.controller.js'

const router = Router()
const records = createCrudController({
  table: 'health_records',
  columns: ['condition_name', 'diagnosed_date', 'status', 'notes'],
  required: ['condition_name'],
})

router.use(authenticate)
router.get('/', records.list)
router.post('/', records.create)
router.get('/:id', records.get)
router.put('/:id', records.update)
router.delete('/:id', records.remove)

export default router