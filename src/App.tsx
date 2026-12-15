import { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import { AuthScreen } from './components/AuthScreen';
import { CalendarWorkspace } from './components/CalendarWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/PWAInstallButton';
import { RoomEntryScreen } from './components/RoomEntryScreen';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { purgeExpiredStoriesOnAppConnect, syncUserProfile } from './lib/roomService';
import type { JoinedRoomSummary } from './lib/types';

function readInviteCodeFromUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('code') || '';
  return raw.trim().toUpperCase();
}

function AppContent() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [urlInviteCode] = useState<string>(() => readInviteCodeFromUrl());
  const [joinedRooms, setJoinedRooms] = useState<JoinedRoomSummary[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [createdInviteCode, setCreatedInviteCode] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (firebaseUser) {
        void syncUserProfile(firebaseUser);
        void purgeExpiredStoriesOnAppConnect();
      } else {
        setJoinedRooms([]);
        setActiveRoomId(null);
      }
    });
    return unsubscribe;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    const path = `users/${user.uid}/joinedRooms`;
    const q = query(collection(db, 'users', user.uid, 'joinedRooms'), limit(20));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const rooms = snap.docs.map((d) => {
          const data = d.data() as { roomId: string; roomName: string };
          return { roomId: data.roomId || d.id, roomName: data.roomName || '선장혜제나' };
        });
        setJoinedRooms(rooms);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, path),
    );
    return unsubscribe;
  }, [authReady, user]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#192A51] flex items-center justify-center">
        <div className="text-sm text-[#BFD0EA]">불러오는 중...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen pendingInviteCode={urlInviteCode} />;
  }

  if (!activeRoomId) {
    return (
      <RoomEntryScreen
        user={user}
        initialInviteCode={urlInviteCode}
        joinedRooms={joinedRooms}
        onEnterRoom={(roomId, newCode) => {
          setCreatedInviteCode(newCode || null);
          setActiveRoomId(roomId);
          // Clean ?code= from URL after entering so switching rooms stays clean
          if (window.location.search.includes('code=')) {
            window.history.replaceState({}, '', window.location.pathname);
          }
        }}
      />
    );
  }

  return (
    <CalendarWorkspace
      user={user}
      roomId={activeRoomId}
      initialInviteCode={createdInviteCode}
      onBackToEntry={() => {
        setActiveRoomId(null);
        setCreatedInviteCode(null);
      }}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
