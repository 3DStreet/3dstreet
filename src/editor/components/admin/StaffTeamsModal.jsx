/**
 * StaffTeamsModal: the staff page for teams (docs/orgs.md#staff-page),
 * opened from the URL hash:
 *
 *   https://3dstreet.app/#admin/teams
 *
 * Lists every team with its terms, renewal contract and wallet, and lets staff
 * create a team, change its terms (plan, seats or site license, storage,
 * domains, status), its renewal & contract reference (paid-through,
 * auto-renew, billing contact, contract URL) and its token budget, add tokens,
 * and run bulk transfers. Every change goes through a staff-only callable
 * (orgCreate, orgUpdate, orgUpdateContract, orgUpdateWallet, orgBulkTransfer);
 * the admin claim check here only hides the page. Staff-only, so its text is
 * English and not in the i18n catalogs.
 */

import { useCallback, useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { auth, functions } from '@shared/services/firebase';
import Modal from '@shared/components/Modal/Modal.jsx';
import { Button } from '@shared/components/Button';
import useStore from '@/store';
import { useAuthContext } from '@shared/contexts';
import { refreshMembershipStatus } from '@shared/api/orgs';

const HASH = '#admin/teams';
const ROLE_LABELS = {
  owner: 'Owner',
  admin: 'Manager',
  member: 'Member',
  viewer: 'Viewer'
};

// Price-first teams (docs/team-wallet.md#price). Mirrors the server's rules
// in public/functions/wallet-utils.js, which decide; the form only previews.
const LIST_PRICE_PER_SEAT_USD = { PRO: 84, MAX: 600 }; // a year
const TOKENS_PER_USD = 10; // pack price, $0.10 a token
const TOKEN_PRICE_USD = 1 / TOKENS_PER_USD;
const PERSONAL_TOKENS = { PRO: 100, MAX: 500 }; // a personal subscription's month
const STORAGE_GB_PER_SEAT = { PRO: 5, MAX: 25 };
const DEFAULT_TEAM_STORAGE_GB = 100;
const MAX_TOKEN_GRANT = 10000;
/** What an annual price buys each month at pack price. */
const tokensForPrice = (usdPrice) =>
  Math.floor(((usdPrice || 0) * TOKENS_PER_USD) / 12);
const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;
const num = (n) => Number(n || 0).toLocaleString('en-US');
const isOpenHash = () => (window.location.hash || '').toLowerCase() === HASH;
const call = async (name, data) =>
  (await httpsCallable(functions, name)(data)).data;

const S = {
  page: { width: 860, maxWidth: '100%', color: '#e5e7eb', fontSize: 13 },
  table: { width: '100%', borderCollapse: 'collapse', marginBottom: 16 },
  th: {
    textAlign: 'left',
    color: '#9ca3af',
    fontWeight: 500,
    padding: '4px 6px',
    borderBottom: '1px solid #333'
  },
  td: { padding: '6px', borderBottom: '1px solid #262626' },
  card: {
    border: '1px solid #2a2a2a',
    borderRadius: 8,
    padding: 16,
    marginBottom: 12,
    background: '#1b1b1b'
  },
  h: { fontSize: 15, fontWeight: 600, margin: '0 0 12px' },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '12px 16px',
    marginBottom: 12
  },
  label: {
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
    color: '#e5e7eb',
    fontWeight: 500
  },
  input: {
    background: '#111',
    color: '#e5e7eb',
    border: '1px solid #333',
    borderRadius: 4,
    padding: '7px 8px',
    fontSize: 13,
    fontWeight: 400,
    // Light native controls (the date picker's icon) on the dark inputs.
    colorScheme: 'dark'
  },
  // The editor hides native checkboxes (#aframeInspector, index.scss): these
  // are real ones.
  checkbox: {
    visibility: 'visible',
    appearance: 'auto',
    width: 16,
    height: 16,
    margin: 0,
    accentColor: '#7c3aed',
    cursor: 'pointer'
  },
  muted: { color: '#9ca3af', fontSize: 12, lineHeight: 1.4 },
  error: { color: '#fca5a5' },
  ok: { color: '#86efac' }
};

