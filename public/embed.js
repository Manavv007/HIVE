// Serve this file from the host site. Nothing contacts the publisher on load.
if (!customElements.get('hive-contribute')) {
  customElements.define(
    'hive-contribute',
    class HiveContribution extends HTMLElement {
      connectedCallback() {
        const anchor = this.querySelector('a[href]')
        if (!anchor) return
        const href = new URL(anchor.getAttribute('href'), document.baseURI)
        const loopback = ['localhost', '127.0.0.1'].includes(href.hostname)
        if (
          !(href.protocol === 'https:' || (loopback && href.protocol === 'http:')) ||
          href.username ||
          href.password
        ) {
          anchor.removeAttribute('href')
          return
        }
        const duration = Number(this.getAttribute('duration') || 60)
        const limit = Number(this.getAttribute('max-data-mb') || 5)
        if (![30, 60, 180].includes(duration) || ![5, 50].includes(limit)) {
          anchor.removeAttribute('href')
          return
        }
        href.searchParams.set('seconds', String(duration))
        href.searchParams.set('mb', String(limit))
        anchor.href = href.href
        anchor.rel = 'noopener noreferrer'
        anchor.referrerPolicy = 'no-referrer'
      }
    },
  )
}

// The host owns the origin allowlist separately from the editable catalogue.
class MissionFinder extends HTMLElement {
  async connectedCallback() {
    if (this.shadowRoot) this.cleanup?.()
    const root = this.shadowRoot ?? this.attachShadow({ mode: 'open' })
    root.innerHTML = `<style>
   :host{display:block;color:#183d32;font:16px/1.5 system-ui,sans-serif;text-align:left}
   section{border:1px solid #b8d3c7;border-radius:18px;padding:clamp(16px,4vw,28px);background:#f3f9f5}
   select,button,a{font:inherit;padding:11px 14px;border-radius:10px}
   select{background:white;border:1px solid #aec7bc;color:inherit;max-width:100%;display:block;margin:6px 0 12px;width:100%}
   small{display:block;overflow-wrap:anywhere} button,a{cursor:pointer;color:white;background:#11553f;border:0;text-decoration:none;font-weight:600;display:inline-block}
   button:disabled{opacity:.55} [hidden]{display:none}p{margin:12px 0}p:empty{margin:0}
   :host([data-host]){font:inherit}
   :host([data-host]) section{border:none;background:none;padding:0;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px}
   :host([data-host]) label{display:block;min-width:0;font-size:0;line-height:0}
   :host([data-host]) select{font:600 14px Manrope,system-ui;min-width:0;margin:0;padding:0 8px;min-height:50px}
   :host([data-host]) button,:host([data-host]) a{background:#12362d;color:white;font-size:14px;text-align:center;min-height:48px}
   :host([data-host]) button{grid-column:2;grid-row:1}
   :host([data-host]) a{background:#dcff68;color:#12362d;box-sizing:border-box}
   :host([data-host]) small,:host([data-host]) p,:host([data-host]) a{grid-column:1/-1;line-height:1.55;margin:0}
   :host([data-host]) small{color:#4b6359;font-size:12px}
   :host([data-host]) p:not([role]){display:none}
   :host([data-host]) button:hover{background:#245843}
   :host([data-host]) p[role]{font-size:14px;font-weight:650}
   details{grid-column:1/-1;min-width:0;margin-top:6px;background:#edf5ee;border:1px solid #c6d9cc;border-radius:12px;font-size:14px;line-height:1.5}
   summary{cursor:pointer;font-weight:700;padding:12px 14px}
   summary:focus-visible{outline:3px solid #266648;outline-offset:2px;border-radius:10px}
   dl{margin:0 14px;display:grid;grid-template-columns:auto minmax(0,1fr);gap:8px 14px;border-block:1px solid #c6d9cc;padding:12px 0}
   dt{color:#415d50}dd{margin:0;font-weight:600;overflow-wrap:anywhere}
   aside{padding:12px 14px;font-size:13px}
   @media(max-width:1060px){:host([data-host]) section{display:flex;flex-direction:column}:host([data-host]) select{width:100%}}
   </style><section><label>Mission publisher<select aria-label="Mission publisher" disabled></select></label><small></small>
   <p>One minute · 5 MB available · No GPU needed</p>
   <button type="button" disabled>View open tasks</button>
   <p role="status" aria-live="polite"></p><a hidden rel="noopener noreferrer" referrerpolicy="no-referrer">Open image review</a>
   <details hidden><summary>How HIVE checked this match</summary>
   <dl><dt>Publisher</dt><dd class="source"></dd>
   <dt>Survey</dt><dd class="survey"></dd>
   <dt>Reported</dt><dd><time></time></dd>
   <dt>By eye</dt><dd class="review"></dd>
   <dt class="cpu">Compute</dt><dd class="cpu"></dd>
   <dt>Release</dt><dd class="release"></dd></dl>
   <aside>HIVE requested public counts without cookies or a referrer. No AI model was called for this check. The result expires after 30 seconds and reserves no work.</aside>
   </details></section>`
    const q = (s) => root.querySelector(s),
      select = q('select'),
      status = q('[role=status]'),
      button = q('button'),
      report = q('details'),
      link = q('a')
    let generation = 0,
      timer,
      controller,
      until = 0
    const reset = () => {
      generation++
      clearTimeout(timer)
      controller?.abort()
      link.hidden = true
      link.removeAttribute('href')
      report.hidden = true
      report.open = false
      for (const node of root.querySelectorAll('dd[class], time')) node.textContent = ''
      q('time').removeAttribute('datetime')
      status.textContent = ''
    }
    this.cleanup = reset
    try {
      const { trusted } = await import('./trust.js')
      const response = await fetch('/publishers.json', {
        cache: 'no-store',
        redirect: 'error',
        mode: 'same-origin',
      })
      const { selected, publishers } = await response.json()
      if (!Object.hasOwn(publishers, selected)) throw Error()
      for (const [id, p] of Object.entries(publishers)) {
        if (
          !trusted.includes(p.origin) ||
          new URL(p.origin).origin !== p.origin ||
          !/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1):/.test(p.origin) ||
          !/^[-a-z0-9]{1,96}$/.test(p.release) ||
          typeof p.title !== 'string' ||
          typeof p.survey !== 'string'
        )
          throw Error()
        select.add(new Option(p.title + ' · ' + p.survey, id))
      }
      select.value = selected
      select.disabled = false
      select.onchange = () => {
        reset()
        this.dispatchEvent(new CustomEvent('hive-survey', { bubbles: true, detail: select.value }))
        const { origin } = publishers[select.value]
        q('small').textContent =
          'Selecting “View open tasks” contacts ' +
          origin +
          ' for public counts only. No tasks start here.'
        button.disabled = false
      }
      select.onchange()
      const expire = () => {
        reset()
        status.textContent = 'Availability expired. Check again.'
      }
      link.onclick = (e) => {
        if (Date.now() >= until) {
          e.preventDefault()
          expire()
        }
      }
      button.onclick = async () => {
        reset()
        const id = generation,
          p = publishers[select.value]
        button.disabled = true
        status.textContent = 'Checking open tasks…'
        controller = new AbortController()
        try {
          const r = await fetch(p.origin + '/api/availability', {
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            cache: 'no-store',
            signal: AbortSignal.any([controller.signal, AbortSignal.timeout(6000)]),
          })
          if (!r.ok) throw Error()
          const { release, issued, open } = await r.json()
          if (id !== generation) return
          if (
            release !== p.release ||
            !Number.isSafeInteger(issued) ||
            issued > Date.now() + 2000 ||
            issued <= Date.now() - 30000 ||
            ![open.review, open.compute].every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 100000)
          ) {
            status.textContent = 'Stale or mismatched report. Check again.'
            return
          }
          until = Math.min(issued + 30000, Date.now() + 30000)
          timer = setTimeout(expire, until - Date.now())
          q('.source').textContent = new URL(p.origin).host
          q('.survey').textContent = p.title + ' · ' + p.survey
          const stamp = new Date(issued)
          q('time').dateTime = stamp.toISOString()
          q('time').textContent = stamp.toLocaleTimeString() + ' · local time'
          q('.review').textContent = open.review + ' open · fits 5 MB without a GPU'
          for (const node of root.querySelectorAll('.cpu')) node.hidden = select.value !== 'mission'
          if (select.value === 'mission')
            q('dd.cpu').textContent = open.compute + ' open · needs 50 MB, above budget'
          q('.release').textContent = release
          report.hidden = false
          if (open.review) {
            status.textContent =
              open.review + ' open for review. You choose whether to start on the publisher site.'
            const url = new URL('/', p.origin)
            url.search = new URLSearchParams({ mb: '5', seconds: '60', release })
            link.href = url.href
            link.hidden = false
          } else
            status.textContent = open.compute
              ? 'Only 50 MB compute tasks remain. They exceed your 5 MB limit.'
              : 'No tasks are open right now.'
        } catch {
          if (id === generation) status.textContent = 'Could not reach the publisher. No work started.'
        } finally {
          if (id === generation) button.disabled = false
        }
      }
    } catch {
      status.textContent = 'Publisher configuration unavailable or untrusted.'
    }
  }
  disconnectedCallback() {
    this.cleanup?.()
  }
}
if (!customElements.get('hive-missions')) customElements.define('hive-missions', MissionFinder)
