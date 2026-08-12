/**
 * Public page components — blog listing, article detail, category page.
 * Read-only navigation via <a href="?..."> — bookmarkable, no JS needed.
 */

import { useCSS } from 'server-reactor-stdlib'
import { buildQuery } from 'server-reactor-stdlib/router'
import { useRequest, type WriterNode } from 'server-reactor'
import { Badge, StduiStyle } from 'server-reactor-html-stdui'
import { db } from './api.js'
import { PUBLIC_CSS } from './css.js'

// ── Public Layout ───────────────────────────────────────────────────────

export function PublicLayout({ children }: { children?: WriterNode }): WriterNode {
  const categories = db.listCategories()
  const tags = db.listTags()
  const { classes, style } = useCSS(PUBLIC_CSS)
  return (
    <div>
      {style}
      <StduiStyle />
      <nav class={classes['pub-nav']}>
        <a href="/" class={classes['brand']}>CMS Blog</a>
        <div class={classes['cats']}>
          {categories.map(c => <a href={`/category/${c.slug}`}>{c.name}</a>)}
          <span style="color:#ddd;margin:0 0.25rem">|</span>
          {tags.slice(0, 5).map(t => <a href={`/tag/${t.slug}`}>#{t.name}</a>)}
        </div>
        <a href="/admin" class={classes['admin-link']}>Admin →</a>
      </nav>
      <div class={classes['pub-wrap']}>{children}</div>
      <div class={classes['pub-footer']}>Powered by server-reactor · reactor-mix mode</div>
    </div>
  )
}

// ── Home Page ───────────────────────────────────────────────────────────

export function HomePage(): WriterNode {
  const req = useRequest()
  const query = req.query || {}
  const page = parseInt(query.page as string) || 1
  const pageSize = 10
  const result = db.listArticles({ status: 'published', page, pageSize })
  const categories = db.listCategories()
  const { classes } = useCSS(PUBLIC_CSS)

  return (
    <div>
      <h1 style="font-size:2rem;font-weight:800;margin-bottom:0.5rem;color:#1a1a2e">Latest Articles</h1>
      <p style="color:#666;margin-bottom:2rem">Explore our latest content</p>
      <div class={classes['pub-grid']}>
        {result.rows.map(a => {
          const cat = categories.find(c => c.id === a.category_id)
          const articleTags = db.getArticleTags(a.id)
          return (
            <a href={`/article/${a.id}`} class={classes['pub-card']}>
              <div class={classes['pub-badges']}>
                {cat && <Badge variant="info">{cat.name}</Badge>}
                {articleTags.slice(0, 2).map(t => <a href={`/tag/${t.slug}`} style="text-decoration:none"><Badge>{t.name}</Badge></a>)}
              </div>
              <h2>{a.title}</h2>
              <p>{a.excerpt}</p>
              <div class={classes['meta']}>{new Date(a.created_at * 1000).toLocaleDateString()}</div>
            </a>
          )
        })}
      </div>
      {result.rows.length === 0 && <p style="color:#999;text-align:center;padding:2rem">No articles yet</p>}
      {result.total > pageSize && (
        <div style="display:flex;gap:0.5rem;margin-top:1.5rem;justify-content:center">
          {Array.from({ length: Math.ceil(result.total / pageSize) }, (_, i) => (
            <a href={buildQuery(query, { page: i + 1 })} style={`padding:0.4rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${page === i + 1 ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>{i + 1}</a>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Article Detail ──────────────────────────────────────────────────────

export function ArticlePage({ id }: { id: string }): WriterNode {
  const article = db.getArticleById(id)
  if (!article || article.status !== 'published')
    return <div style="text-align:center;padding:4rem"><h1>404</h1><p>Article not found</p></div>

  const categories = db.listCategories()
  const articleTags = db.getArticleTags(id)
  const cat = categories.find(c => c.id === article.category_id)
  const { classes } = useCSS(PUBLIC_CSS)

  return (
    <div>
      <a href="/" style="color:#667eea;text-decoration:none;font-size:0.875rem">← Back to Home</a>
      <article class={classes['pub-article']}>
        <div class={classes['pub-badges']}>
          {cat && <Badge variant="info">{cat.name}</Badge>}
          {articleTags.map(t => <a href={`/tag/${t.slug}`} style="text-decoration:none"><Badge>{t.name}</Badge></a>)}
        </div>
        <h1>{article.title}</h1>
        <div class={classes['meta']}>{new Date(article.created_at * 1000).toLocaleDateString()}</div>
        <div class={classes['body']} dangerouslySetInnerHTML={{ __html: article.content }}></div>
      </article>
    </div>
  )
}

// ── Category Page ───────────────────────────────────────────────────────

export function CategoryPage({ slug }: { slug: string }): WriterNode {
  const categories = db.listCategories()
  const cat = categories.find(c => c.slug === slug)
  if (!cat) return <div style="text-align:center;padding:4rem"><h1>404</h1><p>Category not found</p></div>

  const req = useRequest()
  const query = req.query || {}
  const page = parseInt(query.page as string) || 1
  const pageSize = 10
  const result = db.listArticles({ status: 'published', categoryId: cat.id, page, pageSize })
  const { classes } = useCSS(PUBLIC_CSS)

  return (
    <div>
      <a href="/" style="color:#667eea;text-decoration:none;font-size:0.875rem">← Back to Home</a>
      <h1 style="font-size:1.75rem;font-weight:700;margin:1rem 0 0.5rem;color:#1a1a2e">{cat.name}</h1>
      <p style="color:#666;margin-bottom:2rem">Articles in {cat.name}</p>
      <div style="display:flex;flex-direction:column;gap:1rem">
        {result.rows.map(a => {
          const articleTags = db.getArticleTags(a.id)
          return (
            <a href={`/article/${a.id}`} class={classes['pub-card']}>
              <div class={classes['pub-badges']}>
                {articleTags.slice(0, 2).map(t => <a href={`/tag/${t.slug}`} style="text-decoration:none"><Badge>{t.name}</Badge></a>)}
              </div>
              <h2>{a.title}</h2>
              <p>{a.excerpt}</p>
              <div class={classes['meta']}>{new Date(a.created_at * 1000).toLocaleDateString()}</div>
            </a>
          )
        })}
        {result.rows.length === 0 && <p style="color:#999;text-align:center;padding:2rem">No articles in this category</p>}
      </div>
      {result.total > pageSize && (
        <div style="display:flex;gap:0.5rem;margin-top:1.5rem;justify-content:center">
          {Array.from({ length: Math.ceil(result.total / pageSize) }, (_, i) => (
            <a href={buildQuery(query, { page: i + 1 })} style={`padding:0.4rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${page === i + 1 ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>{i + 1}</a>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Tag Page ───────────────────────────────────────────────────────────────

export function TagPage({ slug }: { slug: string }): WriterNode {
  const tags = db.listTags()
  const tag = tags.find(t => t.slug === slug)
  if (!tag) return <div style="text-align:center;padding:4rem"><h1>404</h1><p>Tag not found</p></div>

  const req = useRequest()
  const query = req.query || {}
  const page = parseInt(query.page as string) || 1
  const pageSize = 10
  const result = db.listArticlesByTag(slug, { status: 'published', page, pageSize })
  const categories = db.listCategories()
  const { classes } = useCSS(PUBLIC_CSS)

  return (
    <div>
      <a href="/" style="color:#667eea;text-decoration:none;font-size:0.875rem">← Back to Home</a>
      <h1 style="font-size:1.75rem;font-weight:700;margin:1rem 0 0.5rem;color:#1a1a2e">#{tag.name}</h1>
      <p style="color:#666;margin-bottom:2rem">Articles tagged with {tag.name}</p>
      <div style="display:flex;flex-direction:column;gap:1rem">
        {result.rows.map(a => {
          const cat = categories.find(c => c.id === a.category_id)
          return (
            <a href={`/article/${a.id}`} class={classes['pub-card']}>
              {cat && <Badge variant="info">{cat.name}</Badge>}
              <h2>{a.title}</h2>
              <p>{a.excerpt}</p>
              <div class={classes['meta']}>{new Date(a.created_at * 1000).toLocaleDateString()}</div>
            </a>
          )
        })}
        {result.rows.length === 0 && <p style="color:#999;text-align:center;padding:2rem">No articles with this tag</p>}
      </div>
      {result.total > pageSize && (
        <div style="display:flex;gap:0.5rem;margin-top:1.5rem;justify-content:center">
          {Array.from({ length: Math.ceil(result.total / pageSize) }, (_, i) => (
            <a href={buildQuery(query, { page: i + 1 })} style={`padding:0.4rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${page === i + 1 ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>{i + 1}</a>
          ))}
        </div>
      )}
    </div>
  )
}
