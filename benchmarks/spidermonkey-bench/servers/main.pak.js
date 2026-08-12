var SpiderMonkeyApp = (() => {
  var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
    get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
  }) : x)(function(x) {
    if (typeof require !== "undefined") return require.apply(this, arguments);
    throw Error('Dynamic require of "' + x + '" is not supported');
  });

  // ../server-reactor-benchmark/src/shared.ts
  var BENCHMARK_TIME_BASE = Date.UTC(2026, 0, 1, 12, 0, 0);
  var USERS = Array.from({ length: 100 }, (_, i) => ({
    id: i + 1,
    name: `User ${i + 1}`,
    email: `user${i + 1}@example.com`,
    role: ["admin", "editor", "viewer"][i % 3],
    active: i % 5 !== 0
  }));
  var PRODUCTS = Array.from({ length: 200 }, (_, i) => ({
    id: i + 1,
    name: `Product ${i + 1}`,
    category: ["Electronics", "Books", "Clothing", "Food", "Tools"][i % 5],
    price: Math.round((9.99 + i * 2.37) * 100) / 100,
    stock: i % 7 === 0 ? 0 : (i * 31 + 17) % 100,
    rating: Math.round((3 + i * 13 % 21 / 10) * 10) / 10
  }));
  var ORDERS = Array.from({ length: 500 }, (_, i) => ({
    id: 1e3 + i,
    userId: i % 100 + 1,
    productId: i % 200 + 1,
    quantity: 1 + i % 5,
    total: Math.round((10 + i * 3.5) * 100) / 100,
    status: ["pending", "processing", "shipped", "delivered", "cancelled"][i % 5],
    date: new Date(BENCHMARK_TIME_BASE - i * 36e5).toISOString().split("T")[0]
  }));
  var ComplexMemoryState = class {
    constructor(label) {
      this.label = label;
      const regions = ["NA", "EU", "APAC", "LATAM", "MEA"];
      const tiers = ["free", "pro", "enterprise"];
      for (let i = 0; i < 240; i++) {
        const region = regions[i % regions.length];
        const account = {
          id: `acct-${i + 1}`,
          region,
          tier: tiers[i % tiers.length],
          balance: 1e3 + i * 17.5,
          version: 0
        };
        this.accounts.set(account.id, account);
        this.totalsByRegion.set(region, (this.totalsByRegion.get(region) || 0) + account.balance);
      }
    }
    accounts = /* @__PURE__ */ new Map();
    events = [];
    totalsByRegion = /* @__PURE__ */ new Map();
    version = 0;
    summary(region = "NA") {
      let active = 0;
      let balance = 0;
      const top = [];
      for (const account of this.accounts.values()) {
        if (account.region !== region) continue;
        active++;
        balance += account.balance;
        top.push(account);
      }
      top.sort((a, b) => b.balance - a.balance);
      return {
        label: this.label,
        version: this.version,
        accountCount: this.accounts.size,
        region,
        active,
        balance: Math.round(balance * 100) / 100,
        indexedBalance: Math.round((this.totalsByRegion.get(region) || 0) * 100) / 100,
        recent: this.events.slice(-8),
        top: top.slice(0, 8).map((account) => ({
          id: account.id,
          balance: Math.round(account.balance * 100) / 100,
          tier: account.tier,
          version: account.version
        }))
      };
    }
    transfer(input = {}) {
      const size = this.accounts.size;
      const fromId = input.from || `acct-${this.version % size + 1}`;
      const toId = input.to || `acct-${(this.version + 37) % size + 1}`;
      const from = this.accounts.get(fromId) || this.accounts.get("acct-1");
      const to = this.accounts.get(toId) || this.accounts.get("acct-2");
      const amount = Number(input.amount || (this.version % 17 + 1) * 3.25);
      from.balance -= amount;
      from.version++;
      to.balance += amount;
      to.version++;
      this.version++;
      this.totalsByRegion.set(from.region, (this.totalsByRegion.get(from.region) || 0) - amount);
      this.totalsByRegion.set(to.region, (this.totalsByRegion.get(to.region) || 0) + amount);
      const event = {
        id: this.version,
        from: from.id,
        to: to.id,
        amount,
        region: input.region || from.region,
        balanceFrom: Math.round(from.balance * 100) / 100,
        balanceTo: Math.round(to.balance * 100) / 100
      };
      this.events.push(event);
      if (this.events.length > 200) this.events.shift();
      return { event, summary: this.summary(event.region) };
    }
    rebalance(region = "EU") {
      let touched = 0;
      for (const account of this.accounts.values()) {
        if (account.region !== region) continue;
        const delta = (account.version + this.version + touched) % 9 - 4;
        account.balance += delta;
        account.version++;
        this.totalsByRegion.set(region, (this.totalsByRegion.get(region) || 0) + delta);
        touched++;
        if (touched >= 24) break;
      }
      this.version++;
      return { touched, summary: this.summary(region) };
    }
    workflow(input = {}) {
      const action = String(input.action || (this.version % 2 === 0 ? "transfer" : "rebalance"));
      if (action === "rebalance") {
        return {
          action,
          version: this.version + 1,
          result: this.rebalance(input.region || "EU")
        };
      }
      return {
        action: "transfer",
        version: this.version + 1,
        result: this.transfer(input)
      };
    }
  };
  var GRID_COLUMNS = ["id", "name", "email", "department", "role", "status", "score", "revenue", "lastActive", "region"];
  var GRID_ROW_COUNT = 500;
  var GRID_COLUMN_LABELS = {
    id: "ID",
    name: "Name",
    email: "Email",
    department: "Department",
    role: "Role",
    status: "Status",
    score: "Score",
    revenue: "Revenue",
    lastActive: "Last Active",
    region: "Region"
  };
  function createGridRow(id) {
    const index = id - 1;
    const score = Math.round((50 + id * 37 % 500 / 10) * 10) / 10;
    return {
      id,
      name: `Employee ${id}`,
      email: `emp${id}@corp.com`,
      department: ["Engineering", "Sales", "Marketing", "HR", "Finance", "Legal", "Support", "Product"][index % 8],
      role: ["Manager", "Senior", "Junior", "Intern", "Lead", "Director"][index % 6],
      status: score > 85 ? "active" : score > 70 ? "inactive" : "suspended",
      score,
      revenue: Math.round((1e3 + index * 47.3) * 100) / 100,
      lastActive: new Date(Date.UTC(2026, 0, 1) - index * 864e5).toISOString().split("T")[0],
      region: ["NA", "EU", "APAC", "LATAM", "MEA"][index % 5]
    };
  }
  function createGridRows(count = GRID_ROW_COUNT) {
    return Array.from({ length: count }, (_, i) => createGridRow(i + 1));
  }
  var GRID_ROWS = createGridRows();
  var GridState = class {
    rows;
    columns;
    viewCount = 0;
    nextId = GRID_ROW_COUNT + 1;
    /** Monotonic version counter — incremented on every mutation for cheap change detection */
    version = 0;
    /** Selection mode: cell (Excel-like), row, or column */
    selectionMode = "cell";
    /** Currently selected cell (row index + column index) */
    selectedCell = { rowIdx: -1, colIdx: -1 };
    constructor() {
      this.rows = createGridRows();
      this.columns = [...GRID_COLUMNS];
    }
    get lastUpdated() {
      return new Date(BENCHMARK_TIME_BASE + this.version * 1e3).toISOString();
    }
    /** Increment view counter */
    touch() {
      this.viewCount++;
      this.version++;
    }
    /** Set selection mode */
    setSelectionMode(mode) {
      this.selectionMode = mode;
      this.version++;
    }
    /** Select a cell (row index, column index) */
    selectCell(rowIdx, colIdx) {
      this.selectedCell = { rowIdx, colIdx };
      this.version++;
    }
    /** Clear selection */
    clearSelection() {
      this.selectedCell = { rowIdx: -1, colIdx: -1 };
      this.version++;
    }
    /** Is a specific cell selected? (for cell mode) */
    isCellSelected(rowIdx, colIdx) {
      if (this.selectedCell.rowIdx < 0) return false;
      return this.selectionMode === "cell" ? this.selectedCell.rowIdx === rowIdx && this.selectedCell.colIdx === colIdx : false;
    }
    /** Is a specific row selected? (for row mode) */
    isRowSelected(rowIdx) {
      if (this.selectedCell.rowIdx < 0) return false;
      return this.selectionMode === "row" ? this.selectedCell.rowIdx === rowIdx : false;
    }
    /** Is a specific column selected? (for column mode) */
    isColumnSelected(colIdx) {
      if (this.selectedCell.colIdx < 0) return false;
      return this.selectionMode === "column" ? this.selectedCell.colIdx === colIdx : false;
    }
    /** Should a cell be highlighted? (active cell in cell mode, or cell in selected row/column) */
    isCellHighlighted(rowIdx, colIdx) {
      if (this.selectedCell.rowIdx < 0) return false;
      switch (this.selectionMode) {
        case "cell":
          return this.selectedCell.rowIdx === rowIdx && this.selectedCell.colIdx === colIdx;
        case "row":
          return this.selectedCell.rowIdx === rowIdx;
        case "column":
          return this.selectedCell.colIdx === colIdx;
      }
    }
    /** Should a row header be highlighted? (cell mode: active row, row mode: active row) */
    isRowHeaderHighlighted(rowIdx) {
      if (this.selectedCell.rowIdx < 0) return false;
      return this.selectionMode !== "column" && this.selectedCell.rowIdx === rowIdx;
    }
    /** Should a column header be highlighted? (cell mode: active col, column mode: active col) */
    isColHeaderHighlighted(colIdx) {
      if (this.selectedCell.colIdx < 0) return false;
      return this.selectionMode !== "row" && this.selectedCell.colIdx === colIdx;
    }
    /** Add a new row at the end */
    addRow() {
      const row = createGridRow(this.nextId++);
      this.rows.push(row);
      if (this.rows.length > GRID_ROW_COUNT) this.rows.shift();
      this.viewCount++;
      this.version++;
      return row;
    }
    /** Remove the last row while keeping the benchmark grid at a stable size. */
    removeRow() {
      if (this.rows.length === 0) return false;
      this.rows.pop();
      this.rows.unshift(createGridRow(this.nextId++));
      this.viewCount++;
      this.version++;
      return true;
    }
    /** Change a cell value (score) on a random row */
    changeCell(rowIdx) {
      const row = this.rows[rowIdx % this.rows.length];
      if (!row) return null;
      row.score = Math.round((50 + (row.id * 17 + this.version * 13) % 500 / 10) * 10) / 10;
      row.status = row.score > 85 ? "active" : row.score > 70 ? "inactive" : "suspended";
      this.viewCount++;
      this.version++;
      return row;
    }
    /** Reorder rows: swap two adjacent rows */
    reorderRows(idx) {
      const i = idx % (this.rows.length - 1);
      if (i < 0 || i >= this.rows.length - 1) return false;
      const tmp = this.rows[i];
      this.rows[i] = this.rows[i + 1];
      this.rows[i + 1] = tmp;
      this.viewCount++;
      this.version++;
      return true;
    }
    /** Reorder columns: swap two adjacent columns */
    reorderColumns(colIdx) {
      const i = colIdx % (this.columns.length - 1);
      if (i < 0 || i >= this.columns.length - 1) return false;
      const tmp = this.columns[i];
      this.columns[i] = this.columns[i + 1];
      this.columns[i + 1] = tmp;
      this.viewCount++;
      this.version++;
      return true;
    }
    /** Compute summary stats from current rows */
    getSummary() {
      const activeCount = this.rows.filter((r) => r.status === "active").length;
      const inactiveCount = this.rows.filter((r) => r.status === "inactive").length;
      const suspendedCount = this.rows.filter((r) => r.status === "suspended").length;
      const avgScore = this.rows.length > 0 ? (this.rows.reduce((s, r) => s + r.score, 0) / this.rows.length).toFixed(1) : "0";
      const totalRevenue = `$${(this.rows.reduce((s, r) => s + r.revenue, 0) / 1e3).toFixed(1)}K`;
      return { activeCount, inactiveCount, suspendedCount, avgScore, totalRevenue };
    }
  };
  function renderCell(row, col) {
    if (col === "status") {
      const cls = row.status === "active" ? "badge-active" : row.status === "inactive" ? "badge-inactive" : "badge-suspended";
      return `<span class="badge ${cls}">${row.status}</span>`;
    }
    if (col === "revenue") return `$${row.revenue.toFixed(2)}`;
    return `${row[col]}`;
  }
  function renderDataGridHTML(state, highlightRow = 0) {
    const cols = state.columns;
    const headerCells = cols.map((c) => `<th>${GRID_COLUMN_LABELS[c]}</th>`).join("");
    const rows = state.rows.map((r) => {
      const highlight = r.id === highlightRow ? ' style="background:#fff9c4"' : "";
      const cells = cols.map((c) => `<td>${renderCell(r, c)}</td>`).join("");
      return `    <tr${highlight}>${cells}</tr>`;
    }).join("\n");
    const summary = state.getSummary();
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>DataGrid \u2014 Employee Dashboard</title>
  <style>
    body{font-family:sans-serif;margin:0;background:#f8f9fa}
    .header{background:#1a1a2e;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}
    .header h1{margin:0;font-size:1.3rem}
    .toolbar{max-width:1400px;margin:1rem auto;padding:0 1rem;display:flex;justify-content:space-between;align-items:center}
    .toolbar .info{color:#666;font-size:.85rem}
    .toolbar .info strong{color:#1a1a2e}
    .container{max-width:1400px;margin:0 auto;padding:0 1rem 2rem}
    table{width:100%;border-collapse:collapse;background:#fff;border-radius:8px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,.06);font-size:.82rem}
    th{background:#f5f5f5;padding:6px 10px;text-align:left;font-weight:600;font-size:.78rem;color:#555;white-space:nowrap;position:sticky;top:0}
    td{padding:6px 10px;border-top:1px solid #eee;white-space:nowrap}
    tr:hover{background:#f0f4ff}
    .badge{display:inline-block;padding:1px 6px;border-radius:10px;font-size:.7rem;font-weight:600}
    .badge-active{background:#e8f5e9;color:#2e7d32}
    .badge-inactive{background:#f5f5f5;color:#999}
    .badge-suspended{background:#ffebee;color:#c62828}
    .summary{display:grid;grid-template-columns:repeat(5,1fr);gap:.75rem;margin-bottom:1rem}
    .summary .card{background:#fff;border-radius:6px;padding:.75rem;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.05)}
    .summary .card .val{font-size:1.2rem;font-weight:700;color:#1a1a2e}
    .summary .card .lbl{color:#888;font-size:.75rem}
    .table-wrap{max-height:600px;overflow-y:auto;border-radius:8px}
  </style>
</head>
<body>
  <div class="header"><h1>Employee DataGrid</h1><div>HR Dashboard</div></div>
  <div class="toolbar">
    <div class="info">Showing <strong>${state.rows.length}</strong> employees \xB7 Views: <strong>${state.viewCount}</strong> \xB7 Last updated: <strong>${state.lastUpdated}</strong></div>
  </div>
  <div class="container">
    <div class="summary">
      <div class="card"><div class="val">${summary.activeCount}</div><div class="lbl">Active</div></div>
      <div class="card"><div class="val">${summary.inactiveCount}</div><div class="lbl">Inactive</div></div>
      <div class="card"><div class="val">${summary.suspendedCount}</div><div class="lbl">Suspended</div></div>
      <div class="card"><div class="val">${summary.avgScore}</div><div class="lbl">Avg Score</div></div>
      <div class="card"><div class="val">${summary.totalRevenue}</div><div class="lbl">Total Revenue</div></div>
    </div>
    <div class="table-wrap">
    <table>
      <thead><tr>${headerCells}</tr></thead>
      <tbody>
${rows}
      </tbody>
    </table>
    </div>
  </div>
</body>
</html>`;
  }
  var WEBFORM_DEFS = [
    { name: "companyName", label: "Company name", section: "Account", type: "text", required: true },
    { name: "accountType", label: "Account type", section: "Account", type: "select", required: true, options: ["startup", "growth", "enterprise"] },
    { name: "ownerName", label: "Owner name", section: "Account", type: "text", required: true },
    { name: "ownerEmail", label: "Owner email", section: "Account", type: "email", required: true },
    { name: "region", label: "Region", section: "Account", type: "select", required: true, options: ["NA", "EU", "APAC", "LATAM", "MEA"] },
    { name: "contactName", label: "Contact name", section: "Contact", type: "text", required: true },
    { name: "contactEmail", label: "Contact email", section: "Contact", type: "email", required: true },
    { name: "phone", label: "Phone", section: "Contact", type: "text", required: false },
    { name: "timezone", label: "Timezone", section: "Contact", type: "select", required: true, options: ["UTC", "America/New_York", "Europe/Berlin", "Asia/Shanghai"] },
    { name: "billingPlan", label: "Billing plan", section: "Billing", type: "select", required: true, options: ["monthly", "annual", "enterprise"] },
    { name: "seatCount", label: "Seat count", section: "Billing", type: "number", required: true },
    { name: "budget", label: "Budget", section: "Billing", type: "number", required: false },
    { name: "invoiceEmail", label: "Invoice email", section: "Billing", type: "email", required: true },
    { name: "featureSet", label: "Feature set", section: "Preferences", type: "select", required: true, options: ["core", "analytics", "automation", "all"] },
    { name: "sla", label: "SLA", section: "Preferences", type: "select", required: true, options: ["standard", "priority", "dedicated"] },
    { name: "dataRetention", label: "Data retention", section: "Preferences", type: "select", required: true, options: ["30d", "90d", "1y", "7y"] },
    { name: "compliance", label: "Compliance", section: "Compliance", type: "select", required: true, options: ["none", "soc2", "hipaa", "gdpr"] },
    { name: "riskScore", label: "Risk score", section: "Compliance", type: "number", required: true },
    { name: "approvalOwner", label: "Approval owner", section: "Compliance", type: "text", required: true },
    { name: "notes", label: "Notes", section: "Notes", type: "textarea", required: false }
  ];
  function normalizeFormInput(input) {
    if (!input) return {};
    if (typeof input === "string") {
      let raw = input;
      if (input.startsWith('"')) {
        try {
          raw = JSON.parse(input);
        } catch {
          raw = input;
        }
      }
      if (typeof raw === "string") return Object.fromEntries(new URLSearchParams(raw));
      if (raw && typeof raw === "object") return normalizeFormInput(raw);
      return {};
    }
    if (typeof input === "object") {
      const source = input.fields && typeof input.fields === "object" ? input.fields : input;
      return Object.fromEntries(Object.entries(source).map(([key, value]) => [key, String(value ?? "")]));
    }
    return {};
  }
  var WebFormState = class {
    constructor(label) {
      this.label = label;
      this.fields = WEBFORM_DEFS.map((field, index) => ({
        ...field,
        value: field.type === "number" ? String(10 + index) : field.options?.[index % field.options.length] ?? `${field.label} ${index + 1}`,
        touched: false,
        error: ""
      }));
    }
    fields;
    version = 0;
    submissions = 0;
    history = [];
    submit(input = {}) {
      const form = normalizeFormInput(input);
      const fieldIndex = Number(form.fieldIndex || this.version) % this.fields.length;
      const field = this.fields[fieldIndex];
      const nextValue = form.value !== void 0 && form.value !== "" ? form.value : this.nextValueFor(field, fieldIndex);
      field.value = nextValue;
      field.touched = true;
      field.error = this.validate(field);
      this.version++;
      this.submissions++;
      this.history.push({
        version: this.version,
        field: field.name,
        value: nextValue,
        at: new Date(BENCHMARK_TIME_BASE + this.version * 1e3).toISOString()
      });
      if (this.history.length > 12) this.history.shift();
      return this.view();
    }
    view() {
      const sections = this.sectionSummary();
      const complete = sections.reduce((sum, section) => sum + section.complete, 0);
      const total = sections.reduce((sum, section) => sum + section.total, 0);
      const errors = sections.reduce((sum, section) => sum + section.errors, 0);
      return {
        label: this.label,
        version: this.version,
        submissions: this.submissions,
        nextFieldIndex: this.version % this.fields.length,
        fields: this.fields,
        fieldGroups: sections.map((section) => ({
          name: section.name,
          fields: this.fields.filter((field) => field.section === section.name)
        })),
        sections,
        history: [...this.history].reverse(),
        complete,
        total,
        errors,
        completionPercent: total === 0 ? 0 : Math.round(complete / total * 100),
        status: errors === 0 ? "ready" : "needs review"
      };
    }
    nextValueFor(field, fieldIndex) {
      if (field.options?.length) return field.options[(this.version + fieldIndex + 1) % field.options.length];
      if (field.type === "number") return String((this.version + 1) * 3 + fieldIndex);
      if (field.type === "email") return `${field.name}.${this.version + 1}@example.com`;
      return `${field.label} update ${this.version + 1}`;
    }
    validate(field) {
      if (field.required && field.value.trim() === "") return "Required";
      if (field.type === "email" && !field.value.includes("@")) return "Invalid email";
      if (field.type === "number" && Number.isNaN(Number(field.value))) return "Must be a number";
      return "";
    }
    sectionSummary() {
      const sections = [...new Set(this.fields.map((field) => field.section))];
      return sections.map((name) => {
        const fields = this.fields.filter((field) => field.section === name);
        return {
          name,
          total: fields.length,
          complete: fields.filter((field) => field.value.trim() !== "").length,
          errors: fields.filter((field) => field.error).length
        };
      });
    }
  };

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/runtime/index.js
  var _runtime = null;
  function detectRuntime() {
    var _a;
    if (_runtime)
      return _runtime;
    if (typeof __hostAsync === "function") {
      _runtime = "spidermonkey";
      return "spidermonkey";
    }
    if (typeof process !== "undefined" && ((_a = process.versions) === null || _a === void 0 ? void 0 : _a.node)) {
      _runtime = "node";
      return "node";
    }
    if (typeof window !== "undefined" || typeof self !== "undefined") {
      _runtime = "browser";
      return "browser";
    }
    _runtime = "unknown";
    return "unknown";
  }
  function hostAsync(op, payload) {
    const rt = detectRuntime();
    if (rt === "spidermonkey") {
      return __hostAsync(op, payload);
    }
    if (rt === "node") {
      return nodeAsyncShim(op, payload);
    }
    return Promise.reject(new Error(`hostAsync not available in ${rt} runtime`));
  }
  function nodeAsyncShim(op, payload) {
    switch (op) {
      case "setTimeout": {
        const delay = parseInt(payload, 10);
        return new Promise((resolve) => {
          setTimeout(() => resolve("ok"), delay);
        });
      }
      case "delay": {
        const delay = parseInt(payload, 10);
        return new Promise((resolve) => {
          setTimeout(() => resolve("ok"), delay);
        });
      }
      case "setInterval": {
        const delay = parseInt(payload, 10);
        return new Promise((resolve) => {
          const id = setInterval(() => resolve(String(id)), delay);
        });
      }
      case "clearTimeout":
      case "clearInterval": {
        const id = parseInt(payload, 10);
        clearTimeout(id);
        return Promise.resolve("ok");
      }
      case "readFile": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return new Promise((resolve, reject) => {
          fs.readFile(path, "utf-8", (err, data) => {
            if (err)
              reject(err.message);
            else
              resolve(data);
          });
        });
      }
      case "readFileBytes": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.readFile(path).then((data) => Buffer.from(data).toString("base64"));
      }
      case "fileExists": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return Promise.resolve(fs.existsSync(path) && fs.statSync(path).isFile() ? "true" : "false");
      }
      case "deleteFile": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.rm(path, { force: true }).then(() => "ok");
      }
      case "copyFile": {
        const { src, dest } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.copyFile(src, dest).then(() => "ok");
      }
      case "moveFile": {
        const { src, dest } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.rename(src, dest).then(() => "ok");
      }
      case "writeFile": {
        const { path, content } = JSON.parse(payload);
        const fs = __require("fs");
        return new Promise((resolve, reject) => {
          fs.writeFile(path, content, "utf-8", (err) => {
            if (err)
              reject(err.message);
            else
              resolve("ok");
          });
        });
      }
      case "writeFileBytes": {
        const { path, base64 } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.writeFile(path, Buffer.from(base64, "base64")).then(() => "ok");
      }
      case "createDirectory": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.mkdir(path, { recursive: true }).then(() => "ok");
      }
      case "directoryExists": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return Promise.resolve(fs.existsSync(path) && fs.statSync(path).isDirectory() ? "true" : "false");
      }
      case "statPath": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        if (!fs.existsSync(path)) {
          return Promise.resolve(JSON.stringify({ exists: false, isFile: false, isDirectory: false, size: 0, modifiedMs: 0 }));
        }
        const stat = fs.statSync(path);
        return Promise.resolve(JSON.stringify({
          exists: true,
          isFile: stat.isFile(),
          isDirectory: stat.isDirectory(),
          size: stat.size,
          modifiedMs: stat.mtimeMs
        }));
      }
      case "pathCanonicalize": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.realpath(path);
      }
      case "readDirectory": {
        const { path } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.readdir(path).then((names) => JSON.stringify(names));
      }
      case "deleteDirectory": {
        const { path, recursive } = JSON.parse(payload);
        const fs = __require("fs");
        return fs.promises.rm(path, { recursive: !!recursive, force: true }).then(() => "ok");
      }
      case "getcwd": {
        return Promise.resolve(process.cwd());
      }
      case "getenv": {
        const parsed = payload ? JSON.parse(payload) : {};
        const name = typeof parsed === "string" ? parsed : parsed.name;
        return Promise.resolve(process.env[name] || "");
      }
      case "processorCount": {
        const os = __require("os");
        return Promise.resolve(String(os.cpus().length || 1));
      }
      case "processId": {
        return Promise.resolve(String(process.pid));
      }
      case "randomBytes": {
        const parsed = payload ? JSON.parse(payload) : {};
        const count = Number(typeof parsed === "string" ? parsed : parsed.count) || 0;
        const crypto2 = __require("crypto");
        return Promise.resolve(crypto2.randomBytes(Math.min(Math.max(count, 0), 1024 * 1024)).toString("base64"));
      }
      case "sha256": {
        const crypto2 = __require("crypto");
        return Promise.resolve(crypto2.createHash("sha256").update(cryptoPayloadBuffer(payload)).digest("hex"));
      }
      case "sha512": {
        const crypto2 = __require("crypto");
        return Promise.resolve(crypto2.createHash("sha512").update(cryptoPayloadBuffer(payload)).digest("hex"));
      }
      case "hmacSha256": {
        const { key, data, keyEncoding, dataEncoding } = JSON.parse(payload);
        const crypto2 = __require("crypto");
        const keyBytes = keyEncoding === "base64" ? Buffer.from(key, "base64") : Buffer.from(key);
        const dataBytes = dataEncoding === "base64" ? Buffer.from(data, "base64") : Buffer.from(data);
        return Promise.resolve(crypto2.createHmac("sha256", keyBytes).update(dataBytes).digest("hex"));
      }
      case "fetch": {
        const { url } = JSON.parse(payload);
        return fetch(url).then((r) => r.text()).catch((e) => Promise.reject(e.message));
      }
      case "postMessage": {
        return Promise.resolve("ok");
      }
      default:
        return Promise.reject(`Unknown async op: ${op}`);
    }
  }
  function cryptoPayloadBuffer(payload) {
    try {
      const parsed = JSON.parse(payload);
      if ((parsed === null || parsed === void 0 ? void 0 : parsed.encoding) === "base64" && typeof parsed.data === "string") {
        return Buffer.from(parsed.data, "base64");
      }
    } catch {
    }
    return payload;
  }

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/system.js
  var Environment = {
    /** Get an environment variable (like C# Environment.GetEnvironmentVariable) */
    getEnvironmentVariable(name) {
      if (detectRuntime() === "node") {
        return process.env[name];
      }
      return void 0;
    },
    /** Async: get an environment variable via host */
    getEnvironmentVariableAsync(name) {
      return hostAsync("getenv", JSON.stringify({ name })).then((v) => v || void 0).catch(() => void 0);
    },
    /** Current working directory (like Environment.CurrentDirectory) */
    getCurrentDirectory() {
      return hostAsync("getcwd", "");
    },
    /** Current platform (like C# Environment.OSVersion) */
    get platform() {
      if (detectRuntime() === "node")
        return process.platform;
      return "spidermonkey";
    },
    /** Newline string for the current platform (like C# Environment.NewLine) */
    get newLine() {
      if (detectRuntime() === "node" && process.platform === "win32")
        return "\r\n";
      return "\n";
    },
    /** Current tick count in ms (like C# Environment.TickCount) */
    get tickCount() {
      return Date.now();
    },
    /** Processor count (like C# Environment.ProcessorCount) */
    get processorCount() {
      if (detectRuntime() === "node" && typeof navigator !== "undefined") {
        return navigator.hardwareConcurrency || 1;
      }
      return 1;
    },
    /** Async processor count from native host when available. */
    getProcessorCountAsync() {
      return hostAsync("processorCount", "").then((v) => Number(v) || 1).catch(() => this.processorCount);
    }
  };
  var Process = {
    getCurrentProcessId() {
      return hostAsync("processId", "").then((v) => Number(v) || 0);
    },
    get uptimeMilliseconds() {
      return Date.now();
    }
  };
  var Guid = {
    /** Create a new GUID (like C# Guid.NewGuid()) */
    newGuid() {
      if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
        return crypto.randomUUID();
      }
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
        const r = Math.random() * 16 | 0;
        const v = c === "x" ? r : r & 3 | 8;
        return v.toString(16);
      });
    },
    /** Empty GUID (like C# Guid.Empty) */
    empty: "00000000-0000-0000-0000-000000000000",
    /** Parse a GUID string (like C# Guid.Parse) */
    parse(s) {
      const normalized = s.replace(/[{}-]/g, "").toLowerCase();
      if (normalized.length !== 32)
        throw new Error(`Invalid GUID: ${s}`);
      return `${normalized.slice(0, 8)}-${normalized.slice(8, 12)}-${normalized.slice(12, 16)}-${normalized.slice(16, 20)}-${normalized.slice(20)}`;
    },
    /** Check if a string is a valid GUID */
    isValid(s) {
      return /^[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}$/.test(s);
    }
  };
  var TimeSpan = class _TimeSpan {
    constructor(ms) {
      this._ms = Math.trunc(ms);
    }
    static fromMilliseconds(ms) {
      return new _TimeSpan(ms);
    }
    static fromSeconds(s) {
      return new _TimeSpan(s * 1e3);
    }
    static fromMinutes(m) {
      return new _TimeSpan(m * 6e4);
    }
    static fromHours(h) {
      return new _TimeSpan(h * 36e5);
    }
    static fromDays(d) {
      return new _TimeSpan(d * 864e5);
    }
    get totalMilliseconds() {
      return this._ms;
    }
    get totalSeconds() {
      return this._ms / 1e3;
    }
    get totalMinutes() {
      return this._ms / 6e4;
    }
    get totalHours() {
      return this._ms / 36e5;
    }
    get totalDays() {
      return this._ms / 864e5;
    }
    get milliseconds() {
      return Math.abs(this._ms) % 1e3;
    }
    get seconds() {
      return Math.floor(Math.abs(this._ms) / 1e3) % 60;
    }
    get minutes() {
      return Math.floor(Math.abs(this._ms) / 6e4) % 60;
    }
    get hours() {
      return Math.floor(Math.abs(this._ms) / 36e5) % 24;
    }
    get days() {
      return Math.floor(Math.abs(this._ms) / 864e5);
    }
    add(other) {
      return new _TimeSpan(this._ms + other._ms);
    }
    subtract(other) {
      return new _TimeSpan(this._ms - other._ms);
    }
    negate() {
      return new _TimeSpan(-this._ms);
    }
    get duration() {
      return new _TimeSpan(Math.abs(this._ms));
    }
    compareTo(other) {
      return this._ms - other._ms;
    }
    equals(other) {
      return this._ms === other._ms;
    }
    static get zero() {
      return new _TimeSpan(0);
    }
    static get maxValue() {
      return new _TimeSpan(Number.MAX_SAFE_INTEGER);
    }
    toString() {
      const d = this.days, h = this.hours, m = this.minutes, s = this.seconds, ms = this.milliseconds;
      const sign = this._ms < 0 ? "-" : "";
      if (d > 0)
        return `${sign}${d}.${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
      return `${sign}${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(ms).padStart(3, "0")}`;
    }
  };
  var DateTime = class _DateTime {
    constructor(ms) {
      this._ms = ms;
    }
    /** Current UTC time (like C# DateTime.UtcNow) */
    static get utcNow() {
      return new _DateTime(Date.now());
    }
    /** Current local time (like C# DateTime.Now) */
    static get now() {
      return new _DateTime(Date.now());
    }
    /** Create from components (like C# DateTime constructor) */
    static create(year, month = 1, day = 1, hour = 0, minute = 0, second = 0, ms = 0) {
      return new _DateTime(Date.UTC(year, month - 1, day, hour, minute, second, ms));
    }
    /** Parse an ISO string (like C# DateTime.Parse) */
    static parse(s) {
      return new _DateTime(Date.parse(s));
    }
    /** Unix epoch (like C# DateTime.UnixEpoch) */
    static get unixEpoch() {
      return new _DateTime(0);
    }
    get year() {
      return new Date(this._ms).getUTCFullYear();
    }
    get month() {
      return new Date(this._ms).getUTCMonth() + 1;
    }
    get day() {
      return new Date(this._ms).getUTCDate();
    }
    get hour() {
      return new Date(this._ms).getUTCHours();
    }
    get minute() {
      return new Date(this._ms).getUTCMinutes();
    }
    get second() {
      return new Date(this._ms).getUTCSeconds();
    }
    get millisecond() {
      return new Date(this._ms).getUTCMilliseconds();
    }
    get dayOfWeek() {
      return new Date(this._ms).getUTCDay();
    }
    get dayOfYear() {
      const start = Date.UTC(new Date(this._ms).getUTCFullYear(), 0, 1);
      return Math.floor((this._ms - start) / 864e5) + 1;
    }
    /** Ticks (100-ns intervals since epoch, like C# DateTime.Ticks) */
    get ticks() {
      return this._ms * 1e4 + 621355968e9;
    }
    add(ts) {
      return new _DateTime(this._ms + ts.totalMilliseconds);
    }
    subtract(other) {
      if (other instanceof TimeSpan)
        return new _DateTime(this._ms - other.totalMilliseconds);
      return TimeSpan.fromMilliseconds(this._ms - other._ms);
    }
    compareTo(other) {
      return this._ms - other._ms;
    }
    equals(other) {
      return this._ms === other._ms;
    }
    /** Format as string. No arg = ISO 8601 (like C# ToString("O")). With format = custom (yyyy/MM/dd/HH/mm/ss/fff). */
    toString(format) {
      if (!format)
        return new Date(this._ms).toISOString();
      const d = new Date(this._ms);
      return format.replace(/yyyy/g, String(d.getUTCFullYear())).replace(/MM/g, String(d.getUTCMonth() + 1).padStart(2, "0")).replace(/dd/g, String(d.getUTCDate()).padStart(2, "0")).replace(/HH/g, String(d.getUTCHours()).padStart(2, "0")).replace(/mm/g, String(d.getUTCMinutes()).padStart(2, "0")).replace(/ss/g, String(d.getUTCSeconds()).padStart(2, "0")).replace(/fff/g, String(d.getUTCMilliseconds()).padStart(3, "0"));
    }
  };
  var StringBuilder = class {
    constructor(initial) {
      this._parts = [];
      if (initial)
        this._parts.push(initial);
    }
    append(value) {
      this._parts.push(String(value));
      return this;
    }
    appendLine(value) {
      this._parts.push(String(value !== null && value !== void 0 ? value : "") + Environment.newLine);
      return this;
    }
    appendFormat(format, ...args) {
      let i = 0;
      const result = format.replace(/\{(\d+)\}/g, () => String(args[i++]));
      this._parts.push(result);
      return this;
    }
    insert(index, value) {
      const current = this.toString();
      this._parts = [current.slice(0, index) + String(value) + current.slice(index)];
      return this;
    }
    remove(startIndex, length) {
      const current = this.toString();
      this._parts = [current.slice(0, startIndex) + current.slice(startIndex + length)];
      return this;
    }
    replace(oldValue, newValue) {
      const current = this.toString();
      this._parts = [current.split(oldValue).join(newValue)];
      return this;
    }
    clear() {
      this._parts = [];
      return this;
    }
    get length() {
      return this.toString().length;
    }
    toString() {
      return this._parts.join("");
    }
  };

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/collections.js
  var Dictionary = class _Dictionary {
    constructor(entries) {
      this._map = new Map(entries);
    }
    /** Number of entries (like C# Dictionary.Count) */
    get count() {
      return this._map.size;
    }
    /** Get/set value by key (like C# Dictionary[key]) */
    get(key) {
      return this._map.get(key);
    }
    set(key, value) {
      this._map.set(key, value);
    }
    /** Add a key-value pair; throws if key exists (like C# Dictionary.Add) */
    add(key, value) {
      if (this._map.has(key))
        throw new Error(`Key already exists: ${String(key)}`);
      this._map.set(key, value);
    }
    /** Add or update (like C# Dictionary.TryAdd / this[key] = value) */
    addOrSet(key, value) {
      this._map.set(key, value);
    }
    /** Remove by key (like C# Dictionary.Remove) */
    remove(key) {
      return this._map.delete(key);
    }
    /** Check if key exists (like C# Dictionary.ContainsKey) */
    containsKey(key) {
      return this._map.has(key);
    }
    /** Check if value exists (like C# Dictionary.ContainsValue) */
    containsValue(value) {
      for (const v of this._map.values()) {
        if (v === value)
          return true;
      }
      return false;
    }
    /** Try to get a value (like C# Dictionary.TryGetValue) */
    tryGetValue(key) {
      if (this._map.has(key))
        return { found: true, value: this._map.get(key) };
      return { found: false, value: void 0 };
    }
    /** Get value or default (like C# Dictionary.GetValueOrDefault) */
    getValueOrDefault(key, defaultValue) {
      return this._map.has(key) ? this._map.get(key) : defaultValue;
    }
    /** Get or add (like C# Dictionary.GetOrAdd / ConcurrentDictionary pattern) */
    getOrAdd(key, factory) {
      if (this._map.has(key))
        return this._map.get(key);
      const value = factory(key);
      this._map.set(key, value);
      return value;
    }
    /** All keys (like C# Dictionary.Keys) */
    get keys() {
      return [...this._map.keys()];
    }
    /** All values (like C# Dictionary.Values) */
    get values() {
      return [...this._map.values()];
    }
    /** All entries */
    get entries() {
      return [...this._map.entries()];
    }
    /** Iterate (like C# foreach (var kvp in dict)) */
    forEach(callback) {
      let i = 0;
      for (const [k, v] of this._map) {
        callback(k, v, i++);
      }
    }
    /** Map values (like C# LINQ Select) */
    map(selector) {
      const result = [];
      for (const [k, v] of this._map)
        result.push(selector(k, v));
      return result;
    }
    /** Filter entries (like C# LINQ Where) */
    filter(predicate) {
      const result = new _Dictionary();
      for (const [k, v] of this._map) {
        if (predicate(k, v))
          result.set(k, v);
      }
      return result;
    }
    /** Clear all entries (like C# Dictionary.Clear) */
    clear() {
      this._map.clear();
    }
  };
  var List = class _List {
    constructor(items) {
      this._items = items ? [...items] : [];
    }
    /** Number of items (like C# List.Count) */
    get count() {
      return this._items.length;
    }
    /** Capacity (like C# List.Capacity) — always >= count */
    get capacity() {
      return this._items.length;
    }
    set capacity(n) {
      this._items.length = Math.max(n, this._items.length);
    }
    /** Get/set by index (like C# List[index]) */
    get(index) {
      return this._items[index];
    }
    set(index, value) {
      this._items[index] = value;
    }
    /** Add an item (like C# List.Add) */
    add(item) {
      this._items.push(item);
    }
    /** Add multiple items (like C# List.AddRange) */
    addRange(items) {
      for (const item of items)
        this._items.push(item);
    }
    /** Insert at index (like C# List.Insert) */
    insert(index, item) {
      this._items.splice(index, 0, item);
    }
    /** Remove first occurrence (like C# List.Remove) */
    remove(item) {
      const idx = this._items.indexOf(item);
      if (idx >= 0) {
        this._items.splice(idx, 1);
        return true;
      }
      return false;
    }
    /** Remove at index (like C# List.RemoveAt) */
    removeAt(index) {
      this._items.splice(index, 1);
    }
    /** Remove all matching (like C# List.RemoveAll) */
    removeAll(predicate) {
      const before = this._items.length;
      this._items = this._items.filter((item) => !predicate(item));
      return before - this._items.length;
    }
    /** Check if contains (like C# List.Contains) */
    contains(item) {
      return this._items.indexOf(item) >= 0;
    }
    /** Find index (like C# List.FindIndex) */
    findIndex(predicate) {
      for (let i = 0; i < this._items.length; i++) {
        if (predicate(this._items[i]))
          return i;
      }
      return -1;
    }
    /** Find first match (like C# List.Find) */
    find(predicate) {
      return this._items.find(predicate);
    }
    /** Find all matches (like C# List.FindAll / LINQ Where) */
    findAll(predicate) {
      return new _List(this._items.filter(predicate));
    }
    /** Map (like C# LINQ Select) */
    map(selector) {
      return new _List(this._items.map(selector));
    }
    /** True if any match (like C# LINQ Any) */
    any(predicate) {
      return predicate ? this._items.some(predicate) : this._items.length > 0;
    }
    /** True if all match (like C# LINQ All) */
    all(predicate) {
      return this._items.every(predicate);
    }
    /** Sort (like C# List.Sort) */
    sort(comparison) {
      this._items.sort(comparison || ((a, b) => String(a).localeCompare(String(b))));
    }
    /** Reverse (like C# List.Reverse) */
    reverse() {
      this._items.reverse();
    }
    /** Get distinct items (like C# LINQ Distinct) */
    distinct() {
      return new _List(new Set(this._items));
    }
    /** Convert to array */
    toArray() {
      return this._items.slice();
    }
    /** Iterate */
    forEach(callback) {
      this._items.forEach(callback);
    }
    /** Clear (like C# List.Clear) */
    clear() {
      this._items = [];
    }
  };
  var Queue = class {
    constructor() {
      this._items = [];
    }
    /** Number of items (like C# Queue.Count) */
    get count() {
      return this._items.length;
    }
    /** Add to back (like C# Queue.Enqueue) */
    enqueue(item) {
      this._items.push(item);
    }
    /** Remove and return front (like C# Queue.Dequeue) */
    dequeue() {
      return this._items.shift();
    }
    /** Peek at front without removing (like C# Queue.Peek) */
    peek() {
      return this._items[0];
    }
    /** Check if contains (like C# Queue.Contains) */
    contains(item) {
      return this._items.indexOf(item) >= 0;
    }
    /** Clear */
    clear() {
      this._items = [];
    }
    /** Convert to array */
    toArray() {
      return this._items.slice();
    }
  };
  var Stack = class {
    constructor() {
      this._items = [];
    }
    /** Number of items (like C# Stack.Count) */
    get count() {
      return this._items.length;
    }
    /** Push onto top (like C# Stack.Push) */
    push(item) {
      this._items.push(item);
    }
    /** Pop from top (like C# Stack.Pop) */
    pop() {
      return this._items.pop();
    }
    /** Peek at top without removing (like C# Stack.Peek) */
    peek() {
      return this._items[this._items.length - 1];
    }
    /** Check if contains (like C# Stack.Contains) */
    contains(item) {
      return this._items.indexOf(item) >= 0;
    }
    /** Clear */
    clear() {
      this._items = [];
    }
    /** Convert to array (top-first) */
    toArray() {
      return this._items.slice().reverse();
    }
  };

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/crypto.js
  var Crypto = {
    /** SHA-256 hash (like C# SHA256.Create().ComputeHash) */
    async sha256(data) {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
        const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        const hash = await crypto.subtle.digest("SHA-256", bytes.buffer);
        return _hexEncode(new Uint8Array(hash));
      }
      const input = typeof data === "string" ? data : JSON.stringify({ encoding: "base64", data: _base64Encode(data) });
      const result = await hostAsync("sha256", input);
      return result;
    },
    /** SHA-512 hash */
    async sha512(data) {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
        const bytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        const hash = await crypto.subtle.digest("SHA-512", bytes.buffer);
        return _hexEncode(new Uint8Array(hash));
      }
      const input = typeof data === "string" ? data : JSON.stringify({ encoding: "base64", data: _base64Encode(data) });
      const result = await hostAsync("sha512", input);
      return result;
    },
    /** HMAC-SHA256 (like C# HMACSHA256) */
    async hmacSha256(key, data) {
      if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
        const keyBytes = typeof key === "string" ? new TextEncoder().encode(key) : key;
        const dataBytes = typeof data === "string" ? new TextEncoder().encode(data) : data;
        const cryptoKey = await crypto.subtle.importKey("raw", keyBytes.buffer, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const sig = await crypto.subtle.sign("HMAC", cryptoKey, dataBytes.buffer);
        return _hexEncode(new Uint8Array(sig));
      }
      const result = await hostAsync("hmacSha256", JSON.stringify({
        key: typeof key === "string" ? key : _base64Encode(key),
        data: typeof data === "string" ? data : _base64Encode(data),
        keyEncoding: typeof key === "string" ? "utf8" : "base64",
        dataEncoding: typeof data === "string" ? "utf8" : "base64"
      }));
      return result;
    },
    /** Random bytes (like C# RandomNumberGenerator.GetBytes) */
    randomBytes(count) {
      const arr = new Uint8Array(count);
      if (typeof crypto !== "undefined" && crypto.getRandomValues) {
        crypto.getRandomValues(arr);
      } else {
        for (let i = 0; i < count; i++)
          arr[i] = Math.random() * 256 | 0;
      }
      return arr;
    },
    /** Async random bytes from the native host when available. */
    async randomBytesAsync(count) {
      const safeCount = Math.max(0, Math.min(Math.trunc(count), 1024 * 1024));
      try {
        const b64 = await hostAsync("randomBytes", JSON.stringify({ count: String(safeCount) }));
        return _base64Decode(b64);
      } catch {
        return Crypto.randomBytes(safeCount);
      }
    },
    /** Random hex string */
    randomHex(byteCount) {
      return _hexEncode(Crypto.randomBytes(byteCount));
    },
    /** Simple hash (non-crypto, for hash maps / checksums) */
    hashString(str) {
      let hash = 5381;
      for (let i = 0; i < str.length; i++) {
        hash = (hash << 5) + hash + str.charCodeAt(i) | 0;
      }
      return hash >>> 0;
    }
  };
  function _hexEncode(bytes) {
    let hex = "";
    for (let i = 0; i < bytes.length; i++) {
      hex += bytes[i].toString(16).padStart(2, "0");
    }
    return hex;
  }
  function _base64Encode(bytes) {
    if (detectRuntime() === "node") {
      return Buffer.from(bytes).toString("base64");
    }
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let out = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const a = bytes[i];
      const b = i + 1 < bytes.length ? bytes[i + 1] : 0;
      const c = i + 2 < bytes.length ? bytes[i + 2] : 0;
      out += chars[a >> 2];
      out += chars[(a & 3) << 4 | b >> 4];
      out += i + 1 < bytes.length ? chars[(b & 15) << 2 | c >> 6] : "=";
      out += i + 2 < bytes.length ? chars[c & 63] : "=";
    }
    return out;
  }
  function _base64Decode(s) {
    if (detectRuntime() === "node") {
      return new Uint8Array(Buffer.from(s, "base64"));
    }
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    const lookup = {};
    for (let i = 0; i < 64; i++)
      lookup[chars[i]] = i;
    const bytes = [];
    for (let j = 0; j < s.length; j += 4) {
      const a = lookup[s[j]] || 0, b = lookup[s[j + 1]] || 0;
      const c = s[j + 2] === "=" ? 0 : lookup[s[j + 2]] || 0;
      const d = s[j + 3] === "=" ? 0 : lookup[s[j + 3]] || 0;
      bytes.push(a << 2 | b >> 4);
      if (s[j + 2] !== "=")
        bytes.push((b << 4 | c >> 2) & 255);
      if (s[j + 3] !== "=")
        bytes.push((c << 6 | d) & 255);
    }
    return new Uint8Array(bytes);
  }

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/math.js
  var MathEx = {
    /** Clamp value to [min, max] (like C# Math.Clamp) */
    clamp(value, min, max) {
      return Math.max(min, Math.min(max, value));
    },
    /** Linear interpolation (like C# Math.Lerp / Unity Mathf.Lerp) */
    lerp(a, b, t) {
      return a + (b - a) * MathEx.clamp(t, 0, 1);
    },
    /** Inverse lerp — returns t where lerp(a, b, t) = value */
    inverseLerp(a, b, value) {
      if (a === b)
        return 0;
      return MathEx.clamp((value - a) / (b - a), 0, 1);
    },
    /** Remap from [inMin, inMax] to [outMin, outMax] */
    remap(value, inMin, inMax, outMin, outMax) {
      const t = MathEx.inverseLerp(inMin, inMax, value);
      return MathEx.lerp(outMin, outMax, t);
    },
    /** Sum of numbers (like C# LINQ Sum) */
    sum(values) {
      let s = 0;
      for (const v of values)
        s += v;
      return s;
    },
    /** Average of numbers (like C# LINQ Average) */
    average(values) {
      if (values.length === 0)
        return 0;
      return MathEx.sum(values) / values.length;
    },
    /** Min (like C# LINQ Min) */
    min(values) {
      return Math.min(...values);
    },
    /** Max (like C# LINQ Max) */
    max(values) {
      return Math.max(...values);
    },
    /** Standard deviation */
    stdev(values) {
      if (values.length < 2)
        return 0;
      const avg = MathEx.average(values);
      const variance = MathEx.sum(values.map((v) => (v - avg) ** 2)) / (values.length - 1);
      return Math.sqrt(variance);
    },
    /** Median */
    median(values) {
      const sorted = values.slice().sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    },
    /** Percentile (0-100) */
    percentile(values, pct) {
      const sorted = values.slice().sort((a, b) => a - b);
      const idx = pct / 100 * (sorted.length - 1);
      const lo = Math.floor(idx);
      const hi = Math.ceil(idx);
      if (lo === hi)
        return sorted[lo];
      return MathEx.lerp(sorted[lo], sorted[hi], idx - lo);
    },
    /** Round to N decimal places (like C# Math.Round with digits) */
    round(value, digits = 0) {
      const factor = 10 ** digits;
      return Math.round(value * factor) / factor;
    },
    /** Sign (like C# Math.Sign) */
    sign(value) {
      return value > 0 ? 1 : value < 0 ? -1 : 0;
    },
    /** Map a function over an array (like C# LINQ Select) */
    select(items, selector) {
      return items.map(selector);
    },
    /** Filter (like C# LINQ Where) */
    where(items, predicate) {
      return items.filter(predicate);
    },
    /** First or default (like C# LINQ FirstOrDefault) */
    firstOrDefault(items, predicate, defaultValue) {
      if (predicate) {
        const found = items.find(predicate);
        return found !== void 0 ? found : defaultValue;
      }
      return items.length > 0 ? items[0] : defaultValue;
    },
    /** Last or default (like C# LINQ LastOrDefault) */
    lastOrDefault(items, predicate, defaultValue) {
      const arr = predicate ? items.filter(predicate) : items;
      return arr.length > 0 ? arr[arr.length - 1] : defaultValue;
    },
    /** Group by (like C# LINQ GroupBy) */
    groupBy(items, keySelector) {
      const groups = /* @__PURE__ */ new Map();
      for (const item of items) {
        const key = keySelector(item);
        const group = groups.get(key);
        if (group)
          group.push(item);
        else
          groups.set(key, [item]);
      }
      return groups;
    },
    /** Distinct by (like C# LINQ DistinctBy) */
    distinctBy(items, keySelector) {
      const seen = /* @__PURE__ */ new Set();
      return items.filter((item) => {
        const key = keySelector(item);
        if (seen.has(key))
          return false;
        seen.add(key);
        return true;
      });
    },
    /** Flatten nested arrays (like C# LINQ SelectMany) */
    selectMany(items, selector) {
      const result = [];
      for (const item of items)
        result.push(...selector(item));
      return result;
    },
    /** Zip two arrays (like C# LINQ Zip) */
    zip(first, second, resultSelector) {
      const len = Math.min(first.length, second.length);
      const result = [];
      for (let i = 0; i < len; i++)
        result.push(resultSelector(first[i], second[i]));
      return result;
    }
  };

  // ../../../libreactor-sm-packages/server-reactor-mozjs-stdlib/dist/esm/index.js
  var _nextTimerId = 1;
  var _timers = {};
  function setTimeout2(callback, delayMs) {
    const id = _nextTimerId++;
    _timers[id] = true;
    hostAsync("setTimeout", String(delayMs)).then(() => {
      if (_timers[id])
        callback();
      delete _timers[id];
    });
    return id;
  }
  function setInterval2(callback, delayMs) {
    const id = _nextTimerId++;
    _timers[id] = true;
    function arm() {
      hostAsync("setInterval", String(delayMs)).then(() => {
        if (!_timers[id])
          return;
        callback();
        if (_timers[id])
          arm();
      });
    }
    arm();
    return id;
  }
  function clearTimeout2(id) {
    delete _timers[id];
    hostAsync("clearTimeout", String(id));
  }
  var TaskCompletionSource = class {
    constructor() {
      this._state = "pending";
      this._promise = new Promise((resolve, reject) => {
        this._resolve = resolve;
        this._reject = reject;
      });
    }
    get task() {
      return this._promise;
    }
    get state() {
      return this._state;
    }
    get result() {
      return this._result;
    }
    get error() {
      return this._error;
    }
    setResult(value) {
      if (this._state !== "pending")
        return;
      this._state = "resolved";
      this._result = value;
      this._resolve(value);
    }
    setError(error) {
      if (this._state !== "pending")
        return;
      this._state = "rejected";
      this._error = error;
      this._reject(error);
    }
  };
  var Task = {
    /** Return a completed task with the given value */
    completed(value) {
      const tcs = new TaskCompletionSource();
      tcs.setResult(value);
      return tcs.task;
    },
    /** Create a task from an existing Promise */
    fromPromise(promise) {
      return promise;
    },
    /** Delay for ms milliseconds (like C# Task.Delay) */
    delay(ms) {
      return hostAsync("delay", String(Math.max(0, Math.trunc(ms)))).then(() => void 0);
    },
    /** Run a function asynchronously (like C# Task.Run) */
    run(fn) {
      return new Promise((resolve, reject) => {
        try {
          const result = fn();
          if (result && typeof result.then === "function") {
            result.then(resolve, reject);
          } else {
            resolve(result);
          }
        } catch (e) {
          reject(e);
        }
      });
    },
    /** Wait for all tasks to complete (like C# Task.WhenAll) */
    whenAll(tasks) {
      return Promise.all(tasks);
    },
    /** Wait for any task to complete (like C# Task.WhenAny) */
    whenAny(tasks) {
      return Promise.race(tasks);
    }
  };
  var Convert = {
    toInt32: (v) => v | 0,
    toUInt32: (v) => v >>> 0,
    toInt64: (v) => Math.trunc(Number(v)),
    toDouble: (v) => Number(v),
    toBoolean: (v) => Boolean(v),
    toString: (v) => String(v),
    toBase64: (str) => {
      const bytes = [];
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        bytes.push(c >> 8 & 255, c & 255);
      }
      return _base64Encode2(bytes);
    },
    fromBase64: (b64) => {
      const bytes = _base64Decode2(b64);
      let str = "";
      for (let i = 0; i < bytes.length; i += 2) {
        str += String.fromCharCode(bytes[i] << 8 | bytes[i + 1]);
      }
      return str;
    },
    toHex: (n) => (n >>> 0).toString(16).toUpperCase(),
    fromHex: (h) => parseInt(h, 16),
    changeType: (v, typeName) => {
      switch (typeName) {
        case "int32":
          return Convert.toInt32(v);
        case "double":
          return Convert.toDouble(v);
        case "boolean":
          return Convert.toBoolean(v);
        case "string":
          return Convert.toString(v);
        default:
          return v;
      }
    }
  };
  var _b64Chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  function _base64Encode2(bytes) {
    let r = "";
    for (let i = 0; i < bytes.length; i += 3) {
      const b0 = bytes[i], b1 = bytes[i + 1] || 0, b2 = bytes[i + 2] || 0;
      r += _b64Chars[b0 >> 2 & 63];
      r += _b64Chars[(b0 << 4 | b1 >> 4) & 63];
      r += i + 1 < bytes.length ? _b64Chars[(b1 << 2 | b2 >> 6) & 63] : "=";
      r += i + 2 < bytes.length ? _b64Chars[b2 & 63] : "=";
    }
    return r;
  }
  function _base64Decode2(s) {
    const lookup = {};
    for (let i = 0; i < 64; i++)
      lookup[_b64Chars[i]] = i;
    const bytes = [];
    for (let j = 0; j < s.length; j += 4) {
      const a = lookup[s[j]] || 0, b = lookup[s[j + 1]] || 0;
      const c = s[j + 2] === "=" ? 0 : lookup[s[j + 2]] || 0;
      const d = s[j + 3] === "=" ? 0 : lookup[s[j + 3]] || 0;
      bytes.push(a << 2 | b >> 4);
      if (s[j + 2] !== "=")
        bytes.push((b << 4 | c >> 2) & 255);
      if (s[j + 3] !== "=")
        bytes.push((c << 6 | d) & 255);
    }
    return bytes;
  }
  function parseFileSystemInfo(json) {
    const info = JSON.parse(json || "{}");
    return {
      exists: !!info.exists,
      isFile: !!info.isFile,
      isDirectory: !!info.isDirectory,
      size: Number(info.size) || 0,
      modifiedMs: Number(info.modifiedMs) || 0,
      error: typeof info.error === "string" ? info.error : void 0
    };
  }
  function bytesToBase64(bytes) {
    return _base64Encode2(Array.from(bytes));
  }
  function base64ToBytes(base64) {
    return new Uint8Array(_base64Decode2(base64));
  }
  var IO = {
    /** Fetch a URL and return the response body */
    fetch: (url) => {
      return hostAsync("fetch", JSON.stringify({ url }));
    },
    /** Read entire file as text (like C# File.ReadAllText) */
    readAllText: (path) => {
      return hostAsync("readFile", JSON.stringify({ path, encoding: "utf-8" }));
    },
    /** Write text to file (like C# File.WriteAllText) */
    writeAllText: (path, content) => {
      return hostAsync("writeFile", JSON.stringify({ path, content, encoding: "utf-8" }));
    },
    File: {
      exists(path) {
        return hostAsync("fileExists", JSON.stringify({ path })).then((v) => v === "true");
      },
      getInfo(path) {
        return hostAsync("statPath", JSON.stringify({ path })).then(parseFileSystemInfo);
      },
      readAllText(path) {
        return IO.readAllText(path);
      },
      readAllBytes(path) {
        return hostAsync("readFileBytes", JSON.stringify({ path })).then(base64ToBytes);
      },
      writeAllText(path, content) {
        return IO.writeAllText(path, content);
      },
      writeAllBytes(path, data) {
        return hostAsync("writeFileBytes", JSON.stringify({ path, base64: bytesToBase64(data) }));
      },
      delete(path) {
        return hostAsync("deleteFile", JSON.stringify({ path }));
      },
      copy(src, dest) {
        return hostAsync("copyFile", JSON.stringify({ src, dest }));
      },
      move(src, dest) {
        return hostAsync("moveFile", JSON.stringify({ src, dest }));
      }
    },
    Directory: {
      exists(path) {
        return hostAsync("directoryExists", JSON.stringify({ path })).then((v) => v === "true");
      },
      getInfo(path) {
        return hostAsync("statPath", JSON.stringify({ path })).then(parseFileSystemInfo);
      },
      createDirectory(path) {
        return hostAsync("createDirectory", JSON.stringify({ path }));
      },
      delete(path, recursive = false) {
        return hostAsync("deleteDirectory", JSON.stringify({ path, recursive: String(recursive) }));
      },
      getFiles(path) {
        return hostAsync("readDirectory", JSON.stringify({ path })).then((json) => JSON.parse(json));
      },
      getDirectories(path) {
        return IO.Directory.getFiles(path);
      }
    },
    Path: {
      combine(...parts) {
        return parts.filter(Boolean).join("/").replace(/\/+/g, "/");
      },
      getFileName(path) {
        const idx = path.lastIndexOf("/");
        return idx >= 0 ? path.slice(idx + 1) : path;
      },
      getDirectoryName(path) {
        const idx = path.lastIndexOf("/");
        if (idx < 0)
          return "";
        if (idx === 0)
          return "/";
        return path.slice(0, idx);
      },
      getExtension(path) {
        const name = IO.Path.getFileName(path);
        const idx = name.lastIndexOf(".");
        return idx >= 0 ? name.slice(idx) : "";
      },
      changeExtension(path, ext) {
        const normalized = ext && !ext.startsWith(".") ? `.${ext}` : ext;
        const current = IO.Path.getExtension(path);
        return current ? path.slice(0, -current.length) + normalized : path + normalized;
      },
      getFullPath(path) {
        return hostAsync("pathCanonicalize", JSON.stringify({ path }));
      }
    },
    HttpClient: {
      getString(url) {
        return IO.fetch(url);
      },
      postJson(url, data) {
        return hostAsync("fetch", JSON.stringify({ url, method: "POST", body: JSON.stringify(data) }));
      }
    }
  };
  var File = IO.File;
  var Directory = IO.Directory;
  var Path = IO.Path;
  var HttpClient = IO.HttpClient;
  var BinaryWriter = class {
    constructor() {
      this._buf = [];
    }
    writeByte(v) {
      this._buf.push(v & 255);
    }
    writeInt8(v) {
      this._buf.push(v & 255);
    }
    writeUInt8(v) {
      this._buf.push(v & 255);
    }
    writeInt16LE(v) {
      this._buf.push(v & 255, v >> 8 & 255);
    }
    writeUInt16LE(v) {
      this._buf.push(v & 255, v >> 8 & 255);
    }
    writeInt32LE(v) {
      this._buf.push(v & 255, v >> 8 & 255, v >> 16 & 255, v >> 24 & 255);
    }
    writeUInt32LE(v) {
      this._buf.push(v & 255, v >> 8 & 255, v >> 16 & 255, v >>> 24 & 255);
    }
    writeFloat64LE(v) {
      const buf = new ArrayBuffer(8);
      new Float64Array(buf)[0] = v;
      const bytes = new Uint8Array(buf);
      for (let i = 0; i < 8; i++)
        this._buf.push(bytes[i]);
    }
    writeString(str) {
      const encoded = [];
      for (let i = 0; i < str.length; i++) {
        const c = str.charCodeAt(i);
        if (c < 128)
          encoded.push(c);
        else if (c < 2048)
          encoded.push(192 | c >> 6, 128 | c & 63);
        else
          encoded.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63);
      }
      this.writeUInt32LE(encoded.length);
      for (const b of encoded)
        this._buf.push(b);
    }
    writeBytes(arr) {
      for (let i = 0; i < arr.length; i++)
        this._buf.push(arr[i] & 255);
    }
    toArray() {
      return this._buf.slice();
    }
    toUint8Array() {
      return new Uint8Array(this._buf);
    }
    getBuffer() {
      const ab = new ArrayBuffer(this._buf.length);
      const view = new Uint8Array(ab);
      for (let i = 0; i < this._buf.length; i++)
        view[i] = this._buf[i];
      return ab;
    }
  };
  var BinaryReader = class {
    constructor(buf) {
      if (buf instanceof ArrayBuffer)
        this._view = new Uint8Array(buf);
      else if (buf instanceof Uint8Array)
        this._view = buf;
      else
        this._view = new Uint8Array(buf);
      this._pos = 0;
    }
    get position() {
      return this._pos;
    }
    set position(p) {
      this._pos = p;
    }
    get remaining() {
      return this._view.length - this._pos;
    }
    readByte() {
      return this._view[this._pos++];
    }
    readInt8() {
      const v = this._view[this._pos++];
      return v > 127 ? v - 256 : v;
    }
    readUInt8() {
      return this._view[this._pos++];
    }
    readInt16LE() {
      const v = this._view[this._pos] | this._view[this._pos + 1] << 8;
      this._pos += 2;
      return v > 32767 ? v - 65536 : v;
    }
    readUInt16LE() {
      const v = this._view[this._pos] | this._view[this._pos + 1] << 8;
      this._pos += 2;
      return v >>> 0;
    }
    readInt32LE() {
      const v = this._view[this._pos] | this._view[this._pos + 1] << 8 | this._view[this._pos + 2] << 16 | this._view[this._pos + 3] << 24;
      this._pos += 4;
      return v;
    }
    readUInt32LE() {
      const v = this._view[this._pos] | this._view[this._pos + 1] << 8 | this._view[this._pos + 2] << 16 | this._view[this._pos + 3] << 24;
      this._pos += 4;
      return v >>> 0;
    }
    readFloat64LE() {
      const ab = new ArrayBuffer(8);
      const u8 = new Uint8Array(ab);
      for (let i = 0; i < 8; i++)
        u8[i] = this._view[this._pos + i];
      this._pos += 8;
      return new Float64Array(ab)[0];
    }
    readString() {
      const len = this.readUInt32LE();
      const bytes = [];
      for (let i = 0; i < len; i++)
        bytes.push(this._view[this._pos++]);
      return _decodeUTF8(bytes);
    }
    readBytes(count) {
      const result = [];
      for (let i = 0; i < count; i++)
        result.push(this._view[this._pos++]);
      return result;
    }
  };
  function _decodeUTF8(bytes) {
    let str = "";
    for (let i = 0; i < bytes.length; ) {
      const b = bytes[i++];
      if (b < 128)
        str += String.fromCharCode(b);
      else if (b < 224)
        str += String.fromCharCode((b & 31) << 6 | bytes[i++] & 63);
      else
        str += String.fromCharCode((b & 15) << 12 | (bytes[i++] & 63) << 6 | bytes[i++] & 63);
    }
    return str;
  }
  var _eventHandlers = {};
  var EventBus = {
    on(topic, handler) {
      if (!_eventHandlers[topic])
        _eventHandlers[topic] = [];
      _eventHandlers[topic].push(handler);
    },
    off(topic, handler) {
      if (!_eventHandlers[topic])
        return;
      if (handler) {
        _eventHandlers[topic] = _eventHandlers[topic].filter((h) => h !== handler);
      } else {
        delete _eventHandlers[topic];
      }
    },
    emit(topic, data) {
      hostAsync("postMessage", JSON.stringify({
        target: 0,
        topic,
        data: typeof data === "string" ? data : JSON.stringify(data)
      }));
    },
    emitTo(workerId, topic, data) {
      hostAsync("postMessage", JSON.stringify({
        target: workerId,
        topic,
        data: typeof data === "string" ? data : JSON.stringify(data)
      }));
    }
  };
  function __onMessage(msg) {
    const handlers = _eventHandlers[msg.topic];
    if (handlers) {
      let data = msg.data;
      try {
        data = JSON.parse(msg.data);
      } catch {
      }
      for (const handler of handlers) {
        try {
          handler({ fromWorker: msg.fromWorker, topic: msg.topic, data });
        } catch (e) {
          console.error("EventBus handler error:", e);
        }
      }
    }
  }
  var Observable = class _Observable {
    constructor(subscribeFn) {
      this._observers = [];
      this._subscribe = subscribeFn;
    }
    subscribe(onNext, onError, onComplete) {
      const observer = { onNext, onError: onError || (() => {
      }), onComplete: onComplete || (() => {
      }) };
      this._observers.push(observer);
      if (this._subscribe) {
        this._subscribe({
          next: (v) => observer.onNext(v),
          error: (e) => observer.onError(e),
          complete: () => observer.onComplete()
        });
      }
      return { unsubscribe: () => {
        const idx = this._observers.indexOf(observer);
        if (idx >= 0)
          this._observers.splice(idx, 1);
      } };
    }
    map(fn) {
      const self2 = this;
      return new _Observable((observer) => {
        self2.subscribe((v) => observer.next(fn(v)), (e) => observer.error(e), () => observer.complete());
      });
    }
    filter(fn) {
      const self2 = this;
      return new _Observable((observer) => {
        self2.subscribe((v) => {
          if (fn(v))
            observer.next(v);
        }, (e) => observer.error(e), () => observer.complete());
      });
    }
    static fromEvent(topic) {
      return new _Observable((observer) => {
        EventBus.on(topic, (msg) => observer.next(msg.data));
      });
    }
    static interval(ms) {
      return new _Observable((observer) => {
        setInterval2(() => observer.next(Date.now()), ms);
      });
    }
  };
  var Worker = {
    /** Get this worker's ID */
    getId: () => {
      return typeof __workerId !== "undefined" ? __workerId : 0;
    },
    /** Send a message to another worker */
    postMessage: (targetWorkerId, data) => {
      return hostAsync("postMessage", JSON.stringify({
        target: targetWorkerId,
        topic: "worker.message",
        data: typeof data === "string" ? data : JSON.stringify(data)
      }));
    },
    /** Broadcast a message to all workers */
    broadcast: (data) => {
      return Worker.postMessage(0, data);
    }
  };

  // src/main.tsx
  var RC = globalThis.ReactorCore?.default ?? globalThis.ReactorCore ?? ReactorCore;
  var ZCB = globalThis.ZcReactorBridge?.default ?? globalThis.ZcReactorBridge ?? ZcReactorBridge;
  var { jsx: reactorJsx, StaticWriter, useRequest, useState, useRef, useMemo, useClientState } = RC;
  var { registerRoute, registerHtmlRoute } = ZCB;
  function jsx(type, props, ...children) {
    const nextProps = props ? { ...props } : {};
    if (children.length === 1) nextProps.children = children[0];
    else if (children.length > 1) nextProps.children = children;
    return reactorJsx(type, nextProps);
  }
  function Json(data) {
    return { json: data };
  }
  function HtmlPage({ title, children }) {
    return /* @__PURE__ */ jsx("seq", null, new StaticWriter(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${title}</title></head><body>`), children, new StaticWriter("</body></html>"));
  }
  function ScriptVar({ name, value }) {
    return /* @__PURE__ */ jsx("script", null, `globalThis.${name} = ${JSON.stringify(value)};`);
  }
  function Partial({ path, children }) {
    return /* @__PURE__ */ jsx("section", { "data-partial": path }, children);
  }
  function parseJsonBody(body) {
    if (!body || typeof body !== "string") return body || {};
    try {
      return JSON.parse(body);
    } catch {
      return {};
    }
  }
  function parseFormBody(input) {
    if (!input) return {};
    if (typeof input === "object") {
      const source = input.fields && typeof input.fields === "object" ? input.fields : input;
      const out2 = {};
      for (const key of Object.keys(source)) out2[key] = String(source[key] ?? "");
      return out2;
    }
    let raw = String(input);
    if (raw.startsWith('"')) {
      try {
        raw = JSON.parse(raw);
      } catch {
      }
    }
    const out = {};
    for (const part of raw.split("&")) {
      if (!part) continue;
      const eq = part.indexOf("=");
      const key = eq >= 0 ? part.slice(0, eq) : part;
      const value = eq >= 0 ? part.slice(eq + 1) : "";
      out[decodeURIComponent(key.replace(/\+/g, " "))] = decodeURIComponent(value.replace(/\+/g, " "));
    }
    return out;
  }
  function applyGridMutation(grid, path, query) {
    if (path.endsWith("/add-row")) {
      grid.addRow();
      return true;
    }
    if (path.endsWith("/remove-row")) {
      grid.removeRow();
      return true;
    }
    if (path.endsWith("/change-cell")) {
      grid.changeCell(Number(query.idx) || 0);
      return true;
    }
    if (path.endsWith("/reorder-rows")) {
      grid.reorderRows(Number(query.idx) || 0);
      return true;
    }
    if (path.endsWith("/reorder-cols")) {
      grid.reorderColumns(Number(query.idx) || 0);
      return true;
    }
    if (path.endsWith("/touch")) {
      grid.touch();
      return true;
    }
    return false;
  }
  function renderWebFormHTML(state) {
    const view = state.view();
    const summary = view.sections.map(
      (section) => `<li><strong>${section.name}</strong>: ${section.complete}/${section.total} complete, ${section.errors} errors</li>`
    ).join("");
    const history = view.history.map(
      (entry) => `<li><strong>v${entry.version}</strong> ${entry.field} = ${entry.value}</li>`
    ).join("");
    const groups = view.fieldGroups.map((group) => {
      const fields = group.fields.map((field) => {
        let input = "";
        if (field.type === "textarea") {
          input = `<textarea name="${field.name}">${field.value}</textarea>`;
        } else if (field.type === "select") {
          const options = (field.options || []).map(
            (option) => `<option value="${option}"${option === field.value ? " selected" : ""}>${option}</option>`
          ).join("");
          input = `<select name="${field.name}">${options}</select>`;
        } else {
          input = `<input name="${field.name}" type="${field.type}" value="${field.value}">`;
        }
        return `<div class="field"><label>${field.label}${field.required ? " *" : ""}</label>${input}<div class="${field.error ? "state error" : "state"}">${field.error || (field.touched ? "updated" : "stable")}</div></div>`;
      }).join("");
      return `<fieldset><legend>${group.name}</legend>${fields}</fieldset>`;
    }).join("");
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>WebForm benchmark</title>
  <style>
body{font-family:sans-serif;margin:0;background:#f6f7fb;color:#172033}.header{background:#19324d;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:1.25rem}.container{max-width:1180px;margin:1rem auto;padding:0 1rem 2rem}.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:.75rem;margin-bottom:1rem}.card{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:.8rem}.card .value{font-size:1.25rem;font-weight:700;color:#19324d}.layout{display:grid;grid-template-columns:1fr 320px;gap:1rem;align-items:start}form,.side{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:1rem}fieldset{border:1px solid #e1e7f0;border-radius:6px;margin:0 0 1rem;padding:.75rem}legend{font-weight:700;color:#19324d;padding:0 .4rem}.field{display:grid;grid-template-columns:170px 1fr 120px;gap:.6rem;align-items:center;padding:.35rem 0;border-bottom:1px solid #eef2f7}.field:last-child{border-bottom:0}label{font-weight:600;color:#334155;font-size:.86rem}input,select,textarea{width:100%;border:1px solid #cbd5e1;border-radius:4px;padding:.45rem .55rem;font:inherit}textarea{min-height:54px;resize:vertical}.state{font-size:.78rem;color:#64748b}.error{color:#c2410c;font-weight:700}.actions{display:flex;gap:.6rem;align-items:center;margin-top:.75rem}button{background:#19324d;color:#fff;border:0;border-radius:4px;padding:.55rem .9rem;font-weight:700;cursor:pointer}.history{margin:0;padding:0;list-style:none}.history li{padding:.45rem 0;border-bottom:1px solid #eef2f7;font-size:.84rem}.pill{display:inline-block;border-radius:999px;background:#e0f2fe;color:#075985;padding:.1rem .45rem;font-size:.75rem}@media(max-width:820px){.summary,.layout{grid-template-columns:1fr}.field{grid-template-columns:1fr}}
  </style>
</head>
<body>
  <div class="header"><h1>Account WebForm</h1><div>Version ${view.version}</div></div>
  <div class="container">
    <div class="summary">
      <div class="card"><div class="value">${view.completionPercent}%</div><div>Completion</div></div>
      <div class="card"><div class="value">${view.submissions}</div><div>Submissions</div></div>
      <div class="card"><div class="value">${view.errors}</div><div>Validation errors</div></div>
      <div class="card"><div class="value">${view.status}</div><div>Status</div></div>
    </div>
    <div class="layout">
      <form method="post" action="/html/webform">
        <input type="hidden" name="fieldIndex" value="${view.nextFieldIndex}">
        <input type="hidden" name="value" value="form-value-${view.version + 1}">
        ${groups}
        <div class="actions"><button type="submit">Submit update</button><span class="pill">single endpoint POST /html/webform</span></div>
      </form>
      <aside class="side">
        <h2>Section Health</h2>
        <ul class="history">${summary}</ul>
        <h2>Recent Changes</h2>
        <ul class="history">${history}</ul>
      </aside>
    </div>
  </div>
</body>
</html>`;
  }
  var USERS2 = [];
  for (let i = 0; i < 100; i++) {
    USERS2.push({
      id: i + 1,
      name: "User " + (i + 1),
      email: "user" + (i + 1) + "@example.com",
      role: ["admin", "editor", "viewer"][i % 3],
      active: i % 5 !== 0
    });
  }
  function Ping() {
    return Json({ pong: true });
  }
  function Users() {
    const req = useRequest();
    let result = USERS2;
    if (req.query.active === "true") result = result.filter((u) => u.active);
    if (req.query.active === "false") result = result.filter((u) => !u.active);
    if (req.query.role) result = result.filter((u) => u.role === req.query.role);
    return Json({ users: result, total: result.length });
  }
  function UserDetail() {
    const req = useRequest();
    const id = Number(req.params.id);
    const user = USERS2.find((u) => u.id === id);
    if (user) return Json(user);
    return Json({ error: "Not found" });
  }
  function Echo() {
    const req = useRequest();
    return Json({ echo: parseJsonBody(req.body), timestamp: Date.now() });
  }
  function CreateOrder() {
    const req = useRequest();
    const [totalOrders, setTotalOrders] = useState(0);
    const nextTotalOrders = totalOrders + 1;
    setTotalOrders(nextTotalOrders);
    return Json({
      orderId: 1e3 + nextTotalOrders,
      status: "pending",
      totalOrders: nextTotalOrders,
      received: parseJsonBody(req.body),
      timestamp: Date.now()
    });
  }
  function UpdateProduct() {
    const req = useRequest();
    const [updates, setUpdates] = useState(0);
    const nextUpdates = updates + 1;
    setUpdates(nextUpdates);
    return Json({
      updated: true,
      updates: nextUpdates,
      received: parseJsonBody(req.body),
      timestamp: Date.now()
    });
  }
  function useComplexMemoryState() {
    const [state] = useState(() => new ComplexMemoryState("reactor-libreactor-sm"));
    return state;
  }
  function StateSummary() {
    const req = useRequest();
    const state = useComplexMemoryState();
    return Json(state.summary(String(req.query.region || "NA")));
  }
  function StateTransfer() {
    const req = useRequest();
    const state = useComplexMemoryState();
    return Json(state.transfer(parseJsonBody(req.body)));
  }
  function StateRebalance() {
    const req = useRequest();
    const state = useComplexMemoryState();
    const body = parseJsonBody(req.body);
    return Json(state.rebalance(String(body.region || "EU")));
  }
  function Workflow() {
    const req = useRequest();
    const state = useComplexMemoryState();
    return Json(state.workflow(parseJsonBody(req.body)));
  }
  function Compute() {
    const req = useRequest();
    const n = Number(req.query.n) || 100;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += i;
    return Json({ n, sum, timestamp: Date.now() });
  }
  function StressCpu() {
    const req = useRequest();
    const n = Number(req.query.n) || 5e4;
    let a = 0;
    let b = 1;
    let checksum = 0;
    for (let i = 0; i < n; i++) {
      const next = (a + b + i) % 1000000007;
      a = b;
      b = next;
      checksum = (checksum + ((next ^ i) >>> 0)) % 1000000007;
    }
    return Json({ n, checksum });
  }
  function StressMemory() {
    const req = useRequest();
    const count = Math.min(Number(req.query.count) || 4096, 32768);
    const width = Math.min(Number(req.query.width) || 32, 128);
    const rows = [];
    let checksum = 0;
    for (let i = 0; i < count; i++) {
      const value = `${i}:${i * 2654435761 >>> 0}`.padEnd(width, "x");
      rows.push(value);
      checksum += value.length;
    }
    rows.reverse();
    return Json({ count, width, checksum, first: rows[0], last: rows[rows.length - 1] });
  }
  function StressBody() {
    const req = useRequest();
    const body = typeof req.body === "string" ? req.body : "";
    let checksum = 0;
    for (let i = 0; i < body.length; i++) {
      checksum = checksum + body.charCodeAt(i) * (i + 1) >>> 0;
    }
    return Json({ bytesIn: body.length, checksum });
  }
  function StressBodyAmplify() {
    const req = useRequest();
    const body = typeof req.body === "string" ? req.body : "";
    const repeat = Math.min(Number(req.query.repeat) || 4, 16);
    let out = "";
    for (let i = 0; i < repeat; i++) out += body;
    return Json({ bytesIn: body.length, bytesOut: out.length, data: out });
  }
  async function StressFileIo() {
    const req = useRequest();
    const body = typeof req.body === "string" ? req.body : "";
    const repeat = Math.min(Number(req.query.repeat) || 2, 8);
    const root = Path.combine("/tmp", `reactor-sm-file-io-${Date.now()}-${MathEx.clamp(Math.floor(Math.random() * 1e6), 0, 999999)}`);
    const file = Path.combine(root, "payload.txt");
    try {
      await Directory.createDirectory(root);
      let bytes = 0;
      for (let i = 0; i < repeat; i++) {
        await File.writeAllText(file, body);
        bytes += (await File.readAllText(file)).length;
      }
      return Json({ repeat, bytes });
    } finally {
      await File.delete(file).catch(() => {
      });
      await Directory.delete(root, true).catch(() => {
      });
    }
  }
  async function StressNetworkIo() {
    const req = useRequest();
    const fetchBase = String(req.query.fetchBase || "");
    const repeat = Math.min(Number(req.query.repeat) || 2, 8);
    check(!!fetchBase, "StressNetworkIo.fetchBase");
    let bytes = 0;
    for (let i = 0; i < repeat; i++) {
      bytes += (await IO.fetch(`${fetchBase}/stress-network-io?i=${i}`)).length;
    }
    return Json({ repeat, bytes });
  }
  function check(condition, name, detail) {
    if (!condition) {
      throw new Error(`${name} failed${detail === void 0 ? "" : `: ${String(detail)}`}`);
    }
  }
  async function StdlibContract() {
    const req = useRequest();
    const fetchBase = String(req.query.fetchBase || "");
    const root = Path.combine("/tmp", `reactor-sm-bcl-${Date.now()}-${MathEx.clamp(Math.floor(Math.random() * 1e5), 0, 99999)}`);
    const file = Path.combine(root, "note.txt");
    const copy = Path.combine(root, "copy.txt");
    const moved = Path.combine(root, "moved.txt");
    const bytesFile = Path.combine(root, "bytes.bin");
    const sections = [];
    try {
      check(Convert.toInt32(3.7) === 3, "Convert.toInt32");
      check(Convert.toUInt32(-1) === 4294967295, "Convert.toUInt32");
      check(Convert.toHex(255) === "FF", "Convert.toHex");
      check(Convert.fromHex("FF") === 255, "Convert.fromHex");
      check(Convert.changeType("42", "int32") === 42, "Convert.changeType");
      check(Convert.toInt64("42.9") === 42, "Convert.toInt64");
      check(Convert.toDouble("3.5") === 3.5, "Convert.toDouble");
      check(Convert.toBoolean(1) === true, "Convert.toBoolean");
      check(Convert.fromBase64(Convert.toBase64("BCL")) === "BCL", "Convert base64");
      sections.push("Convert");
      const dict = new Dictionary();
      dict.add("a", 1);
      dict.addOrSet("b", 2);
      check(dict.count === 2 && dict.getValueOrDefault("x", 9) === 9, "Dictionary");
      check(dict.tryGetValue("a").found && dict.containsValue(2), "Dictionary lookup");
      check(dict.filter((_k, v) => v > 1).count === 1, "Dictionary filter");
      const list = new List([1, 2, 2, 3]);
      list.addRange([4, 5]);
      check(list.distinct().count === 5 && list.find((x) => x === 4) === 4, "List");
      check(list.any((x) => x > 4) && list.all((x) => x > 0), "List any/all");
      check(list.findAll((x) => x === 2).count === 2, "List findAll");
      check(list.map((x) => x * 2).get(0) === 2, "List map");
      const queue = new Queue();
      queue.enqueue(1);
      queue.enqueue(2);
      check(queue.dequeue() === 1 && queue.peek() === 2 && queue.contains(2), "Queue");
      const stack = new Stack();
      stack.push(1);
      stack.push(2);
      check(stack.pop() === 2 && stack.peek() === 1 && stack.contains(1), "Stack");
      sections.push("Collections");
      check(MathEx.sum([1, 2, 3]) === 6, "MathEx.sum");
      check(MathEx.average([2, 4, 6]) === 4, "MathEx.average");
      check(MathEx.percentile([1, 2, 3, 4, 5], 50) === 3, "MathEx.percentile");
      check(MathEx.groupBy(["a", "b", "a"], (x) => x).get("a")?.length === 2, "MathEx.groupBy");
      check(MathEx.lerp(0, 10, 0.25) === 2.5, "MathEx.lerp");
      check(MathEx.remap(5, 0, 10, 0, 100) === 50, "MathEx.remap");
      check(MathEx.median([3, 1, 2]) === 2, "MathEx.median");
      check(MathEx.distinctBy([{ id: 1 }, { id: 1 }, { id: 2 }], (x) => x.id).length === 2, "MathEx.distinctBy");
      check(MathEx.zip([1, 2], [3, 4], (a, b) => a + b).join(",") === "4,6", "MathEx.zip");
      sections.push("MathEx");
      check(Guid.isValid(Guid.newGuid()), "Guid.newGuid");
      check(Guid.parse("{AABBCCDD-1122-3344-5566-778899001122}") === "aabbccdd-1122-3344-5566-778899001122", "Guid.parse");
      check(!Guid.isValid("not-a-guid"), "Guid.isValid false");
      check(TimeSpan.fromHours(2).add(TimeSpan.fromMinutes(30)).totalMinutes === 150, "TimeSpan");
      check(TimeSpan.fromMinutes(3).subtract(TimeSpan.fromSeconds(30)).totalSeconds === 150, "TimeSpan subtract");
      check(TimeSpan.fromSeconds(-3).duration.totalSeconds === 3, "TimeSpan duration");
      check(TimeSpan.fromSeconds(90).minutes === 1 && TimeSpan.fromSeconds(90).seconds === 30, "TimeSpan parts");
      check(DateTime.create(2025, 3, 5).toString("yyyy-MM-dd") === "2025-03-05", "DateTime");
      check(DateTime.parse("2025-03-05T00:00:00.000Z").equals(DateTime.create(2025, 3, 5)), "DateTime.parse");
      check(DateTime.create(2025, 3, 6).compareTo(DateTime.create(2025, 3, 5)) > 0, "DateTime.compareTo");
      check(DateTime.create(2025, 3, 6).subtract(DateTime.create(2025, 3, 5)).totalDays === 1, "DateTime subtract");
      check(DateTime.create(2025, 1, 2).dayOfYear === 2, "DateTime.dayOfYear");
      const sb = new StringBuilder("a");
      sb.append("b").appendFormat("{0}", "c").replace("abc", "ok");
      sb.insert(2, "!").remove(2, 1);
      check(sb.toString() === "ok", "StringBuilder");
      sb.clear();
      check(sb.length === 0 && sb.appendLine("x").toString().includes("x"), "StringBuilder clear/appendLine");
      sections.push("System");
      const writer = new BinaryWriter();
      writer.writeByte(255);
      writer.writeInt8(-1);
      writer.writeUInt16LE(513);
      writer.writeInt32LE(-7);
      writer.writeFloat64LE(12.5);
      writer.writeString("ok");
      writer.writeBytes([7, 8]);
      const reader = new BinaryReader(writer.toUint8Array());
      check(reader.readByte() === 255, "BinaryReader byte");
      check(reader.readInt8() === -1, "BinaryReader int8");
      check(reader.readUInt16LE() === 513, "BinaryReader UInt16");
      check(reader.readInt32LE() === -7, "BinaryReader Int32");
      check(reader.readFloat64LE() === 12.5, "BinaryReader float64");
      check(reader.readString() === "ok", "BinaryReader string");
      check(reader.readBytes(2).join(",") === "7,8", "BinaryReader bytes");
      check(reader.remaining === 0, "BinaryReader remaining");
      sections.push("Binary");
      await Directory.createDirectory(root);
      check(await Directory.exists(root), "Directory.exists");
      await File.writeAllText(file, "hello");
      check(await File.exists(file), "File.exists");
      check(await File.readAllText(file) === "hello", "File.readAllText");
      await File.writeAllBytes(bytesFile, new Uint8Array([0, 1, 2, 253, 254, 255]));
      check(Array.from(await File.readAllBytes(bytesFile)).join(",") === "0,1,2,253,254,255", "File bytes");
      const info = await File.getInfo(file);
      check(info.exists && info.isFile && info.size === 5, "File.getInfo");
      await File.copy(file, copy);
      check(await File.readAllText(copy) === "hello", "File.copy");
      await File.move(copy, moved);
      check(await File.exists(moved), "File.move");
      const names = (await Directory.getFiles(root)).sort();
      check(names.join(",") === "bytes.bin,moved.txt,note.txt", "Directory.getFiles", names.join(","));
      check((await Directory.getDirectories(root)).sort().join(",") === names.join(","), "Directory.getDirectories");
      const dirInfo = await Directory.getInfo(root);
      check(dirInfo.exists && dirInfo.isDirectory, "Directory.getInfo");
      const missingInfo = await File.getInfo(Path.combine(root, "missing.txt"));
      check(!missingInfo.exists && !missingInfo.isFile, "File.getInfo missing");
      check(await Path.getFullPath(root) === root, "Path.getFullPath");
      check(Path.getFileName(file) === "note.txt", "Path.getFileName");
      check(Path.getDirectoryName(file) === root, "Path.getDirectoryName");
      check(Path.getExtension(file) === ".txt", "Path.getExtension");
      check(Path.changeExtension(file, "json").endsWith("/note.json"), "Path.changeExtension");
      sections.push("IO");
      if (fetchBase) {
        const getJson = JSON.parse(await IO.fetch(`${fetchBase}/bcl-get?x=1`));
        check(getJson.method === "GET" && getJson.url === "/bcl-get?x=1", "IO.fetch GET");
        const getStringJson = JSON.parse(await HttpClient.getString(`${fetchBase}/bcl-string`));
        check(getStringJson.method === "GET" && getStringJson.url === "/bcl-string", "HttpClient.getString");
        const postJson = JSON.parse(await HttpClient.postJson(`${fetchBase}/bcl-post`, { ok: true, n: 7 }));
        check(postJson.method === "POST" && postJson.body === '{"ok":true,"n":7}', "HttpClient.postJson");
        sections.push("HttpClient");
      }
      check((await Environment.getCurrentDirectory()).includes("spidermonkey-bench"), "Environment.getCurrentDirectory");
      check(await Environment.getEnvironmentVariableAsync("PATH") !== void 0, "Environment.getEnvironmentVariableAsync");
      check(await Environment.getProcessorCountAsync() > 0, "Environment.getProcessorCountAsync");
      check(await Process.getCurrentProcessId() > 0, "Process.getCurrentProcessId");
      check(Process.uptimeMilliseconds > 0, "Process.uptimeMilliseconds");
      sections.push("Environment");
      check(await Task.completed(42) === 42, "Task.completed");
      check((await Task.whenAll([Task.completed(1), Task.completed(2)])).join(",") === "1,2", "Task.whenAll");
      check(await Task.whenAny([Task.completed(9), Task.completed(10)]) === 9, "Task.whenAny");
      check(await Task.run(() => 11) === 11, "Task.run");
      check(await Task.fromPromise(Promise.resolve(12)) === 12, "Task.fromPromise");
      const tcs = new TaskCompletionSource();
      check(tcs.state === "pending", "TaskCompletionSource pending");
      tcs.setResult(13);
      check(tcs.state === "resolved" && tcs.result === 13 && await tcs.task === 13, "TaskCompletionSource resolved");
      const failedTcs = new TaskCompletionSource();
      failedTcs.setError("expected-error");
      const failedValue = await failedTcs.task.then(() => "ok", (error) => String(error));
      check(failedTcs.state === "rejected" && failedValue === "expected-error", "TaskCompletionSource rejected");
      const delayStart = Date.now();
      await Task.delay(2);
      check(Date.now() >= delayStart, "Task.delay");
      sections.push("Task");
      check(detectRuntime() === "spidermonkey", "detectRuntime");
      check(await hostAsync("delay", "0") === "ok", "hostAsync delay");
      let timeoutFired = false;
      setTimeout2(() => {
        timeoutFired = true;
      }, 0);
      await hostAsync("delay", "0");
      check(timeoutFired, "setTimeout callback");
      const cancelledTimer = setTimeout2(() => {
        timeoutFired = false;
      }, 0);
      clearTimeout2(cancelledTimer);
      await hostAsync("delay", "0");
      check(timeoutFired, "clearTimeout cancelled callback");
      sections.push("Runtime");
      let observed = 0;
      const subscription = new Observable((observer) => {
        observer.next(2);
        observer.next(3);
        observer.complete();
      }).map((v) => v * 10).filter((v) => v > 20).subscribe((v) => {
        observed += v;
      });
      subscription.unsubscribe();
      check(observed === 30, "Observable map/filter");
      const eventSeen = [];
      const handler = (msg) => eventSeen.push(msg.data);
      EventBus.on("contract.local", handler);
      __onMessage({ fromWorker: 0, topic: "contract.local", data: '{"ok":true}' });
      EventBus.off("contract.local", handler);
      check(eventSeen.length === 1 && eventSeen[0].ok === true, "EventBus local delivery");
      const fromEventSeen = [];
      const fromEventSub = Observable.fromEvent("contract.observable").subscribe((value) => fromEventSeen.push(value));
      __onMessage({ fromWorker: 0, topic: "contract.observable", data: '{"value":42}' });
      fromEventSub.unsubscribe();
      check(fromEventSeen.length === 1 && fromEventSeen[0].value === 42, "Observable.fromEvent");
      check(Worker.getId() === 0, "Worker.getId");
      sections.push("Events");
      check(await Crypto.sha256("hello") === "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824", "Crypto.sha256");
      check(await Crypto.sha512("hello") === "9b71d224bd62f3785d96d46ad3ea3d73319bfbc2890caadae2dff72519673ca72323c3d99ba5c11d7c7acc6e14b8c5da0c4663475c2e5c3adef46f73bcdec043", "Crypto.sha512");
      check(await Crypto.sha256(new Uint8Array([0, 1, 2, 255])) === "3d1f57c984978ef98a18378c8166c1cb8ede02c03eeb6aee7e2f121dfeee3e56", "Crypto.sha256 bytes");
      check(await Crypto.hmacSha256("key", "hello") === "9307b3b915efb5171ff14d8cb55fbcc798c6c0ef1456d66ded1a6aa723a58b7b", "Crypto.hmacSha256");
      check(await Crypto.hmacSha256(new Uint8Array([1, 2, 3]), new Uint8Array([0, 255])) === "f1d6fd955883a58bf49adf77fbf7753e0ee295daa2d070827233cd0a30e5377e", "Crypto.hmacSha256 bytes");
      check((await Crypto.randomBytesAsync(16)).length === 16, "Crypto.randomBytesAsync");
      check(Crypto.randomHex(4).length === 8, "Crypto.randomHex");
      check(Crypto.hashString("abc") === Crypto.hashString("abc"), "Crypto.hashString");
      sections.push("Crypto");
      return Json({ ok: true, runtime: "spidermonkey", sections });
    } catch (error) {
      return Json({ ok: false, error: String(error?.message || error), sections });
    } finally {
      await File.delete(file).catch(() => {
      });
      await File.delete(copy).catch(() => {
      });
      await File.delete(moved).catch(() => {
      });
      await File.delete(bytesFile).catch(() => {
      });
      await Directory.delete(root, true).catch(() => {
      });
    }
  }
  function Dashboard() {
    return /* @__PURE__ */ jsx("seq", null, new StaticWriter("<!DOCTYPE html><html><head><title>Dashboard</title></head><body>"), /* @__PURE__ */ jsx("h1", null, "Dashboard"), /* @__PURE__ */ jsx("div", { class: "metrics" }, /* @__PURE__ */ jsx("div", { class: "metric" }, /* @__PURE__ */ jsx("span", { class: "value" }, "1,234"), /* @__PURE__ */ jsx("span", { class: "label" }, "Users")), /* @__PURE__ */ jsx("div", { class: "metric" }, /* @__PURE__ */ jsx("span", { class: "value" }, "$56,789"), /* @__PURE__ */ jsx("span", { class: "label" }, "Revenue"))), /* @__PURE__ */ jsx("table", null, /* @__PURE__ */ jsx("thead", null, /* @__PURE__ */ jsx("tr", null, /* @__PURE__ */ jsx("th", null, "ID"), /* @__PURE__ */ jsx("th", null, "Name"), /* @__PURE__ */ jsx("th", null, "Status"))), /* @__PURE__ */ jsx("tbody", null, /* @__PURE__ */ jsx("tr", null, /* @__PURE__ */ jsx("td", null, "1"), /* @__PURE__ */ jsx("td", null, "Alice"), /* @__PURE__ */ jsx("td", null, "Active")), /* @__PURE__ */ jsx("tr", null, /* @__PURE__ */ jsx("td", null, "2"), /* @__PURE__ */ jsx("td", null, "Bob"), /* @__PURE__ */ jsx("td", null, "Inactive")))), new StaticWriter("</body></html>"));
  }
  function UserListPage() {
    const req = useRequest();
    const users = useMemo(() => {
      let result = USERS2;
      if (req.query.active === "true") result = result.filter((u) => u.active);
      if (req.query.active === "false") result = result.filter((u) => !u.active);
      if (req.query.role) result = result.filter((u) => u.role === req.query.role);
      if (req.query.limit) result = result.slice(0, Number(req.query.limit));
      return result;
    }, [req.query.active, req.query.role, req.query.limit]);
    return /* @__PURE__ */ jsx(HtmlPage, { title: "User List" }, /* @__PURE__ */ jsx("style", null, "body{font-family:sans-serif;margin:2rem}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:8px 12px;text-align:left}th{background:#f5f5f5;font-weight:600}tr:nth-child(even){background:#fafafa}"), /* @__PURE__ */ jsx("h1", null, "User List"), /* @__PURE__ */ jsx("p", null, "Total: ", users.length, " users"), /* @__PURE__ */ jsx("table", null, /* @__PURE__ */ jsx("thead", null, /* @__PURE__ */ jsx("tr", null, /* @__PURE__ */ jsx("th", null, "ID"), /* @__PURE__ */ jsx("th", null, "Name"), /* @__PURE__ */ jsx("th", null, "Email"), /* @__PURE__ */ jsx("th", null, "Role"), /* @__PURE__ */ jsx("th", null, "Active"))), new StaticWriter(users.map(
      (u) => `<tr><td>${u.id}</td><td>${u.name}</td><td>${u.email}</td><td>${u.role}</td><td>${u.active ? "Yes" : "No"}</td></tr>`
    ).join(""))));
  }
  function UserDetailPage() {
    const req = useRequest();
    const user = USERS2.find((u) => u.id === Number(req.params.id));
    if (!user) return /* @__PURE__ */ jsx(HtmlPage, { title: "Not Found" }, /* @__PURE__ */ jsx("h1", null, "Not Found"));
    return /* @__PURE__ */ jsx(HtmlPage, { title: `User ${user.id}` }, /* @__PURE__ */ jsx("h1", null, "User Detail"), /* @__PURE__ */ jsx("div", { class: "field" }, /* @__PURE__ */ jsx("span", { class: "label" }, "ID:"), " ", user.id), /* @__PURE__ */ jsx("div", { class: "field" }, /* @__PURE__ */ jsx("span", { class: "label" }, "Name:"), " ", user.name), /* @__PURE__ */ jsx("div", { class: "field" }, /* @__PURE__ */ jsx("span", { class: "label" }, "Email:"), " ", user.email), /* @__PURE__ */ jsx("div", { class: "field" }, /* @__PURE__ */ jsx("span", { class: "label" }, "Role:"), " ", user.role), /* @__PURE__ */ jsx("div", { class: "field" }, /* @__PURE__ */ jsx("span", { class: "label" }, "Active:"), " ", user.active ? "Yes" : "No"), /* @__PURE__ */ jsx("a", { href: "/html/users" }, "Back to list"), /* @__PURE__ */ jsx("style", null, "body{font-family:sans-serif;margin:2rem}.field{margin:.5rem 0}.label{font-weight:600;display:inline-block;width:80px}"));
  }
  function useGridState() {
    const [state] = useState(() => new GridState());
    return state;
  }
  function DataGridPage() {
    const req = useRequest();
    const grid = useGridState();
    const mutated = applyGridMutation(grid, String(req.path || ""), req.query || {});
    if (!mutated) grid.touch();
    return new StaticWriter(renderDataGridHTML(grid, Number(req.query?.highlight) || 0));
  }
  function useWebFormState() {
    const [state] = useState(() => new WebFormState("reactor-libreactor-sm"));
    return state;
  }
  function WebFormPage() {
    const req = useRequest();
    const form = useWebFormState();
    if (req.method === "POST") {
      form.submit(parseFormBody(req.body));
    }
    return new StaticWriter(renderWebFormHTML(form));
  }
  var CORE_MIXED_CSS = `
  .order-shell { display: grid; gap: .75rem; }
  .order-status { border: 1px solid #d8dee9; padding: .75rem; }
  .mapping-note { color: #0f766e; }
`;
  function createOrderState() {
    return {
      id: "ord_42",
      status: "waiting",
      received: 0,
      events: []
    };
  }
  function OrderApiContract({ order, mode }) {
    return /* @__PURE__ */ jsx("pre", { class: "demo-json" }, JSON.stringify({ ok: true, mode, order, serverFunction: "authorizePayment" }));
  }
  function OrderTabs({ tab }) {
    return /* @__PURE__ */ jsx("nav", null, /* @__PURE__ */ jsx("button", { "aria-current": tab === "summary" }, "summary"), /* @__PURE__ */ jsx("button", { "aria-current": tab === "events" }, "events"));
  }
  function OrderActions() {
    return /* @__PURE__ */ jsx("button", { "data-server-function": "authorizePayment" }, "authorize payment");
  }
  function OrderPanel({ tab, order }) {
    return tab === "events" ? /* @__PURE__ */ jsx("pre", null, JSON.stringify(order.events, null, 2)) : /* @__PURE__ */ jsx("section", null, /* @__PURE__ */ jsx("h3", null, order.id), /* @__PURE__ */ jsx("p", null, order.status));
  }
  function OrderMappingNote() {
    return /* @__PURE__ */ jsx("p", { class: "mapping-note" }, "provider class: sr_order-status");
  }
  function CoreMixedIsland() {
    const req = useRequest();
    const surface = req.query.orderSurface || "mixed";
    const tab = req.query.orderTab || "summary";
    const [density] = useClientState("orderDensity", "normal");
    const order = createOrderState();
    return /* @__PURE__ */ jsx(Partial, { path: "/orders/console" }, /* @__PURE__ */ jsx("div", { class: "order-shell sr_order-shell" }, /* @__PURE__ */ jsx("style", null, CORE_MIXED_CSS), /* @__PURE__ */ jsx(ScriptVar, { name: "orderBoot", value: { order, tab, surface, density, clientStateKey: "orderDensity", authorize: "authorizePayment" } }), /* @__PURE__ */ jsx("button", null, "API"), /* @__PURE__ */ jsx("button", null, "HTML"), /* @__PURE__ */ jsx("button", null, "Mixed"), /* @__PURE__ */ jsx("p", null, "client state density: ", density), (surface === "api" || surface === "mixed") && /* @__PURE__ */ jsx(OrderApiContract, { order: { ...order, density }, mode: String(surface) }), (surface === "html" || surface === "mixed") && /* @__PURE__ */ jsx("section", { class: "order-status sr_order-status" }, /* @__PURE__ */ jsx(OrderTabs, { tab: String(tab) }), /* @__PURE__ */ jsx(OrderActions, null), /* @__PURE__ */ jsx(OrderPanel, { tab: String(tab), order }), /* @__PURE__ */ jsx(OrderMappingNote, null))));
  }
  function CoreMixedPage() {
    return /* @__PURE__ */ jsx(HtmlPage, { title: "Order Console" }, /* @__PURE__ */ jsx(CoreMixedIsland, null));
  }
  function AuthorizePayment() {
    const req = useRequest();
    const body = parseJsonBody(req.body);
    const amount = Number(body.amount || 0);
    const order = createOrderState();
    order.status = "authorized";
    order.received = amount;
    order.events = [`authorized ${amount}`];
    return Json({ ok: true, order });
  }
  registerRoute("/api/ping", Ping);
  registerRoute("/api/users", Users);
  registerRoute("/api/users/:id", UserDetail);
  registerRoute("/api/echo", Echo);
  registerRoute("/api/compute", Compute);
  registerRoute("/api/stress/cpu", StressCpu);
  registerRoute("/api/stress/memory", StressMemory);
  registerRoute("/api/stress/body", StressBody);
  registerRoute("/api/stress/body-amplify", StressBodyAmplify);
  registerRoute("/api/stress/file-io", StressFileIo);
  registerRoute("/api/stress/network-io", StressNetworkIo);
  registerRoute("/api/stdlib/contract", StdlibContract);
  registerRoute("/api/orders", CreateOrder);
  registerRoute("/api/products", UpdateProduct);
  registerRoute("/api/state/summary", StateSummary);
  registerRoute("/api/state/transfer", StateTransfer);
  registerRoute("/api/state/rebalance", StateRebalance);
  registerRoute("/api/workflow", Workflow);
  registerHtmlRoute("/html/users", UserListPage);
  registerHtmlRoute("/html/users/:id", UserDetailPage);
  registerHtmlRoute("/html/dashboard", Dashboard);
  registerHtmlRoute("/html/webform", WebFormPage);
  registerHtmlRoute("/html/datagrid", DataGridPage);
  registerHtmlRoute("/html/datagrid/touch", DataGridPage);
  registerHtmlRoute("/html/datagrid/add-row", DataGridPage);
  registerHtmlRoute("/html/datagrid/remove-row", DataGridPage);
  registerHtmlRoute("/html/datagrid/change-cell", DataGridPage);
  registerHtmlRoute("/html/datagrid/reorder-rows", DataGridPage);
  registerHtmlRoute("/html/datagrid/reorder-cols", DataGridPage);
  registerHtmlRoute("/core-mixed", CoreMixedPage);
  registerHtmlRoute("/orders/console", CoreMixedIsland);
  registerRoute("/__rc/authorizePayment", AuthorizePayment);
  globalThis.Ping = () => ZCB.dispatchComponent(Ping, false);
  globalThis.Users = () => ZCB.dispatchComponent(Users, false);
  globalThis.UserDetail = () => ZCB.dispatchComponent(UserDetail, false);
  globalThis.Echo = () => ZCB.dispatchComponent(Echo, false);
  globalThis.Compute = () => ZCB.dispatchComponent(Compute, false);
  globalThis.StressCpu = () => ZCB.dispatchComponent(StressCpu, false);
  globalThis.StressMemory = () => ZCB.dispatchComponent(StressMemory, false);
  globalThis.StressBody = () => ZCB.dispatchComponent(StressBody, false);
  globalThis.StressBodyAmplify = () => ZCB.dispatchComponent(StressBodyAmplify, false);
  globalThis.StressFileIo = () => ZCB.dispatchComponentAsync(StressFileIo, false);
  globalThis.StressNetworkIo = () => ZCB.dispatchComponentAsync(StressNetworkIo, false);
  globalThis.StdlibContract = () => ZCB.dispatchComponentAsync(StdlibContract, false);
  globalThis.CreateOrder = () => ZCB.dispatchComponent(CreateOrder, false);
  globalThis.UpdateProduct = () => ZCB.dispatchComponent(UpdateProduct, false);
  globalThis.StateSummary = () => ZCB.dispatchComponent(StateSummary, false);
  globalThis.StateTransfer = () => ZCB.dispatchComponent(StateTransfer, false);
  globalThis.StateRebalance = () => ZCB.dispatchComponent(StateRebalance, false);
  globalThis.Workflow = () => ZCB.dispatchComponent(Workflow, false);
  globalThis.UserListPage = () => ZCB.dispatchComponent(UserListPage, true);
  globalThis.UserDetailPage = () => ZCB.dispatchComponent(UserDetailPage, true);
  globalThis.Dashboard = () => ZCB.dispatchComponent(Dashboard, true);
  globalThis.WebFormPage = () => ZCB.dispatchComponent(WebFormPage, true);
  globalThis.DataGridPage = () => ZCB.dispatchComponent(DataGridPage, true);
  globalThis.CoreMixedPage = () => ZCB.dispatchComponent(CoreMixedPage, true);
  globalThis.CoreMixedIsland = () => ZCB.dispatchComponent(CoreMixedIsland, true);
  globalThis.AuthorizePayment = () => ZCB.dispatchComponent(AuthorizePayment, false);
  globalThis.__batchDispatch = ZCB.reactorBatchDispatch;
  console.log("SpiderMonkey TSX benchmark module loaded \u2014 ReactorCore + JSX components");
})();
