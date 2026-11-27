import { useEffect, useState } from 'react'
import { Activity, Bell, CalendarDays, Check, ChevronRight, ClipboardPlus, HeartPulse, LayoutDashboard, LoaderCircle, LogOut, MessageCircle, Pencil, Plus, Send, ShieldCheck, Stethoscope, Trash2, UserRound, X } from 'lucide-react'
import { aiApi, appointmentsApi, authApi, getApiError, healthRecordsApi, profileApi, remindersApi } from './api.js'

const pages = [['overview', 'Umumiy ko‘rinish', LayoutDashboard], ['appointments', 'Uchrashuvlar', CalendarDays], ['records', 'Salomatlik qaydlari', ClipboardPlus], ['reminders', 'Eslatmalar', Bell], ['assistant', 'AI yordamchi', MessageCircle], ['profile', 'Profil', UserRound]]
const resources = {
  appointments: { title: 'Uchrashuvlar', api: appointmentsApi, fields: [['doctor_name', 'Shifokor', 'text', true], ['specialty', 'Mutaxassislik'], ['clinic_name', 'Klinika'], ['appointment_date', 'Sana va vaqt', 'datetime-local', true], ['duration_minutes', 'Davomiyligi (daq.)', 'number'], ['status', 'Holati', 'select', false, [['scheduled', 'Rejalashtirilgan'], ['completed', 'Yakunlangan'], ['cancelled', 'Bekor qilingan'], ['no_show', 'Bormadim']]], ['notes', 'Izoh', 'textarea']], primary: (row) => row.doctor_name, secondary: (row) => [row.specialty, row.clinic_name].filter(Boolean).join(' · '), date: (row) => row.appointment_date },
  records: { title: 'Salomatlik qaydlari', api: healthRecordsApi, fields: [['condition_name', 'Qayd nomi', 'text', true], ['diagnosed_date', 'Sana', 'date'], ['status', 'Holati', 'select', false, [['active', 'Faol'], ['chronic', 'Surunkali'], ['resolved', 'Tugallangan']]], ['notes', 'Izoh', 'textarea']], primary: (row) => row.condition_name, secondary: (row) => ({ active: 'Faol', chronic: 'Surunkali', resolved: 'Tugallangan' }[row.status] || row.status), date: (row) => row.diagnosed_date || row.created_at },
  reminders: { title: 'Eslatmalar', api: remindersApi, fields: [['title', 'Sarlavha', 'text', true], ['type', 'Turi', 'select', true, [['medication', 'Dori'], ['appointment', 'Uchrashuv'], ['health_check', 'Salomatlik'], ['custom', 'Boshqa']]], ['remind_at', 'Eslatma vaqti', 'datetime-local', true], ['description', 'Tavsif', 'textarea'], ['is_recurring', 'Takrorlansin', 'checkbox'], ['recurrence_pattern', 'Takrorlanish', 'select', false, [['none', 'Yo‘q'], ['daily', 'Har kuni'], ['weekly', 'Har hafta'], ['monthly', 'Har oy']]]], primary: (row) => row.title, secondary: (row) => row.description || 'Shaxsiy eslatma', date: (row) => row.remind_at },
}
const empty = { appointments: [], records: [], reminders: [], profile: null }

function Field({ name, label, type = 'text', value = '', required = false, options = [] }) {
  if (type === 'checkbox') return <label className="check-field"><input name={name} type="checkbox" defaultChecked={Boolean(value)} /><span>{label}</span></label>
  const control = type === 'textarea' ? <textarea name={name} defaultValue={value ?? ''} rows="3" /> : type === 'select' ? <select name={name} required={required} defaultValue={value ?? ''}><option value="">Tanlang</option>{options.map(([id, text]) => <option value={id} key={id}>{text}</option>)}</select> : <input name={name} type={type} required={required} defaultValue={value ?? ''} />
  return <label className="field"><span>{label}{required && <b> *</b>}</span>{control}</label>
}