// Dates travel as ms; inputs use YYYY-MM-DD (UTC).
const toDay = (ms) => (ms ? new Date(ms).toISOString().slice(0, 10) : '');
const fromDay = (day) => (day ? Date.parse(`${day}T00:00:00Z`) : null);
const formatBytes = (bytes) => {
  const n = Number(bytes) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} GB`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n >= 1e3) return `${Math.round(n / 1e3)} KB`;
  return `${n} B`;
};
// Accept either bare scene IDs or pasted 3DStreet scene URLs (/scenes/<id>).
const idsOf = (text) =>
  text
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((token) => {
      const m = token.match(/\/scenes\/([A-Za-z0-9_-]+)/);
      return m ? m[1] : token;
    });
const domainsOf = (text) =>
  text
    .split(/[\s,;]+/)
    .map((d) => d.trim())
    .filter(Boolean);
// An empty field is "not set": null.
const numberOrNull = (text) => (text === '' ? null : Number(text));

/** A labelled control, with an optional required mark and a hint below. */
function Field({ label, required, hint, children }) {
  return (
    <label style={S.label}>
      <span>
        {label}
        {required && <span style={{ color: '#fca5a5', marginLeft: 2 }}>*</span>}
      </span>
      {children}
      {hint && <span style={{ ...S.muted, fontWeight: 400 }}>{hint}</span>}
    </label>
  );
}

function Input({ value, onChange, type = 'text', ...props }) {
  return (
    <input
      style={S.input}
      type={type}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
      {...props}
    />
  );
}

/** A checkbox with its label beside it, sitting on the row's input line. */
function Checkbox({ label, value, onChange, hint }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ ...S.label, visibility: 'hidden' }} aria-hidden>
        &nbsp;
      </span>
      <label
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          minHeight: 33,
          cursor: 'pointer'
        }}
      >
        <input
          type="checkbox"
          checked={!!value}
          onChange={(e) => onChange(e.target.checked)}
          style={S.checkbox}
        />
        {label}
      </label>
      {hint && <span style={S.muted}>{hint}</span>}
    </div>
  );
}

// The New team form and Terms say the same thing about plans.
const PLAN_HINT =
  'Sets the list price per seat and upload limits: Pro takes files up to 1 GB and 5 GB personal storage per member; Max up to 5 GB and 25 GB. Same features; AI uses the team\u2019s tokens.';

/** A card with a form: runs `onSave`, then reports and reloads. */
function Section({ title, onSave, saveLabel = 'Save', reload, children }) {
  const [state, setState] = useState(null);
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      await onSave();
      setState({ ok: 'Saved.' });
      await reload();
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };
  return (
    <form style={S.card} onSubmit={submit} noValidate aria-busy={!!state?.busy}>
      <h3 style={S.h}>{title}</h3>
      {children}
      <div style={footer}>
        <Button type="submit" disabled={state?.busy}>
          {saveLabel}
        </Button>
        {state?.ok && <span style={S.ok}>{state.ok}</span>}
        {state?.error && <span style={S.error}>{state.error}</span>}
      </div>
    </form>
  );
}

const footer = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  marginTop: 4,
  paddingTop: 12,
  borderTop: '1px solid #2a2a2a'
};

function TermsSection({ team, reload }) {
  const [terms, setTerms] = useState({
    name: team.name,
    plan: team.plan,
    // Blank = no seat limit (stored as a site license).
    seatLimit: team.siteLicense ? '' : String(team.seats ?? ''),
    storageLimitGb: team.storageLimitGb ?? '',
    domains: (team.domains || []).join(', '),
    status: team.status
  });
  const set = (key) => (value) => setTerms((t) => ({ ...t, [key]: value }));
  const save = () => {
    const next = {
      name: terms.name,
      plan: terms.plan,
      siteLicense: terms.seatLimit === '',
      seats: numberOrNull(terms.seatLimit),
      storageLimitGb: numberOrNull(terms.storageLimitGb),
      domains: domainsOf(terms.domains),
      status: terms.status
    };
    const before = {
      name: team.name,
      plan: team.plan,
      siteLicense: !!team.siteLicense,
      seats: team.seats ?? null,
      storageLimitGb: team.storageLimitGb ?? null,
      domains: team.domains || [],
      status: team.status
    };
    // Only what changed: the server checks the combination.
    const patch = Object.fromEntries(
      Object.entries(next).filter(
        ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key])
      )
    );
    // Going back to seats needs a count; a site license keeps its old one.
    if (next.siteLicense && patch.seats === null) delete patch.seats;
    if (!Object.keys(patch).length) return Promise.resolve();
    return call('orgUpdate', { orgId: team.orgId, patch });
  };
  return (
    <Section title="Terms" onSave={save} reload={reload}>
      <div style={S.grid}>
        <Field label="Name">
          <Input value={terms.name} onChange={set('name')} maxLength={80} />
        </Field>
        <Field
          label="Status"
          hint="Inactive: members can still open the team's scenes, but nothing saves and AI pauses."
        >
          <Segmented
            value={terms.status}
            onChange={set('status')}
            options={[
              ['active', 'Active'],
              ['inactive', 'Inactive']
            ]}
          />
        </Field>
      </div>
      <div style={S.grid}>
        <Field label="Plan" hint={PLAN_HINT}>
          <Segmented
            value={terms.plan}
            onChange={set('plan')}
            options={[
              ['PRO', 'Pro'],
              ['MAX', 'Max']
            ]}
          />
        </Field>
        <Field
          label="Email domains"
          hint="Verified emails on these join automatically (subdomains too)."
        >
          <Input
            value={terms.domains}
            onChange={set('domains')}
            placeholder="example.edu, example.org"
          />
        </Field>
      </div>
      <div style={S.grid}>
        <Field
          label="Seat limit"
          hint="Blank = no limit. Lowering it never removes anyone."
        >
          <Input
            type="number"
            min={1}
            step={1}
            value={terms.seatLimit}
            onChange={set('seatLimit')}
            placeholder="No limit"
          />
        </Field>
        <Field
          label="Team storage (GB)"
          hint="The shared team library. Members also get personal storage."
        >
          <Input
            type="number"
            min={1}
            step={1}
            value={terms.storageLimitGb}
            onChange={set('storageLimitGb')}
          />
        </Field>
      </div>
    </Section>
  );
}

function ContractSection({ team, reload }) {
  const c = team.contract || {};
  const [form, setForm] = useState({
    paidThrough: toDay(c.paidThrough),
    autoRenew: c.autoRenew ?? false,
    contactName: c.billingContact?.name || '',
    contactEmail: c.billingContact?.email || '',
    contractUrl: c.contractUrl || ''
  });
  const set = (key) => (value) => setForm((f) => ({ ...f, [key]: value }));
  const save = () =>
    call('orgUpdateContract', {
      orgId: team.orgId,
      patch: {
        paidThrough: fromDay(form.paidThrough),
        autoRenew: form.autoRenew,
        billingContact: form.contactEmail.trim()
          ? { name: form.contactName, email: form.contactEmail }
          : null,
        contractUrl: form.contractUrl.trim() || null
      }
    });
  return (
    <Section title="Renewal & contract" onSave={save} reload={reload}>
      <div style={S.grid}>
        <Field
          label="Paid through"
          hint="Reminders go out 90, 30 and 7 days before. A future date reactivates an inactive team."
        >
          <Input
            type="date"
            value={form.paidThrough}
            onChange={set('paidThrough')}
          />
        </Field>
        <Checkbox
          label="Auto-renew"
          value={form.autoRenew}
          onChange={set('autoRenew')}
        />
      </div>
      <div style={S.grid}>
        <Field label="Billing contact name">
          <Input value={form.contactName} onChange={set('contactName')} />
        </Field>
        <Field label="Billing contact email" hint="Gets renewal reminders.">
          <Input
            type="email"
            value={form.contactEmail}
            onChange={set('contactEmail')}
          />
        </Field>
      </div>
      <div style={{ marginBottom: 12 }}>
        <Field label="Contract URL" hint="Shown to the team's owners.">
          <Input
            type="url"
            value={form.contractUrl}
            onChange={set('contractUrl')}
            placeholder="https://"
          />
        </Field>
      </div>
    </Section>
  );
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Styles for the grouped forms (New team, Tokens).
const F = {
  form: { ...S.card, padding: 16 },
  head: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12
  },
  group: { borderTop: '1px solid #2a2a2a', paddingTop: 12, marginTop: 12 },
  groupTitle: {
    fontSize: 11,
    fontWeight: 600,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: '#9ca3af',
    margin: '0 0 8px'
  },
  cols: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
    gap: '12px 16px'
  },
  label: { color: '#e5e7eb', fontWeight: 500 },
  req: { color: '#fca5a5', marginLeft: 2 },
  hint: { color: '#9ca3af', fontSize: 12, lineHeight: 1.4 },
  input: { ...S.input, padding: '7px 8px', fontSize: 13 },
  invalid: { borderColor: '#f87171' },
  segs: { display: 'flex' },
  seg: (on, first, last, disabled) => ({
    flex: 1,
    padding: '7px 10px',
    fontSize: 13,
    cursor: disabled ? 'not-allowed' : 'pointer',
    opacity: disabled ? 0.4 : 1,
    border: `1px solid ${on ? '#7c3aed' : '#333'}`,
    marginLeft: first ? 0 : -1,
    borderRadius: `${first ? 4 : 0}px ${last ? 4 : 0}px ${last ? 4 : 0}px ${
      first ? 4 : 0
    }px`,
    background: on ? '#4c1d95' : '#111',
    color: on ? '#fff' : '#d1d5db',
    position: on ? 'relative' : undefined
  }),
  footer: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginTop: 16,
    paddingTop: 12,
    borderTop: '1px solid #2a2a2a'
  }
};

/**
 * A labelled control with an optional required mark, hint and error. The
 * hint row keeps two lines' height so changing a hint never moves the form.
 */
function FormField({ label, required, hint, error, children }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={F.label}>
        {label}
        {required && <span style={F.req}>*</span>}
      </span>
      {children}
      <span style={{ ...F.hint, minHeight: 34, ...(error ? S.error : {}) }}>
        {error || hint}
      </span>
    </label>
  );
}

/** A toggle for a short exclusive choice: options are [value, text, disabled]. */
function Segmented({ value, onChange, options }) {
  return (
    <div style={F.segs} role="radiogroup">
      {options.map(([v, text, disabled], i) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          disabled={disabled}
          style={F.seg(
            value === v,
            i === 0,
            i === options.length - 1,
            disabled
          )}
          onClick={() => onChange(v)}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** A text input bound to `form[key]`, red when `errors[key]` is set. */
function FormInput({ form, errors, name, onChange, ...props }) {
  return (
    <input
      style={{ ...F.input, ...(errors[name] ? F.invalid : {}) }}
      value={form[name]}
      onChange={(e) => onChange(name, e.target.value)}
      aria-invalid={!!errors[name]}
      {...props}
    />
  );
}

function TokensSection({ team, reload }) {
  const w = team.wallet || {};
  const savedPrice = team.contract?.annualPriceUsd ?? null;
  const savedTokens = w.monthlyTokenBudget ?? 0;
  const [form, setForm] = useState({
    price: savedPrice == null ? '' : String(savedPrice),
    tokens: String(savedTokens),
    addTokens: ''
  });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState(null);
  const onChange = (key, value) => {
    setForm((f) => ({
      ...f,
      [key]: value,
      // A new price resets the tokens to what it buys.
      ...(key === 'price' && {
        tokens: value === '' ? f.tokens : String(tokensForPrice(Number(value)))
      })
    }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const price = Number(form.price);
  const bought = form.price === '' ? null : tokensForPrice(price);
  const tokens = Number(form.tokens);
  const grant = Number(form.addTokens);
  const priceChanged = form.price !== '' && price !== savedPrice;
  const tokensChanged = tokens !== savedTokens;

  const submit = async (event) => {
    event.preventDefault();
    const e = {};
    if (form.price !== '' && !(Number.isInteger(price) && price >= 1)) {
      e.price = 'Whole dollars, what they pay a year.';
    }
    if (tokensChanged && bought === null) {
      e.tokens = 'Set the annual price first.';
    } else if (
      !(Number.isInteger(tokens) && tokens >= 0 && tokens <= (bought ?? tokens))
    ) {
      e.tokens = `At most ${num(bought)}, what the price buys. Raise the price to give more.`;
    }
    if (
      form.addTokens !== '' &&
      !(Number.isInteger(grant) && grant >= 1 && grant <= MAX_TOKEN_GRANT)
    ) {
      e.addTokens = `Whole tokens, up to ${num(MAX_TOKEN_GRANT)}.`;
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    if (!priceChanged && !tokensChanged && form.addTokens === '') return;
    setState({ busy: true });
    try {
      await call('orgUpdateWallet', {
        orgId: team.orgId,
        annualPriceUsd: priceChanged ? price : null,
        monthlyTokenBudget: tokensChanged || priceChanged ? tokens : null,
        addTokens: form.addTokens === '' ? null : grant
      });
      setForm((f) => ({ ...f, addTokens: '' }));
      setState({ ok: 'Saved.' });
      await reload();
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };

  return (
    <form style={S.card} onSubmit={submit} noValidate aria-busy={!!state?.busy}>
      <h3 style={S.h}>Price and tokens</h3>
      <p style={S.muted}>
        Balance {num(w.genToken)}. Limit per member:{' '}
        {w.memberMonthlyCap == null
          ? 'none'
          : `${num(w.memberMonthlyCap)} a month`}{' '}
        (the team&apos;s owners change it in Settings).
      </p>
      <div style={F.cols}>
        <FormField
          label="Annual price (USD)"
          error={errors.price}
          hint={
            savedPrice == null
              ? 'Not set yet. Setting it resets the monthly tokens to what it buys.'
              : "Changing it resets the monthly tokens to what it buys, from next month: this month's balance stays. Use Add tokens now to cover a raise this month."
          }
        >
          <FormInput
            form={form}
            errors={errors}
            name="price"
            onChange={onChange}
            type="number"
            min={1}
            step={1}
          />
        </FormField>
        <FormField
          label="Team tokens a month"
          error={errors.tokens}
          hint={
            bought === null
              ? 'Follows the price.'
              : `${usd(price)} buys ${num(bought)} at pack price. You can lower it, or 0 for no AI.`
          }
        >
          <FormInput
            form={form}
            errors={errors}
            name="tokens"
            onChange={onChange}
            type="number"
            min={0}
            step={1}
          />
        </FormField>
        <FormField
          label="Add tokens now"
          error={errors.addTokens}
          hint={
            grant > 0
              ? `≈ ${usd(grant * TOKEN_PRICE_USD)} at pack price, added at once.`
              : `Optional, up to ${num(MAX_TOKEN_GRANT)}.`
          }
        >
          <FormInput
            form={form}
            errors={errors}
            name="addTokens"
            onChange={onChange}
            type="number"
            min={1}
            max={MAX_TOKEN_GRANT}
            step={1}
          />
        </FormField>
      </div>
      <div style={F.footer}>
        <Button type="submit" disabled={state?.busy}>
          Save
        </Button>
        {state?.ok && <span style={S.ok}>{state.ok}</span>}
        {state?.error && <span style={S.error}>{state.error}</span>}
      </div>
    </form>
  );
}

/**
 * Deletes an empty team (no one but staff, no scenes, no library assets);
 * the server checks. Typing the name confirms. A team with content is
 * inactivated instead.
 */
function DeleteTeamSection({ team, onDeleted }) {
  const [typed, setTyped] = useState('');
  const [state, setState] = useState(null);
  const confirmed = typed.trim() === team.name.trim();
  const submit = async (e) => {
    e.preventDefault();
    if (!confirmed) return;
    setState({ busy: true });
    try {
      await call('orgDelete', { orgId: team.orgId });
      await onDeleted();
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };
  return (
    <form
      aria-busy={!!state?.busy}
      style={{ ...S.card, borderColor: '#7f1d1d' }}
      onSubmit={submit}
      noValidate
    >
      <h3 style={{ ...S.h, marginBottom: 4 }}>Delete team</h3>
      <p style={{ ...S.muted, margin: '0 0 12px' }}>
        Only an empty team can be deleted: no members but 3DStreet staff, no
        scenes and no library assets (a test team, or one created twice). It
        also removes its invitations, tokens and contract. A team with content
        can be set to Inactive under Terms instead.
      </p>
      <div style={{ ...S.grid, marginBottom: 0 }}>
        <Field label={`Type "${team.name}" to confirm`}>
          <Input value={typed} onChange={setTyped} autoComplete="off" />
        </Field>
      </div>
      <div style={footer}>
        <button
          type="submit"
          disabled={!confirmed || state?.busy}
          style={{
            padding: '7px 14px',
            border: 'none',
            borderRadius: 6,
            background: confirmed ? '#b91c1c' : '#3f3f46',
            color: confirmed ? 'white' : '#a1a1aa',
            fontWeight: 600,
            cursor: confirmed ? 'pointer' : 'default'
          }}
        >
          {state?.busy ? 'Deleting…' : 'Delete team'}
        </button>
        {state?.error && <span style={S.error}>{state.error}</span>}
      </div>
    </form>
  );
}

function BulkTransferSection({ team }) {
  const [form, setForm] = useState({
    sourceEmail: '',
    sourceUid: '',
    projectId: '',
    sceneIds: '',
    includeAssets: true,
    approvalRef: ''
  });
  const [preview, setPreview] = useState(null);
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [titleFilter, setTitleFilter] = useState('');
  const [transfers, setTransfers] = useState([]);
  const [state, setState] = useState(null);

  const set = (key) => (value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (key !== 'approvalRef' && key !== 'projectId') {
      setPreview(null);
      setSelectedIds(new Set());
    }
  };

  const loadTransfers = useCallback(async () => {
    try {
      const res = await call('orgListTransfers', { orgId: team.orgId });
      setTransfers(res.transfers || []);
    } catch {
      // Admin-only read; ignore transient errors until an action runs.
    }
  }, [team.orgId]);

  useEffect(() => {
    loadTransfers();
  }, [loadTransfers]);

  const payload = (dryRun, explicitSceneIds = null) => {
    const pastedIds = idsOf(form.sceneIds);
    const sceneIds = explicitSceneIds ?? (pastedIds.length ? pastedIds : null);
    return {
      targetOrgId: team.orgId,
      sourceEmail: form.sourceEmail.trim() || null,
      sourceUid: form.sourceUid.trim() || null,
      projectId: form.projectId.trim() || null,
      sceneIds,
      includeAssets: form.includeAssets,
      approvalRef: form.approvalRef.trim() || null,
      dryRun
    };
  };

  const runPreview = async (e) => {
    e.preventDefault();
    setState({ busy: true });
    try {
      const result = await call('orgBulkTransfer', payload(true));
      setPreview(result);
      // Nothing ticked: staff pick the scenes to move (newest first).
      setSelectedIds(new Set());
      setTitleFilter('');
      setState(null);
    } catch (error) {
      setPreview(null);
      setSelectedIds(new Set());
      setState({ error: error.message || String(error) });
    }
  };

  const runExecute = async () => {
    const chosen = [...selectedIds];
    if (!chosen.length) return;
    setState({ busy: true });
    try {
      const result = await call('orgBulkTransfer', payload(false, chosen));
      setPreview(null);
      setSelectedIds(new Set());
      setState({
        ok: `Moved ${result.movedScenes} scene(s), copied ${result.copiedAssets} asset(s) (transfer ${result.transferId || 'none'}).`
      });
      await loadTransfers();
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };

  const runUndo = async (transferId) => {
    setState({ busy: true });
    try {
      const res = await call('orgUndoTransfer', { transferId });
      setState({
        ok:
          `Undone ${transferId}: restored ${res.restoredScenes} scene(s), removed ${res.removedAssets} copied asset(s).` +
          (res.keptScenes?.length
            ? ` Kept in the team (edited since the transfer): ${res.keptScenes.map((s) => s.title || s.sceneId).join(', ')}.`
            : '')
      });
      await loadTransfers();
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };

  const needle = titleFilter.trim().toLowerCase();
  const visibleScenes = (preview?.scenes || []).filter(
    (s) =>
      !needle ||
      (s.title || '').toLowerCase().includes(needle) ||
      s.sceneId.toLowerCase().includes(needle)
  );
  const allVisibleSelected =
    visibleScenes.length > 0 &&
    visibleScenes.every((s) => selectedIds.has(s.sceneId));
  const toggleOne = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleAllVisible = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const s of visibleScenes) next.delete(s.sceneId);
      } else {
        for (const s of visibleScenes) next.add(s.sceneId);
      }
      return next;
    });
  const projects = team.projects || [];

  return (
    <form
      style={S.card}
      onSubmit={runPreview}
      noValidate
      aria-busy={!!state?.busy}
    >
      <h3 style={{ ...S.h, marginBottom: 4 }}>Bulk transfer into team</h3>
      <p style={{ ...S.muted, margin: '0 0 12px' }}>
        Load a user&apos;s personal scenes, check the ones to move into{' '}
        {team.name}, and copy their referenced personal assets. Moving never
        changes scene visibility (public stays public; private becomes
        team-only).
      </p>
      <div style={S.grid}>
        <Field label="Source email" hint="Or enter their UID instead.">
          <Input
            type="email"
            value={form.sourceEmail}
            onChange={set('sourceEmail')}
          />
        </Field>
        <Field label="Source UID">
          <Input value={form.sourceUid} onChange={set('sourceUid')} />
        </Field>
      </div>
      <div style={S.grid}>
        <Field label="Target project">
          <select
            style={S.input}
            value={form.projectId}
            onChange={(e) => set('projectId')(e.target.value)}
          >
            <option value="">No project</option>
            {projects.map((p) => (
              <option key={p.projectId} value={p.projectId}>
                {p.name}
              </option>
            ))}
          </select>
        </Field>
        <Checkbox
          label="Copy referenced personal assets"
          value={form.includeAssets}
          onChange={set('includeAssets')}
        />
      </div>
      <div style={{ display: 'grid', gap: 12, marginBottom: 12 }}>
        <Field
          label="Limit to scenes"
          hint="Optional: scene URLs or IDs, separated by spaces or commas."
        >
          <Input value={form.sceneIds} onChange={set('sceneIds')} />
        </Field>
        <Field
          label="Written approval reference"
          required
          hint="Needed to run the transfer, e.g. the email date or a ticket link."
        >
          <Input value={form.approvalRef} onChange={set('approvalRef')} />
        </Field>
      </div>
      <div style={footer}>
        <Button type="submit" variant="toolbtn" disabled={state?.busy}>
          Load &amp; preview scenes
        </Button>{' '}
        {preview && selectedIds.size > 0 && (
          <Button
            type="button"
            disabled={
              state?.busy ||
              !form.approvalRef.trim() ||
              (form.includeAssets && !preview.storage.fits)
            }
            onClick={runExecute}
          >
            Run transfer ({selectedIds.size} of {preview.scenes.length} scene
            {preview.scenes.length === 1 ? '' : 's'})
          </Button>
        )}{' '}
        {state?.ok && <span style={S.ok}>{state.ok}</span>}
        {state?.error && <span style={S.error}>{state.error}</span>}
      </div>

      {preview && (
        <div style={{ marginTop: 8 }}>
          <p style={S.muted}>
            {preview.scenes.length} personal scene(s), most recently edited
            first. Tick the ones to move ({selectedIds.size} selected)
            {preview.skippedScenes.length > 0
              ? `, ${preview.skippedScenes.length} skipped`
              : ''}
            {preview.truncated
              ? '. Only the 200 most recently edited are listed; paste scene links above to reach older ones'
              : ''}
            . Storage: {formatBytes(preview.storage.bytesUsed)} +{' '}
            {formatBytes(preview.storage.bytesAdding)} /{' '}
            {formatBytes(preview.storage.bytesLimit)}{' '}
            {preview.storage.fits ? '(fits)' : '(EXCEEDS LIMIT)'}.
          </p>
          {preview.scenes.length > 0 && (
            <>
              <div style={{ marginBottom: 8, maxWidth: 280 }}>
                <input
                  style={{ ...S.input, width: '100%' }}
                  type="search"
                  placeholder="Filter scenes by title…"
                  value={titleFilter}
                  onChange={(e) => setTitleFilter(e.target.value)}
                />
              </div>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        style={S.checkbox}
                        aria-label="Select all visible scenes"
                      />
                    </th>
                    <th style={S.th}>Scene</th>
                    <th style={S.th}>Last edited</th>
                    <th style={S.th}>Visibility</th>
                    <th style={S.th}>After move</th>
                    <th style={S.th}>Asset refs</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleScenes.map((s) => (
                    <tr key={s.sceneId}>
                      <td style={S.td}>
                        <input
                          type="checkbox"
                          checked={selectedIds.has(s.sceneId)}
                          onChange={() => toggleOne(s.sceneId)}
                          style={S.checkbox}
                          aria-label={s.title || s.sceneId}
                        />
                      </td>
                      <td style={S.td}>
                        <a
                          href={`/scenes/${s.sceneId}`}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#93c5fd' }}
                        >
                          {s.title || '(untitled)'}
                        </a>
                      </td>
                      <td style={S.td}>{toDay(s.updatedAt) || '—'}</td>
                      <td style={S.td}>{s.visibility}</td>
                      <td style={S.td}>{s.resultingMeaning}</td>
                      <td style={S.td}>{s.assetRefsCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {preview.assets.length > 0 && (
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Asset</th>
                  <th style={S.th}>Type</th>
                  <th style={S.th}>Action</th>
                  <th style={S.th}>Size</th>
                </tr>
              </thead>
              <tbody>
                {preview.assets.map((a) => (
                  <tr key={`${a.ownerUid}/${a.assetId}`}>
                    <td style={S.td}>{a.name || a.assetId}</td>
                    <td style={S.td}>{a.type || '—'}</td>
                    <td
                      style={{
                        ...S.td,
                        ...(a.action === 'missing' ? S.error : {})
                      }}
                    >
                      {a.action}
                    </td>
                    <td style={S.td}>{formatBytes(a.size)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {transfers.length > 0 && (
        <>
          <h4 style={{ ...S.h, marginTop: 12 }}>Recent transfers</h4>
          <table style={S.table}>
            <tbody>
              {transfers.map((tr) => (
                <tr key={tr.transferId}>
                  <td style={S.td}>{toDay(tr.createdAt)}</td>
                  <td style={S.td}>
                    {tr.sourceEmail || tr.sourceUid || 'by scene ID'}
                  </td>
                  <td style={S.td}>
                    {tr.sceneCount} scenes · {tr.copiedAssetCount} assets
                  </td>
                  <td style={S.td}>{tr.approvalRef}</td>
                  <td style={S.td}>{tr.status}</td>
                  <td style={S.td}>
                    {tr.status === 'completed' && (
                      <Button
                        type="button"
                        variant="toolbtn"
                        disabled={state?.busy}
                        onClick={() => runUndo(tr.transferId)}
                      >
                        Undo
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </form>
  );
}

function CreateTeam({ onCreated, onCancel }) {
  const [form, setForm] = useState({
    name: '',
    ownerEmail: '',
    plan: 'PRO',
    domains: '',
    seatLimit: '',
    annualPriceUsd: '',
    tokens: '',
    memberCap: '',
    storageGb: ''
  });
  const [errors, setErrors] = useState({});
  const [state, setState] = useState(null);
  const onChange = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  };
  const seats = form.seatLimit === '' ? null : Number(form.seatLimit);
  const price = Number(form.annualPriceUsd) || 0;
  const domains = domainsOf(form.domains);
  const listPrice = seats ? seats * LIST_PRICE_PER_SEAT_USD[form.plan] : 0;
  // What the price buys at pack price: per month, or the whole year at once.
  // What the price buys each month at pack price.
  const tokensBought = tokensForPrice(price);
  const tokens = form.tokens === '' ? tokensBought : Number(form.tokens);
  const defaultStorage = Math.max(
    DEFAULT_TEAM_STORAGE_GB,
    (seats || 0) * STORAGE_GB_PER_SEAT[form.plan]
  );
  const storage =
    form.storageGb === '' ? defaultStorage : Number(form.storageGb);
  // Each member's share of the team's tokens: an even split with a seat
  // limit, else what one personal subscription to the plan gives.
  // Never more than the team has: 0 team tokens means no AI at all.
  const defaultMemberCap = seats
    ? Math.floor(tokens / seats)
    : Math.min(PERSONAL_TOKENS[form.plan], tokens);
  const noAi = form.tokens !== '' && tokens === 0;
  const memberCap =
    form.memberCap === '' ? defaultMemberCap : Number(form.memberCap);

  const validate = () => {
    const e = {};
    if (!form.name.trim()) e.name = 'Enter a team name.';
    const email = form.ownerEmail.trim();
    if (email && !EMAIL_RE.test(email)) e.ownerEmail = 'Enter a valid email.';
    if (seats !== null && !(Number.isInteger(seats) && seats >= 1)) {
      e.seatLimit = 'A whole number, or blank for no limit.';
    }
    if (!(Number.isInteger(Number(form.annualPriceUsd)) && price >= 1)) {
      e.annualPriceUsd = 'Whole dollars, what they pay a year.';
    }
    if (
      form.tokens !== '' &&
      !(Number.isInteger(tokens) && tokens >= 0 && tokens <= tokensBought)
    ) {
      e.tokens = `At most ${num(tokensBought)}, what the price buys. Raise the price to give more.`;
    }
    if (
      form.memberCap !== '' &&
      !(Number.isInteger(memberCap) && memberCap >= 0 && memberCap <= tokens)
    ) {
      e.memberCap = `At most ${num(tokens)}, the team's tokens a month.`;
    }
    if (form.storageGb !== '' && !(Number.isInteger(storage) && storage >= 1)) {
      e.storageGb = 'Whole GB, 1 or more.';
    }
    return e;
  };

  const submit = async (event) => {
    event.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) return;
    setState({ busy: true });
    try {
      // Blank fields go as null: the server fills in the same defaults.
      const result = await call('orgCreate', {
        name: form.name.trim(),
        ownerEmail: form.ownerEmail.trim() || null,
        plan: form.plan,
        domains,
        seats,
        annualPriceUsd: price,
        monthlyTokenBudget: numberOrNull(form.tokens),
        memberMonthlyCap: numberOrNull(form.memberCap),
        storageLimitGb: numberOrNull(form.storageGb)
      });
      const email = form.ownerEmail.trim();
      onCreated(result.orgId, {
        name: form.name.trim(),
        owner:
          result.owner !== 'invited'
            ? email
              ? `${email} is its owner.`
              : 'You own it as staff (no seat). Invite the customer as owner from its Settings page when ready.'
            : result.invitation?.emailSent === false
              ? `An owner invitation for ${email} was created, but the email didn't send. Resend it from Settings, then Manage.`
              : `An owner invitation was emailed to ${email}.`
      });
    } catch (error) {
      setState({ error: error.message || String(error) });
    }
  };

  const field = (name, props) => (
    <FormInput
      form={form}
      errors={errors}
      name={name}
      onChange={onChange}
      {...props}
    />
  );

  return (
    <form style={F.form} onSubmit={submit} noValidate aria-busy={!!state?.busy}>
      <div style={F.head}>
        <h3 style={{ ...S.h, margin: 0, fontSize: 15 }}>New team</h3>
        <span style={F.hint}>
          <span style={F.req}>*</span> required
        </span>
      </div>

      <div style={F.cols}>
        <FormField label="Team name" required error={errors.name}>
          {field('name', { autoFocus: true, maxLength: 80 })}
        </FormField>
        <FormField
          label="Owner email"
          error={errors.ownerEmail}
          hint="Added as Owner if they have an account, otherwise invited. Blank: you own it as staff (uses no seat)."
        >
          {field('ownerEmail', {
            type: 'email',
            autoComplete: 'off',
            placeholder: 'Blank = you'
          })}
        </FormField>
      </div>

      <div style={F.group}>
        <p style={F.groupTitle}>Who joins</p>
        <div style={F.cols}>
          <FormField
            label="Plan"
            // The same text for both, so toggling never moves the form.
            hint={PLAN_HINT}
          >
            <Segmented
              value={form.plan}
              onChange={(v) => onChange('plan', v)}
              options={[
                ['PRO', 'Pro'],
                ['MAX', 'Max']
              ]}
            />
          </FormField>
          <FormField
            label="Email domains"
            hint="Optional. Verified emails on these join automatically (subdomains too). Owners and managers can always invite anyone."
          >
            {field('domains', { placeholder: 'example.edu' })}
          </FormField>
          <FormField
            label="Seat limit"
            error={errors.seatLimit}
            hint={
              seats
                ? `Up to ${num(seats)} members; domain joins and invitations stop there.`
                : 'Blank = no limit.'
            }
          >
            {field('seatLimit', {
              type: 'number',
              min: 1,
              step: 1,
              placeholder: 'No limit'
            })}
          </FormField>
        </div>
      </div>

      <div style={F.group}>
        <p style={F.groupTitle}>Price and allowances</p>
        <div style={F.cols}>
          <FormField
            label="Annual price (USD)"
            required
            error={errors.annualPriceUsd}
            hint={
              seats ? (
                <>
                  List price: {num(seats)} ×{' '}
                  {usd(LIST_PRICE_PER_SEAT_USD[form.plan])} = {usd(listPrice)}.{' '}
                  <button
                    type="button"
                    style={backLink}
                    onClick={() =>
                      onChange('annualPriceUsd', String(listPrice))
                    }
                  >
                    Use it
                  </button>
                </>
              ) : (
                'What they pay a year, in USD as invoiced.'
              )
            }
          >
            {field('annualPriceUsd', {
              type: 'number',
              min: 1,
              step: 1,
              placeholder: 'e.g. 5000'
            })}
          </FormField>
          <FormField
            label="Team tokens a month"
            error={errors.tokens}
            hint={
              noAi
                ? 'No AI for this team. Everything else works as usual.'
                : price
                  ? `Blank = ${num(tokensBought)}, what ${usd(price)} buys at pack price. Shared by the whole team; you can lower it, or 0 for no AI.`
                  : 'Follows the price. Shared by the whole team.'
            }
          >
            {field('tokens', {
              type: 'number',
              min: 0,
              step: 1,
              placeholder: price ? num(tokensBought) : ''
            })}
          </FormField>
          <FormField
            label="Limit per member a month"
            error={errors.memberCap}
            hint={
              noAi
                ? 'No AI: the team has no tokens.'
                : seats
                  ? `Blank = ${num(defaultMemberCap)}, an even share for ${num(seats)} seats. Owners can change it.`
                  : `Blank = ${num(defaultMemberCap)}, one ${form.plan === 'MAX' ? 'Max' : 'Pro'} subscription's worth. Owners can change it.`
            }
          >
            {field('memberCap', {
              type: 'number',
              min: 0,
              step: 1,
              placeholder: num(defaultMemberCap)
            })}
          </FormField>
          <FormField
            label="Team storage (GB)"
            error={errors.storageGb}
            hint="The shared team library. Members also get their own personal storage."
          >
            {field('storageGb', {
              type: 'number',
              min: 1,
              step: 1,
              placeholder: String(defaultStorage)
            })}
          </FormField>
        </div>
      </div>

      <div
        style={{ ...S.card, marginTop: 16, marginBottom: 0, lineHeight: 1.6 }}
      >
        <strong>{price ? `${usd(price)} a year` : 'No price yet'}</strong>
        {' · '}
        {form.plan === 'MAX' ? 'Max' : 'Pro'}
        {' · '}
        {seats ? `${num(seats)} seats` : 'no seat limit'}
        {' · '}
        {noAi
          ? 'no AI (0 team tokens)'
          : `${num(tokens)} team tokens a month, up to ${num(memberCap)} per member`}
        {' · '}
        {num(storage)} GB team storage
      </div>

      <div style={F.footer}>
        <Button type="submit" disabled={state?.busy}>
          {state?.busy ? 'Creating…' : 'Create team'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
        {state?.error && <span style={S.error}>{state.error}</span>}
      </div>
    </form>
  );
}

