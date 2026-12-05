// "Why this band?" as a route (REFERENCE_OBJECTIONS.md, R3): any reader objects to a community value
// reference and the community authority answers with reasons. The answer is public to every reader and
// never rewrites the reference; an upheld objection names what will be reviewed through the usual paths.
import { referenceApi } from './api.js';
const React = window.__IDAX_MODULE_SDK__.React;
const { useState, useEffect, useMemo } = React;

export const GROUNDS = ['VALUE', 'BAND', 'CATEGORY', 'ELIGIBILITY', 'OTHER'];
export const OUTCOMES = ['UPHELD', 'PARTLY_UPHELD', 'NOT_UPHELD'];
export const FOLLOW_UPS = ['NONE', 'POLICY_REVIEW', 'REFERENCE_REVIEW', 'CATEGORY_REVIEW'];

function AnswerForm({ t, onAnswer, busy }) {
  const [form, setForm] = useState({ outcome: 'NOT_UPHELD', followUp: 'NONE', reasoning: '' });
  const set = (k, v) => setForm(f => ({ ...f, [k]: v, ...(k === 'outcome' && v !== 'NOT_UPHELD' && f.followUp === 'NONE' ? { followUp: 'POLICY_REVIEW' } : {}) }));
  return <form className="stir-form" data-testid="objection-answer-form" onSubmit={e => { e.preventDefault(); onAnswer(form); }}>
    <label>{t('objOutcome')}<select value={form.outcome} onChange={e => set('outcome', e.target.value)} data-testid="objection-outcome">
      {OUTCOMES.map(o => <option key={o} value={o}>{t('objOutcome' + o)}</option>)}</select></label>
    <label>{t('objFollowUp')}<select value={form.followUp} onChange={e => set('followUp', e.target.value)} data-testid="objection-follow-up">
      {FOLLOW_UPS.filter(f => form.outcome === 'NOT_UPHELD' || f !== 'NONE').map(f => <option key={f} value={f}>{t('objFollowUp' + f)}</option>)}</select></label>
    <label className="stir-wide">{t('objReasoning')}<textarea required minLength={10} maxLength={4000} value={form.reasoning}
      onChange={e => set('reasoning', e.target.value)} data-testid="objection-reasoning"/></label>
    <div className="stir-actions stir-wide"><button disabled={busy} data-testid="objection-answer-submit">{t('objAnswer')}</button></div>
  </form>;
}

export function ObjectionPanel({ sdk, t, definitionId, canAnswer }) {
  const api = useMemo(() => referenceApi(sdk, sdk.activeTenantId), [sdk.activeTenantId]);
  const [items, setItems] = useState([]);
  const [form, setForm] = useState({ ground: 'BAND', statement: '' });
  const [error, setError] = useState(''); const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  // Opened once for the authority when something waits for an answer; afterwards it is the reader's choice.
  const [expanded, setExpanded] = useState(false), [autoOpened, setAutoOpened] = useState(false);
  useEffect(() => { if (!autoOpened && canAnswer && items.some(i => i.status === 'OPEN')) { setExpanded(true); setAutoOpened(true); } }, [items, canAnswer]);
  useEffect(() => { api.objections(definitionId).then(setItems).catch(e => setError(t(e.message.replace('stir.', '')))); }, [api, definitionId, revision]);
  const run = async (fn, done) => {
    setBusy(true); setError(''); setNotice('');
    try { await fn(); setNotice(t(done)); setRevision(n => n + 1); }
    catch (e) { setError(e.status === 403 ? t('objNotAllowed') : t(e.message.replace('stir.', ''))); }
    finally { setBusy(false); }
  };
  const open = items.filter(i => i.status === 'OPEN').length;
  return <details className="stir-panel" data-testid="objection-panel" open={expanded} onToggle={e => setExpanded(e.currentTarget.open)}>
    <summary>{t('objTitle')}{open > 0 && <> · <strong data-testid="objection-open-count">{t('objOpenCount').replace('{n}', open)}</strong></>}</summary>
    <p>{t('objIntro')}</p>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <form className="stir-form" data-testid="objection-form" onSubmit={e => { e.preventDefault(); run(() => api.object(definitionId, form).then(() => setForm({ ground: form.ground, statement: '' })), 'objRaised'); }}>
      <label>{t('objGround')}<select value={form.ground} onChange={e => setForm({ ...form, ground: e.target.value })} data-testid="objection-ground">
        {GROUNDS.map(g => <option key={g} value={g}>{t('objGround' + g)}</option>)}</select></label>
      <label className="stir-wide">{t('objStatement')}<textarea required minLength={10} maxLength={4000} value={form.statement}
        onChange={e => setForm({ ...form, statement: e.target.value })} data-testid="objection-statement"/></label>
      <div className="stir-actions stir-wide"><button disabled={busy} data-testid="objection-submit">{t('objRaise')}</button></div>
    </form>
    {items.length === 0 ? <p>{t('objNone')}</p> : items.map(item => <article key={item.id} className="stir-panel" data-testid="objection-item">
      <p><strong>{t('objGround' + item.ground)}</strong> · {t('objStatus' + item.status)} · <small>{String(item.created_at).slice(0, 10)}</small>
        {item.mine && <> · <em>{t('objMine')}</em></>}</p>
      <blockquote>{item.statement}</blockquote>
      {item.outcome && <div data-testid="objection-answer">
        <p><strong>{t('objOutcome' + item.outcome)}</strong>{item.follow_up !== 'NONE' && <> · {t('objFollowUp' + item.follow_up)}</>} · <small>{String(item.answered_at).slice(0, 10)}</small></p>
        <p>{item.reasoning}</p>
      </div>}
      {item.status === 'OPEN' && item.mine && <button type="button" className="secondary" disabled={busy}
        onClick={() => run(() => api.withdrawObjection(item.id), 'objWithdrawn')}>{t('objWithdraw')}</button>}
      {item.status === 'OPEN' && canAnswer && !item.mine && <AnswerForm t={t} busy={busy}
        onAnswer={r => run(() => api.answerObjection(item.id, r), 'objAnswered')}/>}
    </article>)}
  </details>;
}
