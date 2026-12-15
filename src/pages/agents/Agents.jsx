import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { apiPost } from '../../lib/apiClient';
import { Button } from '../../components/ui/FormElements';
import AgentTasks from './AgentTasks';
import './Agents.css';

// Lora (leads) and Monica (marketing). When switched on they run once a day (api/_agents.js);
// the CEO approves every draft and a person does the posting.
const AGENTS = {
  lora: {
    name: 'Lora',
    title: 'Lead Generation AI Agent',
    tasks: [
      'Adds people who signed up or asked for the MICRO offer, but have not applied, as CRM leads.',
      'Skips duplicates and unusable email addresses.',
      'Shares the checked leads with Monica.',
    ],
  },
  monica: {
    name: 'Monica',
    title: 'Marketing AI Agent',
    tasks: [
      'Writes one post and sends it to the CEO for approval.',
      'Rewrites it when the CEO gives feedback.',
      'A person posts it, only after approval.',
      'Hands posted content to Sara.',
    ],
  },
};

const STATUS = {
  draft: ['Draft', ''], pending_ceo: ['Waiting for CEO', 'wait'], changes_requested: ['Changes requested', 'alert'],
  approved: ['Approved', 'ok'], posted: ['Posted', 'ok'],
};
const Pill = ({ tone, children }) => <span className={`pro-pill${tone ? ` pro-pill--${tone}` : ''}`}>{children}</span>;
const Stat = ({ label, value }) => <div className="pro-stat"><span>{label}</span><b>{value}</b></div>;

