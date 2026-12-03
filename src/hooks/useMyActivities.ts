import { useEffect, useState, useCallback } from 'react';
import { activityService } from '../services/activity.service';
import { useAuth } from '../context/AuthContext';
import type { Activity } from '../models';
import { errorMessage, isAbort } from '../utils/api-error';

export function useMyActivities() {
  const { user } = useAuth();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await activityService.getAll({ page: 1, limit: 100 }, signal);
      const mine = res.data.filter((a) => {
        const creatorId = typeof a.creatorId === 'string' ? a.creatorId : a.creatorId?._id;
        const isCreator = creatorId === user._id;
        const isParticipant = a.participants?.some((p) =>
          typeof p === 'string' ? p === user._id : p.userId === user._id,
        );
        return isCreator || isParticipant;
      });
      setActivities(mine);
    } catch (err) {
      if (!isAbort(err)) {
        setError(errorMessage(err));
      }
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  return { activities, loading, error, reload: () => load() };
}