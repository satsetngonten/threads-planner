import { useEffect, useState } from 'react';

function parse(hash) {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((p) => {
      try {
        return decodeURIComponent(p);
      } catch {
        return p;
      }
    });
  if (parts[0] === 'a' && parts[1]) {
    return { name: 'account', accountId: parts[1], tab: parts[2] === 'performa' ? 'performa' : 'projek' };
  }
  return { name: 'overview' };
}

export function useHashRoute() {
  const [route, setRoute] = useState(() => parse(window.location.hash));
  useEffect(() => {
    const onChange = () => {
      const next = parse(window.location.hash);
      setRoute((prev) => {
        if (prev.name !== next.name || prev.accountId !== next.accountId) window.scrollTo({ top: 0 });
        return next;
      });
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export const accountHref = (id, tab) => `#/a/${encodeURIComponent(id)}${tab === 'performa' ? '/performa' : ''}`;
export const overviewHref = '#/';
