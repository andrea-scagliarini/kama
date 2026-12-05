import React, { useState } from 'react';
import { ResolvedTheme, ThemePreference } from '../hooks/useTheme';
import { CheckIcon, MonitorIcon, MoonIcon, SunIcon } from './Icons';

interface ThemeToggleProps {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  onSelectPreference: (pref: ThemePreference) => void;
}

const OPTIONS: {
  id: ThemePreference;
  label: string;
  Icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'light', label: 'Tema Chiaro', Icon: SunIcon },
  { id: 'dark', label: 'Tema Scuro', Icon: MoonIcon },
  { id: 'system', label: 'Sistema', Icon: MonitorIcon },
];

const ThemeToggle: React.FC<ThemeToggleProps> = ({
  preference,
  resolvedTheme,
  onSelectPreference,
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          resolvedTheme === 'dark'
            ? 'Cambia tema (attualmente scuro)'
            : 'Cambia tema (attualmente chiaro)'
        }
        aria-expanded={open}
        title="Tema Chiaro / Scuro"
        className="p-2 rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/80 bg-white transition-colors btn-tactile focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        {resolvedTheme === 'dark' ? (
          <MoonIcon className="w-4 h-4 text-indigo-400" />
        ) : (
          <SunIcon className="w-4 h-4 text-amber-500" />
        )}
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-20"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="menu"
            aria-label="Selezione tema"
            className="absolute right-0 mt-2 w-44 bg-white rounded-xl border border-slate-200 shadow-xl z-30 p-1.5 animate-modal-in"
          >
            {OPTIONS.map(({ id, label, Icon }) => {
              const active = preference === id;
              return (
                <button
                  key={id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSelectPreference(id);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                    active
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{label}</span>
                  </span>
                  {active && <CheckIcon className="w-3.5 h-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default ThemeToggle;
