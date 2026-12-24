import { maxOptions, maxQuestions } from './couple/model'
import type { CoupleQuestion } from './couple/model'

// What a question could look like. These are only shown inside empty boxes and are never saved.
const examples = [
  { question: 'Who said “I love you” first?', options: ['Juhi', 'Parth', 'The dog, basically'], note: 'Parth, at a petrol pump. The attendant clapped.' },
  { question: 'What did we fight about on our first trip?', options: ['The window seat', 'A map', 'Peanuts in poha'], note: 'Peanuts belong in poha. This is settled.' },
  { question: 'Who will cry first at the vidaai?', options: ['Juhi', 'Parth', 'Juhi’s father'], note: 'We’ll find out on the day.' },
]

export function CoupleQuizFields({ quiz, onChange }: { quiz: CoupleQuestion[]; onChange: (quiz: CoupleQuestion[]) => void }) {
  const set = (index: number, change: Partial<CoupleQuestion>) => onChange(quiz.map((question, at) => at === index ? { ...question, ...change } : question))
  return <section className="focus-card">
    <h2>Quiz about the two of you</h2>
    <p className="focus-note">Up to {maxQuestions} questions. Each family answers once and gets 5 points for each answer, right or wrong. They see the right answer afterwards. Your public link leaves the quiz out.</p>
    {quiz.map((question, index) => {
      const example = examples[index % examples.length], name = 'question ' + (index + 1)
      return <fieldset className="couple-editor-fact" key={question.id}>
        <legend className="focus-sr-only">Question {index + 1}</legend>
        <label className="focus-field">Question {index + 1}<input required value={question.question} maxLength={120} placeholder={example.question} onChange={event => set(index, { question: event.target.value })} /></label>
        {question.options.map((option, at) => <div className="couple-editor-option" key={at}>
          <label className="focus-field">Answer {at + 1}<input required value={option} maxLength={60} placeholder={example.options[at] ?? 'Another answer'}
            onChange={event => set(index, { options: question.options.map((text, position) => position === at ? event.target.value : text) })} /></label>
          {/* Families' answers are kept by position, so taking one out makes this a new question. */}
          {question.options.length > 2 && <button type="button" className="focus-secondary" aria-label={'Remove answer ' + (at + 1) + ' of ' + name}
            onClick={() => set(index, { id: crypto.randomUUID(), options: question.options.filter((_, position) => position !== at),
              answer: question.answer === at ? -1 : question.answer > at ? question.answer - 1 : question.answer })}>Remove</button>}
        </div>)}
        {question.options.length < maxOptions && <button type="button" className="focus-secondary" aria-label={'Add an answer to ' + name}
          onClick={() => set(index, { options: [...question.options, ''] })}>Add an answer</button>}
        <label className="focus-field">Right answer<select value={question.answer} onChange={event => set(index, { answer: Number(event.target.value) })}>
          {question.options.map((option, at) => <option key={at} value={at}>{option.trim() || 'Answer ' + (at + 1)}</option>)}
          <option value={-1}>Nobody knows yet</option></select></label>
        <label className="focus-field">What families read after answering<input value={question.note} maxLength={160} placeholder={example.note} onChange={event => set(index, { note: event.target.value })} /></label>
        <button type="button" className="focus-secondary" aria-label={'Remove ' + name} onClick={() => onChange(quiz.filter((_, at) => at !== index))}>Remove question</button>
      </fieldset>
    })}
    {quiz.length > 0 && <p className="focus-note">Once families have answered, change only the spelling. To ask something else, remove the question and add a new one.</p>}
    {quiz.length < maxQuestions && <button type="button" className="focus-secondary"
      onClick={() => onChange([...quiz, { id: crypto.randomUUID(), question: '', options: ['', ''], answer: 0, note: '' }])}>Add a question</button>}
  </section>
}
