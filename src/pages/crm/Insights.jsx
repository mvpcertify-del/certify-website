import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowUpRight, Maximize2, Minimize2 } from 'lucide-react';
import './Insights.css';

// "Easy to see" dashboard blocks (client, 11 Dec). They only draw what they are
// given, so every department, user and AI-agent dashboard reuses them with its
// own data.
//
// Every indicator is interactive (client, 11 Dec): hover shows it is live, and
// pressing it opens the page that holds the records behind the number. Give a
// card, tile or row a `to` and it becomes a link; the expand button still
// opens the numbers in place.

function Card({ title, to, details, children, className = '' }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const go = () => to && navigate(to);
  return (
    <section
      className={`ins__card${to ? ' ins__card--link' : ''}${open ? ' ins__card--open' : ''} ${className}`}
      {...(to ? { role: 'link', tabIndex: 0, onClick: go, onKeyDown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) go(); } } : {})}
      aria-label={to ? `${title}: open details` : undefined}
    >
      <header>
        <h3>{title}</h3>
        <span className="ins__tools">
          {to && <ArrowUpRight size={15} className="ins__go" aria-hidden="true" />}
          <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((v) => !v); }} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${title}`}>
            {open ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </span>
      </header>
      {children}
      {open && (
        <table className="ins__table" onClick={(e) => e.stopPropagation()}>
          <tbody>{details.map(([k, v], i) => <tr key={`${k}-${i}`}><td>{k}</td><td>{v}</td></tr>)}</tbody>
        </table>
      )}
    </section>
  );
}

// The big numbers across the top. `tone` picks the accent so a screen reads at a glance.
export function Tiles({ tiles }) {
  return (
    <div className="ins__tiles">
      {tiles.map((t) => {
        const body = (
          <>
            <span className="ins__tile-label">{t.label}</span>
            <b>{t.value}</b>
            {t.hint && <small>{t.hint}</small>}
            {t.to && <ArrowUpRight size={15} className="ins__go" aria-hidden="true" />}
          </>
        );
        // A link starting with # scrolls to that spot on this page instead of changing page.
        if (t.to && t.to.startsWith('#')) {
          return (
            <a
              key={t.label}
              href={t.to}
              className={`ins__tile ins__tile--${t.tone || 'a'}`}
              onClick={(e) => { e.preventDefault(); document.getElementById(t.to.slice(1))?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
            >{body}</a>
          );
        }
        return t.to
          ? <Link key={t.label} to={t.to} className={`ins__tile ins__tile--${t.tone || 'a'}`}>{body}</Link>
          : <div key={t.label} className={`ins__tile ins__tile--${t.tone || 'a'}`}>{body}</div>;
      })}
    </div>
  );
}

export function AreaCard({ title, points, to }) {
  const gid = useId();
  const max = Math.max(1, ...points.map((p) => p[1]));
  const xy = points.map(([, v], i) => `${(i / Math.max(1, points.length - 1)) * 100},${46 - (v / max) * 40}`);
  return (
    <Card title={title} to={to} details={points}>
      <svg className="ins__area" viewBox="0 0 100 50" preserveAspectRatio="none" role="img" aria-label={points.map((p) => p.join(' ')).join(', ')}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-accent)" stopOpacity="0.38" />
            <stop offset="1" stopColor="var(--color-accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={`0,50 ${xy.join(' ')} 100,50`} fill={`url(#${gid})`} />
        <polyline points={xy.join(' ')} />
      </svg>
      <div className="ins__axis">{points.map(([k]) => <span key={k}>{k}</span>)}</div>
    </Card>
  );
}

export function GaugeCard({ title, value, total, caption, details, to }) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return (
    <Card title={title} to={to} details={details}>
      <svg className="ins__gauge" viewBox="0 0 120 68" role="img" aria-label={`${pct}% ${caption}`}>
        <path d="M10 60 A50 50 0 0 1 110 60" pathLength="100" />
        {pct > 0 && <path className="ins__gauge-value" d="M10 60 A50 50 0 0 1 110 60" pathLength="100" strokeDasharray={`${pct} 100`} />}
        <text x="60" y="58">{pct}%</text>
      </svg>
      <p className="ins__caption">{caption}</p>
    </Card>
  );
}

export function BarsCard({ title, points, to }) {
  const max = Math.max(1, ...points.map((p) => p[1]));
  return (
    <Card title={title} to={to} details={points}>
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

// rows: [label, count, to?]. Each row opens its own filtered list.
export function RankCard({ title, rows, to, empty = 'No data yet.' }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  return (
    <Card title={title} to={to} details={rows}>
      <ul className="ins__rank">
        {rows.length === 0 && <li className="ins__empty">{empty}</li>}
        {rows.slice(0, 6).map(([k, v, rowTo]) => {
          const inner = (<><span>{k}</span><b>{v}</b><i style={{ width: `${(v / max) * 100}%` }} /></>);
          return (
            <li key={k}>
              {rowTo ? <Link to={rowTo} onClick={(e) => e.stopPropagation()}>{inner}</Link> : <div>{inner}</div>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
