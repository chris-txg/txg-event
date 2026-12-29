'use client';

import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BFF_ENDPOINTS } from '@/config/endpoints';
import { bffFetch, resolveBffUrl } from '@/lib/api/bff-client';

function inquirySocketUrl() {
  const path = BFF_ENDPOINTS.VENDORS.INQUIRY_SOCKET;
  const directBackend = process.env.NODE_ENV === 'development'
    ? process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'
    : undefined;
  const url = directBackend
    ? new URL(path.slice(1), `${directBackend.replace(/\/$/, '')}/`)
    : new URL(resolveBffUrl(path), window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url;
}

export function useInquiryRealtime(userId?: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    const controller = new AbortController();
    const inquiryQueries = {
      predicate: ({ queryKey }: { queryKey: readonly unknown[] }) =>
        queryKey[1] === userId &&
        (queryKey[0] === 'vendor-inquiries' || queryKey[0] === 'vendor-inquiries-new-count'),
    };
    let socket: WebSocket | undefined;
    let retry: number | undefined;
    let refresh: number | undefined;
    let heartbeat: number | undefined;
    let handshake: number | undefined;
    let retryDelay = 1_000;

    function refreshInquiries() {
      window.clearTimeout(refresh);
      refresh = window.setTimeout(async () => {
        // A request started before the event can still be loading its first result.
        await queryClient.cancelQueries(inquiryQueries);
        if (!controller.signal.aborted) void queryClient.invalidateQueries(inquiryQueries);
      }, 50);
    }

    function reconnect() {
      if (controller.signal.aborted) return;
      retry = window.setTimeout(connect, retryDelay + Math.random() * 500);
      retryDelay = Math.min(retryDelay * 2, 30_000);
    }

    async function connect() {
      const result = await bffFetch<{ ticket: string }>(BFF_ENDPOINTS.VENDORS.INQUIRY_SOCKET_TICKET, {
        method: 'POST',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10_000)]),
      });
      if (controller.signal.aborted || result.status === 401 || result.status === 403) return;
      if (!result.data?.ticket) {
        reconnect();
        return;
      }

      let connection: WebSocket;
      try {
        connection = new WebSocket(inquirySocketUrl(), ['inquiries', result.data.ticket]);
      } catch {
        reconnect();
        return;
      }
      socket = connection;
      handshake = window.setTimeout(() => connection.close(), 10_000);
      let awaitingPong = false;
      connection.onmessage = ({ data }) => {
        if (controller.signal.aborted || socket !== connection) return;
        if (data === 'ready') {
          window.clearTimeout(handshake);
          retryDelay = 1_000;
          refreshInquiries();
          heartbeat = window.setInterval(() => {
            if (awaitingPong) {
              connection.close();
            } else if (connection.readyState === WebSocket.OPEN) {
              awaitingPong = true;
              connection.send('ping');
            }
          }, 20_000);
        } else if (data === 'inquiry.changed') {
          refreshInquiries();
        } else if (data === 'pong') {
          awaitingPong = false;
        }
      };
      connection.onclose = () => {
        window.clearTimeout(handshake);
        window.clearInterval(heartbeat);
        reconnect();
      };
    }

    void connect();
    return () => {
      controller.abort();
      window.clearTimeout(retry);
      window.clearTimeout(refresh);
      window.clearTimeout(handshake);
      window.clearInterval(heartbeat);
      socket?.close();
    };
  }, [queryClient, userId]);
}
