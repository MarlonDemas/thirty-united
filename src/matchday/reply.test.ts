import { beforeEach, describe, expect, it, vi } from 'vitest'

const submitDecline = vi.hoisted(() => vi.fn())
vi.mock('./submit.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  submitDecline,
  closedText: () => null,
  getSent: () => null,
}))
// @ts-expect-error plain JS module
const { createReply } = await import('./reply.js')

const button = (name: string) => [...document.querySelectorAll('button')].find((b) => b.textContent === name && !b.hidden) as HTMLButtonElement
const radio = (group: string, name: string) => {
  const g = [...document.querySelectorAll('[role=radiogroup]')].find((r) => document.getElementById(r.getAttribute('aria-labelledby')!)?.textContent === group)!
  return [...g.querySelectorAll('button')].find((b) => b.textContent === name) as HTMLButtonElement
}
const type = (id: string, value: string) => { const i = document.getElementById(id) as HTMLInputElement; i.value = value }
const flush = () => new Promise((r) => setTimeout(r))
const until = async (cond: () => unknown) => { for (let i = 0; i < 50 && !cond(); i++) await flush() }

// A name-only decline (Can't make it, first time), sent; the server answers `reply`; then the guest presses "Check my answers".
async function checkMyAnswers(reply: unknown) {
  submitDecline.mockResolvedValue(reply)
  document.body.append(createReply().el)
  radio('Can you make it?', "Can't make it").click()
  radio('Did you say Yes or Not sure here before?', 'No, first time').click()
  type('fl-firstName', 'Mary'); type('fl-surname', 'Smith')
  button('Email me a code').click()
  await until(() => button('Check my answers'))
  button('Check my answers').click()
}

describe('reply ticket', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    submitDecline.mockReset()
  })

  it('should_open_on_the_form_without_taking_focus', () => {
    document.body.append(createReply().el)
    expect(document.querySelector('#card #fast-form')).not.toBeNull()
    expect(document.querySelector('#card')?.getAttribute('data-mode')).toBe('form')
    expect(document.activeElement).toBe(document.body)
  })

  it('should_use_h2_headings_only_so_the_cover_keeps_the_one_h1', () => {
    document.body.append(createReply().el)
    expect(document.querySelectorAll('#card h1')).toHaveLength(0)
    expect(document.querySelector('#card h2')?.id).toBe('rp-h')
  })

  it('should_focus_the_first_invalid_field_when_the_server_returned_field_errors', async () => {
    await checkMyAnswers({ status: 'invalid_answers', errors: { surname: 'Use letters only.' } })
    expect(document.activeElement).toBe(document.getElementById('fl-surname'))
  })

  it.each(['rate_limited', 'service_unavailable'])('should_focus_the_heading_when_the_server_said_%s', async (status) => {
    await checkMyAnswers({ status })
    expect(document.querySelector('#fast-form')).not.toBeNull()   // back on the form, not the decline card
    expect(document.activeElement?.id).toBe('rp-h')
  })

  it('should_not_print_null_or_undefined_in_the_ticket', () => {
    document.body.append(createReply().el)
    // No \b: textContent joins sibling text nodes with no space, so a stray "null" can sit between letters.
    expect(document.querySelector('#card')?.textContent ?? '').not.toMatch(/null|undefined/)
  })
})
