import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, RefreshCw, Send, X } from 'lucide-react';
import { fetchBuyerMessages, sendBuyerMessage } from '../api';
import { ChatMessage } from '../types';

interface MessageSellerModalProps {
  isOpen: boolean;
  storeName: string;
  isOnline?: boolean;
  prefillUsername?: string;
  prefillOrderId?: string;
  onClose: () => void;
}

const THREAD_STORAGE_KEY = 'robuxplus_chat_thread';
const NAME_STORAGE_KEY = 'robuxplus_chat_name';

function getOrCreateThreadId(): string {
  try {
    const existing = localStorage.getItem(THREAD_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const created = `THR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    localStorage.setItem(THREAD_STORAGE_KEY, created);
    return created;
  } catch {
    return `THR-${Date.now().toString(36).toUpperCase()}`;
  }
}

export const MessageSellerModal: React.FC<MessageSellerModalProps> = ({
  isOpen,
  storeName,
  isOnline = true,
  prefillUsername = '',
  prefillOrderId = '',
  onClose,
}) => {
  const [threadId] = useState<string>(() => getOrCreateThreadId());
  const [senderName, setSenderName] = useState<string>(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [orderId, setOrderId] = useState('');
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (prefillUsername && !senderName) {
      setSenderName(prefillUsername);
    }
  }, [prefillUsername, senderName]);

  useEffect(() => {
    if (prefillOrderId) {
      setOrderId(prefillOrderId);
    }
  }, [prefillOrderId]);

  const loadMessages = async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const list = await fetchBuyerMessages(threadId);
      setMessages(list);
    } catch {
      // ignore background poll error
    } finally {
      if (showSpinner) setLoading(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    loadMessages(true);
    const interval = window.setInterval(() => {
      loadMessages(false);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [isOpen, threadId]);

  useEffect(() => {
    if (isOpen && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isOpen]);

  if (!isOpen) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanName = senderName.trim() || prefillUsername.trim();
    const cleanText = text.trim();

    if (!cleanName) {
      setError('Enter your name or Roblox username first.');
      return;
    }
    if (!cleanText) {
      setError('Type a message before sending.');
      return;
    }

    try {
      localStorage.setItem(NAME_STORAGE_KEY, cleanName);
    } catch {
      // ignore
    }

    setSending(true);
    try {
      const created = await sendBuyerMessage({
        threadId,
        senderName: cleanName.slice(0, 30),
        orderId: orderId.trim().slice(0, 40),
        message: cleanText.slice(0, 500),
      });
      setMessages((prev) => [...prev, created]);
      setText('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send message. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Message Seller"
    >
      <div className="w-full max-w-md bg-[#191B1F] border border-[#393B3D] rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#393B3D] flex items-center justify-between gap-3 bg-[#191B1F]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-[#232527] border border-[#393B3D] flex items-center justify-center shrink-0">
              <MessageSquare className="w-4 h-4 text-[#F5B731]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white truncate">
                  Message {storeName}
                </h2>
                <span
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold border ${
                    isOnline
                      ? 'bg-[#0D261D] text-[#00C47C] border-[#00B06F]/50'
                      : 'bg-zinc-800 text-zinc-400 border-zinc-700'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isOnline ? 'bg-[#00C47C]' : 'bg-red-400'
                    }`}
                  />
                  <span>{isOnline ? 'Online' : 'Offline'}</span>
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate">
                Direct chat with seller · replies appear right here
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => loadMessages(true)}
              aria-label="Refresh chat"
              className="p-2 text-zinc-400 hover:text-white rounded-md hover:bg-[#232527] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close chat"
              className="p-2 text-zinc-400 hover:text-white rounded-md hover:bg-[#232527] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Message History */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#111216] min-h-[240px]">
          {loading && messages.length === 0 ? (
            <p className="text-xs text-zinc-500 text-center py-8">Loading chat...</p>
          ) : messages.length === 0 ? (
            <div className="text-center py-10 px-4 border border-dashed border-[#393B3D] rounded-lg">
              <MessageSquare className="w-7 h-7 text-zinc-600 mx-auto mb-2" />
              <p className="text-sm font-semibold text-zinc-300">Ask the seller anything</p>
              <p className="text-xs text-zinc-500 mt-1">
                Need help with payment, stock, or your order? Send a message below and wait here for the seller&apos;s reply.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isBuyer = msg.senderRole === 'buyer';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isBuyer ? 'items-end' : 'items-start'}`}
                >
                  <span className="text-[10px] text-zinc-500 mb-1 px-1">
                    {isBuyer ? msg.senderName : `${storeName} (Seller)`} ·{' '}
                    {new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <div
                    className={`max-w-[85%] rounded-lg px-3.5 py-2 text-sm whitespace-pre-wrap break-words ${
                      isBuyer
                        ? 'bg-[#00B06F] text-white'
                        : 'bg-[#232527] border border-[#393B3D] text-zinc-100'
                    }`}
                  >
                    {msg.message}
                  </div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form */}
        <form
          onSubmit={handleSend}
          className="p-4 border-t border-[#393B3D] bg-[#191B1F] space-y-2.5"
        >
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="chat-sender-name" className="sr-only">
                Your Roblox Username or Name
              </label>
              <input
                id="chat-sender-name"
                type="text"
                required
                maxLength={30}
                placeholder="Your Roblox username"
                value={senderName}
                onChange={(e) => setSenderName(e.target.value)}
                className="w-full px-3 py-2 text-xs text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
              />
            </div>
            <div>
              <label htmlFor="chat-order-id" className="sr-only">
                Order ID (Optional)
              </label>
              <input
                id="chat-order-id"
                type="text"
                maxLength={40}
                placeholder="Order ID (optional)"
                value={orderId}
                onChange={(e) => setOrderId(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
              />
            </div>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-400">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2">
            <input
              type="text"
              required
              maxLength={500}
              placeholder="Type your message to the seller..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="flex-1 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 bg-[#232527] border border-[#393B3D] rounded-md focus:outline-none focus:ring-2 focus:ring-[#F5B731]"
            />
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#00B06F] hover:bg-[#00C47C] rounded-md transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>{sending ? '...' : 'Send'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
