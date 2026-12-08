import { marketGovernanceApi, referenceApi } from './api.js';
import { getGovernanceSigner, hasGovernanceKey, canonicalText, digestOf, messageForStoredPayload,
  messageForOwnPayload, DOMAIN, GUARDIAN_DOMAIN, POSSESSION_DOMAIN, BOOTSTRAP_DOMAIN, OBJECTION_DOMAIN,
  INITIAL_CONSTITUTION } from './governance-signer.js';
import { isWebAuthnAvailable, registerCredential, signAssertion, challengeFor, rememberCredential, recalledCredential } from './webauthn-signer.js';
const React=window.__IDAX_MODULE_SDK__.React;
const {useState,useEffect,useMemo}=React;

/** A credential everywhere in this file is either the original same-device SOFTWARE_ED25519 test
 * ceremony (governance-signer.js) or a real WEBAUTHN/hardware-backed one (webauthn-signer.js) -
 * WEBAUTHN_HARDWARE_CUSTODY.md. Both produce the same two things this UI ever needs: a public key
 * to submit, and later, a signature/assertion over an exact server-provided payload. Registering a
 * WebAuthn credential here never itself grants any authority - only submitting its resulting public
 * key through the existing bootstrap/proposal flow does, exactly like a locally-generated Ed25519
 * key. */
function CredentialTypeBadge({t,credentialType}) {
  return credentialType==='WEBAUTHN'
    ? <span className="stir-badge">{t('govCredentialWebauthn')}</span>
    : <span className="stir-badge stir-badge-warning">{t('govCredentialSoftwareTest')}</span>;
}

/** Registers either kind of credential for one (authorityId, context) role and hands the caller
 * back {credentialType,algorithm,publicKey,webauthnCredentialId,rpId} once ready. `context` is the
 * same anti-mixup label backend registration challenges are bound to (e.g. "seat-3", "guardian",
 * "seat-3-incoming" during a pending rotation). */
