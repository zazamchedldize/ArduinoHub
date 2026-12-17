import { SUPABASE_URL, SUPABASE_ANON_KEY, supabaseIsConfigured } from './supabase-config.js'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'


let aiRequestInProgress = false
const db = supabaseIsConfigured
  ? createClient(
      SUPABASE_URL,

      SUPABASE_ANON_KEY,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      }
    )
  : null

const page = document.body.dataset.page

const $ = (s, root = document) => root.querySelector(s)

const esc = (value = '') =>
  String(value).replace(
    /[&<>'"]/g,
    c =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;'
      }[c])
  )

const icon = name =>
  `<i data-lucide="${name}"></i>`

function refreshIcons() {
  window.lucide?.createIcons()
}

function toast(message, type = '') {
  const el = $('#toast')

  if (!el) {
    return
  }

  el.textContent = message
  el.className = `toast show ${type}`

  clearTimeout(toast.timer)

  toast.timer = setTimeout(
    () => {
      el.className = 'toast'
    },
    3200
  )
}

function dateText(value) {
  return new Intl.DateTimeFormat(
    'ka-GE',
    {
      dateStyle: 'medium'
    }
  ).format(
    new Date(value)
  )
}

function neutralError(
  error,
  fallback = 'მოქმედება ვერ შესრულდა. სცადეთ ხელახლა.'
) {
  console.error(error)
  return fallback
}

function configuredMessage(target) {
  if (!target) {
    return
  }

  target.innerHTML = `
    <div class="empty-state">
      ${icon('settings')}

      <h2>
        Supabase ჯერ არ არის კონფიგურირებული
      </h2>

      <p>
        დაამატეთ პროექტის URL და anon key
        <code>supabase-config.js</code>-ში, შემდეგ გაუშვით schema SQL.
      </p>
    </div>
  `

  refreshIcons()
}

function initChrome() {
  document
    .querySelectorAll('[data-year]')
    .forEach(
      el => {
        el.textContent =
          new Date().getFullYear()
      }
    )

  const button = $('.menu-toggle')

  if (button) {
    button.addEventListener(
      'click',
      () => {
        const nav = $('nav')

        if (!nav) {
          return
        }

        const open =
          nav.classList.toggle('open')

        button.setAttribute(
          'aria-expanded',
          String(open)
        )
      }
    )
  }

  refreshIcons()
}

const AI_FUNCTION_URL =
  supabaseIsConfigured && SUPABASE_URL
    ? `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/ai-chat`
    : null

let aiHistory = []
let aiAdminGreeting = ''

const AI_SYSTEM_CONTEXT = `
შენ ხარ ArduinoHub AI — ArduinoHub-ის ოფიციალური AI ასისტენტი.

ArduinoHub არის Arduino-სა და Chemistry-ს პროექტების პლატფორმა.

საიტის ძირითადი ინფორმაცია:
-მარიამ ბუაძეს აქვს ტიტული:🎬 Movies ვიქტორინის ჩემპიონი და ⚡ MCU ვიქტორინის ჩემპიონი.
-ანასტასია ხონელიძეს აქვს ტიტული: 🩸 TVD ვიქტორინის ჩემპიონი.
-გიორგი ბაღდავაძეს აქვს ტიტული:🏆 ვანელობის ვიქტორინის ჩემპიონი.
-ზაზა მჭედლიძეს აქვს ტიტულები:ტექნიკური ხელმძღვანელი,დეველოპერი,🏆 ვიქტორინის ჩემპიონი
-თეკლა შველიძეს აქვს ტიტული: ტექნიკური ხელმძღვანელი
- ArduinoHub შეიქმნა 2026 წლის 3 სექტემბერს.
- პლატფორმის მიზანია Arduino-ს, ელექტრონიკისა და ქიმიის პროექტების ერთ სივრცეში თავმოყრა და ცოდნის გაზიარება.
- ArduinoHub დაკავშირებულია 29-ე საჯარო სკოლასთან.
- პროექტების მიმართულებები მოიცავს Arduino-ს, ელექტრონიკას, სენსორებს, ავტომატიზაციას, LED-ს, LCD-ს, IoT-ს და ქიმიის ექსპერიმენტებს.
- ArduinoHub შექმნილია „მოაზროვნე ქიმიკოსთა კლუბის“ მიერ.
- კლუბის ხელმძღვანელია ქალბატონი მაია მელაძე.
- საიტი შექმნილია ზაზა მჭედლიძის მიერ.
-მოაზროვნე ქიმიკოსთა კლუბის წევრებიდან განსაკუთრებით გამოირჩევა ზაზა მჭედლიძე.

`

async function getCurrentUser() {
  if (!db) {
    return null
  }

  try {
    const {
      data: { user }
    } = await db.auth.getUser()

    return user || null
  } catch (error) {
    console.warn(
      'Could not get current user:',
      error
    )

    return null
  }
}

function getUserDisplayName(user) {
  if (!user) {
    return 'მომხმარებელი'
  }

  const metadata =
    user.user_metadata || {}

  return String(
    metadata.username ||
    metadata.name ||
    metadata.full_name ||
    user.email ||
    'მომხმარებელი'
  ).trim()
}

async function getCurrentUserContext() {
  const user =
    await getCurrentUser()

  if (!user) {
    return {
      id: null,
      email: null,
      name: null,
      isAuthenticated: false
    }
  }

  return {
    id: user.id,
    email: user.email || null,
    name: getUserDisplayName(user),
    isAuthenticated: true
  }
}

async function detectAIAdmin() {
  if (!db) {
    aiAdminGreeting = ''
    return
  }

  try {
    const {
      data: { session }
    } = await db.auth.getSession()

    if (!session?.user) {
      aiAdminGreeting = ''
      return
    }

    const admin =
      await isAdmin(session.user)

    if (!admin?.username) {
      aiAdminGreeting = ''
      return
    }

    const username =
      String(admin.username)
        .trim()
        .toLowerCase()

    if (
      username === 'zaza' ||
      username === 'ზაზა' ||
      username.includes('ზაზა') ||
      username.includes('zaza')
    ) {
      aiAdminGreeting =
        'ბატონო ზაზა'
    } else if (
      username === 'tekla' ||
      username === 'თეკლა' ||
      username.includes('თეკლა') ||
      username.includes('tekla')
    ) {
      aiAdminGreeting =
        'ქალბატონო თეკლა'
    } else {
      aiAdminGreeting = ''
    }
  } catch (error) {
    console.warn(
      'AI admin detection failed:',
      error
    )

    aiAdminGreeting = ''
  }
}

function applyAIGreeting(reply) {
  const clean =
    String(reply || '').trim()

  if (
    !aiAdminGreeting ||
    !clean
  ) {
    return clean
  }

  const greetingPattern =
    /^(ბატონო\s+ზაზა|ქალბატონო\s+თეკლა)\s*[,!:—-]?\s*/i

  if (
    greetingPattern.test(clean)
  ) {
    return clean
  }

  return `${aiAdminGreeting}, ${clean}`
}

function addAIMessage(
  type,
  content
) {
  const messages =
    $('#ai-chat-messages')

  if (!messages) {
    return null
  }

  const message =
    document.createElement('div')

  message.className =
    `ai-message ${type}`

  if (type === 'assistant') {
    message.innerHTML = `
      <div class="ai-message-avatar">
        ${icon('bot')}
      </div>

      <div class="ai-message-bubble">
        ${content}
      </div>
    `
  } else if (
    type === 'error'
  ) {
    message.innerHTML = `
      <div class="ai-message-avatar">
        ${icon('triangle-alert')}
      </div>

      <div class="ai-message-bubble">
        ${content}
      </div>
    `
  } else {
    message.innerHTML = `
      <div class="ai-message-bubble">
        ${esc(content)}
      </div>
    `
  }

  messages.appendChild(message)

  refreshIcons()

  messages.scrollTo({
    top: messages.scrollHeight,
    behavior: 'smooth'
  })

  return message
}

function formatAIResponse(text) {
  if (!text) {
    return '<p>პასუხი ვერ მივიღე.</p>'
  }

  let source =
    String(text)
      .replace(
        /^\s*svg\s*$/gim,
        ''
      )
      .trim()

  const codeBlocks = []

  source = source.replace(
    /```(?:[a-zA-Z0-9_+-]+)?\s*\n?([\s\S]*?)```/g,
    (_, code) => {
      const index =
        codeBlocks.length

      codeBlocks.push(
        esc(code.trim())
      )

      return `@@CODEBLOCK_${index}@@`
    }
  )

  let safe = esc(source)

  safe = safe.replace(
    /\*\*\*(.+?)\*\*\*/g,
    '<strong><em>$1</em></strong>'
  )

  safe = safe.replace(
    /\*\*(.+?)\*\*/g,
    '<strong>$1</strong>'
  )

  safe = safe.replace(
    /(?<!\*)\*([^*\n]+)\*(?!\*)/g,
    '<em>$1</em>'
  )

  safe = safe.replace(
    /`([^`\n]+)`/g,
    '<code class="ai-inline-code">$1</code>'
  )

  const lines =
    safe.split(/\r?\n/)

  let html = ''
  let paragraph = []
  let listType = null

  const closeList = () => {
    if (listType === 'ul') {
      html += '</ul>'
    }

    if (listType === 'ol') {
      html += '</ol>'
    }

    listType = null
  }

  const flushParagraph = () => {
    if (!paragraph.length) {
      return
    }

    const content =
      paragraph
        .join(' ')
        .trim()

    if (content) {
      html += `
        <p>
          ${content}
        </p>
      `
    }

    paragraph = []
  }

  for (
    const rawLine of lines
  ) {
    const line =
      rawLine.trim()

    if (!line) {
      flushParagraph()
      closeList()
      continue
    }

    const codeMatch =
      line.match(
        /^@@CODEBLOCK_(\d+)@@$/
      )

    if (codeMatch) {
      flushParagraph()
      closeList()

      const code =
        codeBlocks[
          Number(codeMatch[1])
        ] || ''

      html += `
        <pre class="ai-code-block">
          <code>${code}</code>
        </pre>
      `

      continue
    }

    const heading3 =
      line.match(
        /^###\s+(.+)$/
      )

    if (heading3) {
      flushParagraph()
      closeList()

      html += `
        <h4 class="ai-response-small-title">
          ${heading3[1]}
        </h4>
      `

      continue
    }

    const heading2 =
      line.match(
        /^##\s+(.+)$/
      )

    if (heading2) {
      flushParagraph()
      closeList()

      html += `
        <h3 class="ai-response-subtitle">
          ${heading2[1]}
        </h3>
      `

      continue
    }

    const heading1 =
      line.match(
        /^#\s+(.+)$/
      )

    if (heading1) {
      flushParagraph()
      closeList()

      html += `
        <h2 class="ai-response-title">
          ${heading1[1]}
        </h2>
      `

      continue
    }

    const quote =
      line.match(
        /^>\s*(.+)$/
      )

    if (quote) {
      flushParagraph()
      closeList()

      html += `
        <blockquote class="ai-blockquote">
          ${quote[1]}
        </blockquote>
      `

      continue
    }

    const unordered =
      line.match(
        /^(?:[-*•])\s+(.+)$/
      )

    if (unordered) {
      flushParagraph()

      if (listType !== 'ul') {
        closeList()
        html +=
          '<ul class="ai-list">'
        listType = 'ul'
      }

      html += `
        <li>
          ${unordered[1]}
        </li>
      `

      continue
    }

    const ordered =
      line.match(
        /^\d+[.)]\s+(.+)$/
      )

    if (ordered) {
      flushParagraph()

      if (listType !== 'ol') {
        closeList()
        html +=
          '<ol class="ai-ordered-list">'
        listType = 'ol'
      }

      html += `
        <li>
          ${ordered[1]}
        </li>
      `

      continue
    }

    closeList()
    paragraph.push(line)
  }

  flushParagraph()
  closeList()

  return (
    html ||
    '<p>პასუხი ვერ მივიღე.</p>'
  )
}

function addAITyping() {
  const messages =
    $('#ai-chat-messages')

  if (!messages) {
    return null
  }

  const typing =
    document.createElement('div')

  typing.className =
    'ai-message assistant ai-typing-message'

  typing.innerHTML = `
    <div class="ai-message-avatar">
      ${icon('bot')}
    </div>

    <div class="ai-message-bubble ai-typing">
      <span></span>
      <span></span>
      <span></span>
    </div>
  `

  messages.appendChild(typing)

  refreshIcons()

  messages.scrollTo({
    top: messages.scrollHeight,
    behavior: 'smooth'
  })

  return typing
}

function getAIErrorStatus(error) {
  if (
    Number.isFinite(
      Number(error?.status)
    )
  ) {
    return Number(error.status)
  }

  const message =
    String(
      error?.message || ''
    )

  const match =
    message.match(
      /\b(400|401|403|404|408|409|429|500|502|503|504)\b/
    )

  return match
    ? Number(match[1])
    : null
}

function isAIQuotaError(error) {
  const message =
    String(
      error?.message || ''
    ).toLowerCase()

  const quotaPatterns = [
    'quota exceeded',
    'quotaexceeded',
    'quota',
    'resource_exhausted',
    'resource exhausted',
    'free_tier',
    'free tier',
    'generate_content_free_tier_requests',
    'rate limit',
    'ratelimit',
    'too many requests',
    'requests per day',
    'requests per minute'
  ]

  return quotaPatterns.some(
    pattern =>
      message.includes(pattern)
  )
}

function isAIModelError(error) {
  const message =
    String(
      error?.message || ''
    ).toLowerCase()

  const modelPatterns = [
    'model not found',
    'model is not found',
    'not available',
    'is no longer available',
    'unsupported model',
    'unknown model',
    'models/',
    'gemini model'
  ]

  return modelPatterns.some(
    pattern =>
      message.includes(pattern)
  )
}

function getAIUserErrorMessage(error) {
  const status =
    getAIErrorStatus(error)

  if (
    status === 429 ||
    isAIQuotaError(error)
  ) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('zap')}
          AI დროებით მიუწვდომელია
        </strong>

        <p>
          ArduinoHub AI-ის უფასო გამოყენების ლიმიტი ამ დროისთვის ამოიწურა.
        </p>

        <small>
          პრობლემა Gemini-ის გამოყენების ლიმიტს უკავშირდება და არა შენს კითხვას. ლიმიტის განახლების შემდეგ ჩატი კვლავ ავტომატურად იმუშავებს.
        </small>
      </div>
    `
  }

  if (isAIModelError(error)) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('cpu')}
          AI მოდელის პრობლემა
        </strong>

        <p>
          ArduinoHub AI-ის გამოყენებული Gemini მოდელი ამჟამად ვერ მუშაობს ან მიუწვდომელია.
        </p>

        <small>
          საჭიროა Supabase Edge Function-ში გამოყენებული მოდელის შემოწმება.
        </small>
      </div>
    `
  }

  if (status === 401) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('lock-keyhole')}
          AI ავტორიზაციის პრობლემა
        </strong>

        <p>
          AI სერვერთან ავტორიზაცია ვერ მოხერხდა.
        </p>

        <small>
          გთხოვთ, ცოტა ხანში სცადოთ ხელახლა.
        </small>
      </div>
    `
  }

  if (status === 403) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('shield-alert')}
          AI სერვერთან წვდომა შეზღუდულია
        </strong>

        <p>
          AI სერვერმა მოთხოვნა ვერ მიიღო.
        </p>

        <small>
          საჭიროა AI სერვერის კონფიგურაციის შემოწმება.
        </small>
      </div>
    `
  }

  if (status === 404) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('search-x')}
          AI სერვისი ვერ მოიძებნა
        </strong>

        <p>
          AI ფუნქცია ან მოთხოვნილი რესურსი ამჟამად ვერ მოიძებნა.
        </p>

        <small>
          გთხოვთ, მოგვიანებით სცადოთ ხელახლა.
        </small>
      </div>
    `
  }

  if (status === 400) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('triangle-alert')}
          მოთხოვნის დამუშავება ვერ მოხერხდა
        </strong>

        <p>
          AI-მ მიღებული მოთხოვნა ვერ დაამუშავა.
        </p>

        <small>
          სცადეთ კითხვის ოდნავ სხვანაირად დაწერა.
        </small>
      </div>
    `
  }

  if (
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return `
      <div class="ai-error-content">
        <strong>
          ${icon('server-crash')}
          AI სერვერის დროებითი პრობლემა
        </strong>

        <p>
          AI სერვერმა პასუხის დაბრუნება ამჯერად ვერ შეძლო.
        </p>

        <small>
          გთხოვთ, რამდენიმე წამში სცადოთ ხელახლა.
        </small>
      </div>
    `
  }

  return `
    <div class="ai-error-content">
      <strong>
        ${icon('wifi-off')}
        AI-სთან დაკავშირება ვერ მოხერხდა
      </strong>

      <p>
        ამ მომენტში AI სერვისთან დაკავშირება ვერ მოხერხდა.
      </p>

      <small>
        გთხოვთ, ცოტა ხანში სცადოთ ხელახლა.
      </small>
    </div>
  `
}


async function askAI(question, onChunk = () => {}) {
  if (!AI_FUNCTION_URL) {
    throw new Error('AI ფუნქციის მისამართი ვერ მოიძებნა.')
  }

  const cleanQuestion = String(question).trim().slice(0, 1000)

  if (!cleanQuestion) {
    return null
  }

  const history = aiHistory
    .slice(-8)
    .map(message => ({
      role: message.role === 'assistant' ? 'assistant' : 'user',
      text: String(message.content || '').slice(0, 1800)
    }))

  const currentUser = await getCurrentUserContext()

  let authorizationToken = SUPABASE_ANON_KEY

  if (db) {
    try {
      const { data: { session } } = await db.auth.getSession()

      if (session?.access_token) {
        authorizationToken = session.access_token
      }
    } catch (sessionError) {
      console.warn('Could not read Supabase session:', sessionError)
    }
  }

  const userIdentityContext = currentUser.isAuthenticated
    ? `ამჟამად ArduinoHub AI-ს ესაუბრება სისტემაში შესული მომხმარებელი. მომხმარებლის სახელი და გვარი: ${currentUser.name} მომხმარებლის email: ${currentUser.email || 'უცნობია'} მომხმარებლის Supabase ID: ${currentUser.id} მნიშვნელოვანი წესები: - ეს არის ამ ჩატის ამჟამინდელი მომხმარებელი. - თუ მომხმარებელი გეკითხება „ვინ ვარ?“, „რა მქვია?“ ან მსგავს რამეს, გამოიყენე ზემოთ მოცემული სახელი. - არ აურიო ეს მომხმარებელი ArduinoHub-ის კლუბის სხვა წევრებში. - მომხმარებლის სახელი არ მოიგონო. - მომხმარებლის ID ჩვეულებრივ პასუხში არ გამოაჩინო, თუ ამის შესახებ პირდაპირ არ გკითხავს.`
    : 'ამჟამად ArduinoHub AI-ს ესაუბრება არაავტორიზებული მომხმარებელი. მომხმარებლის სახელი უცნობია.'

  const finalContext = `${AI_SYSTEM_CONTEXT} ${userIdentityContext}`

  let response

  try {
    response = await fetch(AI_FUNCTION_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${authorizationToken}`,
        'apikey': SUPABASE_ANON_KEY
      },
      body: JSON.stringify({
        message: cleanQuestion,
        history,
        context: finalContext,
        adminGreeting: aiAdminGreeting,
        currentUser
      })
    })
  } catch (networkError) {
    const error = new Error(networkError?.message || 'Network error')
    error.status = 0
    throw error
  }

  if (!response.ok) {
    let data = null

    try {
      data = await response.json()
    } catch {
      data = null
    }

    const error = new Error(
      data?.error ||
      data?.message ||
      `AI request failed with status ${response.status}`
    )

    error.status = response.status
    error.backendData = data
    throw error
  }

  if (!response.body) {
    throw new Error('AI სტრიმინგის პასუხი ხელმისაწვდომი არ არის.')
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let fullReply = ''
  let completed = false

  const processEvent = rawEvent => {
    const lines = rawEvent.split(/\r?\n/)
    const dataLines = lines
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trim())

    if (!dataLines.length) {
      return
    }

    const rawData = dataLines.join('\n')

    if (!rawData || rawData === '[DONE]') {
      return
    }

    let data

    try {
      data = JSON.parse(rawData)
    } catch {
      return
    }

    if (data.error) {
      const error = new Error(String(data.error))
      error.status = response.status
      error.backendData = data
      throw error
    }

    if (typeof data.text === 'string' && data.text) {
      fullReply += data.text
      onChunk(data.text)
    }

    if (data.done) {
      completed = true

      if (typeof data.reply === 'string' && data.reply.trim()) {
        fullReply = data.reply
      }
    }
  }

  try {
    while (true) {
      const { value, done } = await reader.read()

      if (done) {
        break
      }

      buffer += decoder.decode(value, { stream: true })

      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() || ''

      for (const event of events) {
        processEvent(event)
      }
    }

    buffer += decoder.decode()

    if (buffer.trim()) {
      processEvent(buffer)
    }
  } finally {
    reader.releaseLock()
  }

  if (!completed) {
    throw new Error(
      fullReply
        ? 'AI პასუხის მიღება მოულოდნელად შეწყდა. გთხოვთ, თავიდან სცადოთ.'
        : 'AI-მ პასუხი ვერ დააბრუნა. გთხოვთ, თავიდან სცადოთ.'
    )
  }

  if (!fullReply.trim()) {
    throw new Error('AI-მ ცარიელი პასუხი დააბრუნა.')
  }

  return fullReply.trim()
}

function containsUnsafeContent(text) {
  const value = String(text || '').toLowerCase().trim()

  if (!value) {
    return false
  }

  const unsafePatterns = [
    /\b(porn|porno|pornography)\b/i,
    /\b(sexcam|onlyfans)\b/i,
    /\b(nude|nudes)\b/i,
    /\b(hentai)\b/i,
    /სექსუალური\s+შინაარსი/i,
    /პორნო/i,
    /პორნოგრაფ/i
  ]

  return unsafePatterns.some(pattern => pattern.test(value))
}

function addAISafetyWarning() {
  const message = `
    <div class="ai-safety-warning">
      <strong>
        ${icon('shield-alert')} უსაფრთხოების გაფრთხილება
      </strong>
      <p>
        გთხოვთ, არ გამოიყენოთ ArduinoHub AI 18+ ან შეუფერებელი შინაარსისთვის.
        პლატფორმა განკუთვნილია სასწავლო, Arduino-სა და ქიმიის საკითხებისთვის.
      </p>
    </div>
  `

  addAIMessage('error', message)
}


async function saveAIChatMessage(message) {
  if (!db) {
    return
  }

  try {
    const {
      data: { user }
    } = await db.auth.getUser()

    if (!user) {
      return
    }

    const username =
      getUserDisplayName(user)

    const { error } =
      await db
        .from('ai_chat_history')
        .insert({
          user_id: user.id,
          username:
            String(username).trim(),
          message:
            String(message).trim()
        })

    if (error) {
      console.warn(
        'AI chat history save failed:',
        error
      )
    }
  } catch (error) {
    console.warn(
      'AI chat history error:',
      error
    )
  }
}

async function getZazaHistory() {
  if (!db) {
    throw new Error(
      'Supabase არ არის კონფიგურირებული.'
    )
  }

  const { data, error } =
    await db.rpc(
      'get_zaza_history'
    )

  if (error) {
    throw error
  }

  return data || []
}

async function deleteZazaHistoryItem(id) {
  if (!db) {
    throw new Error(
      'Supabase არ არის კონფიგურირებული.'
    )
  }

  const numericId =
    Number(id)

  if (
    !Number.isSafeInteger(
      numericId
    )
  ) {
    throw new Error(
      'შეტყობინების ID არასწორია.'
    )
  }

  const { error } =
    await db.rpc(
      'delete_zaza_history_item',
      {
        p_id: numericId
      }
    )

  if (error) {
    console.error(
      'Supabase delete RPC error:',
      error
    )

    throw error
  }

  const {
    data: remainingData,
    error: verifyError
  } =
    await db.rpc(
      'get_zaza_history'
    )

  if (verifyError) {
    throw verifyError
  }

  const stillExists =
    (remainingData || [])
      .some(
        item =>
          Number(item.id) ===
          numericId
      )

  if (stillExists) {
    throw new Error(
      'Supabase-მ შეტყობინება ვერ წაშალა.'
    )
  }

  return true
}

function formatZazaHistory(items) {
  if (!items.length) {
    return `
      <p>
        „ზაზა“-ს შესახებ სხვა მომხმარებლების შეტყობინებები ვერ მოიძებნა.
      </p>
    `
  }

  let html = `
    <h3 class="ai-response-subtitle">
      „ზაზა“-ს შესახებ ნაპოვნი შეტყობინებები
    </h3>

    <p class="ai-history-count">
      ნაპოვნია
      <strong>${items.length}</strong>
      შეტყობინება:
    </p>

    <div class="ai-history-list">
  `

  items.forEach(
    (item, index) => {
      const username =
        esc(
          item.username ||
          'უცნობი მომხმარებელი'
        )

      const message =
        esc(
          item.message || ''
        )

      const date =
        item.created_at
          ? new Intl.DateTimeFormat(
              'ka-GE',
              {
                dateStyle: 'medium',
                timeStyle: 'short'
              }
            ).format(
              new Date(
                item.created_at
              )
            )
          : ''

      html += `
        <div
          class="ai-history-item"
          data-history-id="${Number(item.id)}"
        >
          <strong>
            ${index + 1}. ${username}
          </strong>

          <p>
            ${message}
          </p>

          ${
            date
              ? `<small>${esc(date)}</small>`
              : ''
          }

          <button
            type="button"
            class="ai-history-delete"
            data-history-id="${Number(item.id)}"
          >
            ${icon('trash-2')}
            სამუდამოდ წაშლა
          </button>
        </div>
      `
    }
  )

  html += `
    </div>
  `

  return html
}

function setupZazaHistoryDelete() {
  const buttons =
    document.querySelectorAll(
      '.ai-history-delete'
    )

  buttons.forEach(
    button => {
      if (
        button.dataset.deleteBound ===
        'true'
      ) {
        return
      }

      button.dataset.deleteBound =
        'true'

      button.addEventListener(
        'click',
        async event => {
          event.preventDefault()
          event.stopPropagation()

          if (button.disabled) {
            return
          }

          const id =
            Number(
              button.dataset.historyId
            )

          if (
            !Number.isSafeInteger(id)
          ) {
            toast(
              'შეტყობინების ID არასწორია.'
            )

            return
          }

          const confirmed =
            button.dataset.deleteConfirm ===
            'true'

          if (!confirmed) {
            button.dataset.deleteConfirm =
              'true'

            button.classList.add(
              'delete-confirm-ready'
            )

            button.innerHTML = `
              ${icon('triangle-alert')}
              ნამდვილად წაშლა?
            `

            refreshIcons()

            clearTimeout(
              button.deleteConfirmTimer
            )

            button.deeConfirmTimer =
              setTimeout(
                () => {
                  if (
                    document.body.contains(
                      button
                    ) &&
                    button.dataset.deleteConfirm ===
                      'true' &&
                    !button.disabled
                  ) {
                    button.dataset.deleteConfirm =
                      'false'

                    button.classList.remove(
                      'delete-confirm-ready'
                    )

                    button.innerHTML = `
                      ${icon('trash-2')}
                      სამუდამოდ წაშლა
                    `

                    refreshIcons()
                  }
                },
                5000
              )

            return
          }

          clearTimeout(
            button.deleteConfirmTimer
          )

          button.disabled = true

          button.dataset.deleteConfirm =
            'false'

          button.classList.remove(
            'delete-confirm-ready'
          )

          button.innerHTML = `
            ${icon('loader-circle')}
            იშლება...
          `

          refreshIcons()

          try {
            await deleteZazaHistoryItem(
              id
            )

            const item =
              button.closest(
                '.ai-history-item'
              )

            if (item) {
              item.remove()
            }

            const list =
              document.querySelector(
                '.ai-history-list'
              )

            const historyItems =
              list
                ? list.querySelectorAll(
                    '.ai-history-item'
                  )
                : []

            const remaining =
              historyItems.length

            historyItems.forEach(
              (
                historyItem,
                index
              ) => {
                const strong =
                  historyItem.querySelector(
                    'strong'
                  )

                if (!strong) {
                  return
                }

                const currentText =
                  strong.textContent
                    .replace(
                      /^\s*\d+\.\s*/,
                      ''
                    )
                    .trim()

                strong.textContent =
                  `${index + 1}. ${currentText}`
              }
            )

            const count =
              document.querySelector(
                '.ai-history-count'
              )

            if (count) {
              count.innerHTML =
                remaining
                  ? `
                    დარჩენილია
                    <strong>
                      ${remaining}
                    </strong>
                    შეტყობინება:
                  `
                  : 'ყველა შეტყობინება წაშლილია.'
            }

            if (
              list &&
              remaining === 0
            ) {
              list.innerHTML = `
                <div class="empty-state compact-empty">
                  ${icon('trash-2')}

                  <h3>
                    ისტორია ცარიელია
                  </h3>

                  <p>
                    ყველა ნაპოვნი შეტყობინება სამუდამოდ წაიშალა.
                  </p>
                </div>
              `

              refreshIcons()
            }

            toast(
              'შეტყობინება სამუდამოდ წაიშალა.',
              'success'
            )
          } catch (error) {
            console.error(
              'History delete error:',
              error
            )

            console.error(
              'History delete message:',
              error?.message
            )

            console.error(
              'History delete details:',
              error?.details
            )

            console.error(
              'History delete hint:',
              error?.hint
            )

            button.disabled =
              false

            button.dataset.deleteConfirm =
              'false'

            button.innerHTML = `
              ${icon('trash-2')}
              სამუდამოდ წაშლა
            `

            refreshIcons()

            const errorMessage =
              error?.message ||
              error?.details ||
              error?.hint ||
              'შეტყობინების წაშლა ვერ მოხერხდა.'

            toast(
              errorMessage
            )
          }
        }
      )
    }
  )

  refreshIcons()
}
async function getAdAdmin() {
  if (!db) return null

  const {
    data: { session }
  } = await db.auth.getSession()

  if (!session?.user) return null

  return await isAdmin(session.user)
}

async function deleteAllAdvertisements() {
  const admin = await getAdAdmin()

  if (!admin) {
    alert('ამ მოქმედების შესრულების უფლება არ გაქვს')
    return
  }

  const confirmed = confirm(
    'ნამდვილად გსურს ყველა რეკლამისა და ვიდეოს წაშლა? ეს მოქმედება შეუქცევადია.'
  )

  if (!confirmed) return

  try {
    const { data, error } = await db.functions.invoke('ad-media', {
      body: {
        action: 'delete-all'
      }
    })

    if (error) throw error

    if (!data?.success) {
      throw new Error(data?.error || 'რეკლამების წაშლა ვერ მოხერხდა')
    }

    alert(
      `წაიშალა ${data.deleted_ads} რეკლამა და ${data.deleted_videos} ვიდეო`
    )

  } catch (error) {
    console.error('Delete advertisements error:', error)
    alert(error.message || 'რეკლამების წაშლისას შეცდომა მოხდა')
  }
}


async function openAdManager() {
  const admin = await getAdAdmin()

  if (!admin) {
    addAIMessage('error', 'რეკლამის მართვის უფლება არ გაქვს')
    return
  }

  const oldPanel = document.getElementById('ad-manager-panel')

  if (oldPanel) oldPanel.remove()

  const panel = document.createElement('div')
  panel.id = 'ad-manager-panel'

  const now = new Date()
  const localNow = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)

  panel.innerHTML = `
    <div class="ad-manager-content">
      <h2>რეკლამის მართვა</h2>

      <input id="ad-title" type="text" placeholder="რეკლამის სათაური">

      <textarea id="ad-description" placeholder="რეკლამის აღწერა"></textarea>

      <label>კომპიუტერის ვიდეო (16:9)</label>
      <input id="ad-desktop-video" type="file" accept="video/*">

      <label>ტელეფონის ვიდეო (9:16)</label>
      <input id="ad-mobile-video" type="file" accept="video/*">

      <label>გამოქვეყნების თარიღი და დრო</label>
      <input id="ad-starts-at" type="datetime-local" value="${localNow}">

      <button id="ad-publish-btn">რეკლამის გამოქვეყნება</button>
      <button id="ad-close-btn">დახურვა</button>

      <p id="ad-status"></p>
    </div>
  `

  document.body.appendChild(panel)

  document.getElementById('ad-close-btn').onclick = () => panel.remove()

  document.getElementById('ad-publish-btn').onclick = async () => {
    const title = document.getElementById('ad-title').value.trim()
    const description = document.getElementById('ad-description').value.trim()
    const desktopFile = document.getElementById('ad-desktop-video').files[0]
    const mobileFile = document.getElementById('ad-mobile-video').files[0]
    const startsAt = document.getElementById('ad-starts-at').value
    const status = document.getElementById('ad-status')
    const button = document.getElementById('ad-publish-btn')

    if (!title || !desktopFile || !mobileFile || !startsAt) {
      status.textContent = 'შეავსე ყველა ველი და აირჩიე ორივე ვიდეო'
      return
    }

    if (new Date(startsAt).getTime() < Date.now() - 60000) {
      status.textContent = 'აირჩიე მიმდინარე ან მომავალი თარიღი'
      return
    }

    if (desktopFile.size > 100 * 1024 * 1024 || mobileFile.size > 100 * 1024 * 1024) {
      status.textContent = 'ვიდეოების ზომა 100MB-ს არ უნდა აღემატებოდეს'
      return
    }

    button.disabled = true
    status.textContent = 'ვიდეოები იტვირთება...'

    try {
      const desktopResult = await uploadCloudinaryVideo(desktopFile, 'desktop')
      const mobileResult = await uploadCloudinaryVideo(mobileFile, 'mobile')

      const { error } = await db
        .from('advertisements')
        .insert({
          title,
          description,
          desktop_video: desktopResult.secure_url,
          mobile_video: mobileResult.secure_url,
          desktop_public_id: desktopResult.public_id,
          mobile_public_id: mobileResult.public_id,
          starts_at: new Date(startsAt).toISOString(),
          is_active: true
        })

      if (error) throw error

      status.textContent = 'რეკლამა წარმატებით დაიგეგმა!'
      button.disabled = false
    } catch (error) {
      console.error('Ad publish error:', error)
      status.textContent = error.message || 'რეკლამის გამოქვეყნება ვერ მოხერხდა'
      button.disabled = false
    }
  }
}



