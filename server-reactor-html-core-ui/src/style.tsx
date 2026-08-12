/**
 * CoreUiStyle — renders a <style> tag containing all CSS for the core-ui package.
 *
 * Includes styling for both the original components (Button, Tabs, Accordion,
 * Form, TextInput, Select, Layout, Panel, Badge, TreeView, Wizard, DataGrid)
 * and the new display/navigation/feedback components.
 *
 * The CSS uses the `coreui-` prefix throughout. No client-side JavaScript is
 * emitted — interactivity comes from native HTML elements (<details>, <a>, etc.).
 */

import { type WriterNode } from 'server-reactor'
import type { CoreUiStyleProps } from './types.js'

const BASE_CSS = `
/* ── Core UI base — shared variables and reset ─────────────────────── */
.coreui-btn, .coreui-tab-list a, .coreui-accordion summary, .coreui-form,
.coreui-field input, .coreui-field select, .coreui-grid table,
.coreui-pagination, .coreui-pagination-standalone, .coreui-card,
.coreui-alert, .coreui-chip, .coreui-avatar, .coreui-breadcrumbs,
.coreui-stepper, .coreui-progress, .coreui-spinner, .coreui-divider,
.coreui-tag, .coreui-statistic, .coreui-description-list, .coreui-timeline,
.coreui-empty, .coreui-typography, .coreui-image, .coreui-iconbtn {
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
}

/* ── Button ────────────────────────────────────────────────────────── */
.coreui-btn {
  display: inline-block;
  padding: 0.5rem 1rem;
  font-size: 0.875rem;
  font-weight: 500;
  line-height: 1.4;
  text-decoration: none;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.coreui-btn-primary { background: #2563eb; color: #fff; }
.coreui-btn-primary:hover { background: #1d4ed8; }
.coreui-btn-secondary { background: #e5e7eb; color: #111827; border-color: #d1d5db; }
.coreui-btn-secondary:hover { background: #d1d5db; }
.coreui-btn-ghost { background: transparent; color: #2563eb; }
.coreui-btn-ghost:hover { background: rgba(37, 99, 235, 0.08); }
.coreui-btn-sm { padding: 0.25rem 0.625rem; font-size: 0.75rem; }
.coreui-btn-md { padding: 0.5rem 1rem; font-size: 0.875rem; }
.coreui-btn-lg { padding: 0.75rem 1.25rem; font-size: 1rem; }

/* ── Tabs ──────────────────────────────────────────────────────────── */
.coreui-tabs { border-bottom: 1px solid #e5e7eb; }
.coreui-tab-list { display: flex; margin: 0; padding: 0; list-style: none; }
.coreui-tab-list li { margin-right: 0.25rem; }
.coreui-tab-list li a {
  display: block;
  padding: 0.5rem 1rem;
  color: #6b7280;
  text-decoration: none;
  border: 1px solid transparent;
  border-bottom: 2px solid transparent;
  border-radius: 6px 6px 0 0;
}
.coreui-tab-list li a:hover { color: #111827; background: rgba(0,0,0,0.03); }
.coreui-tab-list li.active a {
  color: #2563eb;
  border-bottom-color: #2563eb;
  background: #fff;
  border-color: #e5e7eb #e5e7eb #fff;
}

/* ── Accordion ─────────────────────────────────────────────────────── */
.coreui-accordion { border: 1px solid #e5e7eb; border-radius: 6px; overflow: hidden; }
.coreui-accordion details { border-bottom: 1px solid #e5e7eb; }
.coreui-accordion details:last-child { border-bottom: 0; }
.coreui-accordion summary {
  padding: 0.75rem 1rem;
  font-weight: 500;
  cursor: pointer;
  background: #f9fafb;
}
.coreui-accordion summary:hover { background: #f3f4f6; }
.coreui-accordion-content { padding: 1rem; }

/* ── Form / TextInput / Select ───────────────────────────────────────── */
.coreui-form { display: flex; flex-direction: column; gap: 1rem; }
.coreui-field { display: flex; flex-direction: column; gap: 0.375rem; }
.coreui-field label { font-size: 0.875rem; font-weight: 500; color: #374151; }
.coreui-field input, .coreui-field select {
  padding: 0.5rem 0.75rem;
  font-size: 0.875rem;
  border: 1px solid #d1d5db;
  border-radius: 6px;
  background: #fff;
}
.coreui-field input:focus, .coreui-field select:focus {
  outline: none;
  border-color: #2563eb;
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.15);
}

/* ── Layout / Panel ────────────────────────────────────────────────── */
.coreui-layout { display: flex; flex-direction: column; }
.coreui-panel {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  padding: 1rem;
}
.coreui-panel-title { margin: 0 0 0.5rem; font-size: 1rem; font-weight: 600; }

/* ── Badge ─────────────────────────────────────────────────────────── */
.coreui-badge {
  display: inline-block;
  padding: 0.125rem 0.5rem;
  font-size: 0.75rem;
  font-weight: 600;
  border-radius: 9999px;
  background: #e5e7eb;
  color: #111827;
}
.coreui-badge-success { background: #d1fae5; color: #065f46; }
.coreui-badge-warning { background: #fef3c7; color: #92400e; }
.coreui-badge-danger { background: #fee2e2; color: #991b1b; }

/* ── TreeView ───────────────────────────────────────────────────────── */
.coreui-treeview ul { list-style: none; padding-left: 1.25rem; margin: 0; }
.coreui-treeview > ul { padding-left: 0; }
.coreui-treeview li { margin: 0.125rem 0; }
.coreui-treeview a { color: #2563eb; text-decoration: none; }
.coreui-treeview a:hover { text-decoration: underline; }

/* ── Wizard ─────────────────────────────────────────────────────────── */
.coreui-wizard-steps {
  display: flex;
  list-style: none;
  margin: 0;
  padding: 0;
  counter-reset: wizard;
}
.coreui-wizard-steps li { flex: 1; position: relative; }
.coreui-wizard-steps li::before {
  content: "";
  position: absolute;
  top: 1rem;
  left: 50%;
  width: 100%;
  height: 2px;
  background: #e5e7eb;
  z-index: 0;
}
.coreui-wizard-steps li:first-child::before { left: 50%; width: 50%; }
.coreui-wizard-steps li:last-child::before { width: 50%; }
.coreui-wizard-steps li a {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-decoration: none;
  color: #6b7280;
  position: relative;
  z-index: 1;
}
.coreui-wizard-num {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #e5e7eb;
  color: #6b7280;
  font-weight: 600;
}
.coreui-wizard-label { margin-top: 0.5rem; font-size: 0.75rem; }
.coreui-wizard-steps li.active .coreui-wizard-num { border-color: #2563eb; color: #2563eb; }
.coreui-wizard-steps li.active .coreui-wizard-label { color: #2563eb; font-weight: 600; }
.coreui-wizard-steps li.done .coreui-wizard-num { background: #2563eb; border-color: #2563eb; color: #fff; }

/* ── DataGrid ───────────────────────────────────────────────────────── */
.coreui-grid { width: 100%; overflow-x: auto; }
.coreui-grid h2 { margin: 0 0 0.75rem; font-size: 1.125rem; }
.coreui-grid table { width: 100%; border-collapse: collapse; }
.coreui-grid th, .coreui-grid td { padding: 0.5rem 0.75rem; text-align: left; border-bottom: 1px solid #e5e7eb; }
.coreui-grid th { background: #f9fafb; font-weight: 600; font-size: 0.8125rem; }
.coreui-grid th a { color: #111827; text-decoration: none; }
.coreui-grid th a:hover { text-decoration: underline; }
.coreui-grid table.bordered { border: 1px solid #e5e7eb; }
.coreui-grid table.bordered th, .coreui-grid table.bordered td { border: 1px solid #e5e7eb; }
.coreui-grid tr.alt { background: #f9fafb; }
.coreui-pagination { display: flex; gap: 0.5rem; align-items: center; margin-top: 0.75rem; }
.coreui-pagination a, .coreui-pagination span { padding: 0.25rem 0.5rem; font-size: 0.875rem; }
.coreui-pagination a { color: #2563eb; text-decoration: none; border-radius: 4px; }
.coreui-pagination a:hover { background: rgba(37,99,235,0.08); }
.coreui-pagination span { color: #111827; font-weight: 600; }
.coreui-info { margin-top: 0.5rem; font-size: 0.75rem; color: #6b7280; }
`

