/**
 * Shared CSS for server-reactor-html-stdui components.
 */

import { type WriterNode } from 'server-reactor'
import { useCSS, type CSSMapping } from 'server-reactor-stdlib'
import { CSSMappingProvider } from 'server-reactor-stdlib'
import type { StduiStyleProps } from './types.js'

// ── Shared CSS ────────────────────────────────────────────────────────

const _STDUI_CSS = `
/* stdui base styles */
.stdui-grid{font-family:inherit;margin:1rem 0;border:1px solid #aeb8c4;background:#fff;box-shadow:0 1px 2px rgba(15,23,42,.06);--stdui-grid-header-height:1.9rem;--stdui-grid-row-height:1.7rem}
.stdui-grid-title{margin:0;padding:.45rem .6rem;font-size:.86rem;font-weight:700;background:#eef4fb;border-bottom:1px solid #aeb8c4;color:#172033;line-height:1.2}
.stdui-grid-preset-table{border-color:#d7dde5;border-radius:4px;box-shadow:none}
.stdui-grid-preset-table .stdui-grid-title{background:#fff;border-bottom-color:#d7dde5}
.stdui-grid-preset-table .stdui-grid-th{background:#f8fafc;border-bottom-color:#cbd5e1;box-shadow:none}
.stdui-grid-preset-table .stdui-grid-col-letter,.stdui-grid-preset-table .stdui-grid-rownum{display:none}
.stdui-grid-preset-table .stdui-grid-toolbar,.stdui-grid-preset-table .stdui-grid-filters,.stdui-grid-preset-table .stdui-grid-pager{background:#fff}
.stdui-grid-toolbar{display:flex;align-items:center;justify-content:space-between;gap:.5rem;flex-wrap:wrap;margin:0;padding:.35rem .6rem;background:#f8fafc;border-bottom:1px solid #cbd5e1}
.stdui-grid-status{display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;font-size:.72rem;color:#475569}
.stdui-grid-status span{display:inline-flex;align-items:center;gap:.18rem;min-height:1.35rem;padding:.1rem .4rem;border:1px solid #d7dde5;background:#fff}
.stdui-grid-status b{color:#172033;font-weight:750}
.stdui-grid-tools{display:flex;align-items:center;gap:.25rem;flex-wrap:wrap}
.stdui-grid-size-options,.stdui-grid-density-options,.stdui-grid-column-options,.stdui-grid-order-options{display:inline-flex;align-items:center;gap:.15rem;padding-right:.25rem;margin-right:.25rem;border-right:1px solid #d7dde5}
.stdui-ribbon{display:inline-flex;align-items:center;gap:.15rem;padding:.1rem .25rem;border:1px solid #cbd5e1;background:#f8fafc}
.stdui-ribbon-item{min-height:1.35rem}
.stdui-ribbon-item-active{display:inline-flex;align-items:center;justify-content:center;padding:.15rem .35rem;border:1px solid #2563eb;background:#dbeafe;color:#172033;font-size:.7rem;font-weight:750}
.stdui-grid-tool-ribbon{border-right:1px solid #d7dde5;margin-right:.25rem}
.stdui-grid-column-options{max-width:100%;flex-wrap:wrap}
.stdui-grid-column-chip{max-width:12rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.stdui-grid-column-hidden{color:#64748b;text-decoration:line-through;background:#f8fafc}
.stdui-grid-order-options{max-width:100%;flex-wrap:wrap}
.stdui-grid-order-chip{display:inline-flex;align-items:center;gap:.12rem;min-height:1.45rem;padding:.08rem .12rem .08rem .35rem;border:1px solid #d7dde5;background:#fff;font-size:.7rem;color:#334155}
.stdui-grid-order-btn{min-width:1.35rem;padding:.08rem .2rem}
.stdui-grid-filters{display:flex;gap:.4rem;align-items:flex-end;flex-wrap:wrap;margin:0;padding:.55rem .65rem;background:#f6f8fb;border-bottom:1px solid #cbd5e1}
.stdui-grid-filter{display:flex;flex-direction:column;gap:.25rem}
.stdui-grid-quick-filter{min-width:min(22rem,100%)}
.stdui-grid-quick-filter input{min-width:min(20rem,100%)}
.stdui-grid-filter label{font-size:.68rem;color:#475569;font-weight:650;text-transform:uppercase;letter-spacing:.02em}
.stdui-grid-filter input{padding:.3rem .45rem;border:1px solid #aeb8c4;border-radius:2px;font-size:.78rem;background:#fff}
.stdui-grid-filter input:focus{border-color:#2563eb;outline:none;box-shadow:0 0 0 2px rgba(37,99,235,.12)}
.stdui-grid-scroll{width:100%;overflow:auto;border:0;border-radius:0;background:#fff}
.stdui-grid-table{width:100%;border-collapse:separate;border-spacing:0}
.stdui-grid-th{height:var(--stdui-grid-header-height);background:linear-gradient(#edf3fa,#dde7f2);padding:.38rem .5rem;text-align:left;font-size:.74rem;font-weight:700;color:#1f2937;border-right:1px solid #aeb8c4;border-bottom:1px solid #8fa0b3;white-space:nowrap;box-shadow:inset 0 1px 0 rgba(255,255,255,.82)}
.stdui-grid-th-actions{width:80px;text-align:center}
.stdui-grid-sort{display:flex;align-items:center;justify-content:space-between;gap:.35rem;width:100%;border:0;background:transparent;color:#1f2937;text-decoration:none;cursor:pointer;font:inherit;font-weight:700;padding:0;text-align:left}
.stdui-grid-sort:hover{color:#0f5cc0}
.stdui-grid-head-text{display:flex;align-items:center;gap:.4rem;min-width:0}
.stdui-grid-col-letter{display:inline-grid;place-items:center;min-width:1.25rem;height:1rem;border:1px solid #b8c2cc;background:#f8fafc;color:#475569;font-size:.62rem;font-weight:700;line-height:1}
.stdui-sort-icon{font-size:.7rem}
.stdui-grid-expander{text-align:center;width:34px;min-width:34px;max-width:34px;background:#f1f5f9;border-right:1px solid #c4ceda;border-bottom:1px solid #d7dde5}
.stdui-grid-expander-trigger{display:inline-grid;place-items:center;width:1.25rem;height:1.25rem;border:1px solid #aeb8c4;background:#fff;color:#172033;font-size:.82rem;font-weight:800;line-height:1;cursor:pointer}
.stdui-grid-expander-trigger:hover{background:#eaf3ff;border-color:#2563eb}
.stdui-grid-check{text-align:center;width:34px;background:#f1f5f9;border-right:1px solid #c4ceda;border-bottom:1px solid #d7dde5}
.stdui-grid-rownum{width:46px;min-width:46px;max-width:46px;text-align:right;color:#475569;background:#f1f5f9;font-variant-numeric:tabular-nums;font-weight:650}
.stdui-grid-th.stdui-grid-rownum{background:#dfe8f3;text-align:center;color:#334155}
.stdui-grid-row{transition:background .15s}
.stdui-grid-hover .stdui-grid-row:hover{background:#eaf3ff}
.stdui-grid-active-row{background:#fff7d6}
.stdui-grid-hover .stdui-grid-active-row:hover{background:#fff1b8}
.stdui-grid-striped .stdui-grid-row:nth-child(even){background:#fbfdff}
.stdui-grid-tr{transition:background .15s;cursor:default}
.stdui-grid-hover .stdui-grid-tr:hover{background:#eaf3ff}
.stdui-grid-striped .stdui-grid-tr:nth-child(even){background:#fbfdff}
.stdui-grid-tr-selected{background:#dbeafe!important}
.stdui-grid-hover .stdui-grid-tr-selected:hover{background:#bfdbfe}
.stdui-grid-td-selected{background:#dbeafe!important;box-shadow:inset 0 0 0 2px #0284c7}
.stdui-grid-mode-options{display:flex;gap:.25rem;align-items:center}
.stdui-btn-active{background:#174ea6;color:#fff;border-color:#174ea6}
.stdui-grid-td{height:var(--stdui-grid-row-height);padding:.3rem .5rem;font-size:.78rem;line-height:1.3;border-right:1px solid #d7dde5;border-bottom:1px solid #d7dde5;background:inherit}
.stdui-grid-expanded-row{background:#f8fafc}
.stdui-grid-expanded-cell{padding:.65rem .75rem;border-right:1px solid #d7dde5;border-bottom:1px solid #aeb8c4;background:#f8fafc;color:#172033}
.stdui-grid-expanded-cell pre{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:.75rem;line-height:1.45}
.stdui-grid-cell-trigger{cursor:pointer;user-select:none}
.stdui-grid-preset-excel.stdui-grid-mouse-cell-select .stdui-grid-cell-trigger{cursor:var(--stdui-grid-mouse-cursor,crosshair)}
.stdui-grid-preset-excel.stdui-grid-mouse-row-select .stdui-grid-check,.stdui-grid-preset-excel.stdui-grid-mouse-column-select .stdui-grid-column-select{cursor:var(--stdui-grid-mouse-cursor,cell)}
.stdui-grid-preset-table .stdui-grid-cell-trigger{cursor:pointer}
.stdui-grid-active-cell{position:relative;background:#fff1b8!important;box-shadow:inset 0 0 0 2px #2563eb}
.stdui-grid-active-cell .stdui-grid-cell-trigger{font-weight:750}
.stdui-grid-selected-column{background:#e0f2fe!important}
.stdui-grid-selected-cell{background:#dbeafe!important;box-shadow:inset 0 0 0 2px #0284c7}
.stdui-grid-merged-cell{background:#f8fbff;font-weight:650;vertical-align:middle}
.stdui-grid-merged-cell.stdui-grid-active-cell,.stdui-grid-merged-cell.stdui-grid-selected-cell{background:#dbeafe!important}
.stdui-grid-column-select{display:flex;align-items:center;justify-content:space-between;gap:.35rem;width:100%;border:0;background:transparent;color:inherit;font:inherit;font-weight:700;padding:0;text-align:left;cursor:pointer}
.stdui-grid-summary-row{background:#eef4fb;font-weight:750;color:#172033}
.stdui-grid-summary-cell{height:var(--stdui-grid-row-height);padding:.3rem .5rem;font-size:.78rem;line-height:1.3;border-right:1px solid #aeb8c4;border-top:1px solid #8fa0b3;border-bottom:1px solid #aeb8c4;background:#eef4fb;font-variant-numeric:tabular-nums}
.stdui-grid-summary-cell.stdui-grid-fixed-left,.stdui-grid-summary-cell.stdui-grid-fixed-right{background:#dfe8f3;z-index:4}
.stdui-grid-sticky-header tfoot .stdui-grid-summary-cell{position:sticky;bottom:0;z-index:4}
.stdui-grid-sticky-header tfoot .stdui-grid-summary-cell.stdui-grid-fixed-left,.stdui-grid-sticky-header tfoot .stdui-grid-summary-cell.stdui-grid-fixed-right{z-index:7}
.stdui-grid-density-compact .stdui-grid-th{padding:.32rem .45rem;font-size:.72rem}
.stdui-grid-density-compact .stdui-grid-td{padding:.28rem .45rem;font-size:.75rem}
.stdui-grid-density-compact .stdui-grid-summary-cell{padding:.28rem .45rem;font-size:.75rem}
.stdui-grid-density-comfortable .stdui-grid-th{padding:.55rem .65rem}
.stdui-grid-density-comfortable .stdui-grid-td{padding:.5rem .65rem}
.stdui-grid-density-comfortable .stdui-grid-summary-cell{padding:.5rem .65rem}
.stdui-grid-bordered .stdui-grid-th,.stdui-grid-bordered .stdui-grid-td{border-right:1px solid #cfd8e3}
.stdui-grid-bordered .stdui-grid-th:last-child,.stdui-grid-bordered .stdui-grid-td:last-child{border-right:0}
.stdui-grid-sticky-header .stdui-grid-th,.stdui-grid-sticky-header th.stdui-grid-check{position:sticky;top:0;z-index:4}
.stdui-grid-sticky-header th.stdui-grid-check.stdui-grid-fixed-left{z-index:6}
.stdui-grid-fixed-left,.stdui-grid-fixed-right{position:sticky;background:#fff;z-index:3}
.stdui-grid-striped .stdui-grid-row:nth-child(even) .stdui-grid-fixed-left,.stdui-grid-striped .stdui-grid-row:nth-child(even) .stdui-grid-fixed-right{background:#fbfdff}
.stdui-grid-hover .stdui-grid-row:hover .stdui-grid-fixed-left,.stdui-grid-hover .stdui-grid-row:hover .stdui-grid-fixed-right{background:#eaf3ff}
.stdui-grid-th.stdui-grid-fixed-left,.stdui-grid-th.stdui-grid-fixed-right{background:#dfe8f3;z-index:5}
.stdui-grid-fixed-left{box-shadow:2px 0 4px rgba(15,23,42,.12)}
.stdui-grid-fixed-right{box-shadow:-2px 0 4px rgba(15,23,42,.12)}
.stdui-grid-row-fixed-top>td,.stdui-grid-row-fixed-bottom>td{position:sticky;background:#fff;z-index:2}
.stdui-grid-row-fixed-top>td{box-shadow:0 1px 0 #e2e8f0}
.stdui-grid-row-fixed-bottom>td{box-shadow:0 -1px 0 #e2e8f0}
.stdui-grid-row-fixed-top>.stdui-grid-fixed-left,.stdui-grid-row-fixed-top>.stdui-grid-fixed-right,.stdui-grid-row-fixed-bottom>.stdui-grid-fixed-left,.stdui-grid-row-fixed-bottom>.stdui-grid-fixed-right{z-index:6}
.stdui-grid-sticky-header .stdui-grid-row-fixed-top>td{z-index:3}
.stdui-grid-nowrap{white-space:nowrap}
.stdui-grid-wrap{white-space:normal;overflow-wrap:anywhere}
.stdui-grid-empty{text-align:center;padding:2rem;color:#64748b;font-style:italic}
.stdui-align-center{text-align:center}
.stdui-align-right{text-align:right}
.stdui-grid-inline-edit{display:flex;gap:.25rem;align-items:center}
.stdui-grid-edit{padding:.25rem .4rem;border:1px solid #ddd;border-radius:3px;font-size:.8rem;min-width:60px}
.stdui-grid-edit:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 2px rgba(102,126,234,.2)}
.stdui-grid-td-actions{display:flex;gap:.25rem;justify-content:center}
.stdui-grid-add-form{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap;margin-top:1rem;padding:.75rem;background:#f0f2f5;border-radius:6px}
.stdui-grid-add-field{display:flex;flex-direction:column;gap:.2rem}
.stdui-grid-add-field label{font-size:.7rem;color:#666;font-weight:500}
.stdui-grid-add-field .stdui-input{padding:.3rem .5rem;font-size:.85rem}
.stdui-grid-pager{display:flex;justify-content:space-between;align-items:center;margin:0;padding:.45rem .65rem;background:#f8fafc;border-top:1px solid #cbd5e1}
.stdui-grid-info{font-size:.75rem;color:#475569}
.stdui-grid-pages{display:flex;gap:.25rem;align-items:center}
.stdui-grid-selection{display:flex;justify-content:flex-end;align-items:center;gap:.5rem;margin-top:.5rem;font-size:.8rem;color:#475569}
.stdui-btn{display:inline-flex;align-items:center;justify-content:center;padding:.4rem .75rem;border:1px solid #ddd;border-radius:4px;background:#fff;color:#333;font-size:.85rem;cursor:pointer;text-decoration:none;transition:all .15s;line-height:1.2}
.stdui-btn:hover{background:#f0f2f5}
.stdui-btn-primary{background:#667eea;color:#fff;border-color:#667eea}
.stdui-btn-primary:hover{background:#5a6fd6}
.stdui-btn-danger{background:#dc3545;color:#fff;border-color:#dc3545}
.stdui-btn-danger:hover{background:#c82333}
.stdui-btn-ghost{background:transparent;border-color:transparent;color:#667eea}
.stdui-btn-ghost:hover{background:#f0f2ff}
.stdui-btn[disabled],.stdui-btn[data-reactor-loading="true"],.stdui-btn-loading{opacity:.72;cursor:wait}
.stdui-btn[data-reactor-loading="true"]::before,.stdui-btn-loading::before{content:"";width:.8em;height:.8em;margin-right:.4em;border:2px solid currentColor;border-right-color:transparent;border-radius:999px;animation:stdui-spin .7s linear infinite}
@keyframes stdui-spin{to{transform:rotate(360deg)}}
.stdui-btn-active{background:#667eea;color:#fff;border-color:#667eea;pointer-events:none}
.stdui-btn-sm{padding:.25rem .5rem;font-size:.75rem}
.stdui-btn-xs{padding:.15rem .35rem;font-size:.7rem;border-radius:3px}
.stdui-btn-md{padding:.4rem .75rem;font-size:.85rem}
.stdui-btn-lg{padding:.6rem 1.25rem;font-size:1rem}
.stdui-layout{box-sizing:border-box;min-width:0}
.stdui-layout-block{display:block}
.stdui-layout-inline{display:inline-flex;align-items:center}
.stdui-layout-row{display:flex;flex-direction:row}
.stdui-layout-column{display:flex;flex-direction:column}
.stdui-layout-grid{display:grid}
.stdui-layout-wrap{flex-wrap:wrap}
.stdui-layout-align-start{align-items:flex-start}
.stdui-layout-align-center{align-items:center}
.stdui-layout-align-end{align-items:flex-end}
.stdui-layout-align-stretch{align-items:stretch}
.stdui-layout-justify-start{justify-content:flex-start}
.stdui-layout-justify-center{justify-content:center}
.stdui-layout-justify-end{justify-content:flex-end}
.stdui-layout-justify-between{justify-content:space-between}
.stdui-layout-scroll-x{overflow-x:auto}
.stdui-layout-scroll-y{overflow-y:auto}
.stdui-layout-scroll-both{overflow:auto}
.stdui-form{max-width:600px}
.stdui-field{margin-bottom:1rem}
.stdui-field-check{display:flex;align-items:center;gap:.5rem}
.stdui-label{display:block;margin-bottom:.3rem;font-size:.85rem;font-weight:500;color:#333}
.stdui-label-check{font-size:.85rem;color:#333;cursor:pointer}
.stdui-input{width:100%;padding:.45rem .65rem;border:1px solid #ddd;border-radius:4px;font-size:.85rem;transition:border-color .15s,box-shadow .15s;box-sizing:border-box}
.stdui-input:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 3px rgba(102,126,234,.15)}
.stdui-input-error{border-color:#dc3545}
.stdui-input-error:focus{box-shadow:0 0 0 3px rgba(220,53,69,.15)}
.stdui-error{display:block;margin-top:.25rem;font-size:.75rem;color:#dc3545}
.stdui-check{width:1rem;height:1rem;cursor:pointer}
.stdui-badge{display:inline-block;padding:.15rem .5rem;border-radius:10px;font-size:.7rem;font-weight:600;letter-spacing:.02em}
.stdui-badge-default{background:#e9ecef;color:#495057}
.stdui-badge-success{background:#d4edda;color:#155724}
.stdui-badge-warning{background:#fff3cd;color:#856404}
.stdui-badge-danger{background:#f8d7da;color:#721c24}
.stdui-badge-info{background:#d1ecf1;color:#0c5460}
.stdui-card{background:#fff;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden}
.stdui-card-title{padding:.75rem 1rem;font-size:1rem;font-weight:600;border-bottom:1px solid #eee;background:#fafbfc}
.stdui-card-body{padding:1rem}
/* NumericInput */
.stdui-numeric{display:flex;align-items:center;gap:0}
.stdui-numeric-btn{display:flex;align-items:center;justify-content:center;width:2rem;height:2rem;border:1px solid #ddd;background:#f8f9fa;color:#333;font-size:1rem;cursor:pointer;transition:background .15s}
.stdui-numeric-btn:hover{background:#e9ecef}
.stdui-numeric-btn:disabled{opacity:.4;cursor:not-allowed}
.stdui-numeric-dec{border-radius:4px 0 0 4px}
.stdui-numeric-inc{border-radius:0 4px 4px 0}
.stdui-numeric-input{width:4rem;text-align:center;border:1px solid #ddd;border-left:none;border-right:none;border-radius:0;padding:.4rem .25rem;font-size:.85rem;-moz-appearance:textfield}
.stdui-numeric-input::-webkit-inner-spin-button,.stdui-numeric-input::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}
/* Slider */
.stdui-slider{display:flex;align-items:center;gap:.75rem}
.stdui-slider-input{flex:1;height:6px;-webkit-appearance:none;appearance:none;background:#e0e0e0;border-radius:3px;outline:none;cursor:pointer}
.stdui-slider-input::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;background:#667eea;cursor:pointer;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.2)}
.stdui-slider-input::-moz-range-thumb{width:18px;height:18px;border-radius:50%;background:#667eea;cursor:pointer;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.2)}
.stdui-slider-value{font-size:.85rem;color:#333;min-width:2.5rem;text-align:right;font-variant-numeric:tabular-nums}
/* Toggle */
.stdui-field-toggle{display:flex;align-items:center;gap:.5rem}
.stdui-toggle{position:relative;display:inline-block;cursor:pointer}
.stdui-toggle-input{position:absolute;opacity:0;width:0;height:0}
.stdui-toggle-track{display:block;width:2.5rem;height:1.35rem;background:#ccc;border-radius:.7rem;transition:background .2s}
.stdui-toggle-thumb{position:absolute;top:.15rem;left:.15rem;width:1.05rem;height:1.05rem;background:#fff;border-radius:50%;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.15)}
.stdui-toggle-input:checked+.stdui-toggle-track{background:#667eea}
.stdui-toggle-input:checked+.stdui-toggle-track .stdui-toggle-thumb{transform:translateX(1.15rem)}
.stdui-toggle-input:disabled+.stdui-toggle-track{opacity:.5;cursor:not-allowed}
.stdui-label-toggle{font-size:.85rem;color:#333;cursor:pointer}
/* ColorInput */
.stdui-color{display:flex;align-items:center;gap:.5rem}
.stdui-color-input{width:2.5rem;height:2rem;padding:2px;border:1px solid #ddd;border-radius:4px;cursor:pointer;background:none}
.stdui-color-value{font-size:.8rem;color:#666;font-family:monospace}
/* RadioGroup */
.stdui-radio-group{display:flex;gap:1rem;flex-wrap:wrap;margin-top:.25rem}
.stdui-radio{display:flex;align-items:center;gap:.35rem;cursor:pointer}
.stdui-radio-input{width:1rem;height:1rem;cursor:pointer;accent-color:#667eea}
.stdui-radio-label{font-size:.85rem;color:#333}
/* Panel */
.stdui-panel{background:#fff;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden;margin-bottom:1rem}
.stdui-panel-header{display:flex;justify-content:space-between;align-items:center;padding:.6rem 1rem;background:#fafbfc;border-bottom:1px solid #eee}
.stdui-panel-title{font-size:.9rem;font-weight:600;color:#333}
.stdui-panel-toggle{color:#667eea;text-decoration:none;font-size:.9rem;cursor:pointer}
.stdui-panel-toggle:hover{color:#5a6fd6}
.stdui-panel-body{padding:1rem}
.stdui-panel-collapsed .stdui-panel-header{border-bottom:none}
/* Divider */
.stdui-divider{border:none;border-top:1px solid #e0e0e0;margin:1rem 0}
/* LabelGroup */
.stdui-label-group{display:flex;align-items:flex-start;gap:.75rem;margin-bottom:1rem}
.stdui-label-group-label{min-width:120px;font-size:.85rem;font-weight:500;color:#333;padding-top:.45rem;flex-shrink:0}
.stdui-label-group-field{flex:1;min-width:0}
/* InfoBox */
.stdui-infobox{display:flex;gap:.75rem;padding:.75rem 1rem;border-radius:6px;border:1px solid;font-size:.85rem;line-height:1.5}
.stdui-infobox-icon{font-size:1.1rem;flex-shrink:0;line-height:1.5}
.stdui-infobox-content{flex:1;min-width:0}
.stdui-infobox-info{background:#d1ecf1;border-color:#bee5eb;color:#0c5460}
.stdui-infobox-success{background:#d4edda;border-color:#c3e6cb;color:#155724}
.stdui-infobox-warning{background:#fff3cd;border-color:#ffeeba;color:#856404}
.stdui-infobox-danger{background:#f8d7da;border-color:#f5c6cb;color:#721c24}
/* Progress */
.stdui-progress{margin-bottom:1rem}
.stdui-progress-label{display:block;font-size:.8rem;color:#333;margin-bottom:.35rem}
.stdui-progress-bar{height:8px;background:#e0e0e0;border-radius:4px;overflow:hidden}
.stdui-progress-fill{height:100%;background:linear-gradient(90deg,#667eea,#764ba2);border-radius:4px;transition:width .3s}
.stdui-progress-percent{font-size:.75rem;color:#666;margin-top:.25rem}
/* Spinner */
.stdui-spinner{display:inline-block;border:3px solid #e0e0e0;border-top-color:#667eea;border-radius:50%;animation:stdui-spin .6s linear infinite}
.stdui-spinner-sm{width:1rem;height:1rem;border-width:2px}
.stdui-spinner-md{width:1.5rem;height:1.5rem}
.stdui-spinner-lg{width:2.5rem;height:2.5rem;border-width:4px}
@keyframes stdui-spin{to{transform:rotate(360deg)}}
/* CodeBlock */
.stdui-code{background:#1e1e2e;color:#cdd6f4;padding:1rem;border-radius:6px;font-size:.85rem;line-height:1.5;overflow:auto;max-width:100%;max-height:min(70vh,36rem);white-space:pre;tab-size:2;box-sizing:border-box;font-family:'Fira Code',Consolas,Monaco,monospace}
.stdui-code code{display:block;min-width:max-content}
.stdui-codeblock-title{display:block;margin:-1rem -1rem 1rem;padding:.55rem .85rem;border-bottom:1px solid #3b4158;background:#151525;color:#d9e2ff;font:12px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:normal}
.stdui-drawer-backdrop{position:fixed;inset:0;z-index:40;background:rgba(15,23,42,.28);display:flex;justify-content:flex-end}
.stdui-drawer{width:min(760px,100vw);height:100vh;background:#fff;border-left:1px solid #b8c3d2;box-shadow:-12px 0 28px rgba(15,23,42,.18);display:flex;flex-direction:column}
.stdui-drawer-header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-bottom:1px solid #d7dde7;background:#f8fafc}
.stdui-drawer-header h2{margin:0;font-size:18px}
.stdui-drawer-body{min-height:0;overflow:auto;padding:16px}
.stdui-page{display:grid;gap:18px}
.stdui-row{display:flex;align-items:center;flex-wrap:wrap;gap:var(--stdui-gap,12px)}
.stdui-statgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.stdui-stat{background:#f7f9fc;border:1px solid #dde4ee;border-radius:8px;padding:14px}
.stdui-stat span{display:block;color:#5c6a7d;font-size:13px}
.stdui-stat strong{display:block;margin-top:6px;font-size:24px;color:#142033}
.stdui-list{margin:0;padding-left:20px}
.stdui-list li+li{margin-top:6px}
/* TreeView */
.stdui-tree{font-family:inherit;font-size:.85rem}
.stdui-tree-node{}
.stdui-tree-row{display:flex;align-items:center;gap:.25rem;padding:.2rem 0;cursor:pointer}
.stdui-tree-row:hover{background:#f5f7ff;border-radius:3px}
.stdui-tree-toggle{width:1rem;text-align:center;color:#667eea;text-decoration:none;font-size:.75rem;flex-shrink:0}
.stdui-tree-leaf{color:#ccc}
.stdui-tree-icon{margin-right:.25rem}
.stdui-tree-label{color:#333;cursor:pointer;background:none;border:none;font-size:.85rem;padding:0;font-family:inherit}
.stdui-tree-label:hover{color:#667eea}
.stdui-tree-children{margin-left:0}
/* ContextMenu */
.stdui-menu{position:relative;display:inline-block}
.stdui-menu-trigger{display:inline-flex;align-items:center;gap:.35rem;padding:.4rem .75rem;border:1px solid #ddd;border-radius:4px;background:#fff;color:#333;font-size:.85rem;cursor:pointer;text-decoration:none;transition:all .15s}
.stdui-menu-trigger:hover{background:#f0f2f5}
.stdui-menu-dropdown{position:absolute;top:100%;left:0;margin-top:.25rem;background:#fff;border:1px solid #e0e0e0;border-radius:6px;box-shadow:0 4px 12px rgba(0,0,0,.1);min-width:160px;z-index:100;padding:.25rem 0}
.stdui-menu-item{display:flex;align-items:center;gap:.5rem;width:100%;padding:.45rem .75rem;border:none;background:none;color:#333;font-size:.85rem;cursor:pointer;text-align:left;transition:background .1s;font-family:inherit}
.stdui-menu-item:hover{background:#f0f2ff}
.stdui-menu-item-disabled{opacity:.5;cursor:not-allowed}
.stdui-menu-item-disabled:hover{background:none}
.stdui-menu-icon{width:1rem;text-align:center;font-size:.85rem}
.stdui-menu-divider{height:1px;background:#e0e0e0;margin:.25rem 0}
/* Mapped base components */
.stdui-box{box-sizing:border-box;min-width:0}
.stdui-container{box-sizing:border-box;width:100%;margin-inline:auto;padding-inline:1rem}
.stdui-container-sm{max-width:640px}
.stdui-container-md{max-width:768px}
.stdui-container-lg{max-width:1024px}
.stdui-container-xl{max-width:1280px}
.stdui-container-fluid{max-width:none}
.stdui-container-no-gutters{padding-inline:0}
.stdui-stack{display:flex;min-width:0}
.stdui-stack-column{flex-direction:column}
.stdui-stack-row{flex-direction:row}
.stdui-stack-wrap{flex-wrap:wrap}
.stdui-grid-layout{display:grid;min-width:0}
.stdui-paper{background:#fff;border-radius:6px;box-sizing:border-box}
.stdui-paper-outlined{border:1px solid #d7dde5}
.stdui-paper-plain{border:0}
.stdui-appbar{display:flex;align-items:center;min-height:3rem;padding:.45rem .8rem;background:#f8fafc;border-bottom:1px solid #d7dde5;box-sizing:border-box}
.stdui-appbar-sticky{position:sticky;top:0;z-index:20}
.stdui-toolbar{display:flex;align-items:center;gap:.5rem;min-height:2.5rem;width:100%;box-sizing:border-box}
.stdui-toolbar-dense{min-height:2rem}
.stdui-typography{margin:0;color:inherit}
.stdui-typography-h1{font-size:1.75rem;font-weight:750;line-height:1.2}
.stdui-typography-h2{font-size:1.35rem;font-weight:700;line-height:1.25}
.stdui-typography-h3{font-size:1.1rem;font-weight:700;line-height:1.3}
.stdui-typography-body{font-size:.92rem;line-height:1.5}
.stdui-typography-caption{font-size:.78rem;line-height:1.35}
.stdui-typography-muted{color:#64748b}
.stdui-avatar{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;border-radius:999px;background:#e7eef7;color:#172033;font-weight:750;overflow:hidden;vertical-align:middle}
.stdui-avatar-sm{width:1.5rem;height:1.5rem;font-size:.72rem}
.stdui-avatar-md{width:2rem;height:2rem;font-size:.86rem}
.stdui-avatar-lg{width:2.75rem;height:2.75rem;font-size:1rem}
img.stdui-avatar{object-fit:cover}
.stdui-avatar-group{display:inline-flex;align-items:center}
.stdui-avatar-group .stdui-avatar{margin-left:-.4rem;border:2px solid #fff}
.stdui-avatar-group .stdui-avatar:first-child{margin-left:0}
.stdui-avatar-overflow{background:#f1f5f9;color:#475569}
.stdui-chip{display:inline-flex;align-items:center;gap:.35rem;min-height:1.6rem;padding:0 .55rem;border-radius:999px;font-size:.78rem;line-height:1;border:1px solid transparent}
.stdui-chip-filled{background:#eef2f7;color:#243244}
.stdui-chip-outlined{background:transparent;border-color:#cbd5e1;color:#243244}
.stdui-chip-primary{background:#dbeafe;color:#174ea6}
.stdui-chip-success{background:#dcfce7;color:#166534}
.stdui-chip-warning{background:#fef3c7;color:#92400e}
.stdui-chip-danger{background:#fee2e2;color:#991b1b}
.stdui-chip-delete{display:inline-flex;align-items:center;justify-content:center;width:1rem;height:1rem;border:0;border-radius:999px;background:rgba(15,23,42,.12);cursor:pointer;font:inherit;line-height:1}
.stdui-list-root{margin:0;padding:0;list-style:none}
.stdui-list-dense .stdui-list-item{padding:.28rem .4rem}
.stdui-list-item{display:flex;align-items:flex-start;gap:.65rem;padding:.5rem .65rem;border-radius:6px;box-sizing:border-box}
.stdui-list-item-selected{background:#eef4fb}
.stdui-list-item-leading,.stdui-list-item-action{flex:0 0 auto}
.stdui-list-item-content{display:flex;flex:1;min-width:0;flex-direction:column;gap:.1rem}
.stdui-list-item-primary{font-weight:650;color:#172033}
.stdui-list-item-secondary{font-size:.8rem;color:#64748b}
.stdui-alert{padding:.7rem .8rem;border:1px solid;border-radius:6px}
.stdui-alert-title{display:block;margin-bottom:.2rem}
.stdui-alert-info{background:#d1ecf1;border-color:#bee5eb;color:#0c5460}
.stdui-alert-success{background:#d4edda;border-color:#c3e6cb;color:#155724}
.stdui-alert-warning{background:#fff3cd;border-color:#ffeeba;color:#856404}
.stdui-alert-danger{background:#f8d7da;border-color:#f5c6cb;color:#721c24}
.stdui-skeleton{display:inline-block;background:linear-gradient(90deg,#eef2f7,#e2e8f0,#eef2f7);background-size:200% 100%;min-height:1em}
.stdui-skeleton-text{border-radius:4px;width:100%}
.stdui-skeleton-rectangular{border-radius:6px}
.stdui-skeleton-circular{border-radius:999px}
.stdui-skeleton-animated{animation:stdui-skeleton-shimmer 1.2s ease-in-out infinite}
@keyframes stdui-skeleton-shimmer{0%{background-position:200% 0}100%{background-position:-200% 0}}
.stdui-linear-progress{display:flex;flex-direction:column;gap:.3rem}
.stdui-linear-progress-track{display:block;height:.45rem;background:#e2e8f0;border-radius:999px;overflow:hidden}
.stdui-linear-progress-bar{display:block;height:100%;background:#667eea;border-radius:999px}
.stdui-linear-progress-label{font-size:.78rem;color:#475569}
.stdui-breadcrumbs ol{display:flex;align-items:center;gap:.35rem;flex-wrap:wrap;margin:0;padding:0;list-style:none}
.stdui-breadcrumbs a{color:#174ea6;text-decoration:none}
.stdui-breadcrumbs-separator{color:#94a3b8}
.stdui-stepper{display:flex;gap:.75rem;margin:0;padding:0;list-style:none}
.stdui-stepper-vertical{flex-direction:column}
.stdui-step{display:flex;align-items:center;gap:.4rem;color:#64748b}
.stdui-step-active{color:#174ea6;font-weight:750}
.stdui-step-complete{color:#166534}
.stdui-step-index{display:inline-grid;place-items:center;width:1.4rem;height:1.4rem;border-radius:999px;border:1px solid currentColor;font-size:.75rem}
.stdui-step-label{font-size:.86rem}
.stdui-step-description{font-size:.76rem;color:#64748b}
.stdui-button-group{display:inline-flex;align-items:stretch}
.stdui-button-group-horizontal>.stdui-btn:not(:first-child){border-top-left-radius:0;border-bottom-left-radius:0;margin-left:-1px}
.stdui-button-group-horizontal>.stdui-btn:not(:last-child){border-top-right-radius:0;border-bottom-right-radius:0}
.stdui-button-group-vertical{flex-direction:column}
.stdui-button-group-vertical>.stdui-btn:not(:first-child){border-top-left-radius:0;border-top-right-radius:0;margin-top:-1px}
.stdui-button-group-vertical>.stdui-btn:not(:last-child){border-bottom-left-radius:0;border-bottom-right-radius:0}
.stdui-tooltip{display:inline}
.stdui-pagination{display:inline-flex;align-items:center;gap:.25rem;flex-wrap:wrap}
.stdui-pagination-item{display:inline-flex;align-items:center;justify-content:center;min-width:2rem;min-height:2rem;padding:.25rem .5rem;border:1px solid #cbd5e1;border-radius:4px;background:#fff;color:#172033;font:inherit;font-size:.82rem;line-height:1;cursor:pointer}
.stdui-pagination-item:hover:not([disabled]){background:#eef4fb;border-color:#94a3b8}
.stdui-pagination-current{background:#667eea;color:#fff;border-color:#667eea;font-weight:750}
.stdui-pagination-item[disabled]{opacity:.65;cursor:default}
.stdui-pagination-ellipsis{border-color:transparent;background:transparent;color:#64748b;cursor:default}
.stdui-rating{display:inline-flex;align-items:center;gap:.12rem}
.stdui-rating-item{display:inline-grid;place-items:center;width:1.8rem;height:1.8rem;border:0;background:transparent;color:#94a3b8;font:inherit;font-size:1.15rem;line-height:1;cursor:pointer;border-radius:4px}
.stdui-rating-item:hover:not([disabled]){background:#f1f5f9;color:#667eea}
.stdui-rating-item-active{color:#667eea}
.stdui-rating-item[disabled]{opacity:.6;cursor:default}
.stdui-switch{display:inline-flex;align-items:center;gap:.45rem;cursor:pointer}
.stdui-switch-input{position:absolute;opacity:0;width:0;height:0}
.stdui-switch-track{position:relative;display:inline-block;width:2.4rem;height:1.3rem;border-radius:999px;background:#cbd5e1;transition:background .18s}
.stdui-switch-thumb{position:absolute;top:.15rem;left:.15rem;width:1rem;height:1rem;border-radius:999px;background:#fff;box-shadow:0 1px 3px rgba(15,23,42,.22);transition:transform .18s}
.stdui-switch-input:checked+.stdui-switch-track{background:#667eea}
.stdui-switch-input:checked+.stdui-switch-track .stdui-switch-thumb{transform:translateX(1.1rem)}
.stdui-switch-input:disabled+.stdui-switch-track{opacity:.55;cursor:default}
.stdui-switch-label{font-size:.85rem;color:#172033}
/* Toast */
.stdui-toast-container{position:fixed;top:1rem;right:1rem;z-index:50;display:flex;flex-direction:column;gap:.5rem;max-width:22rem;pointer-events:none}
.stdui-toast{pointer-events:auto;display:flex;align-items:flex-start;gap:.6rem;padding:.7rem .9rem;border-radius:6px;border:1px solid;background:#fff;box-shadow:0 6px 16px rgba(15,23,42,.18);font-size:.85rem;line-height:1.4;color:#172033;animation:stdui-toast-in .15s ease-out}
@keyframes stdui-toast-in{from{opacity:0;transform:translateY(-4px)}to{opacity:1;transform:none}}
.stdui-toast-icon{display:inline-flex;align-items:center;justify-content:center;width:1.25rem;height:1.25rem;border-radius:999px;flex-shrink:0;font-size:.8rem;font-weight:700;color:#fff;background:#94a3b8}
.stdui-toast-info{border-color:#bee5eb;background:#f0fbff}
.stdui-toast-info .stdui-toast-icon{background:#0c5460}
.stdui-toast-success{border-color:#c3e6cb;background:#f3fff5}
.stdui-toast-success .stdui-toast-icon{background:#166534}
.stdui-toast-warning{border-color:#ffeeba;background:#fff8e6}
.stdui-toast-warning .stdui-toast-icon{background:#92400e}
.stdui-toast-danger{border-color:#f5c6cb;background:#fff0f1}
.stdui-toast-danger .stdui-toast-icon{background:#991b1b}
.stdui-toast-body{flex:1;min-width:0}
.stdui-toast-title{font-weight:650;margin-bottom:.15rem}
.stdui-toast-message{word-wrap:break-word}
.stdui-toast-close{flex-shrink:0;border:0;background:transparent;color:#64748b;font-size:1.1rem;line-height:1;cursor:pointer;padding:0 .2rem}
.stdui-toast-close:hover{color:#172033}
/* DatePicker */
.stdui-datepicker{position:relative;margin-bottom:1rem;display:inline-block}
.stdui-datepicker-input{padding-right:2.2rem;cursor:default}
.stdui-datepicker-popup{margin-top:.25rem;border:1px solid #cbd5e1;border-radius:6px;background:#fff;padding:.5rem;box-shadow:0 4px 12px rgba(15,23,42,.08);display:inline-block}
.stdui-datepicker-header{display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-bottom:.4rem}
.stdui-datepicker-nav{width:1.6rem;height:1.6rem;border:1px solid #cbd5e1;background:#fff;border-radius:4px;color:#172033;cursor:pointer;font-size:1rem;line-height:1}
.stdui-datepicker-nav:hover{background:#eef4fb;border-color:#667eea}
.stdui-datepicker-month{font-size:.85rem;font-weight:650;color:#172033;min-width:8rem;text-align:center}
.stdui-datepicker-table{border-collapse:collapse}
.stdui-datepicker-table th{font-size:.7rem;font-weight:650;color:#64748b;padding:.2rem .3rem;text-align:center}
.stdui-datepicker-table td{font-size:.78rem;text-align:center;padding:0}
.stdui-datepicker-day{width:1.8rem;height:1.8rem;border:0;background:transparent;border-radius:4px;cursor:pointer;color:#172033;font:inherit;line-height:1.8rem}
.stdui-datepicker-day:hover{background:#eef4fb;color:#667eea}
.stdui-datepicker-day-selected{background:#667eea;color:#fff;font-weight:650}
.stdui-datepicker-day-selected:hover{background:#5a6fd6;color:#fff}
.stdui-datepicker-day-disabled{color:#cbd5e1;cursor:not-allowed}
.stdui-datepicker-day-disabled:hover{background:transparent;color:#cbd5e1}
.stdui-datepicker-empty{background:transparent}
/* TimePicker */
.stdui-timepicker{display:inline-flex;align-items:center;gap:.4rem}
.stdui-timepicker-col{display:inline-flex;flex-direction:column;align-items:center}
.stdui-timepicker-btn{width:1.8rem;height:1.1rem;border:1px solid #cbd5e1;background:#f8fafc;color:#172033;font-size:.65rem;line-height:1;cursor:pointer;padding:0}
.stdui-timepicker-btn:first-child{border-radius:4px 4px 0 0}
.stdui-timepicker-btn:last-child{border-radius:0 0 4px 4px;border-top:0}
.stdui-timepicker-btn:disabled{opacity:.45;cursor:not-allowed}
.stdui-timepicker-btn:hover:not(:disabled){background:#eef4fb;border-color:#667eea}
.stdui-timepicker-input{width:2.4rem;text-align:center;border:1px solid #cbd5e1;border-radius:0;padding:.3rem 0;font-size:.85rem;font-variant-numeric:tabular-nums;background:#fff;color:#172033;box-sizing:border-box}
.stdui-timepicker-sep{font-size:1rem;color:#64748b;padding:.1rem 0}
/* SearchInput */
.stdui-search{position:relative;display:inline-flex;align-items:center;width:100%;max-width:24rem}
.stdui-search-icon{position:absolute;left:.6rem;color:#94a3b8;pointer-events:none;font-size:.85rem}
.stdui-search-input{padding-left:1.8rem;padding-right:1.8rem;width:100%}
.stdui-search-clear{position:absolute;right:.4rem;border:0;background:rgba(15,23,42,.1);color:#475569;width:1.1rem;height:1.1rem;border-radius:999px;cursor:pointer;font-size:.8rem;line-height:1;padding:0}
.stdui-search-clear:hover{background:rgba(15,23,42,.2);color:#172033}
.stdui-search-trigger{display:none}
/* FileUpload */
.stdui-fileupload{margin-bottom:1rem}
.stdui-fileupload-dropzone{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.35rem;padding:1.5rem;border:2px dashed #cbd5e1;border-radius:8px;background:#f8fafc;color:#475569;cursor:pointer;text-align:center;transition:border-color .15s,background .15s}
.stdui-fileupload-dropzone:hover{border-color:#667eea;background:#f5f8ff}
.stdui-fileupload-input{display:none}
.stdui-fileupload-icon{font-size:1.5rem;color:#94a3b8;line-height:1}
.stdui-fileupload-text{font-size:.85rem}
.stdui-fileupload-list{list-style:none;margin:.6rem 0 0;padding:0;display:flex;flex-direction:column;gap:.3rem}
.stdui-fileupload-item{display:flex;align-items:center;gap:.6rem;padding:.45rem .6rem;border:1px solid #e0e0e0;border-radius:4px;background:#fff;font-size:.8rem}
.stdui-fileupload-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#172033}
.stdui-fileupload-size{color:#64748b;font-size:.72rem;font-variant-numeric:tabular-nums}
.stdui-fileupload-status{font-size:.72rem;color:#166534;text-transform:uppercase;letter-spacing:.04em}
.stdui-fileupload-item-error .stdui-fileupload-status{color:#991b1b}
.stdui-fileupload-item-pending .stdui-fileupload-status{color:#92400e}
.stdui-fileupload-item-uploading .stdui-fileupload-status{color:#174ea6}
.stdui-fileupload-remove{border:0;background:rgba(220,53,69,.1);color:#991b1b;width:1.25rem;height:1.25rem;border-radius:4px;cursor:pointer;font-size:.85rem;line-height:1;padding:0}
.stdui-fileupload-remove:hover{background:rgba(220,53,69,.2)}
/* RatingStars */
.stdui-ratingstars{display:inline-flex;align-items:center;gap:.15rem}
.stdui-ratingstars-item{display:inline-grid;place-items:center;width:1.8rem;height:1.8rem;border:0;background:transparent;color:#cbd5e1;font:inherit;line-height:1;cursor:pointer;border-radius:4px;padding:0}
.stdui-ratingstars-item:hover:not(:disabled){background:#f1f5f9;color:#667eea}
.stdui-ratingstars-item-active{color:#f5a623}
.stdui-ratingstars-item-active:hover:not(:disabled){color:#f5a623}
.stdui-ratingstars-item:disabled{opacity:.55;cursor:not-allowed}
.stdui-ratingstars-star{font-size:1.2rem;line-height:1}
.stdui-ratingstars-sm .stdui-ratingstars-star{font-size:.95rem}
.stdui-ratingstars-lg .stdui-ratingstars-star{font-size:1.6rem}
.stdui-ratingstars-value{margin-left:.4rem;font-size:.78rem;color:#64748b;font-variant-numeric:tabular-nums}
/* Comment */
.stdui-comment{display:flex;gap:.75rem;margin-bottom:1rem}
.stdui-comment-avatar{flex-shrink:0;width:2.25rem;height:2.25rem;border-radius:999px;overflow:hidden;background:#e7eef7;display:flex;align-items:center;justify-content:center}
.stdui-comment-avatar-img{width:100%;height:100%;object-fit:cover}
.stdui-comment-avatar-initials{font-size:.82rem;font-weight:700;color:#172033}
.stdui-comment-body{flex:1;min-width:0}
.stdui-comment-header{display:flex;align-items:baseline;gap:.5rem;margin-bottom:.2rem}
.stdui-comment-author{font-weight:650;color:#172033;font-size:.85rem}
.stdui-comment-time{font-size:.72rem;color:#64748b}
.stdui-comment-content{font-size:.85rem;line-height:1.5;color:#243244}
.stdui-comment-actions{display:flex;gap:.6rem;margin-top:.4rem}
.stdui-comment-action{border:0;background:transparent;color:#667eea;font-size:.78rem;cursor:pointer;padding:0}
.stdui-comment-action:hover{text-decoration:underline}
.stdui-comment-action-danger{color:#dc3545}
.stdui-comment-children{margin-top:.75rem;padding-left:0;border-left:0}
/* DescriptionList */
.stdui-descriptionlist{margin:0;display:flex;flex-direction:column;gap:.5rem}
.stdui-descriptionlist-inline{flex-direction:row;flex-wrap:wrap;gap:1rem}
.stdui-descriptionlist-inline .stdui-descriptionlist-row{flex:0 0 auto;display:flex;align-items:baseline;gap:.4rem}
.stdui-descriptionlist-row{padding:.3rem 0;border-bottom:1px solid #f1f5f9}
.stdui-descriptionlist-row:last-child{border-bottom:0}
.stdui-descriptionlist-term{font-size:.78rem;font-weight:650;color:#475569;text-transform:uppercase;letter-spacing:.02em;margin:0}
.stdui-descriptionlist-desc{margin:0;font-size:.86rem;color:#172033;display:flex;align-items:center;gap:.5rem;flex-wrap:wrap}
.stdui-descriptionlist-edit{border:0;background:transparent;color:#667eea;font-size:.75rem;cursor:pointer;padding:0}
.stdui-descriptionlist-edit:hover{text-decoration:underline}
.stdui-descriptionlist-textarea{flex:1;min-width:12rem;font:inherit;font-size:.85rem;padding:.3rem .4rem;border:1px solid #cbd5e1;border-radius:4px;resize:vertical}
.stdui-descriptionlist-edit-actions{display:flex;gap:.3rem;margin-top:.3rem;width:100%}
/* EmptyState */
.stdui-emptystate{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.5rem;padding:2.5rem 1rem;text-align:center}
.stdui-emptystate-icon{font-size:2.5rem;color:#94a3b8;line-height:1}
.stdui-emptystate-title{font-size:1.05rem;font-weight:650;color:#172033}
.stdui-emptystate-desc{font-size:.85rem;color:#64748b;max-width:32rem;line-height:1.5}
/* Timeline */
.stdui-timeline{margin:0;padding:0}
.stdui-timeline-filters{display:flex;gap:.25rem;flex-wrap:wrap;margin-bottom:.85rem}
.stdui-timeline-filter{padding:.25rem .65rem;border:1px solid #cbd5e1;background:#fff;color:#475569;font-size:.78rem;border-radius:999px;cursor:pointer}
.stdui-timeline-filter:hover{background:#eef4fb;border-color:#667eea}
.stdui-timeline-filter-active{background:#667eea;color:#fff;border-color:#667eea}
.stdui-timeline-items{list-style:none;margin:0;padding:0}
.stdui-timeline-item{display:flex;gap:.75rem;padding-bottom:1rem}
.stdui-timeline-item:last-child{padding-bottom:0}
.stdui-timeline-marker{display:flex;flex-direction:column;align-items:center;flex-shrink:0}
.stdui-timeline-dot{display:inline-grid;place-items:center;width:1.5rem;height:1.5rem;border-radius:999px;background:#667eea;color:#fff;font-size:.75rem;font-weight:700}
.stdui-timeline-line{display:block;width:2px;flex:1;background:#cbd5e1;margin:.2rem 0}
.stdui-timeline-content{flex:1;min-width:0}
.stdui-timeline-header{display:flex;align-items:baseline;gap:.5rem;margin-bottom:.15rem;flex-wrap:wrap}
.stdui-timeline-title{font-weight:650;color:#172033;font-size:.88rem}
.stdui-timeline-time{font-size:.72rem;color:#64748b}
.stdui-timeline-body{font-size:.84rem;color:#243244;line-height:1.5}
/* NavBar */
.stdui-navbar{display:flex;align-items:center;gap:1rem;padding:.6rem 1rem;background:#fff;border-bottom:1px solid #e0e0e0;flex-wrap:wrap}
.stdui-navbar-brand{font-weight:750;color:#172033;text-decoration:none;font-size:.95rem}
.stdui-navbar-brand:hover{color:#667eea}
.stdui-navbar-links{list-style:none;display:flex;gap:.25rem;margin:0;padding:0;flex-wrap:wrap}
.stdui-navbar-item{padding:0}
.stdui-navbar-link{display:inline-block;padding:.35rem .65rem;border:0;background:transparent;color:#475569;text-decoration:none;font-size:.85rem;border-radius:4px;cursor:pointer;font-family:inherit}
.stdui-navbar-link:hover{background:#eef4fb;color:#667eea}
.stdui-navbar-link-active{background:#667eea;color:#fff}
.stdui-navbar-link-active:hover{background:#5a6fd6;color:#fff}
.stdui-navbar-actions{margin-left:auto;display:flex;align-items:center;gap:.5rem}
/* Footer */
.stdui-footer{background:#1e293b;color:#cbd5e1;padding:1.5rem 1rem;margin-top:2rem}
.stdui-footer-sections{display:flex;flex-wrap:wrap;gap:2rem;justify-content:space-between;max-width:1200px;margin:0 auto}
.stdui-footer-section{min-width:10rem;flex:1}
.stdui-footer-title{color:#f8fafc;font-size:.9rem;font-weight:650;margin:0 0 .5rem}
.stdui-footer-links{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:.3rem}
.stdui-footer-link{color:#94a3b8;text-decoration:none;font-size:.82rem}
.stdui-footer-link:hover{color:#f8fafc;text-decoration:underline}
.stdui-footer-content{font-size:.82rem;color:#94a3b8}
.stdui-footer-copyright{border-top:1px solid #334155;margin-top:1.5rem;padding-top:.85rem;text-align:center;font-size:.78rem;color:#94a3b8;max-width:1200px;margin-left:auto;margin-right:auto}
/* BackToTop */
.stdui-backtotop{position:fixed;right:1.25rem;bottom:1.25rem;z-index:30;display:none;padding:.5rem .8rem;border:1px solid #cbd5e1;border-radius:999px;background:#fff;color:#172033;font-size:.8rem;cursor:pointer;box-shadow:0 4px 12px rgba(15,23,42,.18)}
.stdui-backtotop-visible{display:inline-block}
.stdui-backtotop:hover{background:#eef4fb;border-color:#667eea}
.stdui-backtotop-trigger{display:none}
`

