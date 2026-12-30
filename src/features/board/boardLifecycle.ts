import { serialService } from '../serial/SerialService';
import { rebootBoard, rebootToDfu } from './BoardProtocol';
import { sleep } from '../../shared/sleep';

export async function rebootAndDisconnect(): Promise<void> {
  await rebootBoard();
  await sleep(150);
  await serialService.disconnect().catch(() => undefined);
}

export async function rebootToDfuAndDisconnect(): Promise<void> {
  // Block serial auto-reconnect before issuing `sd` regardless of whether the
  // user triggered DFU from DfuPage or QuickActions.
  serialService.setDfuMode(true);
  try {
    await rebootToDfu();
  } catch {
    // Expected if the board drops USB immediately upon executing `sd`.
  }
  // Release the COM handle right away so Windows PnP finishes tearing down the
  // CDC interface before the STM32 ROM bootloader enumerates 0483:DF11.
  await serialService.disconnect().catch(() => undefined);
}

export async function tryReconnectAfterReboot(maxAttempts = 12, delayMs = 1000): Promise<boolean> {
  await sleep(3000);
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    try {
      if (await serialService.reconnectKnownPort()) {
        return true;
      }
    } catch {
      // board still booting
    }
    await sleep(delayMs);
  }
  return false;
}
