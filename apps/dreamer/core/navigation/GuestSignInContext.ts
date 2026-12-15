import { createContext, useContext } from 'react';

/** Only available once the session has resolved to a guest. */
export const GuestSignInContext = createContext<(() => void) | undefined>(undefined);
export const useGuestSignIn = () => useContext(GuestSignInContext);