function AuthPage({ signedIn }) {
  const [mode, setMode] = useState('login')
  const [form, setForm] = useState({ email: '', password: '', first_name: '', last_name: '' })
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = (key, label, type = 'text') => <label className="field"><span>{label}</span><input type={type} required value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} /></label>
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('')
    try { const result = await (mode === 'login' ? authApi.login(form) : authApi.register(form)); localStorage.setItem('mediassist_session', 'active'); signedIn(result.data.data.user) }
    catch (failure) { setError(getApiError(failure)) }
    finally { setBusy(false) }
  }
  return <main className="auth-shell"><section className="auth-aside"><div className="brand-lockup"><span className="brand-mark"><HeartPulse size={20} /></span>MediAssist <i className="brand-ai">AI</i></div><div className="auth-message"><div className="eyebrow"><span className="eyebrow-dot" /> SHAXSIY SALOMATLIK MAYDONI</div><h1>Salomatligingiz<br /><em>bir joyda.</em></h1><p>Uchrashuvlar, qaydlar va kundalik parvarish uchun shaxsiy boshqaruv paneli.</p></div><div className="auth-aside-footer"><ShieldCheck size={17} /> Ma’lumotlaringiz himoyalangan</div></section><section className="auth-panel"><div className="auth-form-wrap"><p className="overline">XUSH KELIBSIZ</p><h2>{mode === 'login' ? 'Hisobingizga kiring' : 'Hisob yarating'}</h2><p className="muted">Davom etish uchun ma’lumotlaringizni kiriting.</p><form className="form-stack" onSubmit={submit}>{mode === 'register' && <div className="form-row">{input('first_name', 'Ism')}{input('last_name', 'Familiya')}</div>}{input('email', 'Elektron pochta', 'email')}{input('password', 'Parol', 'password')}{error && <div className="inline-error">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={17} />}{mode === 'login' ? 'Kirish' : 'Ro‘yxatdan o‘tish'}<ChevronRight size={17} /></button></form><p className="auth-switch">{mode === 'login' ? 'Hisobingiz yo‘qmi?' : 'Hisobingiz bormi?'} <button onClick={() => { setError(''); setMode(mode === 'login' ? 'register' : 'login') }}>{mode === 'login' ? 'Ro‘yxatdan o‘ting' : 'Kirish'}</button></p></div><div className="auth-bottom">MediAssist AI · Shaxsiy ma’lumotlaringiz xavfsizligi muhim</div></section></main>
}

