import { useAction } from 'server-reactor'
import type { DropdownOption, RadioOption } from './types.js'

export interface InputControlModelOptions<T> {
  value?: T
  disabled?: boolean
  onChange?: (value: T) => void | Promise<void>
  parse?: (value: any) => T
}

export function useInputControlModel<T>(options: InputControlModelOptions<T>) {
  const parse = options.parse || ((value: any) => value as T)
  const handleChange = useAction((value: any) => {
    if (options.onChange) options.onChange(parse(value))
  })
  return {
    value: options.value,
    disabled: !!options.disabled,
    hasChange: !!options.onChange,
    handleChange,
    parse,
  }
}

export type InputControlModel<T> = ReturnType<typeof useInputControlModel<T>>

export interface DropdownModelOptions extends InputControlModelOptions<string> {
  options: DropdownOption[]
}

export function useDropdownModel(options: DropdownModelOptions) {
  const control = useInputControlModel<string>({
    ...options,
    parse: value => String(value),
  })
  return {
    ...control,
    options: options.options,
  }
}

export type DropdownModel = ReturnType<typeof useDropdownModel>

export interface NumericInputModelOptions extends InputControlModelOptions<number> {
  min?: number
  max?: number
  step?: number
}

export function useNumericInputModel(options: NumericInputModelOptions) {
  const step = options.step ?? 1
  const control = useInputControlModel<number>({
    ...options,
    parse: value => Number(value),
  })
  const value = options.value
  return {
    ...control,
    step,
    decrementValue: String((value ?? 0) - step),
    incrementValue: String((value ?? 0) + step),
    decrementDisabled: !!options.disabled || (options.min !== undefined && value !== undefined && value <= options.min),
    incrementDisabled: !!options.disabled || (options.max !== undefined && value !== undefined && value >= options.max),
  }
}

export type NumericInputModel = ReturnType<typeof useNumericInputModel>

export function useSliderModel(options: InputControlModelOptions<number>) {
  return useInputControlModel<number>({
    ...options,
    parse: value => Number(value),
  })
}

export type SliderModel = ReturnType<typeof useSliderModel>

export function useToggleModel(options: InputControlModelOptions<boolean>) {
  return useInputControlModel<boolean>({
    ...options,
    parse: value => value === 'true' || value === true,
  })
}

export type ToggleModel = ReturnType<typeof useToggleModel>

export function useColorInputModel(options: InputControlModelOptions<string>) {
  return useInputControlModel<string>({
    ...options,
    parse: value => String(value),
  })
}

export type ColorInputModel = ReturnType<typeof useColorInputModel>

export interface RadioGroupModelOptions extends InputControlModelOptions<string> {
  options: RadioOption[]
}

export function useRadioGroupModel(options: RadioGroupModelOptions) {
  const control = useInputControlModel<string>({
    ...options,
    parse: value => String(value),
  })
  return {
    ...control,
    options: options.options,
  }
}

export type RadioGroupModel = ReturnType<typeof useRadioGroupModel>
