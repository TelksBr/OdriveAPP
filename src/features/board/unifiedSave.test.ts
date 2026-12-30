import { describe, expect, test } from 'bun:test';
import { serialService } from '../serial/SerialService';
import { unifiedSave } from './unifiedSave';

describe('unifiedSave FFB-only re-arm behavior', () => {
  test('re-arms CLOSED_LOOP_CONTROL after FFB-only save when axis was armed', async () => {
    const sent: string[] = [];
    const origRunAtomic = serialService.runAtomic.bind(serialService);
    const origCommandNow = serialService.commandNow.bind(serialService);
    const origWriteOdriveNow = serialService.writeOdriveNow.bind(serialService);
    const origSendCommand = serialService.sendCommand.bind(serialService);

    (serialService as unknown as { runAtomic: typeof serialService.runAtomic }).runAtomic = async (fn) => fn();
    (serialService as unknown as { commandNow: typeof serialService.commandNow }).commandNow = async (cmd) => {
      sent.push(cmd);
      if (cmd === 'r axis0.current_state') return '8';
      if (cmd === 'r axis0.error') return '0';
      if (cmd === 'sys.save!') return 'OK';
      if (cmd.startsWith('axis.range=')) return 'OK';
      if (cmd === 'axis.range?') return '[axis.range? 900]';
      return 'OK';
    };
    (serialService as unknown as { writeOdriveNow: typeof serialService.writeOdriveNow }).writeOdriveNow = async (cmd) => {
      sent.push(cmd);
    };
    (serialService as unknown as { sendCommand: typeof serialService.sendCommand }).sendCommand = async (cmd) => {
      if (cmd === 'r axis0.current_state') return '8';
      if (cmd === 'axis.range?') return '900';
      return '0';
    };

    try {
      const result = await unifiedSave({
        dirtyPaths: ['axis.range'],
        nvmPendingPaths: [],
        fieldValues: { 'axis.range': '900' },
      });

      expect(result.outcome).toBe('ffb_only');
      expect(result.ffbSaved).toBe(true);
      const idleIdx = sent.indexOf('w axis0.requested_state 1');
      const saveIdx = sent.indexOf('sys.save!');
      const rearmIdx = sent.indexOf('w axis0.requested_state 8');
      expect(idleIdx).toBeGreaterThanOrEqual(0);
      expect(saveIdx).toBeGreaterThan(idleIdx);
      expect(rearmIdx).toBeGreaterThan(saveIdx);
    } finally {
      serialService.runAtomic = origRunAtomic;
      serialService.commandNow = origCommandNow;
      serialService.writeOdriveNow = origWriteOdriveNow;
      serialService.sendCommand = origSendCommand;
    }
  });

  test('keeps motor in IDLE after FFB-only save when axis was already IDLE', async () => {
    const sent: string[] = [];
    const origRunAtomic = serialService.runAtomic.bind(serialService);
    const origCommandNow = serialService.commandNow.bind(serialService);
    const origWriteOdriveNow = serialService.writeOdriveNow.bind(serialService);
    const origSendCommand = serialService.sendCommand.bind(serialService);

    (serialService as unknown as { runAtomic: typeof serialService.runAtomic }).runAtomic = async (fn) => fn();
    (serialService as unknown as { commandNow: typeof serialService.commandNow }).commandNow = async (cmd) => {
      sent.push(cmd);
      if (cmd === 'r axis0.current_state') return '1';
      if (cmd === 'r axis0.error') return '0';
      if (cmd === 'sys.save!') return 'OK';
      if (cmd === 'axis.range?') return '900';
      return 'OK';
    };
    (serialService as unknown as { writeOdriveNow: typeof serialService.writeOdriveNow }).writeOdriveNow = async (cmd) => {
      sent.push(cmd);
    };
    (serialService as unknown as { sendCommand: typeof serialService.sendCommand }).sendCommand = async () => '1';

    try {
      const result = await unifiedSave({
        dirtyPaths: ['axis.range'],
        nvmPendingPaths: [],
        fieldValues: { 'axis.range': '900' },
      });

      expect(result.outcome).toBe('ffb_only');
      expect(sent).not.toContain('w axis0.requested_state 8');
    } finally {
      serialService.runAtomic = origRunAtomic;
      serialService.commandNow = origCommandNow;
      serialService.writeOdriveNow = origWriteOdriveNow;
      serialService.sendCommand = origSendCommand;
    }
  });

  test('does not trigger ODrive ss reboot when nvmPendingPaths contains only OpenFFBoard paths', async () => {
    const sent: string[] = [];
    const origRunAtomic = serialService.runAtomic.bind(serialService);
    const origCommandNow = serialService.commandNow.bind(serialService);
    const origWriteOdriveNow = serialService.writeOdriveNow.bind(serialService);
    const origSendCommand = serialService.sendCommand.bind(serialService);

    (serialService as unknown as { runAtomic: typeof serialService.runAtomic }).runAtomic = async (fn) => fn();
    (serialService as unknown as { commandNow: typeof serialService.commandNow }).commandNow = async (cmd) => {
      sent.push(cmd);
      if (cmd === 'r axis0.current_state') return '1';
      if (cmd === 'sys.save!') return 'OK';
      return 'OK';
    };
    (serialService as unknown as { writeOdriveNow: typeof serialService.writeOdriveNow }).writeOdriveNow = async (cmd) => {
      sent.push(cmd);
    };
    (serialService as unknown as { sendCommand: typeof serialService.sendCommand }).sendCommand = async () => '1';

    try {
      const result = await unifiedSave({
        dirtyPaths: [],
        nvmPendingPaths: ['axis.gpiofilt'],
        fieldValues: { 'axis.gpiofilt': 'true' },
      });

      expect(result.outcome).toBe('ffb_only');
      expect(sent).toContain('sys.save!');
      expect(sent).not.toContain('ss');
    } finally {
      serialService.runAtomic = origRunAtomic;
      serialService.commandNow = origCommandNow;
      serialService.writeOdriveNow = origWriteOdriveNow;
      serialService.sendCommand = origSendCommand;
    }
  });

  test('saves runtime ODrive + FFB fields without reboot via sys.save! + sys.savenvm! and re-arms', async () => {
    const sent: string[] = [];
    const origRunAtomic = serialService.runAtomic.bind(serialService);
    const origCommandNow = serialService.commandNow.bind(serialService);
    const origWriteOdriveNow = serialService.writeOdriveNow.bind(serialService);
    const origSendCommand = serialService.sendCommand.bind(serialService);

    (serialService as unknown as { runAtomic: typeof serialService.runAtomic }).runAtomic = async (fn) => fn();
    (serialService as unknown as { commandNow: typeof serialService.commandNow }).commandNow = async (cmd) => {
      sent.push(cmd);
      if (cmd === 'r axis0.current_state') return '8';
      if (cmd === 'r axis0.error') return '0';
      if (cmd === 'sys.save!' || cmd === 'sys.savenvm!') return 'OK';
      return 'OK';
    };
    (serialService as unknown as { writeOdriveNow: typeof serialService.writeOdriveNow }).writeOdriveNow = async (cmd) => {
      sent.push(cmd);
    };
    (serialService as unknown as { sendCommand: typeof serialService.sendCommand }).sendCommand = async () => '8';

    try {
      const result = await unifiedSave({
        dirtyPaths: ['config.dc_bus_overvoltage_ramp_start', 'sys.vbusdiv'],
        nvmPendingPaths: [],
        fieldValues: {
          'config.dc_bus_overvoltage_ramp_start': '38.5',
          'sys.vbusdiv': '19',
        },
      });

      expect(result.outcome).toBe('no_reboot');
      expect(result.ffbSaved).toBe(true);
      expect(sent).toContain('sys.save!');
      expect(sent).toContain('sys.savenvm!');
      expect(sent).not.toContain('ss');
      expect(sent).toContain('w axis0.requested_state 8');
    } finally {
      serialService.runAtomic = origRunAtomic;
      serialService.commandNow = origCommandNow;
      serialService.writeOdriveNow = origWriteOdriveNow;
      serialService.sendCommand = origSendCommand;
    }
  });
});