function CredentialRegistrar({sdk,t,authorityId,context,credentialId,value,onChange}) {
  const api=useMemo(()=>marketGovernanceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const [kind,setKind]=useState(value?.credentialType||'SOFTWARE_ED25519');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const generateSoftware=async()=>{
    const signer=await getGovernanceSigner(authorityId,context);
    onChange({credentialType:'SOFTWARE_ED25519',algorithm:'Ed25519',publicKey:signer.publicKeyBase64url});
  };
  const registerHardware=async()=>{
    setBusy(true);setError('');
    try{
      const options=await api.beginWebauthnRegistration({authorityId,context});
      const registration=await registerCredential(options);
      const result=await api.finishWebauthnRegistration({authorityId,context,credentialId,...registration});
      await rememberCredential(authorityId,context,{algorithm:result.algorithm,webauthnCredentialId:registration.webauthnCredentialId,rpId:options.rpId});
      onChange({credentialType:'WEBAUTHN',algorithm:result.algorithm,publicKey:result.publicKeyBase64url,
        webauthnCredentialId:registration.webauthnCredentialId,rpId:options.rpId});
    }catch(e){setError(t(String(e.message||e).replace('stir.','')));}finally{setBusy(false);}
  };
  if(value?.publicKey) return <p><CredentialTypeBadge t={t} credentialType={value.credentialType}/> <code>{value.publicKey.slice(0,20)}…</code></p>;
  return <div>
    <label><input type="radio" name={'kind-'+context} checked={kind==='SOFTWARE_ED25519'} onChange={()=>setKind('SOFTWARE_ED25519')}/>{t('govCredentialSoftwareTest')}</label>
    <label><input type="radio" name={'kind-'+context} checked={kind==='WEBAUTHN'} onChange={()=>setKind('WEBAUTHN')}/>{t('govCredentialWebauthn')}</label>
    {kind==='SOFTWARE_ED25519'
      ? <><p role="alert"><small>{t('govTestCeremonyWarning')}</small></p><div className="stir-actions"><button type="button" onClick={generateSoftware}>{t('govGenerateHere')}</button></div></>
      : <><p><small>{t('govWebauthnHint')}</small></p>
          {!isWebAuthnAvailable()&&<p role="alert">{t('govWebauthnUnavailable')}</p>}
          {error&&<p role="alert">{error}</p>}
          <div className="stir-actions"><button type="button" disabled={busy||!isWebAuthnAvailable()} onClick={registerHardware}>{t('govRegisterHardwareCredential')}</button></div></>}
  </div>;
}

const ORDINALS=[1,2,3,4,5,6,7];
// SevenKeysService.CONTROLLER_REPLACEMENT_NOTICE_DAYS: the server refuses any other value, and every
// signer sees it in the signed proposal.
const REPLACEMENT_NOTICE_DAYS=7;
const uuid=()=>crypto.randomUUID();
const UUID_PATTERN=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function copy(text) { try{await navigator.clipboard.writeText(text);}catch{/* selectable text remains visible */} }

/** Generic device-local governance signing tool. Never talks to STIR's backend - it only ever
 * turns a pasted task blob into a result blob, using a non-extractable key stored on THIS
 * device for (authorityId, role). Works for bootstrap invitations/signatures, proposal
 * signatures, guardian/possession signatures and suspension signatures alike, since all of them
 * reduce to the same two primitives: "give me my public key for this role" (INVITATION) and
 * "sign this exact text with this role's key" (SIGN). */
export function GovernanceSignTool({t}) {
  const [input,setInput]=useState(''),[output,setOutput]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const process=async()=>{
    setBusy(true);setError('');setOutput('');
    try{
      const task=JSON.parse(input);
      if(!task||!task.authorityId||!task.role) throw new Error(t('govInvalidTask'));
      if(task.kind==='INVITATION') {
        const signer=await getGovernanceSigner(task.authorityId,task.role);
        setOutput(JSON.stringify({kind:'CONTRIBUTION',role:task.role,controllerId:task.controllerId,
          credentialId:task.credentialId,publicKey:signer.publicKeyBase64url},null,1));
      } else if(task.kind==='SIGN') {
        if(!task.domain||typeof task.canonicalText!=='string') throw new Error(t('govInvalidTask'));
        const already=await hasGovernanceKey(task.authorityId,task.role);
        if(!already) throw new Error(t('govNoLocalKeyForRole'));
        const signer=await getGovernanceSigner(task.authorityId,task.role);
        const signature=await signer.sign(messageForStoredPayload(task.domain,task.canonicalText));
        setOutput(JSON.stringify({kind:'SIGNATURE',role:task.role,signature},null,1));
      } else throw new Error(t('govInvalidTask'));
    }catch(e){setError(e.message||String(e));}finally{setBusy(false);}
  };
  return <section className="stir-panel"><h3>{t('govSignToolTitle')}</h3><p>{t('govSignToolHint')}</p>
    <label className="stir-wide">{t('govPasteTask')}<textarea data-testid="sign-tool-input" rows={6} value={input} onChange={e=>setInput(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    <div className="stir-actions"><button data-testid="sign-tool-process" disabled={busy||!input.trim()} onClick={process}>{t('govProcess')}</button></div>
    {output&&<><label className="stir-wide">{t('govResult')}<textarea data-testid="sign-tool-output" rows={6} readOnly value={output}/></label><button type="button" onClick={()=>copy(output)}>{t('govCopy')}</button></>}
  </section>;
}

function SeatRow({sdk,t,role,label,seat,onChange}) {
  const invitation=JSON.stringify({kind:'INVITATION',authorityId:seat.authorityId,role,controllerId:seat.controllerId,credentialId:seat.credentialId});
  const importContribution=(text)=>{try{const c=JSON.parse(text);if(c.kind!=='CONTRIBUTION'||c.role!==role)throw new Error();
    onChange({...seat,controllerId:c.controllerId,credentialId:c.credentialId,publicKey:c.publicKey,
      credentialType:c.credentialType||'SOFTWARE_ED25519',algorithm:c.algorithm||'Ed25519'});}catch{/* ignore malformed paste until corrected */}};
  return <article className="stir-form">
    <h4>{label}</h4>
    <label>{t('govControllerId')}<input value={seat.controllerId} onChange={e=>onChange({...seat,controllerId:e.target.value,publicKey:''})}/></label>
    <label>{t('govCredentialId')}<input value={seat.credentialId} onChange={e=>onChange({...seat,credentialId:e.target.value,publicKey:''})}/></label>
    <CredentialRegistrar sdk={sdk} t={t} authorityId={seat.authorityId} context={role} credentialId={seat.credentialId}
      value={seat} onChange={cred=>onChange({...seat,...cred})}/>
    {!seat.publicKey&&<>
      <details><summary>{t('govExportInvitation')}</summary><textarea rows={4} readOnly value={invitation}/><button type="button" onClick={()=>copy(invitation)}>{t('govCopy')}</button></details>
      <details><summary>{t('govImportContribution')}</summary><textarea rows={4} onBlur={e=>importContribution(e.target.value)} placeholder='{"kind":"CONTRIBUTION",...}'/></details>
    </>}
  </article>;
}

export function BootstrapWizard({sdk,t,communityId,onDone}) {
  const api=useMemo(()=>marketGovernanceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const [authorityId]=useState(uuid());
  const [seats,setSeats]=useState(()=>ORDINALS.map(ordinal=>({authorityId,ordinal,controllerId:uuid(),credentialId:uuid(),publicKey:''})));
  const [guardian,setGuardian]=useState({authorityId,controllerId:uuid(),credentialId:uuid(),publicKey:''});
  const [payload,setPayload]=useState(null),[payloadText,setPayloadText]=useState(''),[signatures,setSignatures]=useState({});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const allKeysReady=seats.every(s=>s.publicKey)&&guardian.publicKey;
  const buildPayload=async()=>{
    const ordered=[...seats].sort((a,b)=>a.ordinal-b.ordinal);
    const constitutionDigest=await digestOf(INITIAL_CONSTITUTION);
    const value={format:'STIR-SEVEN-KEYS-BOOTSTRAP-1',tenantId:sdk.activeTenantId,communityId,authorityId,
      seats:ordered.map(s=>({ordinal:s.ordinal,controllerId:s.controllerId,credentialId:s.credentialId,publicKey:s.publicKey})),
      guardianCredentialId:guardian.credentialId,guardianPublicKey:guardian.publicKey,constitutionDigest};
    const text=canonicalText(value);
    setPayload(value);setPayloadText(text);
  };
  const roleEntry=(role)=>role==='guardian'?guardian:seats.find(s=>'seat-'+s.ordinal===role);
  const signTask=(role)=>JSON.stringify({kind:'SIGN',authorityId,role,domain:BOOTSTRAP_DOMAIN,canonicalText:payloadText});
  const importSignature=(role,text)=>{try{const r=JSON.parse(text);if(r.kind!=='SIGNATURE'||r.role!==role)throw new Error();setSignatures(prev=>({...prev,[role]:r.signature}));}catch{/* ignore malformed paste until corrected */}};
  const signHere=async(role)=>{const signer=await getGovernanceSigner(authorityId,role);const signature=await signer.sign(messageForStoredPayload(BOOTSTRAP_DOMAIN,payloadText));setSignatures(prev=>({...prev,[role]:signature}));};
  const [webauthnError,setWebauthnError]=useState('');
  const signHereWebauthn=async(role)=>{
    setWebauthnError('');
    try{
      const entry=roleEntry(role);
      const challenge=await challengeFor(messageForStoredPayload(BOOTSTRAP_DOMAIN,payloadText));
      const envelope=await signAssertion({challenge,rpId:entry.rpId,webauthnCredentialId:entry.webauthnCredentialId,algorithm:entry.algorithm});
      setSignatures(prev=>({...prev,[role]:envelope}));
    }catch(e){setWebauthnError(t(String(e.message||e).replace('stir.','')));}
  };
  const allSigned=payload&&seats.every(s=>signatures['seat-'+s.ordinal])&&signatures.guardian;
  const submit=async()=>{
    setBusy(true);setError('');
    try{
      const ordered=[...seats].sort((a,b)=>a.ordinal-b.ordinal);
      const envelopeFields=(role)=>{
        const sig=signatures[role];
        return typeof sig==='string'?{possessionSignature:sig}:{possessionEnvelope:sig};
      };
      await api.bootstrap({authorityId,communityId,
        seats:ordered.map(s=>({ordinal:s.ordinal,controllerId:s.controllerId,credentialId:s.credentialId,publicKey:s.publicKey,
          credentialType:s.credentialType,algorithm:s.algorithm,...envelopeFields('seat-'+s.ordinal)})),
        guardianCredentialId:guardian.credentialId,guardianPublicKey:guardian.publicKey,
        guardianCredentialType:guardian.credentialType,guardianAlgorithm:guardian.algorithm,
        ...Object.fromEntries(Object.entries(envelopeFields('guardian')).map(([k,v])=>['guardian'+k[0].toUpperCase()+k.slice(1),v]))});
      onDone();
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  return <section className="stir-panel"><h2>{t('govBootstrapStart')}</h2><p>{t('govNoAuthorityHint')}</p>
    <p role="alert">{t('govSameDeviceWarning')}</p>
    <p><small>{t('govAuthorityId')}: <code>{authorityId}</code> · {t('govCommunityId')}: <code>{communityId}</code></small></p>
    {error&&<p role="alert">{t(error.replace('stir.',''))}</p>}
    {!payload&&<><h3>{t('govBootstrapStep1')}</h3>
      {seats.map(seat=><SeatRow key={seat.ordinal} sdk={sdk} t={t} role={'seat-'+seat.ordinal} label={t('govSeat')+' '+seat.ordinal} seat={seat}
        onChange={next=>setSeats(prev=>prev.map(s=>s.ordinal===seat.ordinal?next:s))}/>)}
      <SeatRow sdk={sdk} t={t} role="guardian" label={t('govGuardian')} seat={guardian} onChange={setGuardian}/>
      <div className="stir-actions"><button disabled={!allKeysReady} onClick={buildPayload}>{t('govBuildPayload')}</button></div>
    </>}
    {payload&&!allSigned&&<><h3>{t('govBootstrapStep2')}</h3>
      <details open><summary>{t('govFullPayload')}</summary><p>{t('govFullPayloadHint')}</p><textarea rows={8} readOnly value={payloadText}/><button type="button" onClick={()=>copy(payloadText)}>{t('govCopy')}</button></details>
      {webauthnError&&<p role="alert">{webauthnError}</p>}
      {[...seats.map(s=>['seat-'+s.ordinal,t('govSeat')+' '+s.ordinal]),['guardian',t('govGuardian')]].map(([role,label])=>
        <article key={role} className="stir-form"><h4>{label} <CredentialTypeBadge t={t} credentialType={roleEntry(role).credentialType}/></h4>
          {signatures[role]?<p>{t('govSignatureReady')}</p>:roleEntry(role).credentialType==='WEBAUTHN'?<>
            <div className="stir-actions"><button type="button" onClick={()=>signHereWebauthn(role)}>{t('govSignWithWebauthn')}</button></div>
          </>:<>
            <div className="stir-actions"><button type="button" onClick={()=>signHere(role)}>{t('govSignWithDeviceKey')}</button></div>
            <details><summary>{t('govExportSignTask')}</summary><textarea rows={4} readOnly value={signTask(role)}/><button type="button" onClick={()=>copy(signTask(role))}>{t('govCopy')}</button></details>
            <details><summary>{t('govImportSignature')}</summary><textarea rows={4} onBlur={e=>importSignature(role,e.target.value)} placeholder='{"kind":"SIGNATURE",...}'/></details>
          </>}
        </article>)}
    </>}
    {allSigned&&<><h3>{t('govBootstrapStep3')}</h3><p>{t('govAllCollected')}</p>
      <div className="stir-actions"><button disabled={busy} onClick={submit}>{t('govSubmitBootstrap')}</button></div></>}
  </section>;
}

const CONSTITUTION_FIXED=new Set(['schema','provenanceRequired','historyImmutable','guardianMayGovern','maximumParticipantShareCeiling','constitutionalThreshold']);
// Schema 2 adds the bounds of the governed credit floor (CREDIT_FLOOR_POLICY.md). A schema-1
// constitution keeps working; the seven keys may amend it to schema 2 (never back).
const CONSTITUTION_SCHEMA_2='STIR-MARKET-CONSTITUTION-2';
function withoutCreditBounds(c){const {creditFloorLowestAllowedMinor,creditFloorReviewMaxDays,...rest}=c;return {...rest,schema:'STIR-MARKET-CONSTITUTION-1'};}

function ProposeForm({sdk,t,api,communityId,data,onCreated}) {
  const [action,setAction]=useState('AMEND_CONSTITUTION');
  const [constitution,setConstitution]=useState(()=>({...data.constitution}));
  useEffect(()=>{setConstitution({...data.constitution});},[data.constitutionVersion]);
  const [seatOrdinal,setSeatOrdinal]=useState(1);
  const [newCredentialId,setNewCredentialId]=useState(uuid()),[newCredential,setNewCredential]=useState(null);
  const [guardianCredentialId,setGuardianCredentialId]=useState(uuid()),[guardianCredential,setGuardianCredential]=useState(null);
  // REPLACE_CONTROLLER: a different person takes a suspended seat (CREDENTIAL_RECOVERY.md).
  // The new holder's identifier is generated like the bootstrap controllers': nobody has to invent one.
  const [newControllerId,setNewControllerId]=useState(uuid());
  const newControllerValid=UUID_PATTERN.test(newControllerId.trim());
  const [reason,setReason]=useState(''),[evidenceRefs,setEvidenceRefs]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [open,setOpen]=useState(false);
  const suspendedSeats=data.seats.filter(s=>s.status==='EMERGENCY_SUSPENDED');
  useEffect(()=>{
    if((action!=='ROTATE_CREDENTIAL'&&action!=='REPLACE_CONTROLLER')||suspendedSeats.some(s=>s.ordinal===Number(seatOrdinal)))return;
    if(suspendedSeats.length)setSeatOrdinal(suspendedSeats[0].ordinal);
  },[action,suspendedSeats.map(s=>s.ordinal).join(',')]);
  const seat=data.seats.find(s=>s.ordinal===Number(seatOrdinal));
  const submit=async(e)=>{
    e.preventDefault();setBusy(true);setError('');
    try{
      let after,affectedFields;
      const refs=evidenceRefs.split('\n').map(s=>s.trim()).filter(Boolean);
      if(action==='AMEND_CONSTITUTION') {
        after=constitution;
        // Upgrading schema 1 to 2 adds fields: compare over both key sets.
        affectedFields=[...new Set([...Object.keys(data.constitution),...Object.keys(constitution)])]
          .filter(k=>String(data.constitution[k])!==String(constitution[k]));
      } else if(action==='REMOVE_GUARDIAN') {
        after={guardianCredentialId:String(data.guardianCredentialId),status:'REMOVED'};affectedFields=['guardianCredentialId','status'];
      } else if(action==='APPOINT_GUARDIAN') {
        after={guardianCredentialId,publicKey:guardianCredential?.publicKey,credentialType:guardianCredential?.credentialType,algorithm:guardianCredential?.algorithm};
        affectedFields=['guardianCredentialId','publicKey'];
      } else if(action==='ROTATE_CREDENTIAL') {
        after={affectedSeat:Number(seatOrdinal),oldCredentialId:seat.credential_id,newCredentialId,newPublicKey:newCredential?.publicKey,
          controllerId:seat.controller_id,continuityEvidenceRefs:refs,reason,credentialType:newCredential?.credentialType,algorithm:newCredential?.algorithm};
        affectedFields=['affectedSeat','oldCredentialId','newCredentialId','newPublicKey','controllerId','continuityEvidenceRefs','reason'];
      } else {
        after={affectedSeat:Number(seatOrdinal),oldControllerId:seat.controller_id,oldCredentialId:seat.credential_id,
          controllerId:newControllerId.trim(),newCredentialId,newPublicKey:newCredential?.publicKey,replacementEvidenceRefs:refs,reason,
          noticePeriodDays:REPLACEMENT_NOTICE_DAYS,credentialType:newCredential?.credentialType,algorithm:newCredential?.algorithm};
        affectedFields=['affectedSeat','oldControllerId','oldCredentialId','controllerId','newCredentialId','newPublicKey','replacementEvidenceRefs','reason','noticePeriodDays'];
      }
      const created=await api.propose(communityId,{proposalId:uuid(),actionType:action,after,affectedFields,reason,evidenceRefs:refs});
      // Sent once: close and clear the form, so a second click cannot send the same proposal again
      // (the backend refuses a key already offered in an open proposal anyway: CREDENTIAL_ALREADY_PROPOSED).
      setNewCredential(null);setNewCredentialId(uuid());setGuardianCredential(null);setGuardianCredentialId(uuid());
      setNewControllerId(uuid());setReason('');setEvidenceRefs('');setOpen(false);
      onCreated(created);
    }catch(e){setError(e.message);}finally{setBusy(false);}
  };
  return <details open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{t('govNewProposal')}</summary><form className="stir-form" onSubmit={submit}>
    <label>{t('govActionType')}<select value={action} onChange={e=>setAction(e.target.value)}>
      {['AMEND_CONSTITUTION','APPOINT_GUARDIAN','REMOVE_GUARDIAN','ROTATE_CREDENTIAL','REPLACE_CONTROLLER'].map(a=><option key={a} value={a}>{t('gov'+a)}</option>)}
    </select></label>
    {action==='AMEND_CONSTITUTION'&&<>
      <label>{t('govMinObservations')}<input type="number" min={5} value={constitution.minimumObservationFloor} onChange={e=>setConstitution({...constitution,minimumObservationFloor:Number(e.target.value)})}/></label>
      <label>{t('govMinParticipants')}<input type="number" min={6} value={constitution.minimumParticipantFloor} onChange={e=>setConstitution({...constitution,minimumParticipantFloor:Number(e.target.value)})}/></label>
      <label><input type="checkbox" checked={Boolean(constitution.independenceChecksRequired)} onChange={e=>setConstitution({...constitution,independenceChecksRequired:e.target.checked})}/>{t('govIndependenceChecks')}</label>
      <label><input type="checkbox" checked={Boolean(constitution.concentrationChecksRequired)} onChange={e=>setConstitution({...constitution,concentrationChecksRequired:e.target.checked})}/>{t('govConcentrationChecks')}</label>
      {constitution.schema===CONSTITUTION_SCHEMA_2 ? <fieldset data-testid="gov-credit-bounds"><legend>{t('govCreditBounds')}</legend>
        <p><small>{t('govCreditBoundsHint')}</small></p>
        <label>{t('govCreditFloorLowest')}<input value={constitution.creditFloorLowestAllowedMinor} pattern="0|-[1-9][0-9]{0,29}"
          onChange={e=>setConstitution({...constitution,creditFloorLowestAllowedMinor:e.target.value.trim()})} data-testid="gov-credit-lowest"/></label>
        <label>{t('govCreditReviewMaxDays')}<input type="number" min={30} max={1095} value={constitution.creditFloorReviewMaxDays}
          onChange={e=>setConstitution({...constitution,creditFloorReviewMaxDays:Number(e.target.value)})} data-testid="gov-credit-review-days"/></label>
        {data.constitution.schema!==CONSTITUTION_SCHEMA_2 && <button type="button" className="secondary"
          onClick={()=>setConstitution(withoutCreditBounds(constitution))}>{t('govCreditBoundsRemove')}</button>}
      </fieldset> : <p><button type="button" className="secondary" data-testid="gov-credit-upgrade"
        onClick={()=>setConstitution({...constitution,schema:CONSTITUTION_SCHEMA_2,creditFloorLowestAllowedMinor:INITIAL_CONSTITUTION.creditFloorLowestAllowedMinor,
          creditFloorReviewMaxDays:INITIAL_CONSTITUTION.creditFloorReviewMaxDays})}>{t('govCreditBoundsAdd')}</button>
        <br/><small>{t('govCreditBoundsAddHint')}</small></p>}
      <p><small>{t('govFixedField')}: {[...CONSTITUTION_FIXED].map(k=>`${k}=${data.constitution[k]}`).join(', ')}</small></p>
    </>}
    {action==='APPOINT_GUARDIAN'&&<>
      <label>{t('govCredentialId')}<input value={guardianCredentialId} onChange={e=>{setGuardianCredentialId(e.target.value);setGuardianCredential(null);}}/></label>
      <CredentialRegistrar sdk={sdk} t={t} authorityId={data.authorityId} context="guardian-incoming" credentialId={guardianCredentialId}
        value={guardianCredential} onChange={setGuardianCredential}/>
    </>}
    {(action==='ROTATE_CREDENTIAL'||action==='REPLACE_CONTROLLER')&&<>
      <label>{t('govSeatOrdinal')}<select value={seatOrdinal} onChange={e=>{setSeatOrdinal(e.target.value);setNewCredential(null);}}>{suspendedSeats.map(s=><option key={s.ordinal} value={s.ordinal}>{s.ordinal}</option>)}</select></label>
      {!suspendedSeats.length&&<p role="alert">{t('govRotateNeedsSuspendedSeat')}</p>}
      <label>{t('govCredentialId')}<input value={newCredentialId} onChange={e=>{setNewCredentialId(e.target.value);setNewCredential(null);}}/></label>
      <CredentialRegistrar sdk={sdk} t={t} authorityId={data.authorityId} context={'seat-'+seatOrdinal+'-incoming'} credentialId={newCredentialId}
        value={newCredential} onChange={setNewCredential}/>
      {action==='REPLACE_CONTROLLER'&&<>
        <p role="alert">{t('govReplaceControllerWarning')}</p>
        {seat&&<p><small>{t('govOldController')}: <code>{String(seat.controller_id)}</code></small></p>}
        <label>{t('govNewControllerId')}<input data-testid="replacement-new-controller" required value={newControllerId} onChange={e=>setNewControllerId(e.target.value)}/></label>
        <p><small>{newControllerValid?t('govNewControllerIdHint'):<span role="alert" data-testid="replacement-new-controller-invalid">{t('govNewControllerIdInvalid')}</span>}</small></p>
        <p><small>{t('govReplacementEvidenceHint')}</small></p>
      </>}
    </>}
    <label className="stir-wide">{t('govReason')}<textarea data-testid="proposal-reason" required maxLength={2000} value={reason} onChange={e=>setReason(e.target.value)}/></label>
    <label className="stir-wide">{t('govEvidenceRefs')}<textarea rows={2} value={evidenceRefs} onChange={e=>setEvidenceRefs(e.target.value)}/></label>
    {error&&<p role="alert">{t(error.replace('stir.',''))}</p>}
    <button data-testid="proposal-submit" disabled={busy||
      (action==='APPOINT_GUARDIAN'&&!guardianCredential?.publicKey)||
      ((action==='ROTATE_CREDENTIAL'||action==='REPLACE_CONTROLLER')&&!newCredential?.publicKey)||
      (action==='REPLACE_CONTROLLER'&&(!newControllerValid||!evidenceRefs.trim()))}>{t('govSubmitProposal')}</button>
  </form></details>;
}

function ProposalCard({t,api,data,authorityId,canPublish,canActivate,proposal,onUpdate,onChange}) {
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [guardianSig,setGuardianSig]=useState(''),[possessionSig,setPossessionSig]=useState('');
  const [guardianEnvelopeReady,setGuardianEnvelopeReady]=useState(null),[possessionEnvelopeReady,setPossessionEnvelopeReady]=useState(null);
  // Signing/loading a payload never changes authority-level state (seats, constitution, guardian) -
  // patch this one proposal locally instead of a full refetch. Only activation can actually change
  // that state, so only activation pays for a full refresh(). Firing a full 5-request refetch after
  // every single seat signature (as this used to do) creates a trickling stream of async re-renders
  // that keeps shifting page layout for many seconds after a batch of signatures - long enough to
  // starve real users' attention and to make automated UI tests time out waiting for "stable" layout.
  const run=async(fn,{heavy}={})=>{setBusy(true);setError('');try{const next=await fn();if(heavy)onChange();else onUpdate(next);}catch(e){setError(t(String(e.message||e).replace('stir.','')));}finally{setBusy(false);}};
  const signedOrdinals=new Set((proposal.signatures||[]).map(s=>s.seat_ordinal));
  const [payloadJson,setPayloadJson]=useState(''),[importedSigs,setImportedSigs]=useState({});
  const loadPayload=()=>run(async()=>{const p=await api.signingPayload(proposal.id);setPayloadJson(p.payloadJson);return proposal;});
  const signWithDeviceKey=(seat)=>run(async()=>{
    const {payloadJson}=await api.signingPayload(proposal.id);
    const signer=await getGovernanceSigner(authorityId,'seat-'+seat.ordinal);
    const signatureBase64url=await signer.sign(messageForStoredPayload(DOMAIN,payloadJson));
    return api.sign(proposal.id,{seatOrdinal:seat.ordinal,credentialId:seat.credential_id,signatureBase64url});
  });
  const signWithWebauthn=(seat)=>run(async()=>{
    const {payloadJson}=await api.signingPayload(proposal.id);
    const local=await recalledCredential(authorityId,'seat-'+seat.ordinal);
    if(!local) throw new Error(t('govNoLocalWebauthnCredential'));
    const challenge=await challengeFor(messageForStoredPayload(DOMAIN,payloadJson));
    const credentialEnvelope=await signAssertion({challenge,rpId:local.rpId,webauthnCredentialId:local.webauthnCredentialId,algorithm:local.algorithm});
    return api.sign(proposal.id,{seatOrdinal:seat.ordinal,credentialId:seat.credential_id,credentialEnvelope});
  });
  const submitImported=(seat)=>run(async()=>api.sign(proposal.id,{seatOrdinal:seat.ordinal,credentialId:seat.credential_id,signatureBase64url:importedSigs[seat.ordinal]}));
  const needsRecovery=proposal.actionType==='ROTATE_CREDENTIAL'||proposal.actionType==='REPLACE_CONTROLLER'||proposal.actionType==='APPOINT_GUARDIAN';
  const signGuardianWithDeviceKey=async()=>{const signer=await getGovernanceSigner(authorityId,'guardian');setGuardianSig(await signer.sign(messageForStoredPayload(GUARDIAN_DOMAIN,payloadJson)));setGuardianEnvelopeReady(null);};
  const signGuardianWithWebauthn=async()=>{
    const local=await recalledCredential(authorityId,'guardian');
    if(!local){setError(t('govNoLocalWebauthnCredential'));return;}
    const challenge=await challengeFor(messageForStoredPayload(GUARDIAN_DOMAIN,payloadJson));
    setGuardianEnvelopeReady(await signAssertion({challenge,rpId:local.rpId,webauthnCredentialId:local.webauthnCredentialId,algorithm:local.algorithm}));
  };
  const isReplacement=proposal.actionType==='REPLACE_CONTROLLER';
  const replacement=proposal.replacement||{};
  const newKeyContext=proposal.actionType==='APPOINT_GUARDIAN'?'guardian-incoming':'seat-'+(proposal.after?.affectedSeat??replacement.affectedSeat)+'-incoming';
  const signPossessionWithDeviceKey=async()=>{const signer=await getGovernanceSigner(authorityId,newKeyContext);setPossessionSig(await signer.sign(messageForStoredPayload(POSSESSION_DOMAIN,payloadJson)));setPossessionEnvelopeReady(null);};
  const signPossessionWithWebauthn=async()=>{
    const local=await recalledCredential(authorityId,newKeyContext);
    if(!local){setError(t('govNoLocalWebauthnCredential'));return;}
    const challenge=await challengeFor(messageForStoredPayload(POSSESSION_DOMAIN,payloadJson));
    setPossessionEnvelopeReady(await signAssertion({challenge,rpId:local.rpId,webauthnCredentialId:local.webauthnCredentialId,algorithm:local.algorithm}));
  };
  const executionSignatures=()=>({
    guardianSignature:guardianEnvelopeReady?undefined:guardianSig,guardianEnvelope:guardianEnvelopeReady||undefined,
    newKeyPossessionSignature:possessionEnvelopeReady?undefined:possessionSig,newKeyPossessionEnvelope:possessionEnvelopeReady||undefined});
  const activate=()=>run(async()=>{
    if(!needsRecovery) return api.activate(proposal.id,undefined);
    return api.activate(proposal.id,executionSignatures());
  },{heavy:true});
  // REPLACE_CONTROLLER (CREDENTIAL_RECOVERY.md): the Guardian and new-key signatures do not activate
  // the replacement, they start its public notice period. Activation, once that period is over,
  // takes no signature at all: the server re-checks everything it already holds.
  const startNotice=()=>run(async()=>api.startReplacementNotice(proposal.id,executionSignatures()));
  const activateReplacement=()=>run(async()=>api.activate(proposal.id,undefined),{heavy:true});
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    if(!isReplacement||proposal.state!=='NOTICE_PERIOD')return undefined;
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[isReplacement,proposal.state]);
  const remaining=replacement.noticeEndsAt?Date.parse(replacement.noticeEndsAt)-now:0;
  const noticeOver=proposal.state==='NOTICE_PERIOD'&&(replacement.noticeElapsed||remaining<=0);
  // The replaced holder's objection: signed with the seat's OLD (suspended) key, in its own domain.
  const oldSeat=data.seats.find(s=>s.ordinal===replacement.affectedSeat);
  const oldRole='seat-'+replacement.affectedSeat;
  const [objection,setObjection]=useState(null),[objectionTask,setObjectionTask]=useState('');
  const objectionOpen=isReplacement&&['PROPOSED','PARTIALLY_SIGNED','NOTICE_PERIOD'].includes(proposal.state)&&!noticeOver&&oldSeat?.status==='EMERGENCY_SUSPENDED';
  const loadObjectionTask=()=>run(async()=>{const r=await api.objectionPayload(proposal.id);
    setObjectionTask(JSON.stringify({kind:'SIGN',authorityId,role:oldRole,domain:r.domain,canonicalText:r.payloadJson}));return proposal;});
  const signObjectionWithDeviceKey=()=>run(async()=>{
    if(!await hasGovernanceKey(authorityId,oldRole)) throw new Error(t('govNoLocalKeyForRole'));
    const r=await api.objectionPayload(proposal.id);
    const signer=await getGovernanceSigner(authorityId,oldRole);
    setObjection(await signer.sign(messageForStoredPayload(OBJECTION_DOMAIN,r.payloadJson)));return proposal;});
  const signObjectionWithWebauthn=()=>run(async()=>{
    const local=await recalledCredential(authorityId,oldRole);
    if(!local) throw new Error(t('govNoLocalWebauthnCredential'));
    const r=await api.objectionPayload(proposal.id);
    const challenge=await challengeFor(messageForStoredPayload(OBJECTION_DOMAIN,r.payloadJson));
    setObjection(await signAssertion({challenge,rpId:local.rpId,webauthnCredentialId:local.webauthnCredentialId,algorithm:local.algorithm}));return proposal;});
  const submitObjection=()=>run(async()=>api.object(proposal.id,typeof objection==='string'
    ?{credentialId:oldSeat.credential_id,signatureBase64url:objection}
    :{credentialId:oldSeat.credential_id,credentialEnvelope:objection}),{heavy:true});
  const recoverySigners=<>
    <p>{t('govGuardianSignature')}{guardianEnvelopeReady||guardianSig?<> · {t('govSignatureReady')}</>:null}</p>
    <div className="stir-actions">
      <button type="button" disabled={!payloadJson} onClick={()=>{if(!payloadJson)loadPayload();signGuardianWithDeviceKey();}}>{t('govSignWithDeviceKey')}</button>
      <button type="button" disabled={!payloadJson} onClick={signGuardianWithWebauthn}>{t('govSignWithWebauthn')}</button>
    </div>
    <label>{t('govGuardianSignature')} ({t('govImportSignature')})<input value={guardianSig} onChange={e=>{setGuardianSig(e.target.value);setGuardianEnvelopeReady(null);}}/></label>
    <p>{t('govPossessionSignature')}{possessionEnvelopeReady||possessionSig?<> · {t('govSignatureReady')}</>:null}</p>
    <div className="stir-actions">
      <button type="button" disabled={!payloadJson} onClick={signPossessionWithDeviceKey}>{t('govSignWithDeviceKey')}</button>
      <button type="button" disabled={!payloadJson} onClick={signPossessionWithWebauthn}>{t('govSignWithWebauthn')}</button>
    </div>
    <label>{t('govPossessionSignature')} ({t('govImportSignature')})<input value={possessionSig} onChange={e=>{setPossessionSig(e.target.value);setPossessionEnvelopeReady(null);}}/></label>
  </>;
  return <article className="stir-panel">
    <p><strong>{t('gov'+proposal.actionType)}</strong> · {t('govState'+proposal.state)} · {proposal.signatureCount}/{proposal.required}</p>
    {proposal.reason&&<p>{proposal.reason}</p>}
    {proposal.affectedFields&&<p><small>{proposal.affectedFields.map(k=>`${k}: ${String(proposal.after?.[k])}`).join(' · ')}</small></p>}
    <p><small>{proposal.beforeDigest} → {proposal.afterDigest}</small></p>
    {error&&<p role="alert">{error}</p>}
    {isReplacement&&<div data-testid="replacement-status">
      <p><small>{t('govSeatOrdinal')} {replacement.affectedSeat} · {t('govOldController')}: <code>{String(replacement.oldControllerId)}</code> → {t('govNewController')}: <code>{String(replacement.newControllerId)}</code></small></p>
      {proposal.state!=='ACTIVATED'&&proposal.state!=='OBJECTED'&&<p><small>{t('govReplaceControllerWarning')}</small></p>}
      {proposal.state==='NOTICE_PERIOD'&&<p data-testid="replacement-countdown">{t('govNoticeEndsAt')}: {new Date(replacement.noticeEndsAt).toLocaleString()} · {noticeOver
        ?<strong>{t('govNoticeElapsed')}</strong>
        :<>{t('govNoticeRemaining')}: <strong>{Math.floor(remaining/86400000)} {t('govDaysShort')} {Math.floor(remaining%86400000/3600000)} {t('govHoursShort')}</strong></>}</p>}
      {proposal.state==='OBJECTED'&&<p role="alert">{t('govReplacementObjected')}</p>}
    </div>}
    {proposal.state!=='ACTIVATED'&&proposal.state!=='OBJECTED'&&proposal.state!=='NOTICE_PERIOD'&&canPublish&&<details><summary>{t('govSignatures')}</summary>
      {!payloadJson&&<button disabled={busy} type="button" onClick={loadPayload}>{t('govLoadPayload')}</button>}
      {payloadJson&&data.seats.filter(s=>s.status==='ACTIVE').map(seat=><div key={seat.ordinal}>
        {signedOrdinals.has(seat.ordinal)?<span>{t('govSeat')} {seat.ordinal}: {t('govSignatureReady')}</span>:<>
          <p><small>{t('govSeat')} {seat.ordinal} <CredentialTypeBadge t={t} credentialType={seat.credential_type}/></small></p>
          {seat.credential_type==='WEBAUTHN'
            ?<button disabled={busy} type="button" onClick={()=>signWithWebauthn(seat)}>{t('govSignWithWebauthn')} ({t('govSeat')} {seat.ordinal})</button>
            :<><button disabled={busy} type="button" onClick={()=>signWithDeviceKey(seat)}>{t('govSignWithDeviceKey')} ({t('govSeat')} {seat.ordinal})</button>
              <details><summary>{t('govExportSignTask')}</summary><textarea rows={4} readOnly value={JSON.stringify({kind:'SIGN',authorityId,role:'seat-'+seat.ordinal,domain:DOMAIN,canonicalText:payloadJson})}/>
                <button type="button" onClick={()=>copy(JSON.stringify({kind:'SIGN',authorityId,role:'seat-'+seat.ordinal,domain:DOMAIN,canonicalText:payloadJson}))}>{t('govCopy')}</button></details>
              <details><summary>{t('govImportSignature')}</summary><textarea rows={4} onBlur={e=>{try{const r=JSON.parse(e.target.value);if(r.kind==='SIGNATURE'&&r.role==='seat-'+seat.ordinal)setImportedSigs(prev=>({...prev,[seat.ordinal]:r.signature}));}catch{/* ignore */}}}/>
                {importedSigs[seat.ordinal]&&<button disabled={busy} type="button" onClick={()=>submitImported(seat)}>{t('govSubmitProposal')}</button>}</details></>}
        </>}
      </div>)}
    </details>}
    {!isReplacement&&proposal.state!=='ACTIVATED'&&proposal.signatureCount>=proposal.required&&canActivate&&<details><summary>{t('govActivate')}</summary>
      {needsRecovery&&recoverySigners}
      <div className="stir-actions"><button disabled={busy} onClick={activate}>{t('govActivate')}</button></div>
    </details>}
    {isReplacement&&['PROPOSED','PARTIALLY_SIGNED'].includes(proposal.state)&&proposal.signatureCount>=proposal.required&&canActivate&&<details data-testid="replacement-start-notice"><summary>{t('govStartNotice')}</summary>
      <p><small>{t('govStartNoticeHint')}</small></p>
      {!payloadJson&&<button disabled={busy} type="button" onClick={loadPayload}>{t('govLoadPayload')}</button>}
      {recoverySigners}
      <div className="stir-actions"><button disabled={busy||!(guardianSig||guardianEnvelopeReady)||!(possessionSig||possessionEnvelopeReady)} onClick={startNotice}>{t('govStartNotice')}</button></div>
    </details>}
    {isReplacement&&proposal.state==='NOTICE_PERIOD'&&canActivate&&<div className="stir-actions" data-testid="replacement-activate">
      <button disabled={busy||!noticeOver} onClick={activateReplacement}>{t('govActivate')}</button></div>}
    {objectionOpen&&<details data-testid="replacement-objection"><summary>{t('govObjectWithOldKey')}</summary>
      <p><small>{t('govObjectHint')}</small></p>
      {objection?<p>{t('govSignatureReady')}</p>:oldSeat.credential_type==='WEBAUTHN'
        ?<div className="stir-actions"><button disabled={busy} type="button" onClick={signObjectionWithWebauthn}>{t('govSignWithWebauthn')}</button></div>
        :<>
          <div className="stir-actions"><button disabled={busy} type="button" onClick={signObjectionWithDeviceKey}>{t('govSignWithDeviceKey')}</button></div>
          <details><summary>{t('govExportSignTask')}</summary>
            {!objectionTask&&<button disabled={busy} type="button" onClick={loadObjectionTask}>{t('govLoadPayload')}</button>}
            {objectionTask&&<><textarea rows={4} readOnly value={objectionTask}/><button type="button" onClick={()=>copy(objectionTask)}>{t('govCopy')}</button></>}</details>
          <details><summary>{t('govImportSignature')}</summary><textarea rows={4} onBlur={e=>{try{const r=JSON.parse(e.target.value);if(r.kind==='SIGNATURE'&&r.role===oldRole)setObjection(r.signature);}catch{/* ignore */}}}/></details>
        </>}
      <div className="stir-actions"><button disabled={busy||!objection} onClick={submitObjection}>{t('govObjectionSubmit')}</button></div>
    </details>}
  </article>;
}

export function GuardianPanel({t,api,communityId,authorityId,data,onChange}) {
  const [seatOrdinal,setSeatOrdinal]=useState(1),[reasonCode,setReasonCode]=useState(''),[evidenceRefs,setEvidenceRefs]=useState('');
  const [signature,setSignature]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false);
  const seat=data.seats.find(s=>s.ordinal===Number(seatOrdinal));
  const declaredAt=useMemo(()=>new Date().toISOString(),[]);
  const payload=useMemo(()=>({format:'STIR-KEY-SUSPENSION-1',tenantId:data.tenantId,communityId,authorityId,seat:Number(seatOrdinal),
    credentialId:seat?.credential_id,reasonCode,evidenceRefs:evidenceRefs.split('\n').map(s=>s.trim()).filter(Boolean).sort(),
    sequence:data.nextSequence,declaredAt}),[seatOrdinal,reasonCode,evidenceRefs,seat,data,communityId,authorityId,declaredAt]);
  const payloadText=canonicalText(payload);
  const signHere=async()=>{const signer=await getGovernanceSigner(authorityId,'guardian');setSignature(await signer.sign(messageForOwnPayload(GUARDIAN_DOMAIN,payload)));};
  const signHereWebauthn=async()=>{
    setError('');
    const local=await recalledCredential(authorityId,'guardian');
    if(!local){setError(t('govNoLocalWebauthnCredential'));return;}
    const challenge=await challengeFor(messageForOwnPayload(GUARDIAN_DOMAIN,payload));
    setSignature(await signAssertion({challenge,rpId:local.rpId,webauthnCredentialId:local.webauthnCredentialId,algorithm:local.algorithm}));
  };
  const signTask=JSON.stringify({kind:'SIGN',authorityId,role:'guardian',domain:GUARDIAN_DOMAIN,canonicalText:payloadText});
  const submit=async()=>{
    setBusy(true);setError('');
    const envelopeFields=typeof signature==='string'?{guardianSignature:signature}:{guardianEnvelope:signature};
    try{await api.suspend(communityId,{seatOrdinal:Number(seatOrdinal),credentialId:seat.credential_id,expectedSequence:data.nextSequence,
      declaredAt,reasonCode,evidenceRefs:evidenceRefs.split('\n').map(s=>s.trim()).filter(Boolean),...envelopeFields});onChange();}
    catch(e){setError(t(String(e.message||e).replace('stir.','')));}finally{setBusy(false);}
  };
  if(data.guardianStatus!=='ACTIVE') return <p>{t('govGuardianStatus')}: {data.guardianStatus}</p>;
  return <details><summary>{t('govSuspendSeat')} <CredentialTypeBadge t={t} credentialType={data.guardianCredentialType}/></summary>
    <label>{t('govSeatOrdinal')}<select value={seatOrdinal} onChange={e=>setSeatOrdinal(e.target.value)}>{data.seats.filter(s=>s.status==='ACTIVE').map(s=><option key={s.ordinal} value={s.ordinal}>{s.ordinal}</option>)}</select></label>
    <label>{t('govSuspendReasonCode')}<input required value={reasonCode} onChange={e=>setReasonCode(e.target.value)}/></label>
    <label className="stir-wide">{t('govEvidenceRefs')}<textarea rows={2} value={evidenceRefs} onChange={e=>setEvidenceRefs(e.target.value)}/></label>
    {error&&<p role="alert">{error}</p>}
    {signature?<p>{t('govSignatureReady')}</p>:data.guardianCredentialType==='WEBAUTHN'?<>
      <div className="stir-actions"><button type="button" onClick={signHereWebauthn}>{t('govSignWithWebauthn')}</button></div>
    </>:<>
      <div className="stir-actions"><button type="button" onClick={signHere}>{t('govSignWithDeviceKey')}</button></div>
      <details><summary>{t('govExportSignTask')}</summary><textarea rows={4} readOnly value={signTask}/><button type="button" onClick={()=>copy(signTask)}>{t('govCopy')}</button></details>
      <details><summary>{t('govImportSignature')}</summary><textarea rows={4} onBlur={e=>{try{const r=JSON.parse(e.target.value);if(r.kind==='SIGNATURE'&&r.role==='guardian')setSignature(r.signature);}catch{/* ignore */}}}/></details>
    </>}
    <div className="stir-actions"><button disabled={busy||!signature||!reasonCode.trim()} onClick={submit}>{t('govSuspendSubmit')}</button></div>
  </details>;
}

export function AuthorityDashboard({sdk,t,communityId,data,onChange}) {
  const api=useMemo(()=>marketGovernanceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const refApi=useMemo(()=>referenceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const [proposals,setProposals]=useState([]),[events,setEvents]=useState([]),[audit,setAudit]=useState(null),[history,setHistory]=useState([]);
  const [canPublish,setCanPublish]=useState(false),[revision,setRevision]=useState(0);
  // The guardian need not be a publisher: whoever holds the guardian key on this device also gets its panel.
  const [guardianKeyHere,setGuardianKeyHere]=useState(false);
  useEffect(()=>{Promise.all([hasGovernanceKey(data.authorityId,'guardian'),recalledCredential(data.authorityId,'guardian')])
    .then(([key,credential])=>setGuardianKeyHere(Boolean(key||credential))).catch(()=>setGuardianKeyHere(false));},[data.authorityId]);
  const canActAsGuardian=canPublish||guardianKeyHere;
  useEffect(()=>{Promise.all([api.proposals(communityId),api.events(communityId),api.audit(communityId),api.credentials(communityId)])
    .then(([p,e,a,h])=>{setProposals(p);setEvents(e);setAudit(a);setHistory(h);});refApi.canPublish().then(setCanPublish);},[api,refApi,communityId,revision]);
  const refresh=()=>{onChange();setRevision(n=>n+1);};
  const updateProposal=(updated)=>setProposals(prev=>prev.map(p=>p.id===updated.id?updated:p));
  const authorityId=data.authorityId;
  return <section className="stir-panel"><h2>{t('govTitle')}</h2>
    <p>{t('govAuthorityId')}: <code>{authorityId}</code></p>
    <p>{t('govConstitutionVersion')}: {data.constitutionVersion} · SHA-256: <code>{data.constitutionDigest}</code></p>
    <p>{t('govGuardianStatus')}: {data.guardianStatus} · <small>{t('govGuardianLimitedNote')}</small></p>
    <h3>{t('govSeats')}</h3>
    <ul>{data.seats.map(s=><li key={s.ordinal}>{t('govSeat')} {s.ordinal}: {s.status} · <CredentialTypeBadge t={t} credentialType={s.credential_type}/> · <code>{s.public_key.slice(0,16)}…</code></li>)}</ul>
    {canPublish?<ProposeForm sdk={sdk} t={t} api={api} communityId={communityId} data={{...data,tenantId:sdk.activeTenantId}} onCreated={refresh}/>:<p>{t('govPublisherRequired')}</p>}
    <h3>{t('govProposals')}</h3>
    {proposals.length===0?<p>{t('govNoProposals')}</p>:proposals.map(p=><ProposalCard key={p.id} t={t} api={api} data={{...data,tenantId:sdk.activeTenantId}} authorityId={authorityId} canPublish={canPublish} canActivate={canActAsGuardian} proposal={p} onUpdate={updateProposal} onChange={refresh}/>)}
    <h3>{t('govGuardianStatus')}</h3>
    {canActAsGuardian&&<GuardianPanel t={t} api={api} communityId={communityId} authorityId={authorityId} data={{...data,tenantId:sdk.activeTenantId}} onChange={refresh}/>}
    <h3>{t('govCredentialHistory')}</h3>
    <p><small>{t('govCredentialHistoryHint')}</small></p>
    <ul data-testid="credential-history">{history.map((h,i)=><li key={i}>#{h.event_sequence} · {t('govSeat')} {h.seat_ordinal} · {h.status} · <CredentialTypeBadge t={t} credentialType={h.credential_type}/> · <code>{h.credential_id}</code></li>)}</ul>
    <h3>{t('govAuditLog')}</h3>
    {audit&&<p>{t('govAuditValid')}: {String(audit.valid)} · {audit.eventCount} · SHA-256: <code>{audit.latestDigest}</code></p>}
    <ul>{events.map(e=><li key={e.sequence}>#{e.sequence} {e.event_type}</li>)}</ul>
    <GovernanceSignTool t={t}/>
  </section>;
}

export function Governance({sdk,t}) {
  const api=useMemo(()=>marketGovernanceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const refApi=useMemo(()=>referenceApi(sdk,sdk.activeTenantId),[sdk.activeTenantId]);
  const [phase,setPhase]=useState('loading'),[communityId,setCommunityId]=useState(null),[data,setData]=useState(null),[revision,setRevision]=useState(0);
  // Only a delegated publisher (stir.references.publish, which POST /bootstrap requires) is offered the ceremony;
  // every other member sees that the community has no authority yet, read-only.
  const [canPublish,setCanPublish]=useState(false);
  useEffect(()=>{refApi.canPublish().then(setCanPublish);},[refApi]);
  useEffect(()=>{
    let live=true;
    // Only show the full-page loading placeholder on the very first fetch. A later revision
    // bump (a signature submitted, a proposal activated, a seat suspended...) must refresh the
    // authority data quietly in place - flashing back to 'loading' would unmount the whole
    // dashboard, including every in-progress ProposalCard's locally-held payload/signature state
    // and any <details> the operator has open mid-ceremony.
    if(revision===0)setPhase('loading');
    (async()=>{
      let c;
      try{c=await refApi.community();}catch{if(live)setPhase('noCommunity');return;}
      if(!live)return;
      setCommunityId(c.communityId);
      try{const view=await api.view(c.communityId);if(live){setData(view);setPhase('active');}}
      catch{if(live)setPhase('noAuthority');}
    })();
    return ()=>{live=false;};
  },[api,refApi,revision]);
  if(phase==='loading')return <p>{t('govLoading')}</p>;
  if(phase==='noCommunity')return <section className="stir-panel"><h2>{t('govTitle')}</h2><p role="alert">{t('govNoCommunity')}</p><p>{t('govNoCommunityHint')}</p></section>;
  if(phase==='noAuthority')return canPublish
    ?<BootstrapWizard sdk={sdk} t={t} communityId={communityId} onDone={()=>setRevision(n=>n+1)}/>
    :<section className="stir-panel" data-testid="gov-no-authority-readonly"><h2>{t('govTitle')}</h2><p>{t('govNoAuthorityReadOnly')}</p></section>;
  return <AuthorityDashboard sdk={sdk} t={t} communityId={communityId} data={data} onChange={()=>setRevision(n=>n+1)}/>;
}
