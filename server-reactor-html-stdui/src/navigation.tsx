/**
 * Navigation components — NavBar, Footer, BackToTop.
 *
 * NavBar uses query-backed tab switching: clicking a link patches the query
 * param and the Partial island re-renders with the new active state. When
 * a link has an explicit href, it falls back to normal anchor navigation.
 *
 * Footer is a pure display component with sections, links, and copyright.
 *
 * BackToTop is a fixed-position button that appears after the user scrolls
 * past a threshold. The threshold check is client-side (inline <script>);
 * the click invokes the sidecar onScrollTop handler if provided, and falls
 * back to a normal `window.scrollTo(0, 0)` otherwise.
 */

import {
  useAction,
  useIsland,
  useSimpleRequest,
  type WriterNode,
} from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { BackToTopProps, FooterProps, NavBarProps } from './types.js'

type NavBarBodyProps = NavBarProps & { __partialPath: string }

// ── NavBar ─────────────────────────────────────────────────────────────

/**
 * NavBar — horizontal navigation bar with query-backed tab switching.
 *
 * Links without an `href` patch the `nav` query param (or the custom
 * `queryParam`) so the Partial island re-renders with the new active state.
 * Links with an `href` fall back to normal anchor navigation.
 */
export function NavBar(props: NavBarProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/navbar/${encodeURIComponent(props.queryParam || 'nav')}`
  useIsland(partialPath, {
    render: () => <NavBarBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <NavBarBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function NavBarBody(props: NavBarBodyProps): WriterNode {
  const { brand, brandHref = '/', links, actions, className } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const queryParam = props.queryParam || 'nav'
  const pp = `, '${props.__partialPath}'`

  const queryIndex = Number.parseInt(String(query[queryParam] || ''), 10)
  const defaultIndex = props.defaultIndex ?? 0
  const activeIndex = Number.isFinite(queryIndex)
    ? Math.min(Math.max(queryIndex, 0), Math.max(links.length - 1, 0))
    : Math.min(Math.max(defaultIndex, 0), Math.max(links.length - 1, 0))

  return (
    <nav class={`stdui-navbar ${className || ''}`} role="navigation">
      {brand && <a class="stdui-navbar-brand" href={brandHref}>{brand}</a>}
      <ul class="stdui-navbar-links">
        {links.map((link, index) => {
          const isActive = index === activeIndex || (!query[queryParam] && link.active)
          const linkClass = `stdui-navbar-link${isActive ? ' stdui-navbar-link-active' : ''}`
          if (link.href) {
            return (
              <li class="stdui-navbar-item">
                <a class={linkClass} href={link.href} aria-current={isActive ? 'page' : undefined}>{link.label}</a>
              </li>
            )
          }
          // Inline __rc.patch() for query-only updates — same pattern as
          // datagrid.tsx column headers.
          return (
            <li class="stdui-navbar-item">
              <button
                type="button"
                class={linkClass}
                aria-current={isActive ? 'page' : undefined}
                onclick={`__rc.patch({${JSON.stringify(queryParam)}: ${index}}${pp})`}
              >{link.label}</button>
            </li>
          )
        })}
      </ul>
      {actions && <div class="stdui-navbar-actions">{actions}</div>}
    </nav>
  )
}

// ── Footer ─────────────────────────────────────────────────────────────

/**
 * Footer — pure display component with sections, links, and copyright.
 */
export function Footer(props: FooterProps): WriterNode {
  const { sections = [], copyright, className } = props
  return (
    <footer class={`stdui-footer ${className || ''}`} role="contentinfo">
      {sections.length > 0 && (
        <div class="stdui-footer-sections">
          {sections.map((section) => (
            <div class="stdui-footer-section">
              {section.title && <h3 class="stdui-footer-title">{section.title}</h3>}
              {section.links && section.links.length > 0 && (
                <ul class="stdui-footer-links">
                  {section.links.map((link) => (
                    <li class="stdui-footer-link-item">
                      {link.href
                        ? <a class="stdui-footer-link" href={link.href}>{link.label}</a>
                        : <span class="stdui-footer-link">{link.label}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {section.content && <div class="stdui-footer-content">{section.content}</div>}
            </div>
          ))}
        </div>
      )}
      {copyright && <div class="stdui-footer-copyright">{copyright}</div>}
    </footer>
  )
}

// ── BackToTop ──────────────────────────────────────────────────────────

/**
 * BackToTop — fixed-position button that appears after the user scrolls
 * past a threshold. The threshold check is client-side (inline <script>);
 * the click invokes the sidecar onScrollTop handler if provided, and falls
 * back to a normal `window.scrollTo(0, 0)` otherwise.
 */
export function BackToTop(props: BackToTopProps): WriterNode {
  const { threshold = 300, label = '↑ Top', className } = props
  const btnId = `stdui-backtotop-${Math.round(threshold)}`

  // Sidecar scroll-top handler. When provided, the server-side handler runs
  // before the partial refresh. We still emit window.scrollTo() so the page
  // actually scrolls regardless of the server response.
  const scrollTopHandler = useAction(() => {
    if (props.onScrollTop) return props.onScrollTop()
  })

  // Inline client-side script: toggles button visibility based on scrollY
  // and invokes window.scrollTo on click. If a sidecar handler is attached
  // (i.e. onScrollTop was provided), we also click a hidden trigger button
  // so the framework-generated onClick routes through the sidecar.
  const triggerId = props.onScrollTop ? `${btnId}-trigger` : null
  const visibilityScript = <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var btn = document.getElementById(${JSON.stringify(btnId)});
  if (!btn || btn.dataset.stduiBack === '1') return;
  btn.dataset.stduiBack = '1';
  var threshold = ${Number(threshold) || 0};
  function sync() {
    if (window.scrollY >= threshold) btn.classList.add('stdui-backtotop-visible');
    else btn.classList.remove('stdui-backtotop-visible');
  }
  window.addEventListener('scroll', sync, { passive: true });
  sync();
  btn.addEventListener('click', function () {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    ${triggerId ? `var t = document.getElementById(${JSON.stringify(triggerId)}); if (t) t.click();` : ''}
  });
})();
  ` }} />

  return (
    <span>
      <button
        id={btnId}
        type="button"
        class={`stdui-backtotop ${className || ''}`}
        aria-label="Back to top"
      >{label}</button>
      {triggerId && (
        <button
          id={triggerId}
          type="button"
          class="stdui-backtotop-trigger"
          aria-hidden="true"
          tabIndex={-1}
          onClick={scrollTopHandler}
        >scroll</button>
      )}
      {visibilityScript}
    </span>
  )
}
