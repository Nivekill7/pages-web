import { createContext, useContext } from 'react';

// Session : { utilisateur, role, permissions, mode }, peut(permission), deconnecter()
export const SessionContexte = createContext(null);
export const useSession = () => useContext(SessionContexte);

// Données en direct : { etat, points, statutFlux }
export const DirectContexte = createContext({ etat: null, points: [], statutFlux: 'inactif' });
export const useDirect = () => useContext(DirectContexte);
