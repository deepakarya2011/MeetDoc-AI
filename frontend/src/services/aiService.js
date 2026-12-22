import api from './api';

export const aiService = {
  async getStatus() {
    const { data } = await api.get('/ai/status');
    return data;
  },

  async getSummary(meetingId) {
    const { data } = await api.get(`/ai/meetings/${encodeURIComponent(meetingId)}/summary`);
    return data;
  },

  async generateSummary(meetingId, force = false) {
    const { data } = await api.post(`/ai/meetings/${encodeURIComponent(meetingId)}/summary`, { force });
    return data;
  },

  async generateFollowUpEmail(meetingId) {
    const { data } = await api.post(`/ai/meetings/${encodeURIComponent(meetingId)}/follow-up-email`);
    return data;
  },

  async ask(question, meetingId = '') {
    const { data } = await api.post('/ai/chat', { question, meetingId });
    return data;
  },

  async listActionItems(params = {}) {
    const { data } = await api.get('/ai/action-items', { params });
    return data;
  },

  async createActionItem(payload) {
    const { data } = await api.post('/ai/action-items', payload);
    return data;
  },

  async updateActionItem(taskId, payload) {
    const { data } = await api.patch(`/ai/action-items/${encodeURIComponent(taskId)}`, payload);
    return data;
  },

  async deleteActionItem(taskId) {
    const { data } = await api.delete(`/ai/action-items/${encodeURIComponent(taskId)}`);
    return data;
  },
};
