import { useState, type InputHTMLAttributes, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const baseField =
  'w-full rounded-lg border border-base surface px-3 py-2 text-sm text-primary placeholder:text-muted focus:outline-none focus:border-accent-500 focus:ring-2 focus:ring-accent-500/20 transition-colors';

export function Input({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${baseField} ${className}`} {...props} />;
}

export interface PasswordInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  visible?: boolean;
  onToggleVisible?: () => void;
}

/** Password input with built-in accessible Eye / EyeOff visibility toggle. */
export function PasswordInput({
  className = '',
  visible: controlledVisible,
  onToggleVisible,
  ...props
}: PasswordInputProps) {
  const [uncontrolledVisible, setUncontrolledVisible] = useState(false);
  const isVisible = controlledVisible ?? uncontrolledVisible;
  const handleToggle = () => {
    if (onToggleVisible) {
      onToggleVisible();
    } else {
      setUncontrolledVisible((prev) => !prev);
    }
  };

  return (
    <div className="relative">
      <input
        type={isVisible ? 'text' : 'password'}
        className={`${baseField} pr-10 ${className}`}
        {...props}
      />
      <button
        type="button"
        onClick={handleToggle}
        aria-label={isVisible ? 'Hide password' : 'Show password'}
        aria-pressed={isVisible}
        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-600 dark:text-slate-500 dark:hover:text-slate-300 cursor-pointer focus-visible:outline-none focus-visible:text-accent-600"
      >
        {isVisible ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
      </button>
    </div>
  );
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`${baseField} ${className}`} {...props} />;
}

export function Select({ className = '', ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={`${baseField} cursor-pointer ${className}`} {...props} />
  );
}

export function Label({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="block text-xs font-medium text-secondary mb-1.5">
      {children}
    </label>
  );
}