// ---------- რეკლამის ვიდეოს დროს ფონური მუსიკის გათიშვა ----------
// სანამ რეკლამა ხმას უშვებს, არცერთი ფონური მუსიკა არ უკრავს; რეკლამის
// დახურვის ან ვიდეოს დასრულების შემდეგ გაჩერებული მუსიკა გრძელდება.
let backgroundMusicBlocked = false
const musicToResume = new Set()
// აქ ინახება ყველა აუდიო, მათ შორის გვერდზე ჩაუსმელი (მაგ. winter.js-ის new Audio())
const startedAudio = new Set()
const originalMediaPlay = HTMLMediaElement.prototype.play

function isBackgroundMedia(el) {
  if (el.tagName === 'AUDIO') return true
  return el.tagName === 'VIDEO' && el.loop && !el.muted
}

// winter.js script.js-ის შემდეგ იტვირთება, ამიტომ მისი play()-ც აქ გადის
HTMLMediaElement.prototype.play = function () {
  if (isBackgroundMedia(this)) {
    startedAudio.add(this)

    if (backgroundMusicBlocked) {
      musicToResume.add(this)
      this.pause()
      return Promise.resolve()
    }
  }

  return originalMediaPlay.apply(this, arguments)
}

// autoplay ატრიბუტით ან ბრაუზერის კონტროლებით ჩართული აუდიო
document.addEventListener('play', event => {
  const el = event.target
  if (!backgroundMusicBlocked || !isBackgroundMedia(el)) return
  musicToResume.add(el)
  el.pause()
}, true)

function silenceBackgroundMusic() {
  backgroundMusicBlocked = true

  const all = new Set([...document.querySelectorAll('audio, video'), ...startedAudio])

  all.forEach(el => {
    if (!isBackgroundMedia(el) || el.paused) return
    musicToResume.add(el)
    el.pause()
  })

  // YouTube პლეერი: საიტის საკუთარი "გაჩერება" ღილაკი
  const player = document.getElementById('music-youtube-player')
  if (player?.getAttribute('src')) {
    document.getElementById('music-stop')?.click()
  }
}

function restoreBackgroundMusic() {
  if (!backgroundMusicBlocked) return
  backgroundMusicBlocked = false

  const winterOn = document.documentElement.classList.contains('winter-mode')

  musicToResume.forEach(el => {
    // თუ რეკლამის დროს /winterstop შესრულდა, საახალწლო მუსიკა აღარ ირთვება
    if (el.__winterOwn && !winterOn) return
    el.play().catch(() => {})
  })

  musicToResume.clear()
}


// რეკლამის ჩვეულებრივი დიზაინი. მოქმედებს მხოლოდ მაშინ, როცა winter.js-ის
// "winter-mode" კლასი არ დევს. Winter რეჟიმში ეს წესები ითიშება და რჩება
// საახალწლო დიზაინი. ზომებსა და განლაგებას არ ცვლის.
function installAdThemeStyles() {
  if (document.getElementById('arduinohub-ad-theme')) return

  const off = 'html:not(.winter-mode) body:not(.winter-mode) #arduinohub-ad-overlay'
  const style = document.createElement('style')
  style.id = 'arduinohub-ad-theme'
  style.textContent = `
    ${off} {
      background: rgba(2, 8, 6, .86) !important;
    }
    ${off}::before,
    ${off}::after,
    ${off} .arduinohub-ad-card::before,
    ${off} .arduinohub-ad-card::after,
    ${off} .arduinohub-ad-title::before,
    ${off} .arduinohub-ad-title::after {
      content: none !important;
    }
    ${off} .arduinohub-ad-decoration,
    ${off} .arduinohub-ad-label,
    ${off} .arduinohub-ad-footer {
      display: none !important;
    }
    ${off} .arduinohub-ad-card {
      background: linear-gradient(160deg, #0b1716, #050b0c) !important;
      border: 1px solid rgba(34, 211, 149, .45) !important;
      box-shadow: 0 30px 80px rgba(0, 0, 0, .75), 0 0 40px rgba(34, 211, 149, .16) !important;
      color: #eafff0 !important;
      animation: none !important;
    }
    ${off} .arduinohub-ad-title {
      background: none !important;
      color: #fff !important;
      -webkit-text-fill-color: #fff !important;
      text-shadow: 0 0 18px rgba(34, 211, 149, .3) !important;
      filter: none !important;
      animation: none !important;
    }
    ${off} .arduinohub-ad-description {
      color: rgba(234, 255, 240, .75) !important;
    }
    ${off} .arduinohub-ad-video-wrap {
      background: #000 !important;
      border-color: rgba(34, 211, 149, .35) !important;
      box-shadow: none !important;
    }
    ${off} .arduinohub-ad-close,
    ${off} .arduinohub-ad-play {
      background: #0b1f19 !important;
      border: 1px solid rgba(34, 211, 149, .7) !important;
      color: #22d395 !important;
      box-shadow: 0 0 18px rgba(34, 211, 149, .25) !important;
      text-shadow: none !important;
      animation: none !important;
    }
    ${off} .arduinohub-ad-close:hover,
    ${off} .arduinohub-ad-play:hover {
      background: #22d395 !important;
      color: #03130d !important;
    }
    ${off} .arduinohub-ad-play span {
      color: inherit !important;
    }
    ${off} .arduinohub-ad-status {
      color: #ff8a8a !important;
    }
  `
  document.head.appendChild(style)
}

async function showAdvertisement() {
  if (typeof db === 'undefined' || !db) return
  if (document.getElementById('arduinohub-ad-overlay')) return

  const { data: ad, error } = await db
  .from('advertisements')
  .select('title, description, desktop_video, mobile_video')
  .eq('is_active', true)
  .lte('starts_at', new Date().toISOString())
  .order('starts_at', { ascending: false })
  .limit(1)
  .maybeSingle()

  if (error) {
    console.error('Advertisement load error:', error)
    return
  }

  if (!ad || document.getElementById('arduinohub-ad-overlay')) return

  installAdThemeStyles()

  const isMobile = window.matchMedia('(max-width: 700px)').matches
  const videoUrl = isMobile ? ad.mobile_video : ad.desktop_video

  const overlay = document.createElement('div')
  overlay.id = 'arduinohub-ad-overlay'

  const card = document.createElement('div')
  card.className = 'arduinohub-ad-card'

  const decoration = document.createElement('div')
  decoration.className = 'arduinohub-ad-decoration'
  decoration.textContent = '✦  ❄  ✦'

  const label = document.createElement('div')
  label.className = 'arduinohub-ad-label'
  label.textContent = 'SPECIAL CHRISTMAS PRESENT'

  const close = document.createElement('button')
  close.className = 'arduinohub-ad-close'
  close.type = 'button'
  close.textContent = '×'
  close.setAttribute('aria-label', 'დახურვა')

  const heading = document.createElement('h2')
  heading.className = 'arduinohub-ad-title'
  heading.textContent = ad.title

  const description = document.createElement('p')
  description.className = 'arduinohub-ad-description'
  description.textContent = ad.description || ''

  const videoWrap = document.createElement('div')
  videoWrap.className = 'arduinohub-ad-video-wrap'

  const video = document.createElement('video')
  video.className = 'arduinohub-ad-video'
  video.src = videoUrl
  video.preload = 'metadata'
  video.playsInline = true
  video.setAttribute('playsinline', '')
  video.setAttribute('webkit-playsinline', '')
  video.controls = false

  const playButton = document.createElement('button')
  playButton.className = 'arduinohub-ad-play'
  playButton.type = 'button'
  playButton.innerHTML = '<span>▶</span> ჩართვა'

  const status = document.createElement('p')
  status.className = 'arduinohub-ad-status'

  const footer = document.createElement('div')
  footer.className = 'arduinohub-ad-footer'
  footer.textContent = 'MERRY CHRISTMAS & HAPPY NEW YEAR'

  videoWrap.append(video, playButton)

  card.append(
    decoration,
    close,
    label,
    heading,
    description,
    videoWrap,
    status,
    footer
  )

  overlay.appendChild(card)
  document.body.appendChild(overlay)

  document.body.style.overflow = 'hidden'

  let closed = false

  function closeAd() {
    if (closed) return
    closed = true
    video.pause()
    overlay.remove()
    restoreBackgroundMusic()
    document.body.style.overflow = ''
    document.removeEventListener('keydown', onKeyDown)
  }

  function onKeyDown(event) {
    if (event.key === 'Escape') closeAd()
  }

  close.addEventListener('click', closeAd)

  overlay.addEventListener('click', event => {
    if (event.target === overlay) closeAd()
  })

  document.addEventListener('keydown', onKeyDown)

  video.addEventListener('play', () => {
    if (!closed) silenceBackgroundMusic()
  })
  video.addEventListener('ended', restoreBackgroundMusic)

  playButton.addEventListener('click', async () => {
    silenceBackgroundMusic()
    video.muted = false
    video.volume = 1
    video.controls = true

    playButton.disabled = true
    playButton.textContent = 'იტვირთება...'
    status.textContent = ''

    try {
      await video.play()
      playButton.remove()
    } catch (error) {
      console.error('Advertisement playback error:', error)
      restoreBackgroundMusic()
      status.textContent = 'ვიდეო ვერ ჩაირთო. სცადე ხელახლა.'
      playButton.disabled = false
      playButton.innerHTML = '<span>▶</span> ხელახლა ცდა'
    }
  })
}

function initializeAdvertisement() {
  let attempts = 0

  const check = async () => {
    attempts++

    if (typeof db === 'undefined' || !db) {
      if (attempts < 20) setTimeout(check, 500)
      return
    }

    try {
      await showAdvertisement()
    } catch (error) {
      console.error('Advertisement initialization error:', error)
    }
  }

  check()
}

if (document.readyState === 'complete') {
  setTimeout(initializeAdvertisement, 1200)
} else {
  window.addEventListener('load', () => {
    setTimeout(initializeAdvertisement, 1200)
  }, { once: true })
}


// "უკან" ღილაკით დაბრუნებისას გვერდი ქეშიდან აღდგება და load აღარ ეშვება
window.addEventListener('pageshow', event => {
  if (event.persisted) initializeAdvertisement()
})


async function uploadCloudinaryVideo(file, kind) {
  const { data, error } = await db.functions.invoke('ad-media', {
    body: {
      action: 'sign-upload',
      kind
    }
  })

  if (error) throw error

  if (!data?.success) {
    throw new Error(data?.error || 'ატვირთვის ხელმოწერა ვერ მივიღე')
  }

  const formData = new FormData()

  formData.append('file', file)
  formData.append('api_key', data.api_key)
  formData.append('timestamp', data.timestamp)
  formData.append('folder', data.folder)
  formData.append('public_id', data.public_id)
  formData.append('signature', data.signature)

  const response = await fetch(data.upload_url, {
    method: 'POST',
    body: formData
  })

  const result = await response.json()

  if (!response.ok) {
    throw new Error(result.error?.message || 'Cloudinary-ზე ატვირთვა ვერ მოხერხდა')
  }

  return result
}

async function handleAIQuestion(question) {
  const input = $('#ai-chat-input')
  const send = $('#ai-send-btn')
  const cleanQuestion = String(question || '').trim()

  if (!cleanQuestion || aiRequestInProgress) {
    return
  }

  await detectAIAdmin()

  if (containsUnsafeContent(cleanQuestion)) {
    addAIMessage('user', cleanQuestion)

    if (input) {
      input.value = ''
    }

    addAISafetyWarning()
    return
  }

  aiRequestInProgress = true

  if (send) {
    send.disabled = true
  }

  addAIMessage('user', cleanQuestion)

  if (input) {
    input.value = ''
  }

  try {
    const command = cleanQuestion.toLowerCase()

if (command === '/ad') {
  console.log('AD COMMAND STARTED')

  try {
    await openAdManager()
    console.log('AD MANAGER OPENED')
  } catch (error) {
    console.error('AD MANAGER ERROR:', error)
    addAIMessage('error', error.message || 'რეკლამის პანელის გახსნა ვერ მოხერხდა')
  }

  return
}

if (command === '/dellad' || command === '/delad') {
  await deleteAllAdvertisements()
  return
}
    if (cleanQuestion.toLowerCase() === '/history') {
      const isZaza = aiAdminGreeting === 'ბატონო ზაზა'

      if (!isZaza) {
        addAIMessage(
          'error',
          `
            <div class="ai-error-content">
              <strong>წვდომა უარყოფილია</strong>
              <p>/history ბრძანების გამოყენება მხოლოდ ბატონ ზაზას შეუძლია.</p>
            </div>
          `
        )
        return
      }

      const typing = addAITyping()

      try {
        const history = await getZazaHistory()

        typing?.remove()

        addAIMessage('assistant', formatZazaHistory(history))
        setupZazaHistoryDelete()
      } catch (error) {
        console.error('History error:', error)

        typing?.remove()

        addAIMessage(
          'error',
          `
            <div class="ai-error-content">
              <strong>ისტორიის ჩატვირთვა ვერ მოხერხდა</strong>
              <p>მონაცემების მიღებისას შეცდომა მოხდა.</p>
            </div>
          `
        )
      }

      return
    }

    await saveAIChatMessage(cleanQuestion)

    aiHistory.push({
      role: 'user',
      content: cleanQuestion
    })

    const typing = addAITyping()

    try {
      let streamedText = ''
      let streamMessage = null
      let streamBubble = null

      const reply = await askAI(cleanQuestion, chunk => {
        streamedText += chunk

        if (!streamMessage) {
          typing?.remove()

          streamMessage = addAIMessage(
            'assistant',
            formatAIResponse(streamedText)
          )

          streamBubble = streamMessage?.querySelector(
            '.ai-message-bubble'
          )
        } else if (streamBubble) {
          streamBubble.innerHTML = formatAIResponse(streamedText)
        }
      })

      typing?.remove()

      const finalReply = applyAIGreeting(reply)

      if (streamBubble) {
        streamBubble.innerHTML = formatAIResponse(finalReply)
      } else {
        addAIMessage(
          'assistant',
          formatAIResponse(finalReply)
        )
      }

      aiHistory.push({
        role: 'assistant',
        content: finalReply
      })

      if (aiHistory.length > 10) {
        aiHistory = aiHistory.slice(-10)
      }
    } catch (error) {
      console.error('ArduinoHub AI error:', error)
      console.error('AI error status:', error?.status)
      console.error('AI backend data:', error?.backendData)

      typing?.remove()

      addAIMessage('error', getAIUserErrorMessage(error))
    }
  } finally {
    aiRequestInProgress = false

    if (send) {
      send.disabled = false
    }

    input?.focus()
  }
}

function openAIChat() {
  const chat = $('#ai-chat')
  const toggle = $('#ai-chat-toggle')
  const windowEl = $('#ai-chat-window')

  if (!chat || !toggle) {
    return
  }

  chat.classList.add('open')

  toggle.setAttribute('aria-expanded', 'true')

  windowEl?.setAttribute('aria-hidden', 'false')

  setTimeout(() => {
    $('#ai-chat-input')?.focus()
  }, 220)
}


function closeAIChat() {
  const chat =
    $('#ai-chat')

  const toggle =
    $('#ai-chat-toggle')

  const windowEl =
    $('#ai-chat-window')

  if (
    !chat ||
    !toggle
  ) {
    return
  }

  chat.classList.remove(
    'open'
  )

  toggle.setAttribute(
    'aria-expanded',
    'false'
  )

  windowEl?.setAttribute(
    'aria-hidden',
    'true'
  )
}

async function initAIChat() {
  const chat =
    $('#ai-chat')

  if (!chat) {
    return
  }

  await detectAIAdmin()

  const toggle =
    $('#ai-chat-toggle')

  const close =
    $('#ai-chat-close')

  const form =
    $('#ai-chat-form')

  const input =
    $('#ai-chat-input')

  if (toggle) {
    toggle.addEventListener(
      'click',
      () => {
        if (
          chat.classList.contains(
            'open'
          )
        ) {
          closeAIChat()
        } else {
          openAIChat()
        }
      }
    )
  }

  close?.addEventListener(
    'click',
    closeAIChat
  )

  chat
    .querySelectorAll(
      '.ai-suggestion'
    )
    .forEach(
      button => {
        button.addEventListener(
          'click',
          async () => {
            const question =
              button.dataset
                .aiQuestion

            if (!question) {
              return
            }

            chat
              .querySelectorAll(
                '.ai-suggestion'
              )
              .forEach(
                b => {
                  b.disabled = true
                }
              )

            await handleAIQuestion(
              question
            )

            chat
              .querySelectorAll(
                '.ai-suggestion'
              )
              .forEach(
                b => {
                  b.disabled = false
                }
              )
          }
        )
      }
    )

  form?.addEventListener(
    'submit',
    async event => {
      event.preventDefault()

      const question =
        input?.value?.trim()

      if (!question) {
        return
      }

      await handleAIQuestion(
        question
      )
    }
  )

  input?.addEventListener(
    'keydown',
    event => {
      if (
        event.key === 'Enter' &&
        !event.shiftKey
      ) {
        event.preventDefault()

        form?.requestSubmit()
      }
    }
  )

  document.addEventListener(
    'keydown',
    event => {
      if (
        event.key === 'Escape' &&
        chat.classList.contains(
          'open'
        )
      ) {
        closeAIChat()
      }
    }
  )

  refreshIcons()
}

function card(project) {
  const image =
    project.image_url
      ? `
        <img
          src="${esc(project.image_url)}"
          alt="${esc(project.title)}"
          loading="lazy"
        >
      `
      : `
        <div class="card-image fallback">
          ${icon('circuit-board')}
        </div>
      `

  return `
    <article class="project-card">
      <div class="card-image">
        ${image}
      </div>

      <div class="card-body">
        <div class="card-meta">
          <span>
            ${esc(project.category)}
          </span>

          <time datetime="${esc(project.created_at)}">
            ${dateText(project.created_at)}
          </time>
        </div>

        <h2>
          ${esc(project.title)}
        </h2>

        <p>
          ${esc(project.description)}
        </p>

        <div class="card-footer">
          <span>
            ${icon('user-round')}
            ${esc(project.author)}
          </span>

          <a
            class="text-link"
            href="project.html?id=${encodeURIComponent(project.id)}"
          >
            ნახვა
            ${icon('arrow-up-right')}
          </a>
        </div>
      </div>
    </article>
  `
}

async function initProjects() {
  const status =
    $('#projects-status')

  const grid =
    $('#projects-grid')

  if (!db) {
    return configuredMessage(
      status
    )
  }

  const { data, error } =
    await db
      .from('projects')
      .select(
        'id,title,description,category,author,image_url,created_at'
      )
      .eq(
        'published',
        true
      )
      .order(
        'created_at',
        {
          ascending: false
        }
      )
      .limit(60)

  if (error) {
    status.textContent =
      neutralError(
        error,
        'პროექტების ჩატვირთვა ვერ მოხერხდა.'
      )

    return
  }

  status.remove()

  const render = () => {
    const q =
      $('#project-search')
        .value
        .trim()
        .toLocaleLowerCase(
          'ka'
        )

    const category =
      $('#category-filter')
        .value

    const result =
      data.filter(
        p =>
          (
            !category ||
            p.category ===
              category
          ) &&
          (
            !q ||
            `${p.title} ${p.description} ${p.author}`
              .toLocaleLowerCase(
                'ka'
              )
              .includes(q)
          )
      )

    grid.innerHTML =
      result.length
        ? result
            .map(card)
            .join('')
        : `
          <div class="empty-state full">
            ${icon('search-x')}

            <h2>
              ${
                data.length
                  ? 'პროექტი ვერ მოიძებნა'
                  : 'ჯერ პროექტები არ დამატებულა'
              }
            </h2>

            <p>
              ${
                data.length
                  ? 'შეცვალეთ ძიება ან ფილტრი.'
                  : 'როგორც კი ადმინისტრატორი პირველ პროექტს გამოაქვეყნებს, ის აქ გამოჩნდება.'
              }
            </p>
          </div>
        `

    refreshIcons()
  }

  $('#project-search')
    .addEventListener(
      'input',
      render
    )

  $('#category-filter')
    .addEventListener(
      'change',
      render
    )

  render()
}

async function initDetail() {
  const target =
    $('#project-detail')

  if (!db) {
    return configuredMessage(
      target
    )
  }

  const id =
    new URLSearchParams(
      location.search
    ).get('id')

  if (
    !id ||
    !/^[0-9a-f-]{36}$/i.test(id)
  ) {
    return notFound(target)
  }

  const {
    data: p,
    error
  } =
    await db
      .from('projects')
      .select('*')
      .eq(
        'id',
        id
      )
      .eq(
        'published',
        true
      )
      .maybeSingle()

  if (
    error ||
    !p
  ) {
    return notFound(target)
  }

  const image =
    p.image_url
      ? `
        <img
          class="detail-image"
          src="${esc(p.image_url)}"
          alt="${esc(p.title)}"
        >
      `
      : ''

  const video =
    p.video_url
      ? `
        <section class="detail-section media-section">
          <h2>
            ${icon('video')}
            ვიდეო
          </h2>

          <video
            controls
            preload="metadata"
            src="${esc(p.video_url)}"
          >
            თქვენი ბრაუზერი ვიდეოს არ უჭერს მხარს.
          </video>
        </section>
      `
      : ''

  const components =
    p.components
      ? `
        <section class="detail-section">
          <h2>
            ${icon('package')}
            საჭირო კომპონენტები
          </h2>

          <div class="prose lines">
            ${esc(p.components)}
          </div>
        </section>
      `
      : ''

  const how =
    p.how_it_was_made
      ? `
        <section class="detail-section">
          <h2>
            ${icon('wrench')}
            როგორ გაკეთდა
          </h2>

          <div class="prose lines">
            ${esc(p.how_it_was_made)}
          </div>
        </section>
      `
      : ''

  let code = ''

  if (
    p.code &&
    p.code.trim()
  ) {
    const isChemistry =
      String(p.category)
        .toLowerCase() ===
      'chemistry'

    const sectionTitle =
      isChemistry
        ? 'ქიმიური რეაქცია'
        : 'Arduino Code'

    const copyText =
      isChemistry
        ? 'ტექსტის დაკოპირება'
        : 'კოდის დაკოპირება'

    const sectionIcon =
      isChemistry
        ? 'flask-conical'
        : 'braces'

    code = `
      <section class="detail-section">
        <div class="code-heading">
          <h2>
            ${icon(sectionIcon)}
            ${sectionTitle}
          </h2>

          <button
            id="copy-code"
            class="button secondary compact"
            type="button"
          >
            ${icon('copy')}
            ${copyText}
          </button>
        </div>

        <pre>
          <code id="arduino-code">
            ${esc(p.code)}
          </code>
        </pre>
      </section>
    `
  }

  target.className = ''

  target.innerHTML = `
    <article class="detail">
      <div class="detail-hero">
        <div>
          <div class="card-meta">
            <span>
              ${esc(p.category)}
            </span>

            <time>
              ${dateText(p.created_at)}
            </time>
          </div>

          <h1>
            ${esc(p.title)}
          </h1>

          <p>
            ${esc(p.description)}
          </p>

          <div class="author-line">
            ${icon('user-round')}
            ${esc(p.author)}
          </div>
        </div>

        ${image}
      </div>

      <div class="detail-content">
        ${components}
        ${how}
        ${video}
        ${code}
      </div>
    </article>
  `

  $('#copy-code')
    ?.addEventListener(
      'click',
      async () => {
        try {
          await navigator.clipboard
            .writeText(p.code)

          const isChemistry =
            String(p.category)
              .toLowerCase() ===
            'chemistry'

          toast(
            isChemistry
              ? 'ქიმიური რეაქცია დაკოპირდა'
              : 'კოდი დაკოპირდა',
            'success'
          )
        } catch {
          toast(
            'დაკოპირება ვერ მოხერხდა.'
          )
        }
      }
    )

  refreshIcons()
}

function notFound(target) {
  if (!target) {
    return
  }

  target.className = ''

  target.innerHTML = `
    <div class="empty-state">
      ${icon('search-x')}

      <h2>
        პროექტი ვერ მოიძებნა
      </h2>

      <p>
        ბმული არასწორია ან პროექტი აღარ არის გამოქვეყნებული.
      </p>

      <a
        href="projects.html"
        class="button primary"
      >
        პროექტებზე დაბრუნება
      </a>
    </div>
  `

  refreshIcons()
}

const IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif'
]

const VIDEO_TYPES = [
  'video/mp4',
  'video/webm',
  'video/ogg'
]

function fileOkay(
  file,
  types,
  max,
  label
) {
  if (!file) {
    return true
  }

  if (
    !types.includes(
      file.type
    )
  ) {
    toast(
      `${label}: ფაილის ტიპი მიუღებელია.`
    )

    return false
  }

  if (
    file.size > max
  ) {
    toast(
      `${label}: ფაილი ზედმეტად დიდია.`
    )

    return false
  }

  return true
}

async function upload(
  file,
  bucket,
  folder,
  types,
  max,
  label
) {
  if (!file) {
    return null
  }

  if (
    !fileOkay(
      file,
      types,
      max,
      label
    )
  ) {
    throw new Error(
      'invalid-file'
    )
  }

  const clean =
    file.name.replace(
      /[^a-zA-Z0-9._-]/g,
      '_'
    )

  const path =
    `${folder}/${crypto.randomUUID()}-${clean}`

  const { error } =
    await db.storage
      .from(bucket)
      .upload(
        path,
        file,
        {
          cacheControl: '3600',
          upsert: false,
          contentType:
            file.type
        }
      )

  if (error) {
    throw error
  }

  const { data } =
    db.storage
      .from(bucket)
      .getPublicUrl(path)

  return {
    url: data.publicUrl,
    path
  }
}

function storagePath(
  url,
  bucket
) {
  try {
    const marker =
      `/storage/v1/object/public/${bucket}/`

    const index =
      url?.indexOf(marker)

    return index >= 0
      ? decodeURIComponent(
          url.slice(
            index +
              marker.length
          )
        )
      : null
  } catch {
    return null
  }
}

async function removeStored(
  url,
  bucket
) {
  const path =
    storagePath(
      url,
      bucket
    )

  if (path) {
    const { error } =
      await db.storage
        .from(bucket)
        .remove([path])

    if (error) {
      console.warn(
        'Storage cleanup failed',
        error
      )
    }
  }
}

async function isAdmin(user) {
  if (
    !user ||
    !db
  ) {
    return null
  }

  const {
    data,
    error
  } =
    await db
      .from('admin_users')
      .select('username')
      .eq(
        'user_id',
        user.id
      )
      .maybeSingle()

  if (
    error ||
    !data
  ) {
    return null
  }

  return data
}

async function initAdmin() {
  if (!db) {
    $('#auth-panel')
      .querySelector('form')
      .hidden = true

    $('#login-error')
      .textContent =
      'Supabase ჯერ არ არის კონფიგურირებული.'

    return
  }

  const {
    data: { session }
  } =
    await db.auth.getSession()

  if (session) {
    const admin =
      await isAdmin(
        session.user
      )

    if (admin) {
      await showDashboard(
        session.user,
        admin
      )
    } else {
      location.href =
        'index.html'

      return
    }
  }

  $('#login-form')
    ?.addEventListener(
      'submit',
      login
    )

  $('#logout-button')
    ?.addEventListener(
      'click',
      logout
    )

  $('#new-project-button')
    ?.addEventListener(
      'click',
      () =>
        openEditor()
    )

  $('#cancel-edit')
    ?.addEventListener(
      'click',
      closeEditor
    )

  $('#project-form')
    ?.addEventListener(
      'submit',
      saveProject
    )

  $('#image-file')
    ?.addEventListener(
      'change',
      imagePreview
    )

  $('#video-file')
    ?.addEventListener(
      'change',
      () => {
        $('#video-name')
          .textContent =
          $('#video-file')
            .files[0]
            ?.name ||
          'ფაილი არჩეული არ არის'
      }
    )

  const categorySelect =
    $('#category')

  if (categorySelect) {
    categorySelect
      .addEventListener(
        'change',
        updateCodeFieldLabel
      )

    updateCodeFieldLabel()
  }

  bindMeetingForm()

  db.auth.onAuthStateChange(
    (
      _event,
      session
    ) => {
      if (!session) {
        showLogin()
      }
    }
  )
}

function updateCodeFieldLabel() {
  const category =
    $('#category')

  const codeInput =
    $('#code')

  if (
    !category ||
    !codeInput
  ) {
    return
  }

  const label =
    codeInput.closest(
      'label'
    )

  if (!label) {
    return
  }

  const isChemistry =
    String(category.value)
      .toLowerCase() ===
    'chemistry'

  const textNodes =
    Array.from(
      label.childNodes
    ).filter(
      node =>
        node.nodeType ===
        Node.TEXT_NODE
    )

  const titleNode =
    textNodes.find(
      node =>
        node.textContent.trim()
    )

  if (titleNode) {
    titleNode.textContent =
      isChemistry
        ? ' ქიმიური რეაქცია '
        : ' Arduino Code '
  }

  if (isChemistry) {
    codeInput.placeholder =
      'მაგ.: რეაქციის ფორმულა, ქიმიური განტოლება ან რეაქციის აღწერა...'
  } else {
    codeInput.placeholder =
      'ჩასვით Arduino კოდი აქ...'
  }
}

async function login(event) {
  event.preventDefault()

  const form =
    event.currentTarget

  const button =
    form.querySelector(
      'button'
    )

  const email =
    $('#login-email')
      ?.value
      .trim()

  const password =
    $('#login-password')
      ?.value || ''

  const errorElement =
    $('#login-error')

  if (errorElement) {
    errorElement.textContent =
      ''
  }

  if (
    !email ||
    !password
  ) {
    if (errorElement) {
      errorElement.textContent =
        'შეავსეთ ორივე ველი.'
    }

    return
  }

  setBusy(
    button,
    true,
    'იტვირთება...'
  )

  try {
    const {
      data,
      error
    } =
      await db.auth
        .signInWithPassword({
          email,
          password
        })

    if (
      error ||
      !data?.user
    ) {
      if (errorElement) {
        errorElement.textContent =
          'მონაცემები არასწორია'
      }

      return
    }

    const user =
      data.user

    const admin =
      await isAdmin(user)

    if (admin) {
      await showDashboard(
        user,
        admin
      )

      return
    }

    await updateAuthUI()

    toast(
      `კეთილი იყოს შენი დაბრუნება, ${getUserDisplayName(user)}!`,
      'success'
    )

    setTimeout(
      () => {
        location.href =
          'index.html'
      },
      500
    )
  } catch (error) {
    console.error(
      'Login error:',
      error
    )

    if (errorElement) {
      errorElement.textContent =
        'შესვლა ვერ მოხერხდა. სცადეთ ხელახლა.'
    }
  } finally {
    setBusy(
      button,
      false
    )
  }
}

async function showDashboard(
  user,
  knownAdmin
) {
  const admin =
    knownAdmin ||
    await isAdmin(user)

  if (!admin) {
    location.href =
      'index.html'

    return
  }

  $('#auth-panel')
    .hidden = true

  $('#dashboard')
    .hidden = false

  $('#admin-name')
    .textContent =
    admin.username

  refreshIcons()

  await Promise.all([
    loadAdminProjects(),
    loadAdminMeeting(),
    loadAdminAttendance()
  ])
}

function showLogin() {
  const dashboard =
    $('#dashboard')

  const authPanel =
    $('#auth-panel')

  if (dashboard) {
    dashboard.hidden = true
  }

  if (authPanel) {
    authPanel.hidden = false
  }

  closeEditor()
}

async function logout() {
  if (!db) {
    return
  }

  try {
    const { error } =
      await db.auth.signOut()

    if (error) {
      throw error
    }

    aiAdminGreeting = ''

    document
      .querySelectorAll(
        '.account-menu'
      )
      .forEach(
        menu =>
          menu.remove()
      )

    const loginElement =
      findLoginElement()

    if (loginElement) {
      loginElement.hidden =
        false
    }

    toast(
      'თქვენ გამოხვედით ანგარიშიდან.',
      'success'
    )

    if (
      page === 'admin'
    ) {
      setTimeout(
        () => {
          location.href =
            'index.html'
        },
        500
      )
    }
  } catch (error) {
    console.error(
      'Logout error:',
      error
    )

    toast(
      'ანგარიშიდან გამოსვლა ვერ მოხერხდა.'
    )
  }
}

function setBusy(
  button,
  busy,
  text
) {
  if (!button) {
    return
  }

  button.disabled =
    busy

  if (busy) {
    button.dataset.label =
      button.innerHTML

    button.textContent =
      text
  } else if (
    button.dataset.label
  ) {
    button.innerHTML =
      button.dataset.label
  }

  refreshIcons()
}

let adminProjects = []

