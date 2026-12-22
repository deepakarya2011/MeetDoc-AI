import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

// Authentication relies strictly on HttpOnly cookies (withCredentials: true).
// Tokens are never stored in localStorage to mitigate XSS token theft.
const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error.response?.data?.message ||
      (error.code === 'ERR_NETWORK'
        ? 'Cannot reach the MeetDoc AI server. Make sure the backend is running.'
        : 'Something went wrong. Please try again.');
    const normalized = new Error(message);
    normalized.status = error.response?.status;
    normalized.details = error.response?.data?.details;
    return Promise.reject(normalized);
  }
);

export default api;
