import React, { createContext, useContext, useState } from 'react';
import { authApi, UserRead } from '../api/authApi';

export interface UserProfile {
  username: string;
  callsign: string;
  role: string;
  clearance: string;
  station: string;
  badgeNumber: string;
}

interface AuthContextType {
  isAuthenticated: boolean;
  user: UserProfile | null;
  login: (username: string, pass: string) => Promise<boolean>;
  demoLogin: () => void;
  logout: () => void;
}

const defaultUser: UserProfile = {
  username: 'vance.s',
  callsign: 'COMMANDER VANCE',
  role: 'Security Administrator',
  clearance: 'LEVEL 4 // TOP SECRET',
  station: 'CENTRAL BORDER SOC - HQ',
  badgeNumber: 'SOC-98214',
};

function apiUserToProfile(u: UserRead): UserProfile {
  return {
    username: u.username,
    callsign: u.callsign,
    role: u.role,
    clearance: u.clearance,
    station: u.station,
    badgeNumber: u.badge_number,
  };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    return localStorage.getItem('surv_auth') === 'true';
  });
  const [user, setUser] = useState<UserProfile | null>(() => {
    const stored = localStorage.getItem('surv_user');
    if (stored) {
      try { return JSON.parse(stored); } catch { /* ignore */ }
    }
    return localStorage.getItem('surv_auth') === 'true' ? defaultUser : null;
  });

  const login = async (username: string, password: string): Promise<boolean> => {
    // 1. Try real backend first
    try {
      const response = await authApi.login(username, password);
      const profile = apiUserToProfile(response.user);
      setIsAuthenticated(true);
      setUser(profile);
      localStorage.setItem('surv_auth', 'true');
      localStorage.setItem('surv_token', response.access_token);
      localStorage.setItem('surv_user', JSON.stringify(profile));
      return true;
    } catch (err) {
      console.warn('[Auth] Backend login failed, using local fallback:', err);
    }

    // 2. Local fallback (any non-empty username)
    if (username.trim().length > 0) {
      const profile: UserProfile = {
        ...defaultUser,
        username,
        callsign: username.toUpperCase(),
      };
      setIsAuthenticated(true);
      setUser(profile);
      localStorage.setItem('surv_auth', 'true');
      localStorage.setItem('surv_user', JSON.stringify(profile));
      return true;
    }
    return false;
  };

  const demoLogin = () => {
    setIsAuthenticated(true);
    setUser(defaultUser);
    localStorage.setItem('surv_auth', 'true');
    localStorage.setItem('surv_user', JSON.stringify(defaultUser));
  };

  const logout = () => {
    setIsAuthenticated(false);
    setUser(null);
    localStorage.removeItem('surv_auth');
    localStorage.removeItem('surv_token');
    localStorage.removeItem('surv_user');
  };

  return (
    <AuthContext.Provider value={{ isAuthenticated, user, login, demoLogin, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
