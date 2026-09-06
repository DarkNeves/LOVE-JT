'use client';
import { useAuth } from '@clerk/clerk-expo';
import React, { createContext, useContext, useEffect, useState } from 'react';
import io, { Socket } from 'socket.io-client';

const SocketContext = createContext<Socket | null>(null);
const PUBLIC_URL = process.env.EXPO_PUBLIC_API_PUBLIC_URL!;

// Socket readiness is connection state, never a render gate for app content.
export function SocketProvider({ children }: { children: React.ReactNode }) {
  const { userId, isLoaded, isSignedIn } = useAuth();
  const [socket, setSocket] = useState<Socket | null>(null);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) {
      setSocket(null);
      return;
    }

    const nextSocket = io(PUBLIC_URL, {
      transports: ['websocket', 'polling'],
      auth: { userId },
      query: { userId },
    });
    setSocket(nextSocket);

    nextSocket.on('connect', () => {
      console.log('✅ Socket connected:', nextSocket.id);
    });

    nextSocket.on('disconnect', (reason: string) => {
      console.log('❌ Socket disconnected:', reason);
    });

    return () => {
      nextSocket.disconnect();
      setSocket((current) => (current === nextSocket ? null : current));
    };
  }, [isLoaded, isSignedIn, userId]);

  return <SocketContext.Provider value={socket}>{children}</SocketContext.Provider>;
}

export const useSocket = () => useContext(SocketContext);
