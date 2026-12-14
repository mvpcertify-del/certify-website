import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Tiles } from '../crm/Insights';
import '../crm/Insights.css';
import '../agents/Agents.css';

// Shown on the dashboard of an active Country Licensed Partner only. The database
// function answers from the signed-in account, so anyone else gets nothing.
export default function PartnerPanel() {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let live = true;
    supabase.rpc('my_partner_summary').then(({ data }) => { if (live && data) setRows(data); });
    return () => { live = false; };
  }, []);

  return rows.map((p) => (
    <div key={p.country} className="agents__card">
      <h3>{p.company_name}: Licensed Partner, {p.country}</h3>
      <Tiles tiles={[
        { label: `Clients in ${p.country}`, value: p.clients, tone: 'a' },
        { label: 'Applications', value: p.applications, tone: 'b' },
        { label: 'In progress', value: p.in_progress, tone: 'c' },
        { label: 'Certified', value: p.certified, tone: 'd' },
      ]} />
      <p style={{ margin: 0 }}>
        <Link to="/partner-sales">My leads, sales and commission →</Link>{' · '}
        <Link to="/partner-agreement">My agreement</Link>{' · '}
        <Link to={`/${p.country.trim().toLowerCase().replace(/ /g, '-')}`}>My country page: certify.cx/{p.country.trim().toLowerCase().replace(/ /g, '-')}</Link>
      </p>
    </div>
  ));
}
