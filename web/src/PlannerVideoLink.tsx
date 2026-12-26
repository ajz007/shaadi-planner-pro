// The getting-started video for wedding planners. To replace the video, change this address.
const plannerVideoURL = 'https://youtu.be/5IhZUaCd4yc'

export function PlannerVideoLink({ className }: { className?: string }) {
  return <a className={className} href={plannerVideoURL} target="_blank" rel="noreferrer">Watch how it works (2 min)</a>
}