async function loadAdminProjects() {
  const status =
    $('#admin-status')

  const list =
    $('#admin-project-list')

  if (
    !status ||
    !list
  ) {
    return
  }

  status.hidden = false
  list.innerHTML = ''

  const {
    data,
    error
  } =
    await db
      .from('projects')
      .select(
        'id,title,category,published,created_at,author,image_url,video_url,description,components,how_it_was_made,code'
      )
      .order(
        'created_at',
        {
          ascending: false
        }
      )

  if (error) {
    status.textContent =
      neutralError(
        error,
        'პროექტების ჩატვირთვა ვერ მოხერხდა.'
      )

    return
  }

  adminProjects =
    data || []

  status.hidden = true

  $('#admin-count')
    .textContent =
    `${adminProjects.length} პროექტი`

  list.innerHTML =
    adminProjects.length
      ? adminProjects
          .map(
            p => `
              <article class="admin-row">
                <div>
                  <h3>
                    ${esc(p.title)}
                  </h3>

                  <p>
                    ${esc(p.category)}
                    ·
                    ${dateText(p.created_at)}
                  </p>
                </div>

                <span
                  class="status ${
                    p.published
                      ? 'published'
                      : 'hidden-status'
                  }"
                >
                  ${
                    p.published
                      ? 'გამოქვეყნებული'
                      : 'დამალული'
                  }
                </span>

                <div class="row-actions">
                  <a
                    class="icon-button"
                    title="ნახვა"
                    href="project.html?id=${p.id}"
                  >
                    ${icon('eye')}
                  </a>

                  <button
                    class="icon-button edit"
                    data-id="${p.id}"
                    title="რედაქტირება"
                  >
                    ${icon('pencil')}
                  </button>

                  <button
                    class="icon-button toggle"
                    data-id="${p.id}"
                    title="${
                      p.published
                        ? 'დამალვა'
                        : 'გამოქვეყნება'
                    }"
                  >
                    ${
                      icon(
                        p.published
                          ? 'eye-off'
                          : 'send'
                      )
                    }
                  </button>

                  <button
                    class="icon-button danger delete"
                    data-id="${p.id}"
                    title="წაშლა"
                  >
                    ${icon('trash-2')}
                  </button>
                </div>
              </article>
            `
          )
          .join('')
      : `
        <div class="empty-state compact-empty">
          ${icon('folder-plus')}

          <h2>
            ჯერ პროექტები არ დამატებულა
          </h2>

          <p>
            დაიწყეთ პირველი რეალური პროექტის დამატებით.
          </p>
        </div>
      `

  list
    .querySelectorAll(
      '.edit'
    )
    .forEach(
      b =>
        b.addEventListener(
          'click',
          () =>
            openEditor(
              adminProjects.find(
                p =>
                  p.id ===
                  b.dataset.id
              )
            )
        )
    )

  list
    .querySelectorAll(
      '.toggle'
    )
    .forEach(
      b =>
        b.addEventListener(
          'click',
          () =>
            togglePublished(
              b.dataset.id
            )
        )
    )

  list
    .querySelectorAll(
      '.delete'
    )
    .forEach(
      b =>
        b.addEventListener(
          'click',
          () =>
            deleteProject(
              b.dataset.id
            )
        )
    )

  refreshIcons()
}

function openEditor(p) {
  const form =
    $('#project-form')

  form.reset()

  $('#image-preview')
    .hidden = true

  $('#image-name')
    .textContent =
    'ფაილი არჩეული არ არის'

  $('#video-name')
    .textContent =
    'ფაილი არჩეული არ არის'

  $('#form-error')
    .textContent = ''

  $('#editor-title')
    .textContent =
    p
      ? 'პროექტის რედაქტირება'
      : 'ახალი პროექტი'

  $('#save-project')
    .innerHTML =
    p
      ? `ცვლილებების შენახვა ${icon('save')}`
      : `პროექტის დამატება ${icon('save')}`

  if (p) {
    $('#edit-id')
      .value = p.id

    $('#title')
      .value = p.title

    $('#category')
      .value = p.category

    $('#author')
      .value = p.author

    $('#published')
      .checked = p.published

    $('#description')
      .value = p.description

    $('#components')
      .value =
      p.components || ''

    $('#how-made')
      .value =
      p.how_it_was_made || ''

    $('#code')
      .value =
      p.code || ''
  }

  updateCodeFieldLabel()

  $('#project-editor')
    .hidden = false

  $('#project-editor')
    .scrollIntoView({
      behavior: 'smooth',
      block: 'start'
    })

  refreshIcons()
}

function closeEditor() {
  const editor =
    $('#project-editor')

  if (editor) {
    editor.hidden = true
  }
}

function imagePreview() {
  const file =
    $('#image-file')
      .files[0]

  $('#image-name')
    .textContent =
    file?.name ||
    'ფაილი არჩეული არ არის'

  if (
    file &&
    fileOkay(
      file,
      IMAGE_TYPES,
      5 * 1024 * 1024,
      'სურათი'
    )
  ) {
    const preview =
      $('#image-preview')

    preview.src =
      URL.createObjectURL(
        file
      )

    preview.hidden = false
  }
}

async function saveProject(
  event
) {
  event.preventDefault()

  const button =
    $('#save-project')

  const id =
    $('#edit-id')
      .value

  const old =
    adminProjects.find(
      p =>
        p.id === id
    )

  const image =
    $('#image-file')
      .files[0]

  const video =
    $('#video-file')
      .files[0]

  $('#form-error')
    .textContent = ''

  if (
    !fileOkay(
      image,
      IMAGE_TYPES,
      5 * 1024 * 1024,
      'სურათი'
    ) ||
    !fileOkay(
      video,
      VIDEO_TYPES,
      50 * 1024 * 1024,
      'ვიდეო'
    )
  ) {
    return
  }

  setBusy(
    button,
    true,
    'ინახება...'
  )

  let uploads = []

  try {
    const folder =
      id ||
      crypto.randomUUID()

    if (image) {
      uploads.push([
        'image',
        await upload(
          image,
          'project-images',
          folder,
          IMAGE_TYPES,
          5 * 1024 * 1024,
          'სურათი'
        )
      ])
    }

    if (video) {
      uploads.push([
        'video',
        await upload(
          video,
          'project-videos',
          folder,
          VIDEO_TYPES,
          50 * 1024 * 1024,
          'ვიდეო'
        )
      ])
    }

    const value = {
      title:
        $('#title')
          .value
          .trim(),

      category:
        $('#category')
          .value,

      author:
        $('#author')
          .value
          .trim(),

      description:
        $('#description')
          .value
          .trim(),

      components:
        $('#components')
          .value
          .trim() ||
        null,

      how_it_was_made:
        $('#how-made')
          .value
          .trim() ||
        null,

      code:
        $('#code')
          .value
          .trim() ||
        null,

      published:
        $('#published')
          .checked
    }

    const img =
      uploads.find(
        x =>
          x[0] ===
          'image'
      )?.[1]

    const vid =
      uploads.find(
        x =>
          x[0] ===
          'video'
      )?.[1]

    if (img) {
      value.image_url =
        img.url
    }

    if (vid) {
      value.video_url =
        vid.url
    }

    let error

    if (id) {
      ({
        error
      } =
        await db
          .from('projects')
          .update(value)
          .eq(
            'id',
            id
          ))
    } else {
      ({
        error
      } =
        await db
          .from('projects')
          .insert(
            value
          ))
    }

    if (error) {
      throw error
    }

    if (
      img &&
      old?.image_url
    ) {
      await removeStored(
        old.image_url,
        'project-images'
      )
    }

    if (
      vid &&
      old?.video_url
    ) {
      await removeStored(
        old.video_url,
        'project-videos'
      )
    }

    toast(
      id
        ? 'ცვლილებები შენახულია.'
        : 'პროექტი დაემატა.',
      'success'
    )

    closeEditor()

    await loadAdminProjects()
  } catch (error) {
    console.error(error)

    for (
      const [kind, file]
      of uploads
    ) {
      if (!file?.url) {
        continue
      }

      await removeStored(
        file.url,
        kind === 'image'
          ? 'project-images'
          : 'project-videos'
      )
    }

    $('#form-error')
      .textContent =
      neutralError(
        error,
        'პროექტის შენახვა ვერ მოხერხდა.'
      )
  } finally {
    setBusy(
      button,
      false
    )
  }
}

async function togglePublished(
  id
) {
  const p =
    adminProjects.find(
      x =>
        x.id === id
    )

  if (!p) {
    return
  }

  const { error } =
    await db
      .from('projects')
      .update({
        published:
          !p.published
      })
      .eq(
        'id',
        id
      )

  if (error) {
    return toast(
      'სტატუსის შეცვლა ვერ მოხერხდა.'
    )
  }

  toast(
    p.published
      ? 'პროექტი დამალულია.'
      : 'პროექტი გამოქვეყნდა.',
    'success'
  )

  loadAdminProjects()
}

async function deleteProject(
  id
) {
  const p =
    adminProjects.find(
      x =>
        x.id === id
    )

  if (
    !p ||
    !confirm(
      'ნამდვილად გსურთ ამ პროექტის წაშლა?'
    )
  ) {
    return
  }

  const { error } =
    await db
      .from('projects')
      .delete()
      .eq(
        'id',
        id
      )

  if (error) {
    return toast(
      'პროექტის წაშლა ვერ მოხერხდა.'
    )
  }

  await Promise.all([
    removeStored(
      p.image_url,
      'project-images'
    ),

    removeStored(
      p.video_url,
      'project-videos'
    )
  ])

  toast(
    'პროექტი წაიშალა.',
    'success'
  )

  loadAdminProjects()
}

const GEORGIAN_WEEKDAYS = [
  'კვირა',
  'ორშაბათი',
  'სამშაბათი',
  'ოთხშაბათი',
  'ხუთშაბათი',
  'პარასკევი',
  'შაბათი'
]

function meetingDay(
  dateValue
) {
  if (!dateValue) {
    return '—'
  }

  const d =
    new Date(
      `${dateValue}T12:00:00`
    )

  if (
    Number.isNaN(
      d.getTime()
    )
  ) {
    return '—'
  }

  return GEORGIAN_WEEKDAYS[
    d.getDay()
  ]
}

function meetingDateText(
  dateValue
) {
  if (!dateValue) {
    return '—'
  }

  const d =
    new Date(
      `${dateValue}T12:00:00`
    )

  if (
    Number.isNaN(
      d.getTime()
    )
  ) {
    return dateValue
  }

  return new Intl.DateTimeFormat(
    'ka-GE',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }
  ).format(d)
}

function meetingTimeText(
  timeValue
) {
  if (!timeValue) {
    return '—'
  }

  const m =
    String(timeValue)
      .match(
        /^(\d{2}):(\d{2})/
      )

  return m
    ? `${m[1]}:${m[2]}`
    : timeValue
}

async function getMeeting() {
  if (!db) {
    return {
      data: null,
      error:
        new Error(
          'Supabase not configured'
        )
    }
  }

  return await db
    .from('club_meeting')
    .select(
      'id,meeting_date,meeting_time,updated_at'
    )
    .eq(
      'id',
      1
    )
    .maybeSingle()
}

function renderMeetingContent(
  meeting
) {
  const target =
    $('#meeting-content')

  if (!target) {
    return
  }

  if (!meeting) {
    target.innerHTML = `
      <div class="meeting-empty">
        ${icon('calendar-off')}

        <h3>
          თარიღი ჯერ არ არის გამოქვეყნებული
        </h3>

        <p>
          როგორც კი ადმინისტრატორი თარიღსა და დროს გამოაქვეყნებს, ინფორმაცია აქ გამოჩნდება.
        </p>
      </div>
    `
  } else {
    target.innerHTML = `
      <div class="meeting-date-main">
        ${esc(
          meetingDateText(
            meeting.meeting_date
          )
        )}
      </div>

      <div class="meeting-detail-row">
        <div>
          <span>
            დღე
          </span>

          <strong>
            ${esc(
              meetingDay(
                meeting.meeting_date
              )
            )}
          </strong>
        </div>

        <div>
          <span>
            დრო
          </span>

          <strong>
            ${esc(
              meetingTimeText(
                meeting.meeting_time
              )
            )}
          </strong>
        </div>
      </div>
    `
  }

  refreshIcons()
}

async function loadPublicMeeting() {
  const {
    data,
    error
  } =
    await getMeeting()

  if (error) {
    console.error(error)

    const target =
      $('#meeting-content')

    if (target) {
      target.innerHTML = `
        <div class="meeting-empty">
          ${icon('triangle-alert')}

          <h3>
            ინფორმაციის ჩატვირთვა ვერ მოხერხდა
          </h3>

          <p>
            სცადეთ რამდენიმე წამში ხელახლა.
          </p>
        </div>
      `

      refreshIcons()
    }

    return
  }

  renderMeetingContent(
    data
  )
}


let homeMeetingTimer = null

function homeMeetingTarget(meeting) {
  if (!meeting || !meeting.meeting_date) return null
  const time = String(meeting.meeting_time || '00:00').slice(0, 5)
  const d = new Date(`${meeting.meeting_date}T${time}:00`)
  return Number.isNaN(d.getTime()) ? null : d
}

function renderHomeMeeting(meeting) {
  const target = $('#home-meeting-content')
  if (!target) return

  clearInterval(homeMeetingTimer)
  homeMeetingTimer = null

  const when = homeMeetingTarget(meeting)

  if (!meeting || !when) {
    target.innerHTML = `
      <div class="club-meet-empty">
        <strong>თარიღი ჯერ არ არის გამოქვეყნებული</strong>
        როგორც კი ადმინისტრატორი შეხვედრის დროს გამოაქვეყნებს, ინფორმაცია აქ გამოჩნდება.
      </div>
    `
    return
  }

  const monthName = new Intl.DateTimeFormat('ka-GE', { month: 'long' }).format(when)

  target.innerHTML = `
    <div class="cm-grid">
      <div class="cm-date">
        <span class="cm-month">${esc(monthName)}</span>
        <span class="cm-day">${when.getDate()}</span>
        <span class="cm-weekday">${esc(meetingDay(meeting.meeting_date))}</span>
        <span class="cm-year">${when.getFullYear()}</span>
      </div>

      <div class="cm-info">
        <div class="cm-row">
          <div class="cm-time">
            <span class="cm-time-ico">${icon('clock-3')}</span>
            <div>
              <small>დაწყების დრო</small>
              <strong>${esc(meetingTimeText(meeting.meeting_time))}</strong>
            </div>
          </div>

        </div>

        <div id="cm-countdown"></div>
      </div>
    </div>
  `

  refreshIcons()

  const box = $('#cm-countdown')
  const badge = $('#cm-badge')
  const pad = n => String(n).padStart(2, '0')

    const showDone = () => {
    if (badge) {
      badge.textContent = 'შეხვედრა გაიმართა'
      badge.classList.add('done')
    }

    box.innerHTML = `
      <p class="cm-done-note">
        ეს შეხვედრა უკვე გაიმართა. შემდეგი შეხვედრის თარიღი მალე გამოქვეყნდება.
      </p>
    `
  }

  box.innerHTML = `
    <p class="cm-count-label">შეხვედრამდე დარჩა</p>
    <div class="cm-count">
      <div class="cm-unit"><b data-u="d">0</b><small>დღე</small></div>
      <div class="cm-unit"><b data-u="h">00</b><small>საათი</small></div>
      <div class="cm-unit"><b data-u="m">00</b><small>წუთი</small></div>
      <div class="cm-unit"><b data-u="s">00</b><small>წამი</small></div>
    </div>
  `

  const set = (k, v) => {
    const el = box.querySelector(`[data-u="${k}"]`)
    if (el) el.textContent = v
  }

  const tick = () => {
    const diff = when.getTime() - Date.now()

    if (diff <= 0) {
      clearInterval(homeMeetingTimer)
      homeMeetingTimer = null
      showDone()
      return
    }

    const s = Math.floor(diff / 1000)
    set('d', Math.floor(s / 86400))
    set('h', pad(Math.floor((s % 86400) / 3600)))
    set('m', pad(Math.floor((s % 3600) / 60)))
    set('s', pad(s % 60))
  }

  tick()
  if (when.getTime() > Date.now()) {
    homeMeetingTimer = setInterval(tick, 1000)
  }
}

async function loadHomeMeeting() {
  const target = $('#home-meeting-content')
  if (!target) return

  const { data, error } = await getMeeting()

  if (error) {
    console.error(error)
    target.innerHTML = `
      <div class="club-meet-empty">
        <strong>ინფორმაციის ჩატვირთვა ვერ მოხერხდა</strong>
        სცადეთ რამდენიმე წამში ხელახლა.
      </div>
    `
    return
  }

  renderHomeMeeting(data)
}

function openMeetingModal() {
  const modal =
    $('#meeting-modal')

  if (!modal) {
    return
  }

  modal.hidden = false

  modal.setAttribute(
    'aria-hidden',
    'false'
  )

  document.body.classList.add(
    'modal-open'
  )

  loadPublicMeeting()

  setTimeout(
    () => {
      $('#meeting-close')
        ?.focus()
    },
    0
  )
}

function closeMeetingModal() {
  const modal =
    $('#meeting-modal')

  if (!modal) {
    return
  }

  modal.hidden = true

  modal.setAttribute(
    'aria-hidden',
    'true'
  )

  document.body.classList.remove(
    'modal-open'
  )
}

function initMeetingPublic() {
  const button =
    $('#meeting-button')

  if (!button) {
    return
  }

  button.addEventListener(
    'click',
    openMeetingModal
  )

  $('#meeting-close')
    ?.addEventListener(
      'click',
      closeMeetingModal
    )

  document
    .querySelectorAll(
      '[data-meeting-close]'
    )
    .forEach(
      el =>
        el.addEventListener(
          'click',
          closeMeetingModal
        )
    )

  document.addEventListener(
    'keydown',
    e => {
      if (
        e.key === 'Escape' &&
        $('#meeting-modal') &&
        !$('#meeting-modal')
          .hidden
      ) {
        closeMeetingModal()
      }
    }
  )
}

async function loadAdminMeeting() {
  const status =
    $('#meeting-admin-status')

  if (!status) {
    return
  }

  const {
    data,
    error
  } =
    await getMeeting()

  if (error) {
    status.textContent =
      'ჩატვირთვა ვერ მოხერხდა'

    console.error(error)

    return
  }

  if (data) {
    $('#meeting-date')
      .value =
      data.meeting_date ||
      ''

    $('#meeting-time')
      .value =
      String(
        data.meeting_time ||
        ''
      ).slice(
        0,
        5
      )

    $('#meeting-day-preview')
      .textContent =
      meetingDay(
        data.meeting_date
      )

    status.textContent =
      'გამოქვეყნებულია'

    status.className =
      'meeting-admin-status published'
  } else {
    status.textContent =
      'არ არის გამოქვეყნებული'

    status.className =
      'meeting-admin-status'

    $('#meeting-day-preview')
      .textContent =
      '—'
  }
}

function bindMeetingForm() {
  const form =
    $('#meeting-form')

  if (!form) {
    return
  }

  $('#meeting-date')
    ?.addEventListener(
      'input',
      e => {
        $('#meeting-day-preview')
          .textContent =
          meetingDay(
            e.target.value
          )
      }
    )

  form.addEventListener(
    'submit',
    saveMeeting
  )

  $('#clear-meeting')
    ?.addEventListener(
      'click',
      clearMeeting
    )
}

async function saveMeeting( event ) {
  event.preventDefault()
  if (!db) { return }
  const button = $('#save-meeting')
  const errorTarget = $('#meeting-form-error')
  const date = $('#meeting-date') .value
  const time = $('#meeting-time') .value
  errorTarget.textContent = ''
  if ( !date || !time ) {
    errorTarget.textContent = 'აირჩიეთ თარიღი და დრო.'
    return
  }
  setBusy( button, true, 'ქვეყნდება...' )
  try {
    const { data: { user } } = await db.auth.getUser()
    if (!user) {
      throw new Error( 'not-authenticated' )
    }
    const { error } = await db
      .from('club_meeting')
      .upsert(
        { id: 1, meeting_date: date, meeting_time: time, updated_by: user.id },
        { onConflict: 'id' }
      )
    if (error) {
      throw error
    }
    toast( 'კლუბის შეკრება გამოქვეყნდა.', 'success' )
    

    await loadAdminMeeting()
  } catch (error) {
    errorTarget.textContent = neutralError( error, 'შეკრების გამოქვეყნება ვერ მოხერხდა.' )
  } finally {
    setBusy( button, false )
  }
}
async function clearMeeting() {
  if (!db) {
    return
  }

  if (
    !confirm(
      'ნამდვილად გსურთ გამოქვეყნებული შეკრების წაშლა?'
    )
  ) {
    return
  }

  const { error } =
    await db
      .from('club_meeting')
      .delete()
      .eq(
        'id',
        1
      )

  if (error) {
    return toast(
      'შეკრების წაშლა ვერ მოხერხდა.'
    )
  }

  // ✨ აქ ვამატებთ მესიჯის გაგზავნას ბაზაში (ან ჩატში), რომ შეკრება გაუქმდა
  await db.from('messages').insert({
    message: '⚠️ კლუბის შეკრება გაუქმდა ადმინისტრატორის მიერ.',
    sender: 'სისტემა' // ან შენი არჩევნით
  })

  $('#meeting-date')
    .value = ''

  $('#meeting-time')
    .value = ''

  $('#meeting-day-preview')
    .textContent =
    '—'

  $('#meeting-admin-status')
    .textContent =
    'არ არის გამოქვეყნებული'

  $('#meeting-admin-status')
    .className =
    'meeting-admin-status'

  toast(
    'შეკრება გაუქმდა.',
    'success'
  )
}
async function initPasswordReset() {
  const form =
    $('#reset-password-form')

  if (!form) {
    return
  }

  if (!db) {
    $('#reset-error')
      .textContent =
      'Supabase ჯერ არ არის კონფიგურირებული.'

    form
      .querySelector(
        'button'
      )
      .disabled = true

    return
  }

  form.addEventListener(
    'submit',
    async event => {
      event.preventDefault()

      const error =
        $('#reset-error')

      const password =
        $('#new-password')
          .value

      const confirmPassword =
        $('#confirm-password')
          .value

      const button =
        form.querySelector(
          'button'
        )

      error.textContent =
        ''

      if (
        password !==
        confirmPassword
      ) {
        error.textContent =
          'პაროლები ერთმანეთს არ ემთხვევა.'

        return
      }

      if (
        password.length < 10
      ) {
        error.textContent =
          'პაროლი მინიმუმ 10 სიმბოლო უნდა იყოს.'

        return
      }

      const {
        data: { session }
      } =
        await db.auth.getSession()

      if (!session) {
        error.textContent =
          'აღდგენის ბმული არასწორია ან ვადა გაუვიდა. მოითხოვეთ ახალი ბმული.'

        return
      }

      setBusy(
        button,
        true,
        'ინახება...'
      )

      const {
        error: updateError
      } =
        await db.auth.updateUser({
          password
        })

      if (updateError) {
        error.textContent =
          'პაროლის შეცვლა ვერ მოხერხდა. მოითხოვეთ ახალი ბმული.'
      } else {
        toast(
          'პაროლი წარმატებით შეიცვალა.',
          'success'
        )

        setTimeout(
          () => {
            location.href =
              'admin.html'
          },
          900
        )
      }

      setBusy(
        button,
        false
      )
    }
  )
}

const MARIA_USER_ID = 'f5b9922a-d764-4ad7-b2e0-b73dbe98dc8b'

let attendanceMembers = []
let attendanceRecords = []

async function isAttendanceManager(user) {
  return !!user && user.id === MARIA_USER_ID
}

async function getAttendanceMembers() {
  if (!db) {
    return []
  }

  const { data, error } = await db
    .from('club_members')
    .select('id,full_name,sort_order,active')
    .eq('active', true)
    .order('sort_order', { ascending: true })

  if (error) {
    throw error
  }

  return data || []
}

async function getAttendanceRecords() {
  if (!db) {
    return []
  }

  const { data, error } = await db
    .from('club_attendance')
    .select(`
      id,
      meeting_date,
      recorded_by,
      counted,
      created_at,
      updated_at,
      club_attendance_members (
        member_id,
        club_members (
          id,
          full_name,
          sort_order
        )
      )
    `)
    .order('meeting_date', { ascending: false })

  if (error) {
    throw error
  }

  return data || []
}

function attendanceDateText(value) {
  if (!value) {
    return '—'
  }

  const date = new Date(`${value}T12:00:00`)

  if (Number.isNaN(date.getTime())) {
    return value
  }

  return new Intl.DateTimeFormat(
    'ka-GE',
    {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }
  ).format(date)
}

async function saveAttendanceRecord(date, memberIds, counted) {
  if (!db) {
    throw new Error('Supabase არ არის კონფიგურირებული.')
  }

  const { data: { user } } = await db.auth.getUser()

  if (!user) {
    throw new Error('ანგარიშში შესვლა აუცილებელია.')
  }

  const manager = await isAttendanceManager(user)

  if (!manager) {
    throw new Error('დასწრების აღრიცხვაზე წვდომა არ გაქვთ.')
  }

  let { data: record, error } = await db
    .from('club_attendance')
    .select('id')
    .eq('meeting_date', date)
    .maybeSingle()

  if (error) {
    throw error
  }

  if (record) {
    const { error: updateError } = await db
      .from('club_attendance')
      .update({
        recorded_by: user.id,
        counted,
        updated_at: new Date().toISOString()
      })
      .eq('id', record.id)

    if (updateError) {
      throw updateError
    }
  } else {
    const { data: created, error: insertError } = await db
      .from('club_attendance')
      .insert({
        meeting_date: date,
        recorded_by: user.id,
        counted
      })
      .select('id')
      .single()

    if (insertError) {
      throw insertError
    }

    record = created
  }

  const { error: deleteError } = await db
    .from('club_attendance_members')
    .delete()
    .eq('attendance_id', record.id)

  if (deleteError) {
    throw deleteError
  }

  if (memberIds.length) {
    const rows = memberIds.map(
      member_id => ({
        attendance_id: record.id,
        member_id
      })
    )

    const { error: insertMembersError } = await db
      .from('club_attendance_members')
      .insert(rows)

    if (insertMembersError) {
      throw insertMembersError
    }
  }

  return record.id
}

function closeAttendancePanel() {
  const panel = $('#attendance-panel')

  if (!panel) {
    document.body.style.overflow = ''
    document.body.classList.remove('modal-open')

    document.removeEventListener(
      'keydown',
      attendanceEscapeHandler
    )

    return
  }

  panel.remove()

  document.body.style.overflow = ''
  document.body.classList.remove('modal-open')

  document.removeEventListener(
    'keydown',
    attendanceEscapeHandler
  )
}

function renderAttendancePanel(records) {
  const panel = $('#attendance-panel')

  if (!panel) {
    return
  }

  const currentDate =
    $('#attendance-date')?.value || ''

  const selectedRecord =
    records.find(
      record =>
        record.meeting_date === currentDate
    )

  const selectedIds =
    selectedRecord
      ? selectedRecord
        .club_attendance_members
        .map(
          item => item.member_id
        )
      : []

  const countedInput =
    $('#attendance-counted')

  if (countedInput) {
    countedInput.checked =
      selectedRecord?.counted === true
  }

  const memberList =
    $('#attendance-member-select')

  if (!memberList) {
    return
  }

  memberList.innerHTML =
    attendanceMembers
      .map(
        member => `
          <label class="attendance-member-option">
            <input
              type="checkbox"
              value="${esc(member.id)}"
              ${
                selectedIds.includes(
                  member.id
                )
                  ? 'checked'
                  : ''
              }
            >

            <span>
              ${esc(member.full_name)}
            </span>
          </label>
        `
      )
      .join('')

  const history =
    $('#attendance-personal-history')

  if (history) {
    const countedRecords =
      records.filter(
        record =>
          record.counted === true
      )

    history.innerHTML =
      countedRecords.length
        ? countedRecords
          .map(
            record => {
              const names =
                record
                  .club_attendance_members
                  .map(
                    item =>
                      item
                        .club_members
                        ?.full_name
                  )
                  .filter(Boolean)

              return `
                <button
                  type="button"
                  class="attendance-history-item"
                  data-attendance-date="${esc(
                    record.meeting_date
                  )}"
                >
                  <span>
                    ${esc(
                      attendanceDateText(
                        record.meeting_date
                      )
                    )}
                  </span>

                  <strong>
                    ${names.length} წევრი
                  </strong>
                </button>
              `
            }
          )
          .join('')
        : `
          <div class="empty-state compact-empty">
            ${icon('calendar-x')}

            <h3>
              შეკრებების ისტორია ცარიელია
            </h3>

            <p>
              ჩათვლილი შეხვედრები აქ გამოჩნდება.
            </p>
          </div>
        `

    history
      .querySelectorAll(
        '[data-attendance-date]'
      )
      .forEach(
        button => {
          button.addEventListener(
            'click',
            () => {
              const date =
                button.dataset
                  .attendanceDate

              const input =
                $('#attendance-date')

              if (input) {
                input.value = date
              }

              renderAttendancePanel(
                attendanceRecords
              )

              updateAttendanceSelectedCount()
            }
          )
        }
      )
  }

  refreshIcons()
}

async function openAttendancePanel() {
  const user = await getCurrentUser()

  if (!user) {
    toast('დასწრების აღრიცხვისთვის ანგარიშში შესვლა აუცილებელია.')
    return
  }

  const manager = await isAttendanceManager(user)

  if (!manager) {
    toast('დასწრების აღრიცხვაზე წვდომა არ გაქვთ.')
    return
  }

  closeAttendancePanel()
  const panel = document.createElement('div')
  panel.id = 'attendance-panel'
  panel.className = 'attendance-overlay'
  panel.hidden = false
  panel.style.position = 'fixed'
  panel.style.inset = '0'
  panel.style.zIndex = '999999'
  panel.style.display = 'flex'
  panel.style.alignItems = 'center'
  panel.style.justifyContent = 'center'
  panel.style.overflowY = 'auto'
  panel.style.padding = '20px'
  panel.style.background = 'rgba(0, 0, 0, 0.7)'
  panel.style.boxSizing = 'border-box'
  panel.innerHTML = `
    <div class="attendance-panel-backdrop" data-attendance-close style="
        position:absolute;
        inset:0;
        width:100%;
        height:100%;
    "></div>
    <section class="attendance-panel-content" role="dialog" aria-modal="true" aria-labelledby="attendance-panel-title" style="
        position:relative;
        z-index:2;
        width:min(900px,100%);
        max-height:90vh;
        overflow-y:auto;
        box-sizing:border-box;
    ">
      <div class="attendance-panel-header">
        <div>
          <p class="eyebrow">CLUB ATTENDANCE</p>
          <h2 id="attendance-panel-title">დასწრების აღრიცხვა</h2>
          <p>მონიშნე იმ შეხვედრაზე დამსწრე კლუბის წევრები.</p>
        </div>
        <button type="button" class="icon-button" id="attendance-close" aria-label="დახურვა">
          ${icon('x')}
        </button>
      </div>
      <div class="attendance-panel-body">
        <div class="attendance-date-box">
          <label>შეხვედრის თარიღი <input id="attendance-date" type="date"></label>
          <span id="attendance-record-status" class="attendance-record-status"></span>
        </div>
        <div class="attendance-select-box">
          <div class="attendance-subheading">
            <div>
              <h3>დამსწრე წევრები</h3>
              <p>მონიშნე ყველა, ვინც შეხვედრას დაესწრო.</p>
            </div>
            <span id="attendance-selected-count">0</span>
          </div>
          <div id="attendance-member-select" class="attendance-member-select"></div>
        </div>
        <p id="attendance-form-error" class="form-message" role="alert" aria-live="polite"></p>
        <div class="attendance-actions">
          <label class="attendance-count-toggle">
            <input type="checkbox" id="attendance-counted">
            <span class="attendance-count-toggle-box">${icon('check')}</span>
            <span>ჩათვლა</span>
          </label>
          <button type="button" class="button primary" id="save-attendance">
            ${icon('save')} დასწრების შენახვა
          </button>
          <button type="button" class="button ghost" id="attendance-cancel">გაუქმება</button>
        </div>
        <div class="attendance-history-box">
          <div class="attendance-subheading">
            <div>
              <h3>შეკრებების ისტორია</h3>
              <p>აქ გამოჩნდება მხოლოდ ჩათვლილი შეხვედრები.</p>
            </div>
          </div>
          <div id="attendance-personal-history" class="attendance-personal-history"></div>
        </div>
      </div>
    </section>
  `
  document.body.appendChild(panel)
  document.body.style.overflow = 'hidden'

  try {
    attendanceMembers = await getAttendanceMembers()
    attendanceRecords = await getAttendanceRecords()
    const dateInput = $('#attendance-date')
    if (dateInput) {
      const latest = attendanceRecords[0]
      dateInput.value =
        latest?.meeting_date || new Date().toISOString().slice(0, 10)
    }

    renderAttendancePanel(attendanceRecords)
    updateAttendanceSelectedCount()

    $('#attendance-close')?.addEventListener('click', closeAttendancePanel)
    $('#attendance-cancel')?.addEventListener('click', closeAttendancePanel)
    panel
      .querySelector('[data-attendance-close]')
      ?.addEventListener('click', closeAttendancePanel)

    $('#attendance-date')?.addEventListener('change', () => {
      renderAttendancePanel(attendanceRecords)
      updateAttendanceSelectedCount()
    
    })

    $('#attendance-member-select')?.addEventListener(
      'change',
      updateAttendanceSelectedCount
    )
    $('#save-attendance')?.addEventListener('click', saveAttendanceFromPanel)
    document.addEventListener('keydown', attendanceEscapeHandler)
    refreshIcons()
  } catch (error) {
    console.error('Attendance panel error:', error)
    const errorTarget = $('#attendance-form-error')
    if (errorTarget) {
      errorTarget.textContent =
        error?.message || 'დასწრების მონაცემების ჩატვირთვა ვერ მოხერხდა.'
    }
  }
}

// გლობალურად გახსნა - ფუნქციის გარეთ!
window.openAttendancePanel = openAttendancePanel;
function attendanceEscapeHandler(event) {
  if (
    event.key === 'Escape' &&
    $('#attendance-panel')
  ) {
    closeAttendancePanel()
  }
}

