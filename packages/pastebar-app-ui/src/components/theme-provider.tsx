import { ThemeProvider as NextThemesProvider, ThemeProviderProps } from 'next-themes'

// It is for pages from a server and never runs here. React warns about scripts, but not about data.
const scriptProps = { type: 'application/json' }

export function ThemeProvider({ children, ...props }: ThemeProviderProps) {
  return (
    <NextThemesProvider scriptProps={scriptProps} {...props}>
      {children}
    </NextThemesProvider>
  )
}
