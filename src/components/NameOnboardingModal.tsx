import React, { useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight } from 'lucide-react';

interface NameOnboardingModalProps {
  reducedMotion?: boolean;
  animationsEnabled?: boolean;
  onSubmitName: (name: string) => void;
}

export const NameOnboardingModal: React.FC<NameOnboardingModalProps> = ({
  reducedMotion = false,
  animationsEnabled = true,
  onSubmitName,
}) => {
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const disableMotion = reducedMotion || !animationsEnabled;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = name.trim().replace(/\s+/g, ' ');
    if (!cleaned) {
      setError('Please enter your name to continue.');
      return;
    }
    onSubmitName(cleaned.slice(0, 60));
  };

  return (
    <motion.div
      initial={disableMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: disableMotion ? 0 : 0.28 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#03060C]/95 px-4 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-labelledby="strange11-name-title"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute h-72 w-72 rounded-full bg-cyan-500/12 blur-3xl"
      />

      <motion.form
        onSubmit={handleSubmit}
        initial={disableMotion ? false : { opacity: 0, y: 14, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: disableMotion ? 0 : 0.32, ease: [0.16, 1, 0.3, 1] }}
        className="relative w-full max-w-md rounded-2xl border border-slate-800/90 bg-[#070B13] p-7 sm:p-8 shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
      >
        <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-cyan-400">
          STRANGE 11
        </p>

        <h1
          id="strange11-name-title"
          className="mt-2 font-display text-2xl font-semibold tracking-tight text-white"
        >
          What should I call you?
        </h1>

        <div className="mt-5">
          <label htmlFor="operator-name-input" className="sr-only">
            Your name
          </label>
          <input
            id="operator-name-input"
            type="text"
            autoFocus
            autoComplete="name"
            maxLength={60}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (error) setError('');
            }}
            placeholder="Enter your name"
            className="w-full rounded-xl border border-slate-700/80 bg-[#04070E] px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none focus:ring-1 focus:ring-cyan-400/50 transition-colors"
          />
          {error && (
            <p className="mt-2 text-xs text-rose-400" role="alert">
              {error}
            </p>
          )}
        </div>

        <button
          type="submit"
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-medium text-white hover:bg-blue-500 transition-colors"
        >
          <span>Continue</span>
          <ArrowRight className="h-4 w-4" />
        </button>
      </motion.form>
    </motion.div>
  );
};
