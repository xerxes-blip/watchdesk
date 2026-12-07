// Detection engine ported from STANDBY (/workspace/standby/src/engine).
// file.ts and network.ts are browser-only features and were not ported.
export * from './types'
export { checkLink, splitHost, findImpersonation } from './link'
export { scanMessage, extractLinks, messageLinkResults, isOtpNotice } from './message'
export { checkWallet, decodeCalldata, MAX_UINT256, SELECTORS } from './wallet'
export { detectSecrets, redactSecrets } from './seed'
export { buildResult, mergeFindings, SEVERITY_WEIGHT } from './scoring'
export { registerSelfHost } from './brands'
