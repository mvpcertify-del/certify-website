import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import { useAuth } from '../../contexts/AuthContext';
import { ROLES } from '../../utils/roles';
import { AGREEMENT } from './agreementText';
import '../agents/Agents.css';

// Read-only agreement: a partner sees it with their own name and country, the Super Admin the template.
export default function PartnerAgreement() {
  const { user } = useAuth();
  const isAdmin = user?.role === ROLES.SUPER_ADMIN;
  const [partner, setPartner] = useState(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let live = true;
    supabase.rpc('my_partner_summary').then(({ data }) => {
      if (live) { setPartner(data?.[0] || null); setLoaded(true); }
    });
    return () => { live = false; };
  }, []);

  if (!loaded) return <div className="page-container"><p>Loading…</p></div>;
  if (!isAdmin && !partner) return <div className="page-container"><p>This page is for Certify.cx™ Licensed Partners.</p></div>;

  const fill = (text) => text
    .replace('{company}', partner?.company_name || 'the Licensed Partner named below')
    .replace('{country}', partner?.country || "the Partner's approved country");

  return (
    <div className="page-container pro">
      <div className="pro-head">
        <div>
          <h1 className="page-title">Country Licensed Partner Agreement</h1>
          <p className="page-subtitle">Draft for review. It takes effect only when signed by both parties.</p>
        </div>
        <Button size="sm" variant="secondary" onClick={() => window.print()}>Print / Save as PDF</Button>
      </div>
      <section className="pro-card">
        <div className="pro-card__body">
          {AGREEMENT.map(([title, clauses], i) => (
            <div key={title}>
              <h3>{i + 1}. {title}</h3>
              {clauses.map((c, j) => <p key={c} className="pro-body">{i + 1}.{j + 1} {fill(c)}</p>)}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
