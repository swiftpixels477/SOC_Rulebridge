/**
 * AuthCard — sign-in card for RuleBridge.
 *
 * Polished sign-in only (no sign-up mode): BV logo brand mark at top,
 * animated email + password fields, eye toggle, shake-on-error,
 * loading → success button states, all with motion/react.
 * Uses BV Crystalline tokens. No social buttons, no sign-up toggle.
 */
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { useTheme } from '@mui/material/styles';
import { crystallineTokens } from '../theme';

/* ------------------------------------------------------------------ types */

export interface AuthDetails {
  email: string;
  password: string;
}

export type AuthState = 'idle' | 'loading' | 'success' | 'error';

export interface AuthCardProps {
  /** Called when the form is submitted with valid fields. */
  onSubmit: (details: AuthDetails) => void | Promise<void>;
  /** Current async state — parent drives this so it can reset on route change. */
  state?: AuthState;
  /** Error message shown below the form (e.g. "Invalid email or password."). */
  errorMessage?: string;
}

/* ------------------------------------------------------------------ tokens */

function useTokens() {
  const theme = useTheme();
  const mode = theme.palette.mode as 'light' | 'dark';
  return crystallineTokens[mode];
}

/* ------------------------------------------------------------------ icons (inline SVG) */

function Icon({
  d,
  size = 20,
  className,
}: {
  d: string | string[];
  size?: number;
  className?: string;
}) {
  const paths = Array.isArray(d) ? d : [d];
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.75}
      strokeLinecap='round'
      strokeLinejoin='round'
      aria-hidden='true'
      focusable='false'
      className={className}
    >
      {paths.map((p, i) => (
        <path key={i} d={p} />
      ))}
    </svg>
  );
}

const MAIL_D =
  'M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z M22 6l-10 7L2 6';
const LOCK_D = [
  'M19 11H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2z',
  'M7 11V7a5 5 0 0 1 10 0v4',
];
const EYE_D = [
  'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z',
  'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
];
const EYE_OFF_D = [
  'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24',
  'M1 1l22 22',
];
const CHECK_D = 'M20 6L9 17l-5-5';
const ARROW_RIGHT_D = 'M5 12h14 M12 5l7 7-7 7';
const ALERT_D = [
  'M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
  'M12 9v4 M12 17h.01',
];

/* ------------------------------------------------------------------ animated logo header */

function CardHeader({ reduce }: { reduce: boolean }) {
  const t = useTokens();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      {/* logo — tilts on hover */}
      <motion.div
        whileHover={reduce ? {} : { rotate: 6, scale: 1.05 }}
        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
      >
        {/* BV logo — light/dark swap via CSS classes, same as Logo.tsx */}
        <span style={{ width: 120, height: 48, display: 'block', position: 'relative' }}>
          <img
            className='logo-light'
            src='/brand/bureauveritas_logo_light.png'
            alt='Bureau Veritas'
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
          />
          <img
            className='logo-dark'
            src='/brand/bureauveritas_logo_dark.png'
            alt='Bureau Veritas'
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'contain',
              position: 'absolute',
              inset: 0,
            }}
          />
        </span>
      </motion.div>

      {/* title */}
      <div style={{ textAlign: 'center' }}>
        <h1
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 800,
            letterSpacing: '-0.5px',
            color: t['color-text-heading'],
            lineHeight: 1.3,
          }}
        >
          Sign in to RuleBridge
        </h1>
        <p
          style={{
            margin: '6px 0 0',
            fontSize: 14,
            color: t['color-text-muted'],
            lineHeight: 1.5,
          }}
        >
          Use your analyst account to continue.
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ pill field */

interface PillFieldProps {
  id: string;
  label: string;
  type: InputHTMLAttributes<HTMLInputElement>['type'];
  value: string;
  onChange: (v: string) => void;
  autoComplete?: string;
  error?: string;
  maxLength?: number;
  icon: ReactNode;
  trailing?: ReactNode;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  reduce: boolean;
}