function LoraLeads() {
  const [leads, setLeads] = useState([]);
  const [error, setError] = useState('');
  const [since] = useState(() => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString());
  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('crm_leads').select('*').order('created_at', { ascending: false }).limit(200);
    if (e) setError(e.message); else setLeads(data || []);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const share = async (id) => {
    const { error: e } = await supabase.from('crm_leads').update({ shared_with_monica_at: new Date().toISOString() }).eq('id', id);
    if (e) setError(e.message); else load();
  };

  return (
    <>
      <div className="pro-stats">
        <Stat label="Leads" value={leads.length} />
        <Stat label="New in 7 days" value={leads.filter((l) => l.created_at >= since).length} />
        <Stat label="Shared with Monica" value={leads.filter((l) => l.shared_with_monica_at).length} />
      </div>
      {error && <p className="pro-error">{error}</p>}
      <section className="pro-card">
        <div className="pro-card__head">
          <h2>Leads</h2>
          <Link to="/crm/leads">Add or edit in CRM →</Link>
        </div>
        {leads.length === 0 ? <p className="pro-empty">No leads yet. Press Run now to collect them.</p> : (
          <div className="pro-scroll">
            <table className="pro-table">
              <thead><tr><th>Company / contact</th><th>Source</th><th /></tr></thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id}>
                    <td><strong>{l.company || l.name || l.email || 'Lead'}</strong><small>{[l.country, l.email].filter(Boolean).join(' · ')}</small></td>
                    <td>{l.source}</td>
                    <td className="pro-num">
                      {l.shared_with_monica_at
                        ? <Pill tone="ok">Shared with Monica</Pill>
                        : <Button size="sm" variant="secondary" onClick={() => share(l.id)}>Share with Monica</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function MonicaContent() {
  const [items, setItems] = useState([]);
  const [shared, setShared] = useState(0);
  const [form, setForm] = useState({ title: '', channel: 'linkedin', body: '' });
  const [writing, setWriting] = useState(false);
  const [edit, setEdit] = useState({});
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const [content, leads] = await Promise.all([
      supabase.from('agent_content').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('crm_leads').select('id', { count: 'exact', head: true }).not('shared_with_monica_at', 'is', null),
    ]);
    if (content.error) setError(content.error.message); else setItems(content.data || []);
    setShared(leads.count || 0);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const save = async (query) => {
    setError('');
    const { error: e } = await query;
    if (e) setError(e.message); else load();
    return !e;
  };
  const update = (id, values) => save(supabase.from('agent_content').update(values).eq('id', id));

  const create = async (e) => {
    e.preventDefault();
    if (await save(supabase.from('agent_content').insert(form))) {
      setForm({ title: '', channel: 'linkedin', body: '' });
      setWriting(false);
    }
  };

  return (
    <>
      <div className="pro-stats">
        <Stat label="Leads from Lora" value={shared} />
        <Stat label="Waiting for CEO" value={items.filter((c) => c.status === 'pending_ceo').length} />
        <Stat label="Posted" value={items.filter((c) => c.status === 'posted').length} />
      </div>
      {error && <p className="pro-error">{error}</p>}
      <section className="pro-card">
        <div className="pro-card__head">
          <h2>Content</h2>
          <Button size="sm" variant="secondary" onClick={() => setWriting(!writing)}>{writing ? 'Close' : 'New content'}</Button>
        </div>
        {writing && (
          <form className="pro-form" onSubmit={create}>
            <label>Title<input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></label>
            <label>Channel
              <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
                <option value="linkedin">LinkedIn</option>
                <option value="facebook">Facebook</option>
                <option value="youtube">YouTube</option>
                <option value="email">Email</option>
              </select>
            </label>
            <label className="pro-wide">Text<textarea rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} required /></label>
            <div className="pro-form__submit"><Button type="submit" size="sm">Save draft</Button></div>
          </form>
        )}
        {items.length === 0 && !writing && <p className="pro-empty">No content yet. Press Run now to get the first draft.</p>}
        {items.map((c) => {
          const text = edit[c.id] ?? c.body;
          const editable = c.status === 'draft' || c.status === 'changes_requested';
          const [label, tone] = STATUS[c.status];
          return (
            <article key={c.id} className="pro-item">
              <div className="pro-item__top">
                <div><strong>{c.title}</strong><p className="pro-muted">{c.channel}</p></div>
                <Pill tone={tone}>{label}</Pill>
              </div>
              {editable
                ? <textarea rows={4} value={text} onChange={(e) => setEdit({ ...edit, [c.id]: e.target.value })} />
                : <p className="pro-body">{c.body}</p>}
              {c.ceo_feedback && <p className="pro-muted">CEO feedback: {c.ceo_feedback}</p>}
              <div className="pro-actions">
                {editable && <Button size="sm" onClick={() => update(c.id, { body: text, status: 'pending_ceo' })}>Send to CEO</Button>}
                {c.status === 'pending_ceo' && (
                  <>
                    <Button size="sm" onClick={() => update(c.id, { status: 'approved' })}>Approve</Button>
                    <input value={edit[`fb-${c.id}`] || ''} onChange={(e) => setEdit({ ...edit, [`fb-${c.id}`]: e.target.value })} placeholder="Feedback for Monica" />
                    <Button size="sm" variant="secondary" onClick={() => {
                      const note = (edit[`fb-${c.id}`] || '').trim();
                      if (!note) { setError('Write the feedback first.'); return; }
                      update(c.id, { status: 'changes_requested', ceo_feedback: note });
                    }}>Ask for changes</Button>
                  </>
                )}
                {c.status === 'approved' && <Button size="sm" onClick={() => update(c.id, { status: 'posted' })}>Mark as posted</Button>}
                {c.status === 'posted' && (c.shared_with_sara_at
                  ? <Pill tone="ok">Shared with Sara</Pill>
                  : <Button size="sm" onClick={() => update(c.id, { shared_with_sara_at: new Date().toISOString() })}>Share with Sara</Button>)}
              </div>
            </article>
          );
        })}
      </section>
    </>
  );
}

export default function AgentPage({ agent }) {
  const a = AGENTS[agent];
  const [enabled, setEnabled] = useState(false);
  const [runs, setRuns] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [runCount, setRunCount] = useState(0);

  const load = useCallback(async () => {
    const [setting, log] = await Promise.all([
      supabase.from('agent_settings').select('enabled').eq('agent', agent).maybeSingle(),
      supabase.from('agent_runs').select('*').eq('agent', agent).order('created_at', { ascending: false }).limit(5),
    ]);
    if (setting.error || log.error) setError((setting.error || log.error).message);
    setEnabled(!!setting.data?.enabled);
    setRuns(log.data || []);
  }, [agent]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const toggle = async () => {
    setError('');
    const { error: e } = await supabase.from('agent_settings').update({ enabled: !enabled, updated_at: new Date().toISOString() }).eq('agent', agent);
    if (e) setError(e.message); else load();
  };
  const run = async () => {
    setBusy(true);
    setError('');
    try { await apiPost('/api/notify-event', { action: 'agent-run', agent }); setRunCount((n) => n + 1); }
    catch (e) { setError(e.message); }
    await load();
    setBusy(false);
  };

  return (
    <div className="page-container pro">
      <div className="pro-head">
        <div>
          <h1 className="page-title">{a.name}</h1>
          <p className="page-subtitle">{a.title}</p>
        </div>
        <div className="pro-actions">
          <Pill tone={enabled ? 'ok' : ''}>Daily run {enabled ? 'on' : 'off'}</Pill>
          <Button size="sm" variant="secondary" onClick={toggle}>{enabled ? 'Turn off' : 'Turn on'}</Button>
          <Button size="sm" onClick={run} disabled={busy}>{busy ? 'Working…' : 'Run now'}</Button>
        </div>
      </div>
      {error && <p className="pro-error">{error}</p>}
      <div className="pro-grid">
        <div>
          <AgentTasks agent={agent} />
          {agent === 'lora' ? <LoraLeads key={runCount} /> : <MonicaContent key={runCount} />}
        </div>
        <aside>
          <section className="pro-card">
            <div className="pro-card__head"><h3>What it does each day</h3></div>
            <div className="pro-card__body"><ul className="pro-list">{a.tasks.map((task) => <li key={task}>{task}</li>)}</ul></div>
          </section>
          <section className="pro-card">
            <div className="pro-card__head"><h3>Recent runs</h3></div>
            {runs.length === 0 ? <p className="pro-empty">Not run yet.</p> : (
              <div className="pro-card__body">
                <ul className="pro-list">
                  {runs.map((r) => (
                    <li key={r.id}>
                      <Pill tone={r.ok ? 'ok' : 'alert'}>{r.ok ? 'Done' : 'Failed'}</Pill> {r.summary}
                      <small>{new Date(r.created_at).toLocaleString()} · {r.trigger}</small>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <p className="pro-muted">
            <Link to="/agents/lora">Lora</Link> → <Link to="/agents/monica">Monica</Link> → CEO approval → Post → Sara
          </p>
        </aside>
      </div>
    </div>
  );
}
