import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Award, Briefcase, Building2, ChevronRight, Gift, HardHat, UserCheck } from 'lucide-react';
import AuthSwitch from '../../components/auth/AuthSwitch';
import { getStakeholderType, getStakeholderCopy } from '../../utils/stakeholderTypes';

// First step of "Sign Up": pick who you are (client / boss, 3 Dec 2026), in the order he listed them.
// Each choice opens the registration form for that account type. This is a first-time step only: someone with an account
// logs in and lands on their own dashboard (see SignUp.jsx and Login.jsx).
const CHOICES = [
  { id: 'client', Icon: Building2 },
  { id: 'consultancy', Icon: Briefcase },
  { id: 'auditor', Icon: UserCheck },
  { id: 'certification-body', Icon: Award },
  { id: 'referral', Icon: Gift },
  { id: 'contractor', Icon: HardHat },
];

export default function SignUpChooser() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();

  // Keep whatever the visitor arrived with (language, campaign tags) on the way to the form.
  const target = (id) => {
    const params = new URLSearchParams(searchParams);
    if (id === 'client') params.set('as', 'client'); else params.set('type', id);
    return `/signup?${params.toString()}`;
  };

  return (
    <div className="auth-form auth-choose">
      <h2 className="auth-form__title">{t('auth.createAccount')}</h2>
      <p className="auth-form__subtitle">{t('auth.chooseRole')}</p>

      <ul className="auth-choose__grid">
        {CHOICES.map(({ id, Icon }) => {
          const config = getStakeholderType(id);
          const copy = getStakeholderCopy(config, t);
          return (
            <li key={id}>
              <Link to={target(id)} className="auth-choose__card" style={{ '--choose': config.color }}>
                <span className="auth-choose__icon"><Icon size={20} /></span>
                <span className="auth-choose__text">
                  <b>{id === 'consultancy' ? t('auth.chooseConsultant') : copy.singularTitle}</b>
                  <small>{copy.description}</small>
                </span>
                <ChevronRight size={18} className="auth-choose__go" />
              </Link>
            </li>
          );
        })}
      </ul>

      <AuthSwitch to="/login" prompt={t('auth.alreadyMember')} label={t('auth.logInLink')} />
    </div>
  );
}
