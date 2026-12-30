import type { ConfigField } from './fieldCatalog';

export type FieldValidationError =
  | { kind: 'not-a-number' }
  | { kind: 'not-an-integer' }
  | { kind: 'below-min'; min: number }
  | { kind: 'above-max'; max: number };

export function validateFieldInput(field: ConfigField, rawValue: string): FieldValidationError | null {
  if (field.type !== 'int' && field.type !== 'float') {
    return null;
  }
  const trimmed = rawValue.trim();
  if (trimmed === '') {
    return null;
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num)) {
    return { kind: 'not-a-number' };
  }
  if (field.type === 'int' && !Number.isInteger(num)) {
    return { kind: 'not-an-integer' };
  }
  if (field.min !== undefined && num < field.min) {
    return { kind: 'below-min', min: field.min };
  }
  if (field.max !== undefined && num > field.max) {
    return { kind: 'above-max', max: field.max };
  }
  return null;
}

export function formatFieldValidationError(error: FieldValidationError): string {
  switch (error.kind) {
    case 'not-a-number':
      return 'Invalid number';
    case 'not-an-integer':
      return 'Must be an integer';
    case 'below-min':
      return `Min: ${error.min}`;
    case 'above-max':
      return `Max: ${error.max}`;
  }
}
