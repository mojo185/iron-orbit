// Kleine toegang tot de regels zonder kringverwijzing
import R from './rules.json' with { type: 'json' }
export const RULES_MOVE = R.move
