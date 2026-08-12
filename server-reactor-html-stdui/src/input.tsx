/**
 * Input components — NumericInput, Slider, Toggle, ColorInput, RadioGroup.
 *
 * All mutation-capable inputs use useAction + useIsland + <Partial>
 * for sidecar mechanism + partial refresh — NO form POST.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type {
  NumericInputProps, SliderProps, ToggleProps,
  ColorInputProps, RadioGroupProps, RadioOption,
} from './types.js'
import {
  useColorInputModel,
  useNumericInputModel,
  useRadioGroupModel,
  useSliderModel,
  useToggleModel,
} from './input-model.js'

type NumericInputBodyProps = NumericInputProps & { __partialPath: string }
type SliderBodyProps = SliderProps & { __partialPath: string }
type ToggleBodyProps = ToggleProps & { __partialPath: string }
type ColorInputBodyProps = ColorInputProps & { __partialPath: string }
type RadioGroupBodyProps = RadioGroupProps & { __partialPath: string }

// ── NumericInput ────────────────────────────────────────────────────────

/** Number input with step buttons, optional onChange sidecar callback */
export function NumericInput(props: NumericInputProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/numeric/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <NumericInputBody {...props} __partialPath={partialPath} /> })
  }
  const el = <NumericInputBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function NumericInputBody(props: NumericInputBodyProps): WriterNode {
  const { name, label, value, min, max, step = 1, placeholder, required, disabled, error, onChange, className } = props
  const model = props.model || useNumericInputModel({ value, min, max, step, disabled, onChange })

  return (
    <div class={`stdui-field ${className || ''}`}>
      {label && <label for={name} class="stdui-label">{label}</label>}
      <div class="stdui-numeric">
          <button type="button" class="stdui-numeric-btn stdui-numeric-dec"
          disabled={model.decrementDisabled}
          onClick={model.hasChange ? () => model.handleChange(model.decrementValue) : undefined}
        >−</button>
        <input
          type="number"
          name={name}
          id={name}
          value={value ?? ''}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          required={required}
          disabled={model.disabled}
          class={`stdui-numeric-input ${error ? 'stdui-input-error' : ''}`}
          onChange={model.hasChange ? model.handleChange : undefined}
        />
        <button type="button" class="stdui-numeric-btn stdui-numeric-inc"
          disabled={model.incrementDisabled}
          onClick={model.hasChange ? () => model.handleChange(model.incrementValue) : undefined}
        >+</button>
      </div>
      {error && <span class="stdui-error">{error}</span>}
    </div>
  )
}

// ── Slider ──────────────────────────────────────────────────────────────

/** Range slider with optional onChange sidecar callback */
export function Slider(props: SliderProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/slider/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <SliderBody {...props} __partialPath={partialPath} /> })
  }
  const el = <SliderBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function SliderBody(props: SliderBodyProps): WriterNode {
  const { name, label, value, min = 0, max = 100, step = 1, onChange, disabled, className } = props
  const model = props.model || useSliderModel({ value, disabled, onChange })

  return (
    <div class={`stdui-field ${className || ''}`}>
      {label && <label for={name} class="stdui-label">{label}</label>}
      <div class="stdui-slider">
        <input
          type="range"
          name={name}
          id={name}
          value={value ?? min}
          min={min}
          max={max}
          step={step}
          disabled={model.disabled}
          class="stdui-slider-input"
          onInput={model.hasChange ? model.handleChange : undefined}
        />
        <span class="stdui-slider-value">{model.value ?? min}</span>
      </div>
    </div>
  )
}

// ── Toggle ──────────────────────────────────────────────────────────────

/** Toggle switch with optional onChange sidecar callback */
export function Toggle(props: ToggleProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/toggle/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <ToggleBody {...props} __partialPath={partialPath} /> })
  }
  const el = <ToggleBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function ToggleBody(props: ToggleBodyProps): WriterNode {
  const { name, label, checked = false, disabled, onChange, className } = props
  const model = props.model || useToggleModel({ value: checked, disabled, onChange })

  return (
    <div class={`stdui-field stdui-field-toggle ${className || ''}`}>
      <label class="stdui-toggle">
        <input
          type="checkbox"
          name={name}
          id={name}
          checked={!!model.value}
          disabled={model.disabled}
          class="stdui-toggle-input"
          onChange={model.hasChange ? model.handleChange : undefined}
        />
        <span class="stdui-toggle-track">
          <span class="stdui-toggle-thumb" />
        </span>
      </label>
      {label && <span class="stdui-label stdui-label-toggle">{label}</span>}
    </div>
  )
}

// ── ColorInput ──────────────────────────────────────────────────────────

/** Color picker input with optional onChange sidecar callback */
export function ColorInput(props: ColorInputProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/color/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <ColorInputBody {...props} __partialPath={partialPath} /> })
  }
  const el = <ColorInputBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function ColorInputBody(props: ColorInputBodyProps): WriterNode {
  const { name, label, value = '#000000', onChange, disabled, className } = props
  const model = props.model || useColorInputModel({ value, disabled, onChange })

  return (
    <div class={`stdui-field ${className || ''}`}>
      {label && <label for={name} class="stdui-label">{label}</label>}
      <div class="stdui-color">
        <input
          type="color"
          name={name}
          id={name}
          value={model.value || '#000000'}
          disabled={model.disabled}
          class="stdui-color-input"
          onInput={model.hasChange ? model.handleChange : undefined}
        />
        <span class="stdui-color-value">{model.value || '#000000'}</span>
      </div>
    </div>
  )
}

// ── RadioGroup ───────────────────────────────────────────────────────────

/** Radio button group with optional onChange sidecar callback */
export function RadioGroup(props: RadioGroupProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/radio/${props.name}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <RadioGroupBody {...props} __partialPath={partialPath} /> })
  }
  const el = <RadioGroupBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function RadioGroupBody(props: RadioGroupBodyProps): WriterNode {
  const { name, label, options, value, onChange, disabled, className } = props
  const model = props.model || useRadioGroupModel({ options, value, disabled, onChange })

  return (
    <div class={`stdui-field ${className || ''}`}>
      {label && <span class="stdui-label">{label}</span>}
      <div class="stdui-radio-group">
        {model.options.map((opt: RadioOption) => (
          <label class="stdui-radio">
            <input
              type="radio"
              name={name}
              value={opt.value}
              checked={model.value === opt.value}
              disabled={model.disabled}
              class="stdui-radio-input"
              onChange={model.hasChange ? model.handleChange : undefined}
            />
            <span class="stdui-radio-label">{opt.label}</span>
          </label>
        ))}
      </div>
    </div>
  )
}
