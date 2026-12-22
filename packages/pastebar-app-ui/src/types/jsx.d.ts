import type { JSX as ReactJSX } from 'react'

// React 19 has JSX only in its own namespace. Types of libraries, such as overlayscrollbars-react, and some files here
// still use the global one.
declare global {
  namespace JSX {
    type Element = ReactJSX.Element
    interface IntrinsicElements extends ReactJSX.IntrinsicElements {}
  }
}
