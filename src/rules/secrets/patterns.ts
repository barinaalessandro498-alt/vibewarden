import { entropy, stripKnownPrefix } from '../../core/mask.ts';

export interface PatternContext {
  /** Resto della riga dopo il match. */
  rest: string;
  nextLine: string;
}

export interface SecretPattern {
  type: string;
  ruleId: string;
  /**
   * Sempre con flag g e quantificatori limitati ({n,m}, mai .* annidati):
   * il tempo resta lineare anche su input ostili.
   */
  regex: RegExp;
  /** Decide il ruleId finale, oppure null per scartare il match. */
  classify?: (value: string, ctx: PatternContext) => string | null;
  mask?: (value: string) => string;
  /** Valore da cui calcolare l'impronta, se non è il match stesso. */
  fingerprintSource?: (value: string, ctx: PatternContext) => string;
  /** JWT e PEM hanno struttura propria: il filtro segnaposto/entropia non si applica. */
  skipPlaceholderCheck?: boolean;
}

const PEM_BODY = /^(?:\\n|\s)*[A-Za-z0-9+/]{40}/;

function jwtRole(token: string): string | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (json !== null && typeof json === 'object' && 'role' in json) {
      return typeof json.role === 'string' ? json.role : null;
    }
  } catch {
    // non è un JWT decodificabile
  }
  return null;
}

export const SECRET_PATTERNS: SecretPattern[] = [
  {
    type: 'Anthropic API key',
    ruleId: 'SEC001',
    regex: /\bsk-ant-(?:api|admin)\d{2}-[A-Za-z0-9_-]{32,200}/g,
  },
  {
    type: 'OpenAI API key',
    ruleId: 'SEC002',
    regex: /\bsk-(?:proj|svcacct|admin)-[A-Za-z0-9_-]{20,200}/g,
  },
  {
    type: 'OpenAI API key',
    ruleId: 'SEC002',
    regex: /\bsk-[A-Za-z0-9]{20}T3BlbkFJ[A-Za-z0-9]{20}\b/g,
  },
  {
    type: 'Stripe secret key',
    ruleId: 'SEC003',
    regex: /\b[rs]k_(?:live|test)_[A-Za-z0-9]{16,247}\b/g,
    classify: (value) => (value.includes('_live_') ? 'SEC003' : 'SEC004'),
  },
  {
    type: 'Supabase secret key',
    ruleId: 'SEC005',
    regex: /\bsb_secret_[A-Za-z0-9_-]{20,200}/g,
  },
  {
    type: 'Supabase service_role key',
    ruleId: 'SEC005',
    regex: /\beyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{8,4000}\.[A-Za-z0-9_-]{8,1000}/g,
    // La anon key è pubblica per design: segnaliamo solo la service_role.
    classify: (value) => (jwtRole(value) === 'service_role' ? 'SEC005' : null),
    skipPlaceholderCheck: true,
  },
  {
    type: 'AWS access key',
    ruleId: 'SEC006',
    regex: /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  },
  {
    type: 'GitHub token',
    ruleId: 'SEC007',
    regex: /\bgh[pousr]_[A-Za-z0-9]{36,255}\b/g,
  },
  {
    type: 'GitHub token',
    ruleId: 'SEC007',
    regex: /\bgithub_pat_[A-Za-z0-9_]{22,255}\b/g,
  },
  {
    type: 'Chiave privata',
    ruleId: 'SEC008',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED |PGP )?PRIVATE KEY(?: BLOCK)?-----/g,
    // Solo se segue davvero il corpo della chiave: un'intestazione da sola (es. in un template) non basta.
    classify: (_value, ctx) => (PEM_BODY.test(ctx.rest) || PEM_BODY.test(ctx.nextLine) ? 'SEC008' : null),
    mask: () => '-----BEGIN … PRIVATE KEY-----',
    fingerprintSource: (value, ctx) => `${value}${ctx.rest}${ctx.nextLine}`.slice(0, 200),
    skipPlaceholderCheck: true,
  },
];

const PLACEHOLDER =
  /x{5,}|example|your[_-]|placeholder|dummy|redacted|replace|changeme|insert|\.{3}|[<>]|\*{3}|0{8,}|1234567890|abcdef/i;

/** Valori come "sk_live_xxxxxxxx", "your-key-here" o "AKIAIOSFODNN7EXAMPLE" non sono segreti reali. */
export function looksLikePlaceholder(value: string): boolean {
  if (PLACEHOLDER.test(value)) return true;
  const body = stripKnownPrefix(value);
  // Sui corpi corti (le access key AWS ne hanno 16) una chiave casuale vera scende sotto 3 circa una volta su 280:
  // lì la soglia è 2,5, che scarta comunque "AAAA…", "ABAB…" e "1111222233334444".
  return body.length >= 16 && entropy(body) < (body.length < 24 ? 2.5 : 3);
}
