import { ReactNode } from 'react'
import { settingsStoreAtom } from '~/store'
import { useAtomValue } from 'jotai'

import {
  Box,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Switch,
  Text,
} from '~/components/ui'

import { defaultOptions, OptionName } from '~/store/options'

export type SwitchName = {
  [Name in OptionName]: (typeof defaultOptions)[Name] extends boolean ? Name : never
}[OptionName]

/** A card that turns one of the options in `store/options.ts` on and off */
export function OptionSwitchCard({
  name,
  title,
  description,
  onChange,
  children,
}: {
  name: SwitchName
  title: string
  description: string
  /** Instead of saving it at once */
  onChange?: (isChecked: boolean) => void
  children?: ReactNode
}) {
  const { setOption, [name]: isOn } = useAtomValue(settingsStoreAtom)

  return (
    <Box className="animate-in fade-in max-w-xl mt-4">
      <Card
        data-setting={name}
        className={isOn ? '' : 'opacity-80 bg-gray-100 dark:bg-gray-900/80'}
      >
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
          <CardTitle className="animate-in fade-in text-md font-medium w-full">
            {title}
          </CardTitle>
          <Switch
            checked={isOn}
            aria-label={title}
            className="ml-auto"
            onCheckedChange={isChecked => {
              onChange ? onChange(isChecked) : setOption(name, isChecked)
            }}
          />
        </CardHeader>
        <CardContent>
          <Text className="text-sm text-muted-foreground">{description}</Text>
          {children}
        </CardContent>
      </Card>
    </Box>
  )
}
