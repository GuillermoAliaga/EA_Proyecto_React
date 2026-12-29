import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { trackPageView } from '../services/matomo.service';

export function useMatomoPageView(): void {
  const location = useLocation();

  useEffect(() => {
    const fullPath = `${location.pathname}${location.search}`;
    trackPageView(fullPath);
  }, [location.pathname, location.search]);
}   