/**
 * MEDIASSIST AI - AI Routes
 * All routes require authentication via the authenticate middleware.
 */

import { Router } from 'express'
import {
  chat,
  getConversations,
  getConversation,
  deleteConversation,
  clearMemory,
} from '../controllers/ai.controller.js'
import { authenticate } from '../middleware/auth.middleware.js'

const router = Router()

// Apply authentication to every route in this module
router.use(authenticate)

// ── Chat ────────────────────────────────────────────────────────────────────
// POST /api/ai/chat
// Body: { message, conversation_id?, memory_enabled? }
router.post('/chat', chat)

// ── Conversations ────────────────────────────────────────────────────────────
// GET  /api/ai/conversations          – list all conversations
// GET  /api/ai/conversations/:id      – get single conversation with messages
// DELETE /api/ai/conversations/:id    – delete conversation (cascades messages)
router.get('/conversations',     getConversations)
router.get('/conversations/:id', getConversation)
router.delete('/conversations/:id', deleteConversation)

// ── Memory ──────────────────────────────────────────────────────────────────
// POST /api/ai/conversations/:id/clear-memory
// Disables memory and purges all stored messages for a conversation
router.post('/conversations/:id/clear-memory', clearMemory)

export default router
