import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BellRing, CheckCircle2, Clock } from 'lucide-react';
import Modal from './ui/Modal';
import { Input, Button } from './ui/FormElements';
import { apiPost } from '../lib/apiClient';
import { COMING_SOON_EVENT } from '../config/comingSoon';
import './ComingSoonModal.css';

// "Online payment is coming soon" popup with a "notify me" email box. Mounted once in App.jsx.
// The email goes to the admins through the existing book-consultation action; they send the go-live alert.
export default function ComingSoonModal() {
  const { t } = useTranslation();
  const [product, setProduct] = useState(null);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const open = (e) => {
      setProduct(e.detail?.product || '');
      setError('');
      setDone(false);
    };
    window.addEventListener(COMING_SOON_EVENT, open);
    return () => window.removeEventListener(COMING_SOON_EVENT, open);
  }, []);

  const close = useCallback(() => setProduct(null), []);

  const submit = async (e) => {
    e.preventDefault();
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) { setError(t('comingSoon.errEmail')); return; }
    setError('');
    setBusy(true);
    try {
      await apiPost('/api/checkout', {
        action: 'book-consultation',
        contact: {
          name: value.split('@')[0],
          email: value,
          message: `PAYMENT LAUNCH ALERT: please email me when online payment is live. Product: ${product || 'not specified'}`,
          isoInterest: product || '',
        },
      });
      setDone(true);
    } catch (err) {
      setError(err?.message || t('comingSoon.errGeneric'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={product !== null} onClose={close} title={t('comingSoon.title')} size="sm">
      <div className="coming-soon">
        {done ? (
          <>
            <CheckCircle2 size={52} className="coming-soon__icon coming-soon__icon--done" />
            <h3>{t('comingSoon.doneTitle')}</h3>
            <p>{t('comingSoon.doneBody')}</p>
            <Button variant="primary" fullWidth onClick={close}>{t('comingSoon.close')}</Button>
          </>
        ) : (
          <>
            <Clock size={52} className="coming-soon__icon" />
            <h3>{t('comingSoon.heading')}</h3>
            <p>{t('comingSoon.body')}</p>
            <form onSubmit={submit} noValidate>
              <Input id="coming-soon-email" type="email" label={t('comingSoon.email')} value={email} onChange={(e) => setEmail(e.target.value)} />
              {error && <div className="coming-soon__error">{error}</div>}
              <Button type="submit" variant="primary" fullWidth loading={busy}><BellRing size={16} /> {t('comingSoon.notify')}</Button>
            </form>
          </>
        )}
      </div>
    </Modal>
  );
}
