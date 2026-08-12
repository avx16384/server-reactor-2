import { jsx as _jsx, jsxs as _jsxs } from "server-reactor/jsx-runtime";
/**
 * Demo HTTP server for server-reactor-html-stdui components.
 */
import { createServer } from 'http';
import { createReactorCenter, executeWriterAsync } from 'server-reactor';
import { DataGrid, Form, TextInput, Select, Checkbox, TextArea, Button, Badge, Card, Tabs, Accordion, Modal, Wizard, Dropdown, STDUI_CSS, } from 'server-reactor-html-stdui';
const USERS = [
    { id: 1, name: 'Alice', email: 'alice@test.com', role: 'admin', active: true, score: 95 },
    { id: 2, name: 'Bob', email: 'bob@test.com', role: 'user', active: true, score: 72 },
    { id: 3, name: 'Charlie', email: 'charlie@test.com', role: 'user', active: false, score: 58 },
    { id: 4, name: 'Diana', email: 'diana@test.com', role: 'editor', active: true, score: 88 },
    { id: 5, name: 'Eve', email: 'eve@test.com', role: 'user', active: true, score: 65 },
    { id: 6, name: 'Frank', email: 'frank@test.com', role: 'admin', active: false, score: 42 },
];
function roleBadge(v) {
    const variant = v === 'admin' ? 'danger' : v === 'editor' ? 'info' : 'default';
    return _jsx(Badge, { variant: variant, children: v });
}
function statusBadge(v) {
    const variant = v ? 'success' : 'warning';
    const label = v ? 'Active' : 'Inactive';
    return _jsx(Badge, { variant: variant, children: label });
}
const COLS = [
    { key: 'id', label: 'ID', width: '60px', sortable: true, align: 'right' },
    { key: 'name', label: 'Name', sortable: true, filterable: true },
    { key: 'email', label: 'Email', sortable: true, filterable: true },
    { key: 'role', label: 'Role', sortable: true, filterable: true, render: roleBadge },
    { key: 'active', label: 'Status', sortable: true, render: statusBadge },
    { key: 'score', label: 'Score', sortable: true, align: 'right' },
];
function DataGridPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "DataGrid Demo" }), _jsx(DataGrid, { columns: COLS, data: USERS, pageSize: 5, title: "Users", selectable: true, editAction: "/api/edit", deleteAction: "/api/delete" })] });
}
function TabsPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Tabs Demo" }), _jsx(Tabs, { items: [
                    { label: 'Profile', content: _jsx(Card, { title: "User Profile", children: _jsx("p", { children: "Profile tab content." }) }) },
                    { label: 'Settings', content: _jsx(Card, { title: "Settings", children: _jsxs(Form, { action: "/api/settings", children: [_jsx(TextInput, { name: "theme", label: "Theme", placeholder: "dark" }), _jsx(Button, { variant: "primary", children: "Save" })] }) }) },
                    { label: 'Activity', content: _jsx(Card, { title: "Recent Activity", children: _jsx("p", { children: "No recent activity." }) }) },
                ] })] });
}
function AccordionPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Accordion Demo" }), _jsx(Accordion, { items: [
                    { title: 'What is server-reactor?', content: _jsx("p", { children: "A TSX-based server-side rendering framework with React-style hooks." }), open: true },
                    { title: 'How does useCSS work?', content: _jsx("p", { children: "It scopes CSS class names to component instances, preventing style collisions." }) },
                    { title: 'Is JavaScript required?', content: _jsx("p", { children: "No. All components render as server-side HTML. Interactivity uses form submissions and query params." }) },
                ] })] });
}
function ModalPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Modal Demo" }), _jsxs(Card, { title: "Modal Trigger", children: [_jsx("p", { children: "Click the link below to open the modal:" }), _jsx("a", { href: "?page=modal&modal=1", class: "stdui-btn stdui-btn-primary", style: { display: 'inline-flex', marginTop: '.5rem' }, children: "Open Modal" })] })] });
}
function WizardPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Wizard Demo" }), _jsx(Wizard, { action: "/api/register", steps: [
                    { title: 'Account', content: _jsxs(Card, { title: "Account Info", children: [_jsx(TextInput, { name: "email", label: "Email", type: "email", required: true, placeholder: "user@example.com" }), _jsx(TextInput, { name: "password", label: "Password", type: "password", required: true })] }) },
                    { title: 'Profile', content: _jsxs(Card, { title: "Profile", children: [_jsx(TextInput, { name: "name", label: "Full Name", required: true }), _jsx(Select, { name: "role", label: "Role", options: [{ value: 'admin', label: 'Admin' }, { value: 'user', label: 'User' }] }), _jsx(Checkbox, { name: "active", label: "Active", checked: true })] }) },
                    { title: 'Confirm', content: _jsxs(Card, { title: "Confirm", children: [_jsx("p", { children: "Review and submit." }), _jsx(Badge, { variant: "info", children: "Ready" })] }) },
                ] })] });
}
function DropdownPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Dropdown Demo" }), _jsxs(Card, { title: "Dropdown Selection", children: [_jsx(Dropdown, { name: "category", label: "Category", placeholder: "Choose...", options: [
                            { value: 'tech', label: 'Technology' }, { value: 'biz', label: 'Business' },
                            { value: 'sci', label: 'Science' }, { value: 'art', label: 'Art' },
                        ] }), _jsx(Dropdown, { name: "priority", label: "Priority", value: "medium", options: [
                            { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' },
                        ], error: "This field is required" })] })] });
}
function FormPage() {
    return _jsxs("div", { children: [_jsx("h1", { style: { marginBottom: '1rem' }, children: "Form Demo" }), _jsx(Card, { title: "Create User", children: _jsxs(Form, { action: "/api/users", method: "post", children: [_jsx(TextInput, { name: "name", label: "Full Name", required: true, placeholder: "Enter name" }), _jsx(TextInput, { name: "email", label: "Email", type: "email", required: true, placeholder: "user@example.com" }), _jsx(Select, { name: "role", label: "Role", placeholder: "Select role...", options: [
                                { value: 'admin', label: 'Admin' }, { value: 'editor', label: 'Editor' }, { value: 'user', label: 'User' },
                            ] }), _jsx(Checkbox, { name: "active", label: "Active", checked: true }), _jsx(TextArea, { name: "notes", label: "Notes", placeholder: "Optional notes...", rows: 3 }), _jsxs("div", { style: { display: 'flex', gap: '.5rem' }, children: [_jsx(Button, { variant: "primary", children: "Create User" }), _jsx(Button, { variant: "ghost", type: "reset", children: "Cancel" })] })] }) })] });
}
const NAV = [
    { key: 'datagrid', label: 'DataGrid' }, { key: 'tabs', label: 'Tabs' },
    { key: 'accordion', label: 'Accordion' }, { key: 'modal', label: 'Modal' },
    { key: 'wizard', label: 'Wizard' }, { key: 'dropdown', label: 'Dropdown' },
    { key: 'form', label: 'Form' },
];
function AppPage() {
    const req = globalThis.__currentRequest || { query: {}, path: '/' };
    const page = req.query?.page || 'datagrid';
    const modalOpen = req.query?.modal === '1';
    let content;
    switch (page) {
        case 'tabs':
            content = _jsx(TabsPage, {});
            break;
        case 'accordion':
            content = _jsx(AccordionPage, {});
            break;
        case 'modal':
            content = _jsx(ModalPage, {});
            break;
        case 'wizard':
            content = _jsx(WizardPage, {});
            break;
        case 'dropdown':
            content = _jsx(DropdownPage, {});
            break;
        case 'form':
            content = _jsx(FormPage, {});
            break;
        default:
            content = _jsx(DataGridPage, {});
            break;
    }
    return _jsxs("html", { children: [_jsxs("head", { children: [_jsx("meta", { charset: "utf-8" }), _jsx("meta", { name: "viewport", content: "width=device-width, initial-scale=1" }), _jsx("title", { children: "stdui Demo" }), _jsx("style", { children: STDUI_CSS }), _jsx("style", { children: `*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f6fa;color:#333;padding:0}.demo-nav{background:#fff;border-bottom:1px solid #e0e0e0;padding:.5rem 1rem;display:flex;gap:.25rem;align-items:center;position:sticky;top:0;z-index:100}.demo-nav-brand{font-weight:700;font-size:1rem;margin-right:1rem;color:#667eea}.demo-nav a{padding:.35rem .65rem;border-radius:4px;font-size:.8rem;text-decoration:none;color:#666;transition:all .15s}.demo-nav a:hover{background:#f0f2f5;color:#333}.demo-nav a.active{background:#667eea;color:#fff}.demo-main{max-width:960px;margin:0 auto;padding:1.5rem 1rem}h1{font-size:1.5rem;font-weight:700;color:#333}` })] }), _jsxs("body", { children: [_jsxs("nav", { class: "demo-nav", children: [_jsx("span", { class: "demo-nav-brand", children: "stdui" }), NAV.map(item => _jsx("a", { href: `?page=${item.key}`, class: page === item.key ? 'active' : '', children: item.label }))] }), _jsx("main", { class: "demo-main", children: content }), _jsxs(Modal, { title: "Demo Modal", open: modalOpen, children: [_jsx("p", { children: "This is a server-rendered modal dialog!" }), _jsx("p", { children: "No client-side JavaScript required." }), _jsx("footer", { slot: "footer", children: _jsx(Button, { variant: "primary", children: "OK" }) })] })] })] });
}
// ── HTTP Server ────────────────────────────────────────────────────────────
const center = createReactorCenter('demo');
center.register(['request:http'], AppPage);
const server = createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://localhost:${process.env.PORT || 3210}`);
    const query = {};
    url.searchParams.forEach((v, k) => { query[k] = v; });
    globalThis.__currentRequest = { method: req.method, path: url.pathname, query, headers: req.headers, params: {} };
    const writers = await center.dispatch({
        type: 'request:http',
        timestamp: Date.now(),
        source: 'http',
        data: { method: req.method || 'GET', url: req.url || '/', path: url.pathname, query, headers: req.headers, params: {} },
    });
    const writer = writers[0] ?? null;
    let html = '';
    if (writer) {
        const result = await executeWriterAsync(writer);
        html = result.html;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
});
const PORT = process.env.PORT || 3210;
server.listen(PORT, () => {
    console.log(`stdui demo server running at http://localhost:${PORT}`);
});
