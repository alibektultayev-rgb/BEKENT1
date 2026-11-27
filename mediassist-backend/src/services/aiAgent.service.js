/**
 * MEDIASSIST AI - AI Agent Service
 * Full Gemini function-calling agent with tool execution loop
 */

import {
  GoogleGenerativeAI,
  FunctionCallingMode,
} from '@google/generative-ai'
import { query } from '../config/database.js'
import { MEDICAL_SYSTEM_PROMPT } from '../config/ai.js'
import { logger } from '../utils/logger.js'

// ---------------------------------------------------------------------------
// Config helpers (inline, in case config/ai.js is not yet present)
// ---------------------------------------------------------------------------

const GEMINI_API_KEY = process.env.AI_API_KEY || process.env.GEMINI_API_KEY
const GEMINI_MODEL   = process.env.AI_MODEL || process.env.GEMINI_MODEL || 'gemini-1.5-pro'

function getModel() {
  if (!GEMINI_API_KEY) throw new Error('AI_API_KEY environment variable is required to use AI features.')
  const genAI = new GoogleGenerativeAI(GEMINI_API_KEY)
  return genAI.getGenerativeModel({ model: GEMINI_MODEL, systemInstruction: MEDICAL_SYSTEM_PROMPT })
}

// ---------------------------------------------------------------------------
// Max function-call iterations to prevent infinite loops
// ---------------------------------------------------------------------------
const MAX_TOOL_ITERATIONS = 5

// ---------------------------------------------------------------------------
// Individual tool implementations
// ---------------------------------------------------------------------------

/**
 * Retrieve full health profile for a user (profile + history + allergies + medications).
 * Enforces user_id ownership on every sub-query.
 */
async function getHealthProfile(userId) {
  try {
    const [profileRes, historyRes, allergiesRes, medicationsRes] = await Promise.all([
      query(
        `SELECT blood_type, height_cm, weight_kg,
                emergency_contact_name, emergency_contact_phone,
                insurance_provider, insurance_policy_number,
                primary_care_physician, notes,
                created_at, updated_at
         FROM user_profiles
         WHERE user_id = $1`,
        [userId]
      ),
      query(
        `SELECT id, condition_name, diagnosed_date, status, notes, created_at
         FROM health_records
         WHERE user_id = $1
         ORDER BY diagnosed_date DESC NULLS LAST`,
        [userId]
      ),
      query(
        `SELECT id, allergen, reaction, severity, created_at
         FROM allergies
         WHERE user_id = $1
         ORDER BY severity DESC, allergen ASC`,
        [userId]
      ),
      query(
        `SELECT id, name, dosage, frequency, start_date, end_date,
                prescribing_doctor, notes, is_active, created_at
         FROM medications
         WHERE user_id = $1
         ORDER BY is_active DESC, name ASC`,
        [userId]
      ),
    ])

    return {
      success: true,
      profile: profileRes.rows[0] ?? null,
      medical_history: historyRes.rows,
      allergies: allergiesRes.rows,
      medications: medicationsRes.rows,
      summary: {
        conditions_count: historyRes.rows.length,
        active_conditions: historyRes.rows.filter(r => r.status === 'active' || r.status === 'chronic').length,
        allergies_count: allergiesRes.rows.length,
        severe_allergies: allergiesRes.rows.filter(r => r.severity === 'severe').length,
        total_medications: medicationsRes.rows.length,
        active_medications: medicationsRes.rows.filter(r => r.is_active).length,
      },
    }
  } catch (err) {
    logger.error('Tool getHealthProfile error', { userId, error: err.message })
    return { success: false, error: 'Failed to retrieve health profile.' }
  }
}

/**
 * List medical documents for a user with their analyses (no raw file paths).
 */
