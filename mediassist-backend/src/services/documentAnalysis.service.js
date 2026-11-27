import pdf from 'pdf-parse/lib/pdf-parse.js'
import Tesseract from 'tesseract.js'
import fs from 'fs/promises'
import path from 'path'
import { getModel } from '../config/ai.js'
import { query } from '../config/database.js'
import { logger } from '../utils/logger.js'

export class DocumentAnalysisService {
  /**
   * Extract text from a file based on its type.
   * @param {string} filePath  - Absolute path to the uploaded file.
   * @param {string} fileType  - MIME type (e.g. 'application/pdf', 'image/jpeg').
   * @returns {Promise<string>} Extracted text, or empty string on failure.
   */
  async extractText(filePath, fileType) {
    try {
      if (fileType === 'application/pdf') {
        const buffer = await fs.readFile(filePath)
        const data = await pdf(buffer)
        return data.text || ''
      }

      if (
        fileType === 'image/jpeg' ||
        fileType === 'image/jpg' ||
        fileType === 'image/png'
      ) {
        const result = await Tesseract.recognize(filePath, 'eng', {
          logger: () => {}, // suppress verbose progress output
        })
        return result.data.text || ''
      }

      logger.warn('DocumentAnalysisService.extractText: unsupported file type', {
        fileType,
        filePath,
      })
      return ''
    } catch (err) {
      logger.error('DocumentAnalysisService.extractText failed', {
        error: err.message,
        filePath,
        fileType,
      })
      return ''
    }
  }

