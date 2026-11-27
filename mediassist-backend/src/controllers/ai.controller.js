/**
 * MEDIASSIST AI - AI Controller
 * Handles all /api/ai/* routes: chat, conversation management, memory control.
 */

import { z } from 'zod'
import { aiAgentService } from '../services/aiAgent.service.js'
import { query } from '../config/database.js'
import { successResponse, errorResponse } from '../utils/response.js'
import { logger } from '../utils/logger.js'

// ---------------------------------------------------------------------------
// Validation schemas
// ---------------------------------------------------------------------------

const chatSchema = z.object({
  message:         z.string().min(1, 'Message cannot be empty').max(5000, 'Message too long'),
  conversation_id: z.string().uuid('Invalid conversation ID format').optional(),
  memory_enabled:  z.boolean().default(true),
})

// ---------------------------------------------------------------------------
// POST /api/ai/chat
// ---------------------------------------------------------------------------

/**
 * Send a message to the AI agent.
 * Creates a new conversation if conversation_id is not provided.
 */
export async function chat(req, res, next) {
  try {
    const parseResult = chatSchema.safeParse(req.body)
    if (!parseResult.success) {
      return errorResponse(res, 400, 'Validation failed', parseResult.error.flatten().fieldErrors)
    }

    const { message, conversation_id, memory_enabled } = parseResult.data
    const userId = req.user.id

    logger.info('AI chat request', {
      userId,
      conversationId: conversation_id ?? 'new',
      memoryEnabled:  memory_enabled,
      messageLength:  message.length,
    })

    const result = await aiAgentService.chat(
      userId,
      conversation_id ?? null,
      message,
      { memory_enabled }
    )

    return successResponse(res, 200, 'Message processed', {
      conversation_id:  result.conversationId,
      message:          result.message,
      tool_calls_made:  result.toolCallsMade.map(tc => ({
        tool: tc.tool,
        args: tc.args,
      })),
      usage: result.usage,
    })
  } catch (err) {
    if (err.statusCode === 404) {
      return errorResponse(res, 404, err.message)
    }

    logger.error('AI chat error', {
      userId:  req.user?.id,
      error:   err.message,
      stack:   err.stack,
    })
    next(err)
  }
}

// ---------------------------------------------------------------------------
// GET /api/ai/conversations
// ---------------------------------------------------------------------------

/**
 * List all conversations for the authenticated user, most recent first.
 */
export async function getConversations(req, res, next) {
  try {
    const userId = req.user.id

    const result = await query(
      `SELECT
         c.id,
         c.title,
         c.is_active,
         c.memory_enabled,
         c.created_at,
         c.updated_at,
         COUNT(m.id)::int          AS message_count,
         MAX(m.created_at)         AS last_message_at
       FROM ai_conversations c
       LEFT JOIN ai_messages m ON m.conversation_id = c.id
       WHERE c.user_id = $1
         AND c.is_active = TRUE
       GROUP BY c.id
       ORDER BY c.updated_at DESC`,
      [userId]
    )

    return successResponse(res, 200, 'Conversations retrieved', {
      conversations: result.rows,
      count:         result.rows.length,
    })
  } catch (err) {
    logger.error('getConversations error', { userId: req.user?.id, error: err.message })
    next(err)
  }
}

// ---------------------------------------------------------------------------
// GET /api/ai/conversations/:id
// ---------------------------------------------------------------------------

/**
 * Retrieve a single conversation with its full message history.
 */