async function getMedicalDocuments(userId, limit = 10) {
  try {
    const safeLimit = Math.min(Math.max(parseInt(limit, 10) || 10, 1), 50)

    const docsRes = await query(
      `SELECT d.id, d.original_name, d.file_type, d.file_size,
              d.document_type, d.description, d.upload_date,
              a.id            AS analysis_id,
              a.analysis_text,
              a.key_findings,
              a.terminology_explanations,
              a.suggested_questions,
              a.ai_model_used,
              a.created_at    AS analysis_date
       FROM medical_documents d
       LEFT JOIN document_analyses a
         ON a.document_id = d.id AND a.user_id = d.user_id
       WHERE d.user_id = $1
       ORDER BY d.upload_date DESC
       LIMIT $2`,
      [userId, safeLimit]
    )

    return {
      success: true,
      documents: docsRes.rows.map(row => ({
        id:            row.id,
        name:          row.original_name,
        file_type:     row.file_type,
        file_size_kb:  row.file_size ? Math.round(row.file_size / 1024) : null,
        document_type: row.document_type,
        description:   row.description,
        upload_date:   row.upload_date,
        analysis: row.analysis_id
          ? {
              id:                      row.analysis_id,
              analysis_text:           row.analysis_text,
              key_findings:            row.key_findings,
              terminology_explanations: row.terminology_explanations,
              suggested_questions:     row.suggested_questions,
              ai_model_used:           row.ai_model_used,
              date:                    row.analysis_date,
            }
          : null,
      })),
      total: docsRes.rows.length,
    }
  } catch (err) {
    logger.error('Tool getMedicalDocuments error', { userId, error: err.message })
    return { success: false, error: 'Failed to retrieve medical documents.' }
  }
}

/**
 * Retrieve appointments for a user (optionally only upcoming ones).
 */
async function getAppointments(userId, upcoming = true) {
  try {
    const upcomingBool = upcoming === true || upcoming === 'true'

    const sql = upcomingBool
      ? `SELECT id, doctor_name, specialty, clinic_name, appointment_date,
                duration_minutes, status, notes, preparation_notes, created_at
         FROM appointments
         WHERE user_id = $1
           AND appointment_date >= NOW()
           AND status NOT IN ('cancelled', 'no_show')
         ORDER BY appointment_date ASC`
      : `SELECT id, doctor_name, specialty, clinic_name, appointment_date,
                duration_minutes, status, notes, preparation_notes, created_at
         FROM appointments
         WHERE user_id = $1
         ORDER BY appointment_date DESC`

    const result = await query(sql, [userId])

    return {
      success: true,
      appointments: result.rows,
      count: result.rows.length,
      filter: upcomingBool ? 'upcoming' : 'all',
    }
  } catch (err) {
    logger.error('Tool getAppointments error', { userId, error: err.message })
    return { success: false, error: 'Failed to retrieve appointments.' }
  }
}

/**
 * Create a new appointment for a user.
 * Required: doctor_name, appointment_date.
 */
async function createAppointment(userId, appointmentData) {
  try {
    const {
      doctor_name,
      appointment_date,
      specialty        = null,
      clinic_name      = null,
      duration_minutes = 30,
      notes            = null,
      preparation_notes = null,
    } = appointmentData

    if (!doctor_name || !appointment_date) {
      return { success: false, error: 'doctor_name and appointment_date are required.' }
    }

    // Validate date is in the future
    const apptDate = new Date(appointment_date)
    if (isNaN(apptDate.getTime())) {
      return { success: false, error: 'Invalid appointment_date format.' }
    }
    if (apptDate < new Date()) {
      return { success: false, error: 'appointment_date must be in the future.' }
    }

    const result = await query(
      `INSERT INTO appointments
         (user_id, doctor_name, specialty, clinic_name, appointment_date,
          duration_minutes, status, notes, preparation_notes)
       VALUES ($1, $2, $3, $4, $5, $6, 'scheduled', $7, $8)
       RETURNING id, doctor_name, specialty, clinic_name, appointment_date,
                 duration_minutes, status, notes, preparation_notes, created_at`,
      [
        userId,
        doctor_name,
        specialty,
        clinic_name,
        apptDate.toISOString(),
        Math.min(Math.max(parseInt(duration_minutes, 10) || 30, 5), 480),
        notes,
        preparation_notes,
      ]
    )

    // Audit log
    await query(
      `INSERT INTO audit_logs (user_id, action, table_name, record_id, new_values)
       VALUES ($1, 'INSERT', 'appointments', $2, $3)`,
      [userId, result.rows[0].id, JSON.stringify(result.rows[0])]
    ).catch(auditErr =>
      logger.warn('Audit log failed for createAppointment', { error: auditErr.message })
    )

    logger.info('Appointment created via AI agent', {
      userId,
      appointmentId: result.rows[0].id,
      doctor: doctor_name,
    })

    return {
      success: true,
      appointment: result.rows[0],
      message: `Appointment with ${doctor_name} scheduled for ${apptDate.toLocaleString()}.`,
    }
  } catch (err) {
    logger.error('Tool createAppointment error', { userId, error: err.message })
    return { success: false, error: 'Failed to create appointment.' }
  }
}

