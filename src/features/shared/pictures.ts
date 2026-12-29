import { createContext } from 'react';

// The pictures of the people of a synced group, by person; null in a personal group, where people are only names.
export const PicturesContext = createContext<ReadonlyMap<string, string> | null>(null);
