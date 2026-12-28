import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Upload, CheckCircle2, Loader2 } from 'lucide-react';

// After a bank transfer the buyer sends a screenshot (or PDF) of the payment so the team can confirm it faster.
// Works for guests too (no login): the order id is the key. Photos are shrunk in the browser first, so a phone
// screenshot always fits the 3 MB limit the server enforces.
const MAX_BYTES = 3 * 1024 * 1024;
const MAX_SIDE = 1800;

function toBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('read'));
    r.readAsDataURL(blob);
  });
}

async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bmp.width * scale);
  canvas.height = Math.round(bmp.height * scale);
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('shrink'))), 'image/jpeg', 0.85));
}

export default function PaymentProofUpload({ applicationIds }) {
  const { t } = useTranslation();
  const input = useRef(null);
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(0);
  const [error, setError] = useState('');

  const pick = (e) => {
    setError('');
    const f = e.target.files?.[0] || null;
    if (!f) { setFile(null); return; }
    const okType = /^image\/(jpeg|png|webp)$/.test(f.type) || f.type === 'application/pdf';
    if (!okType) { setFile(null); setError(t('payment.proofErrType', 'Please choose a screenshot (JPG, PNG, WEBP) or a PDF.')); return; }
    if (f.type === 'application/pdf' && f.size > MAX_BYTES) { setFile(null); setError(t('payment.proofErrSize', 'This PDF is over 3 MB. Please send a smaller file or a screenshot.')); return; }
    setFile(f);
  };

  const send = async () => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      const blob = file.type === 'application/pdf' ? file : await shrinkImage(file);
      if (blob.size > MAX_BYTES) throw new Error(t('payment.proofErrSize', 'This file is over 3 MB. Please send a smaller file.'));
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'upload-payment-proof', applicationIds, data: await toBase64(blob) }),
      });
      let body = {};
      try { body = await res.json(); } catch { /* non-JSON error page */ }
      if (!res.ok) throw new Error(body.error || t('payment.proofErrGeneric', 'Could not send the file. Please try again.'));
      setSent((n) => n + 1);
      setFile(null);
      if (input.current) input.current.value = '';
    } catch (err) {
      setError(err.message || t('payment.proofErrGeneric', 'Could not send the file. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: 12, padding: '16px 18px', margin: '0 0 16px' }}>
      <h3 style={{ margin: '0 0 4px', fontSize: '0.95rem', color: '#1e3a8a' }}>{t('payment.proofTitle', 'Step 2: send your payment screenshot')}</h3>
      <p style={{ margin: '0 0 12px', fontSize: '0.85rem', color: '#334155', lineHeight: 1.5 }}>
        {t('payment.proofHelp', 'After you pay, upload a screenshot or PDF of the bank receipt. We will check it and confirm your order.')}
      </p>

      {sent > 0 && (
        <p role="status" style={{ display: 'flex', gap: 8, alignItems: 'center', margin: '0 0 12px', color: '#166534', background: '#dcfce7', borderRadius: 8, padding: '8px 12px', fontSize: '0.85rem' }}>
          <CheckCircle2 size={16} /> {t('payment.proofDone', 'Thank you. We received your proof and will confirm your payment shortly.')}
        </p>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={pick} aria-label={t('payment.proofChoose', 'Choose screenshot or PDF')} style={{ fontSize: '0.85rem', maxWidth: '100%' }} />
        <button
          type="button"
          onClick={send}
          disabled={!file || busy}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '9px 16px', borderRadius: 10, border: 'none', background: !file || busy ? '#94a3b8' : '#1d4ed8', color: '#fff', fontWeight: 600, cursor: !file || busy ? 'not-allowed' : 'pointer' }}
        >
          {busy ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
          {busy ? t('payment.proofSending', 'Sending...') : sent > 0 ? t('payment.proofAnother', 'Send another file') : t('payment.proofSend', 'Send payment proof')}
        </button>
      </div>
      {error && <p role="alert" style={{ margin: '10px 0 0', color: '#b91c1c', fontSize: '0.85rem' }}>{error}</p>}
    </div>
  );
}