  /**
   * Analyse extracted medical document text using the Gemini AI model.
   *
   * @param {string} extractedText   - Text content of the document.
   * @param {string} documentType    - e.g. 'lab_result', 'prescription', 'imaging'.
   * @param {object} userContext     - Lightweight health context (blood_type, allergies, medications).
   * @returns {Promise<object>} Structured analysis result.
   */
  async analyzeWithAI(extractedText, documentType, userContext = {}) {
    const model = getModel({
      generationConfig: {
        temperature: 0.4,
        topK: 40,
        topP: 0.9,
        maxOutputTokens: 8192,
        candidateCount: 1,
      },
    })

    const contextSection = userContext
      ? `
PATIENT CONTEXT (use only for personalising explanations — do NOT diagnose):
- Blood type: ${userContext.blood_type || 'Not provided'}
- Known allergies: ${userContext.allergies?.length ? userContext.allergies.map((a) => a.allergen).join(', ') : 'None on record'}
- Current medications: ${userContext.medications?.length ? userContext.medications.map((m) => m.name).join(', ') : 'None on record'}
`
      : ''

    const prompt = `You are MediAssist AI, an educational health information assistant. Analyse the following medical document and return a structured JSON response.

DOCUMENT TYPE: ${documentType}
${contextSection}
DOCUMENT TEXT:
"""
${extractedText.slice(0, 12000)}
"""

Return ONLY valid JSON (no markdown code fences, no extra text) with EXACTLY this structure:
{
  "summary": "A clear, plain-language summary of what this document contains (2-4 sentences)",
  "key_findings": [
    { "finding": "Name or label of the finding", "explanation": "Plain-language explanation of what this means educationally" }
  ],
  "terminology_explanations": [
    { "term": "Medical term found in the document", "explanation": "Plain-language definition" }
  ],
  "suggested_questions": [
    "A specific question the patient could ask their doctor about this document"
  ],
  "reference_ranges": [
    { "test": "Test or measurement name", "value": "Patient's value as shown", "range": "Normal reference range if shown", "interpretation": "What this range generally means educationally — not a diagnosis" }
  ],
  "disclaimer": "The information provided by MediAssist AI is for educational purposes only and does not constitute medical advice, diagnosis, or treatment. Always seek the guidance of your physician or other qualified health provider with any questions you may have regarding a medical condition."
}

Rules:
- key_findings: list the most important findings (3-8 items). If none are discernible, return an empty array.
- terminology_explanations: explain every significant medical term (3-10 items). If none, return empty array.
- suggested_questions: provide 3-6 specific, actionable questions the patient can ask their doctor.
- reference_ranges: populate only if this is a lab result or similar document with measurable values; otherwise return empty array.
- NEVER diagnose. NEVER recommend or change medication. Frame everything as educational information.
- If the document text appears empty or unreadable, still return valid JSON with a summary explaining that the document could not be read.`

    try {
      const result = await model.generateContent(prompt)
      const responseText = result.response.text().trim()

      // Strip any accidental markdown fences
      const cleaned = responseText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/\s*```$/i, '')
        .trim()

      const parsed = JSON.parse(cleaned)

      // Ensure required keys exist with safe defaults
      return {
        summary: parsed.summary || 'Unable to generate summary.',
        key_findings: Array.isArray(parsed.key_findings) ? parsed.key_findings : [],
        terminology_explanations: Array.isArray(parsed.terminology_explanations)
          ? parsed.terminology_explanations
          : [],
        suggested_questions: Array.isArray(parsed.suggested_questions)
          ? parsed.suggested_questions
          : [],
        reference_ranges: Array.isArray(parsed.reference_ranges)
          ? parsed.reference_ranges
          : [],
        disclaimer:
          parsed.disclaimer ||
          'The information provided by MediAssist AI is for educational purposes only and does not constitute medical advice, diagnosis, or treatment. Always seek the guidance of your physician or other qualified health provider with any questions you may have regarding a medical condition.',
      }
    } catch (err) {
      logger.error('DocumentAnalysisService.analyzeWithAI failed', {
        error: err.message,
        documentType,
      })
      // Return a safe fallback so the caller doesn't crash
      return {
        summary:
          'The document was uploaded successfully, but automated analysis could not be completed at this time. Please consult your healthcare provider for interpretation.',
        key_findings: [],
        terminology_explanations: [],
        suggested_questions: [
          'Could you walk me through the key findings in this document?',
          'Are there any values or results I should be aware of?',
          'What follow-up steps do you recommend based on this document?',
        ],
        reference_ranges: [],
        disclaimer:
          'The information provided by MediAssist AI is for educational purposes only and does not constitute medical advice, diagnosis, or treatment. Always seek the guidance of your physician or other qualified health provider with any questions you may have regarding a medical condition.',
      }
    }
  }

  /**
   * Full analysis pipeline: load document → extract text → build context → AI analysis → save.
   *
   * @param {string} documentId - UUID of the medical_documents record.
   * @param {string} userId     - UUID of the requesting user (ownership check).
   * @returns {Promise<object>} Saved analysis record.
   */
  async analyzeDocument(documentId, userId) {
    // 1. Fetch document from DB and verify ownership
    const docResult = await query(
      `SELECT id, user_id, file_path, file_type, document_type, original_name
         FROM medical_documents
        WHERE id = $1 AND user_id = $2`,
      [documentId, userId]
    )

    if (docResult.rows.length === 0) {
      throw Object.assign(new Error('Document not found or access denied'), { statusCode: 404 })
    }

    const doc = docResult.rows[0]

    // 2. Extract text from the file
    const extractedText = await this.extractText(doc.file_path, doc.file_type)

    // 3. Fetch user health context (best-effort — don't fail if missing)
    let userContext = {}
    try {
      const [profileRes, allergiesRes, medsRes] = await Promise.all([
        query(
          `SELECT blood_type FROM user_profiles WHERE user_id = $1`,
          [userId]
        ),
        query(
          `SELECT allergen, severity FROM allergies WHERE user_id = $1 AND TRUE LIMIT 20`,
          [userId]
        ),
        query(
          `SELECT name FROM medications WHERE user_id = $1 AND is_active = TRUE LIMIT 20`,
          [userId]
        ),
      ])
      userContext = {
        blood_type: profileRes.rows[0]?.blood_type || null,
        allergies: allergiesRes.rows,
        medications: medsRes.rows,
      }
    } catch (ctxErr) {
      logger.warn('DocumentAnalysisService: could not fetch user context', {
        error: ctxErr.message,
        userId,
      })
    }

    // 4. Run AI analysis
    const analysis = await this.analyzeWithAI(extractedText, doc.document_type, userContext)

    // 5. Persist to document_analyses table
    const modelName = process.env.AI_MODEL || 'gemini-1.5-pro'
    const saveResult = await query(
      `INSERT INTO document_analyses
         (document_id, user_id, analysis_text, key_findings, terminology_explanations,
          suggested_questions, ai_model_used)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        documentId,
        userId,
        analysis.summary,
        JSON.stringify(analysis.key_findings),
        JSON.stringify(analysis.terminology_explanations),
        JSON.stringify(analysis.suggested_questions),
        modelName,
      ]
    )

    const saved = saveResult.rows[0]

    logger.info('DocumentAnalysisService: analysis saved', {
      analysisId: saved.id,
      documentId,
      userId,
    })

    return {
      ...saved,
      summary: analysis.summary,
      key_findings: analysis.key_findings,
      terminology_explanations: analysis.terminology_explanations,
      suggested_questions: analysis.suggested_questions,
      reference_ranges: analysis.reference_ranges,
      disclaimer: analysis.disclaimer,
    }
  }
}

export const documentAnalysisService = new DocumentAnalysisService()
