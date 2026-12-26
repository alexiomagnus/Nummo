import { createContext, useContext } from 'react';

// "Pagina Fondi" (Impostazioni → Funzionalità). Off, the editors leave the fund field out and keep the fund a record already has:
// hiding never changes saved data. Read it in the component that opens the dialog: Paper's Portal does not carry this context.
export const FundsShownContext = createContext(true);
export const useFundsShown = () => useContext(FundsShownContext);
