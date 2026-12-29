import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock, X } from 'lucide-react';
import { BRAND_NAME, CHEF_HEAD_RED_URL } from '../constants';

interface PasswordModalProps {
  open: boolean;
  onClose: () => void;
  onVerify: (inputPassword: string) => Promise<boolean> | boolean;
}

export function PasswordModal({ open, onClose, onVerify }: PasswordModalProps) {
  const [value, setValue] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [inputLocked, setInputLocked] = useState(true);

  useEffect(() => {
    if (open) {
      setValue('');
      setError('');
      setShowPassword(false);
      setSubmitting(false);
      setInputLocked(true);
    }
  }, [open]);

  if (!open) return null;

  const handleClose = () => {
    setValue('');
    setError('');
    setShowPassword(false);
    setSubmitting(false);
    setInputLocked(true);
    onClose();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const ok = await onVerify(value);
      if (ok) {
        setValue('');
        setError('');
        setShowPassword(false);
      } else {
        setError('Şifrə yanlışdır. Yenidən cəhd edin.');
        setShakeKey((k) => k + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/55 p-4 backdrop-blur-[2px]"
      onClick={handleClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="password-modal-title"
    >
      <div
        key={shakeKey}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl animate-modal-in ${
          error ? 'animate-shake' : ''
        }`}
      >
        <button
          type="button"
          onClick={handleClose}
          aria-label="Bağla"
          className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-lg text-[#6B5F5D] transition-colors hover:bg-[#FAF8F7] hover:text-[#1A1413]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="mb-5 flex flex-col items-center text-center">
          <img
            src={CHEF_HEAD_RED_URL}
            alt={BRAND_NAME}
            referrerPolicy="no-referrer"
            className="mb-3 h-16 w-16 object-contain mix-blend-multiply"
          />
          <h2
            id="password-modal-title"
            className="font-display text-xl font-bold text-[#1A1413]"
          >
            Şifrənizi daxil edin
          </h2>
        </div>

        <form onSubmit={handleSubmit} autoComplete="off" className="space-y-4">
          <div className="relative">
            <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B5F5D]" />
            <input
              type={showPassword ? 'text' : 'password'}
              name="profile_gate_pin"
              id="profile_gate_pin"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              data-lpignore="true"
              data-1p-ignore="true"
              data-form-type="other"
              readOnly={inputLocked}
              onPointerDown={() => setInputLocked(false)}
              onTouchStart={() => setInputLocked(false)}
              onKeyDown={() => setInputLocked(false)}
              onFocus={() => {
                // Keep empty if browser attempted to autofill prior to user interaction
                if (inputLocked) {
                  setValue('');
                }
              }}
              value={value}
              onChange={(e) => {
                setInputLocked(false);
                setValue(e.target.value);
                if (error) setError('');
              }}
              placeholder="Şifrənizi daxil edin"
              className="w-full rounded-lg border border-[#E2D8D5] bg-[#FAF8F7] py-3 pl-10 pr-11 text-sm font-medium text-[#1A1413] outline-none transition-colors focus:border-[#C81D11] focus:bg-white focus:ring-2 focus:ring-[#C81D11]/15"
            />
            <button
              type="button"
              onClick={() => setShowPassword((s) => !s)}
              aria-label={showPassword ? 'Şifrəni gizlət' : 'Şifrəni göstər'}
              className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[#6B5F5D] hover:bg-[#ECE4E2] hover:text-[#1A1413]"
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>

          {error && (
            <p className="text-xs font-semibold text-[#C81D11]" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={handleClose}
              className="min-h-[44px] flex-1 rounded-lg border border-[#E2D8D5] px-4 py-2.5 text-sm font-semibold text-[#1A1413] transition-colors hover:bg-[#FAF8F7]"
            >
              Ləğv et
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[44px] flex-1 rounded-lg bg-[#C81D11] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#9E140B] active:scale-[0.98] disabled:opacity-60"
            >
              {submitting ? 'Yoxlanılır...' : 'Daxil ol'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