/**
 * Create a reminder for a user.
 * Required: title, remind_at, type.
 */
async function createReminder(userId, reminderData) {
  try {
    const {
      title,
      remind_at,
      type,
      description           = null,
      is_recurring          = false,
      recurrence_pattern    = 'none',
      related_appointment_id = null,
      related_medication_id  = null,
    } = reminderData

    if (!title || !remind_at || !type) {
      return { success: false, error: 'title, remind_at, and type are required.' }
    }

    const validTypes = ['medication', 'appointment', 'health_check', 'custom']
    if (!validTypes.includes(type)) {
      return { success: false, error: `type must be one of: ${validTypes.join(', ')}.` }
    }

    const remindDate = new Date(remind_at)
    if (isNaN(remindDate.getTime())) {
      return { success: false, error: 'Invalid remind_at format.' }
    }

    const validPatterns = ['daily', 'weekly', 'monthly', 'none']
    const safePattern = validPatterns.includes(recurrence_pattern) ? recurrence_pattern : 'none'

    const result = await query(
      `INSERT INTO reminders
         (user_id, type, title, description, remind_at, is_recurring,
          recurrence_pattern, related_appointment_id, related_medication_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, type, title, description, remind_at, is_recurring,
                 recurrence_pattern, is_active, created_at`,
      [
        userId,
        type,
        title,
        description,
        remindDate.toISOString(),
        Boolean(is_recurring),
        safePattern,
        related_appointment_id || null,
        related_medication_id  || null,
      ]
    )

    logger.info('Reminder created via AI agent', {
      userId,
      reminderId: result.rows[0].id,
      type,
      title,
    })

    return {
      success: true,
      reminder: result.rows[0],
      message: `Reminder "${title}" set for ${remindDate.toLocaleString()}.`,
    }
  } catch (err) {
    logger.error('Tool createReminder error', { userId, error: err.message })
    return { success: false, error: 'Failed to create reminder.' }
  }
}

/**
 * Generate a structured health report for a user.
 * reportType: 'comprehensive' | 'medication' | 'appointment_history' | 'document_summary'
 */
