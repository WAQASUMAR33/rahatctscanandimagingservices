'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import api from '@/services/api';

const AuthContext = createContext(null);

export function getRoleHomePath(role) {
  switch (role) {
    case 'Admin':
      return '/admin/dashboard';
    case 'Receptionist':
      return '/reception/dashboard';
    case 'Technician':
      return '/technician/new-patients';
    case 'Radiologist':
      return '/radiologist/dashboard';
    case 'Doctor':
      return '/doctor/dashboard';
    default:
      return '/login';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const refreshProfile = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const token = localStorage.getItem('rcsc_token');
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      localStorage.setItem('rcsc_user', JSON.stringify(res.data.user));
    } catch {
      localStorage.removeItem('rcsc_token');
      localStorage.removeItem('rcsc_user');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let hydrated = false;
    try {
      const token = localStorage.getItem('rcsc_token');
      const saved = localStorage.getItem('rcsc_user');
      if (token && saved) {
        setUser(JSON.parse(saved));
        setLoading(false);
        hydrated = true;
      }
    } catch {
      // ignore corrupted storage
    }
    // Always re-verify token & live active status against MySQL in background
    refreshProfile().finally(() => {
      if (!hydrated) setLoading(false);
    });
  }, [refreshProfile]);

  const login = async (username, password) => {
    const res = await api.post('/auth/login', { username, password });
    const { token, user: loggedInUser } = res.data;
    localStorage.setItem('rcsc_token', token);
    localStorage.setItem('rcsc_user', JSON.stringify(loggedInUser));
    setUser(loggedInUser);
    return loggedInUser;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // ignore
    }
    localStorage.removeItem('rcsc_token');
    localStorage.removeItem('rcsc_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
