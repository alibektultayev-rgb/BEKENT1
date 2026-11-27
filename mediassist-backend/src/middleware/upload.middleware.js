import multer from 'multer'
import path from 'path'
import crypto from 'crypto'
import { fileURLToPath } from 'url'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

// ---------------------------------------------------------------------------
// Allowed MIME types and their canonical extensions
// ---------------------------------------------------------------------------
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/jpg',
  'image/png',
])

const MIME_TO_EXT = {
  'application/pdf': '.pdf',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
}

// ---------------------------------------------------------------------------
// Storage engine — randomised filename, never trust client-supplied name
// ---------------------------------------------------------------------------
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadPath = process.env.UPLOAD_PATH
      ? path.resolve(process.env.UPLOAD_PATH)
      : path.resolve(__dirname, '../../uploads')

    cb(null, uploadPath)
  },

  filename: function (req, file, cb) {
    const randomHex = crypto.randomBytes(16).toString('hex')
    const ext = MIME_TO_EXT[file.mimetype] || path.extname(file.originalname).toLowerCase()
    cb(null, `${randomHex}${ext}`)
  },
})

// ---------------------------------------------------------------------------
// File filter — reject anything that is not PDF / JPG / JPEG / PNG
// ---------------------------------------------------------------------------
function fileFilter(req, file, cb) {
  if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
    cb(null, true)
  } else {
    const err = new Error(
      `Unsupported file type "${file.mimetype}". Allowed: PDF, JPG, JPEG, PNG.`
    )
    err.isUploadError = true // recognised by errorHandler in error.middleware.js
    cb(err, false)
  }
}

// ---------------------------------------------------------------------------
// Size limit — default 10 MB, overrideable via MAX_FILE_SIZE env var
// ---------------------------------------------------------------------------
function getFileSizeLimit() {
  const envVal = process.env.MAX_FILE_SIZE
  if (!envVal) return 10 * 1024 * 1024 // 10 MB

  // Accept bare numbers (bytes) or strings like "5MB", "2mb", "512KB"
  const match = String(envVal).match(/^(\d+(\.\d+)?)\s*(mb|kb|gb|b)?$/i)
  if (!match) return 10 * 1024 * 1024

  const value = parseFloat(match[1])
  const unit = (match[3] || 'b').toLowerCase()

  switch (unit) {
    case 'gb': return Math.floor(value * 1024 * 1024 * 1024)
    case 'mb': return Math.floor(value * 1024 * 1024)
    case 'kb': return Math.floor(value * 1024)
    default:   return Math.floor(value)
  }
}

const limits = {
  fileSize: getFileSizeLimit(),
  files: 1,
}

// ---------------------------------------------------------------------------
// Exports
// ---------------------------------------------------------------------------

/**
 * uploadDocument - single-file upload middleware.
 * Expects multipart/form-data with field name 'document'.
 */
export const uploadDocument = multer({ storage, fileFilter, limits }).single('document')

/**
 * handleUploadError - error-handling middleware specifically for Multer errors.
 * Wire up AFTER uploadDocument:
 *   router.post('/upload', uploadDocument, handleUploadError, controller)
 */
export function handleUploadError(err, req, res, next) {
  if (!err) return next()

  // Custom file-type rejection
  if (err.isUploadError) {
    return res.status(400).json({
      success: false,
      message: err.message,
      statusCode: 400,
    })
  }

  // Multer-native errors
  if (err.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      const limitMb = (getFileSizeLimit() / (1024 * 1024)).toFixed(0)
      return res.status(413).json({
        success: false,
        message: `File too large. Maximum allowed size is ${limitMb}MB.`,
        statusCode: 413,
      })
    }
    if (err.code === 'LIMIT_UNEXPECTED_FILE') {
      return res.status(400).json({
        success: false,
        message: `Unexpected file field: "${err.field}". Use field name "document".`,
        statusCode: 400,
      })
    }
    return res.status(400).json({
      success: false,
      message: err.message,
      statusCode: 400,
    })
  }

  // Pass any other errors to the global error handler
  next(err)
}
