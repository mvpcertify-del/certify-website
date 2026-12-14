import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { apiPost } from '../../lib/apiClient';
import { Button } from '../../components/ui/FormElements';
import './Agents.css';

// Lora (leads) and Monica (marketing). When switched on they run once a day (api/_agents.js);
// the CEO approves every draft and a person does the posting.
const AGENTS = {
  lora: {
    name: 'Lora',
    title: 'Lead Generation AI Agent',
    tasks: [
      'Daily: add people who signed up or asked for the MICRO offer but have not applied, as CRM leads.',
      'Daily: skip duplicates and unusable email addresses.',
      'Daily: share the checked leads with Monica.',
    ],
  },
  monica: {
    name: 'Monica',
    title: 'Marketing AI Agent',
    tasks: [
      'Daily: write one post for the leads Lora shares and send it to the CEO for approval.',
      'On feedback: rewrite it and send it back for approval.',
      'After approval only: a person posts it and marks it as posted.',
      'Daily: hand posted content to Sara.',
    ],
  },
};

const STATUS = {
  draft: 'Draft', pending_ceo: 'Waiting for CEO', changes_requested: 'Changes requested',
  approved: 'Approved', posted: 'Posted',
};

// On/off switch, "Run now" and the last runs. reload() refreshes the list below after a run.
function AgentControl({ agent, onRan }) {
  const [enabled, setEnabled] = useState(false);
  const [runs, setRuns] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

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
    try { await apiPost('/api/notify-event', { action: 'agent-run', agent }); onRan(); }
    catch (e) { setError(e.message); }
    await load();
    setBusy(false);
  };

  return (
    <div className="agents__card agents__form">
      <div className="agents__row">
        <strong>Automatic daily run: {enabled ? 'On' : 'Off'}</strong>
        <div className="agents__actions">
          <Button size="sm" variant="secondary" onClick={toggle}>{enabled ? 'Turn off' : 'Turn on'}</Button>
          <Button size="sm" onClick={run} disabled={busy}>{busy ? 'Working…' : 'Run now'}</Button>
        </div>
      </div>
      {error && <p className="agents__error">{error}</p>}
      {runs.map((r) => (
        <p key={r.id} className={r.ok ? 'agents__muted' : 'agents__error'}>
          {new Date(r.created_at).toLocaleString()} · {r.trigger} · {r.summary}
        </p>
      ))}
    </div>
  );
}

function LoraLeads() {
  const [leads, setLeads] = useState([]);
  const [error, setError] = useState('');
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
      <p><Link to="/crm/leads">Add or edit leads in the CRM →</Link></p>
      {error && <p className="agents__error">{error}</p>}
      {leads.length === 0 && !error && <p className="agents__muted">No leads yet.</p>}
      {leads.map((l) => (
        <div key={l.id} className="agents__card agents__row">
          <div>
            <strong>{l.company || l.name || l.email || 'Lead'}</strong>
            <small>{[l.country, l.email, l.source].filter(Boolean).join(' · ')}</small>
          </div>
          {l.shared_with_monica_at
            ? <span className="agents__chip">Shared with Monica</span>
            : <Button size="sm" onClick={() => share(l.id)}>Share with Monica</Button>}
        </div>
      ))}
    </>
  );
}

function MonicaContent() {
  const [items, setItems] = useState([]);
  const [shared, setShared] = useState(0);
  const [form, setForm] = useState({ title: '', channel: 'linkedin', body: '' });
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
    if (await save(supabase.from('agent_content').insert(form))) setForm({ title: '', channel: 'linkedin', body: '' });
  };

  return (
    <>
      <p className="agents__muted">{shared} lead(s) shared by Lora.</p>
      <form className="agents__card agents__form" onSubmit={create}>
        <h3>New content</h3>
        <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" required />
        <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
          <option value="linkedin">LinkedIn</option>
          <option value="facebook">Facebook</option>
          <option value="youtube">YouTube</option>
          <option value="email">Email</option>
        </select>
        <textarea rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Content" required />
        <Button type="submit" size="sm">Save draft</Button>
      </form>
      {error && <p className="agents__error">{error}</p>}
      {items.map((c) => {
        const text = edit[c.id] ?? c.body;
        const editable = c.status === 'draft' || c.status === 'changes_requested';
        return (
          <div key={c.id} className="agents__card agents__form">
            <div className="agents__row">
              <strong>{c.title}</strong>
              <span className="agents__chip">{STATUS[c.status]} · {c.channel}</span>
            </div>
            {editable
              ? <textarea rows={4} value={text} onChange={(e) => setEdit({ ...edit, [c.id]: e.target.value })} />
              : <p className="agents__body">{c.body}</p>}
            {c.ceo_feedback && <p className="agents__muted">CEO feedback: {c.ceo_feedback}</p>}
            <div className="agents__actions">
              {editable && <Button size="sm" onClick={() => update(c.id, { body: text, status: 'pending_ceo' })}>Send to CEO</Button>}
              {c.status === 'pending_ceo' && (
                <>
                  <Button size="sm" onClick={() => update(c.id, { status: 'approved' })}>Approve</Button>
                  <Button size="sm" variant="secondary" onClick={() => {
                    const note = (edit[`fb-${c.id}`] || '').trim();
                    if (!note) { setError('Write the feedback first.'); return; }
                    update(c.id, { status: 'changes_requested', ceo_feedback: note });
                  }}>Ask for changes</Button>
                  <input value={edit[`fb-${c.id}`] || ''} onChange={(e) => setEdit({ ...edit, [`fb-${c.id}`]: e.target.value })} placeholder="Feedback for Monica" />
                </>
              )}
              {c.status === 'approved' && <Button size="sm" onClick={() => update(c.id, { status: 'posted' })}>Mark as posted</Button>}
              {c.status === 'posted' && (c.shared_with_sara_at
                ? <span className="agents__chip">Shared with Sara</span>
                : <Button size="sm" onClick={() => update(c.id, { shared_with_sara_at: new Date().toISOString() })}>Share with Sara</Button>)}
            </div>
          </div>
        );
      })}
    </>
  );
}

export default function AgentPage({ agent }) {
  const a = AGENTS[agent];
  const [runCount, setRunCount] = useState(0);
  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">{a.name}</h1>
          <p className="page-subtitle">{a.title}</p>
        </div>
      </div>
      <p className="agents__flow">
        <Link to="/agents/lora">Lora (leads)</Link> → <Link to="/agents/monica">Monica (content)</Link> → CEO approval → Post → Sara
      </p>
      <div className="agents__card">
        <h3>Daily tasks</h3>
        <ul>{a.tasks.map((task) => <li key={task}>{task}</li>)}</ul>
      </div>
      <AgentControl agent={agent} onRan={() => setRunCount((n) => n + 1)} />
      {agent === 'lora' ? <LoraLeads key={runCount} /> : <MonicaContent key={runCount} />}
    </div>
  );
}
