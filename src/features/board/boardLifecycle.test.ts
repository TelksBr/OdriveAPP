import { afterEach, beforeEach, describe, expect, it, mock } from 'bun:test';
import { serialService } from '../serial/SerialService';
import { rebootToDfuAndDisconnect } from './boardLifecycle';

describe('rebootToDfuAndDisconnect', () => {
  const originalSendCommand = serialService.sendCommand.bind(serialService);
  const originalDisconnect = serialService.disconnect.bind(serialService);

  beforeEach(() => {
    serialService.setDfuMode(false);
  });

  afterEach(() => {
    serialService.setDfuMode(false);
    serialService.sendCommand = originalSendCommand;
    serialService.disconnect = originalDisconnect;
  });

  it('enables DFU mode before sending sd and disconnects immediately', async () => {
    const events: string[] = [];

    serialService.sendCommand = mock(async (command: string, expectReply?: boolean) => {
      events.push(`tx:${command}:${String(expectReply)}:dfu=${String(serialService.isDfuMode())}`);
      return '';
    });
    serialService.disconnect = mock(async () => {
      events.push(`disconnect:dfu=${String(serialService.isDfuMode())}`);
    });

    const t0 = Date.now();
    await rebootToDfuAndDisconnect();
    const elapsed = Date.now() - t0;

    expect(serialService.isDfuMode()).toBe(true);
    expect(events).toEqual(['tx:sd:false:dfu=true', 'disconnect:dfu=true']);
    expect(elapsed).toBeLessThan(100);
  });

  it('still disconnects and preserves DFU mode if USB drops while writing sd', async () => {
    let disconnected = false;

    serialService.sendCommand = mock(async () => {
      throw new Error('The device has been lost.');
    });
    serialService.disconnect = mock(async () => {
      disconnected = true;
    });

    await rebootToDfuAndDisconnect();

    expect(serialService.isDfuMode()).toBe(true);
    expect(disconnected).toBe(true);
  });
});
