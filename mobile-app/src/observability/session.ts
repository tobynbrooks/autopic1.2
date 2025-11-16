import { v4 as uuid } from 'uuid';

interface SessionState {
  id: string;
  startedAt: string;
}

let sessionState: SessionState | null = null;

const createSession = (): SessionState => ({
  id: uuid(),
  startedAt: new Date().toISOString(),
});

export const getSession = (): SessionState => {
  if (!sessionState) {
    sessionState = createSession();
  }

  return sessionState;
};

export const getSessionId = (): string => getSession().id;

export const resetSessionForTest = (): void => {
  sessionState = null;
};
