import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch, getStoredToken, setStoredToken } from '../lib/api';

export interface TeacherUser {
  id: string;
  email: string;
  name: string;
  school?: string | null;
}

type FontScale = 'md' | 'lg' | 'xl';
type ContrastMode = 'normal' | 'high';

interface AppContextValue {
  teacher: TeacherUser | null;
  authLoading: boolean;
  setTeacherSession: (teacher: TeacherUser | null, token?: string | null) => void;
  logout: () => Promise<void>;
  detectiveCode: string;
  setDetectiveCode: (code: string) => void;
  fontScale: FontScale;
  setFontScale: (s: FontScale) => void;
  contrast: ContrastMode;
  setContrast: (c: ContrastMode) => void;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [teacher, setTeacher] = useState<TeacherUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [detectiveCode, setDetectiveCodeState] = useState<string>(() => {
    try {
      return localStorage.getItem('ptt_detective_code') || '';
    } catch {
      return '';
    }
  });

  const [fontScale, setFontScaleState] = useState<FontScale>(() => {
    try {
      return (localStorage.getItem('ptt_font_scale') as FontScale) || 'md';
    } catch {
      return 'md';
    }
  });

  const [contrast, setContrastState] = useState<ContrastMode>(() => {
    try {
      return (localStorage.getItem('ptt_contrast') as ContrastMode) || 'normal';
    } catch {
      return 'normal';
    }
  });

  // Default OFF on student devices as specified
  const [soundEnabled, setSoundEnabledState] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ptt_sound_enabled') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.dataset.fontScale = fontScale;
    try {
      localStorage.setItem('ptt_font_scale', fontScale);
    } catch {}
  }, [fontScale]);

  useEffect(() => {
    document.documentElement.dataset.contrast = contrast;
    try {
      localStorage.setItem('ptt_contrast', contrast);
    } catch {}
  }, [contrast]);

  useEffect(() => {
    try {
      localStorage.setItem('ptt_sound_enabled', String(soundEnabled));
    } catch {}
  }, [soundEnabled]);

  useEffect(() => {
    const hasToken = Boolean(getStoredToken());
    apiFetch<{ teacher: TeacherUser }>('/api/auth/me')
      .then((res) => setTeacher(res.teacher))
      .catch(() => {
        if (hasToken) setStoredToken(null);
        setTeacher(null);
      })
      .finally(() => setAuthLoading(false));
  }, []);

  const setTeacherSession = (user: TeacherUser | null, token?: string | null) => {
    setTeacher(user);
    if (token !== undefined) setStoredToken(token);
  };

  const logout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {}
    setStoredToken(null);
    setTeacher(null);
  };

  const setDetectiveCode = (code: string) => {
    const clean = code.trim().toUpperCase();
    setDetectiveCodeState(clean);
    try {
      if (clean) localStorage.setItem('ptt_detective_code', clean);
      else localStorage.removeItem('ptt_detective_code');
    } catch {}
  };

  return (
    <AppContext.Provider
      value={{
        teacher,
        authLoading,
        setTeacherSession,
        logout,
        detectiveCode,
        setDetectiveCode,
        fontScale,
        setFontScale: setFontScaleState,
        contrast,
        setContrast: setContrastState,
        soundEnabled,
        setSoundEnabled: setSoundEnabledState,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp phải nằm trong AppProvider');
  return ctx;
}
