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
