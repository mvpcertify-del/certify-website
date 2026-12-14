import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { Button } from '../../components/ui/FormElements';
import LandingPage from '../landing/LandingPage';
import '../agents/Agents.css';

const EMPTY = { company: '', contact: '', email: '', phone: '', standard: '' };

// certify.cx/<country>: the normal home page with the country's licensed partner and an
// enquiry form on top. It appears by itself when a partner is activated.
function CountryContent({ slug }) {
  const [partners, setPartners] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    supabase.rpc('partner_page', { p_slug: slug }).then(({ data }) => { if (live) setPartners(data || []); });
    return () => { live = false; };
  }, [slug]);

  if (partners === null) return null;
  // Not a partner country: behave like any unknown address.
  if (!partners.length) return <Navigate to="/" replace />;
  const partner = partners[0];
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const { error: err } = await supabase.rpc('partner_enquiry', {
      p_partner: partner.id, p_company: form.company, p_contact: form.contact,
      p_email: form.email.trim(), p_phone: form.phone, p_standard: form.standard,
    });
    if (err) setError(err.message); else setSent(true);
  };

  return (
    <>
      <div className="agents__card" style={{ maxWidth: 900, margin: '16px auto' }}>
        <h2 style={{ margin: '0 0 4px' }}>Certify.cx™ {partner.country}</h2>
        <p className="agents__muted">Licensed Partner: {partners.map((p) => p.company_name).join(', ')}</p>
        {sent ? <p>Thank you. Our partner in {partner.country} will contact you.</p> : (
          <form className="agents__form" onSubmit={submit}>
            <input placeholder="Company name" required maxLength={160} {...field('company')} />
            <input placeholder="Your name" required {...field('contact')} />
            <input type="email" placeholder="Email" required {...field('email')} />
            <input placeholder="Phone" {...field('phone')} />
            <input placeholder="Standard you need, e.g. ISO 9001" {...field('standard')} />
            <Button type="submit" size="sm">Send enquiry</Button>
            {error && <p className="agents__error">{error}</p>}
          </form>
        )}
      </div>
      <LandingPage />
    </>
  );
}

export default function CountryPage() {
  const { countrySlug } = useParams();
  return <CountryContent key={countrySlug} slug={countrySlug} />;
}
