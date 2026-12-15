import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { apiPost } from '../../lib/apiClient';
import { Button } from '../../components/ui/FormElements';
import AgentTasks from '../agents/AgentTasks';
import '../agents/Agents.css';

const LEVEL = { critical: 'alert', error: 'alert', warning: 'wait', info: '' };
const SOURCE = { browser: 'Browser', server: 'Server', health: 'Uptime check' };
const when = (iso) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

// Super Admin: is the site up, and what errors have happened. The technical agent fills it 24/7.
export default function ErrorLog() {
  const [logs, setLogs] = useState([]);
  const [checks, setChecks] = useState([]);
  const [filter, setFilter] = useState('open');
  const [enabled, setEnabled] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [dayAgo] = useState(() => Date.now() - 24 * 60 * 60 * 1000);

  const load = useCallback(async () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [l, c, s] = await Promise.all([
      supabase.from('error_logs').select('*').order('last_seen', { ascending: false }).limit(300),
      supabase.from('health_checks').select('*').gte('created_at', since).order('created_at', { ascending: false }).limit(1500),
      supabase.from('agent_settings').select('enabled').eq('agent', 'tech').maybeSingle(),
    ]);
    const failed = l.error || c.error;
    if (failed) setError(failed.message);
    setLogs(l.data || []);
    setChecks(c.data || []);
    if (s.data) setEnabled(!!s.data.enabled);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const run = async () => {
    setBusy(true); setError(''); setNote('');
    try {
      const out = await apiPost('/api/notify-event', { action: 'tech-run' });
      setNote(`${out.checked - out.down} of ${out.checked} checks passed, ${out.explained} error(s) explained.`);
    } catch (e) { setError(e.message); }
    await load();
    setBusy(false);
  };
  const toggle = async () => {
    const { error: e } = await supabase.from('agent_settings').update({ enabled: !enabled, updated_at: new Date().toISOString() }).eq('agent', 'tech');
    if (e) setError(e.message); else setEnabled(!enabled);
  };
  const setStatus = async (id, status) => {
    const { error: e } = await supabase.from('error_logs').update({ status }).eq('id', id);
    if (e) setError(e.message); else load();
  };

  // The newest result for each address, and the share of checks that passed in 24 hours.
  const latest = [];
  checks.forEach((c) => { if (!latest.some((x) => x.target === c.target)) latest.push(c); });
  const uptime = checks.length ? Math.round((checks.filter((c) => c.ok).length / checks.length) * 1000) / 10 : null;
  const open = logs.filter((l) => l.status === 'open');
  const recent = logs.filter((l) => new Date(l.last_seen) >= dayAgo);
  const allUp = latest.length > 0 && latest.every((c) => c.ok);
  const shown = logs.filter((l) => filter === 'all' || l.status === filter);

  return (
    <div className="page-container pro">
      <div className="pro-head">
        <div>
          <h1 className="page-title">Error Log and Technical Agent</h1>
          <p className="page-subtitle">Checks the website every 15 minutes, records errors from visitors' browsers and explains them in plain words.</p>
        </div>
        <div className="pro-actions">
          <span className={`pro-pill${enabled ? ' pro-pill--ok' : ''}`}>Agent {enabled ? 'on' : 'off'}</span>
          <Button size="sm" variant="secondary" onClick={toggle}>{enabled ? 'Turn off' : 'Turn on'}</Button>
          <Button size="sm" onClick={run} disabled={busy}>{busy ? 'Checking…' : 'Check now'}</Button>
        </div>
      </div>
      {error && <p className="pro-error">{error}</p>}
      {note && <p className="pro-muted" style={{ marginBlockEnd: 12 }}>{note}</p>}

      <div className="pro-stats">
        <div className={`pro-stat${latest.length && !allUp ? ' pro-stat--alert' : ''}`}><span>Website now</span><b>{latest.length === 0 ? 'No check yet' : allUp ? 'All up' : 'Problem'}</b></div>
        <div className="pro-stat"><span>Uptime, 24 hours</span><b>{uptime === null ? '–' : `${uptime}%`}</b><small>{checks.length} checks</small></div>
        <div className={`pro-stat${open.length ? ' pro-stat--alert' : ''}`}><span>Open issues</span><b>{open.length}</b></div>
        <div className="pro-stat"><span>Errors, 24 hours</span><b>{recent.reduce((n, l) => n + l.occurrences, 0)}</b><small>{recent.length} kind(s)</small></div>
      </div>

      <section className="pro-card">
        <div className="pro-card__head"><h2>Addresses checked</h2></div>
        {latest.length === 0 ? <p className="pro-empty">No check has run yet. Press Check now.</p> : (
          <div className="pro-scroll">
            <table className="pro-table">
              <thead><tr><th>Address</th><th>Status</th><th className="pro-num">Speed</th><th>Checked</th></tr></thead>
              <tbody>
                {latest.map((c) => (
                  <tr key={c.target}>
                    <td><strong>{c.target}</strong>{c.detail && <small>{c.detail}</small>}</td>
                    <td><span className={`pro-pill pro-pill--${c.ok ? 'ok' : 'alert'}`}>{c.ok ? 'Working' : 'Down'}</span></td>
                    <td className="pro-num">{c.ms} ms</td>
                    <td>{when(c.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="pro-card">
        <div className="pro-card__head">
          <h2>Errors</h2>
          <select aria-label="Filter" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 'auto' }}>
            <option value="open">Open</option><option value="resolved">Resolved</option><option value="all">All</option>
          </select>
        </div>
        {shown.length === 0 ? <p className="pro-empty">No errors here.</p> : shown.map((l) => (
          <article key={l.id} className="pro-item">
            <div className="pro-item__top">
              <div>
                <strong>{l.message}</strong>
                <p className="pro-muted">{SOURCE[l.source]}{l.url ? ` · ${l.url.replace(/^https?:\/\/[^/]+/, '') || '/'}` : ''} · {l.occurrences} time(s) · first {when(l.first_seen)}, last {when(l.last_seen)}</p>
              </div>
              <span className={`pro-pill${LEVEL[l.level] ? ` pro-pill--${LEVEL[l.level]}` : ''}`}>{l.level}</span>
            </div>
            {l.diagnosis && <p className="pro-body"><b>Agent:</b> {l.diagnosis}</p>}
            {l.details && <details><summary className="pro-muted">Technical details</summary><pre className="pro-body" style={{ overflowX: 'auto' }}>{l.details}</pre></details>}
            <div className="pro-actions">
              {l.status === 'open'
                ? <Button size="sm" variant="secondary" onClick={() => setStatus(l.id, 'resolved')}>Mark resolved</Button>
                : <Button size="sm" variant="secondary" onClick={() => setStatus(l.id, 'open')}>Reopen</Button>}
            </div>
          </article>
        ))}
      </section>

      <AgentTasks agent="tech" />
    </div>
  );
}
