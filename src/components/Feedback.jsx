import { AlertCircle, CheckCircle2, Info } from 'lucide-react';

export function ErrorBanner({ children }) {
  if (!children) return null;
  return <div className="feedback feedback-error"><AlertCircle size={17} /><span>{children}</span></div>;
}

export function SuccessBanner({ children }) {
  if (!children) return null;
  return <div className="feedback feedback-success"><CheckCircle2 size={17} /><span>{children}</span></div>;
}

export function InfoBanner({ children }) {
  if (!children) return null;
  return <div className="feedback feedback-info"><Info size={17} /><span>{children}</span></div>;
}

export function useFormState() {
  return { initial: '', reset: () => '' };
}