import { $static, memo, useMemo, useRequest, useValue, type WriterNode } from 'server-reactor'
import { HtmlPage, useBodyParser } from 'server-reactor-stdlib'
import { normalizeFormInput, WebFormState, type WebFormField } from '../shared.js'

const WebFormCSS = $static('webform-css', () => <style>{`
body{font-family:sans-serif;margin:0;background:#f6f7fb;color:#172033}
.header{background:#19324d;color:#fff;padding:1rem 2rem;display:flex;justify-content:space-between;align-items:center}
.header h1{margin:0;font-size:1.25rem}
.container{max-width:1180px;margin:1rem auto;padding:0 1rem 2rem}
.summary{display:grid;grid-template-columns:repeat(4,1fr);gap:.75rem;margin-bottom:1rem}
.card{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:.8rem}
.card .value{font-size:1.25rem;font-weight:700;color:#19324d}
.layout{display:grid;grid-template-columns:1fr 320px;gap:1rem;align-items:start}
form,.side{background:#fff;border:1px solid #dbe3ef;border-radius:6px;padding:1rem}
fieldset{border:1px solid #e1e7f0;border-radius:6px;margin:0 0 1rem;padding:.75rem}
legend{font-weight:700;color:#19324d;padding:0 .4rem}
.field{display:grid;grid-template-columns:170px 1fr 120px;gap:.6rem;align-items:center;padding:.35rem 0;border-bottom:1px solid #eef2f7}
.field:last-child{border-bottom:0}
label{font-weight:600;color:#334155;font-size:.86rem}
input,select,textarea{width:100%;border:1px solid #cbd5e1;border-radius:4px;padding:.45rem .55rem;font:inherit}
textarea{min-height:54px;resize:vertical}
.state{font-size:.78rem;color:#64748b}
.error{color:#c2410c;font-weight:700}
.actions{display:flex;gap:.6rem;align-items:center;margin-top:.75rem}
button{background:#19324d;color:#fff;border:0;border-radius:4px;padding:.55rem .9rem;font-weight:700;cursor:pointer}
.history{margin:0;padding:0;list-style:none}
.history li{padding:.45rem 0;border-bottom:1px solid #eef2f7;font-size:.84rem}
.history li:last-child{border-bottom:0}
.pill{display:inline-block;border-radius:999px;background:#e0f2fe;color:#075985;padding:.1rem .45rem;font-size:.75rem}
@media(max-width:820px){.summary,.layout{grid-template-columns:1fr}.field{grid-template-columns:1fr}}
`}</style>)

const SummaryCard = memo(({ value, label }: { value: string; label: string }) => (
  <div class="card"><div class="value">{value}</div><div>{label}</div></div>
))

function FieldInput({ field }: { field: WebFormField }): WriterNode {
  if (field.type === 'textarea') {
    return <textarea name={field.name}>{field.value}</textarea>
  }
  if (field.type === 'select') {
    return (
      <select name={field.name}>
        {(field.options || []).map(option => <option value={option} selected={option === field.value}>{option}</option>)}
      </select>
    )
  }
  return <input name={field.name} type={field.type} value={field.value} />
}

function FieldRow({ field }: { field: WebFormField }): WriterNode {
  return (
    <div class="field">
      <label>{field.label}{field.required ? ' *' : ''}</label>
      <FieldInput field={field} />
      <div class={field.error ? 'state error' : 'state'}>{field.error || (field.touched ? 'updated' : 'stable')}</div>
    </div>
  )
}

export function WebFormPage(): WriterNode {
  const req = useRequest()
  const body = useBodyParser()
  const form = useValue(() => new WebFormState('reactor'))

  if (req.method === 'POST') {
    form.value.submit(normalizeFormInput(body))
  }

  const view = useMemo(() => form.value.view(), [form.value.version])
  const grouped = useMemo(() => view.fieldGroups, [view.version])

  return (
    <HtmlPage title="WebForm benchmark">
      {WebFormCSS}
      <div class="header">
        <h1>Account WebForm</h1>
        <div>Version {view.version}</div>
      </div>
      <div class="container">
        <div class="summary">
          <SummaryCard value={`${view.completionPercent}%`} label="Completion" />
          <SummaryCard value={`${view.submissions}`} label="Submissions" />
          <SummaryCard value={`${view.errors}`} label="Validation errors" />
          <SummaryCard value={view.status} label="Status" />
        </div>
        <div class="layout">
          <form method="post" action="/html/webform">
            <input type="hidden" name="fieldIndex" value={`${view.nextFieldIndex}`} />
            <input type="hidden" name="value" value={`form-value-${view.version + 1}`} />
            {grouped.map(group => (
              <fieldset>
                <legend>{group.name}</legend>
                {group.fields.map(field => <FieldRow field={field} />)}
              </fieldset>
            ))}
            <div class="actions">
              <button type="submit">Submit update</button>
              <span class="pill">single endpoint POST /html/webform</span>
            </div>
          </form>
          <aside class="side">
            <h2>Section Health</h2>
            <ul class="history">
              {view.sections.map(section => (
                <li><strong>{section.name}</strong>: {section.complete}/{section.total} complete, {section.errors} errors</li>
              ))}
            </ul>
            <h2>Recent Changes</h2>
            <ul class="history">
              {view.history.map(entry => (
                <li><strong>v{entry.version}</strong> {entry.field} = {entry.value}</li>
              ))}
            </ul>
          </aside>
        </div>
      </div>
    </HtmlPage>
  )
}
