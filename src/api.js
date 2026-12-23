import { createCatalogClient } from './catalog-client.js';
export { listingPayload, offerPayload } from './catalog-client.js';

// TradeService.commit() (and other osTRIS-relayed failures) format their reason as "CODE: detail"
// (see StirOstrisException) - surface that CODE as a distinct, translatable error key
// (stir.errorCODE) instead of collapsing every failure of the same HTTP status into one generic
// "stir.http422" message. Section 13 of the 0.4 brief: a credit-floor rejection must read as "this
// exceeds your credit limit", never "HTTP 422".
function httpError(status, data) {
  const rawMessage = data && typeof data.message === 'string' ? data.message : '';
  // osTRIS's approval and ownership refusals arrive as a bare code (no "CODE: detail" form), and so do
  // the Seven Keys custody/replacement refusals (WebAuthn user verification, synced passkeys, the
  // controller-replacement notice period).
  const match = /^([A-Z_]+): /.exec(rawMessage)
    || /^((?:OPERATION_APPROVAL|CONTROLLER|NOTICE_PERIOD)_[A-Z_]+|USER_(?:VERIFICATION|PRESENCE)_REQUIRED|SYNCED_CREDENTIAL_NOT_ALLOWED)$/.exec(rawMessage);
  const error = new Error(match ? `stir.error${match[1]}` : `stir.http${status}`);
  error.status = status;
  error.detail = rawMessage;
  return error;
}

function apiClient(sdk, tenantId, resource) {
  if (!tenantId || sdk.demo) throw new Error('stir.realSessionRequired');
  const base = `/api/stir/tenants/${encodeURIComponent(tenantId)}${resource}`;
  const request = async (suffix = '', options = {}) => {
    const response = await sdk.fetchWithAuth(base + suffix, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
    // A 200 with an empty body (e.g. TradeService.find() when no trade exists yet) is a real,
    // meaningful `null` - not `{}`. Falling back to `{}` here would hide that distinction from
    // every caller that checks `=== null` (TradeStatus does, to decide whether to show "activate").
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw httpError(response.status, data);
    return data;
  };
  // No Content-Type here: the browser sets multipart/form-data with the correct boundary itself
  // only when it builds the request body, which it does not do if we set the header manually.
  const upload = async (suffix, file) => {
    const form = new FormData();
    form.append('file', file);
    const response = await sdk.fetchWithAuth(base + suffix, { method: 'POST', body: form });
    const text = await response.text();
    const data = text ? JSON.parse(text) : null;
    if (!response.ok) throw httpError(response.status, data);
    return data;
  };
  // Authenticated binary GET (an <img src> cannot carry a bearer token itself): fetch the bytes and
  // hand back a local object URL. Callers must revokeObjectURL it when done (see AttachmentImage).
  const contentUrl = async (suffix) => {
    const response = await sdk.fetchWithAuth(base + suffix);
    if (!response.ok) { const error = new Error(`stir.http${response.status}`); error.status = response.status; throw error; }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  };
  return { base, request, upload, contentUrl };
}
const body = (method, value) => ({ method, body: JSON.stringify(value) });
const query = (filters) => '?' + new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v != null));

export const listingApi = createCatalogClient;

export function participantApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/participants');
  return {
    me: () => request('/me'),
    updateMe: (value) => request('/me', body('PUT', value)),
    view: (userId) => request('/' + encodeURIComponent(userId)),
    // Contextual fulfilment history: described facts, no score, opt-in (AGREEMENT_FULFILMENT.md).
    history: (userId) => request('/' + encodeURIComponent(userId) + '/fulfilment-history'),
    shareHistory: (share) => request('/me/fulfilment-history-sharing', body('PUT', { share })),
  };
}

export function negotiationApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/negotiations');
  return {
    list: (filters, signal) => request(query(filters), { signal }),
    read: (id) => request('/' + encodeURIComponent(id)),
    counter: (id, value) => request('/' + encodeURIComponent(id) + '/offers', body('POST', value)),
    // expectedParties: { payerUserId, payeeUserId } as shown to the user; the server refuses any other.
    // acknowledgeOpenQuestions: required when the offer leaves questions open (STRUCTURED_TERMS_AND_NEEDS.md).
    accept: (id, offerId, expectedVersion, shareReferenceObservation=false, expectedParties=null, acknowledgeOpenQuestions=false) => request('/' + encodeURIComponent(id) + '/accept', body('POST', { offerId, expectedVersion, ...(shareReferenceObservation?{shareReferenceObservation:true}:{}),
      ...(expectedParties?{expectedPayerUserId:expectedParties.payerUserId,expectedPayeeUserId:expectedParties.payeeUserId}:{}),
      ...(acknowledgeOpenQuestions?{acknowledgeOpenQuestions:true}:{}) })),
    decline: (id, expectedVersion) => request('/' + encodeURIComponent(id) + '/decline', body('POST', { expectedVersion })),
  };
}

