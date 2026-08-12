/**
 * Admin page components — useAction + onClick for all mutations.
 * NO form POST — only sidecar mechanism.
 */

import {
  useRequest,
  useAction,
  useServerFunction,
  type WriterNode,
} from 'server-reactor'
import { getSidecarScript, getClientFnScriptHtml } from 'server-reactor-light-client'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { useCSS } from 'server-reactor-stdlib'
import { buildQuery } from 'server-reactor-stdlib/router'
import { Badge, Card, StduiStyle } from 'server-reactor-html-stdui'
import { db } from './api.js'
import { ADMIN_CSS } from './css.js'

// ── Admin Layout ────────────────────────────────────────────────────────

export function AdminLayout({ children }: { children?: WriterNode }): WriterNode {
  const req = useRequest()
  const path = req.path || '/'
  const { classes, style } = useCSS(ADMIN_CSS)
  const navItems = [
    { href: '/admin', label: 'Dashboard', match: path === '/admin' },
    { href: '/admin/articles', label: 'Articles', match: path === '/admin/articles' },
    { href: '/admin/articles/new', label: 'New Article', match: path === '/admin/articles/new' },
    { href: '/admin/categories', label: 'Categories', match: path === '/admin/categories' },
    { href: '/admin/tags', label: 'Tags', match: path === '/admin/tags' },
  ]
  return (
    <div class={classes['admin-wrap']}>
      {style}
      <StduiStyle />
      <nav class={classes['admin-nav']}>
        <h2>CMS Admin</h2>
        <ul>
          {navItems.map(n => <li><a href={n.href} class={n.match ? classes['active'] : ''}>{n.label}</a></li>)}
          <li class={classes['sub']}><a href="/">← Public Site</a></li>
        </ul>
      </nav>
      <main class={classes['admin-main']}>{children}</main>
      {getSidecarScript()}{getClientFnScriptHtml('cms-server')}
    </div>
  )
}

// ── Admin Dashboard ─────────────────────────────────────────────────────

export function AdminDashboard(): WriterNode {
  const stats = db.getStats()
  const { classes } = useCSS(ADMIN_CSS)
  return (
    <div>
      <h1 style="font-size:1.5rem;font-weight:700;margin-bottom:1.5rem;color:#1a1a2e">Dashboard</h1>
      <div class={classes['admin-stats']}>
        <Card title={String(stats.articles)}><p style="color:#888;font-size:0.85rem">Total Articles</p></Card>
        <Card title={String(stats.published)}><p style="color:#888;font-size:0.85rem">Published</p></Card>
        <Card title={String(stats.drafts)}><p style="color:#888;font-size:0.85rem">Drafts</p></Card>
        <Card title={String(stats.categories)}><p style="color:#888;font-size:0.85rem">Categories</p></Card>
      </div>
      <h2 style="font-size:1.1rem;font-weight:600;margin-bottom:1rem">Recent Articles</h2>
      <ArticleTable limit={5} />
    </div>
  )
}

// ── Article Table (useAction for delete/toggle) ────────────────────────