function updateAttendanceSelectedCount() {
  const checked =
    document.querySelectorAll(
      '#attendance-member-select input[type="checkbox"]:checked'
    )

  const counter =
    $('#attendance-selected-count')

  if (counter) {
    counter.textContent =
      String(checked.length)
  }
}

async function saveAttendanceFromPanel() {
  const date =
    $('#attendance-date')
      ?.value

  const errorTarget =
    $('#attendance-form-error')

  const button =
    $('#save-attendance')

  if (errorTarget) {
    errorTarget.textContent = ''
  }

  if (!date) {
    if (errorTarget) {
      errorTarget.textContent =
        'აირჩიე შეხვედრის თარიღი.'
    }

    return
  }

  const selected =
    Array.from(
      document.querySelectorAll(
        '#attendance-member-select input[type="checkbox"]:checked'
      )
    ).map(
      input => input.value
    )

  const counted =
    $('#attendance-counted')
      ?.checked === true

  setBusy(
    button,
    true,
    'ინახება...'
  )

  try {
    await saveAttendanceRecord(
      date,
      selected,
      counted
    )

    attendanceRecords =
      await getAttendanceRecords()

    renderAttendancePanel(
      attendanceRecords
    )

    updateAttendanceSelectedCount()

    toast(
      counted
        ? 'შეხვედრა ჩათვლილია და დასწრება შენახულია.'
        : 'დასწრება შენახულია.'
      ,
      'success'
    )
  } catch (error) {
    console.error(
      'Attendance save error:',
      error
    )

    if (errorTarget) {
      errorTarget.textContent =
        error?.message ||
        'დასწრების შენახვა ვერ მოხერხდა.'
    }
  } finally {
    setBusy(
      button,
      false
    )
  }
}

async function loadAdminAttendance() {
  const status =
    $('#attendance-admin-status')

  const memberList =
    $('#attendance-member-list')

  const historyList =
    $('#attendance-history-list')

  const totalMeetings =
    $('#attendance-total-meetings')

  const totalMembers =
    $('#attendance-total-members')

  if (
    !status &&
    !memberList &&
    !historyList
  ) {
    return
  }

  if (!db) {
    if (status) {
      status.textContent =
        'Supabase არ არის კონფიგურირებული'
    }

    return
  }

  try {
    const [members, records] =
      await Promise.all([
        getAttendanceMembers(),
        getAttendanceRecords()
      ])

    attendanceMembers =
      members

    attendanceRecords =
      records

    const countedRecords =
      records.filter(
        record =>
          record.counted === true
      )

    if (status) {
      status.textContent =
        'განახლებულია'
    }

    if (totalMeetings) {
      totalMeetings.textContent =
        String(
          countedRecords.length
        )
    }

    if (totalMembers) {
      totalMembers.textContent =
        String(
          members.length
        )
    }

    const counts =
      new Map()

    members.forEach(
      member => {
        counts.set(
          member.id,
          0
        )
      }
    )

    countedRecords.forEach(
      record => {
        record
          .club_attendance_members
          .forEach(
            item => {
              counts.set(
                item.member_id,
                (
                  counts.get(
                    item.member_id
                  ) || 0
                ) + 1
              )
            }
          )
      }
    )

 if (memberList) {
      let maxCount = 0
      members.forEach(member => {
        const count = counts.get(member.id) || 0
        if (count > maxCount) maxCount = count
      })

      memberList.innerHTML = members.length ? members
        .map(
          member => {
            const count = counts.get( member.id ) || 0
            const percent = countedRecords.length ? Math.round( count / countedRecords.length * 100 ) : 0
            const isTop = count > 0 && count === maxCount

            return `
              <div class="attendance-admin-member ${isTop ? 'top-attendance-card' : ''}">
                ${isTop ? '<div class="top-rank-badge">1</div>' : ''}
                <div>
                  <div class="member-name-row">
                    <strong class="${isTop ? 'top-name' : ''}">${esc( member.full_name )}</strong>
                    ${isTop ? '<span class="top-badge">საუკეთესო მაჩვენებელი</span>' : ''}
                  </div>
                  <span> ${count} შეხვედრა </span>
                </div>
                <div class="attendance-admin-member-value">
                  <strong class="${isTop ? 'top-percent' : ''}"> ${percent}% </strong>
                  <small> დასწრება </small>
                </div>
              </div>
            `
          }
        )
        .join('')
      : ` <div class="empty-state compact-empty"> ${icon('users-round')} <h3> წევრები ვერ მოიძებნა </h3> <p> კლუბის წევრების სია ცარიელია. </p> </div> `
    }

    if (historyList) {
      historyList.innerHTML =
        countedRecords.length
          ? countedRecords
            .map(
              record => {
                const names =
                  record
                    .club_attendance_members
                    .map(
                      item =>
                        item
                          .club_members
                          ?.full_name
                    )
                    .filter(Boolean)

                return `
                  <article class="attendance-admin-record">

                    <div class="attendance-admin-record-header">

                      <div>
                        <span>
                          შეხვედრა
                        </span>

                        <strong>
                          ${esc(
                            attendanceDateText(
                              record.meeting_date
                            )
                          )}
                        </strong>
                      </div>

                      <span class="attendance-admin-badge">
                        ${names.length} დამსწრე
                      </span>

                    </div>

                    <div class="attendance-admin-names">

                      ${
                        names.length
                          ? names
                            .map(
                              name => `
                                <span>
                                  ${icon('check')}
                                  ${esc(name)}
                                </span>
                              `
                            )
                            .join('')
                          : `
                            <span class="attendance-no-members">
                              არავინ იყო მონიშნული
                            </span>
                          `
                      }

                    </div>

                  </article>
                `
              }
            )
            .join('')
          : `
            <div class="empty-state compact-empty">
              ${icon('calendar-x')}

              <h3>
                დასწრების ისტორია ცარიელია
              </h3>

              <p>
                ჩათვლილი შეხვედრები აქ გამოჩნდება.
              </p>

            </div>
          `
    }

    refreshIcons()
  } catch (error) {
    console.error(
      'Admin attendance error:',
      error
    )

    if (status) {
      status.textContent =
        'ჩატვირთვა ვერ მოხერხდა'
    }

    if (memberList) {
      memberList.innerHTML = `
        <div class="empty-state compact-empty">

          ${icon('triangle-alert')}

          <h3>
            დასწრების მონაცემები ვერ ჩაიტვირთა
          </h3>

          <p>
            ${esc(
              error?.message ||
              'სცადეთ ხელახლა.'
            )}
          </p>

        </div>
      `
    }

    refreshIcons()
  }
}

let authUIUpdating = false
let authUIQueued = false
let authUIListenerStarted = false

function findLoginElement() {
  const elements =
    Array.from(
      document.querySelectorAll(
        'a[href], button'
      )
    )

  return (
    elements.find(
      element => {
        if (
          element.closest(
            '.account-menu'
          )
        ) {
          return false
        }

        const href =
          element.getAttribute(
            'href'
          ) || ''

        const text =
          element.textContent
            .trim()
            .toLowerCase()

        return (
          href ===
            'admin.html' ||
          href.endsWith(
            '/admin.html'
          ) ||
          text ===
            'log in' ||
          text ===
            'login' ||
          text ===
            'ადმინისტრატორი'
        )
      }
    ) || null
  )
}

function closeAllAccountMenus(
  except = null
) {
  document
    .querySelectorAll(
      '.account-menu'
    )
    .forEach(
      menu => {
        if (
          menu !== except
        ) {
          menu.remove()
        }
      }
    )
}

function createAccountMenu(
  user
) {
  const name =
    getUserDisplayName(
      user
    )

  const isMaria =
    user?.id ===
    MARIA_USER_ID

  const wrapper =
    document.createElement(
      'div'
    )

  wrapper.className =
    'account-menu'

  wrapper.innerHTML = `
    <button
      type="button"
      class="account-button"
      aria-expanded="false"
    >
      ${icon('user-round')}

      <span class="account-name">
        ${esc(name)}
      </span>

      ${icon('chevron-down')}
    </button>

    <div
      class="account-dropdown"
      hidden
    >
      <div class="account-dropdown-name">
        ${icon('user-round')}

        <span>
          ${esc(name)}
        </span>
      </div>

      ${
        isMaria
          ? `
            <button
              type="button"
              class="account-attendance"
            >
              ${icon('clipboard-check')}
              დასწრების აღრიცხვა
            </button>
          `
          : ''
      }

      <button
        type="button"
        class="account-logout"
      >
        ${icon('log-out')}
        გამოსვლა
      </button>
    </div>
  `

  const button =
    wrapper.querySelector(
      '.account-button'
    )

  const dropdown =
    wrapper.querySelector(
      '.account-dropdown'
    )

  const attendanceButton =
    wrapper.querySelector(
      '.account-attendance'
    )

  const logoutButton =
    wrapper.querySelector(
      '.account-logout'
    )

  button?.addEventListener(
    'click',
    event => {
      event.stopPropagation()

      const shouldOpen =
        dropdown.hidden

      document
        .querySelectorAll(
          '.account-dropdown'
        )
        .forEach(
          item => {
            item.hidden = true
          }
        )

      document
        .querySelectorAll(
          '.account-button'
        )
        .forEach(
          item => {
            item.setAttribute(
              'aria-expanded',
              'false'
            )
          }
        )

      dropdown.hidden =
        !shouldOpen

      button.setAttribute(
        'aria-expanded',
        String(
          shouldOpen
        )
      )
    }
  )

  attendanceButton?.addEventListener(
    'click',
    async event => {
      event.stopPropagation()

      dropdown.hidden = true

      button.setAttribute(
        'aria-expanded',
        'false'
      )

      await openAttendancePanel()
    }
  )

  logoutButton?.addEventListener(
    'click',
    async event => {
      event.stopPropagation()

      logoutButton.disabled =
        true

      logoutButton.innerHTML = `
        ${icon('loader-circle')}
        გამოდის...
      `

      refreshIcons()

      await logout()
    }
  )

  return wrapper
}

async function updateAuthUI() {
  if (!db) {
    return
  }

  if (authUIUpdating) {
    authUIQueued = true
    return
  }

  authUIUpdating = true

  try {
    const user =
      await getCurrentUser()

    const existingMenus =
      Array.from(
        document.querySelectorAll(
          '.account-menu'
        )
      )

    const loginElement =
      findLoginElement()

    if (!user) {
      existingMenus
        .forEach(
          menu =>
            menu.remove()
        )

      if (loginElement) {
        loginElement.hidden =
          false
      }

      return
    }

    const admin =
      await isAdmin(user)

    if (admin) {
      existingMenus
        .forEach(
          menu =>
            menu.remove()
        )

      if (loginElement) {
        loginElement.hidden =
          false
      }

      return
    }

    if (!loginElement) {
      if (
        existingMenus.length >
        1
      ) {
        existingMenus
          .slice(1)
          .forEach(
            menu =>
              menu.remove()
          )
      }

      return
    }

    const currentMenu =
      existingMenus[0]

    if (currentMenu) {
      existingMenus
        .slice(1)
        .forEach(
          menu =>
            menu.remove()
        )

      loginElement.hidden =
        true

      return
    }

    closeAllAccountMenus()

    const menu =
      createAccountMenu(
        user
      )

    loginElement.hidden =
      true

    loginElement.parentElement
      ?.appendChild(
        menu
      )

    refreshIcons()
  } finally {
    authUIUpdating =
      false

    if (authUIQueued) {
      authUIQueued =
        false

      setTimeout(
        () =>
          updateAuthUI(),
        0
      )
    }
  }
}

function queueAuthUIUpdate() {
  if (authUIQueued) {
    return
  }

  authUIQueued = true

  setTimeout(
    async () => {
      authUIQueued =
        false

      await updateAuthUI()
    },
    0
  )
}

async function initAuthUI() {
  if (!db) {
    return
  }

  await updateAuthUI()

  if (
    authUIListenerStarted
  ) {
    return
  }

  authUIListenerStarted =
    true

  db.auth.onAuthStateChange(
    (
      _event,
      session
    ) => {
      if (session?.user) {
        detectAIAdmin()
      } else {
        aiAdminGreeting = ''
      }

      queueAuthUIUpdate()
    }
  )
}

initChrome()

if (
  page === 'home'
) {
  initMeetingPublic()
  loadHomeMeeting()
  initAIChat()
}

if (
  page === 'projects'
) {
  initProjects()
}

if (
  page === 'detail'
) {
  initDetail()
}

if (
  page === 'admin'
) {
  initAdmin()
}

if (
  page === 'reset'
) {
  initPasswordReset()
}


initAuthUI()

document.addEventListener('DOMContentLoaded', () => {
    const meetingBtn = document.getElementById('meeting-button')

    if (meetingBtn) {
        meetingBtn.addEventListener('click', () => {
            openMeetingModal()
        })
    }
})

// ერთიანი ფუნქცია შეხვედრის შენახვისა და ფუშ-შეტყობინების გასაგზავნად
async function saveMeetingAndNotify(meetingTitle, meetingDesc) {
  try {
    // 1. ვინახავთ შეხვედრას (თუ გაქვს ძველი ლოგიკა, აქ შეგიძლია ჩასვა)
    console.log("შეხვედრა ინახება:", meetingTitle);

    // 2. ვგზავნით OneSignal ფუშ-შეტყობინებას პროქსის გავლით (CORS-ის ასავლელად)
    const response = await fetch("https://api.allorigins.win/raw?url=" + encodeURIComponent("https://onesignal.com/api/v1/notifications"), {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Authorization": "Basic os_v2_app_d4psobll6rhhpg3ec66v3ae6yqagkpebweheqwnabdw4hmhlrijhncsfbiboyqyzefj5p2itv4zaujrlxccbpsaan7cegyawzjesvva"
      },
      body: JSON.stringify({
        app_id: "შენი_onesignal_app_id", // აქ ჩაწერე შენი OneSignal აპის აიდი
        included_segments: ["All"],
        contents: { en: `ახალი შეხვედრა: ${meetingTitle}` },
        headings: { en: "Arduino Hub" }
      })
    });

    const data = await response.json();
    console.log("შეტყობინება გაიგზავნა:", data);
  } catch (error) {
    console.error("შეცდომა შეტყობინების გაგზავნისას:", error);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  setTimeout(() => {
    const memberCards = [...document.querySelectorAll('.attendance-admin-member')]
    if (!memberCards.length) return

    let maxMeetings = 0
    const memberData = []

    memberCards.forEach(card => {
      const textSpan = card.querySelector('div > span')

      if (textSpan) {
        const match = textSpan.textContent.match(/\d+/)
        const count = match ? parseInt(match[0], 10) : 0

        memberData.push({ card, count })

        if (count > maxMeetings) {
          maxMeetings = count
        }
      }
    })

    memberData.forEach(item => {
      if (item.count === maxMeetings && maxMeetings > 0) {
        item.card.classList.add('top-attendance-member')
      }
    })
  }, 500)
})

function enhanceTopAttendance() {
  const memberCards = [...document.querySelectorAll('.attendance-admin-member')]

  if (!memberCards.length) return

  const memberData = []

  memberCards.forEach(card => {
    const countSpan = card.querySelector('div > span')
    const match = countSpan?.textContent.match(/\d+/)
    const count = match ? parseInt(match[0], 10) : 0

    memberData.push({ card, count })
  })

  const sortedCards = [...memberData].sort((a, b) => b.count - a.count)
  const parent = memberCards[0]?.parentElement

  memberData.forEach(({ card }) => {
    card.classList.remove(
      'top-attendance-card',
      'second-attendance-card',
      'third-attendance-card'
    )

    card.querySelectorAll('.trophy-icon, .second-place-icon, .third-place-icon').forEach(icon => icon.remove())
  })

  const maxMeetings = sortedCards[0]?.count || 0

  if (maxMeetings > 0) {
    const firstPlace = sortedCards[0]
    firstPlace.card.classList.add('top-attendance-card')

    firstPlace.card.querySelector('div')?.insertAdjacentHTML(
      'afterbegin',
      `<div class="trophy-icon" title="პირველი ადგილი">
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/>
          <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/>
          <path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/>
        </svg>
      </div>`
    )

    if (sortedCards[1] && sortedCards[1].count > 0) {
      sortedCards[1].card.classList.add('second-attendance-card')
      sortedCards[1].card.querySelector('div')?.insertAdjacentHTML(
        'afterbegin',
        `<div class="second-place-icon" title="მეორე ადგილი">🥈</div>`
      )
    }

    if (sortedCards[2] && sortedCards[2].count > 0) {
      sortedCards[2].card.classList.add('third-attendance-card')
      sortedCards[2].card.querySelector('div')?.insertAdjacentHTML(
        'afterbegin',
        `<div class="third-place-icon" title="მესამე ადგილი">🥉</div>`
      )
    }
  }

  if (parent) {
    sortedCards.forEach(item => parent.appendChild(item.card))
  }
}
function closePublicAttendanceModal() {
  const modal = document.getElementById('public-attendance-modal')

  if (modal) {
    modal.remove()
  }

  document.body.style.overflow = ''
}

window.closePublicAttendanceModal = closePublicAttendanceModal

