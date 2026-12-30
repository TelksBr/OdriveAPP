import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useAppState } from '../../app/AppState';
import { searchApp, tabLabel, type SearchResult } from '../../app/globalSearch';
import { tabs } from '../../app/tabs';
import type { TabId } from '../../app/types';
import { translate } from '../../i18n/messages';
import { AppIcon } from '../../shared/ui/AppIcon';

interface SidebarSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
  onNavigate?: () => void;
  onRequestOpen?: () => void;
}

export function SidebarSearch({
  query,
  onQueryChange,
  onNavigate,
  onRequestOpen,
}: SidebarSearchProps) {
  const { state, dispatch } = useAppState();
  const locale = state.locale;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [highlightIndex, setHighlightIndex] = useState(0);
  const normalizedQuery = query.trim();
  const results = useMemo(
    () => searchApp(normalizedQuery, locale),
    [locale, normalizedQuery],
  );
  const flatResults = useMemo(
    () => [...results.pages, ...results.fields, ...results.commands],
    [results],
  );
  const isSearching = normalizedQuery.length > 0;

  useEffect(() => {
    setHighlightIndex(0);
  }, [normalizedQuery]);

  // Global Ctrl+K / Cmd+K shortcut to jump straight into search
  useEffect(() => {
    function onGlobalKeyDown(event: globalThis.KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        onRequestOpen?.();
        requestAnimationFrame(() => {
          inputRef.current?.focus();
          inputRef.current?.select();
        });
      }
    }
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, [onRequestOpen]);

  function openResult(result: SearchResult) {
    dispatch({ type: 'set-tab', tab: result.tab });
    if (result.fieldPath) {
      dispatch({ type: 'focus-field', path: result.fieldPath });
    }
    onQueryChange('');
    onNavigate?.();
  }

  function openTab(tabId: TabId) {
    dispatch({ type: 'set-tab', tab: tabId });
    onQueryChange('');
    onNavigate?.();
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      if (query) {
        event.preventDefault();
        onQueryChange('');
      } else {
        inputRef.current?.blur();
      }
      return;
    }
    if (!isSearching || flatResults.length === 0) {
      return;
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightIndex((prev) => (prev + 1) % flatResults.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = flatResults[highlightIndex] ?? flatResults[0];
      if (target) {
        openResult(target);
      }
    }
  }

  const highlightedId = flatResults[highlightIndex]?.id;

  return (
    <div className="sidebar-nav">
      <div className="nav-search">
        <AppIcon id="icon-search" size={15} className="nav-search-icon" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={handleSearchKeyDown}
          placeholder={translate(locale, 'navSearch')}
          aria-label={translate(locale, 'navSearch')}
        />
        {!isSearching && (
          <kbd className="nav-search-kbd" aria-hidden="true">
            Ctrl K
          </kbd>
        )}
      </div>

      {isSearching ? (
        <div className="nav-results" role="listbox" aria-label={translate(locale, 'navSearch')}>
          {results.total === 0 ? (
            <p className="nav-results-empty">{translate(locale, 'navSearchEmpty')}</p>
          ) : (
            <>
              {results.pages.length > 0 && (
                <SearchSection title={translate(locale, 'navSearchPages')}>
                  {results.pages.map((item) => (
                    <SearchResultButton
                      key={item.id}
                      result={item}
                      highlighted={item.id === highlightedId}
                      onSelect={() => openResult(item)}
                    />
                  ))}
                </SearchSection>
              )}
              {results.fields.length > 0 && (
                <SearchSection title={translate(locale, 'navSearchFields')}>
                  {results.fields.map((item) => (
                    <SearchResultButton
                      key={item.id}
                      result={item}
                      highlighted={item.id === highlightedId}
                      onSelect={() => openResult(item)}
                    />
                  ))}
                </SearchSection>
              )}
              {results.commands.length > 0 && (
                <SearchSection title={translate(locale, 'navSearchCommands')}>
                  {results.commands.map((item) => (
                    <SearchResultButton
                      key={item.id}
                      result={item}
                      highlighted={item.id === highlightedId}
                      onSelect={() => openResult(item)}
                    />
                  ))}
                </SearchSection>
              )}
            </>
          )}
        </div>
      ) : (
        <nav aria-label="Main navigation">
          {(['operate', 'tune', 'maintain'] as const).map((group) => (
            <div className="nav-group" key={group}>
              <span>{translate(locale, `group${group[0].toUpperCase()}${group.slice(1)}`)}</span>
              {tabs
                .filter((tab) => tab.group === group)
                .map((tab) => (
                  <button
                    type="button"
                    key={tab.id}
                    aria-current={state.activeTab === tab.id ? 'page' : undefined}
                    className={state.activeTab === tab.id ? 'active' : ''}
                    onClick={() => openTab(tab.id)}
                  >
                    <span className="nav-item-icon" aria-hidden="true">
                      <AppIcon id={tab.iconId} size={16} />
                    </span>
                    <span className="nav-item-copy">
                      <strong>{translate(locale, tab.labelKey)}</strong>
                      <small>{translate(locale, tab.descriptionKey)}</small>
                    </span>
                  </button>
                ))}
            </div>
          ))}
        </nav>
      )}
    </div>
  );
}

function SearchSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="nav-results-section">
      <span className="nav-results-label">{title}</span>
      <div className="nav-results-list">{children}</div>
    </section>
  );
}

function SearchResultButton({
  result,
  highlighted,
  onSelect,
}: {
  result: SearchResult;
  highlighted: boolean;
  onSelect: () => void;
}) {
  const { state } = useAppState();
  const locale = state.locale;
  const kindLabel =
    result.kind === 'page'
      ? translate(locale, 'navSearchKindPage')
      : result.kind === 'field'
        ? translate(locale, 'navSearchKindField')
        : translate(locale, 'navSearchKindCommand');

  return (
    <button
      type="button"
      role="option"
      aria-selected={highlighted}
      className={`nav-result-item${highlighted ? ' is-highlighted' : ''}`}
      onClick={onSelect}
    >
      <span className="nav-result-kind">{kindLabel}</span>
      <strong>{result.title}</strong>
      <small>{result.subtitle}</small>
      {result.kind !== 'page' && (
        <em>{tabLabel(locale, result.tab)}</em>
      )}
    </button>
  );
}
