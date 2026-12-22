import api from './api';

export function extractRoomCode(input = '') {
  const trimmed = String(input).trim();
  const match = trimmed.toLowerCase().match(/([a-z]{3}-[a-z]{4}-[a-z]{3})/);
  return match ? match[1] : trimmed;
}

export function extractInviteToken(input = '') {
  try {
    const url = new URL(input);
    return url.searchParams.get('invite') || '';
  } catch {
    const match = String(input).match(/[?&]invite=([^&]+)/);
    return match ? decodeURIComponent(match[1]) : '';
  }
}

export const meetingService = {
  async list(params = {}) {
    const { data } = await api.get('/meetings', { params });
    return data;
  },

  async create(payload) {
    const { data } = await api.post('/meetings', payload);
    return data;
  },

  async getDetail(id, invite = '') {
    const { data } = await api.get(`/meetings/${encodeURIComponent(id)}`, {
      params: invite ? { invite } : undefined,
    });
    return data;
  },

  async update(id, payload) {
    const { data } = await api.patch(`/meetings/${encodeURIComponent(id)}`, payload);
    return data;
  },

  async invite(id, email) {
    const { data } = await api.post(`/meetings/${encodeURIComponent(id)}/invite`, { email });
    return data;
  },

  async joinByToken(token) {
    const { data } = await api.post('/meetings/join-by-token', { token });
    return data;
  },

  async getLiveKitToken(id, invite = '') {
    const { data } = await api.post(`/meetings/${encodeURIComponent(id)}/token`, { invite });
    return data;
  },

  async leave(id) {
    const { data } = await api.post(`/meetings/${encodeURIComponent(id)}/leave`);
    return data;
  },

  async end(id) {
    const { data } = await api.post(`/meetings/${encodeURIComponent(id)}/end`);
    return data;
  },

  async getMessages(id, invite = '') {
    const { data } = await api.get(`/meetings/${encodeURIComponent(id)}/messages`, {
      params: invite ? { invite } : undefined,
    });
    return data;
  },

  async sendMessage(id, text, invite = '') {
    const { data } = await api.post(`/meetings/${encodeURIComponent(id)}/messages`, {
      text,
      invite,
    });
    return data;
  },
};