const DISPLAY_CSS = `
/* ── Card ──────────────────────────────────────────────────────────── */
.coreui-card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.coreui-card-image { width: 100%; height: auto; display: block; object-fit: cover; }
.coreui-card-header { padding: 1rem; border-bottom: 1px solid #f3f4f6; }
.coreui-card-title { margin: 0; font-size: 1.125rem; font-weight: 600; color: #111827; }
.coreui-card-subtitle { margin: 0.25rem 0 0; font-size: 0.875rem; color: #6b7280; }
.coreui-card-body { padding: 1rem; flex: 1 1 auto; }
.coreui-card-actions {
  padding: 0.75rem 1rem;
  border-top: 1px solid #f3f4f6;
  display: flex;
  gap: 0.5rem;
  justify-content: flex-end;
}

/* ── Alert ─────────────────────────────────────────────────────────── */
.coreui-alert {
  padding: 0.75rem 1rem;
  border: 1px solid transparent;
  border-radius: 6px;
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  margin: 0.5rem 0;
}
.coreui-alert-info { background: #eff6ff; border-color: #bfdbfe; color: #1e40af; }
.coreui-alert-success { background: #ecfdf5; border-color: #a7f3d0; color: #065f46; }
.coreui-alert-warning { background: #fffbeb; border-color: #fde68a; color: #92400e; }
.coreui-alert-danger { background: #fef2f2; border-color: #fecaca; color: #991b1b; }
.coreui-alert-title { font-weight: 600; margin-bottom: 0.125rem; }
.coreui-alert-content { font-size: 0.875rem; }
.coreui-alert-dismissible {
  position: relative;
  padding-right: 2.5rem;
}
.coreui-alert-close {
  list-style: none;
  position: absolute;
  top: 0.5rem;
  right: 0.75rem;
  cursor: pointer;
  font-size: 1.25rem;
  line-height: 1;
  color: inherit;
  opacity: 0.6;
  user-select: none;
}
.coreui-alert-close::-webkit-details-marker { display: none; }
.coreui-alert-close:hover { opacity: 1; }
.coreui-alert-dismissible:not([open]) { display: none; }

/* ── Chip ───────────────────────────────────────────────────────────── */
.coreui-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.125rem 0.625rem;
  font-size: 0.75rem;
  font-weight: 500;
  line-height: 1.5;
  color: #374151;
  background: #f3f4f6;
  border: 1px solid #e5e7eb;
  border-radius: 9999px;
  text-decoration: none;
}
a.coreui-chip:hover { background: #e5e7eb; color: #111827; }

/* ── Avatar ─────────────────────────────────────────────────────────── */
.coreui-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  background: #e5e7eb;
  color: #374151;
  font-weight: 600;
  overflow: hidden;
  vertical-align: middle;
  flex-shrink: 0;
}
img.coreui-avatar { object-fit: cover; }
.coreui-avatar-sm { width: 1.5rem; height: 1.5rem; font-size: 0.625rem; }
.coreui-avatar-md { width: 2.5rem; height: 2.5rem; font-size: 0.875rem; }
.coreui-avatar-lg { width: 3.5rem; height: 3.5rem; font-size: 1.125rem; }
.coreui-avatar-xl { width: 5rem; height: 5rem; font-size: 1.5rem; }

/* ── Breadcrumbs ────────────────────────────────────────────────────── */
.coreui-breadcrumbs { font-size: 0.875rem; }
.coreui-breadcrumbs-list {
  display: flex;
  flex-wrap: wrap;
  list-style: none;
  margin: 0;
  padding: 0;
  gap: 0.25rem;
  align-items: center;
}
.coreui-breadcrumbs-list li { display: flex; align-items: center; }
.coreui-breadcrumbs-list li:not(:last-child)::after {
  content: "/";
  margin: 0 0.5rem;
  color: #9ca3af;
}
.coreui-breadcrumbs-list a { color: #2563eb; text-decoration: none; }
.coreui-breadcrumbs-list a:hover { text-decoration: underline; }
.coreui-breadcrumbs-active span { color: #6b7280; font-weight: 500; }

/* ── Pagination (standalone) ────────────────────────────────────────── */
.coreui-pagination-standalone { display: inline-block; }
.coreui-pagination-list {
  display: flex;
  list-style: none;
  margin: 0;
  padding: 0;
  gap: 0.25rem;
  align-items: center;
}
.coreui-pagination-list li a, .coreui-pagination-list li span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 2rem;
  height: 2rem;
  padding: 0 0.5rem;
  font-size: 0.875rem;
  border: 1px solid #e5e7eb;
  border-radius: 4px;
  color: #374151;
  text-decoration: none;
  background: #fff;
}
.coreui-pagination-list li a:hover { background: #f9fafb; border-color: #d1d5db; }
.coreui-pagination-current span {
  background: #2563eb;
  border-color: #2563eb;
  color: #fff;
  font-weight: 600;
}
.coreui-pagination-ellipsis span { border: 0; background: transparent; }

/* ── Stepper ───────────────────────────────────────────────────────── */
.coreui-stepper {
  display: flex;
  list-style: none;
  margin: 0;
  padding: 0;
  flex-wrap: wrap;
  gap: 0.5rem;
}
.coreui-stepper-item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  min-width: 6rem;
  position: relative;
}
.coreui-stepper-item:not(:last-child)::after {
  content: "";
  position: absolute;
  top: 1rem;
  left: 50%;
  right: -50%;
  height: 2px;
  background: #e5e7eb;
  z-index: 0;
}
.coreui-stepper-link {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-decoration: none;
  color: inherit;
  position: relative;
  z-index: 1;
}
.coreui-stepper-marker {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 2rem;
  height: 2rem;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #e5e7eb;
  color: #6b7280;
  font-weight: 600;
  font-size: 0.875rem;
}
.coreui-stepper-label { margin-top: 0.5rem; font-size: 0.75rem; color: #6b7280; }
.coreui-stepper-active .coreui-stepper-marker { border-color: #2563eb; color: #2563eb; }
.coreui-stepper-active .coreui-stepper-label { color: #2563eb; font-weight: 600; }
.coreui-stepper-done .coreui-stepper-marker { background: #2563eb; border-color: #2563eb; color: #fff; }
.coreui-stepper-done .coreui-stepper-label { color: #111827; }
.coreui-stepper-done:not(:last-child)::after { background: #2563eb; }

/* ── ProgressBar ────────────────────────────────────────────────────── */
.coreui-progress { display: flex; flex-direction: column; gap: 0.375rem; }
.coreui-progress-label {
  display: flex;
  justify-content: space-between;
  font-size: 0.75rem;
  color: #6b7280;
}
.coreui-progress-value { font-weight: 600; color: #111827; }
.coreui-progress-track {
  width: 100%;
  height: 0.5rem;
  background: #e5e7eb;
  border-radius: 9999px;
  overflow: hidden;
}
.coreui-progress-fill {
  height: 100%;
  background: #2563eb;
  border-radius: 9999px;
  transition: width 0.3s ease;
}
.coreui-progress-success .coreui-progress-fill { background: #10b981; }
.coreui-progress-warning .coreui-progress-fill { background: #f59e0b; }
.coreui-progress-danger .coreui-progress-fill { background: #ef4444; }
.coreui-progress-info .coreui-progress-fill { background: #3b82f6; }

/* ── Spinner ────────────────────────────────────────────────────────── */
.coreui-spinner {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  color: #6b7280;
  font-size: 0.875rem;
}
.coreui-spinner-icon {
  display: inline-block;
  border: 2px solid #e5e7eb;
  border-top-color: #2563eb;
  border-radius: 50%;
  animation: coreui-spin 0.7s linear infinite;
}
.coreui-spinner-sm .coreui-spinner-icon { width: 0.875rem; height: 0.875rem; border-width: 2px; }
.coreui-spinner-md .coreui-spinner-icon { width: 1.25rem; height: 1.25rem; border-width: 2px; }
.coreui-spinner-lg .coreui-spinner-icon { width: 1.75rem; height: 1.75rem; border-width: 3px; }
.coreui-spinner-xl .coreui-spinner-icon { width: 2.5rem; height: 2.5rem; border-width: 4px; }
@keyframes coreui-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .coreui-spinner-icon { animation-duration: 2s; }
}

/* ── Divider ───────────────────────────────────────────────────────── */
.coreui-divider-horizontal {
  border: 0;
  border-top: 1px solid #e5e7eb;
  margin: 1rem 0;
}
.coreui-divider-vertical {
  width: 1px;
  height: 100%;
  min-height: 1rem;
  border: 0;
  border-left: 1px solid #e5e7eb;
  margin: 0 0.75rem;
  display: inline-block;
}
.coreui-divider-labeled {
  display: flex;
  align-items: center;
  text-align: center;
  border: 0;
  color: #6b7280;
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.coreui-divider-labeled::before,
.coreui-divider-labeled::after {
  content: "";
  flex: 1;
  border-top: 1px solid #e5e7eb;
}
.coreui-divider-label { padding: 0 0.75rem; }

/* ── Tag ────────────────────────────────────────────────────────────── */
.coreui-tag {
  display: inline-flex;
  align-items: center;
  padding: 0.125rem 0.5rem;
  font-size: 0.75rem;
  font-weight: 500;
  border-radius: 4px;
  background: #f3f4f6;
  color: #374151;
}
.coreui-tag-success { background: #d1fae5; color: #065f46; }
.coreui-tag-warning { background: #fef3c7; color: #92400e; }
.coreui-tag-danger { background: #fee2e2; color: #991b1b; }
.coreui-tag-info { background: #dbeafe; color: #1e40af; }

/* ── Statistic ──────────────────────────────────────────────────────── */
.coreui-statistic {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}
.coreui-statistic-label {
  font-size: 0.75rem;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.coreui-statistic-value { display: flex; align-items: baseline; gap: 0.125rem; }
.coreui-statistic-number {
  font-size: 1.875rem;
  font-weight: 700;
  color: #111827;
  line-height: 1.2;
}
.coreui-statistic-prefix { font-size: 1rem; color: #6b7280; }
.coreui-statistic-suffix { font-size: 1rem; color: #6b7280; }

/* ── DescriptionList ────────────────────────────────────────────────── */
.coreui-description-list {
  display: grid;
  grid-template-columns: minmax(0, max-content) 1fr;
  gap: 0.5rem 1rem;
  margin: 0;
}
.coreui-description-term {
  font-size: 0.875rem;
  font-weight: 600;
  color: #374151;
}
.coreui-description-detail {
  font-size: 0.875rem;
  color: #6b7280;
  margin: 0;
}

/* ── Timeline ───────────────────────────────────────────────────────── */
.coreui-timeline {
  list-style: none;
  margin: 0;
  padding: 0;
  position: relative;
}
.coreui-timeline::before {
  content: "";
  position: absolute;
  left: 0.6875rem;
  top: 0.5rem;
  bottom: 0.5rem;
  width: 2px;
  background: #e5e7eb;
}
.coreui-timeline-item {
  position: relative;
  padding: 0.5rem 0 0.5rem 2rem;
}
.coreui-timeline-marker {
  position: absolute;
  left: 0;
  top: 0.625rem;
  width: 1.375rem;
  height: 1.375rem;
  border-radius: 50%;
  background: #fff;
  border: 2px solid #2563eb;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #2563eb;
}
.coreui-timeline-dot {
  width: 0.375rem;
  height: 0.375rem;
  border-radius: 50%;
  background: #2563eb;
}
.coreui-timeline-icon { width: 0.875rem; height: 0.875rem; }
.coreui-timeline-content { display: flex; flex-direction: column; gap: 0.125rem; }
.coreui-timeline-time {
  font-size: 0.75rem;
  color: #6b7280;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.coreui-timeline-title { font-size: 0.875rem; font-weight: 600; color: #111827; }
.coreui-timeline-body { font-size: 0.8125rem; color: #4b5563; }

/* ── Empty ──────────────────────────────────────────────────────────── */
.coreui-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 2rem 1rem;
  gap: 0.5rem;
}
.coreui-empty-icon svg { width: 3rem; height: 3rem; color: #d1d5db; }
.coreui-empty-title { font-size: 1rem; font-weight: 600; color: #111827; }
.coreui-empty-description { font-size: 0.875rem; color: #6b7280; max-width: 32rem; }
.coreui-empty-action { margin-top: 0.5rem; }

/* ── Typography ─────────────────────────────────────────────────────── */
.coreui-typography { margin: 0; }
.coreui-typography-h1 { font-size: 2rem; font-weight: 700; line-height: 1.25; color: #111827; }
.coreui-typography-h2 { font-size: 1.5rem; font-weight: 700; line-height: 1.3; color: #111827; }
.coreui-typography-h3 { font-size: 1.25rem; font-weight: 600; line-height: 1.4; color: #111827; }
.coreui-typography-h4 { font-size: 1.125rem; font-weight: 600; line-height: 1.4; color: #111827; }
.coreui-typography-h5 { font-size: 1rem; font-weight: 600; line-height: 1.5; color: #111827; }
.coreui-typography-h6 { font-size: 0.875rem; font-weight: 600; line-height: 1.5; color: #111827; }
.coreui-typography-body { font-size: 0.9375rem; line-height: 1.6; color: #111827; }
.coreui-typography-caption { font-size: 0.75rem; color: #6b7280; }
.coreui-typography-muted { font-size: 0.9375rem; color: #6b7280; }
.coreui-typography-align-left { text-align: left; }
.coreui-typography-align-center { text-align: center; }
.coreui-typography-align-right { text-align: right; }
.coreui-typography-align-justify { text-align: justify; }

/* ── Image ──────────────────────────────────────────────────────────── */
.coreui-image {
  max-width: 100%;
  height: auto;
  display: block;
}
.coreui-image-object { display: inline-block; max-width: 100%; }
.coreui-image-object .coreui-image { display: block; }
.coreui-image-figure { margin: 0; display: inline-block; max-width: 100%; }
.coreui-image-caption {
  margin-top: 0.5rem;
  font-size: 0.75rem;
  color: #6b7280;
  text-align: center;
  font-style: italic;
}

/* ── IconButton ─────────────────────────────────────────────────────── */
.coreui-iconbtn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  padding: 0;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #374151;
  cursor: pointer;
  text-decoration: none;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}
.coreui-iconbtn-svg { width: 1.25rem; height: 1.25rem; display: block; }
.coreui-iconbtn-label { font-size: 0.875rem; font-weight: 500; }
.coreui-iconbtn-sm { width: 1.75rem; height: 1.75rem; }
.coreui-iconbtn-sm .coreui-iconbtn-svg { width: 1rem; height: 1rem; }
.coreui-iconbtn-md { width: 2.25rem; height: 2.25rem; }
.coreui-iconbtn-lg { width: 2.75rem; height: 2.75rem; }
.coreui-iconbtn-lg .coreui-iconbtn-svg { width: 1.5rem; height: 1.5rem; }
.coreui-iconbtn-primary { background: #2563eb; color: #fff; }
.coreui-iconbtn-primary:hover { background: #1d4ed8; }
.coreui-iconbtn-secondary { background: #e5e7eb; color: #111827; border-color: #d1d5db; }
.coreui-iconbtn-secondary:hover { background: #d1d5db; }
.coreui-iconbtn-ghost { background: transparent; color: #6b7280; }
.coreui-iconbtn-ghost:hover { background: rgba(0,0,0,0.05); color: #111827; }
`

/**
 * Renders a <style> tag containing all core-ui CSS.
 * Pure HTML — no JavaScript is emitted.
 */
export function CoreUiStyle(props?: CoreUiStyleProps): WriterNode {
  const css = props?.displayOnly ? DISPLAY_CSS : `${BASE_CSS}\n${DISPLAY_CSS}`
  return <style id={props?.id} dangerouslySetInnerHTML={{ __html: css }} />
}
