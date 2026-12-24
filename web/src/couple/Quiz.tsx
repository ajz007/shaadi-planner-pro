import { useState } from 'react'
import type { GuestQuestion } from './model'

const families = (count: number) => count === 1 ? '1 family' : count + ' families'

function Question({ question, answer, heading: Heading }: {
  question: GuestQuestion; answer?: (id: string, choice: number) => Promise<string>; heading: 'h3' | 'h4'
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const answered = question.choice !== undefined
  const right = question.answer ?? -1
  async function choose(choice: number) {
    if (busy || answered || !answer) return
    setBusy(true)
    setError('')
    setError(await answer(question.id, choice))
    setBusy(false)
  }
  return <article className="couple-question">
    <Heading>{question.question}</Heading>
    <ul>{question.options.map((option, index) => {
      const mine = question.choice === index
      return <li key={index}>
        {/* Answered buttons only stop working, because switching them off would lose the keyboard's place. */}
        <button type="button" disabled={!answer} aria-disabled={busy || answered || undefined}
          className={answered && index === right ? 'is-right' : mine ? 'is-mine' : undefined} onClick={() => void choose(index)}>
          <span>{option}</span>
          {answered && <small>{[index === right && '✓ Right answer', mine && 'Your answer', families(question.families?.[index] ?? 0)].filter(Boolean).join(' · ')}</small>}
        </button></li>
    })}</ul>
    {error && <p role="alert">{error}</p>}
    <p role="status">{answered && <><strong>{right < 0 ? 'Nobody knows yet.' : question.choice === right ? 'Correct!' : 'Not quite.'}</strong> {question.note}</>}</p>
  </article>
}

// A few questions about the couple. Without answer, as in the planner's
// preview, they can only be read.
export function Quiz({ questions, answer, heading: Heading }: {
  questions: GuestQuestion[]; answer?: (id: string, choice: number) => Promise<string>; heading: 'h2' | 'h4'
}) {
  const known = questions.filter(question => (question.answer ?? -1) >= 0)
  const done = questions.every(question => question.choice !== undefined)
  return <section className="couple-quiz"><div className="couple-in">
    <Heading>How well do you know us?</Heading>
    <p>{done && known.length ? 'You got ' + known.filter(question => question.choice === question.answer).length + ' out of ' + known.length + '.'
      : 'One answer for each family, so ask around before you tap.'}</p>
    <div className="couple-questions">{questions.map(question => <Question key={question.id} question={question} answer={answer} heading={Heading === 'h2' ? 'h3' : 'h4'} />)}</div>
  </div></section>
}
