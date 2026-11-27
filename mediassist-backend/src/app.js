import express from 'express'
import helmet from 'helmet'
import cors from 'cors'
import rateLimit from 'express-rate-limit'
import cookieParser from 'cookie-parser'
import morgan from 'morgan'
import { fileURLToPath } from 'url'
import path from 'path'

import { logger, stream } from './utils/logger.js'
import { errorHandler, notFound } from './middleware/error.middleware.js'

import authRoutes from './routes/auth.routes.js'
import aiRoutes from './routes/ai.routes.js'
import documentRoutes from './routes/document.routes.js'
import appointmentRoutes from './routes/appointment.routes.js'
import healthRoutes from './routes/health.routes.js'
import reportRoutes from './routes/report.routes.js'
import reminderRoutes from './routes/reminder.routes.js'
import usersRoutes from './routes/users.routes.js'
import healthRecordRoutes from './routes/health-records.routes.js'

const app = express()

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}))

// CORS - allowlist only
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3000',
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5174'
]
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true)
    } else {
      callback(new Error('Not allowed by CORS'))
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}))

// Rate limiting
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 100,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, message: 'Too many requests, please try again later.' }
})

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, message: 'Too many auth attempts, please try again later.' }
})

const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  skip: () => process.env.NODE_ENV === 'test',
  message: { success: false, message: 'AI rate limit exceeded.' }
})

app.use(globalLimiter)
app.use(cookieParser())
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))
app.use(morgan('combined', { stream }))

// Routes
app.use('/api/auth', authLimiter, authRoutes)
app.use('/api/users', usersRoutes)
app.use('/api/health-records', healthRecordRoutes)
app.use('/api/ai', aiLimiter, aiRoutes)
app.use('/api/documents', documentRoutes)
app.use('/api/appointments', appointmentRoutes)
app.use('/api/health', healthRoutes)
app.use('/api/reports', reportRoutes)
app.use('/api/reminders', reminderRoutes)

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({ success: true, message: 'MediAssist AI Backend is running', timestamp: new Date().toISOString() })
})

// 404 and error handlers
app.use(notFound)
app.use(errorHandler)

export default app