function PillField({
  id,
  label,
  type,
  value,
  onChange,
  autoComplete,
  error,
  maxLength,
  icon,
  trailing,
  inputRef,
  reduce,
}: PillFieldProps) {
  const t = useTokens();
  const [focused, setFocused] = useState(false);
  const filled = value.length > 0;

  // border style: focused = brand ring, filled+blurred = thin gray stroke, default = none
  const borderColor = focused
    ? t['color-brand-indigo']
    : filled && !focused
      ? t['color-border']
      : 'transparent';
  const boxShadow = focused
    ? `0 0 0 3px ${t['color-focus-ring']}`
    : error
      ? `0 0 0 1.5px ${t['color-danger']}`
      : filled && !focused
        ? 'none'
        : 'none';
  const bg = focused || !filled ? t['color-input-bg'] : '#ffffff';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label
        htmlFor={id}
        style={{
          fontSize: 11,
          fontWeight: 700,
          letterSpacing: '2.2px',
          textTransform: 'uppercase',
          color: t['color-text'],
        }}
      >
        {label}
      </label>

      {/* shake wrapper — driven by error key */}
      <motion.div
        key={error ? `err-${id}` : `ok-${id}`}
        animate={error && !reduce ? { x: [0, -8, 8, -5, 5, -2, 2, 0] } : { x: 0 }}
        transition={{ duration: 0.4, ease: 'easeInOut' }}
      >
        <div
          style={{
            position: 'relative',
            display: 'flex',
            alignItems: 'center',
            borderRadius: 999,
            border: `1.5px solid ${borderColor}`,
            boxShadow,
            background: bg,
            transition: reduce
              ? 'none'
              : 'border-color 0.15s ease, box-shadow 0.18s ease, background 0.15s ease',
          }}
        >
          {/* leading icon */}
          <span
            style={{
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 14,
              color: focused ? t['color-brand-indigo'] : t['color-text-muted'],
              transition: reduce ? 'none' : 'color 0.15s ease',
              flexShrink: 0,
            }}
          >
            {icon}
          </span>

          <input
            ref={inputRef}
            id={id}
            name={id}
            type={type}
            value={value}
            autoComplete={autoComplete}
            maxLength={maxLength}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            style={{
              flex: 1,
              minWidth: 0,
              border: 'none',
              outline: 'none',
              background: 'transparent',
              padding: '12px 10px',
              fontSize: 15,
              color: t['color-text'],
              fontFamily: 'inherit',
            }}
          />

          {/* trailing slot (eye button, check, etc.) */}
          {trailing && (
            <span style={{ display: 'flex', alignItems: 'center', paddingRight: 8, flexShrink: 0 }}>
              {trailing}
            </span>
          )}
        </div>
      </motion.div>

      {/* error message — slides open */}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={`${id}-error`}
            role='alert'
            initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            style={{
              margin: 0,
              fontSize: 12,
              color: t['color-danger'],
              overflow: 'hidden',
            }}
          >
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ------------------------------------------------------------------ eye button */

function EyeButton({
  visible,
  onToggle,
  reduce,
}: {
  visible: boolean;
  onToggle: () => void;
  reduce: boolean;
}) {
  const t = useTokens();
  return (
    <button
      type='button'
      aria-label={visible ? 'Hide password' : 'Show password'}
      onClick={onToggle}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        width: 36,
        height: 36,
        borderRadius: '50%',
        border: 'none',
        background: 'transparent',
        cursor: 'pointer',
        color: t['color-text-muted'],
        padding: 0,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      <AnimatePresence initial={false} mode='popLayout'>
        <motion.span
          key={visible ? 'on' : 'off'}
          initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: -15 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6, rotate: 15 }}
          transition={{ duration: reduce ? 0 : 0.18 }}
          style={{ display: 'flex', position: 'absolute' }}
        >
          <Icon d={visible ? EYE_OFF_D : EYE_D} size={18} />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}

/* ------------------------------------------------------------------ submit button */

type BtnState = 'idle' | 'loading' | 'success' | 'error';

