import api from './api';

export const authService = {
  async signup(payload) {
    const { data } = await api.post('/auth/signup', payload);
    return data;
  },

  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    return data;
  },

  async googleLogin(credential) {
    const { data } = await api.post('/auth/google', { credential });
    return data;
  },

  async guestLogin(name) {
    const { data } = await api.post('/auth/guest', { name });
    return data;
  },

  async logout() {
    await api.post('/auth/logout');
  },

  async me() {
    const { data } = await api.get('/auth/me');
    return data;
  },

  async forgotPassword(email) {
    const { data } = await api.post('/auth/forgot-password', { email });
    return data;
  },

  async resetPassword(payload) {
    const { data } = await api.post('/auth/reset-password', payload);
    return data;
  },

  async updateProfile(payload) {
    const { data } = await api.patch('/users/profile', payload);
    return data;
  },

  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append('avatar', file);
    const { data } = await api.post('/users/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data;
  },

  async deleteAccount() {
    const { data } = await api.delete('/users/me');
    return data;
  },

  async getDashboardOverview() {
    const { data } = await api.get('/dashboard/overview');
    return data;
  },
};
