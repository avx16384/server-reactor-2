import { useAction } from 'server-reactor'

export interface FormModelOptions {
  onSubmit?: (data: Record<string, any>) => void | Promise<void>
}

export function useFormModel(options: FormModelOptions) {
  const handleSubmit = useAction((data: any) => options.onSubmit?.(data || {}))
  return {
    hasSubmit: !!options.onSubmit,
    handleSubmit,
  }
}

export type FormModel = ReturnType<typeof useFormModel>

export interface TextFieldModelOptions {
  value?: string
  disabled?: boolean
  onChange?: (value: string) => void | Promise<void>
  onInput?: (value: string) => void | Promise<void>
}

export function useTextFieldModel(options: TextFieldModelOptions) {
  const handleChange = useAction((value: any) => options.onChange?.(String(value ?? '')))
  const handleInput = useAction((value: any) => options.onInput?.(String(value ?? '')))
  return {
    value: options.value || '',
    disabled: !!options.disabled,
    hasChange: !!options.onChange,
    hasInput: !!options.onInput,
    handleChange,
    handleInput,
  }
}

export type TextFieldModel = ReturnType<typeof useTextFieldModel>

export interface SelectFieldModelOptions extends TextFieldModelOptions {
  options: { value: string; label: string }[]
}

export function useSelectFieldModel(options: SelectFieldModelOptions) {
  return {
    ...useTextFieldModel(options),
    options: options.options,
  }
}

export type SelectFieldModel = ReturnType<typeof useSelectFieldModel>

export interface CheckboxFieldModelOptions {
  checked?: boolean
  disabled?: boolean
  onChange?: (checked: boolean) => void | Promise<void>
}

export function useCheckboxFieldModel(options: CheckboxFieldModelOptions) {
  const handleChange = useAction((value: any) => options.onChange?.(value === true || value === 'true'))
  return {
    checked: !!options.checked,
    disabled: !!options.disabled,
    hasChange: !!options.onChange,
    handleChange,
  }
}

export type CheckboxFieldModel = ReturnType<typeof useCheckboxFieldModel>
