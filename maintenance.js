
/* =========================================================
   ArduinoHub — Maintenance Mode v2
   Independent maintenance system
   Commands: /system and /systemoff
   Supabase + Realtime
========================================================= */

(() => {
  'use strict'

  if (window.__arduinoHubMaintenance) return
  window.__arduinoHubMaintenance = true

  const MODE_ID = 'maintenance'
  const CACHE_KEY = 'arduinohub_maintenance_mode'
  const LOGIN_URL = 'login.html'

  const scriptElement =
    document.currentScript ||
    document.querySelector('script[src*="maintenance.js"]')

  const BASE_URL = scriptElement?.src || location.href

  let enabled = false
  let isAdmin = false
  let channel = null
  let clientPromise = null
  let toastTimer = null

  /* ---------- Supabase ---------- */

  function getClient() {
    if (
      window.supabase &&
      typeof window.supabase.from === 'function' &&
      typeof window.supabase.rpc === 'function'
    ) {
      return Promise.resolve(window.supabase)
    }

    if (!clientPromise) {
      clientPromise = (async () => {
        try {
          const cfg = await import(
            new URL('./supabase-config.js', BASE_URL).href
          )

          if (!cfg.supabaseIsConfigured) return null

          const lib = await import(
            'https://esm.sh/@supabase/supabase-js@2'
          )

          return lib.createClient(
            cfg.SUPABASE_URL,
            cfg.SUPABASE_ANON_KEY,
            {
              auth: {
                persistSession: true,
                autoRefreshToken: true
              }
            }
          )
        } catch (err) {
          console.warn(
            '[Maintenance] Supabase კავშირის შეცდომა:',
            err
          )

          return null
        }
      })()
    }

    return clientPromise
  }

  /* ---------- Storage ---------- */

  const lsGet = key => {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  const lsSet = (key, value) => {
    try {
      localStorage.setItem(key, value)
    } catch {}
  }

  /* ---------- გვერდების გამონაკლისები ---------- */

  function isExempt() {
    const page = document.body?.dataset?.page || ''

    if (/^(login|admin|reset)$/i.test(page)) {
      return true
    }

    const path = location.pathname.replace(/\/+$/, '')

    return /(?:^|\/)(?:login|admin|reset[^/]*)(?:\.html)?$/i.test(path)
  }

  /* ---------- შეტყობინებები ---------- */

  function toast(message) {
    let el = document.getElementById('maintenance-toast')

    if (!el) {
      el = document.createElement('div')
      el.id = 'maintenance-toast'
      document.body.appendChild(el)
    }

    el.textContent = message

    requestAnimationFrame(() => {
      el.classList.add('show')
    })

    clearTimeout(toastTimer)

    toastTimer = setTimeout(() => {
      el.classList.remove('show')
    }, 3200)
  }

  /* ---------- CSS ---------- */

  function injectStyles() {
    if (document.getElementById('maintenance-styles')) return

    const style = document.createElement('style')
    style.id = 'maintenance-styles'

    style.textContent = `
      #maintenance-overlay {
        --mt-a: #22d395;
        --mt-b: #89f4c9;
        --mt-rgb: 34,211,149;
        --mt-bg: #03080a;

        position: fixed;
        inset: 0;
        z-index: 2147483000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;
        overflow-y: auto;
        box-sizing: border-box;
        font-family: "FiraGO","Noto Sans Georgian","Inter",system-ui,sans-serif;
        color: #eafff0;
        text-align: center;

        background:
          radial-gradient(ellipse at 50% -10%, rgba(var(--mt-rgb),.18), transparent 60%),
          radial-gradient(ellipse at 50% 110%, rgba(var(--mt-rgb),.10), transparent 55%),
          var(--mt-bg);

        animation: mtFade .5s ease both;
      }

      html.winter-mode #maintenance-overlay {
        --mt-a: #f2c14e;
        --mt-b: #ffe6a6;
        --mt-rgb: 242,193,78;
        --mt-bg: #06140d;

        background:
          radial-gradient(ellipse at 50% -10%, rgba(214,40,57,.18), transparent 58%),
          radial-gradient(ellipse at 50% 110%, rgba(242,193,78,.12), transparent 55%),
          var(--mt-bg);
      }

      #maintenance-overlay * {
        box-sizing: border-box;
      }

      #maintenance-overlay::before {
        content: "";
        position: absolute;
        inset: 0;
        pointer-events: none;
        opacity: .45;

        background-image:
          linear-gradient(rgba(255,255,255,.04) 1px,transparent 1px),
          linear-gradient(90deg,rgba(255,255,255,.04) 1px,transparent 1px);

        background-size: 56px 56px;
        -webkit-mask-image: radial-gradient(ellipse at 50% 45%,#000 15%,transparent 70%);
        mask-image: radial-gradient(ellipse at 50% 45%,#000 15%,transparent 70%);
      }

      .mt-card {
        position: relative;
        width: min(100%,560px);
        padding: 46px 34px 34px;
        border: 1px solid rgba(var(--mt-rgb),.35);
        border-radius: 28px;

        background: linear-gradient(
          160deg,
          rgba(14,26,22,.96),
          rgba(6,12,10,.98)
        );

        box-shadow:
          0 40px 100px rgba(0,0,0,.6),
          0 0 70px rgba(var(--mt-rgb),.10),
          inset 0 1px 0 rgba(255,255,255,.05);

        animation: mtRise .7s cubic-bezier(.2,.8,.2,1) both;
      }

      .mt-card::before {
        content: "";
        position: absolute;
        top: 0;
        left: 14%;
        width: 72%;
        height: 1px;
        background: linear-gradient(90deg,transparent,var(--mt-a),transparent);
        box-shadow: 0 0 18px rgba(var(--mt-rgb),.8);
      }

      .mt-gears {
        position: relative;
        width: 112px;
        height: 96px;
        margin: 0 auto 24px;
      }

      .mt-eyebrow {
        margin: 0 0 10px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 4px;
        text-transform: uppercase;
        color: var(--mt-a);
      }

      .mt-title {
        margin: 0 0 14px;
        font-size: clamp(24px,5.4vw,34px);
        line-height: 1.25;
        font-weight: 800;
        letter-spacing: -.5px;
        color: #fff;
        text-wrap: balance;
      }

      .mt-text {
        margin: 0 auto;
        max-width: 420px;
        color: rgba(234,255,240,.72);
        font-size: 15px;
        line-height: 1.8;
      }

      .mt-bar {
        position: relative;
        height: 4px;
        margin: 30px auto 0;
        max-width: 320px;
        border-radius: 4px;
        background: rgba(255,255,255,.09);
        overflow: hidden;
      }

      .mt-bar i {
        position: absolute;
        top: 0;
        bottom: 0;
        width: 40%;
        border-radius: 4px;

        background: linear-gradient(
          90deg,
          transparent,
          var(--mt-a),
          var(--mt-b),
          var(--mt-a),
          transparent
        );

        box-shadow: 0 0 14px rgba(var(--mt-rgb),.9);
        animation: mtSlide 1.8s ease-in-out infinite;
      }

      .mt-note {
        margin: 16px 0 0;
        font-size: 12px;
        color: rgba(234,255,240,.48);
      }

      .mt-note b {
        color: var(--mt-a);
        font-weight: 700;
      }

      .mt-login {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        margin-top: 26px;
        padding: 10px 18px;
        border: 1px solid rgba(var(--mt-rgb),.4);
        border-radius: 12px;
        background: rgba(var(--mt-rgb),.07);
        color: var(--mt-b);
        font: 600 13px/1.5 "FiraGO","Inter",system-ui,sans-serif;
        text-decoration: none;
        transition: background .2s,border-color .2s,transform .2s;
      }

      .mt-login:hover {
        background: rgba(var(--mt-rgb),.16);
        border-color: var(--mt-a);
        transform: translateY(-2px);
      }

      body.maintenance-lock {
        overflow: hidden !important;
      }

      #maintenance-badge {
        position: fixed;
        left: 16px;
        bottom: 16px;
        z-index: 2147482000;
        display: inline-flex;
        align-items: center;
        gap: 9px;
        padding: 9px 14px;
        border: 1px solid rgba(255,190,70,.55);
        border-radius: 999px;
        background: rgba(26,19,6,.92);
        color: #ffd98a;
        font: 700 12px/1.4 "FiraGO","Inter",system-ui,sans-serif;
        box-shadow: 0 8px 28px rgba(0,0,0,.45),0 0 18px rgba(255,170,40,.14);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        pointer-events: none;
        animation: mtFade .5s ease both;
      }

      #maintenance-badge i {
        width: 8px;
        height: 8px;
        flex-shrink: 0;
        border-radius: 50%;
        background: #ffb020;
        box-shadow: 0 0 10px #ffb020;
        animation: mtBlink 1.6s ease-in-out infinite;
      }

      #maintenance-toast {
        position: fixed;
        right: 22px;
        bottom: 22px;
        z-index: 2147483600;
        max-width: calc(100vw - 44px);
        padding: 12px 16px;
        border: 1px solid #3a6857;
        border-radius: 8px;
        background: #243f36;
        color: #edf7f3;
        font: 500 14px/1.4 "FiraGO","Inter",system-ui,sans-serif;
        box-shadow: 0 18px 50px #0006;
        opacity: 0;
        transform: translateY(10px);
        pointer-events: none;
        transition: .2s;
      }

      #maintenance-toast.show {
        opacity: 1;
        transform: none;
      }

      @keyframes mtFade {
        from { opacity: 0 }
        to { opacity: 1 }
      }

      @keyframes mtRise {
        from {
          opacity: 0;
          transform: translateY(24px) scale(.96);
        }
        to {
          opacity: 1;
          transform: none;
        }
      }

      @keyframes mtSpin {
        to { transform: rotate(360deg) }
      }

      @keyframes mtSlide {
        0% { left: -45% }
        100% { left: 105% }
      }

      @keyframes mtBlink {
        0%,100% { opacity: 1 }
        50% { opacity: .35 }
      }

      @media (max-width:520px) {
        #maintenance-overlay {
          padding: 14px;
        }

        .mt-card {
          padding: 36px 20px 26px;
          border-radius: 22px;
        }

        .mt-text {
          font-size: 14px;
        }

        #maintenance-badge {
          left: 10px;
          bottom: 10px;
          font-size: 11px;
          padding: 8px 12px;
        }
      }

      @media (prefers-reduced-motion:reduce) {
        #maintenance-overlay,
        #maintenance-overlay *,
        #maintenance-badge,
        #maintenance-badge * {
          animation: none !important;
        }
      }
    `

    document.head.appendChild(style)
  }

  /* ---------- Gear SVG ---------- */

  const GEAR = `
    <svg viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false">

      <circle cx="12" cy="12" r="3.2"/>

      <path d="
        M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.56-1.03H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.56V3a2 2 0 1 1 4 0v.09A1.7 1.7 0 0 0 15 4.6a1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9a1.7 1.7 0 0 0 1.56 1.03H21a2 2 0 1 1 0 4h-.09A1.7 1.7 0 0 0 19.4 15z
      "/>
    </svg>
  `

  /* ---------- Overlay ---------- */

  function showOverlay() {
    injectStyles()

    document.body.classList.add('maintenance-lock')

    if (document.getElementById('maintenance-overlay')) return

    const el = document.createElement('div')
    el.id = 'maintenance-overlay'
    el.setAttribute('role', 'alert')
    el.setAttribute('aria-live', 'polite')

    el.innerHTML = `
      <div class="mt-card">

        <div class="mt-gears" aria-hidden="true">
          <span class="mt-gear-big">${GEAR}</span>
          <span class="mt-gear-small">${GEAR}</span>
        </div>

        <p class="mt-eyebrow">ArduinoHub</p>

        <h1 class="mt-title">
          მიმდინარეობს ტექნიკური სამუშაოები
        </h1>

        <p class="mt-text">
          საიტს ვაუმჯობესებთ, რომ უფრო სწრაფი და კომფორტული გახდეს.
          გთხოვთ, ცოტა ხანში დაბრუნდეთ — მალე ისევ ონლაინ ვიქნებით.
        </p>

        <div class="mt-bar" aria-hidden="true">
          <i></i>
        </div>

        <p class="mt-note">
          სამუშაოების დასრულებისთანავე გვერდი
          <b>ავტომატურად</b> გაიხსნება
        </p>

        <a class="mt-login" href="${LOGIN_URL}">
          ადმინისტრატორის შესვლა
        </a>

      </div>
    `

    el.querySelectorAll('.mt-gears > span').forEach(span => {
      span.style.cssText = 'position:absolute;display:block;'

      if (span.className === 'mt-gear-big') {
        span.style.cssText +=
          'left:2px;top:10px;width:78px;height:78px;'
      } else {
        span.style.cssText +=
          'right:0;top:0;width:50px;height:50px;'
      }

      const svg = span.querySelector('svg')

      svg.style.cssText =
        'position:static;width:100%;height:100%;animation:none;'

      span.style.animation =
        span.className === 'mt-gear-big'
          ? 'mtSpin 9s linear infinite'
          : 'mtSpin 6s linear infinite reverse'

      span.style.color = 'var(--mt-a)'
      span.style.filter =
        'drop-shadow(0 0 10px rgba(var(--mt-rgb),.55))'
    })

    document.body.appendChild(el)
  }

  function hideOverlay() {
    document.body.classList.remove('maintenance-lock')
    document.getElementById('maintenance-overlay')?.remove()
  }

  /* ---------- Admin Badge ---------- */

  function showBadge() {
    injectStyles()

    if (document.getElementById('maintenance-badge')) return

    const el = document.createElement('div')
    el.id = 'maintenance-badge'
    el.setAttribute('aria-hidden', 'true')

    const dot = document.createElement('i')
    const label = document.createTextNode(
      'ტექ. სამუშაოები ჩართულია (ხედავ მხოლოდ შენ)'
    )

    el.append(dot, label)
    document.body.appendChild(el)
  }

  function hideBadge() {
    document.getElementById('maintenance-badge')?.remove()
  }

  /* ---------- Render ---------- */

  function render() {
    if (!document.body) return

    if (enabled && !isAdmin && !isExempt()) {
      showOverlay()
    } else {
      hideOverlay()
    }

    if (enabled && isAdmin && !isExempt()) {
      showBadge()
    } else {
      hideBadge()
    }
  }

  /* ---------- Admin Check ---------- */

  async function checkAdmin() {
    const db = await getClient()

    if (!db) {
      isAdmin = false
      render()
      return
    }

    let admin = false

    try {
      const { data: sessionData, error: sessionError } =
        await db.auth.getSession()

      if (sessionError) throw sessionError

      if (sessionData?.session?.user) {
        const { data, error } = await db.rpc('is_site_admin')

        if (error) throw error

        admin = data === true
      }
    } catch (err) {
      console.warn(
        '[Maintenance] ადმინისტრატორის შემოწმება ვერ მოხერხდა:',
        err
      )

      admin = false
    }

    isAdmin = admin
    render()
  }

  /* ---------- Auth Listener ---------- */

  async function watchAuth() {
    const db = await getClient()

    if (!db?.auth?.onAuthStateChange) return

    db.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        isAdmin = false
        render()
      }

      setTimeout(() => {
        checkAdmin()
      }, 0)
    })
  }

  /* ---------- Mode ---------- */

  function apply(on) {
    enabled = Boolean(on)

    lsSet(CACHE_KEY, enabled ? '1' : '0')

    render()
  }

  async function fetchState() {
    const db = await getClient()

    if (!db) return

    const { data, error } = await db
      .from('site_modes')
      .select('enabled')
      .eq('id', MODE_ID)
      .maybeSingle()

    if (error) {
      console.warn(
        '[Maintenance] მდგომარეობის წაკითხვა ვერ მოხერხდა:',
        error.message
      )

      return
    }

    apply(Boolean(data?.enabled))
  }

  /* ---------- Realtime ---------- */

  async function subscribe() {
    const db = await getClient()

    if (!db || channel) return

    channel = db
      .channel('site-mode-maintenance')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'site_modes',
          filter: `id=eq.${MODE_ID}`
        },
        payload => {
          if (payload.eventType === 'DELETE') {
            apply(false)
            return
          }

          apply(Boolean(payload.new?.enabled))
        }
      )
      .subscribe(status => {
        if (status === 'SUBSCRIBED') {
          fetchState()
        }

        if (status === 'CHANNEL_ERROR') {
          console.warn(
            '[Maintenance] Realtime კავშირის შეცდომა'
          )
        }
      })
  }

  /* ---------- Commands ---------- */

  async function runCommand(turnOn) {
    const db = await getClient()

    if (!db) {
      toast('Supabase კავშირი მიუწვდომელია')
      return
    }

    try {
      const { data: sessionData, error: sessionError } =
        await db.auth.getSession()

      if (sessionError) throw sessionError

      const user = sessionData?.session?.user

      if (!user) {
        isAdmin = false
        render()
        toast('ამ მოქმედებისთვის ადმინისტრატორის უფლებებია საჭირო')
        return
      }

      const { data: admin, error: adminError } =
        await db.rpc('is_site_admin')

      if (adminError) throw adminError

      if (admin !== true) {
        isAdmin = false
        render()
        toast('ამ მოქმედებისთვის ადმინისტრატორის უფლებებია საჭირო')
        return
      }

      const { error } = await db
        .from('site_modes')
        .upsert({
          id: MODE_ID,
          enabled: turnOn,
          updated_at: new Date().toISOString(),
          updated_by: user.id
        })

      if (error) throw error

      isAdmin = true
      apply(turnOn)

      toast(
        turnOn
          ? 'ტექნიკური სამუშაოების რეჟიმი ჩაირთო 🛠'
          : 'ტექნიკური სამუშაოების რეჟიმი გამოირთო ✅'
      )

    } catch (err) {
      console.error(
        '[Maintenance] ბრძანების შესრულების შეცდომა:',
        err
      )

      toast(
        'რეჟიმის შეცვლა ვერ მოხერხდა. შეამოწმე Supabase SQL და კავშირი.'
      )
    }
  }

  /* ---------- Chat Commands ---------- */

  document.addEventListener(
    'submit',
    async event => {
      const form = document.getElementById('ai-chat-form')
      const input = document.getElementById('ai-chat-input')

      if (!form || !input || event.target !== form) return

      const command = input.value.trim().toLowerCase()

      if (
        command !== '/system' &&
        command !== '/systemoff'
      ) {
        return
      }

      event.preventDefault()
      event.stopImmediatePropagation()

      input.value = ''

      await runCommand(command === '/system')
    },
    true
  )

  /* ---------- Initialization ---------- */

  function init() {
    enabled = lsGet(CACHE_KEY) === '1'

    // ადმინისტრატორის ძველი სტატუსი არასოდეს აღდგეს cache-იდან
    isAdmin = false

    render()

    checkAdmin()
    fetchState()
    subscribe()
    watchAuth()

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        fetchState()
        checkAdmin()
      }
    })
  }

  if (document.readyState === 'loading') {
    document.addEventListener(
      'DOMContentLoaded',
      init,
      { once: true }
    )
  } else {
    init()
  }

})()
