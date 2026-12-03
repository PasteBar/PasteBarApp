import { cn } from '~/lib/utils'

type LanguageFlagProps = {
  flag: string
  flagSrc?: string
  className?: string
}

export function LanguageFlag({ flag, flagSrc, className }: LanguageFlagProps) {
  if (flagSrc) {
    return (
      <img
        src={flagSrc}
        alt=""
        className={cn(
          'inline-block h-[1em] w-[1.35em] scale-[0.9] rounded-sm object-cover align-[-0.125em]',
          className
        )}
      />
    )
  }

  return (
    <span aria-hidden="true" className={cn('flags', className)}>
      {flag}
    </span>
  )
}
