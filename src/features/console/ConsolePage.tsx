import { useEffect, useMemo, useRef, useState } from 'react';
import { useAppLogs, useAppState } from '../../app/AppState';
import { translate } from '../../i18n/messages';
import { serialService } from '../serial/SerialService';
import { Card } from '../../shared/ui';

type LogFilter = 'all' | 'tx' | 'rx' | 'error' | 'info';

export function ConsolePage() {
  const { state, dispatch } = useAppState();
  const logs = useAppLogs();
  const [command, setCommand] = useState('');
  const [filter, setFilter] = useState<LogFilter>('all');
  const [autoScroll, setAutoScroll] = useState(true);
  const [copied, setCopied] = useState(false);
  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef(-1);
  const logContainerRef = useRef<HTMLDivElement | null>(null);

  const visibleLogs = useMemo(
    () => (filter === 'all' ? logs : logs.filter((entry) => entry.direction === filter)),
    [filter, logs],
  );

  useEffect(() => {
    if (!autoScroll || !logContainerRef.current) {
      return;
    }
    logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
  }, [autoScroll, visibleLogs.length]);

  async function send() {
    const trimmed = command.trim();
    if (!trimmed) return;
    const hist = historyRef.current;
    if (hist[hist.length - 1] !== trimmed) {
      hist.push(trimmed);
      if (hist.length > 50) hist.shift();
    }
    historyIdxRef.current = -1;
    try {
      await serialService.sendCommand(trimmed, true);
      setCommand('');
    } catch (error) {
      dispatch({ type: 'append-log', direction: 'error', message: error instanceof Error ? error.message : String(error) });
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      void send();
      return;
    }
    const hist = historyRef.current;
    if (hist.length === 0) return;
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      const nextIdx = historyIdxRef.current < 0 ? hist.length - 1 : Math.max(0, historyIdxRef.current - 1);
      historyIdxRef.current = nextIdx;
      setCommand(hist[nextIdx]);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (historyIdxRef.current < 0) return;
      const nextIdx = historyIdxRef.current + 1;
      if (nextIdx >= hist.length) {
        historyIdxRef.current = -1;
        setCommand('');
      } else {
        historyIdxRef.current = nextIdx;
        setCommand(hist[nextIdx]);
      }
    }
  }

  async function copyLogs() {
    const text = visibleLogs
      .map((entry) => `[${entry.timestamp}] ${entry.direction.toUpperCase()} ${entry.message}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard denial
    }
  }

  return (
    <Card title={translate(state.locale, 'console')} description={translate(state.locale, 'consoleDescription')}>
      <div className="console-input">
        <input
          value={command}
          onChange={(event) => {
            historyIdxRef.current = -1;
            setCommand(event.target.value);
          }}
          onKeyDown={handleKeyDown}
          placeholder={translate(state.locale, 'commandPlaceholder')}
          aria-label={translate(state.locale, 'commandPlaceholder')}
        />
        <button type="button" disabled={!state.connected || !command.trim()} onClick={() => void send()}>
          {translate(state.locale, 'send')}
        </button>
        <button type="button" onClick={() => dispatch({ type: 'clear-log' })}>
          {translate(state.locale, 'consoleClear')}
        </button>
      </div>
      <div className="console-toolbar">
        <div className="chip-row" role="group" aria-label="Log filter">
          {(['all', 'tx', 'rx', 'error', 'info'] as const).map((kind) => (
            <button
              key={kind}
              type="button"
              className={filter === kind ? 'active compact-button' : 'compact-button'}
              onClick={() => setFilter(kind)}
            >
              {kind.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="console-toolbar-right">
          <label className="toggle-label">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(event) => setAutoScroll(event.target.checked)}
            />
            Auto-scroll
          </label>
          <button
            type="button"
            className="compact-button ghost-button"
            disabled={visibleLogs.length === 0}
            onClick={() => void copyLogs()}
          >
            {copied ? '✓ Copied' : `Copy (${visibleLogs.length})`}
          </button>
        </div>
      </div>
      <div className="console-log" ref={logContainerRef}>
        {visibleLogs.map((entry) => (
          <div key={entry.id} className={`log-line log-${entry.direction}`}>
            <span>{entry.timestamp}</span>
            <strong>{entry.direction.toUpperCase()}</strong>
            <code>{entry.message}</code>
          </div>
        ))}
      </div>
    </Card>
  );
}
