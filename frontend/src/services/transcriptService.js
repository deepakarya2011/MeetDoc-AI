import api from './api';

export const transcriptService = {
  async getWorkerHealth() {
    const { data } = await api.get('/transcripts/worker-health');
    return data;
  },

  async getStreamTicket(meetingId, { language = 'auto', invite = '' } = {}) {
    const { data } = await api.post(
      `/meetings/${encodeURIComponent(meetingId)}/transcripts/stream-ticket`,
      { language, invite }
    );
    return data;
  },

  async list(meetingId, params = {}) {
    const { data } = await api.get(`/meetings/${encodeURIComponent(meetingId)}/transcripts`, {
      params,
    });
    return data;
  },

  async saveSegment(meetingId, payload) {
    const { data } = await api.post(`/meetings/${encodeURIComponent(meetingId)}/transcripts`, payload);
    return data;
  },

  async sendAudioChunk(meetingId, { blob, language, startTime, endTime, clientSegmentId, invite = '' }) {
    const formData = new FormData();
    const ext = blob.type.includes('ogg') ? 'ogg' : blob.type.includes('mp4') ? 'mp4' : 'webm';
    formData.append('audio', blob, `chunk-${clientSegmentId}.${ext}`);
    formData.append('language', language || 'auto');
    formData.append('startTime', String(startTime));
    formData.append('endTime', String(endTime));
    formData.append('clientSegmentId', clientSegmentId);
    if (invite) formData.append('invite', invite);

    const { data } = await api.post(
      `/meetings/${encodeURIComponent(meetingId)}/transcripts/chunk`,
      formData,
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 45000 }
    );
    return data;
  },

  async exportTxt(meetingId, invite = '') {
    const res = await api.get(`/meetings/${encodeURIComponent(meetingId)}/transcripts/export`, {
      params: invite ? { invite } : undefined,
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `meetdoc-${meetingId}-transcript.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
