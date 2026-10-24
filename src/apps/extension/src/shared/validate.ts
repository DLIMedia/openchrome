import type { JsonSchema } from './schemas'

// A small validator for the JSON Schema subset used in schemas/tools. MV3
// service workers forbid eval, so code-generating validators (ajv) are out.
export function validate(schema: JsonSchema, value: unknown, path = 'args'): string[] {
  const errors: string[] = []
  const types = schema.type === undefined ? [] : Array.isArray(schema.type) ? schema.type : [schema.type]

  if (types.length > 0 && !types.some((t) => matchesType(t, value))) {
    errors.push(`${path} must be ${types.join(' or ')}`)
    return errors
  }
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) {
    errors.push(`${path} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`)
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path} must be >= ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path} must be <= ${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) errors.push(`${path} needs at least ${schema.minItems} items`)
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path} allows at most ${schema.maxItems} items`)
    if (schema.items) value.forEach((item, i) => errors.push(...validate(schema.items!, item, `${path}[${i}]`)))
  }
  if (isObject(value) && (schema.properties || schema.required)) {
    for (const key of schema.required ?? []) {
      if (value[key] === undefined) errors.push(`${path}.${key} is required`)
    }
    for (const [key, v] of Object.entries(value)) {
      const prop = schema.properties?.[key]
      if (!prop) {
        if (schema.additionalProperties === false) errors.push(`${path}.${key} is not a recognized argument`)
        continue
      }
      if (v !== undefined) errors.push(...validate(prop, v, `${path}.${key}`))
    }
  }
  return errors
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function matchesType(type: string, value: unknown): boolean {
  switch (type) {
    case 'object':
      return isObject(value)
    case 'array':
      return Array.isArray(value)
    case 'string':
      return typeof value === 'string'
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value)
    case 'number':
      return typeof value === 'number' && Number.isFinite(value)
    case 'boolean':
      return typeof value === 'boolean'
    case 'null':
      return value === null
    default:
      return true
  }
}
