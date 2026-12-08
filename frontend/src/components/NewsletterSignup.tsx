import { useState, type FormEvent } from 'react';

// Sign-up API in worker/src/subscribe.mjs (contract in worker/README.md). Each state is its own list with its own
// confirmation email, so picking several states sends one request (and one confirmation) per state. The consent
// sentence for a single state must match `consent` in worker/src/lists.mjs; bump the version in consentVersion()
// there if one changes. VITE_NEWSLETTER_ENDPOINT overrides the endpoint.
const ENDPOINT = (import.meta.env.VITE_NEWSLETTER_ENDPOINT as string | undefined) || 'https://permits-api.ryweller.com/api/subscribe';

export type NewsletterList = 'ca' | 'co' | 'wy';
const STATES: Array<{ list: NewsletterList; state: string; after: string }> = [
  { list: 'ca', state: 'California', after: 'New permits each week after the CalGEM update.' },
  { list: 'co', state: 'Colorado', after: 'Approved permits and spuds each week after the ECMC update.' },
  { list: 'wy', state: 'Wyoming', after: 'Approved APDs and spuds each week after the WOGCC update.' }
];

type Status = 'idle' | 'sending' | 'done' | 'error';

function consentSentence(lists: NewsletterList[]) {
  const names = STATES.filter((item) => lists.includes(item.list)).map((item) => item.state);
  const joined = names.length <= 2 ? names.join(' and ') : `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
  return `Email me a weekly summary of ${joined || 'state'} permit activity. Unsubscribe anytime.`;
}

/** Weekly email sign-up. `list` is checked to start; pass null to start with no state picked. */
export function NewsletterSignup({ list = 'ca' }: { list?: NewsletterList | null }) {
  const formId = list || 'all';
  const [lists, setLists] = useState<NewsletterList[]>(list ? [list] : []);
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState('');
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState<NewsletterList[]>([]);

  const toggle = (value: NewsletterList) =>
    setLists((current) => (current.includes(value) ? current.filter((item) => item !== value) : [...current, value]));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === 'sending' || !lists.length) return;
    setStatus('sending');
    setError('');
    const results = await Promise.all(
      lists.map(async (item) => {
        try {
          const response = await fetch(ENDPOINT, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: email.trim(), list: item, consent, source: location.pathname, website })
          });
          const body = (await response.json().catch(() => ({}))) as { error?: string };
          return { list: item, ok: response.ok, error: body.error || '' };
        } catch {
          return { list: item, ok: false, error: '' };
        }
      })
    );
    const ok = results.filter((result) => result.ok).map((result) => result.list);
    const failed = results.filter((result) => !result.ok);
    setSentTo(ok);
    if (!failed.length) {
      setStatus('done');
      return;
    }
    // Keep only the states that failed checked, so a retry doesn't resend the others.
    setLists(failed.map((result) => result.list));
    setError(failed.find((result) => result.error)?.error || '');
    setStatus('error');
  }

  const names = (values: NewsletterList[]) => STATES.filter((item) => values.includes(item.list)).map((item) => item.state).join(', ');

  return (
    <form className="space-y-2 border border-line bg-panel p-3" onSubmit={submit} aria-labelledby={`newsletter-title-${formId}`}>
      <h2 id={`newsletter-title-${formId}`} className="text-sm font-semibold text-slate-50">
        Weekly email
      </h2>
      {status === 'done' ? (
        <p className="text-sm text-slate-200" role="status">
          Check your inbox for {sentTo.length > 1 ? `${sentTo.length} confirmation emails (${names(sentTo)})` : 'the confirmation email'} and click
          the link to start.
        </p>
      ) : (
        <>
          <fieldset className="space-y-1">
            <legend className="mb-1 text-xs font-semibold text-slate-500">States</legend>
            {STATES.map((item) => (
              <label
                key={item.list}
                className={`flex cursor-pointer items-start gap-2 border px-2 py-1.5 transition ${
                  lists.includes(item.list) ? 'border-accent/70 bg-accent/5' : 'border-line hover:border-slate-500'
                }`}
              >
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent" checked={lists.includes(item.list)} onChange={() => toggle(item.list)} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-100">{item.state}</span>
                  <span className="block text-[11px] leading-4 text-slate-500">{item.after}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block text-xs font-semibold text-slate-500" htmlFor={`newsletter-email-${formId}`}>
            Email address
          </label>
          <input
            id={`newsletter-email-${formId}`}
            className="input mt-0"
            type="email"
            required
            autoComplete="email"
            placeholder="name@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label className="flex items-start gap-2 text-xs leading-5 text-slate-500">
            <input type="checkbox" className="mt-1" required checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            <span>{consentSentence(lists)}</span>
          </label>
          {/* Honeypot: hidden from people, filled by bots. */}
          <input
            type="text"
            name="website"
            tabIndex={-1}
            autoComplete="off"
            aria-hidden="true"
            className="absolute -left-[9999px] h-px w-px"
            value={website}
            onChange={(event) => setWebsite(event.target.value)}
          />
          <button
            className="button w-full disabled:cursor-not-allowed disabled:opacity-60"
            type="submit"
            disabled={status === 'sending' || !lists.length}
          >
            {status === 'sending' ? 'Subscribing' : lists.length ? 'Subscribe' : 'Pick a state'}
          </button>
          {status === 'error' && (
            <p className="text-xs text-danger" role="alert">
              {sentTo.length ? `Sent a confirmation for ${names(sentTo)}. ` : ''}
              {error || `Could not subscribe to ${names(lists)}. Check the address and try again.`}
            </p>
          )}
        </>
      )}
    </form>
  );
}