export function agreementApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/agreements');
  return {
    list: (filters, signal) => request(query(filters), { signal }),
    read: (id) => request('/' + encodeURIComponent(id)),
  };
}

/** Per-obligation fulfilment, typed declarations and amendments of one Agreement (AGREEMENT_FULFILMENT.md). */
export function fulfilmentApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/agreements');
  const base = (agreementId) => '/' + encodeURIComponent(agreementId);
  return {
    view: (agreementId) => request(base(agreementId) + '/obligations'),
    declare: (agreementId, obligationId, value) => request(base(agreementId) + '/obligations/' + encodeURIComponent(obligationId) + '/events', body('POST', value)),
    amendments: (agreementId) => request(base(agreementId) + '/amendments'),
    propose: (agreementId, value) => request(base(agreementId) + '/amendments', body('POST', value)),
    accept: (agreementId, amendmentId) => request(base(agreementId) + '/amendments/' + encodeURIComponent(amendmentId) + '/accept', body('POST', {})),
    reject: (agreementId, amendmentId) => request(base(agreementId) + '/amendments/' + encodeURIComponent(amendmentId) + '/reject', body('POST', {})),
    attempts: (agreementId) => request(base(agreementId) + '/trade/attempts'),
  };
}

// Agreement cases (stir-doc/AGREEMENT_CASES.md).
export function caseApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '');
  const c = (caseId) => '/cases/' + encodeURIComponent(caseId);
  const post = (path, value = {}) => request(path, body('POST', value));
  return {
    review: () => request('/case-review'),
    configure: (value) => request('/case-review', body('PUT', value)),
    list: () => request('/cases'),
    forAgreement: (agreementId) => request('/agreements/' + encodeURIComponent(agreementId) + '/cases'),
    open: (agreementId, value) => post('/agreements/' + encodeURIComponent(agreementId) + '/cases', value),
    view: (caseId) => request(c(caseId)),
    evidence: (caseId, value) => post(c(caseId) + '/evidence', value),
    take: (caseId) => post(c(caseId) + '/take'),
    contain: (caseId, value) => post(c(caseId) + '/containment', value),
    lift: (caseId) => post(c(caseId) + '/containment/lift'),
    finding: (caseId, value) => post(c(caseId) + '/findings', value),
    attribution: (caseId, value) => post(c(caseId) + '/attributions', value),
    sanction: (caseId, value) => post(c(caseId) + '/sanctions', value),
    waive: (caseId, decisionId) => post(c(caseId) + '/decisions/' + encodeURIComponent(decisionId) + '/waive'),
    appeal: (caseId, decisionId, value) => post(c(caseId) + '/decisions/' + encodeURIComponent(decisionId) + '/appeal', value),
    finalize: (caseId, decisionId) => post(c(caseId) + '/decisions/' + encodeURIComponent(decisionId) + '/finalize'),
    decideAppeal: (caseId, appealId, value) => post(c(caseId) + '/appeals/' + encodeURIComponent(appealId) + '/decide', value),
    withdraw: (caseId, value) => post(c(caseId) + '/withdraw', value),
    prepareRemedy: (caseId) => post(c(caseId) + '/remedies'),
    remedyPayload: (caseId, remedyId) => request(c(caseId) + '/remedies/' + encodeURIComponent(remedyId) + '/signing-payload'),
    signRemedy: (caseId, remedyId, value) => post(c(caseId) + '/remedies/' + encodeURIComponent(remedyId) + '/signatures', value),
    commitRemedy: (caseId, remedyId) => post(c(caseId) + '/remedies/' + encodeURIComponent(remedyId) + '/commit'),
  };
}

export function economicApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/economic');
  return {
    marketplace: () => request('/marketplace'),
    bootstrapMarketplace: (value) => request('/marketplace/bootstrap', body('POST', value)),
    me: () => request('/me'),
    activate: (publicKeyBase64url) => request('/activate', body('POST', { publicKeyBase64url })),
  };
}

