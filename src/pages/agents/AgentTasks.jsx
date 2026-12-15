import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import './Agents.css';

const STATUS = { planned: ['Planned', ''], in_progress: ['In progress', 'wait'], done: ['Done', 'ok'], blocked: ['Blocked', 'alert'] };
const day = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);

// Numbered tasks for one agent, each on its own line with a start and an end date (boss, 15 Dec).
export default function AgentTasks({ agent }) {
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState({ title: '', start_date: today(), end_date: today() });
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const { data, error: e } = await supabase.from('agent_tasks').select('*').eq('agent', agent)
      .order('start_date', { ascending: true }).order('created_at', { ascending: true });
    if (e) setError(e.message); else setTasks(data || []);
  }, [agent]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const save = async (query) => {
    setError('');
    const { error: e } = await query;
    if (e) setError(e.message); else load();
    return !e;
  };
  const add = async (ev) => {
    ev.preventDefault();
    if (await save(supabase.from('agent_tasks').insert({ ...form, agent }))) setForm({ title: '', start_date: today(), end_date: today() });
  };
  const set = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  return (
    <section className="pro-card">
      <div className="pro-card__head"><h2>Tasks</h2></div>
      {error && <p className="pro-error" style={{ margin: 12 }}>{error}</p>}
      {tasks.length === 0 ? <p className="pro-empty">No tasks yet. Add the first one below.</p> : (
        <ol className="pro-tasks">
          {tasks.map((t, i) => {
            const [label, tone] = STATUS[t.status];
            return (
              <li key={t.id}>
                <b>{i + 1}.</b>
                <div>
                  <strong>{t.title}</strong>
                  <small>Start {day(t.start_date)} · End {day(t.end_date)}</small>
                </div>
                <select aria-label="Task status" value={t.status} onChange={(e) => save(supabase.from('agent_tasks').update({ status: e.target.value }).eq('id', t.id))}>
                  {Object.entries(STATUS).map(([v, [l]]) => <option key={v} value={v}>{l}</option>)}
                </select>
                <span className={`pro-pill${tone ? ` pro-pill--${tone}` : ''}`}>{label}</span>
                <Button size="sm" variant="secondary" onClick={() => save(supabase.from('agent_tasks').delete().eq('id', t.id))}>Remove</Button>
              </li>
            );
          })}
        </ol>
      )}
      <form className="pro-form" onSubmit={add}>
        <label className="pro-wide">New task<input required maxLength={300} {...set('title')} /></label>
        <label>Start date<input type="date" required {...set('start_date')} /></label>
        <label>End date<input type="date" required min={form.start_date} {...set('end_date')} /></label>
        <div className="pro-form__submit"><Button type="submit" size="sm">Add task</Button></div>
      </form>
    </section>
  );
}