function SubmitButton({ state, reduce }: { state: BtnState; reduce: boolean }) {
  const t = useTokens();

  const bgMap: Record<BtnState, string> = {
    idle: t['color-btn-primary-bg'],
    loading: t['color-btn-primary-bg'],
    success: t['color-btn-success-bg'],
    error: t['color-btn-primary-bg'],
  };

  const label = state === 'loading' ? 'Signing in…' : state === 'success' ? 'Signed in' : 'Sign in';

  return (
    <motion.button
      type='submit'
      disabled={state === 'loading' || state === 'success'}
      whileHover={state === 'idle' && !reduce ? { scale: 1.015 } : {}}
      whileTap={state === 'idle' && !reduce ? { scale: 0.975 } : {}}
      style={{
        width: '100%',
        minHeight: 48,
        borderRadius: 999,
        border: 'none',
        background: bgMap[state],
        color: state === 'success' ? t['color-btn-success-text'] : t['color-btn-primary-text'],
        fontSize: 15,
        fontWeight: 700,
        fontFamily: 'inherit',
        cursor: state === 'idle' ? 'pointer' : 'default',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        transition: reduce ? 'none' : 'background 0.25s ease',
        overflow: 'hidden',
        position: 'relative',
      }}
    >
      <AnimatePresence mode='popLayout' initial={false}>
        {state === 'loading' ? (
          <motion.span
            key='loading'
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <Spinner size={18} color='currentColor' />
            Signing in
            <WaveDots />
          </motion.span>
        ) : state === 'success' ? (
          <motion.span
            key='success'
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduce ? 0 : 0.25, type: 'spring', stiffness: 300 }}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <Icon d={CHECK_D} size={18} />
            {label}
          </motion.span>
        ) : (
          <motion.span
            key='idle'
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 12 }}
            transition={{ duration: reduce ? 0 : 0.2 }}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            {label}
            <motion.span
              animate={!reduce ? { x: [0, 3, 0] } : {}}
              transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut', delay: 0.5 }}
            >
              <Icon d={ARROW_RIGHT_D} size={18} />
            </motion.span>
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/* ------------------------------------------------------------------ spinner */

function Spinner({ size = 20, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox='0 0 24 24'
      fill='none'
      aria-hidden='true'
      style={{ animation: 'rb-spin 0.8s linear infinite' }}
    >
      <style>{`@keyframes rb-spin { to { transform: rotate(360deg); } }`}</style>
      <circle cx='12' cy='12' r='9' stroke={color} strokeWidth='2.5' strokeOpacity='0.25' />
      <path d='M12 3a9 9 0 0 1 9 9' stroke={color} strokeWidth='2.5' strokeLinecap='round' />
    </svg>
  );
}

/* three waving dots */
function WaveDots() {
  return (
    <span style={{ display: 'inline-flex', gap: 2, alignItems: 'center' }}>
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          animate={{ y: [0, -4, 0] }}
          transition={{ duration: 0.7, repeat: Infinity, delay: i * 0.12, ease: 'easeInOut' }}
          style={{
            display: 'inline-block',
            width: 4,
            height: 4,
            borderRadius: '50%',
            background: 'currentColor',
          }}
        />
      ))}
    </span>
  );
}

/* ------------------------------------------------------------------ forgot password */

function ForgotLink({ t }: { t: Record<string, string> }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <a
        href='#forgot'
        onClick={(e) => e.preventDefault()}
        style={{
          fontSize: 13,
          color: t['color-link'],
          textDecoration: 'none',
          borderBottom: `1px solid transparent`,
          transition: 'border-color 0.15s ease',
        }}
        onMouseEnter={(e) => ((e.target as HTMLElement).style.borderBottomColor = t['color-link'])}
        onMouseLeave={(e) => ((e.target as HTMLElement).style.borderBottomColor = 'transparent')}
      >
        Forgot password?
      </a>
    </div>
  );
}

/* ------------------------------------------------------------------ divider */

function Divider({ t }: { t: Record<string, string> }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        color: t['color-text-muted'],
        fontSize: 12,
      }}
    >
      <div style={{ flex: 1, height: 1, background: t['color-border'] }} />
      <span>or continue with</span>
      <div style={{ flex: 1, height: 1, background: t['color-border'] }} />
    </div>
  );
}

/* ------------------------------------------------------------------ SSO buttons (GitHub only) */

function SsoButton({
  icon,
  label,
  onClick,
  t,
  reduce,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  t: Record<string, string>;
  reduce: boolean;
}) {
  return (
    <motion.button
      type='button'
      onClick={onClick}
      whileHover={reduce ? {} : { y: -2, boxShadow: `0 6px 20px ${t['color-shadow-md']}` }}
      whileTap={reduce ? {} : { scale: 0.97 }}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        width: '100%',
        height: 44,
        borderRadius: 999,
        border: `1.5px solid ${t['color-border']}`,
        background: t['color-card-opaque'],
        color: t['color-text'],
        fontSize: 14,
        fontWeight: 600,
        fontFamily: 'inherit',
        cursor: 'pointer',
      }}
    >
      {icon}
      {label}
    </motion.button>
  );
}