const approvalHeader = (approval) => (approval ? { 'X-Operation-Approval': approval } : {});

export function deviceApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/economic/devices');
  return {
    list: () => request(''),
    // `approval` is a per-operation approval (see requestApproval): relayed as a header, kept only
    // in memory for this one call, never stored.
    add: (label, publicKeyBase64url, approval) => request('', { ...body('POST', { label, publicKeyBase64url }), headers: approvalHeader(approval) }),
    revoke: (credentialId, approval) => request('/' + encodeURIComponent(credentialId) + '/revoke', { ...body('POST'), headers: approvalHeader(approval) }),
    addIntent: (publicKeyBase64url) => request('/approval-intent', body('POST', { publicKeyBase64url })),
    revokeIntent: (credentialId) => request('/' + encodeURIComponent(credentialId) + '/revoke/approval-intent', body('POST')),
    /**
     * Asks the identity service to approve exactly one operation (the intent STIR described), in this
     * workspace (tenant-scoped path: the platform refuses a tenant header on unscoped paths), with a
     * fresh authenticator code. Returns the approval token; throws an Error whose message is a
     * translatable key. The code is sent once and not kept.
     */
    requestApproval: async (intent, code) => {
      const response = await sdk.fetchWithAuth(`/api/shell/v1/tenants/${encodeURIComponent(tenantId)}/operation-approvals`, { method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: intent.action, resource: intent.resource, intentDigest: intent.intentDigest, code }) });
      const text = await response.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch { data = null; }
      if (response.ok && data?.approvalToken) return data.approvalToken;
      const key = { INVALID_TOTP: 'approvalInvalidCode', MFA_NOT_ENABLED: 'approvalMfaRequired', RATE_LIMITED: 'approvalRateLimited' }[data?.code] || 'approvalFailed';
      const error = new Error('stir.' + key);
      error.status = response.status;
      throw error;
    },
  };
}

export function attachmentApi(sdk, tenantId) {
  const { request, upload, contentUrl } = apiClient(sdk, tenantId, '');
  return {
    listingPhotos: (listingId) => request('/listings/' + encodeURIComponent(listingId) + '/photos'),
    uploadListingPhoto: (listingId, file) => upload('/listings/' + encodeURIComponent(listingId) + '/photos', file),
    uploadAvatar: (file) => upload('/participants/me/avatar', file),
    remove: (attachmentId) => request('/attachments/' + encodeURIComponent(attachmentId), { method: 'DELETE' }),
    contentUrl: (attachmentId) => contentUrl('/attachments/' + encodeURIComponent(attachmentId) + '/content'),
  };
}

export function notificationApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/notifications');
  return {
    list: (page = 0, size = 20) => request(query({ page, size })),
    unreadCount: () => request('/unread-count'),
    markRead: (id) => request('/' + encodeURIComponent(id) + '/read', body('POST')),
  };
}

export function moderationApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '');
  return {
    report: (targetType, targetId, reason) => request('/reports', body('POST', { targetType, targetId, reason })),
    canModerate: () => request('/moderation/access').then(() => true).catch(() => false),
    openReports: (page = 0, size = 20) => request('/moderation/reports' + query({ page, size })),
    dismiss: (reportId) => request('/moderation/reports/' + encodeURIComponent(reportId) + '/dismiss', body('POST')),
    hide: (reportId) => request('/moderation/reports/' + encodeURIComponent(reportId) + '/hide', body('POST')),
    restoreListing: (listingId) => request('/moderation/listings/' + encodeURIComponent(listingId) + '/restore', body('POST')),
  };
}

/** No tenant, no auth: public instance branding, readable before login. */
export function instanceApi(sdk) {
  return { get: async () => {
    const response = await sdk.fetchWithAuth('/api/stir/instance');
    if (!response.ok) throw new Error('stir.http' + response.status);
    return response.json();
  } };
}

