const isBlank = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

/** Validate the simple, closed argument schemas exposed by both MCP transports. */
export function readToolArguments(tool, rawArgs) {
  const input = rawArgs ?? {};
  if (typeof input !== 'object' || Array.isArray(input)) return { error: 'Tool arguments must be an object.' };
  const { properties = {}, required = [] } = tool.inputSchema;
  const args = {};
  for (const [name, rule] of Object.entries(properties)) {
    if (!Object.hasOwn(input, name) || isBlank(input[name])) continue;
    let value = input[name];
    if (rule.type === 'object') {
      const nested = readToolArguments({ inputSchema: rule }, value);
      if (nested.error) return { error: `Invalid ${name} parameter.` };
      value = nested.args;
    }
    if (rule.type === 'integer' && typeof value === 'string' && /^\s*\d+\s*$/.test(value)) value = Number(value);
    if (rule.type === 'string' && typeof value !== 'string') return { error: `"${name}" must be a string.` };
    if (rule.type === 'integer' && !Number.isInteger(value)) return { error: `"${name}" must be an integer.` };
    if (rule.enum && !rule.enum.includes(value)) return { error: `"${name}" must be one of: ${rule.enum.join(', ')}.` };
    if (rule.minimum !== undefined && value < rule.minimum) return { error: `"${name}" must be at least ${rule.minimum}.` };
    if (rule.maximum !== undefined && value > rule.maximum) return { error: `"${name}" must be at most ${rule.maximum}.` };
    args[name] = value;
  }
  const missing = required.find((name) => !Object.hasOwn(args, name));
  return missing ? { error: `"${missing}" parameter is required.` } : { args };
}
