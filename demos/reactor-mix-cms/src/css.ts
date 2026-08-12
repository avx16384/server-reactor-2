/**
 * Shared CSS strings for admin and public layouts.
 * Consumed by useCSS() for scoped class names.
 */

export const ADMIN_CSS = `
.admin-wrap{display:flex;min-height:100vh}
.admin-nav{width:220px;background:#1a1a2e;color:#e0e0e0;padding:1.5rem 1rem;flex-shrink:0}
.admin-nav h2{font-size:1.25rem;font-weight:700;margin-bottom:1.5rem;color:#fff}
.admin-nav ul{list-style:none;padding:0;display:flex;flex-direction:column;gap:0.25rem}
.admin-nav a{display:block;padding:0.5rem 0.75rem;border-radius:6px;text-decoration:none;color:inherit;font-size:0.875rem;font-weight:500}
.admin-nav a.active{background:rgba(255,255,255,0.15)}
.admin-nav .sub{margin-top:1rem;border-top:1px solid rgba(255,255,255,0.1);padding-top:1rem}
.admin-nav .sub a{color:#aaa}
.admin-main{flex:1;padding:1.5rem 2rem;background:#f8f9fa;overflow-y:auto}
.admin-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin-bottom:2rem}
.admin-toolbar{display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem}
.admin-toolbar h1{font-size:1.5rem;font-weight:700;color:#1a1a2e;margin:0}
.admin-table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden}
.admin-table th,.admin-table td{padding:0.75rem 1rem;text-align:left;border-bottom:1px solid #eee}
.admin-table th{background:#f0f0f0;font-weight:600;font-size:0.85rem;color:#555}
.admin-table td{font-size:0.9rem}
.admin-actions{display:flex;gap:0.5rem}
.add-row{display:flex;gap:0.5rem;margin-bottom:1rem;align-items:center}
.add-row input{flex:1;padding:0.5rem 0.75rem;border:1px solid #ddd;border-radius:6px;font-size:0.9rem}
`

export const PUBLIC_CSS = `
.pub-nav{background:linear-gradient(135deg,#667eea,#764ba2);padding:0 2rem;height:56px;display:flex;align-items:center}
.pub-nav .brand{color:#fff;font-size:1.25rem;font-weight:700;text-decoration:none;margin-right:2rem}
.pub-nav .cats{display:flex;gap:0.25rem;flex:1}
.pub-nav .cats a{color:rgba(255,255,255,0.85);padding:0.5rem 0.75rem;border-radius:6px;text-decoration:none;font-size:0.875rem}
.pub-nav .admin-link{color:rgba(255,255,255,0.7);font-size:0.8rem;text-decoration:none}
.pub-wrap{max-width:1024px;margin:0 auto;padding:2rem 1rem}
.pub-footer{text-align:center;padding:2rem;color:#999;font-size:0.8rem;border-top:1px solid #eee;margin-top:3rem}
.pub-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:1.5rem}
.pub-card{background:#fff;border-radius:12px;border:1px solid #e5e7eb;padding:1.25rem;text-decoration:none;color:inherit;display:block}
.pub-card:hover{box-shadow:0 4px 12px rgba(0,0,0,0.08)}
.pub-card h2{font-size:1.1rem;font-weight:600;margin:0 0 0.5rem}
.pub-card p{font-size:0.875rem;color:#555;line-height:1.6;margin:0 0 0.75rem}
.pub-card .meta{font-size:0.8rem;color:#999}
.pub-badges{display:flex;gap:0.5rem;margin-bottom:0.75rem;flex-wrap:wrap}
.pub-article{margin-top:1.5rem}
.pub-article h1{font-size:2rem;font-weight:800;color:#1a1a2e;margin:0 0 0.5rem}
.pub-article .meta{color:#999;font-size:0.875rem;margin-bottom:2rem}
.pub-article .body{font-size:1rem;line-height:1.8;color:#333;word-wrap:break-word;overflow-wrap:break-word}
.pub-article .body h1,.pub-article .body h2,.pub-article .body h3{margin:1.5rem 0 .5rem;color:#1a1a2e}
.pub-article .body p{margin:.75rem 0}
.pub-article .body ul,.pub-article .body ol{margin:.75rem 0;padding-left:1.5rem}
.pub-article .body li{margin:.25rem 0}
.pub-article .body img{max-width:100%;height:auto;border-radius:8px}
.pub-article .body a{color:#667eea}
.pub-article .body blockquote{border-left:3px solid #667eea;padding-left:1rem;margin:1rem 0;color:#555}
.pub-article .body code{background:#f4f4f4;padding:.15rem .4rem;border-radius:3px;font-size:.9em}
.pub-article .body pre{background:#f4f4f4;padding:1rem;border-radius:6px;overflow-x:auto}
.pub-article .body pre code{background:none;padding:0}
`