export function tradeApi(sdk, tenantId) {
  const { request } = apiClient(sdk, tenantId, '/agreements');
  const base = (agreementId) => '/' + encodeURIComponent(agreementId) + '/trade';
  return {
    find: (agreementId) => request(base(agreementId)),
    signingPayload: (agreementId) => request(base(agreementId) + '/signing-payload'),
    activate: (agreementId) => request(base(agreementId) + '/activate', body('POST')),
    authorize: (agreementId, credentialId, signatureBase64url) => request(base(agreementId) + '/authorizations', body('POST', { credentialId, signatureBase64url })),
    commit: (agreementId) => request(base(agreementId) + '/commit', body('POST')),
    sync: (agreementId) => request(base(agreementId) + '/sync', body('POST')),
  };
}

export function referenceApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references');
  return {list:()=>request(),create:r=>request('',body('POST',r)),view:id=>request('/'+encodeURIComponent(id)),
    community:()=>request('/community'),
    history:id=>request('/'+encodeURIComponent(id)+'/history'),proposals:id=>request('/'+encodeURIComponent(id)+'/proposals'),
    seedHistory:id=>request('/'+encodeURIComponent(id)+'/seed-history'),
    propose:(id,r)=>request('/'+encodeURIComponent(id)+'/proposals',body('POST',r)),
    publish:(id,decision)=>request('/proposals/'+encodeURIComponent(id)+'/publish',body('POST',{decision})),
    canPublish:()=>request('/publish-access').then(()=>true).catch(()=>false),
    context:id=>request('/agreements/'+encodeURIComponent(id)+'/context'),
    observations:id=>request('/'+encodeURIComponent(id)+'/observations'),
    evidenceManifest:id=>request('/'+encodeURIComponent(id)+'/evidence-manifest'),
    policy:(id,r)=>request('/'+encodeURIComponent(id)+'/policies',body('POST',r)),
    independence:userId=>request('/participants/'+encodeURIComponent(userId)+'/independence'),
    refreshIndependence:userId=>request('/participants/'+encodeURIComponent(userId)+'/independence-refresh',body('POST',{})),
    // Objections and their reasoned answers (REFERENCE_OBJECTIONS.md).
    objections:id=>request('/'+encodeURIComponent(id)+'/objections'),
    objectionSummary:id=>request('/'+encodeURIComponent(id)+'/objections/summary'),
    object:(id,r)=>request('/'+encodeURIComponent(id)+'/objections',body('POST',r)),
    withdrawObjection:objectionId=>request('/objections/'+encodeURIComponent(objectionId)+'/withdraw',body('POST',{})),
    answerObjection:(objectionId,r)=>request('/objections/'+encodeURIComponent(objectionId)+'/answer',body('POST',r))};
}
export function integrityApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references/integrity');
  return {
    signal:r=>request('/signals',body('POST',r)),
    decide:(caseId,r)=>request('/cases/'+encodeURIComponent(caseId)+'/decisions',body('POST',r)),
    cases:definitionId=>request('/definitions/'+encodeURIComponent(definitionId)+'/cases'),
    history:caseId=>request('/cases/'+encodeURIComponent(caseId)+'/history')};
}
/** Ordinary community governance (ORDINARY_GOVERNANCE.md) - quorum-based, explicitly separate
 * from Seven Keys (marketGovernanceApi below). Pure data layer: no screen/route/branding
 * assumptions belong here, only the HTTP contract, so any future presentation can reuse it. */
