import type { CSSProperties, ReactNode } from 'react'
import type { ListChildComponentProps } from 'react-window'

/** The component of each row in a list of the history, with the function that renders a row as itemData.
 * react-window uses the children of the list as the component: an inline function there is a new component on every
 * render of the page, so React would unmount and mount all rows each time. */
export function HistoryListRow({
  data: renderRow,
  index,
  style,
}: ListChildComponentProps<
  (props: { index: number; style: CSSProperties }) => ReactNode
>) {
  return <>{renderRow({ index, style })}</>
}
