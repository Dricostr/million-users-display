import React, { useState, useEffect, useCallback, useRef } from 'react';
import { FixedSizeList as List } from 'react-window';
import InfiniteLoader from 'react-window-infinite-loader';
import './App.css';

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:3001';

interface UsernameData {
  usernames: string[];
  startLine: number;
  endLine: number;
  hasMore: boolean;
}

interface LetterPositions {
  [letter: string]: number;
}

const ITEM_HEIGHT = 40;
const PAGE_SIZE = 100;
const CONTAINER_HEIGHT = 600;

const App: React.FC = () => {
  const [usernames, setUsernames] = useState<string[]>([]);
  const [letterPositions, setLetterPositions] = useState<LetterPositions>({});
  const [totalCount, setTotalCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [loadedRanges, setLoadedRanges] = useState<Set<number>>(new Set());
  const listRef = useRef<List | null>(null);

  // Load usernames for a specific range
  const loadUsernames = useCallback(async (startIndex: number, endIndex: number): Promise<void> => {
    const startPage = Math.floor(startIndex / PAGE_SIZE);
    const endPage = Math.floor(endIndex / PAGE_SIZE);

    // Load all pages in the range
    const loadPromises: Promise<UsernameData>[] = [];
    for (let page = startPage; page <= endPage; page++) {
      if (!loadedRanges.has(page)) {
        loadPromises.push(
          fetch(`${API_BASE_URL}/api/usernames?page=${page}&pageSize=${PAGE_SIZE}`)
            .then(res => res.json())
        );
      }
    }

    if (loadPromises.length === 0) return;

    try {
      const results = await Promise.all(loadPromises);
      
      // Merge results into the usernames array
      setUsernames(prev => {
        const newUsernames = [...prev];
        results.forEach((result, idx) => {
          const page = startPage + idx;
          const startPos = page * PAGE_SIZE;
          
          // Ensure array is large enough
          while (newUsernames.length < startPos + result.usernames.length) {
            newUsernames.push('');
          }
          
          // Fill in the usernames
          result.usernames.forEach((username: string, i: number) => {
            newUsernames[startPos + i] = username;
          });
        });
        return newUsernames;
      });

      // Mark pages as loaded
      results.forEach((_, idx) => {
        const page = startPage + idx;
        setLoadedRanges(prev => {
          const newSet = new Set(prev);
          newSet.add(page);
          return newSet;
        });
      });
    } catch (err) {
      console.error('Error loading usernames:', err);
      setError('Failed to load usernames');
    }
  }, [loadedRanges]);

  // Load letter positions for alphabet navigation
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/letter-positions`)
      .then(res => res.json())
      .then(data => setLetterPositions(data))
      .catch(err => console.error('Error loading letter positions:', err));
  }, []);

  // Load total count
  useEffect(() => {
    fetch(`${API_BASE_URL}/api/count`)
      .then(res => res.json())
      .then(data => {
        setTotalCount(data.count);
      })
      .catch(err => {
        console.error('Error loading count:', err);
        setError('Failed to load username count');
      })
      .finally(() => setLoading(false));
  }, []);

  // Preload first page when component mounts
  useEffect(() => {
    if (totalCount > 0) {
      loadUsernames(0, PAGE_SIZE);
    }
  }, [totalCount, loadUsernames]);

  // Check if an item is loaded
  const isItemLoaded = useCallback((index: number): boolean => {
    const page = Math.floor(index / PAGE_SIZE);
    return loadedRanges.has(page) && usernames[index] !== undefined && usernames[index] !== '';
  }, [loadedRanges, usernames]);

  // Load more items
  const loadMoreItems = useCallback((startIndex: number, stopIndex: number): Promise<void> => {
    return loadUsernames(startIndex, stopIndex);
  }, [loadUsernames]);

  // Navigate to a specific letter
  const navigateToLetter = useCallback((letter: string) => {
    const position = letterPositions[letter];
    if (position !== undefined && listRef.current) {
      listRef.current.scrollToItem(position, 'start');
      // Preload data around this position
      loadUsernames(Math.max(0, position - PAGE_SIZE), position + PAGE_SIZE * 2);
    }
  }, [letterPositions, loadUsernames]);

  // Render individual list item
  const Row = ({ index, style }: { index: number; style: React.CSSProperties }) => {
    const username = usernames[index] || '';
    const isLoading = !isItemLoaded(index);

    return (
      <div
        style={{
          ...style,
          display: 'flex',
          alignItems: 'center',
          paddingLeft: '20px',
          borderBottom: '1px solid #e0e0e0',
          backgroundColor: index % 2 === 0 ? '#ffffff' : '#fafafa',
        }}
      >
        {isLoading ? (
          <span style={{ color: '#999' }}>Loading...</span>
        ) : (
          <span>{username || `Item ${index + 1}`}</span>
        )}
      </div>
    );
  };

  // Generate alphabet letters
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

  if (loading) {
    return (
      <div className="app-container">
        <div className="loading">Loading...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-container">
        <div className="error">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <header className="app-header">
        <h1>Username List Viewer</h1>
        <p className="subtitle">Total: {totalCount.toLocaleString()} usernames</p>
      </header>

      <div className="main-content">
        <aside className="alphabet-menu">
          <h3>Navigate</h3>
          <div className="alphabet-grid">
            {alphabet.map(letter => (
              <button
                key={letter}
                className="alphabet-button"
                onClick={() => navigateToLetter(letter)}
                disabled={letterPositions[letter] === undefined}
                title={`Jump to ${letter}`}
              >
                {letter}
              </button>
            ))}
          </div>
        </aside>

        <main className="list-container">
          <InfiniteLoader
            isItemLoaded={isItemLoaded}
            itemCount={totalCount}
            loadMoreItems={loadMoreItems}
          >
            {({ onItemsRendered, ref }: { onItemsRendered: (props: { overscanStartIndex: number; overscanStopIndex: number; visibleStartIndex: number; visibleStopIndex: number }) => void; ref: (ref: List | null) => void }) => (
              <List
                ref={(list) => {
                  listRef.current = list;
                  ref(list);
                }}
                height={CONTAINER_HEIGHT}
                itemCount={totalCount}
                itemSize={ITEM_HEIGHT}
                onItemsRendered={onItemsRendered}
                width="100%"
              >
                {Row}
              </List>
            )}
          </InfiniteLoader>
        </main>
      </div>
    </div>
  );
};

export default App;
