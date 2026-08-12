import {
  useAction,
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { WizardStep } from './types.js'

export interface WizardModelOptions {
  steps: WizardStep[]
  queryParam?: string
  onSubmit: (args?: any) => void | Promise<void>
}

export function useWizardModel(options: WizardModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const queryParam = options.queryParam || 'step'
  const currentStep = Math.min(
    Math.max(parseInt(query[queryParam] as string) || 0, 0),
    Math.max(options.steps.length - 1, 0)
  )
  const handleSubmit = useAction((args: any) => {
    options.onSubmit(args)
  })

  function goStep(step: number): void {
    patchQuery({ [queryParam]: String(step) })
  }

  return {
    steps: options.steps,
    queryParam,
    currentStep,
    isFirst: currentStep === 0,
    isLast: currentStep === options.steps.length - 1,
    goStep,
    handleSubmit,
  }
}

export type WizardModel = ReturnType<typeof useWizardModel>
