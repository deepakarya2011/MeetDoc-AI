import api from './api';

export const historyService = {
  async listMeetings(params = {}) {
    const { data } = await api.get('/history/meetings', { params });
    return data;
  },

  async searchTranscripts(params = {}) {
    const { data } = await api.get('/history/search', { params });
    return data;
  },

  async getArchive(meetingId) {
    const { data } = await api.get(`/history/meetings/${encodeURIComponent(meetingId)}/archive`);
    return data;
  },

  async exportTranscript(meetingId, format = 'txt') {
    const res = await api.get(`/history/meetings/${encodeURIComponent(meetingId)}/export`, {
      params: { format },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meetdoc-${meetingId}-transcript.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
