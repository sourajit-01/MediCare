import React, { useEffect, useRef, useState } from 'react';
import { ArrowUp, ChevronRight, ClipboardCheck, FileText, HeartPulse, MessageCircleHeart, ShieldAlert, Stethoscope, Trash2, X } from 'lucide-react';
import { api } from './api';
import { ErrorMessage, IconButton } from './ui';
import './care-assistant.css';

const suggestions = [
  {
    label: 'Explain a report term',
    prompt: 'Can you explain what this term in my report means? ',
    icon: FileText
  },
  {
    label: 'Find a specialist',
    prompt: 'How do I find the right specialist for a nonurgent health concern?',
    icon: Stethoscope
  },
  {
    label: 'Prepare for my visit',
    prompt: 'What questions should I prepare before my next visit?',
    icon: ClipboardCheck
  }
];

export default function Chat({ open, onClose, onBook, config, prompt }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef(null);
  const conversation = useRef(null);
  const composer = useRef(null);
  const active = useRef(null);

  useEffect(() => { if (prompt) setInput(prompt); }, [prompt]);
  useEffect(() => { if (open) heading.current?.focus({ preventScroll: true }); }, [open]);
  useEffect(() => {
    if (conversation.current && (messages.length || busy)) {
      conversation.current.scrollTop = conversation.current.scrollHeight;
    }
  }, [messages, busy, open]);
  useEffect(() => () => active.current?.abort(), []);

  if (!open) return null;

  function useSuggestion(draft) {
    setInput(draft);
    requestAnimationFrame(() => {
      composer.current?.focus({ preventScroll: true });
      composer.current?.setSelectionRange(draft.length, draft.length);
    });
  }

  async function send(content) {
    if (!content.trim() || !consent || active.current) return;

    const pending = [...messages, { role: 'user', content: content.trim() }];
    const request = new AbortController();
    active.current = request;
    setMessages(pending);
    setInput('');
    setBusy(true);
    setError('');

    try {
      const recent = pending.slice(-11).map(({ role, content }) => ({ role, content }));
      const result = await api('/chat', {
        method: 'POST',
        signal: request.signal,
        body: { consent: true, messages: recent }
      });
      if (!request.signal.aborted) {
        setMessages([...pending, { role: 'assistant', content: result.reply, emergency: result.emergency }]);
      }
    } catch (failure) {
      if (!request.signal.aborted) {
        setError(failure.message);
        setMessages(messages);
        setInput((draft) => draft || content);
      }
    } finally {
      if (active.current === request) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  function clear() {
    active.current?.abort();
    active.current = null;
    setMessages([]);
    setInput('');
    setError('');
    setBusy(false);
    const focusTarget = consent ? composer.current : heading.current;
    focusTarget?.focus({ preventScroll: true });
  }

  const modeLabel = config.aiEnabled ? 'AI-assisted health guidance' : (config.demo || config.scriptedGuidance) ? 'Demo guidance' : 'Guidance temporarily unavailable';

  return (
    <aside
      id="care-assistant-panel"
      className="care-assistant"
      aria-labelledby="care-assistant-heading"
      onKeyDown={(event) => {
        if (event.key === 'Escape') { event.stopPropagation(); onClose(); }
      }}
    >
      <header className="care-assistant-header">
        <span className="care-assistant-mark"><MessageCircleHeart size={23} aria-hidden="true" /></span>
        <div className="care-assistant-identity">
          <h2 id="care-assistant-heading" ref={heading} tabIndex={-1}>Care assistant</h2>
          <p>{modeLabel}</p>
        </div>
        <div className="care-assistant-controls">
          <IconButton icon={Trash2} label="Clear chat" onClick={clear} disabled={!messages.length && !input && !error} />
          <IconButton icon={X} label="Close chat" onClick={onClose} />
        </div>
      </header>

      <div className="care-assistant-safety">
        <ShieldAlert size={17} aria-hidden="true" />
        <p>General guidance only. I can’t diagnose or replace a clinician. <strong>In an emergency, call local emergency services.</strong></p>
      </div>

      <div className="care-assistant-conversation" ref={conversation}>
        {!messages.length && (
          <div className="care-assistant-welcome">
            <div className="care-assistant-intro">
              <HeartPulse size={23} aria-hidden="true" />
              <h3>How can I help?</h3>
            </div>
            <ul className="care-assistant-suggestions">
              {suggestions.map(({ label, prompt: draft, icon: Icon }) => (
                <li key={label}>
                  <button type="button" onClick={() => useSuggestion(draft)}>
                    <span className="care-assistant-suggestion-icon"><Icon size={17} aria-hidden="true" /></span>
                    <span>{label}</span>
                    <ChevronRight size={15} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="care-assistant-log" role="log" aria-label="Conversation">
          {messages.map((message, index) => (
            <div className={'care-assistant-turn ' + message.role + (message.emergency ? ' urgent' : '')} key={index}>
              {message.role === 'assistant' && <MessageCircleHeart size={15} aria-hidden="true" />}
              <p><span className="care-assistant-sr-only">{message.role === 'user' ? 'You: ' : 'Care assistant: '}</span>{message.content}</p>
            </div>
          ))}
        </div>
        {busy && <p className="care-assistant-thinking" role="status">Preparing a reply…</p>}
      </div>

      <form className="care-assistant-form" onSubmit={(event) => { event.preventDefault(); send(input); }}>
        <ErrorMessage>{error}</ErrorMessage>
        <label className="care-assistant-consent">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          <span>I’ll leave out names, contact details, and other identifying information.{config.aiEnabled && ' Messages are sent to OpenAI.'}</span>
        </label>
        <div className="care-assistant-composer">
          <textarea
            ref={composer}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            placeholder="Ask a health question"
            aria-label="Your message"
            rows={2}
            maxLength={2400}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                send(input);
              }
            }}
          />
          <button type="submit" disabled={!consent || !input.trim() || busy} aria-label="Send message" title="Send message">
            <ArrowUp size={20} aria-hidden="true" />
          </button>
        </div>
        {onBook && <button className="care-assistant-browse" type="button" onClick={onBook}><Stethoscope size={16} aria-hidden="true" /> Find a doctor</button>}
      </form>
    </aside>
  );
}
