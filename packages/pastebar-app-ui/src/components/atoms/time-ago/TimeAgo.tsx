import ReactTimeAgo from 'react-time-ago'

// react-time-ago 7.2 keeps its defaults (locales, component, tooltip, timeOffset...) in `defaultProps` of the
// function inside its React.memo. The production build of React 19 does not apply them, and without `locales`
// the component fails. They are given here, as React 18 did.
type WithDefaults = { defaultProps?: object; type?: { defaultProps?: object } }
const libraryDefaults =
  (ReactTimeAgo as WithDefaults).type?.defaultProps ??
  (ReactTimeAgo as WithDefaults).defaultProps

export function TimeAgo({
  date,
  tick = true,
  timeStyle = 'round-minute',
}: {
  date: string | number
  tick?: boolean
  timeStyle?: string
}) {
  return (
    <ReactTimeAgo
      {...libraryDefaults}
      date={new Date(date)}
      timeStyle={timeStyle}
      tick={tick}
    />
  )
}
