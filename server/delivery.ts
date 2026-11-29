import { realpathSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';

// Paths the agent may never hand to the phone, even by accident.
const DENY = /(^|\/)(\.ssh|\.gnupg|\.aws|\.config\/gcloud|Keychains)(\/|$)|(^|\/)\.env(\.|$)|auth\.json$|credentials|\.pem$|\.p12$|\.key$|id_(rsa|ed25519|ecdsa)|internal\.token$|duet\.db/i;
const PSEUDO_FS = /(^|\/)(proc|sys|dev)(\/|$)/i;
const BROWSER_SECRET = /(^|\/)(cookies|login data|web data|local state)(\.|$)/i;

const norm = (p: string) => p.replaceAll('\\', '/');
const denied = (p: string) => {
  const n = norm(p);
  return DENY.test(n) || PSEUDO_FS.test(n) || (/(chrome|chromium|edge|brave)/i.test(n) && BROWSER_SECRET.test(n));
};

/** Resolve symlinks before applying the secrets denylist, since copyFileSync follows them too. */
export function deliverySource(path: string): string {
  if (!isAbsolute(path)) throw new Error('path must be absolute');
  const requested = resolve(path);
  if (denied(requested)) throw new Error('that path looks like secrets; refusing to deliver it');
  const src = realpathSync(requested);
  if (denied(src)) throw new Error('that path looks like secrets; refusing to deliver it');
  return src;
}