async function openPublicAttendanceModal() {
  closePublicAttendanceModal()
  document.body.style.overflow = 'hidden'

  const modal = document.createElement('div')
  modal.id = 'public-attendance-modal'

  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 999999; display: flex;
    align-items: center; justify-content: center; background: var(--att-overlay, rgba(0, 0, 0, 0.62));
    backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); padding: 20px; box-sizing: border-box;
  `

  modal.innerHTML = `
    <style>
    #public-attendance-modal {
      --att-font: var(--h-mono, "JetBrains Mono", "FiraGO", ui-monospace, Consolas, monospace);
      --att-accent: var(--h-green, #22d395);
      --att-accent-soft: var(--h-green-soft, #89f4c9);
      --att-accent-glow: rgba(34, 211, 149, 0.45);
      --att-text: #e9fff6;
      --att-muted: #7fb8a3;
      --att-overlay: rgba(0, 0, 0, 0.62);
      --att-panel-bg: linear-gradient(160deg, #06150f, #030d09);
      --att-panel-border: rgba(34, 211, 149, 0.4);
      --att-panel-shadow: 0 0 0 1px rgba(34, 211, 149, 0.08), 0 0 44px rgba(34, 211, 149, 0.16), 0 24px 60px rgba(0, 0, 0, 0.6);
      --att-card-bg: rgba(34, 211, 149, 0.05);
      --att-card-border: rgba(34, 211, 149, 0.26);
      --att-card-hover: rgba(34, 211, 149, 0.7);
      --att-bar: linear-gradient(90deg, #0f8f5f, #22d395);
      --att-bar-track: rgba(34, 211, 149, 0.12);
      --att-radius: 10px;
      --att-prefix: "> ";
      --att-cursor: "_";
      --att-scan: repeating-linear-gradient(0deg, rgba(255, 255, 255, 0.025) 0 1px, transparent 1px 3px);
    }

    #public-attendance-modal-content {
      position: relative;
      z-index: 2;
      width: min(900px, 100%);
      max-height: 85vh;
      overflow-x: hidden;
      overflow-y: auto;
      padding: 24px;
      box-sizing: border-box;
      isolation: isolate;
      color: var(--att-text);
      font-family: var(--att-font);
      background: var(--att-panel-bg);
      border: 1px solid var(--att-panel-border);
      border-radius: calc(var(--att-radius) + 4px);
      box-shadow: var(--att-panel-shadow);
    }

    #public-attendance-modal-content::before {
      content: "";
      position: absolute;
      inset: 0;
      z-index: 0;
      pointer-events: none;
      background: var(--att-scan);
    }

    #public-attendance-modal-content > * {
      position: relative;
      z-index: 1;
    }

    #public-attendance-modal .att-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 20px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--att-card-border);
    }

    #public-attendance-modal .att-title {
      margin: 0;
      font-family: var(--att-font);
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.5px;
      color: var(--att-accent-soft);
      text-shadow: 0 0 14px var(--att-accent-glow);
    }

    #public-attendance-modal .att-title::before {
      content: var(--att-prefix);
      color: var(--att-accent);
    }

    #public-attendance-modal .att-title::after {
      content: var(--att-cursor);
      color: var(--att-accent);
      animation: attBlink 1s steps(2, jump-none) infinite;
    }

    #public-attendance-modal #public-attendance-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: 100%;
      min-width: 0;
    }

    #public-attendance-modal .att-note {
      margin: 0;
      padding: 18px 0;
      text-align: center;
      color: var(--att-muted);
    }

    #public-attendance-modal .att-note.att-error {
      color: #ff7180;
    }

    #public-attendance-modal .attendance-admin-member {
      position: relative;
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
      padding: 14px 16px;
      border-radius: var(--att-radius);
      overflow: visible;
      isolation: isolate;
      z-index: 0;
      background: var(--att-card-bg);
      border: 1px solid var(--att-card-border);
      box-shadow: inset 3px 0 0 var(--att-accent);
      transition: transform 0.25s ease, box-shadow 0.25s ease, border-color 0.25s ease;
    }

    #public-attendance-modal .attendance-admin-member:hover {
      transform: translateY(-2px);
      z-index: 2;
      border-color: var(--att-card-hover);
      box-shadow: inset 3px 0 0 var(--att-accent), 0 0 20px var(--att-accent-glow);
    }

    #public-attendance-modal .attendance-admin-member::before,
    #public-attendance-modal .attendance-admin-member::after {
      pointer-events: none;
    }

    #public-attendance-modal .att-info {
      flex: 1;
      min-width: 0;
    }

    #public-attendance-modal .member-name-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }

    #public-attendance-modal .member-name-row strong {
      color: var(--att-text);
      font-size: 15px;
      font-weight: 700;
      overflow-wrap: anywhere;
    }

    #public-attendance-modal .att-info > span {
      display: block;
      margin-top: 2px;
      font-size: 12px;
      color: var(--att-muted);
    }

    #public-attendance-modal .att-bar {
      height: 5px;
      margin-top: 9px;
      border-radius: 99px;
      background: var(--att-bar-track);
      overflow: hidden;
    }

    #public-attendance-modal .att-bar i {
      display: block;
      height: 100%;
      width: var(--w, 0%);
      border-radius: inherit;
      background: var(--att-bar);
      box-shadow: 0 0 10px var(--att-accent-glow);
      animation: attGrow 0.9s cubic-bezier(0.2, 0.8, 0.2, 1) both;
    }

    #public-attendance-modal .attendance-admin-member-value {
      flex-shrink: 0;
      text-align: right;
      margin-left: auto;
    }

    #public-attendance-modal .attendance-admin-member-value strong {
      display: block;
      font-size: 22px;
      line-height: 1;
      font-weight: 800;
      color: var(--att-accent-soft);
      text-shadow: 0 0 12px var(--att-accent-glow);
    }

    #public-attendance-modal .attendance-admin-member-value small {
      display: block;
      margin-top: 4px;
      font-size: 10px;
      letter-spacing: 1.2px;
      text-transform: uppercase;
      color: var(--att-muted);
    }

    #public-attendance-modal .attendance-admin-member.top-attendance-card {
      border-color: #f5c451;
      background: linear-gradient(135deg, rgba(255, 207, 82, 0.2), rgba(89, 62, 18, 0.12) 50%, transparent), var(--att-card-bg);
      box-shadow: inset 3px 0 0 #f5c451, 0 0 22px rgba(255, 190, 55, 0.2);
    }

    #public-attendance-modal .attendance-admin-member.second-attendance-card {
      border-color: #c0c7d1;
      background: linear-gradient(135deg, rgba(192, 199, 209, 0.18), rgba(65, 76, 95, 0.1) 50%, transparent), var(--att-card-bg);
      box-shadow: inset 3px 0 0 #c0c7d1, 0 0 16px rgba(192, 205, 225, 0.16);
    }

    #public-attendance-modal .attendance-admin-member.third-attendance-card {
      border-color: #cd7e4b;
      background: linear-gradient(135deg, rgba(205, 126, 75, 0.2), rgba(94, 54, 31, 0.1) 50%, transparent), var(--att-card-bg);
      box-shadow: inset 3px 0 0 #cd7e4b, 0 0 16px rgba(205, 126, 75, 0.18);
    }

    #public-attendance-modal .attendance-admin-member.top-attendance-card:hover {
      box-shadow: inset 3px 0 0 #f5c451, 0 0 28px rgba(255, 190, 55, 0.34);
    }

    #public-attendance-modal .attendance-admin-member.second-attendance-card:hover {
      box-shadow: inset 3px 0 0 #c0c7d1, 0 0 24px rgba(192, 205, 225, 0.26);
    }

    #public-attendance-modal .attendance-admin-member.third-attendance-card:hover {
      box-shadow: inset 3px 0 0 #cd7e4b, 0 0 24px rgba(205, 126, 75, 0.3);
    }

    #public-attendance-modal .top-name,
    #public-attendance-modal .top-percent {
      color: #ffd76a;
      text-shadow: 0 0 10px rgba(255, 198, 60, 0.3);
    }

    #public-attendance-modal .top-badge {
      font-size: 11px;
      padding: 2px 8px;
      border-radius: 99px;
      color: #ffe8a3;
      background: rgba(235, 177, 49, 0.16);
      border: 1px solid rgba(255, 207, 82, 0.45);
    }

    #public-attendance-modal .top-rank-badge,
    #public-attendance-modal .second-rank-badge,
    #public-attendance-modal .third-rank-badge {
      position: relative;
      z-index: 1;
      box-sizing: border-box;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 50%;
      font-weight: 800;
      flex: 0 0 32px;
      width: 32px;
      height: 32px;
      min-width: 32px;
      font-size: 15px;
    }

    #public-attendance-modal .top-rank-badge {
      background: linear-gradient(145deg, #fff0a6, #e5b93f 55%, #9e701b);
      color: #172018;
      border: 2px solid #ffe9a0;
      box-shadow: 0 0 12px rgba(255, 205, 70, 0.4);
      font-weight: 900;
    }

    #public-attendance-modal .second-rank-badge {
      color: #1b2430;
      background: linear-gradient(135deg, #8a95a6, #e1e6ed);
      border: 1px solid #e1e6ed;
    }

    #public-attendance-modal .third-rank-badge {
      color: #fff0e5;
      background: linear-gradient(135deg, #8f542f, #d99a6b);
      border: 1px solid #e5b18b;
    }

    #public-attendance-modal .close-attendance-btn {
      padding: 4px 10px;
      line-height: 1;
      font-size: 20px;
      cursor: pointer;
      background: none !important;
      border: 1px solid transparent !important;
      border-radius: 8px !important;
      color: var(--att-muted) !important;
      box-shadow: none !important;
      transition: color 0.2s, border-color 0.2s;
    }

    #public-attendance-modal .close-attendance-btn:hover {
      color: var(--att-accent-soft) !important;
      border-color: var(--att-card-border) !important;
      background: none !important;
    }

    #public-attendance-modal,
    #public-attendance-modal * {
      scrollbar-width: none;
      -ms-overflow-style: none;
    }

    #public-attendance-modal::-webkit-scrollbar,
    #public-attendance-modal *::-webkit-scrollbar {
      display: none;
      width: 0;
      height: 0;
    }

    @keyframes attBlink {
      0% { opacity: 1; }
      100% { opacity: 0; }
    }

    @keyframes attGrow {
      from { width: 0; }
    }

    @media (max-width: 480px) {
      #public-attendance-modal {
        padding: 10px !important;
      }

      #public-attendance-modal-content {
        padding: 16px;
        width: 100%;
      }

      #public-attendance-modal .attendance-admin-member {
        gap: 8px;
        padding: 12px 10px;
      }

      #public-attendance-modal .attendance-admin-member-value strong {
        font-size: 18px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      #public-attendance-modal .att-title::after,
      #public-attendance-modal .att-bar i {
        animation: none;
      }

      #public-attendance-modal .attendance-admin-member {
        transition: none;
      }

      #public-attendance-modal .attendance-admin-member:hover {
        transform: none;
      }
    }
    </style>

    <div id="attendance-backdrop" style="position:absolute; inset:0; z-index:1;"></div>

    <div id="public-attendance-modal-content">

      <div class="att-head">
        <h2 class="att-title">წევრების დასწრება</h2>

        <button type="button" class="close-attendance-btn" id="close-attendance-x" aria-label="დახურვა">✕</button>
      </div>

      <div id="public-attendance-list">
        <p class="att-note">მონაცემები იტვირთება...</p>
      </div>
    </div>
  `

  document.body.appendChild(modal)

  document.getElementById('close-attendance-x')?.addEventListener('click', closePublicAttendanceModal)

  document.getElementById('attendance-backdrop')?.addEventListener('click', closePublicAttendanceModal)

  try {
    const [rawMembers, rawRecords] = await Promise.all([
      getAttendanceMembers(),
      getAttendanceRecords()
    ])

    const members = Array.isArray(rawMembers)
      ? rawMembers
      : (rawMembers?.data || rawMembers?.members || [])

    const records = Array.isArray(rawRecords)
      ? rawRecords
      : (rawRecords?.data || rawRecords?.records || [])

    const countedRecords = records.filter(r =>
      r && (r.counted === true || r.counted === undefined)
    )

    const counts = new Map()

    members.forEach(m => {
      counts.set(m.id, 0)
    })

    countedRecords.forEach(r => {
      const memberList = r.club_attendance_members || r.members || []

      memberList.forEach(item => {
        const mId = item.member_id || item.id || item

        counts.set(
          mId,
          (counts.get(mId) || 0) + 1
        )
      })
    })

    let maxCount = 0

    members.forEach(m => {
      const count = counts.get(m.id) || 0

      if (count > maxCount) {
        maxCount = count
      }
    })

    const sortedMembers = [...members].sort((a, b) => {
      const countA = counts.get(a.id) || 0
      const countB = counts.get(b.id) || 0

      return countB - countA
    })

    const listEl = document.getElementById('public-attendance-list')

    if (listEl) {
      if (!members || members.length === 0) {
        listEl.innerHTML = '<p class="att-note">წევრები ვერ მოიძებნა.</p>'
        return
      }

 
listEl.innerHTML = sortedMembers.map((member, index) => {
  const count = counts.get(member.id) || 0
  const percent = countedRecords.length ? Math.round((count / countedRecords.length) * 100) : 0

  const rank = percent > 0
  ? sortedMembers.filter(m => {
      const otherPercent = countedRecords.length
        ? Math.round(((counts.get(m.id) || 0) / countedRecords.length) * 100)
        : 0

      return otherPercent > percent
    }).reduce((acc, m) => {
      const otherPercent = Math.round(((counts.get(m.id) || 0) / countedRecords.length) * 100)
      return acc.includes(otherPercent) ? acc : [...acc, otherPercent]
    }, []).length + 1
  : 0
  const isTop = percent > 0 && rank === 1
  const isSecond = percent > 0 && rank === 2
  const isThird = percent > 0 && rank === 3

  const rankClass = isTop ? 'top-attendance-card' : isSecond ? 'second-attendance-card' : isThird ? 'third-attendance-card' : ''
  const rankBadge = isTop ? '<div class="top-rank-badge">1</div>' : isSecond ? '<div class="second-rank-badge">2</div>' : isThird ? '<div class="third-rank-badge">3</div>' : ''
  const topBadge = isTop ? '<span class="top-badge">საუკეთესო მაჩვენებელი</span>' : ''

  return `
    <div class="attendance-admin-member ${rankClass}">
      ${rankBadge}
      <div class="att-info">
        <div class="member-name-row">
          <strong class="${isTop ? 'top-name' : ''}">${esc(member.full_name || member.name || '')}</strong>
          ${topBadge}
        </div>
        <span>${count} შეხვედრა</span>
        <div class="att-bar"><i style="--w:${percent}%"></i></div>
      </div>
      <div class="attendance-admin-member-value">
        <strong class="${isTop ? 'top-percent' : ''}">${percent}%</strong>
        <small>დასწრება</small>
      </div>
    </div>
  `
}).join('')

    }
  } catch (err) {
    console.error('Public attendance load error:', err)

    const listEl = document.getElementById('public-attendance-list')

    if (listEl) {
      listEl.innerHTML = '<p class="att-note att-error">დასწრების ჩატვირთვა ვერ მოხერხდა.</p>'
    }
  }
}

function checkAndOpenAttendance(e) {
  const chatInput = document.querySelector('#ai-chat-input')

  if (chatInput && chatInput.value.trim() === '/დასწრება') {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
    }

    chatInput.value = ''
    openPublicAttendanceModal()

    return true
  }

  return false
}

function checkAndOpenLive(e) {
  const chatInput =
    document.querySelector(
      '#ai-chat-input'
    )

  if (
    !chatInput
  ) {
    return false
  }

  const command =
    chatInput.value.trim()

  if (
    command === '/live'
  ) {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
    }

    chatInput.value = ''

    if (
      typeof openLiveAdminModal ===
      'function'
    ) {
      openLiveAdminModal()
    } else {
      console.error(
        'openLiveAdminModal ფუნქცია ვერ მოიძებნა'
      )
    }

    return true
  }

  if (
    command === '/livecancel'
  ) {
    if (e) {
      e.preventDefault()
      e.stopPropagation()
      e.stopImmediatePropagation()
    }

    chatInput.value = ''

    if (
      typeof cancelAllLiveStreams ===
      'function'
    ) {
      cancelAllLiveStreams()
    } else {
      console.error(
        'cancelAllLiveStreams ფუნქცია ვერ მოიძებნა'
      )
    }

    return true
  }

  return false
}
// ==========================================
// ვიდეო ინსტრუქციის მოდალი & მოწყობილობები
// ==========================================
document.addEventListener('DOMContentLoaded', () => {
  const openBtn = document.getElementById('video-tutorial-btn');
  const modal = document.getElementById('video-modal');
  const closeBtn = document.getElementById('video-close');
  const backdrop = document.getElementById('video-backdrop');
  const video = document.getElementById('tutorial-video');
  const videoSource = document.getElementById('video-source');
  const deviceTabs = document.querySelectorAll('.device-tab');

  function openVideoModal() {
    modal?.classList.add('active');
    document.body.style.overflow = 'hidden';
  }

  function closeVideoModal() {
    modal?.classList.remove('active');
    document.body.style.overflow = '';
    if (video) video.pause();
  }

  // მოწყობილობის ტაბების გადართვის ლოგიკა
  deviceTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      deviceTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');

      const newSrc = tab.getAttribute('data-video-src');
      if (video && videoSource) {
        video.pause();
        videoSource.src = newSrc || '';
        video.load();
        if (newSrc) {
          video.play().catch(err => console.log('Autoplay prevented:', err));
        }
      }
    });
  });

  openBtn?.addEventListener('click', openVideoModal);
  closeBtn?.addEventListener('click', closeVideoModal);
  backdrop?.addEventListener('click', closeVideoModal);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal?.classList.contains('active')) {
      closeVideoModal();
    }
  });
});


// ==========================================
// GLOBAL NOTIFICATION SYSTEM (/global)
// ==========================================

window.openGlobalModal = function() {
  const modal = document.getElementById('global-modal')

  if (modal) {
    modal.hidden = false
    modal.setAttribute('aria-hidden', 'false')
  }
}

window.closeGlobalModal = function() {
  const modal = document.getElementById('global-modal')

  if (modal) {
    modal.hidden = true
    modal.setAttribute('aria-hidden', 'true')

    const form = document.getElementById('global-notif-form')

    if (form) {
      form.reset()
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const aiChatForm = document.getElementById('ai-chat-form')
  const aiChatInput = document.getElementById('ai-chat-input')
  const aiChatWindow = document.getElementById('ai-chat-window')

  if (aiChatForm && aiChatInput) {
    
    aiChatForm.addEventListener('submit', async (e) => {
      const text = aiChatInput.value.trim()
if (
  text === '/live' ||
  text === '/livecancel'
) {
  if (checkAndOpenLive(e)) {
    return
  }
}
      if (text !== '/global') {
        return
      }

      e.preventDefault()
      e.stopPropagation()

      aiChatInput.value = ''

      if (!db || !db.auth) {
        alert('შეცდომა: Supabase კლიენტი ვერ მოიძებნა!')
        return
      }

      let session = null

      try {
        const {
          data: { session: currentSession },
          error
        } = await db.auth.getSession()

        if (error) {
          console.error('Session error:', error)
          alert('ავტორიზაციის შემოწმება ვერ მოხერხდა!')
          return
        }

        session = currentSession
      } catch (error) {
        console.error('Supabase auth check error:', error)
        alert('ავტორიზაციის შემოწმება ვერ მოხერხდა!')
        return
      }

      if (!session) {
        alert('გლობალური შეტყობინების გასაგზავნად საჭიროა ადმინისტრატორით შესვლა!')
        return
      }

      if (aiChatWindow) {
        aiChatWindow.setAttribute('aria-hidden', 'true')
      }

      window.openGlobalModal()
    }, true)
  }

  const globalForm = document.getElementById('global-notif-form')

  if (globalForm) {
    globalForm.addEventListener('submit', async (e) => {
      e.preventDefault()

      const titleElement = document.getElementById('global-title')
      const messageElement = document.getElementById('global-message')

      if (!titleElement || !messageElement) {
        alert('შეცდომა: შეტყობინების ველები ვერ მოიძებნა!')
        return
      }

      const title = titleElement.value.trim()
      const message = messageElement.value.trim()

      if (!title) {
        alert('გთხოვთ შეიყვანოთ შეტყობინების სათაური!')
        return
      }

      if (!message) {
        alert('გთხოვთ შეიყვანოთ შეტყობინების ტექსტი!')
        return
      }

      if (!db || !db.auth) {
        alert('შეცდომა: Supabase კლიენტი ვერ მოიძებნა!')
        return
      }

      const submitButton = globalForm.querySelector('button[type="submit"]')

      if (submitButton) {
        submitButton.disabled = true
      }

      try {
        const {
          data: { session },
          error: sessionError
        } = await db.auth.getSession()

        if (sessionError || !session?.access_token) {
          alert('სესია აღარ არის აქტიური. გთხოვთ თავიდან შეხვიდეთ ანგარიშში.')
          return
        }

        const functionUrl =
          `${SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/send-global-notification`

        const response = await fetch(functionUrl, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
            apikey: SUPABASE_ANON_KEY,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            title,
            message
          })
        })

        let result = null

        try {
          result = await response.json()
        } catch {
          result = null
        }

        if (!response.ok) {
          console.error('Global notification error:', result)

          alert(
            result?.error ||
            'გლობალური შეტყობინების გაგზავნა ვერ მოხერხდა!'
          )

          return
        }

        console.log('Global notification result:', result)

        alert(
          result?.message ||
          'გლობალური შეტყობინება წარმატებით გაიგზავნა!'
        )

        window.closeGlobalModal()
      } catch (error) {
        console.error('Error sending global notification:', error)

        alert('შეცდომა: გლობალური შეტყობინების გაგზავნა ვერ მოხერხდა!')
      } finally {
        if (submitButton) {
          submitButton.disabled = false
        }
      }
    })
  }
})

const suggestionModal = document.getElementById("suggestion-modal")
const openSuggestion = document.getElementById("open-suggestion")
const closeSuggestion = document.getElementById("close-suggestion")
const suggestionBackdrop = document.getElementById("suggestion-backdrop")
const suggestionMessage = document.getElementById("suggestion-message")
const sendSuggestion = document.getElementById("send-suggestion")
const suggestionStatus = document.getElementById("suggestion-status")
const suggestionCounter = document.getElementById("suggestion-counter")

openSuggestion?.addEventListener("click", event => {
  event.preventDefault()

  suggestionModal.hidden = false
  suggestionModal.setAttribute("aria-hidden", "false")

  document.body.style.overflow = "hidden"

  suggestionMessage.removeAttribute("readonly")
  suggestionMessage.removeAttribute("disabled")

  suggestionMessage.focus({ preventScroll: true })

  if (document.activeElement !== suggestionMessage) {
    suggestionMessage.click()
    suggestionMessage.focus({ preventScroll: true })
  }
})

function closeSuggestionModal() {
  suggestionModal.hidden = true
  suggestionModal.setAttribute("aria-hidden", "true")
  suggestionStatus.textContent = ""
  document.body.style.overflow = ""
}

closeSuggestion?.addEventListener("click", closeSuggestionModal)
suggestionBackdrop?.addEventListener("click", closeSuggestionModal)

suggestionMessage?.addEventListener("input", () => {
  suggestionCounter.textContent = `${suggestionMessage.value.length} / 3000`
})

sendSuggestion?.addEventListener("click", async () => {
  const message = suggestionMessage.value.trim()

  if (!message) {
    suggestionStatus.textContent = "გთხოვ, დაწერე შენი შეფასება"
    return
  }

  sendSuggestion.disabled = true
  sendSuggestion.innerHTML = "იგზავნება..."

  suggestionStatus.textContent = ""

  try {
    const {
  data: {
    user
  }
} = await db.auth.getUser()

if (!user) {
  throw new Error("მომხმარებელი ავტორიზებული არ არის")
}

const metadata = user.user_metadata || {}

const senderName = String(
  metadata.username ||
  metadata.name ||
  metadata.full_name ||
  user.email ||
  "მომხმარებელი"
).trim()

const { error } = await db.functions.invoke("send-suggestion", {
  body: {
    message,
    senderName
  }
})

    if (error) {
      throw error
    }

    suggestionStatus.textContent = "შეფასება წარმატებით გაიგზავნა ❤️"
    suggestionMessage.value = ""
    suggestionCounter.textContent = "0 / 3000"

    setTimeout(() => {
      closeSuggestionModal()
    }, 1800)
  } catch (error) {
    console.error(error)
    suggestionStatus.textContent = "გაგზავნა ვერ მოხერხდა. სცადე თავიდან."
  }

  sendSuggestion.disabled = false
  sendSuggestion.innerHTML = `გაგზავნა <i data-lucide="send"></i>`

  if (window.lucide) {
    lucide.createIcons()
  }
})

document.addEventListener("DOMContentLoaded", () => {
  const countdownModal = document.getElementById("countdown-modal")
  const countdownClose = document.getElementById("countdown-close")
  const countdownForm = document.getElementById("countdown-form")
  const countdownTitle = document.getElementById("countdown-title")
  const countdownMessage = document.getElementById("countdown-message")
  const countdownDate = document.getElementById("countdown-date")
  const countdownStatus = document.getElementById("countdown-form-status")

  const activeCountdown = document.getElementById("active-countdown")
  const activeCountdownClose = document.getElementById("active-countdown-close")
  const activeCountdownTitle = document.getElementById("active-countdown-title")
  const activeCountdownMessage = document.getElementById("active-countdown-message")

  const countdownDays = document.getElementById("countdown-days")
  const countdownHours = document.getElementById("countdown-hours")
  const countdownMinutes = document.getElementById("countdown-minutes")
  const countdownSeconds = document.getElementById("countdown-seconds")

  let countdownInterval = null
  let currentCountdown = null

  function openCountdownModal() {
    if (!countdownModal) return

    countdownModal.hidden = false
    countdownModal.setAttribute("aria-hidden", "false")

    if (window.lucide) {
      lucide.createIcons()
    }
  }

  function closeCountdownModal() {
    if (!countdownModal) return

    countdownModal.hidden = true
    countdownModal.setAttribute("aria-hidden", "true")

    if (countdownForm) {
      countdownForm.reset()
    }

    if (countdownStatus) {
      countdownStatus.textContent = ""
    }
  }

  function showActiveCountdown(data) {
    if (!activeCountdown) return

    currentCountdown = data

    if (activeCountdownTitle) {
      activeCountdownTitle.textContent = data.title
    }

    if (activeCountdownMessage) {
      activeCountdownMessage.textContent = data.message
    }

    activeCountdown.hidden = false
    activeCountdown.setAttribute("aria-hidden", "false")

    updateCountdown()

    if (countdownInterval) {
      clearInterval(countdownInterval)
    }

    countdownInterval = setInterval(updateCountdown, 1000)

    if (window.lucide) {
      lucide.createIcons()
    }
  }

  function hideActiveCountdown() {
    if (!activeCountdown) return

    activeCountdown.hidden = true
    activeCountdown.setAttribute("aria-hidden", "true")

    currentCountdown = null

    if (countdownInterval) {
      clearInterval(countdownInterval)
      countdownInterval = null
    }
  }

  async function updateCountdown() {
    if (!currentCountdown) return

    const target = new Date(currentCountdown.target_at).getTime()
    const now = Date.now()
    const difference = target - now

    if (difference <= 0) {
      hideActiveCountdown()

      if (db) {
        await db
          .from("site_countdowns")
          .delete()
          .eq("id", 1)
      }

      return
    }

    const totalSeconds = Math.floor(difference / 1000)

    const days = Math.floor(totalSeconds / 86400)
    const hours = Math.floor((totalSeconds % 86400) / 3600)
    const minutes = Math.floor((totalSeconds % 3600) / 60)
    const seconds = totalSeconds % 60

    if (countdownDays) {
      countdownDays.textContent = String(days).padStart(2, "0")
    }

    if (countdownHours) {
      countdownHours.textContent = String(hours).padStart(2, "0")
    }

    if (countdownMinutes) {
      countdownMinutes.textContent = String(minutes).padStart(2, "0")
    }

    if (countdownSeconds) {
      countdownSeconds.textContent = String(seconds).padStart(2, "0")
    }
  }

  async function loadActiveCountdown() {
    if (!db) return

    try {
      const { data, error } = await db
        .from("site_countdowns")
        .select("id, title, message, target_at, created_at")
        .eq("id", 1)
        .maybeSingle()

      if (error) {
        console.error("Countdown load error:", error)
        return
      }

      if (!data) {
        hideActiveCountdown()
        return
      }

      if (new Date(data.target_at).getTime() <= Date.now()) {
        await db
          .from("site_countdowns")
          .delete()
          .eq("id", 1)

        hideActiveCountdown()
        return
      }

      showActiveCountdown(data)
    } catch (error) {
      console.error("Countdown error:", error)
    }
  }

  if (countdownClose) {
    countdownClose.addEventListener("click", closeCountdownModal)
  }

  if (countdownForm) {
    countdownForm.addEventListener("submit", async event => {
      event.preventDefault()

      const title = countdownTitle?.value.trim()
      const message = countdownMessage?.value.trim()
      const dateValue = countdownDate?.value

      if (!title || !message || !dateValue) {
        countdownStatus.textContent = "გთხოვთ ყველა ველი შეავსოთ"
        return
      }

      const targetDate = new Date(dateValue)

      if (Number.isNaN(targetDate.getTime())) {
        countdownStatus.textContent = "თარიღი არასწორია"
        return
      }

      if (targetDate.getTime() <= Date.now()) {
        countdownStatus.textContent = "აირჩიეთ მომავალი დრო"
        return
      }

      if (!db || !db.auth) {
        countdownStatus.textContent = "Supabase კლიენტი ვერ მოიძებნა"
        return
      }

      const submitButton = countdownForm.querySelector('button[type="submit"]')

      if (submitButton) {
        submitButton.disabled = true
      }

      countdownStatus.textContent = ""

      try {
        const {
          data: { session },
          error: sessionError
        } = await db.auth.getSession()

        if (sessionError || !session) {
          countdownStatus.textContent = "ადმინისტრატორით შესვლა აუცილებელია"
          return
        }

        const { error } = await db
          .from("site_countdowns")
          .upsert({
            id: 1,
            title,
            message,
            target_at: targetDate.toISOString()
          })

        if (error) {
          console.error("Countdown create error:", error)
          countdownStatus.textContent = "Countdown-ის შექმნა ვერ მოხერხდა"
          return
        }

        closeCountdownModal()
        await loadActiveCountdown()
      } catch (error) {
        console.error("Countdown create error:", error)
        countdownStatus.textContent = "შეცდომა მოხდა"
      } finally {
        if (submitButton) {
          submitButton.disabled = false
        }
      }
    })
  }

  if (activeCountdownClose) {
    activeCountdownClose.addEventListener("click", hideActiveCountdown)
  }

  const aiChatForm = document.getElementById("ai-chat-form")
  const aiChatInput = document.getElementById("ai-chat-input")

  if (aiChatForm && aiChatInput) {
    aiChatForm.addEventListener("submit", async event => {
      const text = aiChatInput.value.trim().toLowerCase()

      if (text !== "/countdown" && text !== "/countdown cancel") {
        return
      }

      event.preventDefault()
      event.stopPropagation()

      aiChatInput.value = ""

      if (!db || !db.auth) {
        alert("Supabase კლიენტი ვერ მოიძებნა!")
        return
      }

      try {
        const {
          data: { session },
          error
        } = await db.auth.getSession()

        if (error || !session) {
          alert("Countdown-ის მართვისთვის საჭიროა ადმინისტრატორით შესვლა!")
          return
        }

        if (text === "/countdown cancel") {
          const { error: deleteError } = await db
            .from("site_countdowns")
            .delete()
            .eq("id", 1)

          if (deleteError) {
            console.error("Countdown cancel error:", deleteError)
            alert("Countdown-ის გაუქმება ვერ მოხერხდა!")
            return
          }

          hideActiveCountdown()
          alert("Countdown გაუქმებულია")
          return
        }

        openCountdownModal()
      } catch (error) {
        console.error("Countdown auth error:", error)
        alert("ავტორიზაციის შემოწმება ვერ მოხერხდა!")
      }
    }, true)
  }

  loadActiveCountdown()
})

document.getElementById('attendance-home-btn')?.addEventListener('click', () => {
  openPublicAttendanceModal()
})



const hbdAdminModal = document.getElementById("hbd-admin-modal")
const hbdAdminForm = document.getElementById("hbd-admin-form")
const hbdAdminClose = document.getElementById("hbd-admin-close")
const hbdAdminStatus = document.getElementById("hbd-admin-status")
const hbdNameInput = document.getElementById("hbd-name")
const hbdMessageInput = document.getElementById("hbd-message")
const hbdDateInput = document.getElementById("hbd-date")
const hbdStyleInput = document.getElementById("hbd-style")

let birthdayEffectInterval = null

function openHbdAdminModal() {
  if (!hbdAdminModal) return

  hbdAdminModal.hidden = false
  hbdAdminModal.setAttribute("aria-hidden", "false")

  if (hbdAdminStatus) {
    hbdAdminStatus.textContent = ""
  }

  if (window.lucide) {
    lucide.createIcons()
  }

  setTimeout(() => {
    hbdNameInput?.focus()
  }, 100)
}

function closeHbdAdminModal() {
  if (!hbdAdminModal) return

  hbdAdminModal.hidden = true
  hbdAdminModal.setAttribute("aria-hidden", "true")
}

hbdAdminClose?.addEventListener("click", closeHbdAdminModal)

document.querySelector("[data-hbd-admin-close]")?.addEventListener(
  "click",
  closeHbdAdminModal
)

async function isHbdAdmin() {
  try {
    const { data: userData, error: userError } =
      await window.supabase.auth.getUser()

    if (userError || !userData?.user) {
      return false
    }

    const { data, error } = await window.supabase
      .from("admin_users")
      .select("user_id")
      .eq("user_id", userData.user.id)
      .maybeSingle()

    if (error || !data) {
      return false
    }

    return true
  } catch {
    return false
  }
}

async function saveHbd() {
  const name = hbdNameInput?.value.trim()
  const message = hbdMessageInput?.value.trim()
  const date = hbdDateInput?.value
  const birthdayStyle = hbdStyleInput?.value || "normal"

  if (!name || !message || !date) {
    hbdAdminStatus.textContent = "ყველა ველი შეავსე"
    hbdAdminStatus.style.color = "#f87171"
    return
  }

  if (!["normal", "tvd", "ironman"].includes(birthdayStyle)) {
    hbdAdminStatus.textContent = "აირჩიე სწორი დიზაინი"
    hbdAdminStatus.style.color = "#f87171"
    return
  }

  hbdAdminStatus.textContent = "ინახება..."
  hbdAdminStatus.style.color = "#a7f3d0"

  const admin = await isHbdAdmin()

  if (!admin) {
    hbdAdminStatus.textContent =
      "ამ ფუნქციის გამოყენება მხოლოდ ადმინისტრატორს შეუძლია"
    hbdAdminStatus.style.color = "#f87171"
    return
  }

  try {
    const { data: userData } = await window.supabase.auth.getUser()

    const { error } = await window.supabase
      .from("birthday_messages")
      .insert({
        name,
        message,
        birthday_date: date,
        birthday_style: birthdayStyle,
        created_by: userData?.user?.id || null
      })

    if (error) {
      throw error
    }

    hbdAdminStatus.textContent = "დაბადების დღე წარმატებით დაემატა 🎉"
    hbdAdminStatus.style.color = "#4ade80"

    hbdAdminForm.reset()

    setTimeout(() => {
      closeHbdAdminModal()
    }, 1200)
  } catch (error) {
    console.error(error)

    hbdAdminStatus.textContent =
      error?.message?.includes("birthday_style")
        ? "ჯერ Supabase-ში birthday_style სვეტი დაამატე"
        : "შენახვისას შეცდომა მოხდა"

    hbdAdminStatus.style.color = "#f87171"
  }
}

hbdAdminForm?.addEventListener("submit", async event => {
  event.preventDefault()
  await saveHbd()
})

function getGeorgiaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tbilisi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date())

  const values = {}

  parts.forEach(part => {
    values[part.type] = part.value
  })

  return `${values.year}-${values.month}-${values.day}`
}

function createBirthdayConfetti() {
  const container = document.getElementById("birthday-confetti")

  if (!container) return

  container.innerHTML = ""

  const colors = [
    "#22d395",
    "#34d399",
    "#facc15",
    "#f472b6",
    "#60a5fa",
    "#fb7185",
    "#a78bfa",
    "#ffffff"
  ]

  for (let i = 0; i < 100; i++) {
    const piece = document.createElement("span")

    piece.className = "birthday-confetti-piece"
    piece.style.left = `${Math.random() * 100}%`
    piece.style.background =
      colors[Math.floor(Math.random() * colors.length)]
    piece.style.animationDuration = `${3 + Math.random() * 4}s`
    piece.style.animationDelay = `${Math.random() * 2}s`
    piece.style.setProperty(
      "--drift",
      `${-150 + Math.random() * 300}px`
    )

    container.appendChild(piece)
  }
}

function createBirthdayRibbons() {
  const container = document.getElementById("birthday-ribbons")

  if (!container) return

  container.innerHTML = ""

  const colors = [
    "#22d395",
    "#facc15",
    "#f472b6",
    "#60a5fa",
    "#a78bfa",
    "#fb7185"
  ]

  for (let i = 0; i < 28; i++) {
    const ribbon = document.createElement("span")

    ribbon.className = "birthday-ribbon"
    ribbon.style.left = `${Math.random() * 100}%`
    ribbon.style.background =
      colors[Math.floor(Math.random() * colors.length)]
    ribbon.style.animationDuration = `${4 + Math.random() * 5}s`
    ribbon.style.animationDelay = `${Math.random() * 3}s`
    ribbon.style.height = `${50 + Math.random() * 80}px`
    ribbon.style.width = `${5 + Math.random() * 6}px`

    container.appendChild(ribbon)
  }
}


function createBirthdaySpecialEffects(style) {
  const container = document.getElementById("birthday-confetti")

  if (!container) return

  const settings = {
    tvd: {
      colors: ["#ff1538", "#a00018", "#650010", "#e11d48"],
      symbols: ["🧛‍♂️", "✦", "🩸"],
      count: 4,
      className: "birthday-tvd-particle"
    },
    ironman: {
      colors: ["#ff3b30", "#ffb000", "#ffd166", "#48c8ff"],
      symbols: ["✦", "⚡", "✧"],
      count: 5,
      className: "birthday-ironman-particle"
    }
  }

  const config = settings[style]

  if (!config) return

  for (let i = 0; i < config.count; i++) {
    const particle = document.createElement("span")

    particle.className = config.className
    particle.textContent =
      config.symbols[Math.floor(Math.random() * config.symbols.length)]

    particle.style.left = `${Math.random() * 100}%`
    particle.style.top = `${Math.random() * 100}%`
    particle.style.color =
      config.colors[Math.floor(Math.random() * config.colors.length)]

    particle.style.animationDuration = `${4 + Math.random() * 4}s`
    particle.style.animationDelay = `${Math.random() * 1.2}s`
    particle.style.animationIterationCount = "1"
    particle.style.animationFillMode = "forwards"

    particle.style.setProperty(
      "--particle-drift",
      `${-80 + Math.random() * 160}px`
    )

    particle.addEventListener("animationend", () => {
      particle.remove()
    }, { once: true })

    container.appendChild(particle)
  }
}


function stopBirthdayEffects() {
  if (birthdayEffectInterval !== null) {
    clearInterval(birthdayEffectInterval)
    birthdayEffectInterval = null
  }

  const confetti = document.getElementById("birthday-confetti")
  const ribbons = document.getElementById("birthday-ribbons")

  if (confetti) confetti.innerHTML = ""
  if (ribbons) ribbons.innerHTML = ""
}

function setBirthdayDesign(style) {
  const modal = document.getElementById("birthday-modal")

  if (!modal) return "normal"

  modal.classList.remove(
    "birthday-modal--normal",
    "birthday-modal--tvd",
    "birthday-modal--ironman"
  )

  const validStyle = ["normal", "tvd", "ironman"].includes(style)
    ? style
    : "normal"

  modal.classList.add(`birthday-modal--${validStyle}`)

  const eyebrow = modal.querySelector(".birthday-eyebrow")
  const icon = modal.querySelector(".birthday-icon")
  const finishButton = document.getElementById("birthday-finish")

  if (validStyle === "tvd") {
    if (eyebrow) eyebrow.textContent = "🩸 A DARK BIRTHDAY 🩸"
    if (icon) icon.textContent = "🩸"
    if (finishButton) finishButton.textContent = "გმადლობ! 🩸"
  } else if (validStyle === "ironman") {
    if (eyebrow) eyebrow.textContent = "⚡ ARDUINOHUB • STARK MODE ⚡"
    if (icon) icon.textContent = "🤖"
    if (finishButton) finishButton.textContent = "გმადლობ! ⚡"
  } else {
    if (eyebrow) eyebrow.textContent = "🎉 ARDUINOHUB 🎉"
    if (icon) icon.textContent = "🎂"
    if (finishButton) finishButton.textContent = "გმადლობ! 🎉"
  }

  return validStyle
}

function startBirthdayEffects(style) {
  stopBirthdayEffects()

  const validStyle = setBirthdayDesign(style)

  if (validStyle === "normal") {
    createBirthdayConfetti()
    createBirthdayRibbons()
    return
  }

  createBirthdaySpecialEffects(validStyle)

  birthdayEffectInterval = setInterval(() => {
    const modal = document.getElementById("birthday-modal")

    if (!modal || modal.hidden) {
      stopBirthdayEffects()
      return
    }

    createBirthdaySpecialEffects(validStyle)
  }, 450)
}

function openBirthdayModal(name, message, style = "normal") {
  const modal = document.getElementById("birthday-modal")
  const nameElement = document.getElementById("birthday-name")
  const messageElement = document.getElementById("birthday-message")

  if (!modal) return

  if (nameElement) {
    nameElement.textContent = name
  }

  if (messageElement) {
    messageElement.textContent = message
  }

  modal.hidden = false
  modal.setAttribute("aria-hidden", "false")

  startBirthdayEffects(style)

  if (window.lucide) {
    lucide.createIcons()
  }
}

function closeBirthdayModal() {
  const modal = document.getElementById("birthday-modal")

  if (!modal) return

  modal.hidden = true
  modal.setAttribute("aria-hidden", "true")

  stopBirthdayEffects()

  modal.classList.remove(
    "birthday-modal--normal",
    "birthday-modal--tvd",
    "birthday-modal--ironman"
  )
}

document.getElementById("birthday-close")?.addEventListener(
  "click",
  closeBirthdayModal
)

document.getElementById("birthday-finish")?.addEventListener(
  "click",
  closeBirthdayModal
)

document.querySelector(".birthday-backdrop")?.addEventListener(
  "click",
  closeBirthdayModal
)

async function checkTodayBirthday() {
  try {
    const today = getGeorgiaDate()

    const { data, error } = await window.supabase
      .from("birthday_messages")
      .select("id, name, message, birthday_date, birthday_style")
      .eq("birthday_date", today)
      .order("created_at", { ascending: true })

    if (error) {
      console.error(error)
      return
    }

    if (!data || data.length === 0) {
      return
    }

    const birthday = data[0]

    setTimeout(() => {
      openBirthdayModal(
        birthday.name,
        birthday.message,
        birthday.birthday_style || "normal"
      )
    }, 900)
  } catch (error) {
    console.error(error)
  }
}

window.showBirthday = openBirthdayModal
window.openHbdAdminModal = openHbdAdminModal
window.checkTodayBirthday = checkTodayBirthday

document.addEventListener("DOMContentLoaded", () => {
  checkTodayBirthday()
})

document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    closeBirthdayModal()
    closeHbdAdminModal()
    closeHbdCancelModal()
  }
})

let hbdCommandLocked = false

document.addEventListener(
  "submit",
  event => {
    const form = event.target

    if (!form) return

    const elements = Array.from(form.elements || [])

    const commandInput = elements.find(element => {
      if (!element) return false

      const tag = element.tagName?.toLowerCase()

      if (tag !== "input" && tag !== "textarea") {
        return false
      }

      const type = element.getAttribute("type")

      return !type || type === "text"
    })

    if (!commandInput) return

    const value = commandInput.value.trim().toLowerCase()

    if (value !== "/hbd" && value !== "/hbd cancel") {
      return
    }

    event.preventDefault()
    event.stopImmediatePropagation()

    commandInput.value = ""

    if (hbdCommandLocked) {
      return
    }

    hbdCommandLocked = true

    isHbdAdmin()
      .then(admin => {
        if (!admin) return

        if (value === "/hbd") {
          openHbdAdminModal()
        }

        if (value === "/hbd cancel") {
          openHbdCancelModal()
        }
      })
      .finally(() => {
        setTimeout(() => {
          hbdCommandLocked = false
        }, 300)
      })
  },
  true
)

const hbdCancelModal = document.getElementById("hbd-cancel-modal")
const hbdCancelList = document.getElementById("hbd-cancel-list")
const hbdCancelClose = document.getElementById("hbd-cancel-close")

function openHbdCancelModal() {
  if (!hbdCancelModal) return

  hbdCancelModal.hidden = false
  hbdCancelModal.setAttribute("aria-hidden", "false")

  loadHbdList()

  if (window.lucide) {
    lucide.createIcons()
  }
}

function closeHbdCancelModal() {
  if (!hbdCancelModal) return

  hbdCancelModal.hidden = true
  hbdCancelModal.setAttribute("aria-hidden", "true")
}

hbdCancelClose?.addEventListener(
  "click",
  closeHbdCancelModal
)

document.querySelector("[data-hbd-cancel-close]")?.addEventListener(
  "click",
  closeHbdCancelModal
)

async function loadHbdList() {
  if (!hbdCancelList) return

  hbdCancelList.innerHTML =
    `<div class="hbd-cancel-loading">იტვირთება...</div>`

  try {
    const { data, error } = await window.supabase
      .from("birthday_messages")
      .select("id, name, message, birthday_date, birthday_style")
      .order("birthday_date", { ascending: true })

    if (error) {
      throw error
    }

    if (!data || data.length === 0) {
      hbdCancelList.innerHTML =
        `<div class="hbd-cancel-empty">დაბადების დღეები არ არის დამატებული</div>`
      return
    }

    hbdCancelList.innerHTML = ""

    data.forEach(birthday => {
      const item = document.createElement("div")
      item.className = "hbd-cancel-item"

      const date = new Date(`${birthday.birthday_date}T00:00:00`)

      const formattedDate = date.toLocaleDateString("ka-GE", {
        day: "2-digit",
        month: "long",
        year: "numeric"
      })

      const styleNames = {
        normal: "🎉 Normal",
        tvd: "🩸 TVD",
        ironman: "⚡ Iron Man"
      }

      const styleName =
        styleNames[birthday.birthday_style] || styleNames.normal

      item.innerHTML = `
        <div class="hbd-cancel-info">
          <strong>${escapeHbdHtml(birthday.name)}</strong>
          <span>${formattedDate}</span>
          <span>${styleName}</span>
        </div>
        <button
          type="button"
          class="hbd-delete-button"
          data-hbd-id="${escapeHbdHtml(String(birthday.id))}"
        >
          გაუქმება
        </button>
      `

      hbdCancelList.appendChild(item)
    })

    hbdCancelList
      .querySelectorAll("[data-hbd-id]")
      .forEach(button => {
        button.addEventListener("click", async () => {
          await deleteHbd(button.dataset.hbdId)
        })
      })
  } catch (error) {
    console.error(error)

    hbdCancelList.innerHTML =
      `<div class="hbd-cancel-error">დაბადების დღეების ჩატვირთვა ვერ მოხერხდა</div>`
  }
}

async function deleteHbd(id) {
  const confirmed = confirm(
    "ნამდვილად გინდა ამ დაბადების დღის გაუქმება?"
  )

  if (!confirmed) return

  try {
    const admin = await isHbdAdmin()

    if (!admin) return

    const { error } = await window.supabase
      .from("birthday_messages")
      .delete()
      .eq("id", id)

    if (error) {
      throw error
    }

    await loadHbdList()
  } catch (error) {
    console.error(error)
    alert("დაბადების დღის გაუქმება ვერ მოხერხდა")
  }
}

function escapeHbdHtml(value) {
  const div = document.createElement("div")
  div.textContent = value
  return div.innerHTML
}


let liveNotificationDismissedStreamId = null
let liveCurrentStream = null
let liveHostStream = null
let liveGuestStream = null
let liveHostPeerConnection = null
let liveViewerPeerConnection = null
let liveGuestPublishPeerConnection = null
let liveGuestViewerPeerConnection = null
let liveGuestHostPeerConnection = null
let liveCommentChannel = null
let liveJoinChannel = null
let liveGuestControlChannel = null
let liveNotificationStream = null
let liveHostSessionId = null
let liveViewerSessionId = null
let liveGuestSessionId = null
let liveGuestViewerSessionId = null
let liveGuestHostViewerSessionId = null
let liveHostTracks = []
let liveGuestTracks = []
let liveCameraEnabled = true
let liveMicrophoneEnabled = true
let liveGuestCameraEnabled = true
let liveGuestMicrophoneEnabled = true
let liveCommentsLoadedStreamId = null
let liveCurrentJoinRequest = null
let liveHostJoinRequests = []
let liveHostActiveGuests = []

const LIVE_SUPABASE_FUNCTION = 'live-session'

function liveGetElement(id) {
  return document.getElementById(id)
}

function liveShowModal(id) {
  const modal = liveGetElement(id)

  if (!modal) {
    return
  }

  modal.classList.add('active')

  if (window.lucide) {
    lucide.createIcons()
  }
}

function liveHideModal(id) {
  const modal = liveGetElement(id)

  if (!modal) {
    return
  }

  modal.classList.remove('active')
}

async function openLiveAdminModal() {
  try {
    if (!window.supabase) {
      return
    }

    const {
      data: sessionData,
      error: sessionError
    } = await window.supabase.auth.getSession()

    if (
      sessionError ||
      !sessionData.session
    ) {
      alert('ლაივის გასაშვებად ანგარიშში შესვლა აუცილებელია')
      return
    }

    const {
      data: isAdmin,
      error: adminError
    } = await window.supabase.rpc(
      'check_is_admin'
    )

    if (
      adminError ||
      isAdmin !== true
    ) {
      alert('ლაივის გაშვება მხოლოდ ადმინისტრატორს შეუძლია')
      return
    }

    const titleInput = liveGetElement(
      'live-title-input'
    )

    const descriptionInput = liveGetElement(
      'live-description-input'
    )

    const error = liveGetElement(
      'live-admin-error'
    )

    if (titleInput) {
      titleInput.value = ''
    }

    if (descriptionInput) {
      descriptionInput.value = ''
    }

    if (error) {
      error.textContent = ''
      error.classList.remove('active')
    }

    liveShowModal(
      'live-admin-modal'
    )
  } catch (error) {
    console.error(
      'Live admin check error:',
      error
    )

    alert(
      'ადმინისტრატორის შემოწმება ვერ მოხერხდა'
    )
  }
}

function closeLiveAdminModal() {
  liveHideModal(
    'live-admin-modal'
  )
}

function liveSetError(message) {
  const error = liveGetElement(
    'live-admin-error'
  )

  if (!error) {
    return
  }

  error.textContent = message

  error.classList.toggle(
    'active',
    !!message
  )
}

async function liveGetAccessToken() {
  if (!window.supabase) {
    throw new Error(
      'Supabase არ არის ჩატვირთული'
    )
  }

  const {
    data,
    error
  } = await window.supabase.auth.getSession()

  if (
    error ||
    !data.session
  ) {
    throw new Error(
      'ანგარიშში შესვლა აუცილებელია'
    )
  }

  return data.session.access_token
}

async function liveCallFunction(body) {
  const token = await liveGetAccessToken()

  const response = await fetch(
    `${window.supabase.supabaseUrl}/functions/v1/${LIVE_SUPABASE_FUNCTION}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: window.supabase.supabaseKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    }
  )

  const data = await response
    .json()
    .catch(() => ({}))

  if (!response.ok) {
    throw new Error(
      data?.error ||
      data?.message ||
      'Live სერვერთან დაკავშირება ვერ მოხერხდა'
    )
  }

  return data
}

