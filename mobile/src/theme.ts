import { Platform } from 'react-native';

export const colors = {
  bg: '#f8fafc', // slate-50
  bgGray: '#f9fafb', // gray-50
  white: '#ffffff',
  slate900: '#0f172a',
  slate800: '#1e293b',
  slate700: '#334155',
  slate600: '#475569',
  slate500: '#64748b',
  slate400: '#94a3b8',
  slate300: '#cbd5e1',
  slate200: '#e2e8f0',
  slate100: '#f1f5f9',
  slate50: '#f8fafc',

  indigo600: '#4f46e5',
  indigo700: '#4338ca',
  indigo500: '#6366f1',
  indigo400: '#818cf8',
  indigo300: '#a5b4fc',
  indigo100: '#e0e7ff',
  indigo50: '#eef2ff',

  violet600: '#7c3aed',
  violet500: '#8b5cf6',
  violet100: '#ede9fe',
  violet50: '#f5f3ff',

  emerald700: '#047857',
  emerald600: '#059669',
  emerald500: '#10b981',
  emerald400: '#34d399',
  emerald300: '#6ee7b7',
  emerald100: '#d1fae5',
  emerald50: '#ecfdf5',

  rose700: '#be123c',
  rose600: '#e11d48',
  rose500: '#f43f5e',
  rose400: '#fb7185',
  rose300: '#fda4af',
  rose200: '#fecdd3',
  rose100: '#ffe4e6',
  rose50: '#fff1f2',

  amber700: '#b45309',
  amber600: '#d97706',
  amber500: '#f59e0b',
  amber400: '#fbbf24',
  amber300: '#fcd34d',
  amber100: '#fef3c7',
  amber50: '#fffbeb',
};

export const cardShadow = Platform.select({
  ios: {
    shadowColor: '#4f46e5',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
  },
  android: {
    elevation: 4,
  },
  default: {},
});

export const softShadow = Platform.select({
  ios: {
    shadowColor: '#0f172a',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
  },
  android: {
    elevation: 2,
  },
  default: {},
});

