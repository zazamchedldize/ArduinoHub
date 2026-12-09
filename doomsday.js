/* =========================================================
   ArduinoHub — DOOMSDAY Countdown (doomsday.js)
   სამიზნე დრო: 17 დეკემბერი 2026, 15:00 (საქართველოს დრო, UTC+4).
   დრო ფიქსირებულია დროის ზონასთან ერთად → ყველა მომხმარებელი ერთსა და იმავე მომენტამდე ითვლის,
   მიუხედავად მისი მოწყობილობის ზონისა.
   დროის შესაცვლელად შეცვალე მხოლოდ TARGET.
   ========================================================= */
(() => {
  'use strict'

  const TARGET = Date.parse('2026-12-17T15:00:00+04:00')

  const root = document.getElementById('doomsday-countdown')
  if (!root || Number.isNaN(TARGET)) return

  const el = id => root.querySelector(`[data-dd="${id}"]`)
  const nums = { d: el('d'), h: el('h'), m: el('m'), s: el('s') }
  const pad = n => String(n).padStart(2, '0')

  let timer = 0
  const last = {}

  function setNum(key, value) {
    const node = nums[key]
    if (!node || last[key] === value) return
    last[key] = value
    node.textContent = value
    node.classList.remove('tick')
    void node.offsetWidth
    node.classList.add('tick')
  }

  function render() {
    const diff = TARGET - Date.now()

    if (diff <= 0) {
      root.classList.add('dd-done')
      root.setAttribute('aria-label', 'Doomsday უკვე გამოვიდა')
      clearInterval(timer)
      return
    }

    const total = Math.floor(diff / 1000)
    setNum('d', pad(Math.floor(total / 86400)))
    setNum('h', pad(Math.floor((total % 86400) / 3600)))
    setNum('m', pad(Math.floor((total % 3600) / 60)))
    setNum('s', pad(total % 60))
  }

  render()
  timer = setInterval(render, 1000)

  // ტაბში დაბრუნებისას მყისიერად განახლდეს (ბრაუზერი ფონურ ტაბებში ინტერვალს ანელებს)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) render() })
})()