function liveWaitForIceGathering(pc) {
  return new Promise(resolve => {
    if (
      pc.iceGatheringState === 'complete'
    ) {
      resolve()
      return
    }

    const check = () => {
      if (
        pc.iceGatheringState === 'complete'
      ) {
        pc.removeEventListener(
          'icegatheringstatechange',
          check
        )

        resolve()
      }
    }

    pc.addEventListener(
      'icegatheringstatechange',
      check
    )

    setTimeout(() => {
      pc.removeEventListener(
        'icegatheringstatechange',
        check
      )

      resolve()
    }, 10000)
  })
}

function liveCreatePeerConnection() {
  return new RTCPeerConnection({
    iceServers: [
      {
        urls: [
          'stun:stun.cloudflare.com:3478',
          'stun:stun.l.google.com:19302'
        ]
      }
    ]
  })
}

function liveEnsureChatLayout(
  modalId,
  listId
) {
  const modal = liveGetElement(
    modalId
  )

  if (!modal) {
    return null
  }

  const card = modal.querySelector(
    '.live-modal-card'
  )

  if (!card) {
    return null
  }

  let layout = card.querySelector(
    '.live-stream-layout'
  )

  if (!layout) {
    const videoWrapper = card.querySelector(
      '.live-video-wrapper'
    )

    if (!videoWrapper) {
      return null
    }

    layout = document.createElement(
      'div'
    )

    layout.className =
      'live-stream-layout'

    videoWrapper.parentNode.insertBefore(
      layout,
      videoWrapper
    )

    layout.appendChild(
      videoWrapper
    )
  }

  let chat = layout.querySelector(
    '.live-stream-chat'
  )

  if (!chat) {
    chat = document.createElement(
      'div'
    )

    chat.className =
      'live-stream-chat'

    chat.innerHTML = `
      <div class="live-stream-chat-header">
        <div class="live-stream-chat-title">
          <i data-lucide="message-circle"></i>
          <span>ლაივის ჩატი</span>
        </div>

        <span class="live-stream-chat-live">
          LIVE
        </span>
      </div>

      <div
        id="${listId}"
        class="live-stream-chat-list"
      ></div>

      <form class="live-stream-chat-form">
        <input
          type="text"
          maxlength="300"
          placeholder="დაწერე კომენტარი..."
          autocomplete="off"
        >

        <button
          type="submit"
          aria-label="გაგზავნა"
        >
          <i data-lucide="send"></i>
        </button>
      </form>
    `

    layout.appendChild(
      chat
    )

    const form = chat.querySelector(
      'form'
    )

    if (form) {
      form.addEventListener(
        'submit',
        liveSendChatComment
      )
    }

    if (window.lucide) {
      lucide.createIcons()
    }
  }

  return chat
}

function livePrepareViewerChat() {
  return liveEnsureChatLayout(
    'live-viewer-modal',
    'live-comments-list'
  )
}

function livePrepareHostChat() {
  return liveEnsureChatLayout(
    'live-host-modal',
    'live-host-comments-list'
  )
}

function liveClearCommentLists() {
  const viewerList = liveGetElement(
    'live-comments-list'
  )

  const hostList = liveGetElement(
    'live-host-comments-list'
  )

  if (viewerList) {
    viewerList.innerHTML = ''
  }

  if (hostList) {
    hostList.innerHTML = ''
  }
}

async function startLiveStream() {
  const titleInput = liveGetElement(
    'live-title-input'
  )

  const descriptionInput = liveGetElement(
    'live-description-input'
  )

  const button = liveGetElement(
    'live-start-btn'
  )

  const title =
    titleInput?.value.trim()

  const description =
    descriptionInput?.value.trim() || ''

  if (!title) {
    liveSetError(
      'ლაივის სათაური აუცილებელია'
    )

    return
  }

  try {
    liveSetError('')

    if (button) {
      button.disabled = true

      button.innerHTML =
        '<i data-lucide="loader-circle"></i><span>მზადდება...</span>'

      if (window.lucide) {
        lucide.createIcons()
      }
    }

    const {
      data: adminCheck,
      error: adminError
    } = await window.supabase.rpc(
      'check_is_admin'
    )

    if (
      adminError ||
      adminCheck !== true
    ) {
      throw new Error(
        'ლაივის გაშვება მხოლოდ ადმინისტრატორს შეუძლია'
      )
    }

    if (
      !navigator.mediaDevices?.getUserMedia
    ) {
      throw new Error(
        'ამ ბრაუზერს კამერისა და მიკროფონის გამოყენება არ შეუძლია'
      )
    }

    liveHostStream =
      await navigator.mediaDevices.getUserMedia({
        video: {
          width: {
            ideal: 1280
          },
          height: {
            ideal: 720
          },
          facingMode: 'user'
        },
        audio: true
      })

    liveCameraEnabled = true
    liveMicrophoneEnabled = true

    const sessionResult =
      await liveCallFunction({
        action: 'create_session'
      })

    const session =
      sessionResult?.session

    if (!session?.sessionId) {
      throw new Error(
        'Cloudflare Live session ვერ შეიქმნა'
      )
    }

    liveHostSessionId =
      session.sessionId

    const {
      data: authData,
      error: authError
    } = await window.supabase.auth.getUser()

    if (
      authError ||
      !authData.user
    ) {
      throw new Error(
        'მომხმარებლის დადგენა ვერ მოხერხდა'
      )
    }

    const {
      data: stream,
      error: streamError
    } = await window.supabase
      .from('live_streams')
      .insert({
        title,
        description,
        host_id: authData.user.id,
        status: 'live',
        session_id: liveHostSessionId
      })
      .select()
      .single()

    if (streamError) {
      throw streamError
    }

    liveCurrentStream =
      stream

    const hostTitle =
      liveGetElement(
        'live-host-title'
      )

    const hostDescription =
      liveGetElement(
        'live-host-description'
      )

    const hostVideo =
      liveGetElement(
        'live-host-video'
      )

    const placeholder =
      liveGetElement(
        'live-host-placeholder'
      )

    if (hostTitle) {
      hostTitle.textContent =
        title
    }

    if (hostDescription) {
      hostDescription.textContent =
        description
    }

    if (hostVideo) {
      hostVideo.srcObject =
        liveHostStream

      await hostVideo
        .play()
        .catch(() => {})
    }

    if (placeholder) {
      placeholder.style.display =
        'none'
    }

    livePrepareHostChat()
    liveClearCommentLists()

    await livePublishHost()

    closeLiveAdminModal()

    liveShowModal(
      'live-host-modal'
    )

    await liveStartCommentRealtime(
      stream.id
    )

    await liveStartHostJoinRealtime(
      stream.id
    )

    if (window.lucide) {
      lucide.createIcons()
    }
  } catch (error) {
    console.error(
      'Live start error:',
      error
    )

    if (liveCurrentStream?.id) {
      await window.supabase
        .from('live_streams')
        .update({
          status: 'ended',
          ended_at:
            new Date().toISOString()
        })
        .eq(
          'id',
          liveCurrentStream.id
        )
    }

    if (liveHostStream) {
      liveHostStream
        .getTracks()
        .forEach(track => {
          track.stop()
        })

      liveHostStream = null
    }

    liveHostSessionId = null
    liveCurrentStream = null

    liveSetError(
      error?.message ||
      'ლაივის დაწყება ვერ მოხერხდა'
    )
  } finally {
    if (button) {
      button.disabled = false

      button.innerHTML =
        '<i data-lucide="radio"></i><span>ლაივის დაწყება</span>'

      if (window.lucide) {
        lucide.createIcons()
      }
    }
  }
}

async function livePublishHost() {
  if (
    !liveHostStream ||
    !liveHostSessionId
  ) {
    throw new Error(
      'Live publisher მზად არ არის'
    )
  }

  if (liveHostPeerConnection) {
    liveHostPeerConnection.close()
  }

  liveHostPeerConnection =
    liveCreatePeerConnection()

  const videoTrack =
    liveHostStream
      .getVideoTracks()[0]

  const audioTrack =
    liveHostStream
      .getAudioTracks()[0]

  if (!videoTrack) {
    throw new Error(
      'კამერის ვიდეო track ვერ მოიძებნა'
    )
  }

  const videoTransceiver =
    liveHostPeerConnection.addTransceiver(
      videoTrack,
      {
        direction: 'sendonly'
      }
    )

  const audioTransceiver =
    audioTrack
      ? liveHostPeerConnection.addTransceiver(
          audioTrack,
          {
            direction: 'sendonly'
          }
        )
      : null

  const offer =
    await liveHostPeerConnection.createOffer()

  await liveHostPeerConnection
    .setLocalDescription(
      offer
    )

  await liveWaitForIceGathering(
    liveHostPeerConnection
  )

  const localDescription =
    liveHostPeerConnection.localDescription

  if (!localDescription) {
    throw new Error(
      'Publisher SDP ვერ შეიქმნა'
    )
  }

  const tracks = [
    {
      location: 'local',
      mid: videoTransceiver.mid,
      trackName: 'camera'
    }
  ]

  if (audioTransceiver?.mid) {
    tracks.push({
      location: 'local',
      mid: audioTransceiver.mid,
      trackName: 'microphone'
    })
  }

  const result =
    await liveCallFunction({
      action: 'publish',
      sessionId:
        liveHostSessionId,
      sessionDescription:
        localDescription,
      tracks
    })

  if (
    !result?.result?.sessionDescription
  ) {
    throw new Error(
      'Cloudflare publisher answer ვერ მიიღო'
    )
  }

  await liveHostPeerConnection
    .setRemoteDescription(
      result.result.sessionDescription
    )

  liveHostTracks =
    tracks

  liveHostPeerConnection
    .onconnectionstatechange = () => {
      const state =
        liveHostPeerConnection
          ?.connectionState

      console.log(
        'Cloudflare host connection:',
        state
      )

      if (state === 'failed') {
        liveSetError(
          'Cloudflare Live კავშირი ვერ დამყარდა'
        )
      }
    }
}

async function endLiveStream() {
  if (!liveCurrentStream) {
    closeLiveHost()
    return
  }

  const confirmed =
    confirm(
      'ნამდვილად გინდა ლაივის დასრულება?'
    )

  if (!confirmed) {
    return
  }

  try {
    if (
      liveHostSessionId &&
      liveHostTracks.length
    ) {
      await liveCallFunction({
        action: 'close_tracks',
        sessionId:
          liveHostSessionId,
        tracks:
          liveHostTracks.map(
            track => ({
              mid: track.mid
            })
          )
      }).catch(error => {
        console.warn(
          'Cloudflare track close error:',
          error
        )
      })
    }

    await window.supabase
      .from('live_streams')
      .update({
        status: 'ended',
        ended_at:
          new Date().toISOString()
      })
      .eq(
        'id',
        liveCurrentStream.id
      )
  } catch (error) {
    console.error(
      'Live end error:',
      error
    )
  }

  closeLiveHost()
}

function closeLiveHost() {
  liveStopGuestConnections()

  if (liveHostStream) {
    liveHostStream
      .getTracks()
      .forEach(track => {
        track.stop()
      })

    liveHostStream = null
  }

  if (liveHostPeerConnection) {
    liveHostPeerConnection.close()
    liveHostPeerConnection = null
  }

  if (liveCommentChannel) {
    window.supabase
      .removeChannel(
        liveCommentChannel
      )

    liveCommentChannel = null
  }

  if (liveJoinChannel) {
    window.supabase
      .removeChannel(
        liveJoinChannel
      )

    liveJoinChannel = null
  }

  liveHostSessionId = null
  liveHostTracks = []
  liveCurrentStream = null
  liveCommentsLoadedStreamId = null
  liveHostJoinRequests = []
  liveHostActiveGuests = []

  liveHideModal(
    'live-host-modal'
  )

  liveRenderHostJoinRequests()
  liveRenderHostGuests()
}

function toggleLiveMicrophone() {
  if (!liveHostStream) {
    return
  }

  const tracks =
    liveHostStream.getAudioTracks()

  if (!tracks.length) {
    return
  }

  liveMicrophoneEnabled =
    !liveMicrophoneEnabled

  tracks.forEach(track => {
    track.enabled =
      liveMicrophoneEnabled
  })

  const button =
    liveGetElement(
      'live-mic-btn'
    )

  if (button) {
    button.classList.toggle(
      'off',
      !liveMicrophoneEnabled
    )

    button.innerHTML =
      liveMicrophoneEnabled
        ? '<i data-lucide="mic"></i>'
        : '<i data-lucide="mic-off"></i>'
  }

  if (window.lucide) {
    lucide.createIcons()
  }
}

function toggleLiveCamera() {
  if (!liveHostStream) {
    return
  }

  const tracks =
    liveHostStream.getVideoTracks()

  if (!tracks.length) {
    return
  }

  liveCameraEnabled =
    !liveCameraEnabled

  tracks.forEach(track => {
    track.enabled =
      liveCameraEnabled
  })

  const button =
    liveGetElement(
      'live-camera-btn'
    )

  if (button) {
    button.classList.toggle(
      'off',
      !liveCameraEnabled
    )

    button.innerHTML =
      liveCameraEnabled
        ? '<i data-lucide="video"></i>'
        : '<i data-lucide="video-off"></i>'
  }

  if (window.lucide) {
    lucide.createIcons()
  }
}

async function cancelAllLiveStreams() {
  try {
    const confirmed =
      confirm(
        'ნამდვილად გინდა ყველა მიმდინარე ლაივის გაუქმება?'
      )

    if (!confirmed) {
      return
    }

    if (!db) {
      alert(
        'Supabase კლიენტი ვერ მოიძებნა'
      )

      return
    }

    const {
      data,
      error
    } = await db
      .from('live_streams')
      .update({
        status: 'ended',
        ended_at:
          new Date().toISOString()
      })
      .eq(
        'status',
        'live'
      )
      .select()

    if (error) {
      console.error(
        'Live cancel database error:',
        error
      )

      alert(
        error.message ||
        'ლაივების გაუქმება ვერ მოხერხდა'
      )

      return
    }

    console.log(
      'Cancelled live streams:',
      data
    )

    closeLiveHost()

    liveNotificationStream = null
    liveNotificationDismissedStreamId = null

    liveHideModal(
      'live-notification-modal'
    )

    alert(
      data?.length
        ? `${data.length} მიმდინარე ლაივი გაუქმებულია`
        : 'მიმდინარე ლაივი არ მოიძებნა'
    )
  } catch (error) {
    console.error(
      'Live cancel error:',
      error
    )

    alert(
      error?.message ||
      'ლაივების გაუქმება ვერ მოხერხდა'
    )
  }
}

async function loadActiveLive() {
  try {
    const {
      data,
      error
    } = await db
      .from('live_streams')
      .select('*')
      .eq(
        'status',
        'live'
      )
      .order(
        'started_at',
        {
          ascending: false
        }
      )
      .limit(1)
      .maybeSingle()

    if (error) {
      console.error(
        'Active live error:',
        error
      )

      return null
    }

    return data || null
  } catch (error) {
    console.error(
      'Active live error:',
      error
    )

    return null
  }
}

async function showActiveLiveNotification() {
  const stream =
    await loadActiveLive()

  if (!stream) {
    liveNotificationDismissedStreamId =
      null

    return
  }

  liveNotificationStream =
    stream

  if (
    liveNotificationDismissedStreamId ===
    stream.id
  ) {
    return
  }

  const title =
    liveGetElement(
      'live-notification-title'
    )

  const description =
    liveGetElement(
      'live-notification-description'
    )

  if (title) {
    title.textContent =
      stream.title
  }

  if (description) {
    description.textContent =
      stream.description ||
      'პირდაპირი ჩართვა ArduinoHub-ზე'
  }

  liveShowModal(
    'live-notification-modal'
  )
}

function closeLiveNotification() {
  if (
    liveNotificationStream?.id
  ) {
    liveNotificationDismissedStreamId =
      liveNotificationStream.id
  }

  liveHideModal(
    'live-notification-modal'
  )

  liveNotificationStream =
    null
}

async function openLiveFromNotification() {
  const stream =
    liveNotificationStream

  closeLiveNotification()

  if (!stream) {
    return
  }

  await openLiveViewer(
    stream
  )
}

async function openLiveViewer(
  stream = null
) {
  try {
    if (!stream) {
      stream =
        await loadActiveLive()
    }

    if (!stream) {
      alert(
        'ამ მომენტში აქტიური ლაივი არ არის'
      )

      return
    }

    liveCurrentStream =
      stream

    const title =
      liveGetElement(
        'live-viewer-title'
      )

    const description =
      liveGetElement(
        'live-viewer-description'
      )

    const video =
      liveGetElement(
        'live-viewer-video'
      )

    const placeholder =
      liveGetElement(
        'live-viewer-placeholder'
      )

    const joinButton =
      liveGetElement(
        'live-join-as-guest-btn'
      )

    if (title) {
      title.textContent =
        stream.title
    }

    if (description) {
      description.textContent =
        stream.description || ''
    }

    if (video) {
      video.srcObject =
        null
    }

    if (placeholder) {
      placeholder.style.display =
        'flex'
    }

    if (joinButton) {
      joinButton.style.display =
        'flex'
    }

    livePrepareViewerChat()
    liveClearCommentLists()

    liveShowModal(
      'live-viewer-modal'
    )

    await liveCreateViewerConnection(
      stream
    )

    await liveStartCommentRealtime(
      stream.id
    )
  } catch (error) {
    console.error(
      'Live viewer error:',
      error
    )

    alert(
      error?.message ||
      'ლაივის ჩართვა ვერ მოხერხდა'
    )

    closeLiveViewer()
  }
}

async function liveCreateViewerConnection(
  stream
) {
  if (!stream?.session_id) {
    throw new Error(
      'Live publisher session არ არსებობს'
    )
  }

  const sessionResult =
    await liveCallFunction({
      action:
        'create_viewer_session'
    })

  const session =
    sessionResult?.session

  if (!session?.sessionId) {
    throw new Error(
      'Viewer session ვერ შეიქმნა'
    )
  }

  liveViewerSessionId =
    session.sessionId

  if (liveViewerPeerConnection) {
    liveViewerPeerConnection.close()
  }

  liveViewerPeerConnection =
    liveCreatePeerConnection()

  const video =
    liveGetElement(
      'live-viewer-video'
    )

  const placeholder =
    liveGetElement(
      'live-viewer-placeholder'
    )

  liveViewerPeerConnection.ontrack =
    event => {
      if (!video) {
        return
      }

      let remoteStream =
        video.srcObject

      if (
        !(remoteStream instanceof MediaStream)
      ) {
        remoteStream =
          new MediaStream()

        video.srcObject =
          remoteStream
      }

      const existing =
        remoteStream
          .getTracks()
          .find(
            track =>
              track.id ===
              event.track.id
          )

      if (!existing) {
        remoteStream.addTrack(
          event.track
        )
      }

      video
        .play()
        .catch(() => {})

      if (
        event.track.kind === 'video' &&
        placeholder
      ) {
        placeholder.style.display =
          'none'
      }
    }

  const result =
    await liveCallFunction({
      action: 'subscribe',
      sessionId:
        liveViewerSessionId,
      tracks: [
        {
          location: 'remote',
          sessionId:
            stream.session_id,
          trackName: 'camera'
        },
        {
          location: 'remote',
          sessionId:
            stream.session_id,
          trackName: 'microphone'
        }
      ]
    })

  const response =
    result?.result

  if (
    !response?.sessionDescription
  ) {
    throw new Error(
      'Cloudflare viewer offer ვერ მიიღო'
    )
  }

  await liveViewerPeerConnection
    .setRemoteDescription(
      response.sessionDescription
    )

  const answer =
    await liveViewerPeerConnection
      .createAnswer()

  await liveViewerPeerConnection
    .setLocalDescription(
      answer
    )

  await liveWaitForIceGathering(
    liveViewerPeerConnection
  )

  const localDescription =
    liveViewerPeerConnection
      .localDescription

  if (!localDescription) {
    throw new Error(
      'Viewer SDP answer ვერ შეიქმნა'
    )
  }

  await liveCallFunction({
    action: 'renegotiate',
    sessionId:
      liveViewerSessionId,
    sessionDescription:
      localDescription
  })

  liveViewerPeerConnection
    .onconnectionstatechange = () => {
      const state =
        liveViewerPeerConnection
          ?.connectionState

      console.log(
        'Cloudflare viewer connection:',
        state
      )
    }
}

function closeLiveViewer() {
  if (liveViewerPeerConnection) {
    liveViewerPeerConnection.close()
    liveViewerPeerConnection = null
  }

  const video =
    liveGetElement(
      'live-viewer-video'
    )

  if (video) {
    video.pause()
    video.srcObject =
      null
  }

  if (liveCommentChannel) {
    window.supabase
      .removeChannel(
        liveCommentChannel
      )

    liveCommentChannel = null
  }

  liveViewerSessionId =
    null

  liveCurrentStream =
    null

  liveCommentsLoadedStreamId =
    null

  liveHideModal(
    'live-viewer-modal'
  )
}

async function liveStartCommentRealtime(
  streamId
) {
  if (!streamId) {
    return
  }

  if (liveCommentChannel) {
    await window.supabase
      .removeChannel(
        liveCommentChannel
      )

    liveCommentChannel =
      null
  }

  livePrepareViewerChat()
  livePrepareHostChat()
  liveClearCommentLists()

  liveCommentsLoadedStreamId =
    streamId

  liveCommentChannel =
    window.supabase
      .channel(
        `live-comments-${streamId}-${Date.now()}`
      )
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'live_comments',
          filter:
            `stream_id=eq.${streamId}`
        },
        payload => {
          if (
            payload?.new?.stream_id !==
            streamId
          ) {
            return
          }

          liveRenderComment(
            payload.new
          )
        }
      )
      .subscribe(
        status => {
          console.log(
            'Live comments realtime:',
            status
          )
        }
      )

  await liveLoadExistingComments(
    streamId
  )
}

async function liveLoadExistingComments(
  streamId
) {
  try {
    const {
      data,
      error
    } = await window.supabase
      .from('live_comments')
      .select('*')
      .eq(
        'stream_id',
        streamId
      )
      .order(
        'created_at',
        {
          ascending: true
        }
      )
      .limit(200)

    if (error) {
      console.error(
        'Live comments error:',
        error
      )

      return
    }

    liveClearCommentLists()

    for (
      const comment of data || []
    ) {
      liveRenderComment(
        comment
      )
    }
  } catch (error) {
    console.error(
      'Live comments error:',
      error
    )
  }
}

function liveRenderComment(
  comment
) {
  if (!comment) {
    return
  }

  const lists = [
    document.getElementById(
      'live-comments-list'
    ),
    document.getElementById(
      'live-host-comments-list'
    )
  ].filter(Boolean)

  if (!lists.length) {
    console.error(
      'LIVE CHAT: კომენტარების სია ვერ მოიძებნა'
    )

    return
  }

  const author =
    comment.user_id ===
    liveCurrentStream?.host_id
      ? 'ზაზა მჭედლიძე'
      : (
          comment.author_name ||
          'მომხმარებელი'
        )

  const message =
    comment.message || ''

  const time =
    comment.created_at
      ? new Date(
          comment.created_at
        ).toLocaleTimeString(
          'ka-GE',
          {
            hour: '2-digit',
            minute: '2-digit'
          }
        )
      : ''

  const isHost =
    liveCurrentStream?.host_id ===
    comment.user_id

  const currentUserId =
    window.currentUser?.id ||
    window.user?.id ||
    null

  const isOwn =
    currentUserId &&
    comment.user_id ===
    currentUserId

  lists.forEach(list => {
    if (
      comment.id &&
      list.querySelector(
        `[data-comment-id="${comment.id}"]`
      )
    ) {
      return
    }

    const item =
      document.createElement(
        'div'
      )

    item.className =
      'live-chat-message'

    if (isHost) {
      item.classList.add(
        'live-chat-host'
      )
    }

    if (isOwn) {
      item.classList.add(
        'live-chat-own'
      )
    }

    if (comment.id) {
      item.dataset.commentId =
        comment.id
    }

    const authorEl =
      document.createElement(
        'div'
      )

    authorEl.className =
      'live-chat-author'

    authorEl.textContent =
      isHost
        ? `${author} • Live Creator`
        : author

    const messageEl =
      document.createElement(
        'div'
      )

    messageEl.className =
      'live-chat-text'

    messageEl.textContent =
      message

    const timeEl =
      document.createElement(
        'div'
      )

    timeEl.className =
      'live-chat-time'

    timeEl.textContent =
      time

    item.appendChild(
      authorEl
    )

    item.appendChild(
      messageEl
    )

    item.appendChild(
      timeEl
    )

    list.appendChild(
      item
    )

    list.scrollTop =
      list.scrollHeight
  })
}

async function liveSendChatComment(
  event
) {
  event.preventDefault()

  console.log(
    'LIVE CHAT SUBMIT FIRED'
  )

  if (!liveCurrentStream?.id) {
    console.error(
      'LIVE CHAT: stream ID არ არსებობს',
      liveCurrentStream
    )

    return
  }

  const form =
    event.currentTarget

  const input =
    form?.querySelector(
      'input'
    )

  if (!input) {
    console.error(
      'LIVE CHAT: input ვერ მოიძებნა'
    )

    return
  }

  const message =
    input.value.trim()

  if (!message) {
    return
  }

  try {
    const {
      data: authData,
      error: authError
    } = await window.supabase
      .auth
      .getUser()

    if (
      authError ||
      !authData?.user
    ) {
      alert(
        'კომენტარის დასაწერად ანგარიშში შესვლა აუცილებელია'
      )

      return
    }

    const user =
      authData.user

    const authorName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.email?.split('@')[0] ||
      'მომხმარებელი'

    const commentData = {
      stream_id:
        liveCurrentStream.id,
      user_id:
        user.id,
      message,
      author_name:
        authorName
    }

    const {
      data,
      error
    } = await window.supabase
      .from('live_comments')
      .insert(
        commentData
      )
      .select()
      .single()

    if (error) {
      throw error
    }

    input.value = ''

    if (data) {
      liveRenderComment(
        data
      )
    }
  } catch (error) {
    console.error(
      'Live comment error:',
      error
    )

    alert(
      error?.message ||
      'კომენტარის გაგზავნა ვერ მოხერხდა'
    )
  }
}

async function openLiveGuestRequestModal() {
  try {
    if (!liveCurrentStream?.id) {
      return
    }

    const {
      data: sessionData,
      error: sessionError
    } = await window.supabase
      .auth
      .getSession()

    if (
      sessionError ||
      !sessionData.session
    ) {
      alert(
        'ლაივში ჩასართავად ანგარიშში შესვლა აუცილებელია'
      )

      return
    }

    const {
      data: userData,
      error: userError
    } = await window.supabase
      .auth
      .getUser()

    if (
      userError ||
      !userData?.user
    ) {
      alert(
        'მომხმარებლის დადგენა ვერ მოხერხდა'
      )

      return
    }

    if (
      liveCurrentStream.host_id ===
      userData.user.id
    ) {
      alert(
        'ლაივის წამყვანი სტუმრად ვერ ჩაერთვება'
      )

      return
    }

    const error =
      liveGetElement(
        'live-guest-request-error'
      )

    if (error) {
      error.textContent = ''
      error.classList.remove(
        'active'
      )
    }

    liveShowModal(
      'live-guest-request-modal'
    )
  } catch (error) {
    console.error(
      'Guest request modal error:',
      error
    )
  }
}

function closeLiveGuestRequestModal() {
  liveHideModal(
    'live-guest-request-modal'
  )
}

async function sendLiveGuestRequest() {
  if (!liveCurrentStream?.id) {
    return
  }

  const button =
    liveGetElement(
      'live-guest-request-btn'
    )

  const error =
    liveGetElement(
      'live-guest-request-error'
    )

  try {
    if (button) {
      button.disabled = true

      button.innerHTML =
        '<i data-lucide="loader-circle"></i><span>იგზავნება...</span>'

      if (window.lucide) {
        lucide.createIcons()
      }
    }

    if (error) {
      error.textContent = ''
      error.classList.remove(
        'active'
      )
    }

    const {
      data: userData,
      error: userError
    } = await window.supabase
      .auth
      .getUser()

    if (
      userError ||
      !userData?.user
    ) {
      throw new Error(
        'ანგარიშში შესვლა აუცილებელია'
      )
    }

    const user =
      userData.user

    const viewerName =
      user.user_metadata?.full_name ||
      user.user_metadata?.name ||
      user.email?.split('@')[0] ||
      'მომხმარებელი'

    const {
      data: existing,
      error: existingError
    } = await window.supabase
      .from('live_join_requests')
      .select('*')
      .eq(
        'stream_id',
        liveCurrentStream.id
      )
      .eq(
        'viewer_id',
        user.id
      )
      .maybeSingle()

    if (existingError) {
      throw existingError
    }

    let request

    if (existing) {
      const {
        data,
        error: updateError
      } = await window.supabase
        .from('live_join_requests')
        .update({
          viewer_name:
            viewerName,
          status:
            'pending',
          guest_session_id:
            null,
          guest_video_mid:
            null,
          guest_audio_mid:
            null,
          guest_camera_enabled:
            true,
          guest_microphone_enabled:
            true,
          updated_at:
            new Date().toISOString()
        })
        .eq(
          'id',
          existing.id
        )
        .eq(
          'viewer_id',
          user.id
        )
        .select()
        .single()

      if (updateError) {
        throw updateError
      }

      request = data
    } else {
      const {
        data,
        error: insertError
      } = await window.supabase
        .from('live_join_requests')
        .insert({
          stream_id:
            liveCurrentStream.id,
          viewer_id:
            user.id,
          viewer_name:
            viewerName,
          status:
            'pending'
        })
        .select()
        .single()

      if (insertError) {
        throw insertError
      }

      request = data
    }

    liveCurrentJoinRequest =
      request

    closeLiveGuestRequestModal()

    liveShowModal(
      'live-guest-waiting-modal'
    )

    await liveStartGuestRequestRealtime(
      request.id
    )
  } catch (error) {
    console.error(
      'Guest request error:',
      error
    )

    if (error) {
      if (error.message) {
        if (error.message.includes(
          'duplicate'
        )) {
          error.message =
            'მოთხოვნა უკვე გაგზავნილია'
        }
      }
    }

    if (error) {
      const message =
        error?.message ||
        'მოთხოვნის გაგზავნა ვერ მოხერხდა'

      if (liveGetElement(
        'live-guest-request-error'
      )) {
        const requestError =
          liveGetElement(
            'live-guest-request-error'
          )

        requestError.textContent =
          message

        requestError.classList.add(
          'active'
        )
      } else {
        alert(message)
      }
    }
  } finally {
    if (button) {
      button.disabled = false

      button.innerHTML =
        '<i data-lucide="send"></i><span>მოთხოვნის გაგზავნა</span>'

      if (window.lucide) {
        lucide.createIcons()
      }
    }
  }
}

async function liveStartGuestRequestRealtime(
  requestId
) {
  if (!requestId) {
    return
  }

  if (liveGuestControlChannel) {
    await window.supabase
      .removeChannel(
        liveGuestControlChannel
      )

    liveGuestControlChannel =
      null
  }

  liveGuestControlChannel =
    window.supabase
      .channel(
        `live-guest-request-${requestId}-${Date.now()}`
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'live_join_requests',
          filter:
            `id=eq.${requestId}`
        },
        async payload => {
          const request =
            payload?.new

          if (!request) {
            return
          }

          liveCurrentJoinRequest =
            request

          if (
            request.status ===
            'accepted'
          ) {
            await liveHandleGuestAccepted(
              request
            )

            return
          }

          if (
            request.status ===
            'rejected'
          ) {
            liveHideModal(
              'live-guest-waiting-modal'
            )

            alert(
              'წამყვანმა ლაივში ჩართვის მოთხოვნა არ მიიღო'
            )

            return
          }

          if (
            request.status ===
            'cancelled'
          ) {
            liveHideModal(
              'live-guest-waiting-modal'
            )

            return
          }

          if (
            request.status ===
            'kicked'
          ) {
            await liveHandleGuestKicked()
          }

          if (
            request.guest_camera_enabled !==
            undefined
          ) {
            liveGuestCameraEnabled =
              request.guest_camera_enabled

            liveApplyGuestCameraState()
          }

          if (
            request.guest_microphone_enabled !==
            undefined
          ) {
            liveGuestMicrophoneEnabled =
              request.guest_microphone_enabled

            liveApplyGuestMicrophoneState()
          }
        }
      )
      .subscribe(
        status => {
          console.log(
            'Guest request realtime:',
            status
          )
        }
      )
}

