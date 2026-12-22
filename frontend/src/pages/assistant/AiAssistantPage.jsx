import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckSquare,
  Copy,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  ExternalLink,
  AlertCircle,
} from 'lucide-react';
import { Badge } from '../../components/ui/Badge';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../context/ToastContext';
import { aiService } from '../../services/aiService';
import { historyService } from '../../services/historyService';
import { formatTimestamp } from '../../utils/formatters';

const TABS = [
  { id: 'chat', label: 'AI Chat' },
  { id: 'summary', label: 'Meeting Summary' },
  { id: 'actions', label: 'Action Items' },
  { id: 'email', label: 'Follow-up Email' },
];

export function AiAssistantPage() {
  const { toast } = useToast();

  const [tab, setTab] = useState('chat');
  const [aiStatus, setAiStatus] = useState({ checked: false, geminiConfigured: false });
  const [meetings, setMeetings] = useState([]);
  const [selectedMeeting, setSelectedMeeting] = useState(''); // '' = all meetings (chat)

  // Chat state
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [chatHistory, setChatHistory] = useState([]);

  // Summary state
  const [summary, setSummary] = useState(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [generatingSummary, setGeneratingSummary] = useState(false);

  // Action items state
  const [tasks, setTasks] = useState([]);
  const [taskStatusFilter, setTaskStatusFilter] = useState('all');
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState('');
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [newTask, setNewTask] = useState({ title: '', assigneeName: '', dueDate: '', priority: 'medium' });

  // Email state
  const [emailDraft, setEmailDraft] = useState({ subject: '', body: '' });
  const [generatingEmail, setGeneratingEmail] = useState(false);

  useEffect(() => {
    aiService
      .getStatus()
      .then((res) => setAiStatus({ checked: true, geminiConfigured: Boolean(res.geminiConfigured) }))
      .catch(() => setAiStatus({ checked: true, geminiConfigured: false }));

    historyService
      .listMeetings({ limit: 50, sort: 'newest' })
      .then((res) => {
        const list = res.meetings || [];
        setMeetings(list);
      })
      .catch(() => {});
  }, []);

  const loadTasks = useCallback(async () => {
    try {
      const params = {};
      if (selectedMeeting) params.meetingId = selectedMeeting;
      if (taskStatusFilter !== 'all') params.status = taskStatusFilter;
      if (taskAssigneeFilter.trim()) params.assignee = taskAssigneeFilter.trim();
      const res = await aiService.listActionItems(params);
      setTasks(res.actionItems || []);
    } catch (err) {
      toast({ title: 'Could not load tasks', description: err.message, variant: 'error' });
    }
  }, [selectedMeeting, taskStatusFilter, taskAssigneeFilter, toast]);

  useEffect(() => {
    if (tab === 'actions') loadTasks();
  }, [tab, loadTasks]);

  useEffect(() => {
    if (tab !== 'summary' || !selectedMeeting) {
      setSummary(null);
      return;
    }
    let alive = true;
    setLoadingSummary(true);
    aiService
      .getSummary(selectedMeeting)
      .then((res) => alive && setSummary(res.summary || null))
      .catch(() => alive && setSummary(null))
      .finally(() => alive && setLoadingSummary(false));
    return () => {
      alive = false;
    };
  }, [tab, selectedMeeting]);

  const handleAsk = async (e) => {
    e.preventDefault();
    const q = question.trim();
    if (!q || asking) return;
    setAsking(true);
    setChatHistory((prev) => [...prev, { id: `u_${Date.now()}`, role: 'user', text: q }]);
    setQuestion('');
    try {
      const res = await aiService.ask(q, selectedMeeting);
      setChatHistory((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          found: res.found,
          references: res.references || [],
        },
      ]);
    } catch (err) {
      setChatHistory((prev) => [
        ...prev,
        { id: `e_${Date.now()}`, role: 'error', text: err.message },
      ]);
    } finally {
      setAsking(false);
    }
  };

  const handleGenerateSummary = async (force = false) => {
    if (!selectedMeeting) {
      toast({ title: 'Select a meeting first', variant: 'info' });
      return;
    }
    setGeneratingSummary(true);
    try {
      const res = await aiService.generateSummary(selectedMeeting, force);
      setSummary(res.summary);
      toast({ title: 'AI summary generated', variant: 'success' });
    } catch (err) {
      toast({ title: 'Summary failed', description: err.message, variant: 'error' });
    } finally {
      setGeneratingSummary(false);
    }
  };

  const handleGenerateEmail = async () => {
    if (!selectedMeeting) {
      toast({ title: 'Select a meeting first', variant: 'info' });
      return;
    }
    setGeneratingEmail(true);
    try {
      const res = await aiService.generateFollowUpEmail(selectedMeeting);
      setEmailDraft({ subject: res.email?.subject || '', body: res.email?.body || '' });
      toast({ title: 'Follow-up email drafted', variant: 'success' });
    } catch (err) {
      toast({ title: 'Email generation failed', description: err.message, variant: 'error' });
    } finally {
      setGeneratingEmail(false);
    }
  };

  const handleCreateTask = async (e) => {
    e.preventDefault();
    try {
      await aiService.createActionItem({
        ...newTask,
        meetingId: selectedMeeting || '',
        dueDate: newTask.dueDate || null,
      });
      setNewTask({ title: '', assigneeName: '', dueDate: '', priority: 'medium' });
      setTaskModalOpen(false);
      toast({ title: 'Action item added', variant: 'success' });
      loadTasks();
    } catch (err) {
      toast({ title: 'Could not add task', description: err.message, variant: 'error' });
    }
  };

  const handleTaskStatus = async (taskId, status) => {
    try {
      await aiService.updateActionItem(taskId, { status });
      setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
    } catch (err) {
      toast({ title: 'Update failed', description: err.message, variant: 'error' });
    }
  };

  const handleDeleteTask = async (taskId) => {
    try {
      await aiService.deleteActionItem(taskId);
      setTasks((prev) => prev.filter((t) => t.id !== taskId));
      toast({ title: 'Action item deleted', variant: 'info' });
    } catch (err) {
      toast({ title: 'Delete failed', description: err.message, variant: 'error' });
    }
  };

  const copyEmail = async () => {
    const full = `Subject: ${emailDraft.subject}\n\n${emailDraft.body}`;
    await navigator.clipboard.writeText(full);
    toast({ title: 'Email draft copied', variant: 'success' });
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Sparkles className="h-4 w-4 text-electric-400" />
            <span className="text-xs font-medium uppercase tracking-wider text-electric-400">
              Meeting Intelligence
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            AI Assistant
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Grounded summaries, speaker insights, action items, and cited answers from your transcripts.
          </p>
        </div>

        <select
          value={selectedMeeting}
          onChange={(e) => setSelectedMeeting(e.target.value)}
          className="input-field py-2 text-xs sm:w-72"
        >
          <option value="">All accessible meetings</option>
          {meetings.map((m) => (
            <option key={m.id} value={m.roomCode}>
              {m.title} ({m.roomCode})
            </option>
          ))}
        </select>
      </div>

      {/* Gemini config warning */}
      {aiStatus.checked && !aiStatus.geminiConfigured && (
        <div className="glass-card border-amber-500/25 bg-amber-500/10 px-4 py-3 flex items-center gap-2.5 text-xs text-amber-200">
          <AlertCircle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            <strong className="font-semibold">Gemini API not configured.</strong> Set{' '}
            <code className="font-mono text-amber-100">GEMINI_API_KEY</code> in{' '}
            <code className="font-mono text-amber-100">backend/.env</code> to enable AI summaries, Q&A, and follow-up email drafts.
          </span>
        </div>
      )}

      {/* Tabs */}
      <div className="inline-flex flex-wrap gap-1 rounded-xl bg-obsidian-900/70 border border-white/[0.06] p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              tab === t.id ? 'bg-[#3EC875] text-[#0B1710] font-semibold' : 'text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* AI Chat */}
      {tab === 'chat' && (
        <section className="glass-card flex flex-col min-h-[460px] max-h-[calc(100vh-17rem)] overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4">
            {chatHistory.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title="Ask anything about your meetings"
                description='Try: "What decisions were made?", "What tasks were assigned to Sneha?", or "What did Harsh say about the backend?"'
              />
            ) : (
              chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-3 ${
                      msg.role === 'user'
                        ? 'bg-[#45C875] text-white font-medium'
                        : msg.role === 'error'
                        ? 'bg-rose-500/12 border border-rose-500/30 text-rose-200'
                        : 'bg-obsidian-850 border border-white/[0.08] text-slate-200'
                    }`}
                  >
                    <p className="whitespace-pre-line">{msg.text}</p>
                    {msg.references?.length > 0 && (
                      <div className="pt-2.5 border-t border-white/[0.08] space-y-2">
                        <p className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                          Source References
                        </p>
                        {msg.references.map((ref) => (
                          <Link
                            key={ref.id}
                            to={`/history?meeting=${ref.roomCode}&msg=${ref.id}`}
                            className="block rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] px-3 py-2 text-xs transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] mb-0.5">
                              <span className="font-medium text-electric-400">
                                {ref.speakerName} · {ref.meetingTitle}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono text-slate-400">
                                {formatTimestamp(ref.startTime)}
                                <ExternalLink className="h-3 w-3" />
                              </span>
                            </div>
                            <p className="text-slate-300 line-clamp-2">&ldquo;{ref.excerpt}&rdquo;</p>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {asking && (
              <div className="flex items-center gap-2 text-xs text-slate-400 px-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-electric-400" />
                Searching transcripts and generating grounded answer...
              </div>
            )}
          </div>

          <form onSubmit={handleAsk} className="p-3.5 border-t border-white/[0.06] flex gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                selectedMeeting
                  ? 'Ask about this meeting transcript...'
                  : 'Ask across all your meetings...'
              }
              className="input-field flex-1 text-xs"
            />
            <button type="submit" disabled={asking || !question.trim()} className="btn-primary px-4 text-xs">
              <Send className="h-4 w-4" />
              Ask
            </button>
          </form>
        </section>
      )}

      {/* Meeting Summary */}
      {tab === 'summary' && (
        <section className="glass-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">AI Meeting Summary</h2>
            <button
              onClick={() => handleGenerateSummary(Boolean(summary))}
              disabled={generatingSummary || !selectedMeeting}
              className="btn-primary py-2 text-xs"
            >
              {generatingSummary ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              {summary ? 'Regenerate Summary' : 'Generate Summary'}
            </button>
          </div>

          {!selectedMeeting ? (
            <EmptyState
              icon={Sparkles}
              title="Select a meeting"
              description="Choose a specific meeting from the dropdown above to view or generate its AI summary."
            />
          ) : loadingSummary ? (
            <div className="flex items-center gap-2 text-xs text-slate-400 py-8 justify-center">
              <Loader2 className="h-4 w-4 animate-spin text-electric-400" /> Loading summary...
            </div>
          ) : !summary ? (
            <EmptyState
              icon={Sparkles}
              title="No summary generated yet"
              description="Click 'Generate Summary' to analyze the transcript with Gemini."
            />
          ) : (
            <div className="grid gap-4">
              {summary.executiveSummary && (
                <div className="rounded-xl border border-electric-500/20 bg-electric-500/[0.06] p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-electric-400 mb-1.5">
                    Executive Summary
                  </h3>
                  <p className="text-sm text-slate-100 leading-relaxed">{summary.executiveSummary}</p>
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Short Summary</h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{summary.shortSummary}</p>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Key Decisions</h3>
                  <ul className="space-y-1.5 text-xs text-slate-300">
                    {summary.keyDecisions?.length
                      ? summary.keyDecisions.map((d, i) => <li key={i}>• {d}</li>)
                      : <li className="text-slate-500">No explicit decisions found.</li>}
                  </ul>
                </div>
              </div>

              {summary.detailedSummary && (
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Detailed Summary</h3>
                  <p className="text-xs text-slate-300 leading-relaxed whitespace-pre-line">
                    {summary.detailedSummary}
                  </p>
                </div>
              )}

              {summary.speakerSummaries?.length > 0 && (
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4 space-y-2.5">
                  <h3 className="text-xs font-semibold text-white">Speaker-wise Summary</h3>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {summary.speakerSummaries.map((sp, i) => (
                      <div key={i} className="rounded-lg bg-obsidian-950/60 border border-white/[0.05] p-3">
                        <p className="text-xs font-medium text-electric-400">{sp.speakerName}</p>
                        <p className="text-xs text-slate-300 mt-1 leading-relaxed">{sp.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid md:grid-cols-3 gap-4">
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Important Points</h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {summary.highlights?.length ? summary.highlights.map((h, i) => <li key={i}>• {h}</li>) : <li className="text-slate-500">None</li>}
                  </ul>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Unresolved Questions</h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {summary.unresolvedQuestions?.length ? summary.unresolvedQuestions.map((q, i) => <li key={i}>• {q}</li>) : <li className="text-slate-500">None</li>}
                  </ul>
                </div>
                <div className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-4">
                  <h3 className="text-xs font-semibold text-white mb-2">Next Steps</h3>
                  <ul className="space-y-1 text-xs text-slate-300">
                    {summary.nextSteps?.length ? summary.nextSteps.map((n, i) => <li key={i}>• {n}</li>) : <li className="text-slate-500">None</li>}
                  </ul>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Action Items Manager */}
      {tab === 'actions' && (
        <section className="glass-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={taskStatusFilter}
                onChange={(e) => setTaskStatusFilter(e.target.value)}
                className="input-field py-1.5 text-xs w-auto"
              >
                <option value="all">All status</option>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
              </select>
              <input
                type="text"
                value={taskAssigneeFilter}
                onChange={(e) => setTaskAssigneeFilter(e.target.value)}
                placeholder="Filter assignee..."
                className="input-field py-1.5 text-xs w-44"
              />
            </div>
            <button onClick={() => setTaskModalOpen(true)} className="btn-primary py-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" />
              Add Task
            </button>
          </div>

          {tasks.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title="No action items yet"
              description="Generate a meeting summary to extract tasks automatically, or add one manually."
            />
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {tasks.map((task) => (
                <div key={task.id} className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`text-sm font-medium ${task.status === 'completed' ? 'line-through text-slate-500' : 'text-white'}`}>
                        {task.title}
                      </p>
                      <Badge variant={task.priority === 'high' ? 'rose' : task.priority === 'low' ? 'default' : 'amber'}>
                        {task.priority}
                      </Badge>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {task.assigneeName || 'Unassigned'}
                      {task.dueDate ? ` · Due: ${task.dueDate}` : ''}
                      {task.meetingTitle ? ` · ${task.meetingTitle}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={task.status}
                      onChange={(e) => handleTaskStatus(task.id, e.target.value)}
                      className="rounded-lg border border-white/[0.08] bg-obsidian-950/70 px-2.5 py-1 text-[11px] text-slate-200"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                    <button
                      onClick={() => handleDeleteTask(task.id)}
                      className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      aria-label="Delete task"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Follow-up Email Generator */}
      {tab === 'email' && (
        <section className="glass-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">Follow-up Email Draft</h2>
            <div className="flex gap-2">
              {emailDraft.body && (
                <button onClick={copyEmail} className="btn-secondary py-2 text-xs">
                  <Copy className="h-3.5 w-3.5" />
                  Copy Email
                </button>
              )}
              <button
                onClick={handleGenerateEmail}
                disabled={generatingEmail || !selectedMeeting}
                className="btn-primary py-2 text-xs"
              >
                {generatingEmail ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Mail className="h-3.5 w-3.5" />}
                Draft Email
              </button>
            </div>
          </div>

          {!selectedMeeting ? (
            <EmptyState
              icon={Mail}
              title="Select a meeting"
              description="Choose a meeting with a generated summary to draft a professional follow-up email."
            />
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Subject</label>
                <input
                  className="input-field text-sm"
                  value={emailDraft.subject}
                  onChange={(e) => setEmailDraft((d) => ({ ...d, subject: e.target.value }))}
                  placeholder="Click 'Draft Email' to generate subject"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Body</label>
                <textarea
                  rows={12}
                  className="input-field text-xs leading-relaxed resize-y"
                  value={emailDraft.body}
                  onChange={(e) => setEmailDraft((d) => ({ ...d, body: e.target.value }))}
                  placeholder="Your generated follow-up email will appear here — fully editable before sending."
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* Add Task Modal */}
      <Modal
        open={taskModalOpen}
        onClose={() => setTaskModalOpen(false)}
        title="Add action item"
      >
        <form onSubmit={handleCreateTask} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Task title</label>
            <input
              required
              className="input-field"
              value={newTask.title}
              onChange={(e) => setNewTask((t) => ({ ...t, title: e.target.value }))}
              placeholder="Finalize API schema"
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Assignee</label>
              <input
                className="input-field"
                value={newTask.assigneeName}
                onChange={(e) => setNewTask((t) => ({ ...t, assigneeName: e.target.value }))}
                placeholder="Harsh"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">Priority</label>
              <select
                className="input-field"
                value={newTask.priority}
                onChange={(e) => setNewTask((t) => ({ ...t, priority: e.target.value }))}
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">Due date (optional)</label>
            <input
              type="text"
              className="input-field"
              value={newTask.dueDate}
              onChange={(e) => setNewTask((t) => ({ ...t, dueDate: e.target.value }))}
              placeholder="e.g. Friday, Dec 26"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setTaskModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" className="btn-primary">
              Add Task
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
