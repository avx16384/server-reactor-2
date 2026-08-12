/**
 * Shared benchmark data — same dataset for all three frameworks.
 */

export interface User {
  id: number
  name: string
  email: string
  role: string
  active: boolean
}

// 100 users for list rendering benchmark
export const USERS: User[] = Array.from({ length: 100 }, (_, i) => ({
  id: i + 1,
  name: `User ${i + 1}`,
  email: `user${i + 1}@example.com`,
  role: ['admin', 'editor', 'viewer'][i % 3],
  active: i % 5 !== 0,
}))

// Products for dashboard benchmark
export interface Product {
  id: number
  name: string
  category: string
  price: number
  stock: number
  rating: number
}

export const PRODUCTS: Product[] = Array.from({ length: 200 }, (_, i) => ({
  id: i + 1,
  name: `Product ${i + 1}`,
  category: ['Electronics', 'Books', 'Clothing', 'Food', 'Tools'][i % 5],
  price: Math.round((9.99 + i * 2.37) * 100) / 100,
  stock: i % 7 === 0 ? 0 : Math.floor(Math.random() * 100),
  rating: Math.round((3 + Math.random() * 2) * 10) / 10,
}))

// Orders for dashboard benchmark
export interface Order {
  id: number
  userId: number
  productId: number
  quantity: number
  total: number
  status: 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  date: string
}

export const ORDERS: Order[] = Array.from({ length: 500 }, (_, i) => ({
  id: 1000 + i,
  userId: (i % 100) + 1,
  productId: (i % 200) + 1,
  quantity: 1 + (i % 5),
  total: Math.round((10 + i * 3.5) * 100) / 100,
  status: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'][i % 5] as Order['status'],
  date: new Date(Date.now() - i * 3600000).toISOString().split('T')[0],
}))

// Metrics for dashboard
export const METRICS = {
  revenue: 128475.50,
  orders: 3842,
  customers: 1247,
  avgOrderValue: 33.44,
  topCategories: ['Electronics', 'Books', 'Clothing'],
  conversionRate: 0.037,
}