export function ordinaryGovernanceApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references/governance/ordinary');
  return {
    settings:communityId=>request('/settings/'+encodeURIComponent(communityId)),
    setEnabled:(communityId,enabled)=>request('/settings/'+encodeURIComponent(communityId),body('PUT',{enabled})),
    members:communityId=>request('/members/'+encodeURIComponent(communityId)),
    addMember:(communityId,userId)=>request('/members/'+encodeURIComponent(communityId)+'/'+encodeURIComponent(userId),{method:'POST'}),
    removeMember:(communityId,userId)=>request('/members/'+encodeURIComponent(communityId)+'/'+encodeURIComponent(userId),{method:'DELETE'}),
    currentPolicy:communityId=>request('/policy/'+encodeURIComponent(communityId)),
    setPolicy:(communityId,r)=>request('/policy/'+encodeURIComponent(communityId),body('POST',r)),
    proposePublishReference:(definitionId,referenceProposalId)=>request('/proposals/'+encodeURIComponent(definitionId)+'/reference/'+encodeURIComponent(referenceProposalId),{method:'POST'}),
    proposePolicyChange:(definitionId,r)=>request('/proposals/'+encodeURIComponent(definitionId)+'/policy',body('POST',r)),
    proposeRetentionPolicyChange:(communityId,r)=>request('/proposals/community/'+encodeURIComponent(communityId)+'/retention-policy',body('POST',r)),
    proposeCommunitySeed:(definitionId,r)=>request('/proposals/'+encodeURIComponent(definitionId)+'/seed',body('POST',r)),
    proposeEssentialNeedsChange:(communityId,r)=>request('/proposals/community/'+encodeURIComponent(communityId)+'/essential-needs',body('POST',r)),
    proposeIdentityRequirementChange:(communityId,r)=>request('/proposals/community/'+encodeURIComponent(communityId)+'/identity-requirements',body('POST',r)),
    proposeCharterChange:(communityId,r)=>request('/proposals/community/'+encodeURIComponent(communityId)+'/charter',body('POST',r)),
    proposeCreditFloorChange:(communityId,r)=>request('/proposals/community/'+encodeURIComponent(communityId)+'/credit-floor',body('POST',r)),
    proposals:communityId=>request('/proposals/community/'+encodeURIComponent(communityId)),
    proposal:proposalId=>request('/proposal/'+encodeURIComponent(proposalId)),
    votes:proposalId=>request('/proposal/'+encodeURIComponent(proposalId)+'/votes'),
    electorate:proposalId=>request('/proposal/'+encodeURIComponent(proposalId)+'/electorate'),
    vote:(proposalId,choice)=>request('/proposal/'+encodeURIComponent(proposalId)+'/vote',body('POST',{choice})),
    close:proposalId=>request('/proposal/'+encodeURIComponent(proposalId)+'/close',{method:'POST'}),
    execute:proposalId=>request('/proposal/'+encodeURIComponent(proposalId)+'/execute',{method:'POST'}),
  };
}
/** Identity verification (IDENTITY_VERIFICATION.md). The session and upload tokens travel in headers, never in a URL. */
export function identityApi(sdk,tenantId) {
  const {base,request,contentUrl}=apiClient(sdk,tenantId,'/identity/v1');
  const id=encodeURIComponent, post=(path,value={},headers={})=>request(path,{...body('POST',value),headers});
  return {
    me:()=>request('/me'), erase:()=>request('/me',{method:'DELETE'}), badge:userId=>request('/participants/'+id(userId)),
    start:r=>post('/verifications',r), cancel:v=>post('/verifications/'+id(v)+'/cancel'),
    slot:(v,session,kind)=>post('/verifications/'+id(v)+'/uploads',{kind},{'X-Identity-Session':session}),
    upload:async(v,slot,picture)=>{
      const response=await sdk.fetchWithAuth(base+'/verifications/'+id(v)+'/uploads/'+id(slot.uploadId),{method:'PUT',body:picture,headers:{'Content-Type':'image/jpeg','X-Identity-Upload':slot.uploadToken}});
      const text=await response.text(); let data=null; try { data=text?JSON.parse(text):null; } catch { /* a proxy's own error page */ }
      if(!response.ok) throw httpError(response.status,data);
      return data;
    },
    submit:(v,session)=>post('/verifications/'+id(v)+'/submit',{},{'X-Identity-Session':session}),
    operators:()=>request('/operators'), setRoles:(userId,roles)=>request('/operators/'+id(userId),body('PUT',{roles})),
    reviews:()=>request('/reviews'), take:v=>post('/reviews/'+id(v)+'/take'), picture:(v,p)=>contentUrl('/reviews/'+id(v)+'/pictures/'+id(p)), decide:(v,r)=>post('/reviews/'+id(v)+'/decision',r),
    settings:()=>request('/admin/settings'), configure:r=>request('/admin/settings',body('PUT',r)), verifications:page=>request('/admin/verifications'+query({page})), revoke:c=>post('/admin/credentials/'+id(c)+'/revoke'),
    dashboard:()=>request('/security/dashboard'), providerState:(p,state)=>request('/security/providers/'+id(p),body('PUT',{state})),
    invalidateSessions:()=>post('/security/invalidate-sessions'), purgeEvidence:()=>post('/security/purge-evidence'), forceReverification:()=>post('/security/force-reverification'),
    requirements:()=>request('/requirements'), setRequirements:r=>request('/requirements',body('PUT',r)),
  };
}
/** Essential needs (ESSENTIAL_NEEDS.md): the policy, private claims and their public status. */
export function essentialNeedsApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/essential-needs');
  return {
    policy:()=>request('/policy'), setPolicy:r=>request('/policy',body('PUT',r)),
    claim:r=>request('/claims',body('POST',r)), mine:()=>request('/claims/mine'), pending:()=>request('/claims/pending'),
    withdraw:id=>request('/claims/'+encodeURIComponent(id)+'/withdraw',body('POST',{})),
    decide:(id,r)=>request('/claims/'+encodeURIComponent(id)+'/decision',body('POST',r)),
    status:listingId=>request('/listings/'+encodeURIComponent(listingId)),
  };
}
/** Who decides what and the community's own statement (COMMUNITY_CHARTER.md). */
export function charterApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/charter');
  return { overview:()=>request(''), history:()=>request('/history'), setStatement:r=>request('/statement',body('PUT',r)) };
}
/** The governed credit floor (CREDIT_FLOOR_POLICY.md): read by every participant with its provenance;
 * set directly by the community authority only while ordinary governance is off. Amounts in minor units. */
