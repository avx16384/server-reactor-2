/**
 * Form components — Form, TextInput, Select, Checkbox, TextArea.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { FormProps, TextInputProps, SelectProps, CheckboxProps, TextAreaProps } from './types.js'
import { useCheckboxFieldModel, useFormModel, useSelectFieldModel, useTextFieldModel } from './form-model.js'

type FormBodyProps = FormProps & { __partialPath: string }
type TextInputBodyProps = TextInputProps & { __partialPath: string }
type SelectBodyProps = SelectProps & { __partialPath: string }
type CheckboxBodyProps = CheckboxProps & { __partialPath: string }
type TextAreaBodyProps = TextAreaProps & { __partialPath: string }

/** <Form action="/api/save" method="post">...fields...</Form> */
export function Form(props: FormProps): WriterNode {
  const partialPath = props.onSubmit ? (props.islandPath || '/stdui/form/submit') : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <FormBody {...props} __partialPath={partialPath} /> })
  }
  const el = <FormBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function FormBody(props: FormBodyProps): WriterNode {
  const model = props.model || useFormModel({ onSubmit: props.onSubmit })
  return (
    <form
      action={props.onSubmit ? undefined : props.action}
      method={props.onSubmit ? undefined : (props.method || 'post')}
      class={`stdui-form ${props.className || ''}`}
      onSubmit={model.hasSubmit ? model.handleSubmit : undefined}
    >
      {props.children}
    </form>
  )
}

/** <TextInput name="email" label="Email" type="email" required /> */
export function TextInput(props: TextInputProps): WriterNode {
  const { onChange, onInput } = props
  const partialPath = (onChange || onInput) ? (props.islandPath || `/stdui/input/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <TextInputBody {...props} __partialPath={partialPath} /> })
  }
  const el = <TextInputBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function TextInputBody(props: TextInputBodyProps): WriterNode {
  const { onChange, onInput } = props
  const model = props.model || useTextFieldModel({ value: props.value, disabled: props.disabled, onChange, onInput })
  return (
    <div class={`stdui-field ${props.wrapperClassName || ''}`}>
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <input
        type={props.type || 'text'}
        name={props.name}
        id={props.name}
        value={model.value}
        placeholder={props.placeholder || ''}
        required={props.required}
        disabled={model.disabled}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''} ${props.className || ''}`}
        style={props.style}
        onChange={model.hasChange ? model.handleChange : undefined}
        onInput={model.hasInput ? model.handleInput : undefined}
      />
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}

/** <Select name="role" label="Role" options={[{value:'admin',label:'Admin'}]} /> */
export function Select(props: SelectProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/select/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <SelectBody {...props} __partialPath={partialPath} /> })
  }
  const el = <SelectBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function SelectBody(props: SelectBodyProps): WriterNode {
  const model = props.model || useSelectFieldModel({ value: props.value, disabled: props.disabled, onChange: props.onChange, options: props.options })
  return (
    <div class={`stdui-field ${props.wrapperClassName || ''}`}>
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <select
        name={props.name}
        id={props.name}
        required={props.required}
        disabled={model.disabled}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''} ${props.className || ''}`}
        style={props.style}
        onChange={model.hasChange ? model.handleChange : undefined}
      >
        {props.placeholder && <option value="">{props.placeholder}</option>}
        {model.options.map(opt => (
          <option value={opt.value} selected={model.value === opt.value}>{opt.label}</option>
        ))}
      </select>
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}

/** <Checkbox name="active" label="Active" checked /> */
export function Checkbox(props: CheckboxProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/checkbox/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <CheckboxBody {...props} __partialPath={partialPath} /> })
  }
  const el = <CheckboxBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function CheckboxBody(props: CheckboxBodyProps): WriterNode {
  const model = props.model || useCheckboxFieldModel({ checked: props.checked, disabled: props.disabled, onChange: props.onChange })
  return (
    <div class={`stdui-field stdui-field-check ${props.wrapperClassName || ''}`}>
      <input
        type="checkbox"
        name={props.name}
        id={props.name}
        checked={model.checked}
        disabled={model.disabled}
        class={`stdui-check ${props.className || ''}`}
        style={props.style}
        onChange={model.hasChange ? model.handleChange : undefined}
      />
      {props.label && <label for={props.name} class="stdui-label-check">{props.label}</label>}
    </div>
  )
}

/** <TextArea name="bio" label="Bio" rows={4} /> */
export function TextArea(props: TextAreaProps): WriterNode {
  const { onChange, onInput } = props
  const partialPath = (onChange || onInput) ? (props.islandPath || `/stdui/textarea/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <TextAreaBody {...props} __partialPath={partialPath} /> })
  }
  const el = <TextAreaBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function TextAreaBody(props: TextAreaBodyProps): WriterNode {
  const { onChange, onInput } = props
  const model = props.model || useTextFieldModel({ value: props.value, disabled: props.disabled, onChange, onInput })
  return (
    <div class={`stdui-field ${props.wrapperClassName || ''}`}>
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <textarea
        name={props.name}
        id={props.name}
        rows={props.rows || 3}
        placeholder={props.placeholder || ''}
        required={props.required}
        disabled={model.disabled}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''} ${props.className || ''}`}
        style={props.style}
        onChange={model.hasChange ? model.handleChange : undefined}
        onInput={model.hasInput ? model.handleInput : undefined}
      >{model.value}</textarea>
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}