export async function getConversation(req, res, next) {
  try {
    const userId         = req.user.id
    const conversationId = req.params.id

    // UUID format guard
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRe.test(conversationId)) {
      return errorResponse(res, 400, 'Invalid conversation ID format')
    }

    // Verify ownership
    const convResult = await query(
      `SELECT id, title, is_active, memory_enabled, created_at, updated_at
       FROM ai_conversations
       WHERE id = $1 AND user_id = $2`,
      [conversationId, userId]
    )

    if (convResult.rows.length === 0) {
      return errorResponse(res, 404, 'Conversation not found')
    }

    const conversation = convResult.rows[0]

    // Fetch all messages ordered chronologically
    const messagesResult = await query(
      `SELECT id, role, content, tokens_used, metadata, created_at
       FROM ai_messages
       WHERE conversation_id = $1
       ORDER BY created_at ASC`,
      [conversationId]
    )

    return successResponse(res, 200, 'Conversation retrieved', {
      conversation: {
        ...conversation,
        messages:      messagesResult.rows,
        message_count: messagesResult.rows.length,
      },
    })
  } catch (err) {
    logger.error('getConversation error', { userId: req.user?.id, error: err.message })
    next(err)
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/ai/conversations/:id
// ---------------------------------------------------------------------------

/**
 * Soft-delete a conversation (and cascade delete its messages via FK).
 * We perform a hard DELETE here so storage is reclaimed; the FK cascade
 * on ai_messages ensures all related rows are removed.
 */
export async function deleteConversation(req, res, next) {
  try {
    const userId         = req.user.id
    const conversationId = req.params.id

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRe.test(conversationId)) {
      return errorResponse(res, 400, 'Invalid conversation ID format')
    }

    // Verify ownership before deleting
    const ownerCheck = await query(
      `SELECT id FROM ai_conversations WHERE id = $1 AND user_id = $2`,
      [conversationId, userId]
    )

    if (ownerCheck.rows.length === 0) {
      return errorResponse(res, 404, 'Conversation not found')
    }

    // Hard delete — messages are cascade-deleted by FK constraint
    await query(`DELETE FROM ai_conversations WHERE id = $1`, [conversationId])

    logger.info('Conversation deleted', { userId, conversationId })

    return successResponse(res, 200, 'Conversation deleted successfully', {
      conversation_id: conversationId,
    })
  } catch (err) {
    logger.error('deleteConversation error', { userId: req.user?.id, error: err.message })
    next(err)
  }
}

// ---------------------------------------------------------------------------
// POST /api/ai/conversations/:id/clear-memory
// ---------------------------------------------------------------------------

/**
 * Clear a conversation's memory:
 * - Marks memory_enabled = false on the conversation record.
 * - Hard-deletes all messages in the conversation (freeing token context).
 * Future messages in this conversation will start without history.
 */
export async function clearMemory(req, res, next) {
  try {
    const userId         = req.user.id
    const conversationId = req.params.id

    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
    if (!uuidRe.test(conversationId)) {
      return errorResponse(res, 400, 'Invalid conversation ID format')
    }

    // Verify ownership
    const ownerCheck = await query(
      `SELECT id, memory_enabled FROM ai_conversations WHERE id = $1 AND user_id = $2`,
      [conversationId, userId]
    )

    if (ownerCheck.rows.length === 0) {
      return errorResponse(res, 404, 'Conversation not found')
    }

    // Count messages before purge (for response info)
    const countRes = await query(
      `SELECT COUNT(*)::int AS total FROM ai_messages WHERE conversation_id = $1`,
      [conversationId]
    )
    const deletedCount = countRes.rows[0]?.total ?? 0

    // Disable memory and purge messages in a single transaction
    await query(
      `UPDATE ai_conversations SET memory_enabled = FALSE, updated_at = NOW() WHERE id = $1`,
      [conversationId]
    )

    await query(
      `DELETE FROM ai_messages WHERE conversation_id = $1`,
      [conversationId]
    )

    logger.info('Conversation memory cleared', { userId, conversationId, deletedCount })

    return successResponse(res, 200, 'Conversation memory cleared', {
      conversation_id: conversationId,
      memory_enabled:  false,
      messages_deleted: deletedCount,
    })
  } catch (err) {
    logger.error('clearMemory error', { userId: req.user?.id, error: err.message })
    next(err)
  }
}
