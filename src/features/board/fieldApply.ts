import type { ConfigField } from '../config/fieldCatalog';
import { applyField, normalizeReply } from './BoardProtocol';
import { serialService } from '../serial/SerialService';
import { sleep } from '../../shared/sleep';

export interface ConfigApplyResult {
  applied: Record<string, string>;
  persistedFfb: boolean;
  hasFfbFields: boolean;
  hasOdriveFields: boolean;
}

/** Persist FFB wheel params to emulated EEPROM — does not reboot. */
export async function persistFfbEeprom(opts?: { now?: boolean }): Promise<boolean> {
  if (opts?.now) {
    try {
      const raw = await serialService.commandNow('sys.save!', true, 12000);
      const normalized = normalizeReply(raw).trim().toUpperCase();
      return normalized === 'OK' || normalized.endsWith('OK');
    } catch {
      return false;
    }
  }

  let saved = false;
  await serialService.runAtomic(async () => {
    let wasClosedLoop = false;
    try {
      const stateRaw = await serialService.commandNow('r axis0.current_state', true, 1200);
      wasClosedLoop = Number.parseInt(normalizeReply(stateRaw).trim(), 10) === 8;
    } catch {
      wasClosedLoop = false;
    }

    if (wasClosedLoop) {
      await serialService.writeOdriveNow('w axis0.requested_state 1', false);
      await sleep(150);
    }

    try {
      const raw = await serialService.commandNow('sys.save!', true, 12000);
      const normalized = normalizeReply(raw).trim().toUpperCase();
      saved = normalized === 'OK' || normalized.endsWith('OK');
    } catch {
      saved = false;
    }

    if (wasClosedLoop) {
      try {
        const errRaw = await serialService.commandNow('r axis0.error', true, 1200);
        if (Number.parseInt(normalizeReply(errRaw).trim(), 10) === 0) {
          await serialService.writeOdriveNow('w axis0.requested_state 8', false);
          await sleep(100);
        }
      } catch {
        // Leave in IDLE if error query fails
      }
    }
  });
  return saved;
}

/** Apply one or more config fields with protocol-aware persistence (Config UI / Inputs). */
export async function applyConfigFields(
  entries: { field: ConfigField; value: string }[],
): Promise<ConfigApplyResult> {
  const applied: Record<string, string> = {};
  let hasFfbFields = false;
  let hasOdriveFields = false;

  for (const { field, value } of entries) {
    applied[field.path] = await applyField(field, value);
    if (field.protocol === 'openffboard') {
      hasFfbFields = true;
    } else {
      hasOdriveFields = true;
    }
  }

  const persistedFfb = hasFfbFields ? await persistFfbEeprom() : false;
  return { applied, persistedFfb, hasFfbFields, hasOdriveFields };
}

export async function applyConfigField(field: ConfigField, value: string): Promise<ConfigApplyResult> {
  return applyConfigFields([{ field, value }]);
}

/** Write OpenFFBoard fields to device RAM only — no sys.save! (live tuning, HTML writePropOffb). */
export async function applyOpenffboardRam(
  entries: { field: ConfigField; value: string }[],
): Promise<Record<string, string>> {
  const applied: Record<string, string> = {};
  for (const { field, value } of entries) {
    if (field.protocol !== 'openffboard') {
      throw new Error(`applyOpenffboardRam: ${field.path} is not openffboard`);
    }
    applied[field.path] = await applyField(field, value, false);
  }
  return applied;
}
