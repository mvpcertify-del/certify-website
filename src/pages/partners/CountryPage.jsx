import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, MapPin } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import LandingPage from '../landing/LandingPage';
import './CountryPage.css';

const EMPTY = { company: '', contact: '', email: '', phone: '', standard: '' };
const STANDARDS = ['ISO 9001 (Quality)', 'ISO 14001 (Environment)', 'ISO 45001 (Health and Safety)', 'ISO 27001 (Information Security)', 'ISO 22000 (Food Safety)', 'Not sure yet'];

// certify.cx/<country>: the country's licensed partner and an enquiry form above the normal
// home page. It appears by itself when a partner is activated.
function CountryContent({ slug }) {
  const [partners, setPartners] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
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
    setSending(true);
    const { error: err } = await supabase.rpc('partner_enquiry', {
      p_partner: partner.id, p_company: form.company, p_contact: form.contact,
      p_email: form.email.trim(), p_phone: form.phone, p_standard: form.standard,
    });
    setSending(false);
    if (err) setError(err.message); else setSent(true);
  };

  return (
    <>
      <section className="cty">
        <div className="cty__inner">
          <div>
            <span className="cty__badge"><MapPin size={14} aria-hidden="true" /> Licensed Partner · {partner.country}</span>
            <h1>ISO certification for businesses in <em>{partner.country}</em></h1>
            <p className="cty__lead">
              Certify.cx™ is a Global Compliance Marketplace. Our licensed partner in {partner.country} helps you get started,
              and Certify.cx carries out the technical verification until you are certified.
            </p>
            <ul className="cty__points">
              {['Local support from our licensed partner', 'One online platform to follow your application', 'MICRO, SME and enterprise businesses'].map((p) => (
                <li key={p}><Check size={16} aria-hidden="true" /> {p}</li>
              ))}
            </ul>
            {partners.map((p) => (
              <div key={p.id} className="cty__partner">
                <span aria-hidden="true">{p.company_name.slice(0, 1)}</span>
                <div><strong>{p.company_name}</strong><small>Authorised Licensed Partner of Certify.cx™</small></div>
              </div>
            ))}
          </div>

          <div className="cty__card">
            {sent ? (
              <div className="cty__done">
                <Check size={28} aria-hidden="true" />
                <h2>Enquiry received</h2>
                <p>Thank you. Our partner in {partner.country} will contact you.</p>
              </div>
            ) : (
              <form onSubmit={submit}>
                <h2>Talk to our {partner.country} partner</h2>
                <p>Send your details and we will contact you.</p>
                <label>Company name<input required maxLength={160} autoComplete="organization" {...field('company')} /></label>
                <div className="cty__row">
                  <label>Your name<input required autoComplete="name" {...field('contact')} /></label>
                  <label>Phone<input type="tel" autoComplete="tel" {...field('phone')} /></label>
                </div>
                <label>Work email<input type="email" required autoComplete="email" {...field('email')} /></label>
                <label>Standard you need
                  <select {...field('standard')}>
                    <option value="">Select a standard</option>
                    {STANDARDS.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </label>
                {error && <p className="cty__error">{error}</p>}
                <button type="submit" disabled={sending}>{sending ? 'Sending…' : 'Send enquiry'} <ArrowRight size={17} aria-hidden="true" /></button>
              </form>
            )}
          </div>
        </div>

        <ol className="cty__steps">
          {[['Send your enquiry', 'Tell us your company and the standard you need.'],
            ['Meet your partner', `Our partner in ${partner.country} contacts you and guides you.`],
            ['Get verified', 'Certify.cx verifies your system until you are certified.']].map(([title, text], i) => (
            <li key={title}><b>{i + 1}</b><div><strong>{title}</strong><small>{text}</small></div></li>
          ))}
        </ol>
      </section>
      <LandingPage />
    </>
  );
}

export default function CountryPage() {
  const { countrySlug } = useParams();
  return <CountryContent key={countrySlug} slug={countrySlug} />;
}