export function ArticleTable({ limit }: { limit?: number }): WriterNode {
  const req = useRequest()
  const query = req.query || {}
  const page = parseInt(query.page as string) || 1
  const pageSize = limit || 20

  const result = db.listArticles({
    status: query.status as string || undefined,
    categoryId: query.categoryId as string || undefined,
    search: query.search as string || undefined,
    page, pageSize,
  })
  const categories = db.listCategories()

  const deleteArticle = useAction((args: any) => {
    db.deleteArticle(args.id)
  })

  const toggleFeatured = useAction((args: any) => {
    const article = db.getArticleById(args.id)
    if (article) db.updateArticle(args.id, { featured: article.featured ? 0 : 1 })
  })

  const toggleStatus = useAction((args: any) => {
    const article = db.getArticleById(args.id)
    if (article) db.updateArticle(args.id, { status: article.status === 'published' ? 'draft' : 'published' })
  })

  const { classes } = useCSS(ADMIN_CSS)
  const currentStatus = (query.status as string) || ''
  const currentCatId = (query.categoryId as string) || ''
  const currentSearch = (query.search as string) || ''

  return (
    <div>
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem">
        <div style="display:flex;gap:0.5rem;align-items:center;flex-wrap:wrap">
          <a href={buildQuery(query, { status: undefined })} style={`padding:0.35rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${!currentStatus ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>All</a>
        <a href={buildQuery(query, { status: 'published' })} style={`padding:0.35rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${currentStatus === 'published' ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>Published</a>
        <a href={buildQuery(query, { status: 'draft' })} style={`padding:0.35rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${currentStatus === 'draft' ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>Drafts</a>
        <span style="margin:0 0.5rem;color:#ddd">|</span>
        <a href={buildQuery(query, { categoryId: undefined })} style={`padding:0.35rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${!currentCatId ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>All Categories</a>
        {categories.map(c => (
          <a href={buildQuery(query, { categoryId: c.id })} style={`padding:0.35rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${currentCatId === c.id ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>{c.name}</a>
        ))}
        </div>
        <a href="/admin/articles/new" class="stdui-btn stdui-btn-primary stdui-btn-sm" style="text-decoration:none">+ New Article</a>
      </div>
      <form method="get" action="/admin/articles" style="display:flex;gap:0.5rem;margin-bottom:1rem;align-items:center">
        <input name="search" type="text" placeholder="Search articles..." value={currentSearch} style="flex:1;max-width:300px;padding:0.5rem 0.75rem;border:1px solid #ddd;border-radius:6px;font-size:0.9rem" />
        <button class="stdui-btn stdui-btn-ghost stdui-btn-sm" type="submit">Search</button>
        {currentSearch && <a href={buildQuery(query, { search: undefined })} style="font-size:0.8rem;color:#dc3545;text-decoration:none">Clear</a>}
        {currentStatus && <input type="hidden" name="status" value={currentStatus} />}
        {currentCatId && <input type="hidden" name="categoryId" value={currentCatId} />}
        <input type="hidden" name="page" value="1" />
      </form>
      <table class={classes['admin-table']}>
        <thead>
          <tr>
            <th>Title</th>
            <th>Category</th>
            <th>Status</th>
            <th>Featured</th>
            <th>Created</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map(a => {
            const cat = categories.find(c => c.id === a.category_id)
            return (
              <tr>
                <td><a href={`/admin/articles/${a.id}/edit`} style="color:#667eea;text-decoration:none;font-weight:500">{a.title}</a></td>
                <td>{cat?.name || '—'}</td>
                <td><Badge variant={a.status === 'published' ? 'info' : 'warning'}>{a.status}</Badge></td>
                <td>{a.featured ? '★' : ''}</td>
                <td>{new Date(a.created_at * 1000).toLocaleDateString()}</td>
                <td class={classes['admin-actions']}>
                  <button class="stdui-btn stdui-btn-ghost stdui-btn-sm" type="button" onClick={() => toggleStatus({ id: a.id })}>
                    {a.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  <button class="stdui-btn stdui-btn-ghost stdui-btn-sm" type="button" onClick={() => toggleFeatured({ id: a.id })}>
                    {a.featured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button class="stdui-btn stdui-btn-danger stdui-btn-sm" type="button" onClick={() => deleteArticle({ id: a.id })}>
                    Delete
                  </button>
                </td>
              </tr>
            )
          })}
          {result.rows.length === 0 && <tr><td colspan={6} style="text-align:center;color:#999;padding:2rem">No articles found</td></tr>}
        </tbody>
      </table>
      {result.total > pageSize && (
        <div style="display:flex;gap:0.5rem;margin-top:1rem;justify-content:center">
          {Array.from({ length: Math.ceil(result.total / pageSize) }, (_, i) => (
            <a href={buildQuery(query, { page: i + 1 })} style={`padding:0.4rem 0.75rem;border-radius:4px;text-decoration:none;font-size:0.85rem;${page === i + 1 ? 'background:#667eea;color:#fff' : 'background:#eee;color:#555'}`}>{i + 1}</a>
          ))}
        </div>
      )}
    </div>
  )
}

// ── Article Editor (useAction for save/publish/delete) ──────────────────

export function ArticleEditor({ articleId }: { articleId?: string }): WriterNode {
  const article = articleId ? db.getArticleById(articleId) : null
  const categories = db.listCategories()
  const existingTags = articleId ? db.getArticleTags(articleId) : []

  // Server function for saving article data
  const saveArticle = useServerFunction(async (data: any) => {
    const tags = (data.tags || '').split(',').map((t: string) => t.trim()).filter(Boolean)
    if (data.articleId) {
      db.updateArticle(data.articleId, {
        title: data.title, content: data.content, excerpt: data.excerpt,
        categoryId: data.categoryId || undefined, status: data.status,
      })
      db.setArticleTags(data.articleId, tags)
    } else {
      const a = db.createArticle({
        title: data.title, content: data.content, excerpt: data.excerpt,
        categoryId: data.categoryId || undefined, authorId: 'admin',
        status: data.status, tags,
      })
      return { ok: true, id: a.id }
    }
    return { ok: true }
  })

  // Server function for deleting article
  const deleteArticle = useServerFunction(async (data: any) => {
    if (data.articleId) db.deleteArticle(data.articleId)
    return { ok: true }
  })

  // Client function: gather form data and call server save
  const handleSave = useClientFunction(async () => {
    const data = {
      articleId: __deps.articleId,
      title: (document.getElementById('ed-title') as HTMLInputElement).value,
      content: (document.getElementById('ed-content') as HTMLTextAreaElement).value,
      excerpt: (document.getElementById('ed-excerpt') as HTMLInputElement).value,
      categoryId: (document.getElementById('ed-category') as HTMLSelectElement).value,
      status: (document.getElementById('ed-status') as HTMLSelectElement).value,
      tags: (document.getElementById('ed-tags') as HTMLInputElement).value,
    }
    const result = await __deps.saveArticle(data)
    if (result.ok) {
      if (result.id) location.href = '/admin/articles/' + result.id + '/edit'
      else alert('Saved!')
    } else alert('Save failed')
  }, { articleId: articleId || '', saveArticle })

  // Client function: save + publish
  const handlePublish = useClientFunction(async () => {
    const data = {
      articleId: __deps.articleId,
      title: (document.getElementById('ed-title') as HTMLInputElement).value,
      content: (document.getElementById('ed-content') as HTMLTextAreaElement).value,
      excerpt: (document.getElementById('ed-excerpt') as HTMLInputElement).value,
      categoryId: (document.getElementById('ed-category') as HTMLSelectElement).value,
      status: 'published',
      tags: (document.getElementById('ed-tags') as HTMLInputElement).value,
    }
    const result = await __deps.saveArticle(data)
    if (result.ok) {
      if (result.id) location.href = '/admin/articles/' + result.id + '/edit'
      else alert('Published!')
    } else alert('Publish failed')
  }, { articleId: articleId || '', saveArticle })

  // Client function: delete
  const handleDelete = useClientFunction(async () => {
    if (!confirm('Delete this article?')) return
    const result = await __deps.deleteArticle({ articleId: __deps.articleId })
    if (result.ok) location.href = '/admin/articles'
  }, { articleId: articleId || '', deleteArticle })

  const { classes } = useCSS(ADMIN_CSS)

  return (
    <div>
      <div class={classes['admin-toolbar']}>
        <div style="display:flex;align-items:center;gap:1rem">
          <a href="/admin/articles" style="color:#667eea;text-decoration:none;font-size:0.875rem">← Articles</a>
          <h1>{articleId ? 'Edit Article' : 'New Article'}</h1>
        </div>
        <div style="display:flex;gap:0.5rem">
          <button class="stdui-btn stdui-btn-primary" type="button" onClick={handleSave}>Save</button>
          {(!article || article.status !== 'published') && <button class="stdui-btn stdui-btn-primary" type="button" onClick={handlePublish}>Publish</button>}
          {articleId && <button class="stdui-btn stdui-btn-ghost" type="button" onClick={handleDelete}>Delete</button>}
          {articleId && article?.status === 'published' && <a href={`/article/${articleId}`} target="_blank" class="stdui-btn stdui-btn-ghost" style="text-decoration:none">View on site</a>}
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 280px;gap:1.5rem">
        <div style="display:flex;flex-direction:column;gap:1rem">
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Title</label>
            <input id="ed-title" type="text" value={article?.title || ''} style="width:100%;padding:0.6rem;border:1px solid #ddd;border-radius:6px;font-size:1rem" />
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Content</label>
            <textarea id="ed-content" rows={20} style="width:100%;padding:0.6rem;border:1px solid #ddd;border-radius:6px;font-size:0.95rem;font-family:monospace">{article?.content || ''}</textarea>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Excerpt</label>
            <input id="ed-excerpt" type="text" value={article?.excerpt || ''} style="width:100%;padding:0.6rem;border:1px solid #ddd;border-radius:6px;font-size:0.95rem" />
          </div>
        </div>
        <div style="display:flex;flex-direction:column;gap:1rem">
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Status</label>
            <select id="ed-status" style="width:100%;padding:0.5rem;border:1px solid #ddd;border-radius:6px">
              <option value="draft" selected={article?.status !== 'published'}>Draft</option>
              <option value="published" selected={article?.status === 'published'}>Published</option>
            </select>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Category</label>
            <select id="ed-category" style="width:100%;padding:0.5rem;border:1px solid #ddd;border-radius:6px">
              <option value="">— None —</option>
              {categories.map(c => <option value={c.id} selected={article?.category_id === c.id}>{c.name}</option>)}
            </select>
          </div>
          <div>
            <label style="display:block;font-weight:600;margin-bottom:0.25rem;font-size:0.85rem">Tags (comma separated)</label>
            <input id="ed-tags" type="text" value={existingTags.map(t => t.name).join(', ')} style="width:100%;padding:0.5rem;border:1px solid #ddd;border-radius:6px" />
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Category Manager (useAction for add/delete) ─────────────────────────

export function CategoryManager(): WriterNode {
  const categories = db.listCategories()

  // Server function for adding a category
  const addCategory = useServerFunction(async (data: any) => {
    if (data.name && data.name.trim()) {
      db.createCategory({ name: data.name.trim() })
    }
    return { ok: true }
  })

  // Client function: read input value and call server
  const handleAddCategory = useClientFunction(async () => {
    const input = document.getElementById('cat-name-input') as HTMLInputElement
    const name = input ? input.value : ''
    if (!name.trim()) return
    const result = await __deps.addCategory({ name })
    if (result.ok) location.href = '/admin/categories'
  }, { addCategory })

  const deleteCat = useAction((args: any) => {
    db.deleteCategory(args.id)
  })

  const { classes } = useCSS(ADMIN_CSS)

  return (
    <div>
      <h1 style="font-size:1.5rem;font-weight:700;margin-bottom:1.5rem;color:#1a1a2e">Categories</h1>
      <div class={classes['add-row']}>
        <input id="cat-name-input" type="text" placeholder="New category name" />
        <button class="stdui-btn stdui-btn-primary" type="button" onClick={handleAddCategory}>Add</button>
      </div>
      <table class={classes['admin-table']}>
        <thead><tr><th>Name</th><th>Slug</th><th>Sort</th><th>Actions</th></tr></thead>
        <tbody>
          {categories.map(c => (
            <tr>
              <td>{c.name}</td>
              <td style="color:#888">{c.slug}</td>
              <td>{c.sort_order}</td>
              <td><button class="stdui-btn stdui-btn-danger stdui-btn-sm" type="button" onClick={() => deleteCat({ id: c.id })}>Delete</button></td>
            </tr>
          ))}
          {categories.length === 0 && <tr><td colspan={4} style="text-align:center;color:#999;padding:2rem">No categories</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

// ── Tag Manager (useAction for add/delete) ──────────────────────────────

export function TagManager(): WriterNode {
  const tags = db.listTags()

  // Server function for adding a tag
  const addTag = useServerFunction(async (data: any) => {
    if (data.name && data.name.trim()) {
      db.createTag({ name: data.name.trim() })
    }
    return { ok: true }
  })

  // Client function: read input value and call server
  const handleAddTag = useClientFunction(async () => {
    const input = document.getElementById('tag-name-input') as HTMLInputElement
    const name = input ? input.value : ''
    if (!name.trim()) return
    const result = await __deps.addTag({ name })
    if (result.ok) location.href = '/admin/tags'
  }, { addTag })

  const deleteTag = useAction((args: any) => {
    db.deleteTag(args.id)
  })

  const { classes } = useCSS(ADMIN_CSS)

  return (
    <div>
      <h1 style="font-size:1.5rem;font-weight:700;margin-bottom:1.5rem;color:#1a1a2e">Tags</h1>
      <div class={classes['add-row']}>
        <input id="tag-name-input" type="text" placeholder="New tag name" />
        <button class="stdui-btn stdui-btn-primary" type="button" onClick={handleAddTag}>Add</button>
      </div>
      <table class={classes['admin-table']}>
        <thead><tr><th>Name</th><th>Slug</th><th>Actions</th></tr></thead>
        <tbody>
          {tags.map(t => (
            <tr>
              <td>{t.name}</td>
              <td style="color:#888">{t.slug}</td>
              <td><button class="stdui-btn stdui-btn-danger stdui-btn-sm" type="button" onClick={() => deleteTag({ id: t.id })}>Delete</button></td>
            </tr>
          ))}
          {tags.length === 0 && <tr><td colspan={3} style="text-align:center;color:#999;padding:2rem">No tags</td></tr>}
        </tbody>
      </table>
    </div>
  )
}