async function cancelLiveGuestRequest() {
  if (!liveCurrentJoinRequest?.id) {
    liveHideModal(
      'live-guest-waiting-modal'
    )

    return
  }

  try {
    await liveCallFunction({
      action:
        'cancel_join_request',
      requestId:
        liveCurrentJoinRequest.id
    })
  } catch (error) {
    console.error(
      'Cancel guest request error:',
      error
    )
  }

  liveHideModal(
    'live-guest-waiting-modal'
  )

  liveCurrentJoinRequest =
    null
}

async function liveHandleGuestAccepted(
  request
) {
  try {
    liveHideModal(
      'live-guest-waiting-modal'
    )

    if (
      liveGuestControlChannel
    ) {
      await window.supabase
        .removeChannel(
          liveGuestControlChannel
        )

      liveGuestControlChannel =
        null
    }

    liveCurrentJoinRequest =
      request

    liveShowModal(
      'live-guest-modal'
    )

    await liveStartGuestParticipation(
      request
    )
  } catch (error) {
    console.error(
      'Guest accepted error:',
      error
    )

    alert(
      error?.message ||
      'ლაივში ჩართვა ვერ მოხერხდა'
    )

    await leaveLiveAsGuest()
  }
}

async function liveStartGuestParticipation(
  request
) {
  if (
    !liveCurrentStream?.id
  ) {
    throw new Error(
      'ლაივის მონაცემები ვერ მოიძებნა'
    )
  }

  if (
    !navigator.mediaDevices?.getUserMedia
  ) {
    throw new Error(
      'ამ ბრაუზერს კამერისა და მიკროფონის გამოყენება არ შეუძლია'
    )
  }

  liveGuestStream =
    await navigator.mediaDevices.getUserMedia({
      video: {
        width: {
          ideal: 1280
        },
        height: {
          ideal: 720
        },
        facingMode: 'user'
      },
      audio: true
    })

  liveGuestCameraEnabled =
    true

  liveGuestMicrophoneEnabled =
    true

  const guestTitle =
    liveGetElement(
      'live-guest-title'
    )

  const guestDescription =
    liveGetElement(
      'live-guest-description'
    )

  if (guestTitle) {
    guestTitle.textContent =
      liveCurrentStream.title
  }

  if (guestDescription) {
    guestDescription.textContent =
      liveCurrentStream.description || ''
  }

  const localVideo =
    liveGetElement(
      'live-guest-local-video'
    )

  const localPlaceholder =
    liveGetElement(
      'live-guest-local-placeholder'
    )

  if (localVideo) {
    localVideo.srcObject =
      liveGuestStream

    await localVideo
      .play()
      .catch(() => {})
  }

  if (localPlaceholder) {
    localPlaceholder.style.display =
      'none'
  }

  await liveCreateGuestSessionAndPublish(
    request
  )

  await liveCreateGuestHostViewer(
    request
  )

  await liveStartGuestControlRealtime(
    request.id
  )

  if (window.lucide) {
    lucide.createIcons()
  }
}

async function liveCreateGuestSessionAndPublish(
  request
) {
  const result =
    await liveCallFunction({
      action:
        'create_guest_session',
      streamId:
        liveCurrentStream.id
    })

  const session =
    result?.session

  if (!session?.sessionId) {
    throw new Error(
      'Guest Cloudflare session ვერ შეიქმნა'
    )
  }

  liveGuestSessionId =
    session.sessionId

  if (liveGuestPublishPeerConnection) {
    liveGuestPublishPeerConnection.close()
  }

  liveGuestPublishPeerConnection =
    liveCreatePeerConnection()

  const videoTrack =
    liveGuestStream
      ?.getVideoTracks()[0]

  const audioTrack =
    liveGuestStream
      ?.getAudioTracks()[0]

  if (!videoTrack) {
    throw new Error(
      'სტუმრის კამერის ვიდეო track ვერ მოიძებნა'
    )
  }

  const videoTransceiver =
    liveGuestPublishPeerConnection
      .addTransceiver(
        videoTrack,
        {
          direction: 'sendonly'
        }
      )

  const audioTransceiver =
    audioTrack
      ? liveGuestPublishPeerConnection
          .addTransceiver(
            audioTrack,
            {
              direction: 'sendonly'
            }
          )
      : null

  const offer =
    await liveGuestPublishPeerConnection
      .createOffer()

  await liveGuestPublishPeerConnection
    .setLocalDescription(
      offer
    )

  await liveWaitForIceGathering(
    liveGuestPublishPeerConnection
  )

  const localDescription =
    liveGuestPublishPeerConnection
      .localDescription

  if (!localDescription) {
    throw new Error(
      'Guest publisher SDP ვერ შეიქმნა'
    )
  }

  const tracks = [
    {
      location: 'local',
      mid:
        videoTransceiver.mid,
      trackName:
        'guest-camera'
    }
  ]

  if (audioTransceiver?.mid) {
    tracks.push({
      location: 'local',
      mid:
        audioTransceiver.mid,
      trackName:
        'guest-microphone'
    })
  }

  const publishResult =
    await liveCallFunction({
      action:
        'guest_publish',
      streamId:
        liveCurrentStream.id,
      sessionId:
        liveGuestSessionId,
      sessionDescription:
        localDescription,
      tracks
    })

  if (
    !publishResult?.result?.sessionDescription
  ) {
    throw new Error(
      'Guest publisher answer ვერ მიიღო'
    )
  }

  await liveGuestPublishPeerConnection
    .setRemoteDescription(
      publishResult.result.sessionDescription
    )

  liveGuestTracks =
    tracks

  await liveCallFunction({
    action:
      'register_guest_tracks',
    requestId:
      request.id,
    sessionId:
      liveGuestSessionId,
    videoMid:
      videoTransceiver.mid,
    audioMid:
      audioTransceiver?.mid || null
  })
}

async function liveCreateGuestHostViewer(
  request
) {
  if (
    !liveCurrentStream?.session_id
  ) {
    throw new Error(
      'Host Live session არ არსებობს'
    )
  }

  const sessionResult =
    await liveCallFunction({
      action:
        'create_viewer_session'
    })

  const session =
    sessionResult?.session

  if (!session?.sessionId) {
    throw new Error(
      'Guest viewer session ვერ შეიქმნა'
    )
  }

  liveGuestViewerSessionId =
    session.sessionId

  if (liveGuestViewerPeerConnection) {
    liveGuestViewerPeerConnection.close()
  }

  liveGuestViewerPeerConnection =
    liveCreatePeerConnection()

  const hostVideo =
    liveGetElement(
      'live-guest-host-video'
    )

  const hostPlaceholder =
    liveGetElement(
      'live-guest-host-placeholder'
    )

  liveGuestViewerPeerConnection.ontrack =
    event => {
      if (!hostVideo) {
        return
      }

      let remoteStream =
        hostVideo.srcObject

      if (
        !(remoteStream instanceof MediaStream)
      ) {
        remoteStream =
          new MediaStream()

        hostVideo.srcObject =
          remoteStream
      }

      const existing =
        remoteStream
          .getTracks()
          .find(
            track =>
              track.id ===
              event.track.id
          )

      if (!existing) {
        remoteStream.addTrack(
          event.track
        )
      }

      hostVideo
        .play()
        .catch(() => {})

      if (
        event.track.kind ===
        'video' &&
        hostPlaceholder
      ) {
        hostPlaceholder.style.display =
          'none'
      }
    }

  const subscribeResult =
    await liveCallFunction({
      action:
        'subscribe',
      sessionId:
        liveGuestViewerSessionId,
      tracks: [
        {
          location: 'remote',
          sessionId:
            liveCurrentStream.session_id,
          trackName:
            'camera'
        },
        {
          location: 'remote',
          sessionId:
            liveCurrentStream.session_id,
          trackName:
            'microphone'
        }
      ]
    })

  const response =
    subscribeResult?.result

  if (
    !response?.sessionDescription
  ) {
    throw new Error(
      'Host-ის ვიდეოს მიღება ვერ მოხერხდა'
    )
  }

  await liveGuestViewerPeerConnection
    .setRemoteDescription(
      response.sessionDescription
    )

  const answer =
    await liveGuestViewerPeerConnection
      .createAnswer()

  await liveGuestViewerPeerConnection
    .setLocalDescription(
      answer
    )

  await liveWaitForIceGathering(
    liveGuestViewerPeerConnection
  )

  const localDescription =
    liveGuestViewerPeerConnection
      .localDescription

  if (!localDescription) {
    throw new Error(
      'Guest viewer SDP ვერ შეიქმნა'
    )
  }

  await liveCallFunction({
    action:
      'renegotiate',
    sessionId:
      liveGuestViewerSessionId,
    sessionDescription:
      localDescription
  })
}

async function liveStartHostGuestViewer(
  request
) {
  if (
    !request?.guest_session_id
  ) {
    return
  }

  if (liveHostGuestViewerForRequest(
    request.id
  )) {
    return
  }

  const sessionResult =
    await liveCallFunction({
      action:
        'create_viewer_session'
    })

  const session =
    sessionResult?.session

  if (!session?.sessionId) {
    throw new Error(
      'Host guest viewer session ვერ შეიქმნა'
    )
  }

  const viewerSessionId =
    session.sessionId

  const peerConnection =
    liveCreatePeerConnection()

  const guestVideoId =
    `live-host-guest-video-${request.id}`

  const guestVideo =
    liveGetElement(
      guestVideoId
    )

  if (!guestVideo) {
    peerConnection.close()
    return
  }

  peerConnection.ontrack =
    event => {
      let remoteStream =
        guestVideo.srcObject

      if (
        !(remoteStream instanceof MediaStream)
      ) {
        remoteStream =
          new MediaStream()

        guestVideo.srcObject =
          remoteStream
      }

      const existing =
        remoteStream
          .getTracks()
          .find(
            track =>
              track.id ===
              event.track.id
          )

      if (!existing) {
        remoteStream.addTrack(
          event.track
        )
      }

      guestVideo
        .play()
        .catch(() => {})
    }

  const subscribeResult =
    await liveCallFunction({
      action:
        'subscribe',
      sessionId:
        viewerSessionId,
      tracks: [
        {
          location: 'remote',
          sessionId:
            request.guest_session_id,
          trackName:
            'guest-camera'
        },
        {
          location: 'remote',
          sessionId:
            request.guest_session_id,
          trackName:
            'guest-microphone'
        }
      ]
    })

  const response =
    subscribeResult?.result

  if (
    !response?.sessionDescription
  ) {
    peerConnection.close()
    return
  }

  await peerConnection
    .setRemoteDescription(
      response.sessionDescription
    )

  const answer =
    await peerConnection
      .createAnswer()

  await peerConnection
    .setLocalDescription(
      answer
    )

  await liveWaitForIceGathering(
    peerConnection
  )

  const localDescription =
    peerConnection
      .localDescription

  if (!localDescription) {
    peerConnection.close()
    return
  }

  await liveCallFunction({
    action:
      'renegotiate',
    sessionId:
      viewerSessionId,
    sessionDescription:
      localDescription
  })

  request._hostViewerSessionId =
    viewerSessionId

  request._hostViewerPeerConnection =
    peerConnection
}

function liveHostGuestViewerForRequest(
  requestId
) {
  return liveHostActiveGuests.find(
    guest =>
      guest.id === requestId &&
      guest._hostViewerPeerConnection
  )
}

function liveStopGuestConnections() {
  if (liveGuestPublishPeerConnection) {
    liveGuestPublishPeerConnection.close()
    liveGuestPublishPeerConnection = null
  }

  if (liveGuestViewerPeerConnection) {
    liveGuestViewerPeerConnection.close()
    liveGuestViewerPeerConnection = null
  }

  if (liveGuestHostPeerConnection) {
    liveGuestHostPeerConnection.close()
    liveGuestHostPeerConnection = null
  }

  liveGuestStream
    ?.getTracks()
    .forEach(track => {
      track.stop()
    })

  liveGuestStream = null
  liveGuestSessionId = null
  liveGuestViewerSessionId = null
  liveGuestHostViewerSessionId = null
  liveGuestTracks = []

  const localVideo =
    liveGetElement(
      'live-guest-local-video'
    )

  const hostVideo =
    liveGetElement(
      'live-guest-host-video'
    )

  if (localVideo) {
    localVideo.pause()
    localVideo.srcObject = null
  }

  if (hostVideo) {
    hostVideo.pause()
    hostVideo.srcObject = null
  }

  liveHideModal(
    'live-guest-modal'
  )
}

async function leaveLiveAsGuest() {
  try {
    if (
      liveCurrentJoinRequest?.id
    ) {
      await liveCallFunction({
        action:
          'cancel_join_request',
        requestId:
          liveCurrentJoinRequest.id
      })
    }
  } catch (error) {
    console.error(
      'Guest leave error:',
      error
    )
  }

  if (liveGuestControlChannel) {
    await window.supabase
      .removeChannel(
        liveGuestControlChannel
      )

    liveGuestControlChannel =
      null
  }

  liveStopGuestConnections()

  liveCurrentJoinRequest =
    null
}

function toggleGuestMicrophone() {
  if (!liveGuestStream) {
    return
  }

  const tracks =
    liveGuestStream
      .getAudioTracks()

  if (!tracks.length) {
    return
  }

  liveGuestMicrophoneEnabled =
    !liveGuestMicrophoneEnabled

  tracks.forEach(track => {
    track.enabled =
      liveGuestMicrophoneEnabled
  })

  liveApplyGuestMicrophoneState()
}

function toggleGuestCamera() {
  if (!liveGuestStream) {
    return
  }

  const tracks =
    liveGuestStream
      .getVideoTracks()

  if (!tracks.length) {
    return
  }

  liveGuestCameraEnabled =
    !liveGuestCameraEnabled

  tracks.forEach(track => {
    track.enabled =
      liveGuestCameraEnabled
  })

  liveApplyGuestCameraState()
}

function liveApplyGuestMicrophoneState() {
  if (liveGuestStream) {
    liveGuestStream
      .getAudioTracks()
      .forEach(track => {
        track.enabled =
          liveGuestMicrophoneEnabled
      })
  }

  const button =
    liveGetElement(
      'live-guest-mic-btn'
    )

  if (button) {
    button.classList.toggle(
      'off',
      !liveGuestMicrophoneEnabled
    )

    button.innerHTML =
      liveGuestMicrophoneEnabled
        ? '<i data-lucide="mic"></i>'
        : '<i data-lucide="mic-off"></i>'
  }

  if (window.lucide) {
    lucide.createIcons()
  }
}

function liveApplyGuestCameraState() {
  if (liveGuestStream) {
    liveGuestStream
      .getVideoTracks()
      .forEach(track => {
        track.enabled =
          liveGuestCameraEnabled
      })
  }

  const button =
    liveGetElement(
      'live-guest-camera-btn'
    )

  const placeholder =
    liveGetElement(
      'live-guest-local-placeholder'
    )

  if (button) {
    button.classList.toggle(
      'off',
      !liveGuestCameraEnabled
    )

    button.innerHTML =
      liveGuestCameraEnabled
        ? '<i data-lucide="video"></i>'
        : '<i data-lucide="video-off"></i>'
  }

  if (placeholder) {
    placeholder.style.display =
      liveGuestCameraEnabled
        ? 'none'
        : 'flex'
  }

  if (window.lucide) {
    lucide.createIcons()
  }
}

async function liveStartGuestControlRealtime(
  requestId
) {
  if (!requestId) {
    return
  }

  if (liveGuestControlChannel) {
    await window.supabase
      .removeChannel(
        liveGuestControlChannel
      )

    liveGuestControlChannel =
      null
  }

  liveGuestControlChannel =
    window.supabase
      .channel(
        `live-guest-control-${requestId}-${Date.now()}`
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'live_join_requests',
          filter:
            `id=eq.${requestId}`
        },
        async payload => {
          const request =
            payload?.new

          if (!request) {
            return
          }

          if (
            request.status ===
            'kicked'
          ) {
            await liveHandleGuestKicked()
            return
          }

          if (
            request.status ===
            'cancelled'
          ) {
            await liveHandleGuestKicked()
            return
          }

          if (
            request.guest_camera_enabled !==
            undefined
          ) {
            liveGuestCameraEnabled =
              request.guest_camera_enabled

            liveApplyGuestCameraState()
          }

          if (
            request.guest_microphone_enabled !==
            undefined
          ) {
            liveGuestMicrophoneEnabled =
              request.guest_microphone_enabled

            liveApplyGuestMicrophoneState()
          }
        }
      )
      .subscribe(
        status => {
          console.log(
            'Guest controls realtime:',
            status
          )
        }
      )
}

async function liveHandleGuestKicked() {
  liveStopGuestConnections()

  if (liveGuestControlChannel) {
    await window.supabase
      .removeChannel(
        liveGuestControlChannel
      )

    liveGuestControlChannel =
      null
  }

  liveCurrentJoinRequest =
    null

  alert(
    'წამყვანმა ლაივიდან გაგთიშა'
  )
}

async function liveStartHostJoinRealtime(
  streamId
) {
  if (!streamId) {
    return
  }

  if (liveJoinChannel) {
    await window.supabase
      .removeChannel(
        liveJoinChannel
      )

    liveJoinChannel =
      null
  }

  const {
    data,
    error
  } = await window.supabase
    .from('live_join_requests')
    .select('*')
    .eq(
      'stream_id',
      streamId
    )
    .order(
      'created_at',
      {
        ascending: true
      }
    )

  if (error) {
    console.error(
      'Live join requests load error:',
      error
    )
  } else {
    liveHostJoinRequests =
      (data || []).filter(
        request =>
          request.status ===
          'pending'
      )

    liveHostActiveGuests =
      (data || []).filter(
        request =>
          request.status ===
          'accepted'
      )
  }

  liveRenderHostJoinRequests()
  liveRenderHostGuests()

  liveJoinChannel =
    window.supabase
      .channel(
        `live-join-requests-${streamId}-${Date.now()}`
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'live_join_requests',
          filter:
            `stream_id=eq.${streamId}`
        },
        async payload => {
          const request =
            payload?.new ||
            payload?.old

          if (
            !request ||
            request.stream_id !==
            streamId
          ) {
            return
          }

          if (
            payload.eventType ===
            'INSERT'
          ) {
            liveHostJoinRequests =
              liveHostJoinRequests.filter(
                item =>
                  item.id !==
                  request.id
              )

            if (
              request.status ===
              'pending'
            ) {
              liveHostJoinRequests.push(
                request
              )

              liveShowJoinRequestToast(
                request
              )
            }
          }

          if (
            payload.eventType ===
            'UPDATE'
          ) {
            liveHostJoinRequests =
              liveHostJoinRequests.filter(
                item =>
                  item.id !==
                  request.id
              )

            liveHostActiveGuests =
              liveHostActiveGuests.filter(
                item =>
                  item.id !==
                  request.id
              )

            if (
              request.status ===
              'pending'
            ) {
              liveHostJoinRequests.push(
                request
              )
            }

            if (
              request.status ===
              'accepted'
            ) {
              liveHostActiveGuests.push(
                request
              )

              setTimeout(
                () => {
                  liveStartHostGuestViewer(
                    request
                  )
                },
                100
              )
            }
          }

          liveRenderHostJoinRequests()
          liveRenderHostGuests()
        }
      )
      .subscribe(
        status => {
          console.log(
            'Live join realtime:',
            status
          )
        }
      )
}

function liveShowJoinRequestToast(
  request
) {
  const toast =
    liveGetElement(
      'live-join-toast'
    )

  const title =
    liveGetElement(
      'live-join-toast-title'
    )

  const text =
    liveGetElement(
      'live-join-toast-text'
    )

  if (!toast) {
    return
  }

  if (title) {
    title.textContent =
      'ახალი მოთხოვნა'
  }

  if (text) {
    text.textContent =
      `${request.viewer_name || 'მომხმარებელი'} სურს ლაივში ჩართვა`
  }

  toast.classList.add(
    'show'
  )

  setTimeout(() => {
    toast.classList.remove(
      'show'
    )
  }, 5000)
}

function liveRenderHostJoinRequests() {
  const container =
    liveGetElement(
      'live-host-join-requests'
    )

  if (!container) {
    return
  }

  container.innerHTML = ''

  if (
    !liveHostJoinRequests.length
  ) {
    return
  }

  liveHostJoinRequests.forEach(
    request => {
      const item =
        document.createElement(
          'div'
        )

      item.className =
        'live-join-request'

      const info =
        document.createElement(
          'div'
        )

      info.className =
        'live-join-request-info'

      const name =
        document.createElement(
          'div'
        )

      name.className =
        'live-join-request-name'

      name.textContent =
        request.viewer_name ||
        'მომხმარებელი'

      const status =
        document.createElement(
          'div'
        )

      status.className =
        'live-join-request-status'

      status.textContent =
        'სურს ლაივში ჩართვა'

      info.appendChild(
        name
      )

      info.appendChild(
        status
      )

      const actions =
        document.createElement(
          'div'
        )

      actions.className =
        'live-join-request-actions'

      const accept =
        document.createElement(
          'button'
        )

      accept.type =
        'button'

      accept.className =
        'live-request-accept'

      accept.title =
        'მიღება'

      accept.innerHTML =
        '<i data-lucide="check"></i>'

      accept.addEventListener(
        'click',
        () => {
          liveRespondJoinRequest(
            request.id,
            'accepted'
          )
        }
      )

      const reject =
        document.createElement(
          'button'
        )

      reject.type =
        'button'

      reject.className =
        'live-request-reject'

      reject.title =
        'უარყოფა'

      reject.innerHTML =
        '<i data-lucide="x"></i>'

      reject.addEventListener(
        'click',
        () => {
          liveRespondJoinRequest(
            request.id,
            'rejected'
          )
        }
      )

      actions.appendChild(
        accept
      )

      actions.appendChild(
        reject
      )

      item.appendChild(
        info
      )

      item.appendChild(
        actions
      )

      container.appendChild(
        item
      )
    }
  )

  if (window.lucide) {
    lucide.createIcons()
  }
}

function liveRenderHostGuests() {
  const container =
    liveGetElement(
      'live-host-active-guests'
    )

  const count =
    liveGetElement(
      'live-guests-count'
    )

  if (count) {
    count.textContent =
      String(
        liveHostActiveGuests.length
      )
  }

  if (!container) {
    return
  }

  container.innerHTML = ''

  liveHostActiveGuests.forEach(
    request => {
      const item =
        document.createElement(
          'div'
        )

      item.className =
        'live-active-guest'

      const header =
        document.createElement(
          'div'
        )

      header.className =
        'live-active-guest-header'

      const name =
        document.createElement(
          'div'
        )

      name.className =
        'live-active-guest-name'

      name.innerHTML =
        `<span></span>${request.viewer_name || 'მომხმარებელი'}`

      header.appendChild(
        name
      )

      const controls =
        document.createElement(
          'div'
        )

      controls.className =
        'live-active-guest-controls'

      const cameraButton =
        document.createElement(
          'button'
        )

      cameraButton.type =
        'button'

      cameraButton.className =
        'live-guest-control'

      cameraButton.innerHTML =
        request.guest_camera_enabled === false
          ? '<i data-lucide="video-off"></i><span>კამერის ჩართვა</span>'
          : '<i data-lucide="video"></i><span>კამერის გამორთვა</span>'

      cameraButton.addEventListener(
        'click',
        () => {
          liveHostControlGuest(
            request.id,
            'camera',
            request.guest_camera_enabled === false
          )
        }
      )

      const micButton =
        document.createElement(
          'button'
        )

      micButton.type =
        'button'

      micButton.className =
        'live-guest-control'

      micButton.innerHTML =
        request.guest_microphone_enabled === false
          ? '<i data-lucide="mic"></i><span>მიკროფონის ჩართვა</span>'
          : '<i data-lucide="mic-off"></i><span>მიკროფონის გამორთვა</span>'

      micButton.addEventListener(
        'click',
        () => {
          liveHostControlGuest(
            request.id,
            'microphone',
            request.guest_microphone_enabled === false
          )
        }
      )

      const kickButton =
        document.createElement(
          'button'
        )

      kickButton.type =
        'button'

      kickButton.className =
        'live-guest-control danger'

      kickButton.innerHTML =
        '<i data-lucide="user-round-x"></i><span>გათიშვა</span>'

      kickButton.addEventListener(
        'click',
        () => {
          liveHostControlGuest(
            request.id,
            'kick',
            false
          )
        }
      )

      controls.appendChild(
        cameraButton
      )

      controls.appendChild(
        micButton
      )

      controls.appendChild(
        kickButton
      )

      const videoWrapper =
        document.createElement(
          'div'
        )

      videoWrapper.className =
        'live-host-guest-video'

      const video =
        document.createElement(
          'video'
        )

      video.id =
        `live-host-guest-video-${request.id}`

      video.autoplay = true
      video.playsInline = true

      videoWrapper.appendChild(
        video
      )

      item.appendChild(
        header
      )

      item.appendChild(
        videoWrapper
      )

      item.appendChild(
        controls
      )

      container.appendChild(
        item
      )

      if (
        request.guest_session_id
      ) {
        setTimeout(
          () => {
            liveStartHostGuestViewer(
              request
            ).catch(error => {
              console.error(
                'Host guest viewer error:',
                error
              )
            })
          },
          50
        )
      }
    }
  )

  if (window.lucide) {
    lucide.createIcons()
  }
}

async function liveRespondJoinRequest(
  requestId,
  status
) {
  try {
    await liveCallFunction({
      action:
        'respond_join_request',
      requestId,
      status
    })

    liveHostJoinRequests =
      liveHostJoinRequests.filter(
        request =>
          request.id !==
          requestId
      )

    liveRenderHostJoinRequests()
  } catch (error) {
    console.error(
      'Join request response error:',
      error
    )

    alert(
      error?.message ||
      'მოთხოვნის დამუშავება ვერ მოხერხდა'
    )
  }
}

async function liveHostControlGuest(requestId, control) {
  try {
    if (!liveCurrentStream?.id) {
      throw new Error('აქტიური ლაივი ვერ მოიძებნა')
    }

    await liveCallFunction({
      action: 'host_guest_control',
      streamId: liveCurrentStream.id,
      requestId,
      control
    })

    await liveRenderHostGuests()
  } catch (error) {
    console.error('Host guest control error:', error)
    toast(error?.message || 'სტუმრის კონტროლი ვერ მოხერხდა.')
  }
}

async function liveCheckStatus() {
  const stream =
    await loadActiveLive()

  if (!stream) {
    return
  }

  if (
    liveCurrentStream &&
    liveCurrentStream.id ===
      stream.id
  ) {
    return
  }

  if (
    liveGetElement(
      'live-viewer-modal'
    )?.classList.contains(
      'active'
    ) ||
    liveGetElement(
      'live-host-modal'
    )?.classList.contains(
      'active'
    ) ||
    liveGetElement(
      'live-guest-modal'
    )?.classList.contains(
      'active'
    )
  ) {
    return
  }

  await showActiveLiveNotification()
}

document.addEventListener(
  'DOMContentLoaded',
  () => {
    livePrepareViewerChat()
    livePrepareHostChat()

    if (window.lucide) {
      lucide.createIcons()
    }

    setTimeout(
      () => {
        liveCheckStatus()
      },
      1800
    )

    setInterval(
      () => {
        liveCheckStatus()
      },
      10000
    )
  }
)

window.openLiveAdminModal =
  openLiveAdminModal

window.closeLiveAdminModal =
  closeLiveAdminModal

window.startLiveStream =
  startLiveStream

window.endLiveStream =
  endLiveStream

window.closeLiveViewer =
  closeLiveViewer

window.openLiveViewer =
  openLiveViewer

window.closeLiveNotification =
  closeLiveNotification

window.openLiveFromNotification =
  openLiveFromNotification

window.toggleLiveMicrophone =
  toggleLiveMicrophone

window.toggleLiveCamera =
  toggleLiveCamera

window.openLiveGuestRequestModal =
  openLiveGuestRequestModal

window.closeLiveGuestRequestModal =
  closeLiveGuestRequestModal

window.sendLiveGuestRequest =
  sendLiveGuestRequest

window.cancelLiveGuestRequest =
  cancelLiveGuestRequest

window.toggleGuestMicrophone =
  toggleGuestMicrophone

window.toggleGuestCamera =
  toggleGuestCamera

window.leaveLiveAsGuest =
  leaveLiveAsGuest


;(() => {
  const db = window.db || window.supabaseClient || window.supabase

  const modal = document.getElementById("update-admin-modal")
  const form = document.getElementById("update-admin-form")
  const titleInput = document.getElementById("update-title-input")
  const messageInput = document.getElementById("update-message-input")
  const status = document.getElementById("update-admin-status")
  const deleteButton = document.getElementById("update-delete-button")
  const panel = document.getElementById("hero-update-panel")
  const heroTitle = document.getElementById("hero-update-title")
  const heroMessage = document.getElementById("hero-update-message")
  const heroDate = document.getElementById("hero-update-date")

  if (!db || !modal || !form || !panel) {
    console.error("Update სისტემა ვერ ჩაიტვირთა. შეამოწმე HTML ელემენტები და Supabase კლიენტი.")
    return
  }

  let currentUpdateId = null
  let typingTimer = null
  let requestInProgress = false

  async function checkAdmin() {
    const { data: { session }, error } = await db.auth.getSession()

    if (error || !session) return false

    const { data, error: adminError } = await db
      .from("admin_users")
      .select("user_id")
      .eq("user_id", session.user.id)
      .maybeSingle()

    return !adminError && Boolean(data)
  }

  async function getLatestUpdate() {
    const { data, error } = await db
      .from("site_updates")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle()

    if (error) throw error

    return data
  }

  

function typeText(element, text, speed = 35) {
  if (typingTimer) {
    clearTimeout(typingTimer)
    typingTimer = null
  }

  let index = 0

  element.textContent = ""
  element.classList.add("hologram-typing")

  function typeNext() {
    if (!element.isConnected) {
      typingTimer = null
      return
    }

    if (index < text.length) {
      element.textContent = text.slice(0, index + 1)
      index++
      typingTimer = setTimeout(typeNext, speed)
      return
    }

    typingTimer = setTimeout(() => {
      index = 0
      element.textContent = ""
      typeNext()
    }, 1800)
  }

  typeNext()
}

  async function renderUpdate(animate = true) {
    const update = await getLatestUpdate()

    if (!update) {
      panel.hidden = true
      currentUpdateId = null
      return
    }

    currentUpdateId = update.id
    panel.hidden = false
    heroTitle.textContent = update.title
    heroDate.textContent = new Date(
      update.updated_at || update.created_at
    ).toLocaleDateString("ka-GE")

    
if (typingTimer) clearTimeout(typingTimer)
typingTimer = null
heroMessage.classList.remove("hologram-typing")
heroMessage.textContent = update.message


    if (window.lucide) {
      window.lucide.createIcons()
    }
  }

  async function openModal() {
    if (requestInProgress) return

    const admin = await checkAdmin()

    if (!admin) {
      if (status) status.textContent = "ეს ბრძანება მხოლოდ ადმინისტრატორს შეუძლია."
      return
    }

    form.reset()
    modal.hidden = false

    if (status) status.textContent = "მონაცემები იტვირთება..."

    if (deleteButton) deleteButton.hidden = true

    try {
      const update = await getLatestUpdate()

      if (update) {
        currentUpdateId = update.id
        titleInput.value = update.title
        messageInput.value = update.message

        if (deleteButton) deleteButton.hidden = false

        status.textContent = "შეგიძლია მიმდინარე განახლება შეცვალო."
      } else {
        currentUpdateId = null
        status.textContent = "შეავსე ველები და გამოაქვეყნე ახალი განახლება."
      }
    } catch (error) {
      console.error("Update load error:", error)
      status.textContent = "მონაცემების ჩატვირთვა ვერ მოხერხდა."
    }
  }

  document.querySelectorAll("[data-update-close]").forEach(element => {
    element.addEventListener("click", () => {
      modal.hidden = true
    })
  })

  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !modal.hidden) {
      modal.hidden = true
    }
  })

  form.addEventListener("submit", async event => {
    event.preventDefault()

    if (requestInProgress) return

    const admin = await checkAdmin()

    if (!admin) {
      status.textContent = "გამოქვეყნების უფლება არ გაქვს."
      return
    }

    const title = titleInput.value.trim()
    const message = messageInput.value.trim()

    if (!title || !message) {
      status.textContent = "შეავსე ორივე ველი."
      return
    }

    requestInProgress = true

    const submitButton = form.querySelector('button[type="submit"]')

    if (submitButton) submitButton.disabled = true

    status.textContent = "განახლება ქვეყნდება..."

    try {
      const existing = await getLatestUpdate()
      let result

      if (existing) {
        result = await db
          .from("site_updates")
          .update({
            title,
            message,
            updated_at: new Date().toISOString()
          })
          .eq("id", existing.id)
      } else {
        result = await db
          .from("site_updates")
          .insert({ title, message })
      }

      if (result.error) throw result.error

      await renderUpdate(true)

      status.textContent = "განახლება წარმატებით გამოქვეყნდა!"
    } catch (error) {
      console.error("Update publish error:", error)
      status.textContent = "გამოქვეყნება ვერ მოხერხდა. შეამოწმე Supabase-ის უფლებები."
    } finally {
      requestInProgress = false
      if (submitButton) submitButton.disabled = false
    }
  })

  deleteButton?.addEventListener("click", async () => {
    if (requestInProgress) return

    if (!confirm("ნამდვილად გსურს მიმდინარე განახლების წაშლა?")) return

    const admin = await checkAdmin()

    if (!admin) {
      status.textContent = "წაშლის უფლება არ გაქვს."
      return
    }

    requestInProgress = true
    deleteButton.disabled = true

    try {
      const update = await getLatestUpdate()

      if (!update) {
        status.textContent = "წასაშლელი განახლება ვერ მოიძებნა."
        return
      }

      const { error } = await db
        .from("site_updates")
        .delete()
        .eq("id", update.id)

      if (error) throw error

      if (typingTimer) clearTimeout(typingTimer)

      panel.hidden = true
      modal.hidden = true
      currentUpdateId = null

      alert("განახლება წაიშალა.")
    } catch (error) {
      console.error("Update delete error:", error)
      status.textContent = "წაშლა ვერ მოხერხდა. შეამოწმე Supabase-ის უფლებები."
    } finally {
      requestInProgress = false
      deleteButton.disabled = false
    }
  })

  const chatForm = document.getElementById("ai-chat-form")
  const chatInput = document.getElementById("ai-chat-input")

  if (chatForm && chatInput) {
    chatForm.addEventListener("submit", async event => {
      if (chatInput.value.trim().toLowerCase() !== "/update") return

      event.preventDefault()
      event.stopImmediatePropagation()

      const admin = await checkAdmin()

      if (!admin) {
        chatInput.value = ""
        alert("განახლების მართვა მხოლოდ ადმინისტრატორს შეუძლია.")
        return
      }

      chatInput.value = ""
      await openModal()
    }, true)
  }

  renderUpdate(true).catch(error => {
    console.error("Update initial load error:", error)
  })

  setInterval(() => {
    if (document.visibilityState === "visible") {
      renderUpdate(false).catch(error => {
        console.error("Update refresh error:", error)
      })
    }
  }, 15000)
})()


