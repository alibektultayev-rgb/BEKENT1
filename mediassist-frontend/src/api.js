import axios from 'axios'

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || (import.meta.env.PROD ? 'https://mediassist-api-2c3x.onrender.com/api' : 'http://localhost:5000/api'),
  timeout: 20000,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

export function getApiError(error) {
  if (!error.response) return 'Server bilan bog‘lanib bo‘lmadi. Backend va internet ulanishini tekshiring.'
  return error.response.data?.message || 'So‘rovni bajarishda xatolik yuz berdi.'
}

export const authApi = {
  login: (payload) => api.post('/auth/login', payload),
  register: (payload) => api.post('/auth/register', payload),
  me: () => api.get('/auth/me'),
  logout: () => api.post('/auth/logout'),
}

export const profileApi = {
  get: () => api.get('/users/profile'),
  update: (payload) => api.put('/users/profile', payload),
}

export const appointmentsApi = {
  list: () => api.get('/appointments'),
  create: (payload) => api.post('/appointments', payload),
  update: (id, payload) => api.put(`/appointments/${id}`, payload),
  remove: (id) => api.delete(`/appointments/${id}`),
}

export const healthRecordsApi = {
  list: () => api.get('/health-records'),
  create: (payload) => api.post('/health-records', payload),
  update: (id, payload) => api.put(`/health-records/${id}`, payload),
  remove: (id) => api.delete(`/health-records/${id}`),
}

export const remindersApi = {
  list: () => api.get('/reminders'),
  create: (payload) => api.post('/reminders', payload),
  update: (id, payload) => api.put(`/reminders/${id}`, payload),
  remove: (id) => api.delete(`/reminders/${id}`),
}

export const aiApi = {
  chat: (payload) => api.post('/ai/chat', payload),
  conversations: () => api.get('/ai/conversations'),
  conversation: (id) => api.get(`/ai/conversations/${id}`),
}

export default api