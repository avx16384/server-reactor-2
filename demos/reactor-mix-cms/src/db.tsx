/**
 * reactor-mix-cms/db.ts — SQLite data layer for blog CMS.
 *
 * Uses better-sqlite3 directly (synchronous, zero-async overhead).
 * Used by direct-mode API components and normal page components.
 *
 * Uses farm-plugin-orm:
 * - @db on interfaces → auto-generates CRUD (findById, findAll, insert, update, deleteById)
 * - db.query chains → compile-time SQL generation
 */

import Database from 'better-sqlite3'
import crypto from 'node:crypto'
import path from 'node:path'
import { mkdirSync } from 'node:fs'
import { makeCreateSql } from 'farm-plugin-orm/runtime'

// ── Helpers ──────────────────────────────────────────────────────────────

export function id(): string {
  return crypto.randomBytes(8).toString('hex')
}

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^\w\s-]/g, '').replace(/[\s_]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'untitled'
}

export function hashPassword(password: string): string {
  return crypto.createHash('sha256').update(password).digest('hex')
}

// ── Row Types ────────────────────────────────────────────────────────────

/** @db */
export interface UserRow {
  id: string; username: string; password: string; role: string; email: string | null
  created_at: number; updated_at: number
}

/** @db */
export interface CategoryRow {
  id: string; name: string; slug: string; sort_order: number; created_at: number
}

/** @db */
export interface ArticleRow {
  id: string; title: string; slug: string; content: string; excerpt: string
  category_id: string | null; author_id: string | null; status: string; featured: number
  created_at: number; updated_at: number
}

/** @db */
export interface TagRow {
  id: string; name: string; slug: string; created_at: number
}

/** @db(primaryKey='key') */
export interface SettingRow {
  key: string; value: string
}

// ── Database ─────────────────────────────────────────────────────────────

export interface BlogDB {
  db: any
  close: () => void

  // Users
  getUserByUsername: (username: string) => UserRow | undefined
  getUserById: (id: string) => UserRow | undefined

  // Articles
  getArticleById: (id: string) => ArticleRow | undefined
  getArticleBySlug: (slug: string) => ArticleRow | undefined
  listArticles: (opts: { status?: string; categoryId?: string; page: number; pageSize: number; search?: string }) => { rows: ArticleRow[]; total: number }
  listArticlesByTag: (tagSlug: string, opts: { status?: string; page: number; pageSize: number }) => { rows: ArticleRow[]; total: number }
  createArticle: (data: { title: string; content: string; excerpt: string; categoryId?: string; authorId: string; status: string; tags: string[] }) => ArticleRow
  updateArticle: (id: string, data: Partial<{ title: string; content: string; excerpt: string; categoryId: string; status: string; featured: number }>) => boolean
  deleteArticle: (id: string) => boolean
  setArticleTags: (articleId: string, tagNames: string[]) => void
  getArticleTags: (articleId: string) => TagRow[]

  // Categories
  getCategoryById: (id: string) => CategoryRow | undefined
  getCategoryBySlug: (slug: string) => CategoryRow | undefined
  listCategories: () => CategoryRow[]
  createCategory: (data: { name: string; sortOrder?: number }) => CategoryRow
  updateCategory: (id: string, data: Partial<{ name: string; sortOrder: number }>) => boolean
  deleteCategory: (id: string) => boolean

  // Tags
  listTags: () => TagRow[]
  createTag: (data: { name: string }) => TagRow
  deleteTag: (id: string) => boolean

  // Settings
  getSetting: (key: string) => string | undefined
  setSetting: (key: string, value: string) => void

  // Stats
  getStats: () => { articles: number; published: number; drafts: number; categories: number; tags: number }
}

