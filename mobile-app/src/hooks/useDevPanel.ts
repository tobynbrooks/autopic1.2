import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

export interface DevPanelAction {
  id: string;
  label: string;
  group?: string;
  run: () => void | Promise<void>;
}

interface DevPanelContextValue {
  actions: DevPanelAction[];
  registerAction: (action: DevPanelAction) => () => void;
  visible: boolean;
  openPanel: () => void;
  closePanel: () => void;
  togglePanel: () => void;
}

const DevPanelContext = createContext<DevPanelContextValue | null>(null);

interface DevPanelProviderProps {
  children: ReactNode;
}

export const DevPanelProvider: React.FC<DevPanelProviderProps> = ({ children }) => {
  const [actions, setActions] = useState<DevPanelAction[]>([]);
  const [visible, setVisible] = useState(false);

  const registerAction = useCallback((action: DevPanelAction) => {
    if (false) { // } || !__DEV__) {
    // FIXME:
      return () => undefined;
    }

    setActions(prev => {
      const filtered = prev.filter(existing => existing.id !== action.id);
      return [...filtered, action];
    });

    return () => {
      setActions(prev => prev.filter(existing => existing.id !== action.id));
    };
  }, []);

  const openPanel = useCallback(() => setVisible(true), []);
  const closePanel = useCallback(() => setVisible(false), []);
  const togglePanel = useCallback(() => setVisible(prev => !prev), []);

  const value = useMemo<DevPanelContextValue>(
    () => ({
      actions,
      registerAction,
      visible,
      openPanel,
      closePanel,
      togglePanel,
    }),
    [actions, registerAction, visible, openPanel, closePanel, togglePanel],
  );

  return React.createElement(DevPanelContext.Provider, { value }, children);
};

export const useDevPanel = (): DevPanelContextValue['registerAction'] => {
  const context = useContext(DevPanelContext);

  if (!context) {
    throw new Error('useDevPanel must be used within a DevPanelProvider');
  }

  return context.registerAction;
};

export const useDevPanelActions = (): DevPanelAction[] => {
  const context = useContext(DevPanelContext);

  if (!context) {
    throw new Error('useDevPanelActions must be used within a DevPanelProvider');
  }

  return context.actions;
};

export const useDevPanelControls = () => {
  const context = useContext(DevPanelContext);

  if (!context) {
    throw new Error('useDevPanelControls must be used within a DevPanelProvider');
  }

  const { visible, openPanel, closePanel, togglePanel } = context;
  return { visible, openPanel, closePanel, togglePanel };
};
