export interface Brand {
  name: string
  /** Official registrable domains (eTLD+1). */
  domains: string[]
  /** Name fragment checked inside hostnames for combo-squats (e.g. "metamask-wallet.io"). */
  keyword?: string
  crypto?: boolean
}

export const BRANDS: Brand[] = [
  // STANDBY's own production site. Rated official so the scanner doesn't flag itself, while every OTHER
  // vercel.app / netlify.app / github.io … host still gets the free-hosting rule.
  { name: 'STANDBY', domains: ['standby-titan.vercel.app'] },
  { name: 'PayPal', domains: ['paypal.com', 'paypal.me'], keyword: 'paypal' },
  { name: 'Google', domains: ['google.com', 'gmail.com', 'youtube.com', 'goo.gl', 'google.com.ng'], keyword: 'google' },
  { name: 'Apple', domains: ['apple.com', 'icloud.com'], keyword: 'icloud' },
  { name: 'Microsoft', domains: ['microsoft.com', 'live.com', 'office.com', 'outlook.com', 'microsoftonline.com', 'microsoft365.com', 'office365.com', 'sharepoint.com', 'msn.com', 'bing.com', 'azure.com'], keyword: 'microsoft' },
  { name: 'Amazon', domains: ['amazon.com', 'amazon.co.uk'], keyword: 'amazon' },
  { name: 'GitHub', domains: ['github.com', 'githubusercontent.com'] },
  { name: 'Netflix', domains: ['netflix.com'], keyword: 'netflix' },
  { name: 'Facebook', domains: ['facebook.com', 'fb.com', 'meta.com'], keyword: 'facebook' },
  { name: 'Instagram', domains: ['instagram.com'], keyword: 'instagram' },
  { name: 'WhatsApp', domains: ['whatsapp.com', 'wa.me'], keyword: 'whatsapp' },
  { name: 'X (Twitter)', domains: ['x.com', 'twitter.com', 't.co'], keyword: 'twitter' },
  { name: 'Telegram', domains: ['telegram.org', 't.me'], keyword: 'telegram' },
  { name: 'Discord', domains: ['discord.com', 'discord.gg'], keyword: 'discord' },
  { name: 'MetaMask', domains: ['metamask.io'], keyword: 'metamask', crypto: true },
  { name: 'Binance', domains: ['binance.com'], keyword: 'binance', crypto: true },
  { name: 'Coinbase', domains: ['coinbase.com'], keyword: 'coinbase', crypto: true },
  { name: 'Uniswap', domains: ['uniswap.org'], keyword: 'uniswap', crypto: true },
  { name: 'OpenSea', domains: ['opensea.io'], keyword: 'opensea', crypto: true },
  { name: 'Phantom', domains: ['phantom.app', 'phantom.com'], keyword: 'phantom', crypto: true },
  { name: 'Trust Wallet', domains: ['trustwallet.com'], keyword: 'trustwallet', crypto: true },
  { name: 'Ledger', domains: ['ledger.com'], keyword: 'ledger', crypto: true },
  { name: 'Trezor', domains: ['trezor.io'], keyword: 'trezor', crypto: true },
  { name: 'Kraken', domains: ['kraken.com'], keyword: 'kraken', crypto: true },
  { name: 'Bybit', domains: ['bybit.com'], keyword: 'bybit', crypto: true },
  { name: 'OKX', domains: ['okx.com', 'oklink.com', 'okex.com'], keyword: 'okx', crypto: true },
  { name: 'KuCoin', domains: ['kucoin.com'], keyword: 'kucoin', crypto: true },
  { name: 'Etherscan', domains: ['etherscan.io'], keyword: 'etherscan', crypto: true },
  { name: 'Blockchain.com', domains: ['blockchain.com'], crypto: true },
  { name: 'Rabby', domains: ['rabby.io'], keyword: 'rabby', crypto: true },
  { name: 'Mantle', domains: ['mantle.xyz'], crypto: true },
  { name: 'Revoke.cash', domains: ['revoke.cash'], crypto: true },
  { name: 'WalletConnect', domains: ['walletconnect.com', 'walletconnect.network', 'reown.com'], keyword: 'walletconnect', crypto: true },
  { name: 'Chase', domains: ['chase.com'] },
  { name: 'Bank of America', domains: ['bankofamerica.com'], keyword: 'bankofamerica' },
  { name: 'Wells Fargo', domains: ['wellsfargo.com'], keyword: 'wellsfargo' },
  { name: 'GTBank', domains: ['gtbank.com'], keyword: 'gtbank' },
  { name: 'Opay', domains: ['opayweb.com'], keyword: 'opay' },
  { name: 'Paystack', domains: ['paystack.com'], keyword: 'paystack' },
  { name: 'Flutterwave', domains: ['flutterwave.com'], keyword: 'flutterwave' },
]

export const SHORTENERS = new Set([
  'bit.ly', 'bitly.com', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'cutt.ly', 'rebrand.ly',
  'shorturl.at', 'rb.gy', 't.ly', 's.id', 'tiny.cc', 'v.gd', 'shorte.st', 'adf.ly', 'bl.ink', 'lnkd.in',
  'tr.im', 'qr.ae', 'clck.ru', 'surl.li', 'urlz.fr',
])

/** TLDs that are cheap/free and heavily abused in phishing reports. */
export const HIGH_RISK_TLDS = new Set(['tk', 'ml', 'ga', 'cf', 'gq', 'zip', 'mov'])
export const SUSPICIOUS_TLDS = new Set([
  'top', 'click', 'xyz', 'work', 'rest', 'cam', 'icu', 'buzz', 'sbs', 'cfd', 'lol', 'monster', 'country',
  'support', 'live', 'cyou', 'quest', 'bond', 'shop', 'online', 'site', 'website', 'fun', 'space', 'info',
  'claims', 'gift', 'win', 'loan', 'bid', 'review', 'party', 'kim', 'men', 'su',
])

/** Second-level public suffixes, so we can find the registrable domain without a full PSL. */
export const MULTI_PART_SUFFIXES = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'com.ng', 'org.ng', 'gov.ng', 'edu.ng', 'com.au', 'net.au',
  'co.za', 'com.br', 'co.jp', 'co.in', 'co.ke', 'com.gh', 'com.mx', 'com.tr', 'co.nz', 'com.sg',
  'github.io', 'vercel.app', 'netlify.app', 'pages.dev', 'web.app', 'firebaseapp.com', 'herokuapp.com',
  'blogspot.com', 'weebly.com', 'wixsite.com', 'glitch.me', 'repl.co', 'workers.dev', 'ipfs.io',
])

/** Free hosting where anyone can publish a page under a subdomain. */
export const FREE_HOSTING = new Set([
  'github.io', 'vercel.app', 'netlify.app', 'pages.dev', 'web.app', 'firebaseapp.com', 'herokuapp.com',
  'blogspot.com', 'weebly.com', 'wixsite.com', 'glitch.me', 'repl.co', 'workers.dev', 'ipfs.io',
])

/**
 * Hosts the app is itself served from (set at start-up from location.hostname). Only the exact registrable host
 * is trusted: for free hosts that is the single project hostname, never the shared suffix like vercel.app.
 */
const SELF_HOSTS = new Set<string>()
export function registerSelfHost(hostname: string): void {
  const h = hostname.trim().toLowerCase().replace(/\.$/, '')
  if (!h || h === 'localhost' || /^[\d.]+$/.test(h) || h.includes(':') || h.endsWith('.local') || !h.includes('.')) return
  SELF_HOSTS.add(h)
}
export const isSelfHost = (host: string) => SELF_HOSTS.has(host)
