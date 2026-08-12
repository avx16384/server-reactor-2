declare module '../../../../../scripts/playwright-local-chromium.mjs' {
  import type { Browser } from 'playwright'

  export function localChromiumPath(): string | undefined
  export function launchLocalChromium(): Promise<Browser>
}
