import { Router } from 'express'
import { authenticate } from '../middleware/auth.middleware.js'
import { uploadDocument, handleUploadError } from '../middleware/upload.middleware.js'
import { analyzeDocument, deleteDocument, getDocument, listDocuments, uploadDocument as saveUpload } from '../controllers/document.controller.js'

const router = Router()
router.use(authenticate)
router.get('/', listDocuments)
router.post('/', uploadDocument, handleUploadError, saveUpload)
router.get('/:id', getDocument)
router.post('/:id/analyze', analyzeDocument)
router.delete('/:id', deleteDocument)

export default router