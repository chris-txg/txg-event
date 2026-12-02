'use client';

import React, { useState, useRef, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Sparkles,
  Send,
  X,
  Maximize2,
  Minimize2,
  Expand,
  History,
  Plus,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { chatbotClientService } from '@/features/chatbot/services/chatbotClientService';
import {
  ChatSessionSummary,
  CitedResponse,
} from '@/features/chatbot/types/chatbot.types';
import { Spinner } from '@/components/ui/Spinner';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  facts?: string[];
  cited_responses?: CitedResponse[];
  follow_ups?: string[];
  isError?: boolean;
}

type ChatSizeMode = 'compact' | 'expanded' | 'fullscreen';

export interface FloatingSurveyAIChatProps {
  surveyId: string;
  surveyTitle?: string;
}

const STARTER_PROMPTS = [
  'Summarize key feedback',
  'What are the top complaints?',
  'What preferences stand out?',
];

export function FloatingSurveyAIChat({
  surveyId,
  surveyTitle,
}: FloatingSurveyAIChatProps) {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [sizeMode, setSizeMode] = useState<ChatSizeMode>('compact');
  const [customDims, setCustomDims] = useState<{ width: number; height: number } | null>(null);
  const [showSessions, setShowSessions] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const resizingRef = useRef<{
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  useEffect(() => {
    setActiveSessionId(null);
    setMessages([]);
    setShowSessions(false);
  }, [surveyId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isSending]);

  const { data: sessions = [], refetch: refetchSessions } = useQuery<ChatSessionSummary[]>({
    queryKey: ['survey-chat-sessions', surveyId],
    queryFn: async () => {
      const res = await chatbotClientService.getSessions(surveyId);
      if (!res.ok || !res.data) return [];
      return Array.isArray(res.data) ? res.data : res.data.results ?? [];
    },
    enabled: Boolean(surveyId) && isOpen,
  });

  const handleLoadSession = async (sessionId: string) => {
    const res = await chatbotClientService.getSessionDetail(surveyId, sessionId);
    if (!res.ok || !res.data) return;

    const loaded: ChatMessageItem[] = [];
    for (const turn of res.data.turns) {
      loaded.push({
        id: `${turn.id}-u`,
        role: 'user',
        content: turn.message,
      });
      if (turn.answer) {
        loaded.push({
          id: `${turn.id}-a`,
          role: 'assistant',
          content: turn.answer,
          facts: turn.metadata?.facts,
          cited_responses: turn.metadata?.cited_responses,
          follow_ups: turn.metadata?.follow_ups,
          isError: turn.outcome === 'failed',
        });
      }
    }
    setActiveSessionId(sessionId);
    setMessages(loaded);
    setShowSessions(false);
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await chatbotClientService.deleteSession(surveyId, sessionId);
    if (activeSessionId === sessionId) {
      setActiveSessionId(null);
      setMessages([]);
    }
    refetchSessions();
  };

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isSending) return;

    const userMsg: ChatMessageItem = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput('');
    setIsSending(true);

    try {
      const res = await chatbotClientService.sendMessage(surveyId, {
        message: text,
        session_id: activeSessionId,
      });

      if (!res.ok || !res.data) {
        const errDetail =
          typeof res.error === 'object' && res.error && 'detail' in res.error
            ? String((res.error as { detail: unknown }).detail)
            : typeof res.error === 'object' && res.error && 'error' in res.error
            ? String((res.error as { error: unknown }).error)
            : 'Survey AI Analyst could not respond right now.';
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: 'assistant',
            content: errDetail,
            isError: true,
          },
        ]);
        return;
      }

      setActiveSessionId(res.data.session_id);
      setMessages((prev) => [
        ...prev,
        {
          id: res.data!.turn_id || `a-${Date.now()}`,
          role: 'assistant',
          content: res.data!.answer,
          facts: res.data!.facts,
          cited_responses: res.data!.cited_responses,
          follow_ups: res.data!.follow_ups,
        },
      ]);
      queryClient.invalidateQueries({ queryKey: ['survey-chat-sessions', surveyId] });
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: 'Network error while contacting Survey AI Analyst.',
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const box = (e.currentTarget.parentElement as HTMLElement)?.getBoundingClientRect();
    if (!box) return;
    resizingRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      startW: box.width,
      startH: box.height,
    };

    const onMove = (moveEvent: MouseEvent) => {
      if (!resizingRef.current) return;
      const dx = resizingRef.current.startX - moveEvent.clientX;
      const dy = resizingRef.current.startY - moveEvent.clientY;
      setCustomDims({
        width: Math.min(Math.max(320, resizingRef.current.startW + dx), window.innerWidth - 32),
        height: Math.min(Math.max(380, resizingRef.current.startH + dy), window.innerHeight - 32),
      });
    };

    const onUp = () => {
      resizingRef.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-[#762D46] to-[#542037] text-white text-xs sm:text-sm font-bold shadow-xl hover:shadow-2xl hover:scale-[1.02] transition-all cursor-pointer border border-[#A84A63]/40"
        title="Ask Survey AI Analyst"
      >
        <Sparkles className="w-4 h-4 text-amber-200" />
        <span>Ask AI Analyst</span>
      </button>
    );
  }

  const containerClass =
    sizeMode === 'fullscreen'
      ? 'fixed inset-3 sm:inset-6 z-50'
      : sizeMode === 'expanded'
      ? 'fixed bottom-4 right-4 z-50 w-[94vw] sm:w-[620px] h-[78vh]'
      : 'fixed bottom-4 right-4 z-50 w-[94vw] sm:w-[400px] h-[520px]';

  const inlineStyle =
    sizeMode !== 'fullscreen' && customDims
      ? { width: `${customDims.width}px`, height: `${customDims.height}px` }
      : undefined;

  return (
    <div
      style={inlineStyle}
      className={`${containerClass} bg-white rounded-2xl border border-[#E9DDE1] shadow-2xl flex flex-col overflow-hidden text-left`}
    >
      {/* Top-left resize handle (when not fullscreen) */}
      {sizeMode !== 'fullscreen' && (
        <div
          onMouseDown={startResize}
          title="Drag to resize"
          className="hidden sm:block absolute top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize z-10"
        />
      )}

      {/* Header */}
      <div className="px-4 py-3 bg-[#421827] text-white flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-[#762D46] flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5 text-amber-200" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">Survey AI Analyst</p>
            {surveyTitle && (
              <p className="text-[10px] text-stone-300 truncate">{surveyTitle}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setShowSessions((s) => !s)}
            title="Chat sessions"
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              showSessions ? 'bg-[#762D46] text-white' : 'text-stone-300 hover:bg-[#5C2337]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveSessionId(null);
              setMessages([]);
              setShowSessions(false);
            }}
            title="New chat"
            className="p-1.5 rounded-lg text-stone-300 hover:bg-[#5C2337] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomDims(null);
              setSizeMode((m) => (m === 'expanded' ? 'compact' : 'expanded'));
            }}
            title={sizeMode === 'expanded' ? 'Compact size' : 'Expand panel'}
            className="hidden sm:inline-flex p-1.5 rounded-lg text-stone-300 hover:bg-[#5C2337] transition-colors cursor-pointer"
          >
            <Expand className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCustomDims(null);
              setSizeMode((m) => (m === 'fullscreen' ? 'compact' : 'fullscreen'));
            }}
            title={sizeMode === 'fullscreen' ? 'Exit full screen' : 'Full screen'}
            className="p-1.5 rounded-lg text-stone-300 hover:bg-[#5C2337] transition-colors cursor-pointer"
          >
            {sizeMode === 'fullscreen' ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            title="Close"
            className="p-1.5 rounded-lg text-stone-300 hover:bg-[#5C2337] transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Session History Drawer */}
        {showSessions && (
          <div className="w-56 border-r border-[#E9DDE1] bg-[#FBF7F8] p-2.5 overflow-y-auto shrink-0 space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 px-1.5">
              Past Sessions ({sessions.length})
            </p>
            {sessions.length === 0 ? (
              <p className="text-[11px] text-stone-500 px-1.5 py-3">No saved chats yet.</p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => handleLoadSession(s.id)}
                  className={`p-2 rounded-lg text-xs cursor-pointer flex items-center justify-between gap-1.5 transition-colors ${
                    activeSessionId === s.id
                      ? 'bg-[#762D46] text-white'
                      : 'bg-white border border-[#E9DDE1] text-[#30232A] hover:bg-[#FAF0F4]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-semibold truncate text-[11px]">{s.title}</p>
                    <p
                      className={`text-[10px] ${
                        activeSessionId === s.id ? 'text-stone-200' : 'text-stone-400'
                      }`}
                    >
                      {s.turn_count} turns
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(s.id, e)}
                    className="p-1 rounded hover:bg-black/10 shrink-0 cursor-pointer"
                    title="Delete session"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}

        {/* Messages Area */}
        <div className="flex-1 flex flex-col min-w-0 bg-[#FDFBFB]">
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {messages.length === 0 ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-[#F4E5EA] text-[#762D46] mx-auto flex items-center justify-center">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#30232A]">
                    Ask anything about this survey
                  </p>
                  <p className="text-[11px] text-[#75666D] mt-0.5">
                    Grounded in your response analytics and individual submissions.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleSend(prompt)}
                      className="px-2.5 py-1 rounded-full text-[11px] font-medium bg-white border border-[#E9DDE1] text-[#542037] hover:bg-[#FAF0F4] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[#762D46] text-white rounded-br-xs'
                        : msg.isError
                        ? 'bg-rose-50 text-rose-800 border border-rose-200 rounded-bl-xs'
                        : 'bg-white text-[#30232A] border border-[#E9DDE1] rounded-bl-xs shadow-2xs'
                    }`}
                  >
                    {msg.content}

                    {/* Cited Evidence */}
                    {msg.cited_responses && msg.cited_responses.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-stone-100 space-y-1.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Cited Responses
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {msg.cited_responses.map((c) => {
                            const key = `${msg.id}-${c.evidence_id}`;
                            const isExpanded = Boolean(expandedEvidence[key]);
                            return (
                              <div key={c.evidence_id} className="w-full">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedEvidence((prev) => ({
                                      ...prev,
                                      [key]: !prev[key],
                                    }))
                                  }
                                  className="px-2 py-0.5 rounded bg-[#FAF0F4] text-[#762D46] text-[10px] font-bold border border-[#E9DDE1] cursor-pointer"
                                >
                                  {c.evidence_id} {isExpanded ? '▾' : '▸'}
                                </button>
                                {isExpanded && (
                                  <div className="mt-1 p-2 rounded-lg bg-[#FBF7F8] border border-stone-200 text-[10px] space-y-1">
                                    {c.answers.map((ans, aIdx) => (
                                      <p key={aIdx}>
                                        <strong>{ans.question_text}:</strong> {ans.answer_text}
                                      </p>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Follow-up suggestions */}
                    {msg.follow_ups && msg.follow_ups.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-stone-100 flex flex-wrap gap-1">
                        {msg.follow_ups.map((f, fIdx) => (
                          <button
                            key={fIdx}
                            type="button"
                            onClick={() => handleSend(f)}
                            className="px-2 py-0.5 rounded-full bg-[#FBF7F8] hover:bg-[#FAF0F4] text-[#542037] border border-[#E9DDE1] text-[10px] font-medium cursor-pointer text-left"
                          >
                            {f}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {isSending && (
              <div className="flex items-center gap-2 text-xs text-[#75666D] pl-1">
                <Spinner size="sm" />
                <span>Analyzing survey data...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 border-t border-[#E9DDE1] bg-white flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about responses, ratings, themes..."
              className="flex-1 px-3 py-2 text-xs rounded-xl border border-[#E9DDE1] bg-[#FBF7F8] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#762D46]/25 focus:border-[#762D46]"
            />
            <button
              type="submit"
              disabled={!input.trim() || isSending}
              className="p-2 rounded-xl bg-[#762D46] hover:bg-[#542037] text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
              aria-label="Send message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