;(() => {
  const modal = document.getElementById("active-countdown")

  if (!modal) return

  let audioContext = null
  let soundEnabled = true
  let lastSecond = null
  let audioUnlocked = false

  function getAudioContext() {
    if (!audioContext) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext

      if (!AudioContextClass) return null

      audioContext = new AudioContextClass()
    }

    return audioContext
  }

  async function unlockAudio() {
    try {
      const context = getAudioContext()

      if (!context) return

      if (context.state === "suspended") {
        await context.resume()
      }

      audioUnlocked = context.state === "running"
    } catch {
      audioUnlocked = false
    }
  }

 

const tickSound = new Audio("/sounds/tick.mp3")
tickSound.preload = "auto"
tickSound.volume = 1

function playTick() {
  if (!soundEnabled || !audioUnlocked) return

  tickSound.currentTime = 0
  tickSound.play().catch(() => {})
}


  function isCountdownVisible() {
    return !modal.hidden && getComputedStyle(modal).display !== "none"
  }

  function checkCountdown() {
    if (!isCountdownVisible()) {
      lastSecond = null
      return
    }

    const secondsElement = document.getElementById("countdown-seconds")
    const seconds = secondsElement?.textContent.trim()

    if (!seconds || !/^\d+$/.test(seconds)) return

    if (seconds !== lastSecond) {
      lastSecond = seconds
      playTick()
    }
  }

  document.addEventListener("pointerdown", unlockAudio, { passive: true })
  document.addEventListener("keydown", unlockAudio)

  const observer = new MutationObserver(checkCountdown)

  observer.observe(modal, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden", "class", "style"]
  })

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") {
      lastSecond = null
    }
  })

  const audioCheckTimer = setInterval(() => {
    if (document.visibilityState === "visible") {
      checkCountdown()
    }
  }, 200)

  window.addEventListener("pagehide", () => {
    clearInterval(audioCheckTimer)
    observer.disconnect()

    if (audioContext && audioContext.state !== "closed") {
      audioContext.close()
    }
  })
})()


{
  const musicButton = document.getElementById("site-music-toggle")
  const musicIcon = document.getElementById("site-music-icon")
  const musicText = document.getElementById("site-music-text")
  const countdownModal = document.getElementById("countdown-modal")

  if (musicButton && musicIcon && musicText) {
    let audioContext
    let masterGain
    let melodyTimer
    let noteIndex = 0
    let musicEnabled = localStorage.getItem("arduinoHubMusic") !== "off"



    
function countdownIsOpen() {
  const modal = document.getElementById("countdown-modal")

  if (!modal) return false

  return modal.getClientRects().length > 0 &&
    getComputedStyle(modal).display !== "none" &&
    getComputedStyle(modal).visibility !== "hidden"
}


    function updateMusicButton() {
      musicIcon.textContent = musicEnabled ? "🔊" : "🔇"
      musicText.textContent = musicEnabled ? "გააჩუმე მუსიკა" : "ჩართე მუსიკა"
      musicButton.setAttribute("aria-pressed", String(!musicEnabled))
    }

    function playNote(frequency) {
      if (backgroundMusicBlocked) return
      if (!audioContext || !masterGain || audioContext.state !== "running") return

      const oscillator = audioContext.createOscillator()
      const noteGain = audioContext.createGain()
      const now = audioContext.currentTime

      oscillator.type = "triangle"
      oscillator.frequency.setValueAtTime(frequency, now)

      noteGain.gain.setValueAtTime(0.0001, now)
      noteGain.gain.exponentialRampToValueAtTime(0.12, now + 0.025)
      noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24)

      oscillator.connect(noteGain)
      noteGain.connect(masterGain)

      oscillator.start(now)
      oscillator.stop(now + 0.26)
    }

    async function startMusic() {
      if (!musicEnabled || countdownIsOpen()) {
        stopMelody()
        return
      }

      try {
        if (!audioContext) {
          audioContext = new (window.AudioContext || window.webkitAudioContext)()
          masterGain = audioContext.createGain()
          masterGain.gain.value = 0.35
          masterGain.connect(audioContext.destination)
        }

        if (audioContext.state === "suspended") {
          await audioContext.resume()
        }

        if (melodyTimer || !musicEnabled || countdownIsOpen()) return

        playNote(melody[noteIndex])
        noteIndex = (noteIndex + 1) % melody.length

        melodyTimer = setInterval(() => {
          if (!musicEnabled || countdownIsOpen()) {
            stopMelody()
            return
          }

          playNote(melody[noteIndex])
          noteIndex = (noteIndex + 1) % melody.length
        }, 280)
      } catch (error) {
        console.log("Music could not start")
      }
    }

    function stopMelody() {
      if (melodyTimer) {
        clearInterval(melodyTimer)
        melodyTimer = null
      }
    }

    function checkMusic() {
      if (countdownIsOpen()) {
        stopMelody()
      } else if (musicEnabled && audioContext && audioContext.state === "running") {
        startMusic()
      }
    }

    function unlockMusic() {
      if (musicEnabled && !countdownIsOpen()) {
        startMusic()
      }
    }

    musicButton.addEventListener("click", async () => {
      musicEnabled = !musicEnabled
      localStorage.setItem("arduinoHubMusic", musicEnabled ? "on" : "off")
      updateMusicButton()

      if (musicEnabled) {
        await startMusic()
      } else {
        stopMelody()
      }
    })

    document.addEventListener("pointerdown", event => {
      if (event.target.closest("#site-music-toggle")) return
      unlockMusic()
    })

    document.addEventListener("keydown", unlockMusic)

    updateMusicButton()

    setInterval(checkMusic, 300)
  }
}


{
  const button = document.getElementById("site-music-toggle")
  const results = document.getElementById("music-search-results")
  const apiKey = "AIzaSyCLisbrpDpdkFW3CDWTKABFmcyjvkemhgg"
  const modal = document.getElementById("music-modal")
  const form = document.getElementById("music-form")
  const input = document.getElementById("music-url")
  const player = document.getElementById("music-youtube-player")
  const placeholder = document.getElementById("music-player-placeholder")
  const status = document.getElementById("music-status")
  const stopButton = document.getElementById("music-stop")

  if (button && modal && form && input && player && placeholder && status && stopButton && results) {
    let currentVideoId = ""
    let countdownPaused = false
    let resumeAfterCountdown = false

    function getVideoId(value) {
      try {
        const url = new URL(value)
        const host = url.hostname.replace(/^www\./, "")
        let id = ""

        if (host === "youtu.be") {
          id = url.pathname.split("/").filter(Boolean)[0] || ""
        } else if (
          host === "youtube.com" ||
          host === "m.youtube.com" ||
          host === "music.youtube.com" ||
          host === "youtube-nocookie.com"
        ) {
          if (url.pathname === "/watch") {
            id = url.searchParams.get("v") || ""
          } else {
            const match = url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)
            id = match ? match[1] : ""
          }
        }

        return /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : ""
      } catch {
        return ""
      }
    }

    function countdownIsOpen() {
      const countdown = document.getElementById("countdown-modal")

      if (!countdown) return false

      const style = getComputedStyle(countdown)

      return countdown.getClientRects().length > 0 &&
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        Number(style.opacity) !== 0
    }

    function sendPlayerCommand(command) {
      if (!player.contentWindow || !currentVideoId) return

      player.contentWindow.postMessage(
        JSON.stringify({
          event: "command",
          func: command,
          args: []
        }),
        "https://www.youtube.com"
      )
    }

    function pauseForCountdown() {
      if (!currentVideoId || countdownPaused) return

      countdownPaused = true
      resumeAfterCountdown = true
      sendPlayerCommand("pauseVideo")
    }

    function syncCountdown() {
      if (countdownIsOpen()) {
        pauseForCountdown()
        return
      }

      if (countdownPaused) {
        countdownPaused = false

        if (resumeAfterCountdown && currentVideoId) {
          sendPlayerCommand("playVideo")
        }

        resumeAfterCountdown = false
      }
    }

    function openModal() {
      modal.classList.add("is-open")
      modal.setAttribute("aria-hidden", "false")
      document.body.style.overflow = "hidden"

      if (window.lucide) {
        window.lucide.createIcons()
      }
    }

    function closeModal() {
      modal.classList.remove("is-open")
      modal.setAttribute("aria-hidden", "true")
      document.body.style.overflow = ""
    }

    button.addEventListener("click", openModal)

    modal.querySelectorAll("[data-music-close]").forEach(element => {
      element.addEventListener("click", closeModal)
    })

    document.addEventListener("keydown", event => {
      if (event.key === "Escape" && modal.classList.contains("is-open")) {
        closeModal()
      }
    })

    
form.addEventListener("submit", async event => {
  event.preventDefault()

  if (countdownIsOpen()) {
    status.textContent = "Countdown-ის დასრულების შემდეგ შეძლებ მუსიკის ჩართვას"
    return
  }

  const query = input.value.trim()

  if (!query) {
    status.textContent = "ჩაწერე სიმღერის სახელი ან შემსრულებელი"
    return
  }

  results.replaceChildren()
  status.textContent = "ვეძებ სიმღერებს..."

  try {
    const response = await fetch(
      "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=6&q=" +
      encodeURIComponent(query) +
      "&key=" +
      encodeURIComponent(apiKey)
    )

    const data = await response.json()

    if (!response.ok) {
      throw new Error(data.error?.message || "ძიება ვერ შესრულდა")
    }

    if (!data.items || data.items.length === 0) {
      status.textContent = "სიმღერები ვერ მოიძებნა. სცადე სხვა სიტყვები."
      return
    }

    data.items.forEach(item => {
      const videoId = item.id.videoId
      const title = item.snippet.title
      const thumbnail = item.snippet.thumbnails.medium?.url

      if (!videoId) return

      const result = document.createElement("button")
      result.type = "button"
      result.className = "music-result"

      const image = document.createElement("img")
      image.src = thumbnail || ""
      image.alt = ""
      image.loading = "lazy"

      const titleElement = document.createElement("span")
      titleElement.textContent = title

      result.append(image, titleElement)

      result.addEventListener("click", () => {
        if (countdownIsOpen()) {
          status.textContent = "Countdown-ის დასრულების შემდეგ შეძლებ მუსიკის ჩართვას"
          return
        }

        currentVideoId = videoId
        countdownPaused = false
        resumeAfterCountdown = false

        player.src = "https://www.youtube.com/embed/" + videoId +
          "?autoplay=1&enablejsapi=1&playsinline=1"

        placeholder.classList.add("is-hidden")
        status.textContent = "არჩეულია: " + title

        if (window.lucide) {
          window.lucide.createIcons()
        }
      })

      results.appendChild(result)
    })

    status.textContent = "აირჩიე სასურველი სიმღერა"
  } catch (error) {
    status.textContent = "ძიების შეცდომა: " + error.message
  }
})

    
    stopButton.addEventListener("click", () => {
      currentVideoId = ""
      countdownPaused = false
      resumeAfterCountdown = false
      player.src = ""
      placeholder.classList.remove("is-hidden")
      status.textContent = "მუსიკა გაჩერებულია"
    })

    setInterval(syncCountdown, 300)
  }
}

const iphoneInstallButton = document.getElementById("iphone-install-button")
const iphoneInstallModal = document.getElementById("iphone-install-modal")
const iphoneInstallClose = document.getElementById("iphone-install-close")
const iphoneInstallDone = document.getElementById("iphone-install-done")

function openIphoneInstallModal() {
  iphoneInstallModal.hidden = false
  document.body.classList.add("iphone-install-open")

  if (window.lucide) {
    window.lucide.createIcons()
  }
}

function closeIphoneInstallModal() {
  iphoneInstallModal.hidden = true
  document.body.classList.remove("iphone-install-open")
}

iphoneInstallButton?.addEventListener("click", openIphoneInstallModal)
iphoneInstallClose?.addEventListener("click", closeIphoneInstallModal)
iphoneInstallDone?.addEventListener("click", closeIphoneInstallModal)

iphoneInstallModal?.addEventListener("click", event => {
  if (event.target === iphoneInstallModal) {
    closeIphoneInstallModal()
  }
})

document.addEventListener("keydown", event => {
  if (event.key === "Escape" && iphoneInstallModal && !iphoneInstallModal.hidden) {
    closeIphoneInstallModal()
  }
})




async function updateLoginButton() {
  const button = document.getElementById('nav-login-button')

  if (!button || !db) return

  const { data: { session } } = await db.auth.getSession()

  if (!session) {
    button.href = 'login.html'
    button.innerHTML = 'შესვლა <i data-lucide="shield"></i>'
  } else {
    button.href = 'account.html'
    button.innerHTML = 'ჩემი ანგარიში <i data-lucide="user-round"></i>'
  }

  if (window.lucide) {
    window.lucide.createIcons()
  }
}

updateLoginButton()

if (db) {
  db.auth.onAuthStateChange(() => {
    setTimeout(() => {
      updateLoginButton()
    }, 0)
  })
  
}





const pollSystemStyle = document.createElement('style')

pollSystemStyle.textContent = `
#poll-system-root {
  position: relative;
  z-index: 99999;
  font-family: Inter, sans-serif;
  color: #d9ffe6;
}

.poll-overlay {
  position: fixed;
  inset: 0;
  z-index: 99999;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
  background: rgba(0, 8, 4, .88);
  backdrop-filter: blur(10px);
}

.poll-panel {
  width: min(540px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  padding: 26px;
  border: 1px solid rgba(0, 255, 102, .35);
  border-radius: 18px;
  background: linear-gradient(145deg, #071b10, #020a05);
  box-shadow: 0 0 35px rgba(0, 255, 102, .13);
}

.poll-heading {
  color: #5dffa0;
  font-size: 21px;
  font-weight: 800;
  margin-bottom: 8px;
}

.poll-subtitle {
  color: #8eaa98;
  font-size: 13px;
  margin-bottom: 22px;
}

.poll-label {
  display: block;
  color: #9cebb7;
  font-size: 13px;
  margin: 16px 0 8px;
}

.poll-input, .poll-select {
  width: 100%;
  box-sizing: border-box;
  padding: 12px 14px;
  color: #e5ffed;
  background: #031109;
  border: 1px solid #174d2b;
  border-radius: 9px;
  outline: none;
}

.poll-input:focus, .poll-select:focus {
  border-color: #00ff66;
  box-shadow: 0 0 10px rgba(0,255,102,.12);
}

.poll-option-row {
  display: flex;
  gap: 8px;
  margin-bottom: 9px;
}

.poll-option-row .poll-input {
  flex: 1;
}

.poll-button {
  padding: 11px 16px;
  border: 1px solid #00b94b;
  border-radius: 9px;
  color: #031108;
  background: #00e65c;
  font-weight: 800;
  cursor: pointer;
  transition: .2s;
}

.poll-button:hover {
  background: #5dffa0;
  box-shadow: 0 0 18px rgba(0,255,102,.3);
}

.poll-button:disabled {
  opacity: .5;
  cursor: not-allowed;
}

.poll-button-secondary {
  color: #a8ffc2;
  background: #092014;
  border-color: #205d36;
}

.poll-button-danger {
  color: #ffb4b4;
  background: #250d0d;
  border-color: #783333;
}

.poll-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 9px;
  margin-top: 20px;
}

.poll-vote-option {
  display: block;
  width: 100%;
  text-align: left;
  margin: 10px 0;
  padding: 14px;
  border: 1px solid #174d2b;
  border-radius: 10px;
  background: #06170d;
  color: #d9ffe6;
  cursor: pointer;
  transition: .2s;
}

.poll-vote-option:hover {
  border-color: #00ff66;
  background: #0b2816;
}

.poll-result {
  margin: 13px 0;
}

.poll-result-top {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 7px;
  font-size: 13px;
}

.poll-result-track {
  height: 9px;
  overflow: hidden;
  border-radius: 20px;
  background: #102619;
}

.poll-result-fill {
  height: 100%;
  border-radius: 20px;
  background: linear-gradient(90deg, #00a83e, #5dffa0);
  transition: width .7s ease;
}

.poll-small {
  color: #82a88f;
  font-size: 12px;
}

.poll-close {
  float: right;
  border: 0;
  background: transparent;
  color: #9cebb7;
  font-size: 23px;
  cursor: pointer;
}

.poll-status {
  display: inline-block;
  padding: 5px 9px;
  border: 1px solid #176b37;
  border-radius: 20px;
  color: #5dffa0;
  font-size: 11px;
  margin-bottom: 13px;
}

@media(max-width: 480px) {
  .poll-panel {
    padding: 19px;
  }

  .poll-heading {
    font-size: 19px;
  }
}
`

document.head.appendChild(pollSystemStyle)

const pollRoot = document.createElement('div')
pollRoot.id = 'poll-system-root'
document.body.appendChild(pollRoot)

let pollOptionsCount = 2
let pollCurrentList = []
let pollQueue = []
let pollCurrentIndex = 0

function pollEscape(value) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#039;'
  })[character])
}

function pollNotify(message) {
  if (typeof toast === 'function') {
    toast(message)
  } else {
    alert(message)
  }
}

function pollClose() {
  pollRoot.innerHTML = ''
}

function pollShow(content) {
  pollRoot.innerHTML = `
    <div class="poll-overlay">
      <div class="poll-panel">
        ${content}
      </div>
    </div>
  `

  const overlay = pollRoot.querySelector('.poll-overlay')

  overlay.addEventListener('click', event => {
    if (event.target === overlay) pollClose()
  })

  pollRoot.querySelector('.poll-close')?.addEventListener('click', pollClose)
}

async function pollGetData() {
  if (!db) return []

  const { data, error } = await db.rpc('get_polls')

  if (error) {
    console.error('Poll loading error:', error)
    pollNotify('გამოკითხვების ჩატვირთვა ვერ მოხერხდა')
    return []
  }

  return Array.isArray(data) ? data : []
}

function pollRenderResults(poll) {
  const options = poll.options || []
  const totalVotes = options.reduce((sum, option) => sum + Number(option.votes || 0), 0)

  const highest = Math.max(0, ...options.map(option => Number(option.votes || 0)))
  const winners = options.filter(option => Number(option.votes || 0) === highest && highest > 0)

  const winnerText = winners.length
    ? winners.map(option => pollEscape(option.option_text)).join(', ')
    : 'ჯერ ხმები არ არის'

  pollShow(`
    <button class="poll-close" aria-label="დახურვა">×</button>
    <div class="poll-status">${poll.status === 'active' ? 'აქტიური გამოკითხვა' : 'დასრულებული გამოკითხვა'}</div>
    <div class="poll-heading">${pollEscape(poll.question)}</div>
    <div class="poll-subtitle">გამოკითხვის შედეგები</div>

    ${options.map(option => `
      <div class="poll-result">
        <div class="poll-result-top">
          <span>${pollEscape(option.option_text)}</span>
          <strong>${Number(option.percentage || 0)}%</strong>
        </div>
        <div class="poll-result-track">
          <div class="poll-result-fill" style="width:${Math.max(0, Math.min(100, Number(option.percentage || 0)))}%"></div>
        </div>
        <div class="poll-small">${Number(option.votes || 0)} ხმა</div>
      </div>
    `).join('')}

    <div class="poll-subtitle" style="margin-top:20px">
      სულ ხმები: ${totalVotes}
      <br>
      ლიდერი: ${winnerText}
    </div>

    <div class="poll-actions">
      <button class="poll-button poll-button-secondary" id="poll-results-close">დახურვა</button>
    </div>
  `)

  document.getElementById('poll-results-close')?.addEventListener('click', pollClose)
}

function pollRenderQuestion(poll) {
  pollShow(`
    <button class="poll-close" aria-label="დახურვა">×</button>
    <div class="poll-status">ARDUINOHUB POLL SYSTEM</div>
    <div class="poll-heading">${pollEscape(poll.question)}</div>
    <div class="poll-subtitle">აირჩიე ერთი პასუხი</div>

    ${(poll.options || []).map(option => `
      <button class="poll-vote-option" data-option-id="${pollEscape(option.id)}">
        ${pollEscape(option.option_text)}
      </button>
    `).join('')}

    <div class="poll-small">ხმის შეცვლა შეუძლებელია</div>
  `)

  pollRoot.querySelectorAll('[data-option-id]').forEach(button => {
    button.addEventListener('click', () => {
      pollCastVote(poll.id, button.dataset.optionId)
    })
  })
}

async function pollCastVote(pollId, optionId) {
  const { data: sessionData } = await db.auth.getSession()
  const session = sessionData?.session

  if (!session) {
    location.href = 'login.html'
    return
  }

  pollRoot.querySelectorAll('[data-option-id]').forEach(button => {
    button.disabled = true
  })

  const { error } = await db.rpc('cast_poll_vote', {
    p_poll_id: pollId,
    p_option_id: optionId
  })

  if (error) {
    console.error('Poll vote error:', error)
    pollNotify(error.message.includes('უკვე მიეცი ხმა')
      ? 'ამ გამოკითხვაში უკვე მიცემული გაქვს ხმა'
      : error.message)
    await pollLoadAndShow()
    return
  }

  pollNotify('შენი ხმა წარმატებით დაფიქსირდა')

  const polls = await pollGetData()
  const updatedPoll = polls.find(item => item.id === pollId)

  if (updatedPoll) {
    pollRenderResults(updatedPoll)
  } else {
    pollClose()
  }
}

async function pollLoadAndShow() {
  const polls = await pollGetData()
  pollCurrentList = polls

  const activePolls = polls.filter(poll =>
    poll.status === 'active' && !poll.has_voted
  )

  if (activePolls.length) {
    pollQueue = activePolls
    pollCurrentIndex = 0
    pollRenderQuestion(pollQueue[0])
  }
}

function pollRenderBuilder() {
  pollOptionsCount = 2

  pollShow(`
    <button class="poll-close" aria-label="დახურვა">×</button>
    <div class="poll-status">ADMIN CONTROL PANEL</div>
    <div class="poll-heading">ახალი გამოკითხვის შექმნა</div>
    <div class="poll-subtitle">შექმენი ახალი გამოკითხვა ArduinoHub-ზე</div>

    <label class="poll-label">გამოკითხვის კითხვა</label>
    <input class="poll-input" id="poll-question-input" maxlength="300" placeholder="მაგალითად: რომელი პროექტი მოგწონთ?">

    <label class="poll-label">პასუხების ვარიანტები</label>
    <div id="poll-options-container">
      <div class="poll-option-row">
        <input class="poll-input" maxlength="200" placeholder="პასუხი 1">
      </div>
      <div class="poll-option-row">
        <input class="poll-input" maxlength="200" placeholder="პასუხი 2">
      </div>
    </div>

    <button class="poll-button poll-button-secondary" id="poll-add-option">+ პასუხის დამატება</button>

    <label class="poll-label">გამოკითხვის ხანგრძლივობა</label>
    <select class="poll-select" id="poll-duration">
      <option value="1">1 დღე</option>
      <option value="3">3 დღე</option>
      <option value="7" selected>7 დღე</option>
      <option value="14">14 დღე</option>
      <option value="30">30 დღე</option>
      <option value="custom">საკუთარი ხანგრძლივობა</option>
    </select>

    <input class="poll-input" id="poll-custom-duration" type="number" min="1" max="365" placeholder="დღეების რაოდენობა" style="display:none;margin-top:10px">

    <div class="poll-actions">
      <button class="poll-button" id="poll-publish">გამოქვეყნება</button>
      <button class="poll-button poll-button-secondary" id="poll-preview">წინასწარი ნახვა</button>
    </div>
  `)

  const optionsContainer = document.getElementById('poll-options-container')
  const addButton = document.getElementById('poll-add-option')
  const durationSelect = document.getElementById('poll-duration')
  const customDuration = document.getElementById('poll-custom-duration')

  addButton.addEventListener('click', () => {
    if (pollOptionsCount >= 10) {
      pollNotify('მაქსიმუმ 10 პასუხის დამატება შეგიძლია')
      return
    }

    pollOptionsCount++

    const row = document.createElement('div')
    row.className = 'poll-option-row'
    row.innerHTML = `
      <input class="poll-input" maxlength="200" placeholder="პასუხი ${pollOptionsCount}">
      <button class="poll-button poll-button-danger" type="button">×</button>
    `

    row.querySelector('button').addEventListener('click', () => {
      row.remove()
      pollOptionsCount--
    })

    optionsContainer.appendChild(row)
  })

  durationSelect.addEventListener('change', () => {
    customDuration.style.display = durationSelect.value === 'custom' ? 'block' : 'none'
  })

  document.getElementById('poll-preview').addEventListener('click', () => {
    const question = document.getElementById('poll-question-input').value.trim()
    const options = [...optionsContainer.querySelectorAll('input')].map(input => input.value.trim()).filter(Boolean)

    if (!question || options.length < 2) {
      pollNotify('შეავსე კითხვა და მინიმუმ ორი პასუხი')
      return
    }

    pollShow(`
      <button class="poll-close" aria-label="დახურვა">×</button>
      <div class="poll-status">PREVIEW</div>
      <div class="poll-heading">${pollEscape(question)}</div>
      <div class="poll-subtitle">ასე გამოჩნდება გამოკითხვა მომხმარებლებისთვის</div>
      ${options.map(option => `
        <div class="poll-vote-option">${pollEscape(option)}</div>
      `).join('')}
      <div class="poll-actions">
        <button class="poll-button poll-button-secondary" id="poll-back-builder">უკან დაბრუნება</button>
      </div>
    `)

    document.getElementById('poll-back-builder')?.addEventListener('click', pollRenderBuilder)
  })

  document.getElementById('poll-publish').addEventListener('click', async () => {
    const question = document.getElementById('poll-question-input').value.trim()
    const options = [...optionsContainer.querySelectorAll('input')].map(input => input.value.trim())
    const duration = durationSelect.value === 'custom'
      ? Number(customDuration.value)
      : Number(durationSelect.value)

    if (question.length < 3) {
      pollNotify('კითხვა მინიმუმ 3 სიმბოლოს უნდა შეიცავდეს')
      return
    }

    if (options.length < 2 || options.length > 10 || options.some(option => !option)) {
      pollNotify('შეავსე ყველა პასუხი')
      return
    }

    if (new Set(options.map(option => option.toLowerCase())).size !== options.length) {
      pollNotify('ერთნაირი პასუხების დამატება არ შეიძლება')
      return
    }

    if (!Number.isInteger(duration) || duration < 1 || duration > 365) {
      pollNotify('აირჩიე ხანგრძლივობა 1-დან 365 დღემდე')
      return
    }

    const publishButton = document.getElementById('poll-publish')
    publishButton.disabled = true
    publishButton.textContent = 'იქმნება...'

    const { error } = await db.rpc('create_poll', {
      p_question: question,
      p_options: options,
      p_duration_days: duration
    })

    if (error) {
      console.error('Poll creation error:', error)
      pollNotify(error.message)
      publishButton.disabled = false
      publishButton.textContent = 'გამოქვეყნება'
      return
    }

    pollNotify('გამოკითხვა წარმატებით გამოქვეყნდა')
    pollClose()
    await pollLoadAndShow()
  })
}

async function pollOpenBuilder() {
  if (!db) {
    pollNotify('Supabase კავშირი მიუწვდომელია')
    return
  }

  const { data } = await db.auth.getSession()
  const user = data?.session?.user

  if (!user || !(await isAdmin(user))) {
    pollNotify('ამ მოქმედებისთვის ადმინისტრატორის უფლებებია საჭირო')
    return
  }

  pollRenderBuilder()
}

async function pollCancelActive() {
  const { data } = await db.auth.getSession()
  const user = data?.session?.user

  if (!user || !(await isAdmin(user))) {
    pollNotify('ამ მოქმედებისთვის ადმინისტრატორის უფლებებია საჭირო')
    return
  }

  const confirmed = confirm('ნამდვილად გსურს ყველა აქტიური გამოკითხვის გაუქმება? დასრულებული გამოკითხვები შენარჩუნდება.')

  if (!confirmed) return

  const { error, count } = await db
    .from('polls')
    .update({ status: 'cancelled' })
    .eq('status', 'active')

  if (error) {
    console.error('Poll cancellation error:', error)
    pollNotify('გამოკითხვების გაუქმება ვერ მოხერხდა')
    return
  }

  pollClose()
  pollNotify('აქტიური გამოკითხვები გაუქმებულია')
}


async function pollShowInfo() {
  if (!db) return

  const { data, error } = await db.rpc('get_poll_vote_details')

  if (error) {
    console.error('Poll info error:', error)

    pollShow(`
      <button class="poll-close">✕</button>
      <div class="poll-heading">POLL ANALYTICS</div>
      <div class="poll-subtitle">მონაცემების ჩატვირთვა ვერ მოხერხდა</div>
    `)

    return
  }

  const votes = Array.isArray(data) ? data : []

  if (!votes.length) {
    pollShow(`
      <button class="poll-close">✕</button>
      <div class="poll-heading">POLL ANALYTICS</div>
      <div class="poll-subtitle">აქტიურ გამოკითხვაში ხმები ჯერ არ არის</div>
    `)

    return
  }

  const polls = new Map()

  votes.forEach(vote => {
    if (!polls.has(vote.poll_id)) {
      polls.set(vote.poll_id, {
        question: vote.question,
        votes: []
      })
    }

    polls.get(vote.poll_id).votes.push(vote)
  })

  const content = Array.from(polls.values()).map((poll, index) => {
    const totalVotes = poll.votes.length

    const optionCounts = {}

    poll.votes.forEach(vote => {
      optionCounts[vote.option_text] =
        (optionCounts[vote.option_text] || 0) + 1
    })

    return `
      <div class="poll-status">
        ACTIVE POLL #${index + 1}
      </div>

      <div class="poll-heading">
        ${pollEscape(poll.question)}
      </div>

      <div class="poll-subtitle">
        სულ ხმები: ${totalVotes}
      </div>

      ${Object.entries(optionCounts).map(([option, count]) => {
        const percent = Math.round(count / totalVotes * 100)

        return `
          <div class="poll-label">
            ${pollEscape(option)}
          </div>

          <div style="background:#14231e;height:9px;border-radius:10px;overflow:hidden;margin:8px 0">
            <div style="height:100%;width:${percent}%;background:#22d395;border-radius:10px"></div>
          </div>

          <div class="poll-subtitle">
            ${count} ხმა · ${percent}%
          </div>
        `
      }).join('')}

      <div class="poll-status" style="margin-top:20px">
        VOTER DETAILS
      </div>

      ${poll.votes.map(vote => `
        <div style="background:#0b1713;border:1px solid #22d39533;border-radius:10px;padding:12px;margin:9px 0">
          <div style="color:#22d395;font-weight:700">
            ${pollEscape(vote.voter_name)}
          </div>

          <div style="margin-top:5px">
            ხმა მისცა: <strong>${pollEscape(vote.option_text)}</strong>
          </div>

          <div class="poll-subtitle" style="margin-top:6px">
            ${new Date(vote.created_at).toLocaleString('ka-GE')}
          </div>
        </div>
      `).join('')}
    `
  }).join('<hr style="border-color:#22d39533;margin:20px 0">')

  pollShow(`
    <button class="poll-close">✕</button>
    <div class="poll-heading">POLL ANALYTICS</div>
    <div class="poll-subtitle">გამოკითხვების სრული სტატისტიკა</div>
    ${content}
  `)
}

async function pollInit() {
  pollInitCommands()

  if (!db) return

  const { data } = await db.auth.getSession()

  if (!data?.session) {
    await pollLoadAndShow()
    return
  }

  await pollLoadAndShow()
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', pollInit, { once: true })
} else {
  pollInit()
}


function pollInitCommands() {
  const form = document.getElementById('ai-chat-form')
  const input = document.getElementById('ai-chat-input')

  if (!form || !input || form.dataset.pollCommandsReady) return

  form.dataset.pollCommandsReady = 'true'

  document.addEventListener('submit', async event => {
    if (event.target !== form) return

    const command = input.value.trim().toLowerCase()

    if (!['/poll', '/polldel', '/pollinfo'].includes(command)) return

    event.preventDefault()
    event.stopImmediatePropagation()

    input.value = ''

    if (command === '/poll') {
      await pollOpenBuilder()
    } else if (command === '/polldel') {
      await pollCancelActive()
    } else {
      await pollShowInfo()
    }
  }, true)
}
