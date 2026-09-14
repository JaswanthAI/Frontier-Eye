/**
 * Auth API — login, token management.
 */
import { api, API_BASE_URL } from './apiClient';

export interface UserRead {
  id: number;
  username: string;
  callsign: string;
  role: string;
  clearance: string;
  station: string;
  badge_number: string;
  is_active: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: UserRead;
}

export const authApi = {
  login: (username: string, password: string): Promise<TokenResponse> =>
    api.post<TokenResponse>('/auth/login', { username, password }),
};
