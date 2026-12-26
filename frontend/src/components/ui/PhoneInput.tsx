import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { COUNTRIES, DEFAULT_COUNTRY_ISO, getCountryByIso } from '../../utils/countries';

interface PhoneInputProps {
  label?: string;
  countryIso: string;
  onCountryChange: (iso: string) => void;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  error?: string;
  required?: boolean;
  disabled?: boolean;
}

/**
 * International phone input with searchable country-code dropdown.
 * Defaults to Ethiopia (+251) and shows an example format hint per country.
 */
export function PhoneInput({
  label = 'Phone',
  countryIso = DEFAULT_COUNTRY_ISO,
  onCountryChange,
  value,
  onChange,
  onBlur,
  error,
  required,
  disabled,
}: PhoneInputProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const inputId = useId();

  const selected = getCountryByIso(countryIso);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    if (open) {
      document.addEventListener('mousedown', onOutside);
      window.setTimeout(() => searchRef.current?.focus(), 0);
    }
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.dial.includes(q) ||
        c.iso.toLowerCase().includes(q),
    );
  }, [query]);

  return (
    <div className="w-full" ref={wrapperRef}>
      {label && (
        <label htmlFor={inputId} className="mb-1 block text-xs font-semibold text-gray-700">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}

      <div
        className={`relative flex rounded-lg border bg-white transition-shadow focus-within:ring-2 ${
          error
            ? 'border-red-400 focus-within:border-red-500 focus-within:ring-red-100'
            : 'border-gray-300 focus-within:border-blue-500 focus-within:ring-blue-100'
        } ${disabled ? 'bg-gray-50 opacity-70' : ''}`}
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`Select country code, currently ${selected.name} ${selected.dial}`}
          className="flex shrink-0 items-center gap-1.5 rounded-l-lg border-r border-gray-200 bg-gray-50 px-2.5 py-2 text-sm text-gray-800 hover:bg-gray-100 focus:outline-none"
        >
          <span className="text-base leading-none">{selected.flag}</span>
          <span className="font-mono text-xs font-semibold text-gray-700">{selected.dial}</span>
          <span className="text-[10px] text-gray-400">▾</span>
        </button>

        <input
          id={inputId}
          type="tel"
          inputMode="tel"
          disabled={disabled}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onBlur={onBlur}
          placeholder={selected.example}
          aria-invalid={!!error}
          className="min-w-0 flex-1 rounded-r-lg px-3 py-2 text-sm text-gray-900 outline-none placeholder:text-gray-400 disabled:bg-gray-50"
        />

        {open && (
          <div className="absolute left-0 top-full z-50 mt-1 w-72 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
            <div className="border-b border-gray-100 p-2">
              <input
                ref={searchRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search country or dial code…"
                className="w-full rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
            <ul role="listbox" className="max-h-56 overflow-y-auto py-1">
              {filtered.length === 0 ? (
                <li className="px-3 py-3 text-center text-xs text-gray-400">
                  No matching country
                </li>
              ) : (
                filtered.map((c) => {
                  const isSelected = c.iso === selected.iso;
                  return (
                    <li key={c.iso}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => {
                          onCountryChange(c.iso);
                          setOpen(false);
                          setQuery('');
                        }}
                        className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs transition-colors hover:bg-blue-50 ${
                          isSelected ? 'bg-blue-50 font-semibold text-blue-700' : 'text-gray-700'
                        }`}
                      >
                        <span className="text-base leading-none">{c.flag}</span>
                        <span className="flex-1 truncate">{c.name}</span>
                        <span className="font-mono text-[11px] text-gray-500">{c.dial}</span>
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        )}
      </div>

      {error ? (
        <p className="mt-1 text-xs text-red-500">{error}</p>
      ) : (
        <p className="mt-1 text-[11px] text-gray-400">
          Format: {selected.dial} {selected.example}
        </p>
      )}
    </div>
  );
}
