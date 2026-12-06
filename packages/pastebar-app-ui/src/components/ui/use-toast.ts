import * as React from 'react'

import { ToastActionElement } from '~/components/ui/toast'

const TOAST_LIMIT = 1
export const TOAST_REMOVE_DELAY = 12000

export type ToasterToast = {
  id: string
  title?: React.ReactNode
  description?: React.ReactNode
  open?: boolean
  className?: string
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'destructive' | 'info' | null
  onOpenChange?: (open: boolean) => void
  duration?: number
  onDismiss?: () => void
  /** When another toast pushes this one out before it was answered (only TOAST_LIMIT are shown) */
  onPushedOut?: () => void
  action?: ToastActionElement
}

const actionTypes = {
  ADD_TOAST: 'ADD_TOAST',
  UPDATE_TOAST: 'UPDATE_TOAST',
  DISMISS_TOAST: 'DISMISS_TOAST',
  REMOVE_TOAST: 'REMOVE_TOAST',
} as const

let count = 0

function genId() {
  count = (count + 1) % Number.MAX_VALUE
  return count.toString()
}

type ActionType = typeof actionTypes

type Action =
  | {
      type: ActionType['ADD_TOAST']
      toast: ToasterToast
    }
  | {
      type: ActionType['UPDATE_TOAST']
      toast: Partial<ToasterToast>
    }
  | {
      type: ActionType['DISMISS_TOAST']
      toastId?: ToasterToast['id']
    }
  | {
      type: ActionType['REMOVE_TOAST']
      toastId?: ToasterToast['id']
    }

interface State {
  toasts: ToasterToast[]
}

const toastTimeouts = new Map<string, ReturnType<typeof setTimeout>>()
// The onPushedOut of each open toast that has one
const pushedOutHandlers = new Map<string, () => void>()
const cancelRemoval = (toastId: string) => {
  const timeout = toastTimeouts.get(toastId)
  if (timeout) {
    clearTimeout(timeout)
    toastTimeouts.delete(toastId)
  }
}
const addToRemoveQueue = (toastId: string) => {
  if (toastTimeouts.has(toastId)) {
    return
  }

  const timeout = setTimeout(() => {
    toastTimeouts.delete(toastId)
    dispatch({
      type: 'REMOVE_TOAST',
      toastId: toastId,
    })
  }, TOAST_REMOVE_DELAY)

  toastTimeouts.set(toastId, timeout)
}

export const reducer = (state: State, action: Action): State => {
  switch (action.type) {
    case 'ADD_TOAST':
      return {
        ...state,
        toasts: [action.toast, ...state.toasts].slice(0, TOAST_LIMIT),
      }

    case 'UPDATE_TOAST':
      return {
        ...state,
        toasts: state.toasts.map(t =>
          t.id === action.toast.id ? { ...t, ...action.toast } : t
        ),
      }

    case 'DISMISS_TOAST': {
      const { toastId } = action

      if (toastId) {
        addToRemoveQueue(toastId)
      } else {
        state.toasts.forEach(toast => {
          addToRemoveQueue(toast.id)
        })
      }

      return {
        ...state,
        toasts: state.toasts.map(t =>
          t.id === toastId || toastId === undefined
            ? {
                ...t,
                open: false,
              }
            : t
        ),
      }
    }
    case 'REMOVE_TOAST':
      if (action.toastId === undefined) {
        return {
          ...state,
          toasts: [],
        }
      }
      return {
        ...state,
        toasts: state.toasts.filter(t => t.id !== action.toastId),
      }
  }
}

const listeners: Array<(state: State) => void> = []

let memoryState: State = { toasts: [] }

function dispatch(action: Action) {
  if (action.type === 'REMOVE_TOAST') {
    if (action.toastId === undefined) pushedOutHandlers.clear()
    else pushedOutHandlers.delete(action.toastId)
  }
  memoryState = reducer(memoryState, action)
  listeners.forEach(listener => {
    listener(memoryState)
  })
}

function toast({ ...props }: ToasterToast & { id?: string }) {
  const id = props?.id || genId()

  const update = ({ onPushedOut, ...props }: ToasterToast) => {
    if (onPushedOut) pushedOutHandlers.set(id, onPushedOut)
    dispatch({
      type: 'UPDATE_TOAST',
      toast: { ...props, id },
    })
  }
  const dismiss = () => {
    dispatch({ type: 'DISMISS_TOAST', toastId: id })
    if (pushedOutHandlers.get(id) === props.onPushedOut) pushedOutHandlers.delete(id)
    props.onDismiss?.()
  }
  const { onDismiss, onPushedOut, ...newProps } = props
  const register = () => {
    if (onPushedOut) pushedOutHandlers.set(id, onPushedOut)
    else pushedOutHandlers.delete(id)
  }

  if (props.id) {
    const toastExists = memoryState.toasts.some(t => t.id === props.id)
    if (toastExists) {
      // Shown again: the removal of the closed one must not take it away, and its X answers this one
      cancelRemoval(id)
      register()
      dispatch({
        type: 'UPDATE_TOAST',
        toast: {
          ...newProps,
          open: true,
          onOpenChange: open => {
            if (!open) dismiss()
          },
        },
      })
      return {
        id: props.id,
        dismiss,
        update,
      }
    }
  }

  // Only TOAST_LIMIT toasts are shown: the open ones this one pushes out
  const pushedOut = memoryState.toasts
    .slice(TOAST_LIMIT - 1)
    .filter(item => item.open !== false && pushedOutHandlers.has(item.id))
    .map(item => {
      const handler = pushedOutHandlers.get(item.id)
      pushedOutHandlers.delete(item.id)
      return handler
    })

  dispatch({
    type: 'ADD_TOAST',
    toast: {
      duration: props.duration || TOAST_REMOVE_DELAY,
      ...newProps,
      id,
      open: true,
      onOpenChange: open => {
        if (!open) dismiss()
      },
    },
  })
  // A removal left from an earlier toast with this id must not take this one away
  cancelRemoval(id)
  register()
  // Last, as they can open another toast
  pushedOut.forEach(handler => handler?.())

  return {
    id: id,
    dismiss,
    update,
  }
}

function useToast() {
  const [state, setState] = React.useState<State>(memoryState)

  React.useEffect(() => {
    listeners.push(setState)
    return () => {
      const index = listeners.indexOf(setState)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }, [state])

  return {
    ...state,
    toast,
    dismiss: (toastId?: string) => dispatch({ type: 'DISMISS_TOAST', toastId }),
  }
}

const isTourToastOpen = (state: State) =>
  state.toasts.some(item => item.open !== false && String(item.id).includes('tour'))

/**
 * Whether a question about a tour, or the end of one, is on the screen. Only this changes it: a page
 * with the whole list of toasts would be drawn again for each toast, and an open menu would close.
 */
function useIsTourToastOpen() {
  const [isOpen, setIsOpen] = React.useState(() => isTourToastOpen(memoryState))

  React.useEffect(() => {
    const listener = (state: State) => setIsOpen(isTourToastOpen(state))
    listeners.push(listener)
    return () => {
      const index = listeners.indexOf(listener)
      if (index > -1) {
        listeners.splice(index, 1)
      }
    }
  }, [])

  return isOpen
}

export { useToast, useIsTourToastOpen, toast }
