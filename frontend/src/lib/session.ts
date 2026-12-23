import { createContext, useContext } from 'react';
import { hasRole, type Role, type User } from './api';

export const UserContext = createContext<User | null>(null);
export const useUser = () => useContext(UserContext)!;
export const useCan = (needed: Role) => hasRole(useUser().role, needed);
