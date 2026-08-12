import { useCSSClasses } from 'server-reactor-stdlib'

export function joinClassNames(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function useStduiClassMap(): (name: string) => string {
  const classes = useCSSClasses()
  return (name: string) => classes?.[name] || name
}

export function mapClassNames(mapClass: (name: string) => string, classNames: Array<string | false | null | undefined>): string {
  return classNames
    .filter(Boolean)
    .map(name => {
      const parts = String(name).split(/\s+/).filter(Boolean)
      return parts.map(part => part.startsWith('stdui-') ? mapClass(part) : part).join(' ')
    })
    .filter(Boolean)
    .join(' ')
}
