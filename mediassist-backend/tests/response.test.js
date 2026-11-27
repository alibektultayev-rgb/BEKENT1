import { errorResponse, successResponse } from '../src/utils/response.js'

function makeResponse() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code
      return this
    },
    json(body) {
      this.body = body
      return this
    },
  }
}

describe('HTTP response helpers', () => {
  test('sends standard success envelope', () => {
    const res = makeResponse()
    successResponse(res, { id: 'abc' }, 'Found')
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ success: true, message: 'Found', data: { id: 'abc' } })
  })

  test('supports legacy status-first controller calls', () => {
    const res = makeResponse()
    successResponse(res, 201, 'Created', { id: 'abc' })
    expect(res.statusCode).toBe(201)
    expect(res.body.data).toEqual({ id: 'abc' })
  })

  test('supports envelope-only error calls used by middleware', () => {
    expect(errorResponse('Invalid input', 400, { errors: ['email'] })).toEqual({
      success: false,
      message: 'Invalid input',
      data: null,
      errors: { errors: ['email'] },
    })
  })
})