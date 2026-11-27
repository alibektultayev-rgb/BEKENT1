import fs from 'node:fs/promises'
import { query } from '../config/database.js'
import { documentAnalysisService } from '../services/documentAnalysis.service.js'
import { successResponse, errorResponse, createdResponse } from '../utils/response.js'
import { logger } from '../utils/logger.js'

const DOCUMENT_TYPES = new Set(['lab_result', 'prescription', 'imaging', 'discharge_summary', 'other'])
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export async function uploadDocument(req, res, next) {
  if (!req.file) return errorResponse(res, 'A document file is required', 400)
  const documentType = DOCUMENT_TYPES.has(req.body.document_type) ? req.body.document_type : 'other'
  try {
    const result = await query(
      `INSERT INTO medical_documents (user_id, filename, original_name, file_type, file_size, file_path, document_type, description)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id, filename, original_name, file_type, file_size, document_type, description, upload_date`,
      [req.user.id, req.file.filename, req.file.originalname, req.file.mimetype, req.file.size, req.file.path, documentType, req.body.description || null]
    )
    return createdResponse(res, { document: result.rows[0] }, 'Document uploaded')
  } catch (error) {
    await fs.unlink(req.file.path).catch(() => {})
    return next(error)
  }
}

export async function listDocuments(req, res, next) {
  try {
    const result = await query(
      `SELECT d.id, d.filename, d.original_name, d.file_type, d.file_size, d.document_type, d.description, d.upload_date,
              a.id AS analysis_id, a.analysis_text, a.key_findings, a.terminology_explanations, a.suggested_questions
       FROM medical_documents d LEFT JOIN document_analyses a ON a.document_id = d.id AND a.user_id = d.user_id
       WHERE d.user_id = $1 ORDER BY d.upload_date DESC LIMIT 100`,
      [req.user.id]
    )
    return successResponse(res, { documents: result.rows, count: result.rows.length }, 'Documents retrieved')
  } catch (error) {
    return next(error)
  }
}

export async function getDocument(req, res, next) {
  if (!UUID_PATTERN.test(req.params.id)) return errorResponse(res, 'Invalid document ID', 400)
  try {
    const result = await query(
      `SELECT d.id, d.filename, d.original_name, d.file_type, d.file_size, d.document_type, d.description, d.upload_date,
              a.id AS analysis_id, a.analysis_text, a.key_findings, a.terminology_explanations, a.suggested_questions
       FROM medical_documents d LEFT JOIN document_analyses a ON a.document_id = d.id AND a.user_id = d.user_id
       WHERE d.id = $1 AND d.user_id = $2`,
      [req.params.id, req.user.id]
    )
    if (!result.rows.length) return errorResponse(res, 'Document not found', 404)
    return successResponse(res, { document: result.rows[0] }, 'Document retrieved')
  } catch (error) {
    return next(error)
  }
}

export async function analyzeDocument(req, res, next) {
  if (!UUID_PATTERN.test(req.params.id)) return errorResponse(res, 'Invalid document ID', 400)
  try {
    const analysis = await documentAnalysisService.analyzeDocument(req.params.id, req.user.id)
    return successResponse(res, { analysis }, 'Document analysis completed')
  } catch (error) {
    return next(error)
  }
}

export async function deleteDocument(req, res, next) {
  if (!UUID_PATTERN.test(req.params.id)) return errorResponse(res, 'Invalid document ID', 400)
  try {
    const result = await query(
      'DELETE FROM medical_documents WHERE id = $1 AND user_id = $2 RETURNING id, file_path',
      [req.params.id, req.user.id]
    )
    if (!result.rows.length) return errorResponse(res, 'Document not found', 404)
    await fs.unlink(result.rows[0].file_path).catch((error) => {
      if (error.code !== 'ENOENT') logger.warn('Uploaded file could not be removed', { documentId: req.params.id, error: error.message })
    })
    return successResponse(res, { id: req.params.id }, 'Document deleted')
  } catch (error) {
    return next(error)
  }
}