export function creditFloorApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/credit-floor');
  return {
    view:()=>request(''),
    history:()=>request('/history'),
    set:r=>request('',body('PUT',r)),
  };
}
/** Purpose-specific consent lifecycle (CONSENT_RETENTION.md): view/withdraw only - grant/decline
 * is captured automatically at Agreement acceptance, never through this API. */
export function consentApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references/consent');
  return {
    mine:()=>request('/mine'),
    view:consentId=>request('/'+encodeURIComponent(consentId)),
    withdraw:(consentId,reason)=>request('/'+encodeURIComponent(consentId)+'/withdraw',body('POST',{reason})),
  };
}
/** Retention policy and the one real deletion-lifecycle action, anonymization
 * (CONSENT_RETENTION.md). Publisher/community-authority gated, like reference policy. */
export function retentionApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references/retention');
  return {
    currentPolicy:communityId=>request('/policy/'+encodeURIComponent(communityId)),
    setPolicy:(communityId,r)=>request('/policy/'+encodeURIComponent(communityId),body('POST',r)),
    status:observationId=>request('/observation/'+encodeURIComponent(observationId)+'/status'),
    due:definitionId=>request('/definition/'+encodeURIComponent(definitionId)+'/due'),
    anonymize:(observationId,reason)=>request('/observation/'+encodeURIComponent(observationId)+'/anonymize',body('POST',{reason})),
  };
}
export function marketGovernanceApi(sdk,tenantId) {
  const {request}=apiClient(sdk,tenantId,'/references/governance');
  return {
    view:id=>request('/'+encodeURIComponent(id)),
    events:id=>request('/'+encodeURIComponent(id)+'/events'),
    audit:id=>request('/'+encodeURIComponent(id)+'/audit'),
    proposals:id=>request('/'+encodeURIComponent(id)+'/proposals'),
    credentials:id=>request('/'+encodeURIComponent(id)+'/credentials'),
    bootstrap:r=>request('/bootstrap',body('POST',r)),
    beginWebauthnRegistration:r=>request('/webauthn/register/begin',body('POST',r)),
    finishWebauthnRegistration:r=>request('/webauthn/register/finish',body('POST',r)),
    propose:(community,r)=>request('/'+encodeURIComponent(community)+'/proposals',body('POST',r)),
    proposal:id=>request('/proposals/'+encodeURIComponent(id)),
    signingPayload:id=>request('/proposals/'+encodeURIComponent(id)+'/signing-payload'),
    sign:(id,r)=>request('/proposals/'+encodeURIComponent(id)+'/signatures',body('POST',r)),
    activate:(id,r)=>request('/proposals/'+encodeURIComponent(id)+'/activate',body('POST',r||{})),
    // REPLACE_CONTROLLER: the Guardian + new-key signatures start the public notice period; the
    // replaced seat's own (suspended) key may object during it, which cancels the replacement.
    startReplacementNotice:(id,r)=>request('/proposals/'+encodeURIComponent(id)+'/replacement-notice',body('POST',r)),
    objectionPayload:id=>request('/proposals/'+encodeURIComponent(id)+'/objection-payload'),
    object:(id,r)=>request('/proposals/'+encodeURIComponent(id)+'/objection',body('POST',r)),
    suspend:(community,r)=>request('/'+encodeURIComponent(community)+'/emergency-suspensions',body('POST',r)),
  };
}