/**
 * Global stdui CSS string — use in <style>{STDUI_CSS}</style> for backward compat.
 * For useCSS-based scoping, use <StduiStyle /> instead.
 */
export const STDUI_CSS = _STDUI_CSS

export function useStduiStyleModel(options: StduiStyleProps = {}) {
  const { classes, style, scopeId } = useCSS(_STDUI_CSS, { global: true })
  const mapping: CSSMapping = { scopeId, classes }
  return {
    provideMapping: !!options.provideMapping,
    children: options.children,
    style,
    mapping,
  }
}

export type StduiStyleModel = ReturnType<typeof useStduiStyleModel>

/**
 * StduiStyle — renders the shared stdui base CSS via useCSS (global mode).
 * Drop this once in your page layout instead of <style>{STDUI_CSS}</style>.
 * It produces a <style> tag with global (unscoped) class names.
 *
 * Optionally wraps children with a CSSMappingProvider so that
 * child components can use useCSSClasses() to reference stdui class names.
 */
export function StduiStyle(props: StduiStyleProps = {}): WriterNode {
  const model = props.model || useStduiStyleModel(props)
  if (model.provideMapping) {
    return (
      <>
        {model.style}
        <CSSMappingProvider mapping={model.mapping} id="stdui">
          {model.children}
        </CSSMappingProvider>
      </>
    )
  }
  return model.style
}
