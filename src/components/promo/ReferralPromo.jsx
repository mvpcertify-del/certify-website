import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Gift, Infinity as InfinityIcon, LineChart, Percent, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import {
  REF_PROMO_ENABLED, REF_DISCOUNT, REF_JOIN_PATH, REF_INFO_PATH, REF_SKIP,
  REF_POPUP_DELAY_MS, REF_POPUP_SNOOZE_DAYS, REF_BANNER_SNOOZE_DAYS, REF_POPUP_KEY, REF_BANNER_KEY,
} from '../../config/referralPromo';
import './ReferralPromo.css';

// The referral programme campaign shown to visitors who are not signed in: a slim top banner and a pop-up.
// Signed-in people never see it, so nobody is interrupted inside their dashboard.

const DAY = 86400000;
const snoozed = (key, days) => {
  try { return Date.now() - Number(localStorage.getItem(key) || 0) < days * DAY; } catch { return false; }
};
const snooze = (key) => { try { localStorage.setItem(key, String(Date.now())); } catch { /* storage blocked */ } };

// Flat illustration: you in the middle, the businesses you referred around you.
function Network() {
  const nodes = [[46, 42], [214, 36], [226, 150], [38, 156]];
  return (
    <svg className="rp-art" viewBox="0 0 260 196" aria-hidden="true">
      {nodes.map(([x, y]) => <line key={`l${x}`} x1="130" y1="98" x2={x} y2={y} className="rp-art__link" />)}
      <circle cx="130" cy="98" r="52" className="rp-art__halo" />
      <circle cx="130" cy="98" r="36" className="rp-art__core" />
      <g transform="translate(112 80)" className="rp-art__gift">
        <rect x="2" y="12" width="32" height="22" rx="3" /><rect x="0" y="6" width="36" height="8" rx="2" />
        <path d="M18 6v28M18 6C10 6 8-2 14-2c4 0 4 8 4 8zm0 0c8 0 10-8 4-8-4 0-4 8-4 8z" />
      </g>
      {nodes.map(([x, y]) => (
        <g key={`n${x}`}>
          <circle cx={x} cy={y} r="20" className="rp-art__node" />
          <circle cx={x} cy={y - 5} r="6" className="rp-art__person" />
          <path d={`M${x - 10} ${y + 11}c1-8 19-8 20 0z`} className="rp-art__person" />
        </g>
      ))}
    </svg>
  );
}

function Popup({ onClose, t }) {
  const box = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key !== 'Tab') return;
      const items = box.current.querySelectorAll('a[href],button');
      const first = items[0]; const last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; before?.focus?.(); };
  }, [onClose]);

  const perks = [
    [Percent, t('refPromo.perk1', 'Your clients get {{n}}% off their first purchase', { n: REF_DISCOUNT })],
    [InfinityIcon, t('refPromo.perk2', 'No limit on how many businesses you refer')],
    [LineChart, t('refPromo.perk3', 'Track referrals and earnings on your dashboard')],
  ];
  const steps = [t('refPromo.step1', 'Join free'), t('refPromo.step2', 'Share your link'), t('refPromo.step3', 'Earn commission')];

  return (
    <div className="rp-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="rp-modal" role="dialog" aria-modal="true" aria-labelledby="rp-title" tabIndex={-1} ref={box}>
        <button type="button" className="rp-close" onClick={onClose} aria-label={t('refPromo.close', 'Close')}><X size={18} /></button>
        <div className="rp-side">
          <span className="rp-brand">Certify.cx<sup>™</sup></span>
          <Network />
          <p className="rp-offer"><b>{REF_DISCOUNT}%</b><span>{t('refPromo.offer', 'off for the businesses you refer')}</span></p>
        </div>
        <div className="rp-main">
          <p className="rp-eyebrow">{t('refPromo.eyebrow', 'Referral programme')}</p>
          <h2 id="rp-title">{t('refPromo.title', 'Refer a business. Earn commission.')}</h2>
          <p className="rp-lead">{t('refPromo.lead', 'Know a company that needs ISO certification? Introduce them to Certify.cx™ and get rewarded when they buy.')}</p>
          <ul className="rp-perks">
            {perks.map(([Icon, text]) => <li key={text}><span><Icon size={16} /></span>{text}</li>)}
          </ul>
          <ol className="rp-steps">{steps.map((s, i) => <li key={s}><i>{i + 1}</i>{s}</li>)}</ol>
          <Link to={REF_JOIN_PATH} className="rp-cta" onClick={onClose}>{t('refPromo.join', 'Become an Affiliate')} <ArrowRight size={18} /></Link>
          <div className="rp-links">
            <Link to={REF_INFO_PATH} onClick={onClose}>{t('refPromo.how', 'How it works')}</Link>
            <button type="button" onClick={onClose}>{t('refPromo.later', 'Maybe later')}</button>
          </div>
          <p className="rp-fine">{t('refPromo.fine', 'Commission is computed on net sales after discounts and paid after the referred client pays. Self-referrals are not permitted.')}</p>
        </div>
      </div>
    </div>
  );
}

export default function ReferralPromo() {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const { pathname } = useLocation();
  const [bannerClosed, setBannerClosed] = useState(() => snoozed(REF_BANNER_KEY, REF_BANNER_SNOOZE_DAYS));
  const [open, setOpen] = useState(false);

  const allowed = REF_PROMO_ENABLED && !loading && !user && !REF_SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  const showBanner = allowed && !bannerClosed;

  // Fixed headers read --rp-h to move down by the banner's height.
  useEffect(() => {
    if (!showBanner) return undefined;
    document.documentElement.classList.add('has-rp');
    return () => document.documentElement.classList.remove('has-rp');
  }, [showBanner]);

  useEffect(() => {
    if (!allowed || snoozed(REF_POPUP_KEY, REF_POPUP_SNOOZE_DAYS)) return undefined;
    const id = setTimeout(() => setOpen(true), REF_POPUP_DELAY_MS);
    return () => clearTimeout(id);
  }, [allowed]);

  const closePopup = useCallback(() => { setOpen(false); snooze(REF_POPUP_KEY); }, []);
  const closeBanner = () => { setBannerClosed(true); snooze(REF_BANNER_KEY); };

  if (!allowed) return null;
  return (
    <>
      {showBanner && (
        <div className="rp-banner" role="region" aria-label={t('refPromo.eyebrow', 'Referral programme')}>
          <Link to={REF_JOIN_PATH} className="rp-banner__link">
            <Gift size={16} className="rp-banner__icon" />
            <span className="rp-banner__text">
              <b>{t('refPromo.bannerTitle', 'Refer & earn')}</b>
              <span className="rp-banner__more">{t('refPromo.bannerText', 'Your referrals get {{n}}% off, you earn commission', { n: REF_DISCOUNT })}</span>
            </span>
            <span className="rp-banner__cta">{t('refPromo.bannerCta', 'Join now')} <ArrowRight size={14} /></span>
          </Link>
          <button type="button" className="rp-banner__x" onClick={closeBanner} aria-label={t('refPromo.close', 'Close')}><X size={15} /></button>
        </div>
      )}
      {open && <Popup onClose={closePopup} t={t} />}
    </>
  );
}
