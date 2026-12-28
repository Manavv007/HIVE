// Handle explicit, single-duration questions locally. No model or partner needs these details.
export function bindSessionQuestions(log: HTMLElement, field: boolean) {
  const input = document.querySelector<HTMLInputElement>('#agent-app #ns-input')!
  const send = document.querySelector<HTMLButtonElement>('#agent-app #ns-send')!
  const minimum = field ? 60 : 30
  function reply(question: string, answer: string) {
    for (const [kind, text] of [
      ['user', question],
      ['bot', answer],
    ]) {
      const node = document.createElement('div')
      node.className = 'ns-msg ' + kind
      node.textContent = text
      log.append(node)
    }
    log.scrollTop = log.scrollHeight
    input.value = ''
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.focus()
  }
  function handle(e: Event) {
    if (
      e instanceof KeyboardEvent &&
      (e.key !== 'Enter' || e.shiftKey || e.isComposing || e.ctrlKey || e.altKey || e.metaKey)
    )
      return
    const text = input.value.trim()
    if (!text) return
    const retry = /^(?:please )?(?:try (?:that )?again|retry)[.!?]*$/i.test(text)
    const active = input.closest('.ns-inputbar')?.getAttribute('data-turn-active') === 'true'
    if (active) {
      if (retry) {
        e.preventDefault()
        e.stopImmediatePropagation()
        input.value = ''
        const note = document.createElement('span')
        note.className = 'ns-msg bot'
        note.setAttribute('role', 'status')
        note.textContent = 'Still waiting. Your request was not sent twice.'
        log.append(note)
        log.scrollTop = log.scrollHeight
        setTimeout(() => note.remove(), 3000)
      }
      return
    }
    const previous = Array.from(
      log.querySelectorAll<HTMLElement>('.ns-msg.user:not(.ns-steering-message)'),
    ).at(-1)
    const timedOut = /did not finish within|timed out/i.test(log.lastElementChild?.textContent || '')
    const question = retry && timedOut && previous ? previous.innerText.trim() : text
    const duration = question.match(
      /\b(?:i (?:only )?have|i(?:’|')ve got|i can spare|with|in|for)\s+(?:only |just )?(\d+(?:\.\d+)?)\s*(?:seconds?|secs?|s)\b/i,
    )
    if (
      duration &&
      Number(duration[1]) < minimum &&
      /\b(?:participate|contribute|volunteer|review|session|help|task|compute)\b/i.test(question) &&
      !/\b(?:minutes?|hours?|mins?|or|more than)\b/i.test(question) &&
      question.match(/\d+(?:\.\d+)?\s*(?:seconds?|secs?|s)\b/gi)?.length === 1
    ) {
      e.preventDefault()
      e.stopImmediatePropagation()
      reply(
        text,
        'No. ' +
          duration[1] +
          ' seconds is too short. ' +
          (field
            ? 'This survey requires 60 seconds.'
            : 'The shortest normal session is 30 seconds. The one-minute review requires 60 seconds.') +
          ' You can try untimed practice instead. No publisher was contacted for this answer.',
      )
    } else if (retry) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (question !== text) {
        input.value = question
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.focus()
        input.setSelectionRange(question.length, question.length)
        const note = document.createElement('div')
        note.className = 'ns-msg bot'
        note.setAttribute('role', 'status')
        note.textContent = 'Original question restored. Review it and press Send to retry.'
        log.append(note)
        log.scrollTop = log.scrollHeight
      } else reply(text, 'Please repeat the full question so I can use the right time and data limits.')
    }
  }
  send.addEventListener('click', handle, true)
  input.addEventListener('keydown', handle, true)
  return () => {
    send.removeEventListener('click', handle, true)
    input.removeEventListener('keydown', handle, true)
  }
}