export default function Dashboard() {
  const [session, setSession] = useState(() => localStorage.getItem('mediassist_session'))
  const [user, setUser] = useState(null)
  const [page, setPage] = useState('overview')
  const [data, setData] = useState(empty)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editor, setEditor] = useState(null)
  const [busy, setBusy] = useState(false)
  const [chatText, setChatText] = useState('')
  const [messages, setMessages] = useState([])
  const [conversationId, setConversationId] = useState(null)
  const [conversations, setConversations] = useState([])

  useEffect(() => {
    if (!session) return
    let active = true
    authApi.me().then(({ data: response }) => { if (active) setUser(response.data.user) }).catch(() => { localStorage.removeItem('mediassist_session'); if (active) { setSession(null); setUser(null) } })
    return () => { active = false }
  }, [session])

  async function reload() {
    const [appointments, records, reminders, profile] = await Promise.all([appointmentsApi.list(), healthRecordsApi.list(), remindersApi.list(), profileApi.get()])
    setData({ appointments: appointments.data.data.items || [], records: records.data.data.items || [], reminders: reminders.data.data.items || [], profile: profile.data.data.profile })
  }

  useEffect(() => {
    if (!session || !user) return
    let active = true
    setLoading(true); setError('')
    Promise.allSettled([appointmentsApi.list(), healthRecordsApi.list(), remindersApi.list(), profileApi.get()]).then((result) => {
      if (!active) return
      const [appointments, records, reminders, profile] = result
      setData({ appointments: appointments.status === 'fulfilled' ? appointments.value.data.data.items || [] : [], records: records.status === 'fulfilled' ? records.value.data.data.items || [] : [], reminders: reminders.status === 'fulfilled' ? reminders.value.data.data.items || [] : [], profile: profile.status === 'fulfilled' ? profile.value.data.data.profile : null })
      const failed = result.find((entry) => entry.status === 'rejected')
      if (failed) setError(getApiError(failed.reason))
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [session, user, page])

  useEffect(() => {
    if (!session || !user || page !== 'assistant') return
    aiApi.conversations()
      .then(({ data: response }) => setConversations(response.data.conversations || []))
      .catch((failure) => setError(getApiError(failure)))
  }, [session, user, page])

  useEffect(() => { if (!notice) return undefined; const timer = setTimeout(() => setNotice(''), 3000); return () => clearTimeout(timer) }, [notice])

  async function signOut() {
    try { await authApi.logout() } catch { /* local session still clears */ }
    localStorage.removeItem('mediassist_session'); setSession(null); setUser(null); setData(empty)
  }

  async function saveResource(event) {
    event.preventDefault(); setBusy(true); setError('')
    const { kind, item } = editor; const config = resources[kind]; const formData = new FormData(event.currentTarget); const payload = Object.fromEntries(formData.entries())
    for (const [key, , type] of config.fields) { if (type === 'checkbox') payload[key] = formData.has(key); if (type === 'number' && payload[key]) payload[key] = Number(payload[key]); else if (type === 'number' && !payload[key]) delete payload[key]; if (type === 'datetime-local' && payload[key]) payload[key] = new Date(payload[key]).toISOString(); if (type === 'date' && !payload[key]) delete payload[key] }
    try { if (item) await config.api.update(item.id, payload); else await config.api.create(payload); await reload(); setEditor(null); setNotice('Ma’lumot saqlandi.') }
    catch (failure) { setError(getApiError(failure)) }
    finally { setBusy(false) }
  }

  async function remove(kind, item) {
    if (!window.confirm('Ushbu yozuvni o‘chirishni tasdiqlaysizmi?')) return
    try { await resources[kind].api.remove(item.id); await reload(); setNotice('Yozuv o‘chirildi.') } catch (failure) { setError(getApiError(failure)) }
  }

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true); const payload = Object.fromEntries(new FormData(event.currentTarget).entries())
    for (const key of ['height_cm', 'weight_kg']) payload[key] = payload[key] ? Number(payload[key]) : null
    try { await profileApi.update(payload); await reload(); setNotice('Profil yangilandi.') } catch (failure) { setError(getApiError(failure)) } finally { setBusy(false) }
  }

  async function sendChat(event) {
    event.preventDefault(); const text = chatText.trim(); if (!text || busy) return
    setChatText(''); setBusy(true); setMessages((items) => [...items, { role: 'user', content: text }])
    try { const { data: response } = await aiApi.chat({ message: text, conversation_id: conversationId || undefined, memory_enabled: true }); setConversationId(response.data.conversation_id); setMessages((items) => [...items, { role: 'assistant', content: response.data.message }]); const list = await aiApi.conversations(); setConversations(list.data.data.conversations || []) }
    catch (failure) { setMessages((items) => [...items, { role: 'assistant', content: getApiError(failure) }]) }
    finally { setBusy(false) }
  }

  async function openConversation(id) {
    if (!id) { setConversationId(null); setMessages([]); return }
    setBusy(true)
    try {
      const { data: response } = await aiApi.conversation(id)
      const conversation = response.data.conversation
      setConversationId(conversation.id)
      setMessages((conversation.messages || []).map(({ role, content }) => ({ role, content })))
    } catch (failure) { setError(getApiError(failure)) }
    finally { setBusy(false) }
  }

  if (!session || !user) return <AuthPage signedIn={(value) => { setUser(value); setSession('active'); setPage('overview') }} />
  const name = `${user.first_name || user.firstName || ''} ${user.last_name || user.lastName || ''}`.trim() || user.email
  const upcoming = data.appointments.filter((item) => item.status !== 'cancelled' && new Date(item.appointment_date) >= new Date()).sort((a, b) => new Date(a.appointment_date) - new Date(b.appointment_date))
  const pageTitle = pages.find(([id]) => id === page)?.[1]
  return <div className="app-shell"><aside className="sidebar"><div className="brand-lockup"><span className="brand-mark"><HeartPulse size={20} /></span><span>MediAssist <i className="brand-ai">AI</i></span></div><div className="workspace-label">SHAXSIY PANEL</div><nav className="side-nav">{pages.map(([id, label, Icon]) => <button key={id} className={`nav-item ${page === id ? 'selected' : ''}`} onClick={() => { setPage(id); setError('') }}><Icon size={18} /><span>{label}</span>{id === 'reminders' && data.reminders.length > 0 && <small>{data.reminders.length}</small>}</button>)}</nav><div className="sidebar-bottom"><div className="privacy-note"><ShieldCheck size={17} /><span>Ma’lumotlar<br />himoyalangan</span></div><button className="profile-chip" onClick={() => setPage('profile')}><span className="avatar">{name.slice(0, 1).toUpperCase()}</span><span className="profile-chip-copy"><b>{name}</b><small>{user.email}</small></span></button><button className="logout-button" onClick={signOut}><LogOut size={16} /> Chiqish</button></div></aside><main className="main-area"><header className="topbar"><div className="breadcrumb">MediAssist <ChevronRight size={14} /><strong>{pageTitle}</strong></div><div className="topbar-right"><span className="connection"><span /> Seans faol</span><button className="icon-button" title="Profil" onClick={() => setPage('profile')}><UserRound size={18} /></button></div></header><div className="content-wrap">{error && <div className="alert-banner" role="alert"><span>{error}</span><button onClick={() => setError('')} aria-label="Yopish"><X size={16} /></button></div>}{notice && <div className="notice-banner"><Check size={16} />{notice}</div>}{loading && <div className="loading-line"><LoaderCircle className="spin" size={16} /> Ma’lumotlar yuklanmoqda…</div>}{page === 'overview' && <Overview user={user} data={data} upcoming={upcoming} go={setPage} add={(kind) => setEditor({ kind })} />}{resources[page] && <ResourcePage kind={page} items={data[page]} add={() => setEditor({ kind: page })} edit={(item) => setEditor({ kind: page, item })} remove={(item) => remove(page, item)} />}{page === 'profile' && <ProfilePage user={user} profile={data.profile} save={saveProfile} busy={busy} />}{page === 'assistant' && <AssistantPage messages={messages} value={chatText} setValue={setChatText} busy={busy} submit={sendChat} conversations={conversations} conversationId={conversationId} openConversation={openConversation} reset={() => { setConversationId(null); setMessages([]) }} />}</div></main>{editor && <Editor modal={editor} busy={busy} close={() => setEditor(null)} submit={saveResource} />}</div>
}

