'use client';

import { useState } from 'react';
import { Check, Cross, Dash } from '../Icons';

interface CheckLine { label: string; state: 'pass' | 'fail' | 'unknown'; detail: string }
interface Result { verdict: 'eligible' | 'not-eligible' | 'unknown'; summary: string; checks: CheckLine[] }

const ICON = { pass: Check, fail: Cross, unknown: Dash };
const TONE = { pass: 'text-green', fail: 'text-[#ff8d7a]', unknown: 'text-muted' };

/** Public check: paste any wallet address. Nothing is connected and nothing is signed. */
export function EligibilityChecker() {
  const [wallet, setWallet] = useState('');
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState('');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const address = wallet.trim();
    if (!address) {
      setError('Paste a Solana wallet address to check it.');
      setState('error');
      return;
    }
    setState('loading');
    setError('');
    try {
      const res = await fetch(`/api/eligibility?wallet=${encodeURIComponent(address)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? 'The check could not be completed. Try again in a moment.');
      setResult(body);
      setState('done');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The check could not be completed. Try again in a moment.');
      setState('error');
    }
  }

  return (
    <div>
      <form onSubmit={submit} className="flex flex-col gap-3 sm:flex-row" noValidate>
        <label htmlFor="wallet" className="sr-only">Solana wallet address</label>
        <input
          id="wallet"
          className="field font-mono text-[0.95rem]"
          placeholder="Solana wallet address"
          value={wallet}
          onChange={(e) => setWallet(e.target.value)}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={state === 'error'}
          aria-describedby="wallet-msg"
        />
        <button type="submit" className="btn btn-primary shrink-0 disabled:opacity-60" disabled={state === 'loading'}>
          {state === 'loading' ? 'Checking…' : 'Check wallet'}
        </button>
      </form>

      <div id="wallet-msg" aria-live="polite" className="mt-5">
        {state === 'error' && <p className="text-[0.98rem] text-[#ff8d7a]">{error}</p>}
        {state === 'idle' && <p className="text-[0.95rem] text-muted">You do not need to connect a wallet. The check reads public chain data only.</p>}
        {state === 'done' && result && (
          <div>
            <p className={`text-[1.2rem] font-medium ${result.verdict === 'eligible' ? 'text-green' : 'text-white'}`}>{result.summary}</p>
            <ul className="mt-4 border-t border-line">
              {result.checks.map((c) => {
                const Icon = ICON[c.state];
                return (
                  <li key={c.label} className="flex gap-3.5 border-b border-line py-3.5">
                    <Icon className={`mt-0.5 shrink-0 ${TONE[c.state]}`} />
                    <div>
                      <p className="text-white">{c.label}</p>
                      <p className="mt-0.5 text-[0.93rem] leading-relaxed text-muted">{c.detail}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
