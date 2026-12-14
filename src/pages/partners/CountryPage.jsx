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
      <section className="pro pro-country">
        <div>
          <span className="pro-pill pro-pill--ok">Licensed Partner</span>
          <h1>Certify.cx™ {partner.country}</h1>
          <p className="pro-muted">
            {partners.map((p) => p.company_name).join(', ')} is our licensed partner in {partner.country}.
            Send your details and our partner will contact you about ISO certification.
          </p>
        </div>
        <div className="pro-card">
          <div className="pro-card__head"><h2>Request a call back</h2></div>
          {sent ? <p className="pro-empty">Thank you. Our partner in {partner.country} will contact you.</p> : (
            <form className="pro-form" onSubmit={submit}>
              <label className="pro-wide">Company name<input required maxLength={160} {...field('company')} /></label>
              <label>Your name<input required {...field('contact')} /></label>
              <label>Email<input type="email" required {...field('email')} /></label>
              <label>Phone<input {...field('phone')} /></label>
              <label>Standard<input placeholder="ISO 9001" {...field('standard')} /></label>
              {error && <p className="pro-error pro-wide">{error}</p>}
              <div className="pro-wide"><Button type="submit" fullWidth>Send enquiry</Button></div>
            </form>
          )}
        </div>
      </section>
      <LandingPage />
    </>
  );
}

export default function CountryPage() {
  const { countrySlug } = useParams();
  return <CountryContent key={countrySlug} slug={countrySlug} />;
}
