// A model can misspell a publisher. Only deployment configuration supplies the destination.
export function bindReviewLinks(log: HTMLElement, reviewUrl: string) {
  const link = () => {
    const a = document.createElement('a')
    a.href = reviewUrl
    a.textContent = 'Open one-minute review'
    a.rel = 'noopener noreferrer'
    a.target = '_blank'
    a.dataset.review = 'configured'
    return a
  }
  const isReview = (s: string) =>
    /https?:\/\/hive-(mission|field)\./i.test(s) &&
    /(?:\/oneMinuteReview\b|[?&](?:mb=5\b|seconds=60\b|release=))/i.test(s)
  function update() {
    for (const message of log.querySelectorAll('.ns-msg.bot.ns-rich')) {
      for (const a of message.querySelectorAll<HTMLAnchorElement>('a:not([data-review])')) {
        if (isReview(a.href) || isReview(a.textContent || '')) a.replaceWith(link())
      }
      const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      while (walker.nextNode())
        if (!walker.currentNode.parentElement?.closest('a')) nodes.push(walker.currentNode as Text)
      for (const text of nodes) {
        const matches = [...text.data.matchAll(/https?:\/\/[^\s<>"`]+/gi)].reverse()
        for (const match of matches) {
          const url = match[0].replace(/[.,;)\]]+$/, '')
          if (!isReview(url)) continue
          const part = text.splitText(match.index!)
          part.splitText(url.length)
          part.replaceWith(link())
        }
      }
    }
  }
  const observer = new MutationObserver(update)
  observer.observe(log, { childList: true, subtree: true, characterData: true })
  update()
  return () => observer.disconnect()
}
