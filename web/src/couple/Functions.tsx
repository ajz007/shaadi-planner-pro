export type CoupleFunction = { name: string; startsAt: string; venue: string; mapUrl: string; wear: string }

// The functions this household is invited to, with what the couple wants them to wear.
export function Functions({ functions, timeZone, heading: Heading }: { functions: CoupleFunction[]; timeZone: string; heading: 'h2' | 'h4' }) {
  const day = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', timeZone })
  const time = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', timeZone })
  const Name = Heading === 'h2' ? 'h3' : 'h4'
  return <section className="couple-functions"><div className="couple-in">
    <Heading>{functions.some(fn => fn.wear) ? 'Where to be, what to wear' : 'Where to be'}</Heading>
    <ul>{functions.map((fn, index) => {
      const start = new Date(fn.startsAt)
      return <li key={index}>
        <Name>{fn.name}</Name>
        <p><strong>{day.format(start)}, {time.format(start)}</strong>{fn.venue && <><br />{fn.venue}</>}</p>
        {fn.wear && <p className="couple-truth">{fn.wear}</p>}
        {/^https:\/\//.test(fn.mapUrl) && <a href={fn.mapUrl} target="_blank" rel="noopener noreferrer" aria-label={'Open map for ' + fn.name}>Open map</a>}
      </li>
    })}</ul>
  </div></section>
}