function Overview({ user, data, upcoming, go, add }) {
  const firstName = user.first_name || user.firstName || 'foydalanuvchi'
  return <><section className="welcome-row"><div><p className="overline">BUGUNGI HOLAT</p><h1>Assalomu alaykum, {firstName}</h1><p className="muted">Salomatligingizga oid muhim ma’lumotlar shu yerda.</p></div><div className="date-stamp"><span>{new Intl.DateTimeFormat('uz-UZ', { weekday: 'long' }).format(new Date())}</span><b>{new Intl.DateTimeFormat('uz-UZ', { day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}</b></div></section><section className="stat-grid"><Stat label="Uchrashuvlar" value={data.appointments.length} caption={`${upcoming.length} ta yaqinlashmoqda`} icon={CalendarDays} tone="mint" click={() => go('appointments')} /><Stat label="Salomatlik qaydlari" value={data.records.length} caption="Saqlangan qaydlar" icon={Activity} tone="coral" click={() => go('records')} /><Stat label="Eslatmalar" value={data.reminders.length} caption="Shaxsiy eslatmalar" icon={Bell} tone="blue" click={() => go('reminders')} /></section><section className="overview-grid"><div className="surface upcoming-panel"><div className="section-heading"><div><p className="overline">KALENDAR</p><h2>Yaqin uchrashuvlar</h2></div><button className="text-button" onClick={() => go('appointments')}>Barchasi <ChevronRight size={15} /></button></div>{upcoming.length ? <div className="appointment-list">{upcoming.slice(0, 5).map((item) => <div className="appointment-row" key={item.id}><div className="appointment-date"><b>{new Date(item.appointment_date).toLocaleDateString('uz-UZ', { day: '2-digit' })}</b><span>{new Date(item.appointment_date).toLocaleDateString('uz-UZ', { month: 'short' })}</span></div><div className="appointment-copy"><b>{item.doctor_name}</b><span>{item.specialty || item.clinic_name || 'Uchrashuv'}</span></div><time>{new Date(item.appointment_date).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit' })}</time></div>)}</div> : <Empty icon={CalendarDays} title="Hozircha uchrashuv yo‘q" text="Yangi uchrashuv qo‘shish orqali rejangizni tartiblang." action="Uchrashuv qo‘shish" click={() => add('appointments')} />}</div><div className="surface quick-panel"><div className="section-heading"><div><p className="overline">TEZKOR AMAL</p><h2>Yangi yozuv</h2></div><span className="quick-icon"><Plus size={18} /></span></div>{[['appointments', CalendarDays, 'Uchrashuv', 'Qabul vaqtini belgilang'], ['records', ClipboardPlus, 'Salomatlik qaydi', 'Muhim holatni saqlang'], ['reminders', Bell, 'Eslatma', 'Vaqtida xabardor bo‘ling']].map(([key, Icon, title, caption]) => <button className="quick-action" key={key} onClick={() => add(key)}><span className="quick-action-icon"><Icon size={17} /></span><span><b>{title}</b><small>{caption}</small></span><ChevronRight size={16} /></button>)}</div></section><section className="assistant-strip"><div className="assistant-orbit"><Stethoscope size={22} /></div><div><span className="assistant-kicker">MEDIASSIST AI</span><h2>Savolingiz bormi?</h2><p>Umumiy salomatlik ma’lumoti va shifokorga savollar tayyorlashda yordam oling.</p></div><button className="button button-dark" onClick={() => go('assistant')}>Yordamchini ochish <ChevronRight size={16} /></button></section></>
}

function Stat({ label, value, caption, icon: Icon, tone, click }) { return <button className="stat-card" onClick={click}><span className={`stat-icon ${tone}`}><Icon size={19} /></span><span className="stat-label">{label}</span><b className="stat-value">{value}</b><span className="stat-caption">{caption}</span></button> }
function Empty({ icon: Icon, title, text, action, click }) { return <div className="empty-state"><span className="empty-icon"><Icon size={20} /></span><b>{title}</b><p>{text}</p>{action && <button className="button button-secondary" onClick={click}><Plus size={15} />{action}</button>}</div> }

function ResourcePage({ kind, items, add, edit, remove }) {
  const config = resources[kind]; const Icon = kind === 'appointments' ? CalendarDays : kind === 'records' ? ClipboardPlus : Bell
  return <section className="resource-page"><div className="page-heading"><div><p className="overline">SHAXSIY MA’LUMOTLAR</p><h1>{config.title}</h1><p className="muted">Yozuvlaringiz faqat sizga ko‘rinadi va istalgan vaqtda yangilanadi.</p></div><button className="button button-primary" onClick={add}><Plus size={17} />Yangi qo‘shish</button></div><div className="resource-toolbar"><span><b>{items.length}</b> ta yozuv</span><span><ShieldCheck size={15} /> Maxfiy</span></div>{items.length ? <div className="resource-list">{items.map((item) => <article className="resource-row" key={item.id}><span className="resource-icon"><Icon size={19} /></span><div className="resource-copy"><b>{config.primary(item)}</b><span>{config.secondary(item) || 'Qo‘shimcha ma’lumot yo‘q'}</span></div><time>{formatDate(config.date(item))}</time><div className="row-actions"><button className="icon-button" title="Tahrirlash" onClick={() => edit(item)}><Pencil size={16} /></button><button className="icon-button danger-hover" title="O‘chirish" onClick={() => remove(item)}><Trash2 size={16} /></button></div></article>)}</div> : <div className="surface"><Empty icon={Icon} title={`${config.title} hozircha yo‘q`} text="Yangi yozuv qo‘shsangiz, bu yerda ko‘rinadi." action="Yangi yozuv qo‘shish" click={add} /></div>}</section>
}

function formatDate(value) { if (!value) return 'Sana kiritilmagan'; const date = new Date(value); return Number.isNaN(date.getTime()) ? value : date.toLocaleString('uz-UZ', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }

function Editor({ modal, busy, close, submit }) {
  const config = resources[modal.kind]
  return <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && close()}><section className="modal" role="dialog" aria-modal="true"><div className="modal-heading"><div><p className="overline">{modal.item ? 'YOZUVNI YANGILASH' : 'YANGI YOZUV'}</p><h2>{modal.item ? 'Tahrirlash' : config.title}</h2></div><button type="button" className="icon-button" onClick={close} aria-label="Yopish"><X size={19} /></button></div><form className="modal-form" onSubmit={submit}><div className="modal-fields">{config.fields.map(([name, label, type, required, options]) => { const current = modal.item?.[name]; const initial = current ? (type === 'datetime-local' ? new Date(current).toISOString().slice(0, 16) : current) : name === 'status' ? (modal.kind === 'appointments' ? 'scheduled' : 'active') : name === 'recurrence_pattern' ? 'none' : ''; return <Field key={name} name={name} label={label} type={type || 'text'} required={Boolean(required)} options={options || []} value={initial} /> })}</div><div className="modal-actions"><button type="button" className="button button-secondary" onClick={close}>Bekor qilish</button><button className="button button-primary" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16} /> : <Check size={16} />}{modal.item ? 'Saqlash' : 'Qo‘shish'}</button></div></form></section></div>
}

function ProfilePage({ user, profile, save, busy }) {
  const fullName = `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email
  const fields = [['blood_type', 'Qon guruhi', 'select', ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((value) => [value, value])], ['height_cm', 'Bo‘yi (sm)', 'number'], ['weight_kg', 'Vazni (kg)', 'number'], ['primary_care_physician', 'Oilaviy shifokor'], ['emergency_contact_name', 'Favqulodda aloqa ismi'], ['emergency_contact_phone', 'Favqulodda aloqa telefoni'], ['insurance_provider', 'Sug‘urta tashkiloti'], ['insurance_policy_number', 'Polis raqami'], ['notes', 'Qo‘shimcha qaydlar', 'textarea']]
  return <section className="profile-page"><div className="page-heading"><div><p className="overline">HISOB SOZLAMALARI</p><h1>Shaxsiy profilingiz</h1><p className="muted">Salomatlik tafsilotlarini saqlang va yangilang.</p></div></div><div className="profile-layout"><div className="surface identity-card"><span className="identity-avatar">{fullName.slice(0, 1).toUpperCase()}</span><h2>{fullName}</h2><p>{user.email}</p><span className="verified-label"><ShieldCheck size={14} /> Himoyalangan hisob</span></div><form key={JSON.stringify(profile)} className="surface profile-form" onSubmit={save}><div className="section-heading"><div><p className="overline">SALOMATLIK MA’LUMOTLARI</p><h2>Profil tafsilotlari</h2></div></div><div className="profile-fields">{fields.map(([name, label, type, options]) => <Field key={name} name={name} label={label} type={type || 'text'} options={options || []} value={profile?.[name] || ''} />)}</div><div className="profile-submit"><button className="button button-primary" disabled={busy}>{busy ? 'Saqlanmoqda…' : 'O‘zgarishlarni saqlash'}</button></div></form></div></section>
}

function AssistantPage({ messages, value, setValue, busy, submit, reset, conversations, conversationId, openConversation }) {
  return <section className="assistant-page"><div className="page-heading"><div><p className="overline">MEDIASSIST AI</p><h1>Salomatlik yordamchisi</h1><p className="muted">Umumiy ma’lumot va shifokor bilan suhbatga tayyorgarlik uchun.</p></div><button className="button button-secondary" onClick={reset}>Yangi suhbat</button></div><div className="chat-toolbar"><label className="field"><span>Oldingi suhbat</span><select value={conversationId || ''} onChange={(event) => openConversation(event.target.value)}><option value="">Yangi suhbat</option>{conversations.map((conversation) => <option value={conversation.id} key={conversation.id}>{conversation.title || 'Suhbat'} · {new Date(conversation.updated_at).toLocaleDateString('uz-UZ')}</option>)}</select></label></div><div className="chat-layout"><div className="chat-disclaimer"><ShieldCheck size={17} /><p>AI javoblari ta’limiy maqsadda. Tashxis yoki davolash bo‘yicha qarorni shifokor bilan qabul qiling.</p></div><div className="chat-stream">{messages.length === 0 ? <div className="chat-empty"><span className="chat-avatar"><Stethoscope size={22} /></span><h2>Bugun nimani bilmoqchisiz?</h2><p>Savolingizni yozing. Javoblar shaxsiy tibbiy maslahat o‘rnini bosmaydi.</p></div> : messages.map((item, index) => <div className={`chat-message ${item.role}`} key={`${index}-${item.role}`}><span className="chat-avatar-small">{item.role === 'user' ? 'S' : <Stethoscope size={15} />}</span><p>{item.content}</p></div>)}{busy && <div className="loading-line"><LoaderCircle className="spin" size={16} /> Javob tayyorlanmoqda…</div>}</div><form className="chat-input" onSubmit={submit}><textarea value={value} onChange={(event) => setValue(event.target.value)} placeholder="Savolingizni yozing…" rows="2" maxLength={5000} /><button title="Yuborish" disabled={busy || !value.trim()}><Send size={18} /></button></form></div></section>
}