async function generateHealthReport(userId, reportType = 'comprehensive') {
  try {
    const validTypes = ['comprehensive', 'medication', 'appointment_history', 'document_summary']
    const safeType = validTypes.includes(reportType) ? reportType : 'comprehensive'

    const report = { type: safeType, generated_at: new Date().toISOString(), userId }

    if (safeType === 'comprehensive' || safeType === 'medication') {
      const [profile, history, allergies, meds] = await Promise.all([
        query(`SELECT blood_type, height_cm, weight_kg, primary_care_physician, notes FROM user_profiles WHERE user_id = $1`, [userId]),
        query(`SELECT condition_name, diagnosed_date, status, notes FROM health_records WHERE user_id = $1 ORDER BY diagnosed_date DESC NULLS LAST`, [userId]),
        query(`SELECT allergen, reaction, severity FROM allergies WHERE user_id = $1 ORDER BY severity DESC`, [userId]),
        query(`SELECT name, dosage, frequency, start_date, end_date, prescribing_doctor, is_active FROM medications WHERE user_id = $1 ORDER BY is_active DESC, name ASC`, [userId]),
      ])
      report.health_profile   = profile.rows[0]  ?? null
      report.medical_history  = history.rows
      report.allergies        = allergies.rows
      report.medications      = meds.rows
      report.active_medications = meds.rows.filter(m => m.is_active)
    }

    if (safeType === 'comprehensive' || safeType === 'appointment_history') {
      const appts = await query(
        `SELECT doctor_name, specialty, clinic_name, appointment_date,
                duration_minutes, status, notes
         FROM appointments
         WHERE user_id = $1
         ORDER BY appointment_date DESC
         LIMIT 20`,
        [userId]
      )
      report.appointments = appts.rows
      report.upcoming_appointments = appts.rows.filter(a =>
        new Date(a.appointment_date) >= new Date() && a.status === 'scheduled'
      )
    }

    if (safeType === 'comprehensive' || safeType === 'document_summary') {
      const docs = await query(
        `SELECT original_name, document_type, description, upload_date
         FROM medical_documents
         WHERE user_id = $1
         ORDER BY upload_date DESC
         LIMIT 20`,
        [userId]
      )
      report.documents = docs.rows
    }

    // Persist the report
    await query(
      `INSERT INTO health_reports (user_id, title, report_type, content, summary)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        userId,
        `${safeType.charAt(0).toUpperCase() + safeType.slice(1)} Health Report`,
        safeType,
        JSON.stringify(report),
        `Auto-generated ${safeType} report on ${new Date().toLocaleDateString()}`,
      ]
    ).catch(saveErr =>
      logger.warn('Failed to persist health report', { error: saveErr.message })
    )

    return {
      success: true,
      report,
      message: `${safeType} health report generated successfully.`,
    }
  } catch (err) {
    logger.error('Tool generateHealthReport error', { userId, error: err.message })
    return { success: false, error: 'Failed to generate health report.' }
  }
}

// ---------------------------------------------------------------------------
// Gemini function declarations
// ---------------------------------------------------------------------------

function buildToolDeclarations() {
  return [
    {
      name: 'getHealthProfile',
      description:
        "Retrieve the patient's complete health profile including blood type, height, weight, " +
        'medical history (conditions/diagnoses), allergies, and current/past medications. ' +
        'Use this before answering any question about the patient\'s health status.',
      parameters: {
        type: 'object',
        properties: {},
        required: [],
      },
    },
    {
      name: 'getMedicalDocuments',
      description:
        "Retrieve a list of the patient's uploaded medical documents (lab results, prescriptions, " +
        'imaging reports, discharge summaries) along with their AI analyses if available. ' +
        'Does NOT return raw file paths.',
      parameters: {
        type: 'object',
        properties: {
          limit: {
            type: 'number',
            description: 'Maximum number of documents to return (1-50, default 10).',
          },
        },
        required: [],
      },
    },
    {
      name: 'getAppointments',
      description:
        "Retrieve the patient's appointments. By default returns only upcoming scheduled appointments. " +
        'Set upcoming=false to retrieve all past and future appointments.',
      parameters: {
        type: 'object',
        properties: {
          upcoming: {
            type: 'boolean',
            description: 'If true, return only future appointments (default true).',
          },
        },
        required: [],
      },
    },
    {
      name: 'createAppointment',
      description:
        "Schedule a new medical appointment for the patient. " +
        'Always confirm the details with the patient before calling this tool.',
      parameters: {
        type: 'object',
        properties: {
          doctor_name: {
            type: 'string',
            description: 'Full name of the doctor or healthcare provider.',
          },
          appointment_date: {
            type: 'string',
            description: 'ISO 8601 date-time string for the appointment (must be in the future).',
          },
          specialty: {
            type: 'string',
            description: 'Medical specialty (e.g., Cardiology, General Practice).',
          },
          clinic_name: {
            type: 'string',
            description: 'Name of the clinic or hospital.',
          },
          duration_minutes: {
            type: 'number',
            description: 'Expected duration in minutes (default 30).',
          },
          notes: {
            type: 'string',
            description: 'Any additional notes about the appointment.',
          },
          preparation_notes: {
            type: 'string',
            description: 'Preparation instructions for the patient.',
          },
        },
        required: ['doctor_name', 'appointment_date'],
      },
    },
    {
      name: 'createReminder',
      description:
        "Create a health reminder for the patient (medication, appointment, health check, or custom). " +
        'Confirm timing and details before creating.',
      parameters: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'Short, descriptive title for the reminder.',
          },
          remind_at: {
            type: 'string',
            description: 'ISO 8601 date-time string for when to send the reminder.',
          },
          type: {
            type: 'string',
            enum: ['medication', 'appointment', 'health_check', 'custom'],
            description: 'Category of the reminder.',
          },
          description: {
            type: 'string',
            description: 'Optional longer description or instructions.',
          },
          is_recurring: {
            type: 'boolean',
            description: 'Whether this reminder repeats (default false).',
          },
          recurrence_pattern: {
            type: 'string',
            enum: ['daily', 'weekly', 'monthly', 'none'],
            description: 'How often to repeat (required if is_recurring is true).',
          },
        },
        required: ['title', 'remind_at', 'type'],
      },
    },
    {
      name: 'generateHealthReport',
      description:
        "Generate a structured health report compiling the patient's data. " +
        "Use 'comprehensive' for a full overview, 'medication' for medication details, " +
        "'appointment_history' for appointment records, or 'document_summary' for document listing.",
      parameters: {
        type: 'object',
        properties: {
          reportType: {
            type: 'string',
            enum: ['comprehensive', 'medication', 'appointment_history', 'document_summary'],
            description: 'The type of report to generate.',
          },
        },
        required: ['reportType'],
      },
    },
  ]
}

// ---------------------------------------------------------------------------
// AIAgentService class
// ---------------------------------------------------------------------------

export class AIAgentService {
  constructor() {
    this._modelInstance = null
  }

  /**
   * Lazily initialise the Gemini model so construction never throws.
   */
  get model() {
    if (!this._modelInstance) {
      this._modelInstance = getModel()
    }
    return this._modelInstance
  }

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  /**
   * Main agent chat entry point.
   *
   * @param {string}  userId          - Authenticated user UUID
   * @param {string|null} conversationId - Existing conversation UUID or null
   * @param {string}  userMessage     - The user's new message
   * @param {object}  options         - { memory_enabled?: boolean }
   * @returns {object} - { conversationId, message, toolCallsMade, usage }
   */
  async chat(userId, conversationId, userMessage, options = {}) {
    const { memory_enabled = true } = options

    // 1. Get or create conversation
    const conversation = await this.getOrCreateConversation(userId, conversationId, memory_enabled)

    // 2. Load conversation history
    const history = memory_enabled
      ? await this.getConversationHistory(conversation.id, 20)
      : []

    // 3. Build tool declarations
    const tools = [{ functionDeclarations: buildToolDeclarations() }]

    // 4. Prepare the generative model with system instruction and tools
    const genAI  = new GoogleGenerativeAI(GEMINI_API_KEY)
    const aiModel = genAI.getGenerativeModel(
      {
        model: GEMINI_MODEL,
        systemInstruction: MEDICAL_SYSTEM_PROMPT,
        tools,
        toolConfig: { functionCallingConfig: { mode: FunctionCallingMode.AUTO } },
      }
    )

    // 5. Start a chat session with history
    const chatSession = aiModel.startChat({ history })

    // 6. Function-calling loop
    let currentMessage = userMessage
    let finalText      = null
    const toolCallsMade = []
    let totalTokens     = 0
    let iterations      = 0

    while (iterations < MAX_TOOL_ITERATIONS) {
      iterations++

      let response
      try {
        response = await chatSession.sendMessage(currentMessage)
      } catch (sendErr) {
        logger.error('Gemini sendMessage error', { userId, error: sendErr.message })
        throw sendErr
      }

      const candidate = response.response.candidates?.[0]
      if (!candidate) {
        throw new Error('No candidates returned from Gemini.')
      }

      // Accumulate token usage
      const usageMeta = response.response.usageMetadata
      if (usageMeta?.totalTokenCount) {
        totalTokens += usageMeta.totalTokenCount
      }

      // Check for function call parts
      const parts        = candidate.content?.parts ?? []
      const fnCallParts  = parts.filter(p => p.functionCall)
      const textParts    = parts.filter(p => p.text && p.text.trim())

      if (fnCallParts.length === 0) {
        // No more tool calls — collect final text
        finalText = textParts.map(p => p.text).join('\n').trim()
        if (!finalText && response.response.text) {
          finalText = response.response.text()
        }
        break
      }

      // Execute all function calls and collect responses
      const functionResponses = []
      for (const part of fnCallParts) {
        const { name, args } = part.functionCall
        logger.info('AI agent tool call', { userId, tool: name, args })

        const toolResult = await this.executeTool(name, args || {}, userId)
        toolCallsMade.push({ tool: name, args: args || {}, result: toolResult })

        functionResponses.push({
          functionResponse: {
            name,
            response: { content: JSON.stringify(toolResult) },
          },
        })
      }

      // Send all function responses back as the next message
      currentMessage = functionResponses
    }

    // Safety fallback
    if (!finalText) {
      finalText = 'I encountered an issue generating a response. Please try again.'
      logger.warn('AI agent loop ended without text response', { userId, iterations })
    }

    // 7. Persist messages
    await this.saveMessages(
      conversation.id,
      userId,
      userMessage,
      finalText,
      totalTokens,
      toolCallsMade
    )

    // 8. Auto-title the conversation from the first user message
    if (!conversation.title) {
      const autoTitle = userMessage.substring(0, 100).trim()
      await query(
        `UPDATE ai_conversations SET title = $1 WHERE id = $2`,
        [autoTitle, conversation.id]
      ).catch(err =>
        logger.warn('Failed to auto-title conversation', { error: err.message })
      )
    }

    return {
      conversationId: conversation.id,
      message:        finalText,
      toolCallsMade,
      usage: { totalTokens, iterations },
    }
  }

  // -------------------------------------------------------------------------
  // Conversation management
  // -------------------------------------------------------------------------

  /**
   * Find an existing conversation (verifying ownership) or create a new one.
   */
  async getOrCreateConversation(userId, conversationId, memoryEnabled = true) {
    if (conversationId) {
      const existing = await query(
        `SELECT id, user_id, title, is_active, memory_enabled, created_at, updated_at
         FROM ai_conversations
         WHERE id = $1 AND user_id = $2 AND is_active = TRUE`,
        [conversationId, userId]
      )

      if (existing.rows.length === 0) {
        throw Object.assign(
          new Error('Conversation not found or access denied.'),
          { statusCode: 404 }
        )
      }

      return existing.rows[0]
    }

    // Create a new conversation
    const created = await query(
      `INSERT INTO ai_conversations (user_id, memory_enabled)
       VALUES ($1, $2)
       RETURNING id, user_id, title, is_active, memory_enabled, created_at, updated_at`,
      [userId, memoryEnabled]
    )

    return created.rows[0]
  }

  /**
   * Load the last `limit` messages for a conversation in Gemini history format.
   * Gemini expects: [{ role: 'user'|'model', parts: [{ text }] }]
   */
  async getConversationHistory(conversationId, limit = 20) {
    const result = await query(
      `SELECT role, content
       FROM ai_messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC
       LIMIT $2`,
      [conversationId, limit]
    )

    // Map DB roles to Gemini roles ('assistant' -> 'model')
    return result.rows.map(row => ({
      role:  row.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: row.content }],
    }))
  }

  // -------------------------------------------------------------------------
  // Tool dispatch
  // -------------------------------------------------------------------------

  /**
   * Route a named tool call to the correct implementation.
   * userId is always injected so tools cannot access other users' data.
   */
  async executeTool(toolName, toolArgs, userId) {
    switch (toolName) {
      case 'getHealthProfile':
        return getHealthProfile(userId)

      case 'getMedicalDocuments':
        return getMedicalDocuments(userId, toolArgs.limit ?? 10)

      case 'getAppointments':
        return getAppointments(userId, toolArgs.upcoming ?? true)

      case 'createAppointment':
        return createAppointment(userId, toolArgs)

      case 'createReminder':
        return createReminder(userId, toolArgs)

      case 'generateHealthReport':
        return generateHealthReport(userId, toolArgs.reportType ?? 'comprehensive')

      default:
        logger.warn('Unknown tool called by AI agent', { toolName, userId })
        return { success: false, error: `Unknown tool: ${toolName}` }
    }
  }

  // -------------------------------------------------------------------------
  // Message persistence
  // -------------------------------------------------------------------------

  /**
   * Save both the user message and the assistant response to ai_messages,
   * and touch the conversation's updated_at timestamp.
   */
  async saveMessages(
    conversationId,
    userId,
    userMessage,
    assistantResponse,
    tokensUsed,
    toolCallsMade = []
  ) {
    try {
      await query(
        `INSERT INTO ai_messages (conversation_id, user_id, role, content, tokens_used)
         VALUES ($1, $2, 'user', $3, 0)`,
        [conversationId, userId, userMessage]
      )

      await query(
        `INSERT INTO ai_messages
           (conversation_id, user_id, role, content, tokens_used, metadata)
         VALUES ($1, $2, 'assistant', $3, $4, $5)`,
        [
          conversationId,
          userId,
          assistantResponse,
          tokensUsed || 0,
          toolCallsMade.length > 0
            ? JSON.stringify({ tool_calls: toolCallsMade.map(tc => ({ tool: tc.tool, args: tc.args })) })
            : null,
        ]
      )

      await query(
        `UPDATE ai_conversations SET updated_at = NOW() WHERE id = $1`,
        [conversationId]
      )
    } catch (err) {
      logger.error('Failed to save AI messages', { conversationId, error: err.message })
      // Non-fatal: do not rethrow — the response was already generated
    }
  }

  // -------------------------------------------------------------------------
  // Tool declarations (public, used by tests or introspection)
  // -------------------------------------------------------------------------

  buildToolDeclarations() {
    return buildToolDeclarations()
  }
}

export const aiAgentService = new AIAgentService()
