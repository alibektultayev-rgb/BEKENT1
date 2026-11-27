import 'dotenv/config'
import app from './app.js'
import { testConnection } from './config/database.js'
import { logger } from './utils/logger.js'

const PORT = Number.parseInt(process.env.PORT || '5000', 10)

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.')
}

async function startServer() {
  try {
    await testConnection()
    logger.info('Database connection established')

    const server = app.listen(PORT, () => {
      logger.info(`MediAssist AI Backend running on port ${PORT}`)
      logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`)
    })

    const shutdown = (signal) => {
      logger.info(`${signal} received; shutting down`)
      server.close(async (error) => {
        if (error) logger.error('HTTP server shutdown failed', { error: error.message })
        try {
          const { closePool } = await import('./config/database.js')
          await closePool()
        } finally {
          process.exit(error ? 1 : 0)
        }
      })
    }
    process.once('SIGINT', () => shutdown('SIGINT'))
    process.once('SIGTERM', () => shutdown('SIGTERM'))
  } catch (error) {
    logger.error('Failed to start server:', error)
    process.exit(1)
  }
}

process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Rejection at:', promise, 'reason:', reason)
})

process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception:', error)
  process.exit(1)
})

startServer()
