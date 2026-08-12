/**
 * Wizard — multi-step form with back/next navigation.
 *
 * Uses useAction for final submission — NO form POST.
 * Step navigation uses sidecar query patches, not normal links.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { useCSS, Partial } from 'server-reactor-stdlib'
import type { WizardProps } from './types.js'
import { useWizardModel } from './wizard-model.js'

type WizardBodyProps = WizardProps & { __partialPath: string }

/**
 * Wizard — multi-step form with back/next navigation.
 *
 * <Wizard
 *   onSubmit={() => doRegister()}
 *   steps={[
 *     { title: 'Account', content: <AccountFields /> },
 *     { title: 'Profile', content: <ProfileFields /> },
 *     { title: 'Confirm', content: <ConfirmStep /> },
 *   ]}
 * />
 *
 * Current step driven by query param (default: ?step=0).
 */
export function Wizard(props: WizardProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/wizard/${props.className || 'form'}`
  useIsland(partialPath, {
    render: () => <WizardBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <WizardBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function WizardBody(props: WizardBodyProps): WriterNode {
  const { steps, onSubmit, queryParam = 'step', className } = props
  const model = props.model || useWizardModel({ steps, onSubmit, queryParam })

  const { classes, style } = useCSS(`
    .wizard{font-family:inherit}
    .wizard-steps{display:flex;margin-bottom:1.5rem;border-bottom:1px solid #e0e0e0;padding-bottom:0}
    .wizard-step-indicator{flex:1;text-align:center;padding:.5rem;font-size:.8rem;color:#999;position:relative}
    .wizard-step-indicator-active{color:#667eea;font-weight:600}
    .wizard-step-indicator-done{color:#28a745}
    .wizard-step-num{display:inline-block;width:1.5rem;height:1.5rem;line-height:1.5rem;border-radius:50%;background:#e0e0e0;color:#666;font-size:.75rem;margin-right:.35rem;text-align:center}
    .wizard-step-num-active{background:#667eea;color:#fff}
    .wizard-step-num-done{background:#28a745;color:#fff}
    .wizard-content{margin-bottom:1.5rem}
    .wizard-actions{display:flex;justify-content:space-between;gap:.5rem}
  `)

  return (
    <div class={`${classes.wizard} ${className || ''}`}>
      {style}
      {/* Step indicators */}
      <div class={classes['wizard-steps']}>
        {model.steps.map((step, i) => (
          <div class={`${classes['wizard-step-indicator']} ${i === model.currentStep ? classes['wizard-step-indicator-active'] : ''} ${i < model.currentStep ? classes['wizard-step-indicator-done'] : ''}`}>
            <span class={`${classes['wizard-step-num']} ${i === model.currentStep ? classes['wizard-step-num-active'] : ''} ${i < model.currentStep ? classes['wizard-step-num-done'] : ''}`}>{i < model.currentStep ? '✓' : String(i + 1)}</span>
            {step.title}
          </div>
        ))}
      </div>

      {/* Current step content */}
      <div class={classes['wizard-content']}>
        {model.steps[model.currentStep]?.content}
      </div>

      {/* Navigation */}
      <div class={classes['wizard-actions']}>
        {!model.isFirst ? (
          <button type="button" onClick={() => model.goStep(model.currentStep - 1)} class="stdui-btn stdui-btn-ghost">‹ Back</button>
        ) : <span />}
        {model.isLast ? (
          <button type="button" class="stdui-btn stdui-btn-primary" onClick={model.handleSubmit}>Submit</button>
        ) : (
          <button type="button" onClick={() => model.goStep(model.currentStep + 1)} class="stdui-btn stdui-btn-primary">Next ›</button>
        )}
      </div>
    </div>
  )
}
