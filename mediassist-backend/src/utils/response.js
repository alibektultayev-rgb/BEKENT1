/**
 * HTTP response helper utilities for MediAssist AI.
 *
 * All helpers return a consistent JSON envelope:
 * {
 *   success   : boolean,
 *   message   : string,
 *   data      : any | null,
 *   errors    : any | null,          (only present when errors exist)
 *   pagination: PaginationMeta | null (only present for paginated responses)
 * }
 */

// ---------------------------------------------------------------------------
// successResponse
// ---------------------------------------------------------------------------

/**
 * Send a successful JSON response.
 *
 * @param {import('express').Response} res
 * @param {*}       data        - Payload to return (object, array, or null).
 * @param {string}  [message]   - Human-readable success message.
 * @param {number}  [statusCode=200] - HTTP status code (2xx).
 * @returns {import('express').Response}
 *
 * @example
 * successResponse(res, { id: '123', name: 'John' }, 'User retrieved successfully');
 * // → 200 { success: true, message: 'User retrieved successfully', data: { id: '123', name: 'John' } }
 */
export function successResponse(
  res,
  data,
  message = 'Request completed successfully',
  statusCode = 200
) {
  if (typeof data === 'number') {
    const payload = typeof statusCode === 'object' && statusCode !== null ? statusCode : null
    return res.status(data).json({ success: true, message, data: payload })
  }
  return res.status(statusCode).json({
    success: true,
    message,
    data: data !== undefined ? data : null,
  });
}

// ---------------------------------------------------------------------------
// errorResponse
// ---------------------------------------------------------------------------

/**
 * Send an error JSON response.
 *
 * @param {import('express').Response} res
 * @param {string}  message          - Human-readable error description.
 * @param {number}  [statusCode=400] - HTTP status code (4xx / 5xx).
 * @param {*}       [errors=null]    - Validation errors or additional details.
 * @returns {import('express').Response}
 *
 * @example
 * errorResponse(res, 'Validation failed', 422, [{ field: 'email', msg: 'Invalid email' }]);
 * // → 422 { success: false, message: 'Validation failed', data: null, errors: [...] }
 */
export function errorResponse(res, message = 'An error occurred', statusCode = 400, errors = null) {
  if (!res || typeof res.status !== 'function') {
    const body = { success: false, message: res || 'An error occurred', data: null }
      const errorDetails = typeof message === 'number'
        ? (statusCode === 400 ? null : statusCode)
        : message
    if (errorDetails !== null && errorDetails !== undefined) body.errors = errorDetails
    return body
  }

  if (typeof message === 'number') {
    const legacyStatus = message
    message = statusCode
    statusCode = legacyStatus
  }

  const body = {
    success: false,
    message,
    data: null,
  };

  if (errors !== null && errors !== undefined) {
    body.errors = errors;
  }

  return res.status(statusCode).json(body);
}

// ---------------------------------------------------------------------------
// paginatedResponse
// ---------------------------------------------------------------------------

/**
 * @typedef {object} PaginationMeta
 * @property {number} total       - Total number of records across all pages.
 * @property {number} page        - Current page number (1-based).
 * @property {number} limit       - Number of records per page.
 * @property {number} totalPages  - Total number of pages.
 * @property {boolean} hasNextPage
 * @property {boolean} hasPrevPage
 */

/**
 * Send a paginated JSON response.
 *
 * @param {import('express').Response} res
 * @param {Array}   data    - Array of records for the current page.
 * @param {number}  total   - Total number of matching records (across all pages).
 * @param {number}  page    - Current page (1-based).
 * @param {number}  limit   - Records per page.
 * @param {string}  [message] - Human-readable success message.
 * @returns {import('express').Response}
 *
 * @example
 * paginatedResponse(res, users, 150, 2, 20, 'Users retrieved successfully');
 * // → 200 {
 * //      success: true,
 * //      message: '…',
 * //      data: [...],
 * //      pagination: { total: 150, page: 2, limit: 20, totalPages: 8, hasNextPage: true, hasPrevPage: true }
 * //    }
 */
export function paginatedResponse(
  res,
  data,
  total,
  page,
  limit,
  message = 'Data retrieved successfully'
) {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;

  /** @type {PaginationMeta} */
  const pagination = {
    total,
    page,
    limit,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };

  return res.status(200).json({
    success: true,
    message,
    data,
    pagination,
  });
}

// ---------------------------------------------------------------------------
// createdResponse — convenience wrapper for 201 Created
// ---------------------------------------------------------------------------

/**
 * Send a 201 Created response.
 *
 * @param {import('express').Response} res
 * @param {*}      data
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function createdResponse(res, data, message = 'Resource created successfully') {
  return successResponse(res, data, message, 201);
}

// ---------------------------------------------------------------------------
// notFoundResponse — 404 convenience wrapper
// ---------------------------------------------------------------------------

/**
 * @param {import('express').Response} res
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function notFoundResponse(res, message = 'Resource not found') {
  return errorResponse(res, message, 404);
}

// ---------------------------------------------------------------------------
// unauthorizedResponse — 401 convenience wrapper
// ---------------------------------------------------------------------------

/**
 * @param {import('express').Response} res
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function unauthorizedResponse(res, message = 'Authentication required') {
  return errorResponse(res, message, 401);
}

// ---------------------------------------------------------------------------
// forbiddenResponse — 403 convenience wrapper
// ---------------------------------------------------------------------------

/**
 * @param {import('express').Response} res
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function forbiddenResponse(res, message = 'You do not have permission to perform this action') {
  return errorResponse(res, message, 403);
}

// ---------------------------------------------------------------------------
// serverErrorResponse — 500 convenience wrapper
// ---------------------------------------------------------------------------

/**
 * @param {import('express').Response} res
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function serverErrorResponse(res, message = 'Internal server error') {
  return errorResponse(res, message, 500);
}

// ---------------------------------------------------------------------------
// validationErrorResponse — 422 convenience wrapper
// ---------------------------------------------------------------------------

/**
 * @param {import('express').Response} res
 * @param {Array}  errors   - Array of validation error objects.
 * @param {string} [message]
 * @returns {import('express').Response}
 */
export function validationErrorResponse(res, errors, message = 'Validation failed') {
  return errorResponse(res, message, 422, errors);
}