// Shared HTML template function — used by Koa and Fastify (string-based)
export function renderUserListHTML(users: User[]): string {
  const rows = users.map(u => 
    `    <tr>
      <td>${u.id}</td>
      <td>${u.name}</td>
      <td>${u.email}</td>
      <td>${u.role}</td>
      <td>${u.active ? 'Yes' : 'No'}</td>
    </tr>`
  ).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>User List</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; }
    table { border-collapse: collapse; width: 100%; }
    th, td { border: 1px solid #ddd; padding: 8px 12px; text-align: left; }
    th { background: #f5f5f5; font-weight: 600; }
    tr:nth-child(even) { background: #fafafa; }
  </style>
</head>
<body>
  <h1>User List</h1>
  <p>Total: ${users.length} users</p>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Name</th>
        <th>Email</th>
        <th>Role</th>
        <th>Active</th>
      </tr>
    </thead>
    <tbody>
${rows}
    </tbody>
  </table>
</body>
</html>`
}

// Shared HTML for a single user detail page
export function renderUserDetailHTML(user: User): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>User ${user.id}</title>
  <style>
    body { font-family: sans-serif; margin: 2rem; }
    .field { margin: 0.5rem 0; }
    .label { font-weight: 600; display: inline-block; width: 80px; }
  </style>
</head>
<body>
  <h1>User Detail</h1>
  <div class="field"><span class="label">ID:</span> ${user.id}</div>
  <div class="field"><span class="label">Name:</span> ${user.name}</div>
  <div class="field"><span class="label">Email:</span> ${user.email}</div>
  <div class="field"><span class="label">Role:</span> ${user.role}</div>
  <div class="field"><span class="label">Active:</span> ${user.active ? 'Yes' : 'No'}</div>
  <a href="/html/users">Back to list</a>
</body>
</html>`
}

// Shared dashboard HTML — complex page with state, metrics, tables
// ── DataGrid data — complex HTML with mutations ──────────────────────────

export interface GridRow {
  id: number
  name: string
  email: string
  department: string
  role: string
  status: 'active' | 'inactive' | 'suspended'
  score: number
  revenue: number
  lastActive: string
  region: string
}

/** Column keys in default order */
export const GRID_COLUMNS: (keyof GridRow)[] = ['id', 'name', 'email', 'department', 'role', 'status', 'score', 'revenue', 'lastActive', 'region']

export const GRID_COLUMN_LABELS: Record<string, string> = {
  id: 'ID', name: 'Name', email: 'Email', department: 'Department',
  role: 'Role', status: 'Status', score: 'Score', revenue: 'Revenue',
  lastActive: 'Last Active', region: 'Region',
}

/** Generate initial 500 rows */
export function createGridRows(): GridRow[] {
  return Array.from({ length: 500 }, (_, i) => ({
    id: i + 1,
    name: `Employee ${i + 1}`,
    email: `emp${i + 1}@corp.com`,
    department: ['Engineering', 'Sales', 'Marketing', 'HR', 'Finance', 'Legal', 'Support', 'Product'][i % 8],
    role: ['Manager', 'Senior', 'Junior', 'Intern', 'Lead', 'Director'][i % 6],
    status: (['active', 'inactive', 'suspended'] as const)[i % 3],
    score: Math.round((50 + Math.random() * 50) * 10) / 10,
    revenue: Math.round((1000 + i * 47.3) * 100) / 100,
    lastActive: new Date(Date.now() - i * 86400000).toISOString().split('T')[0],
    region: ['NA', 'EU', 'APAC', 'LATAM', 'MEA'][i % 5],
  }))
}

/** Keep original rows for reference */
export const GRID_ROWS: GridRow[] = createGridRows()

// Shared dashboard HTML — complex page with state, metrics, tables
export function renderDashboardHTML(metrics: typeof METRICS, orders: Order[], products: Product[]): string {
  const orderRows = orders.slice(0, 50).map(o =>
    `    <tr><td>#${o.id}</td><td>User ${o.userId}</td><td>Product ${o.productId}</td><td>$${o.total.toFixed(2)}</td><td>${o.status}</td><td>${o.date}</td></tr>`
  ).join('\n')

  const productRows = products.slice(0, 20).map(p =>
    `    <tr><td>${p.name}</td><td>${p.category}</td><td>$${p.price.toFixed(2)}</td><td>${p.stock}</td><td>${p.rating}</td></tr>`
  ).join('\n')

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Dashboard</title>
  <style>
    body{font-family:sans-serif;margin:0;background:#f8f9fa}
    .header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}
    .header h1{margin:0;font-size:1.3rem}
    .header .user{color:#7c83ff}
    .container{max-width:1200px;margin:1rem auto;padding:0 1rem}
    .metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:1.5rem}
    .metric{background:#fff;border-radius:8px;padding:1rem;text-align:center;box-shadow:0 1px 4px rgba(0,0,0,.06)}
    .metric .value{font-size:1.6rem;font-weight:700;color:#1a1a2e}
    .metric .label{color:#888;font-size:.8rem;margin-top:.25rem}
    table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);margin-bottom:1.5rem}
    th{background:#f5f5f5;padding:8px 12px;text-align:left;font-weight:600;font-size:.85rem;color:#555}
    td{padding:8px 12px;border-top:1px solid #eee;font-size:.9rem}
    .badge{display:inline-block;padding:2px 8px;border-radius:12px;font-size:.75rem;font-weight:600}
    .badge.pending{background:#fff3e0;color:#e65100}
    .badge.processing{background:#e3f2fd;color:#1565c0}
    .badge.shipped{background:#e8f5e9;color:#2e7d32}
    .badge.delivered{background:#f3e5f5;color:#7b1fa2}
    .badge.cancelled{background:#ffebee;color:#c62828}
  </style>
</head>
<body>
  <div class="header"><h1>Dashboard</h1><div class="user">Admin</div></div>
  <div class="container">
    <div class="metrics">
      <div class="metric"><div class="value">$${(metrics.revenue / 1000).toFixed(1)}K</div><div class="label">Revenue</div></div>
      <div class="metric"><div class="value">${metrics.orders.toLocaleString()}</div><div class="label">Orders</div></div>
      <div class="metric"><div class="value">${metrics.customers.toLocaleString()}</div><div class="label">Customers</div></div>
      <div class="metric"><div class="value">${(metrics.conversionRate * 100).toFixed(1)}%</div><div class="label">Conversion</div></div>
    </div>
    <h2>Recent Orders</h2>
    <table>
      <thead><tr><th>Order</th><th>Customer</th><th>Product</th><th>Amount</th><th>Status</th><th>Date</th></tr></thead>
      <tbody>
${orderRows}
      </tbody>
    </table>
    <h2>Top Products</h2>
    <table>
      <thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th><th>Rating</th></tr></thead>
      <tbody>
${productRows}
      </tbody>
    </table>
  </div>
</body>
</html>`
}
