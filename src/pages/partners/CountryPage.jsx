import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { ArrowRight, Check, MapPin } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import LandingPage from '../landing/LandingPage';
import usePageMeta from '../blog/usePageMeta';
import './CountryPage.css';

// Short addresses for countries that have a page before they have a licensed partner (certify.cx/ae, /sa).
// With no active partner the enquiry goes straight to Certify.cx (supabase/phase73_country_enquiry.sql).
const DIRECT = {
  ae: { slug: 'united-arab-emirates', country: 'United Arab Emirates', short: 'UAE' },
  sa: { slug: 'saudi-arabia', country: 'Saudi Arabia', short: 'Saudi Arabia' },
};

const EMPTY = { company: '', contact: '', email: '', phone: '', standard: '' };
const STANDARDS = ['ISO 9001 (Quality)', 'ISO 14001 (Environment)', 'ISO 45001 (Health and Safety)', 'ISO 27001 (Information Security)', 'ISO 22000 (Food Safety)', 'Not sure yet'];

// certify.cx/<country>: the country's licensed partner and an enquiry form above the normal
// home page. It appears by itself when a partner is activated.
function CountryContent({ slug: rawSlug }) {
  const direct = DIRECT[rawSlug.toLowerCase()] || Object.values(DIRECT).find((d) => d.slug === rawSlug.toLowerCase());
  const slug = direct ? direct.slug : rawSlug;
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

  const metaCountry = partners?.[0]?.country || direct?.country || 'your country';
  usePageMeta(
    `ISO Certification in ${metaCountry} | Certify.cx™`,
    `ISO 9001, 14001, 45001 and 27001 certification for businesses in ${metaCountry}. One online platform to apply, follow your audit and get certified with Certify.cx.`,
  );
  if (partners === null) return null;
  // Not a partner country: behave like any unknown address.
  if (!partners.length && !direct) return <Navigate to="/" replace />;
  const partner = partners[0] || { id: null, country: direct.country };
  const hasPartner = Boolean(partner.id);
  const field = (key) => ({ value: form[key], onChange: (e) => setForm({ ...form, [key]: e.target.value }) });

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setSending(true);
    const { error: err } = partner.id
      ? await supabase.rpc('partner_enquiry', {
        p_partner: partner.id, p_company: form.company, p_contact: form.contact,
        p_email: form.email.trim(), p_phone: form.phone, p_standard: form.standard,
      })
      : await supabase.rpc('country_page_enquiry', {
        p_country: partner.country, p_company: form.company, p_contact: form.contact,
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
            <span className="cty__badge"><MapPin size={14} aria-hidden="true" /> {hasPartner ? 'Licensed Partner' : 'Certify.cx™'} · {partner.country}</span>
            <h1>ISO certification for businesses in <em>{partner.country}</em></h1>
            <p className="cty__lead">
              {hasPartner
                ? `Certify.cx™ is a Global Compliance Marketplace. Our licensed partner in ${partner.country} helps you get started, and Certify.cx carries out the technical verification until you are certified.`
                : `Certify.cx™ is a Global Compliance Marketplace. Apply online, follow your application in one place, and Certify.cx carries out the technical verification until you are certified in ${partner.country}.`}
            </p>
            <ul className="cty__points">
              {[hasPartner ? 'Local support from our licensed partner' : 'Support from the Certify.cx team', 'One online platform to follow your application', 'MICRO, SME and enterprise businesses'].map((p) => (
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
                <p>Thank you. {hasPartner ? `Our partner in ${partner.country}` : 'The Certify.cx team'} will contact you.</p>
              </div>
            ) : (
              <form onSubmit={submit}>
                <h2>{hasPartner ? `Talk to our ${partner.country} partner` : `Talk to Certify.cx about ${partner.country}`}</h2>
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
            [hasPartner ? 'Meet your partner' : 'Meet your advisor', hasPartner ? `Our partner in ${partner.country} contacts you and guides you.` : 'A Certify.cx advisor contacts you and guides you.'],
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