const backLink = {
  background: 'none',
  border: 0,
  padding: 0,
  color: '#93c5fd',
  cursor: 'pointer',
  fontSize: 13
};

function TeamList({ teams, loadedAt, onOpen, onNew }) {
  const [hovered, setHovered] = useState(null);
  return (
    <>
      <div
        style={{
          display: 'flex',
          justifyContent: 'flex-end',
          marginBottom: 12
        }}
      >
        <Button onClick={onNew}>+ New team</Button>
      </div>
      {!teams.length ? (
        <div style={{ ...S.card, textAlign: 'center', padding: 32 }}>
          <p style={{ margin: 0 }}>No teams yet.</p>
          <p style={{ ...S.muted, margin: '4px 0 0' }}>
            Create one to onboard a customer.
          </p>
        </div>
      ) : (
        <table style={S.table}>
          <thead>
            <tr>
              {[
                'Team',
                'Plan',
                'License',
                'Members',
                'Status',
                'Paid through'
              ].map((h) => (
                <th key={h} style={S.th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {teams.map((t) => {
              const expired =
                t.contract?.paidThrough && t.contract.paidThrough <= loadedAt;
              return (
                <tr
                  key={t.orgId}
                  onClick={() => onOpen(t.orgId)}
                  onMouseEnter={() => setHovered(t.orgId)}
                  onMouseLeave={() => setHovered(null)}
                  style={{
                    cursor: 'pointer',
                    background: hovered === t.orgId ? '#262626' : undefined
                  }}
                >
                  <td style={S.td}>{t.name}</td>
                  <td style={S.td}>{t.plan}</td>
                  <td style={S.td}>
                    {t.siteLicense ? 'Site license' : `${t.seats} seats`}
                  </td>
                  <td style={S.td}>{t.memberCount}</td>
                  <td
                    style={{
                      ...S.td,
                      ...(t.status !== 'active' ? S.error : {})
                    }}
                  >
                    {t.status}
                  </td>
                  <td style={{ ...S.td, ...(expired ? S.error : {}) }}>
                    {toDay(t.contract?.paidThrough) || '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

export default function StaffTeamsModal() {
  const [open, setOpen] = useState(isOpenHash);
  const [user, setUser] = useState(undefined);
  const [isAdmin, setIsAdmin] = useState(null); // null = checking
  const [teams, setTeams] = useState(null);
  const [loadedAt, setLoadedAt] = useState(0);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null); // orgId, 'new', or null = list
  const [created, setCreated] = useState(null); // { orgId, name, owner } just made
  const [deleted, setDeleted] = useState(null); // name of the team just deleted
  const { currentUser, setCurrentUser } = useAuthContext();
  // Creating or deleting a team can change the staff member's own teams
  // (blank owner email = they own it): refresh them, so the profile menu's
  // switcher and Settings list it without a reload.
  const refreshMine = () =>
    refreshMembershipStatus(setCurrentUser).catch((e) =>
      console.error('Error refreshing your teams:', e)
    );

  useEffect(() => {
    const onHashChange = () => setOpen(isOpenHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setIsAdmin(null);
    return auth.onAuthStateChanged(async (u) => {
      setUser(u || null);
      const token = await u?.getIdTokenResult().catch(() => null);
      setIsAdmin(token?.claims.admin === true);
    });
  }, [open]);

  const load = useCallback(async () => {
    try {
      setTeams((await call('orgListTeams', {})).teams);
      setLoadedAt(Date.now());
      setError(null);
    } catch (e) {
      setError(e.message || String(e));
    }
  }, []);

  useEffect(() => {
    if (open && isAdmin) load();
  }, [open, isAdmin, load]);

  const close = () => {
    setOpen(false);
    if (isOpenHash()) {
      history.replaceState(
        null,
        '',
        window.location.pathname + window.location.search
      );
    }
  };

  if (!open) return null;
  const team = teams?.find((t) => t.orgId === selected);
  // Open a team's Settings page (Settings lists only the user's own teams).
  const openTeamSettings = async (orgId) => {
    await refreshMine();
    close();
    useStore.getState().openSettings({ id: 'team', orgId });
  };
  const myRole =
    (currentUser?.orgs || []).find((o) => o.orgId === team?.orgId)?.role ||
    null;
  const toList = () => {
    setCreated(null);
    setDeleted(null);
    setSelected(null);
  };

  return (
    <Modal isOpen={open} onClose={close} title="Teams (Admin)">
      <div style={S.page}>
        <p style={{ marginTop: 0, marginBottom: 10 }}>
          {selected ? (
            <button type="button" style={backLink} onClick={toList}>
              ← All teams
            </button>
          ) : (
            <a
              href="#admin"
              style={{ color: '#93c5fd', textDecoration: 'none' }}
            >
              ← Admin
            </a>
          )}
        </p>
        {isAdmin === null && <p>Checking access…</p>}
        {isAdmin === false && (
          <div>
            <p style={S.muted}>
              {user
                ? `Signed in as ${user.email || user.uid}. This page requires a 3DStreet Admin account.`
                : '3DStreet Admin only. Sign in with an admin account.'}
            </p>
            {!user && (
              <Button onClick={() => useStore.getState().setModal('signin')}>
                Sign in
              </Button>
            )}
          </div>
        )}
        {isAdmin && (
          <>
            {error && <p style={S.error}>{error}</p>}
            {!teams && !error && <p>Loading…</p>}
            {teams && !selected && (
              <>
                {deleted && (
                  <div
                    role="status"
                    style={{
                      ...S.card,
                      borderColor: '#166534',
                      background: '#0f2417',
                      display: 'flex',
                      gap: 12,
                      alignItems: 'center'
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <strong style={S.ok}>{deleted} deleted.</strong>
                    </div>
                    <button
                      type="button"
                      style={backLink}
                      onClick={() => setDeleted(null)}
                      aria-label="Dismiss"
                    >
                      ✕
                    </button>
                  </div>
                )}
                <TeamList
                  teams={teams}
                  loadedAt={loadedAt}
                  onOpen={(orgId) => {
                    setDeleted(null);
                    setSelected(orgId);
                  }}
                  onNew={() => {
                    setDeleted(null);
                    setSelected('new');
                  }}
                />
              </>
            )}
            {selected === 'new' && (
              <CreateTeam
                onCancel={toList}
                onCreated={async (orgId, notice) => {
                  await load();
                  setCreated({ orgId, ...notice });
                  setSelected(orgId);
                  refreshMine();
                }}
              />
            )}
            {/* Keyed so another team's forms start from its values. */}
            {team && (
              <div key={team.orgId}>
                {created?.orgId === team.orgId && (
                  <div
                    role="status"
                    style={{
                      ...S.card,
                      borderColor: '#166534',
                      background: '#0f2417',
                      display: 'flex',
                      gap: 12,
                      alignItems: 'flex-start'
                    }}
                  >
                    <div style={{ flex: 1 }}>
                      <strong style={S.ok}>{created.name} created.</strong>{' '}
                      {created.owner}{' '}
                      <button
                        type="button"
                        style={{ ...backLink, textDecoration: 'underline' }}
                        onClick={() => openTeamSettings(created.orgId)}
                      >
                        Open its Settings page
                      </button>
                    </div>
                    <button
                      type="button"
                      style={backLink}
                      onClick={() => setCreated(null)}
                      aria-label="Dismiss"
                    >
                      ✕
                    </button>
                  </div>
                )}
                <div style={{ margin: '4px 0 16px' }}>
                  <h2 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>
                    {team.name}
                  </h2>
                  <p style={{ ...S.muted, margin: '4px 0 0' }}>
                    {team.plan === 'MAX' ? 'Max' : 'Pro'} ·{' '}
                    {team.siteLicense ? 'no seat limit' : `${team.seats} seats`}{' '}
                    · {team.memberCount}{' '}
                    {team.memberCount === 1 ? 'member' : 'members'} ·{' '}
                    {team.status} · created {toDay(team.createdAt)} ·{' '}
                    <span style={{ fontFamily: 'monospace' }}>
                      {team.orgId}
                    </span>
                  </p>
                  {/* Staff who are in the team (as owner, say) get to its
                      Settings page from here. */}
                  {myRole && (
                    <p style={{ ...S.muted, margin: '4px 0 0' }}>
                      Your role: {ROLE_LABELS[myRole] || myRole} ·{' '}
                      <button
                        type="button"
                        style={{ ...backLink, textDecoration: 'underline' }}
                        onClick={() => openTeamSettings(team.orgId)}
                      >
                        Open its Settings page
                      </button>
                    </p>
                  )}
                </div>
                <TermsSection team={team} reload={load} />
                <TokensSection team={team} reload={load} />
                <ContractSection team={team} reload={load} />
                <BulkTransferSection team={team} />
                <DeleteTeamSection
                  team={team}
                  onDeleted={() => {
                    const { orgId, name } = team;
                    // Gone from the list at once; the reload confirms it.
                    setTeams((list) =>
                      (list || []).filter((t) => t.orgId !== orgId)
                    );
                    toList();
                    setDeleted(name);
                    load();
                    refreshMine();
                  }}
                />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