function GitHubIcon() {
  return (
    <svg width={18} height={18} viewBox='0 0 24 24' fill='currentColor' aria-hidden='true'>
      <path d='M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.531 1.032 1.531 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2z' />
    </svg>
  );
}

/* ------------------------------------------------------------------ main card */

export function AuthCard({ onSubmit, state = 'idle', errorMessage }: AuthCardProps) {
  const t = useTokens();
  const reduce = useReducedMotion() ?? false;

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});

  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (state === 'loading' || state === 'success') return;

    const next: typeof fieldErrors = {};
    if (!email.trim()) next.email = 'Enter your email address.';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      next.email = 'Enter a valid email like name@example.com.';
    if (!password) next.password = 'Enter your password.';

    setFieldErrors(next);
    if (next.email) {
      emailRef.current?.focus();
      return;
    }
    if (next.password) {
      passwordRef.current?.focus();
      return;
    }

    onSubmit({ email: email.trim(), password });
  };

  return (
    <motion.div
      initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0 : 0.35, ease: [0.16, 1, 0.3, 1] }}
      style={{
        background: t['color-card-opaque'],
        border: `1px solid ${t['color-card-border']}`,
        borderRadius: 20,
        padding: '36px 32px 32px',
        boxShadow: `0 25px 50px -12px ${t['color-shadow-lg']}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 24,
      }}
    >
      {/* header: logo + title */}
      <CardHeader reduce={reduce} />

      {/* form */}
      <form
        onSubmit={handleSubmit}
        noValidate
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        {/* server error */}
        <AnimatePresence initial={false}>
          {state === 'error' && errorMessage && (
            <motion.div
              initial={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: reduce ? 0 : 0.2 }}
              role='alert'
              style={{
                overflow: 'hidden',
                borderRadius: 10,
                background: t['color-error-bg'],
                border: `1px solid ${t['color-error-border']}`,
                padding: '10px 14px',
                fontSize: 13,
                color: t['color-error-text-dark'],
                display: 'flex',
                gap: 8,
                alignItems: 'flex-start',
              }}
            >
              <Icon d={ALERT_D} size={16} />
              {errorMessage}
            </motion.div>
          )}
        </AnimatePresence>

        {/* email */}
        <PillField
          id='email'
          label='Email'
          type='email'
          value={email}
          onChange={(v) => {
            setEmail(v);
            if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: undefined }));
          }}
          autoComplete='username'
          error={fieldErrors.email}
          maxLength={254}
          inputRef={emailRef}
          reduce={reduce}
          icon={<Icon d={MAIL_D} size={18} />}
          trailing={
            email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? (
              <motion.span
                initial={reduce ? { opacity: 0 } : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 400, damping: 18 }}
                style={{ color: t['color-success-icon'], display: 'flex' }}
              >
                <Icon d={CHECK_D} size={16} />
              </motion.span>
            ) : null
          }
        />

        {/* password */}
        <PillField
          id='password'
          label='Password'
          type={showPassword ? 'text' : 'password'}
          value={password}
          onChange={(v) => {
            setPassword(v);
            if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: undefined }));
          }}
          autoComplete='current-password'
          error={fieldErrors.password}
          maxLength={128}
          inputRef={passwordRef}
          reduce={reduce}
          icon={<Icon d={LOCK_D} size={18} />}
          trailing={
            <EyeButton
              visible={showPassword}
              onToggle={() => setShowPassword((p) => !p)}
              reduce={reduce}
            />
          }
        />

        {/* forgot password */}
        <ForgotLink t={t} />

        {/* submit */}
        <SubmitButton state={state} reduce={reduce} />
      </form>

      {/* divider + GitHub SSO */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Divider t={t} />
        <SsoButton
          icon={<GitHubIcon />}
          label='Continue with GitHub'
          t={t}
          reduce={reduce}
          onClick={() => {
            /* no-op: extend later */
          }}
        />
      </div>

      {/* footer */}
      <p
        style={{
          margin: 0,
          textAlign: 'center',
          fontSize: 12,
          color: t['color-text-muted'],
        }}
      >
        © Bureau Veritas {new Date().getFullYear()}
      </p>
    </motion.div>
  );
}
