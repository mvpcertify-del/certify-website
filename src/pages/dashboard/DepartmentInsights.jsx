import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Tiles, AreaCard, GaugeCard, BarsCard, RankCard } from '../crm/Insights';
import { DEPARTMENT_INSIGHTS } from './deptInsightData';

// A client's services, each with its stage and what is still missing. A service the client adds
// later shows up here by itself. Every missing item opens the page where it is fixed.
function ServicesPanel({ services }) {
  return (
    <div id="services" className="ins__card svc">
      <header><h3>My services and missing items</h3></header>
      {services.length === 0 ? (
        <p className="ins__empty">No services yet. <Link to="/certifications">Browse certifications</Link> to add one.</p>
      ) : (
        <ul className="svc__list">
          {services.map((s) => (
            <li key={s.id} className="svc__row">
              <div className="svc__head">
                <strong>{s.name}</strong>
                <span className="svc__stage">{s.stage}</span>
              </div>
              <div className="svc__bar" role="progressbar" aria-valuemin={0} aria-valuemax={4} aria-valuenow={s.step} aria-label={`${s.name}: ${s.stage}`}>
                <i style={{ width: `${(s.step / 4) * 100}%` }} />
              </div>
              {s.missing.length === 0 && s.notes.length === 0 && <p className="svc__ok">Nothing missing</p>}
              {s.notes.map((n) => <p key={n} className="svc__note">{n}</p>)}
              <div className="svc__missing">
                {s.missing.map((m) => (
                  <Link key={m.kind} to={m.to} className="svc__chip">{m.text}</Link>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// One dashboard: the tables it reads, counted into tiles and cards.
function InsightPanel({ config, ownerId, heading }) {
  const [view, setView] = useState(null);

  useEffect(() => {
    if (!config) return undefined;
    // Own-records dashboards wait for the signed-in id rather than querying with nothing.
    if (Object.values(config.sources).some((s) => s[4]) && !ownerId) return undefined;
    let live = true;
    (async () => {
      const names = Object.keys(config.sources);
      const results = await Promise.all(names.map((name) => {
        const [table, cols, eq, anyOf, ownerColumn] = config.sources[name];
        let q = supabase.from(table).select(cols).limit(5000);
        // A client's own dashboard reads only their own rows.
        if (ownerColumn) q = q.eq(ownerColumn, ownerId);
        if (eq) Object.entries(eq).forEach(([k, v]) => { q = q.eq(k, v); });
        if (anyOf) q = q.in(cols.split(',')[0], anyOf);
        return q;
      }));
      if (!live) return;
      // A table that cannot be read counts as empty and is reported, never shown as a made-up zero.
      const data = Object.fromEntries(names.map((n, i) => [n, results[i].data || []]));
      const failed = names.filter((_, i) => results[i].error);
      setView({ ...config.build(data, new Date().toISOString().slice(0, 10)), failed });
    })();
    return () => { live = false; };
  }, [config, ownerId]);

  if (!view) return <p>Loading {heading || 'dashboard'}…</p>;
  const { tiles, area, gauge, bars, ranks, failed, services } = view;

  return (
    <section aria-label={heading || 'Dashboard'} style={{ marginBottom: 28 }}>
      {heading && <h2 style={{ fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--color-text-secondary, #6b7280)', margin: '0 0 10px' }}>{heading}</h2>}
      <Tiles tiles={tiles} />
      {services && <ServicesPanel services={services} />}
      <div className="ins">
        <AreaCard {...area} />
        <GaugeCard {...gauge} />
        <BarsCard {...bars} />
        {ranks.map((r) => <RankCard key={r.title} {...r} />)}
      </div>
      {failed.length > 0 && <p style={{ fontSize: '0.8rem', color: 'var(--color-text-secondary)' }}>Some figures could not be read ({failed.join(', ')}) and are shown as empty.</p>}
    </section>
  );
}

// The "easy to see" dashboard at the top of a department or module page. A dashboard can carry more
// dashboards of its own (`extras`), each under its own heading. Everything that was on the page before
// is still below. Reads straight from Supabase under the Super Admin's access.
export default function DepartmentInsights({ slug, ownerId }) {
  const config = DEPARTMENT_INSIGHTS[slug];
  if (!config) return null;
  return (
    <>
      <InsightPanel config={config} ownerId={ownerId} />
      {(config.extras || []).map((x) => <InsightPanel key={x.title} config={x} ownerId={ownerId} heading={x.title} />)}
    </>
  );
}
