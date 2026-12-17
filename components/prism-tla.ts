// Prism has no TLA+ grammar; this one covers what blog posts show.
import type PrismType from "prismjs";

export function registerTla(Prism: typeof PrismType) {
  if (Prism.languages.tla) return;
  Prism.languages.tla = {
    comment: [/\(\*[\s\S]*?\*\)/, /\\\*.*/],
    string: { pattern: /"(?:[^"\\\n]|\\.)*"/, greedy: true },
    keyword:
      /\b(?:ASSUME|CASE|CHOOSE|CONSTANTS?|DOMAIN|ELSE|ENABLED|EXCEPT|EXTENDS|IF|IN|INSTANCE|LAMBDA|LET|LOCAL|MODULE|OTHER|RECURSIVE|SUBSET|THEN|THEOREM|UNCHANGED|UNION|VARIABLES?|WITH)\b/,
    boolean: /\b(?:TRUE|FALSE)\b/,
    function: /\b[A-Za-z_]\w*(?=\s*(?:\([^)]*\))?\s*==)/,
    number: /\b\d+\b/,
    operator:
      /\/\\|\\\/|\\[A-Za-z]+|==|<=>|=>|\|->|->|<<|>>|\[\]|<>|\/=|[~'#=<>@!]/,
    punctuation: /[()[\]{},.:]/,
  };
}
