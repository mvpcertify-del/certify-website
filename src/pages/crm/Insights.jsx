import { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import './Insights.css';

// "Easy to see" dashboard blocks (client, 11 Dec). They only draw what they are
// given, so any department or user dashboard can reuse them with its own data.

function Card({ title, children, details }) {
  const [open, setOpen] = useState(false);
  return (
    <section className={`ins__card${open ? ' ins__card--open' : ''}`}>
      <header>
        <h3>{title}</h3>
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}>
          {open ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </button>
      </header>
      {children}
      {open && (
        <table className="ins__table">
          <tbody>{details.map(([k, v], i) => <tr key={`${k}-${i}`}><td>{k}</td><td>{v}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

export function AreaCard({ title, points }) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  const xy = points.map(([, v], i) => `${(i / Math.max(1, points.length - 1)) * 100},${48 - (v / max) * 42}`);
  return (
    <Card title={title} details={points}>
      <svg className="ins__area" viewBox="0 0 100 50" preserveAspectRatio="none" role="img" aria-label={points.map((p) => p.join(' ')).join(', ')}>
        <polygon points={`0,50 ${xy.join(' ')} 100,50`} />
        <polyline points={xy.join(' ')} />
      </svg>
      <div className="ins__axis">{points.map(([k]) => <span key={k}>{k}</span>)}</div>
    </Card>
  );
}

export function GaugeCard({ title, value, total, caption, details }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <Card title={title} details={details}>
      <svg className="ins__gauge" viewBox="0 0 120 68" role="img" aria-label={`${pct}% ${caption}`}>
        <path d="M10 60 A50 50 0 0 1 110 60" pathLength="100" />
        {pct > 0 && <path className="ins__gauge-value" d="M10 60 A50 50 0 0 1 110 60" pathLength="100" strokeDasharray={`${pct} 100`} />}
        <text x="60" y="58">{pct}%</text>
      </svg>
      <p className="ins__caption">{caption}</p>
    </Card>
  );
}

export function BarsCard({ title, points }) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  return (
    <Card title={title} details={points}>
      <div className="ins__bars">
        {points.map(([k, v]) => (
          <div key={k} className={v === max && v > 0 ? 'is-top' : ''}>
            <b>{v}</b>
            <span><i style={{ height: `${(v / max) * 100}%` }} /></span>
            <small>{k}</small>
          </div>
        ))}
      </div>
    </Card>
  );
}

export function RankCard({ title, rows, empty = 'No data yet.' }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card title={title} details={rows}>
      <ul className="ins__rank">
        {rows.length === 0 && <li>{empty}</li>}
        {rows.slice(0, 6).map(([k, v]) => (
          <li key={k}><span>{k}</span><b>{v}</b><i style={{ width: `${(v / max) * 100}%` }} /></li>
        ))}
      </ul>
    </Card>
  );
}