export function createBlogDB(dbPath?: string): BlogDB {
  const dir = path.dirname(dbPath || path.join(process.cwd(), 'data', 'blog.db'))
  mkdirSync(dir, { recursive: true })
  const db = new Database(dbPath || path.join(dir, 'blog.db'))

  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')

  // ── Schema (code-first via makeCreateSql from @db interfaces) ────────
  db.exec(makeCreateSql<UserRow>({
    columnConstraints: {
      username: 'UNIQUE',
      role: "DEFAULT 'author'",
      created_at: 'DEFAULT (unixepoch())',
      updated_at: 'DEFAULT (unixepoch())',
    },
  }))
  db.exec(makeCreateSql<CategoryRow>({
    columnConstraints: {
      name: 'UNIQUE',
      slug: 'UNIQUE',
      sort_order: 'DEFAULT 0',
      created_at: 'DEFAULT (unixepoch())',
    },
  }))
  db.exec(makeCreateSql<ArticleRow>({
    foreignKeys: { category_id: 'categories(id)', author_id: 'users(id)' },
    columnConstraints: {
      slug: 'UNIQUE',
      content: "DEFAULT ''",
      excerpt: "DEFAULT ''",
      status: "DEFAULT 'draft'",
      featured: 'DEFAULT 0',
      created_at: 'DEFAULT (unixepoch())',
      updated_at: 'DEFAULT (unixepoch())',
    },
  }))
  db.exec(makeCreateSql<TagRow>({
    columnConstraints: {
      name: 'UNIQUE',
      slug: 'UNIQUE',
      created_at: 'DEFAULT (unixepoch())',
    },
  }))
  db.exec(makeCreateSql<SettingRow>())

  // Join table + indexes (not @db interfaces, so hand-written)
  db.exec(`
    CREATE TABLE IF NOT EXISTS article_tags (
      article_id TEXT NOT NULL, tag_id TEXT NOT NULL,
      PRIMARY KEY (article_id, tag_id),
      FOREIGN KEY (article_id) REFERENCES articles(id) ON DELETE CASCADE,
      FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_articles_slug ON articles(slug);
    CREATE INDEX IF NOT EXISTS idx_articles_status ON articles(status);
    CREATE INDEX IF NOT EXISTS idx_articles_category ON articles(category_id);
    CREATE INDEX IF NOT EXISTS idx_articles_created ON articles(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
    CREATE INDEX IF NOT EXISTS idx_tags_slug ON tags(slug);
  `)

  // ── Seed ────────────────────────────────────────────────────────────
  const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as any).c
  if (userCount === 0) {
    const now = Math.floor(Date.now() / 1000)
    const adminId = id()
    db.prepare('INSERT INTO users (id,username,password,role,email,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(
      adminId, 'admin', hashPassword('admin123'), 'admin', 'admin@blog.local', now, now
    )
    const authorId = id()
    db.prepare('INSERT INTO users (id,username,password,role,email,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(
      authorId, 'author', hashPassword('author123'), 'author', 'author@blog.local', now, now
    )

    const catTech = id(), catLife = id(), catDev = id()
    db.prepare('INSERT INTO categories (id,name,slug,sort_order,created_at) VALUES (?,?,?,?,?)').run(catTech, '技术', 'tech', 0, now)
    db.prepare('INSERT INTO categories (id,name,slug,sort_order,created_at) VALUES (?,?,?,?,?)').run(catLife, '生活', 'life', 1, now)
    db.prepare('INSERT INTO categories (id,name,slug,sort_order,created_at) VALUES (?,?,?,?,?)').run(catDev, '开发', 'dev', 2, now)

    const tagRust = id(), tagTS = id(), tagNode = id()
    db.prepare('INSERT INTO tags (id,name,slug,created_at) VALUES (?,?,?,?)').run(tagRust, 'Rust', 'rust', now)
    db.prepare('INSERT INTO tags (id,name,slug,created_at) VALUES (?,?,?,?)').run(tagTS, 'TypeScript', 'typescript', now)
    db.prepare('INSERT INTO tags (id,name,slug,created_at) VALUES (?,?,?,?)').run(tagNode, 'Node.js', 'nodejs', now)

    const articles = [
      { title: 'Server Reactor 框架入门', content: '这是一篇关于 Server Reactor 框架的入门教程。Server Reactor 是一个服务端 TSX 组件框架，核心理念是 Events as props。', categoryId: catDev, tags: [tagTS, tagNode] },
      { title: 'Rust 异步编程详解', content: 'Rust 的异步编程模型基于 Future trait 和 async/await 语法。本文深入讲解 tokio 运行时的工作原理。', categoryId: catTech, tags: [tagRust] },
      { title: '我的2024年总结', content: '回顾2024年，在技术、生活和成长方面的收获与思考。', categoryId: catLife, tags: [] },
    ]
    for (let i = 0; i < articles.length; i++) {
      const a = articles[i]
      const aid = id()
      const slug = slugify(a.title)
      const excerpt = a.content.slice(0, 100)
      const status = i < 2 ? 'published' : 'draft'
      db.prepare('INSERT INTO articles (id,title,slug,content,excerpt,category_id,author_id,status,featured,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)').run(
        aid, a.title, slug, a.content, excerpt, a.categoryId, adminId, status, i === 0 ? 1 : 0, now + i, now + i
      )
      for (const tid of a.tags) {
        db.prepare('INSERT INTO article_tags (article_id,tag_id) VALUES (?,?)').run(aid, tid)
      }
    }

    db.prepare("INSERT INTO settings (key,value) VALUES ('site_title','My Blog')").run()
    db.prepare("INSERT INTO settings (key,value) VALUES ('site_description','A blog powered by Server Reactor')").run()
  }

  // ── Prepared Statements ─────────────────────────────────────────────
  // Simple lookups use LINQ chains (compile-time → static SQL via plugin)
  // Complex dynamic queries stay as hand-written SQL
  // Note: LINQ chains are used inline at call sites because the plugin
  // transforms them to db.prepare('SQL').method(params) which needs the
  // db variable in scope.

  const stmtGetArticleTags = db.prepare(`SELECT t.* FROM tags t JOIN article_tags at ON t.id = at.tag_id WHERE at.article_id = ?`)
  const stmtSetSetting = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
  const stmtGetSetting = db.prepare('SELECT value FROM settings WHERE key = ?')
  const stmtStatsArticles = db.prepare(`SELECT COUNT(*) as total, SUM(CASE WHEN status='published' THEN 1 ELSE 0 END) as published, SUM(CASE WHEN status='draft' THEN 1 ELSE 0 END) as drafts FROM articles`)
  const stmtStatsCategories = db.prepare('SELECT COUNT(*) as c FROM categories')
  const stmtStatsTags = db.prepare('SELECT COUNT(*) as c FROM tags')
  const stmtDeleteArticleTags = db.prepare('DELETE FROM article_tags WHERE article_id = ?')
  const stmtInsertArticleTag = db.prepare('INSERT OR IGNORE INTO article_tags (article_id, tag_id) VALUES (?, ?)')
  const stmtFindOrCreateTag = db.prepare('SELECT * FROM tags WHERE slug = ?')
  const stmtInsertTag = db.prepare('INSERT INTO tags (id,name,slug,created_at) VALUES (?,?,?,?)')

  // Complex prepared statements (dynamic SQL or named params)
  const stmtCreateArticle = db.prepare(`INSERT INTO articles (id,title,slug,content,excerpt,category_id,author_id,status,featured,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
  const stmtUpdateArticle = db.prepare(`UPDATE articles SET title=COALESCE(@title,title), content=COALESCE(@content,content), excerpt=COALESCE(@excerpt,excerpt), category_id=COALESCE(@categoryId,category_id), status=COALESCE(@status,status), featured=COALESCE(@featured,featured), updated_at=unixepoch() WHERE id=@id`)
  const stmtDeleteArticle = db.prepare('DELETE FROM articles WHERE id = ?')
  const stmtCreateCategory = db.prepare('INSERT INTO categories (id,name,slug,sort_order,created_at) VALUES (?,?,?,?,?)')
  const stmtUpdateCategory = db.prepare(`UPDATE categories SET name=COALESCE(@name,name), sort_order=COALESCE(@sortOrder,sort_order) WHERE id=@id`)
  const stmtDeleteCategory = db.prepare('DELETE FROM categories WHERE id = ?')
  const stmtCreateTag = db.prepare('INSERT INTO tags (id,name,slug,created_at) VALUES (?,?,?,?)')
  const stmtDeleteTag = db.prepare('DELETE FROM tags WHERE id = ?')

  // ── List Articles with filter/sort/pagination ──────────────────────
  function listArticles(opts: { status?: string; categoryId?: string; page: number; pageSize: number; search?: string }): { rows: ArticleRow[]; total: number } {
    const where: string[] = []
    const params: any[] = []
    if (opts.status) { where.push('status = ?'); params.push(opts.status) }
    if (opts.categoryId) { where.push('category_id = ?'); params.push(opts.categoryId) }
    if (opts.search) { where.push('(title LIKE ? OR content LIKE ?)'); params.push(`%${opts.search}%`, `%${opts.search}%`) }
    const whereClause = where.length ? 'WHERE ' + where.join(' AND ') : ''
    const total = (db.prepare(`SELECT COUNT(*) as c FROM articles ${whereClause}`).get(...params) as any).c
    const offset = (opts.page - 1) * opts.pageSize
    const rows = db.prepare(`SELECT * FROM articles ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...params, opts.pageSize, offset) as ArticleRow[]
    return { rows, total }
  }

  // ── List Articles by Tag slug ──────────────────────────────────────
  function listArticlesByTag(tagSlug: string, opts: { status?: string; page: number; pageSize: number }): { rows: ArticleRow[]; total: number } {
    const where: string[] = ['t.slug = ?']
    const params: any[] = [tagSlug]
    if (opts.status) { where.push('a.status = ?'); params.push(opts.status) }
    const whereClause = 'WHERE ' + where.join(' AND ')
    const total = (db.prepare(`SELECT COUNT(*) as c FROM articles a JOIN article_tags at ON a.id = at.article_id JOIN tags t ON at.tag_id = t.id ${whereClause}`).get(...params) as any).c
    const offset = (opts.page - 1) * opts.pageSize
    const rows = db.prepare(`SELECT a.* FROM articles a JOIN article_tags at ON a.id = at.article_id JOIN tags t ON at.tag_id = t.id ${whereClause} ORDER BY a.created_at DESC LIMIT ? OFFSET ?`).all(...params, opts.pageSize, offset) as ArticleRow[]
    return { rows, total }
  }

  // ── Set article tags (replace all) ─────────────────────────────────
  function setArticleTags(articleId: string, tagNames: string[]): void {
    stmtDeleteArticleTags.run(articleId)
    for (const name of tagNames) {
      const slug = slugify(name)
      let tag = stmtFindOrCreateTag.get(slug) as TagRow | undefined
      if (!tag) {
        const tid = id()
        stmtInsertTag.run(tid, name.trim(), slug, Math.floor(Date.now() / 1000))
        tag = stmtFindOrCreateTag.get(slug) as TagRow
      }
      stmtInsertArticleTag.run(articleId, tag.id)
    }
  }

  return {
    db,
    close: () => db.close(),

    // Auto-CRUD from @db interface + LINQ chains for custom lookups
    getUserByUsername: (u) => db.query.select('*').from('users').where({ username: u }).get(u) as UserRow | undefined,
    getUserById: (i) => UserRow.findById(i) as UserRow | undefined,

    getArticleById: (i) => ArticleRow.findById(i) as ArticleRow | undefined,
    getArticleBySlug: (s) => db.query.select('*').from('articles').where({ slug: s }).get(s) as ArticleRow | undefined,
    listArticles,
    listArticlesByTag,
    createArticle(data) {
      const aid = id()
      const slug = slugify(data.title)
      const now = Math.floor(Date.now() / 1000)
      stmtCreateArticle.run(aid, data.title, slug, data.content, data.excerpt, data.categoryId || null, data.authorId, data.status, 0, now, now)
      if (data.tags.length) setArticleTags(aid, data.tags)
      return ArticleRow.findById(aid) as ArticleRow
    },
    updateArticle(i, data) {
      stmtUpdateArticle.run({ id: i, ...data })
      return (db.prepare('SELECT changes() as c').get() as { c: number }).c > 0
    },
    deleteArticle(i) {
      stmtDeleteArticleTags.run(i)
      stmtDeleteArticle.run(i)
      return (db.prepare('SELECT changes() as c').get() as { c: number }).c > 0
    },
    setArticleTags,
    getArticleTags: (i) => stmtGetArticleTags.all(i) as TagRow[],

    getCategoryById: (i) => CategoryRow.findById(i) as CategoryRow | undefined,
    getCategoryBySlug: (s) => db.query.select('*').from('categories').where({ slug: s }).get(s) as CategoryRow | undefined,
    listCategories: () => db.query.select('*').from('categories').orderBy('sort_order').orderBy('name').all() as CategoryRow[],
    createCategory(data) {
      const cid = id()
      stmtCreateCategory.run(cid, data.name, slugify(data.name), data.sortOrder || 0, Math.floor(Date.now() / 1000))
      return CategoryRow.findById(cid) as CategoryRow
    },
    updateCategory(i, data) {
      stmtUpdateCategory.run({ id: i, name: data.name, sortOrder: data.sortOrder })
      return (db.prepare('SELECT changes() as c').get() as { c: number }).c > 0
    },
    deleteCategory(i) {
      stmtDeleteCategory.run(i)
      return (db.prepare('SELECT changes() as c').get() as { c: number }).c > 0
    },

    listTags: () => db.query.select('*').from('tags').orderBy('name').all() as TagRow[],
    createTag(data) {
      const tid = id()
      stmtCreateTag.run(tid, data.name, slugify(data.name), Math.floor(Date.now() / 1000))
      return stmtFindOrCreateTag.get(slugify(data.name)) as TagRow
    },
    deleteTag(i) {
      stmtDeleteTag.run(i)
      return (db.prepare('SELECT changes() as c').get() as { c: number }).c > 0
    },

    getSetting: (k) => (stmtGetSetting.get(k) as any)?.value,
    setSetting: (k, v) => stmtSetSetting.run(k, v),

    getStats() {
      const a = stmtStatsArticles.get() as any
      const c = (stmtStatsCategories.get() as any).c
      const t = (stmtStatsTags.get() as any).c
      return { articles: a.total, published: a.published, drafts: a.drafts, categories: c, tags: t }
    },
  }
}
