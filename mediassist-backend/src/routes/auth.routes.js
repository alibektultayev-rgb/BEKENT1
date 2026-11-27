import { Router } from 'express'
import { register, login, getMe, logout } from '../controllers/auth.controller.js'
import { authenticate } from '../middleware/auth.middleware.js'

const router = Router()

// Public routes
router.post('/register', register)
router.post('/login', login)

// Protected routes — require a valid JWT
router.get('/me', authenticate, getMe)
router.post('/logout', authenticate, logout)

export default router
