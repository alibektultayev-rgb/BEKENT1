import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { pool } from '../config/database.js'
import { logger } from '../utils/logger.js'

const directory = path.dirname(fileURLToPath(import.meta.url))

try {
  const schema = await fs.readFile(path.join(directory, 'schema.sql'), 'utf8')
  await pool.query(schema)
  logger.info('Database schema applied successfully')
} catch (error) {
  logger.error('Database schema migration failed', { error: error.message })
  process.exitCode = 1
} finally {
  await pool.end()
}